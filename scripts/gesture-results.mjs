import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reactionCatalog } from '../server/reactions.mjs';

const labels = new Map(reactionCatalog().cues.map(cue => [cue.id, cue.label]));

function secondCueRole(row) {
  if (row.error) return 'API error';
  const second = row.raw[1]?.id;
  const [firstExpected, secondExpected] = row.expected;
  if (!second) return secondExpected ? 'Missing second cue' : 'No second cue requested';
  if (second === secondExpected) return 'Requested second cue';
  if (second === row.raw[0]?.id) return 'Repeated first cue';
  if (!secondExpected) return second === firstExpected ? 'Requested cue came second' : 'Extra cue in single-move turn';
  return row.raw.slice(2).some(cue => cue.id === secondExpected)
    ? 'Other cue before the target'
    : 'Other cue with target missing';
}

function requestedInOrder(row) {
  let next = 0;
  for (const cue of row.scheduled ?? []) {
    if (cue.id === row.expected[next]) next++;
  }
  return next === row.expected.length;
}

const csvCell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export function writeGestureReview(directory, rows) {
  const table = [[
    'trial', 'kind', 'prompt', 'expected_first', 'expected_second', 'proposed_first', 'proposed_second',
    'second_name', 'second_timing', 'second_requested_start_ms', 'scheduled_second', 'scheduled_second_start_ms',
    'second_role', 'proposed_sequence', 'scheduled_sequence', 'relevance_notes',
  ]];
  const sections = { single: {}, chain: {} };
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const role = secondCueRole(row);
    const counts = sections[row.kind];
    counts[role] = (counts[role] ?? 0) + 1;
    const [first, second] = row.raw ?? [];
    const scheduledSecond = row.scheduled?.[1];
    table.push([
      row.id, row.kind, row.prompt, row.expected[0], row.expected[1], first?.id, second?.id,
      labels.get(second?.id), second?.timing, second?.startMs, scheduledSecond?.id, scheduledSecond?.startMs, role,
      row.raw?.map(cue => cue.id).join(' > '), row.scheduled?.map(cue => `${cue.id} @ ${cue.startMs}ms`).join(' > '), '',
    ]);
  }
  const targetCoverage = Object.fromEntries(['single', 'chain'].map(kind => {
    const covered = rows.filter(row => row.kind === kind && requestedInOrder(row));
    return [kind, { requestedInOrder: covered.length, withExtras: covered.filter(row => row.scheduled.length > row.expected.length).length }];
  }));
  writeFileSync(path.join(directory, 'second-cues.csv'), `${table.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`);
  writeFileSync(path.join(directory, 'second-cues-summary.json'), JSON.stringify({ targetCoverage, secondCueRoles: sections }, null, 2));
  return { targetCoverage, secondCueRoles: sections };
}

export function writeComparisonReview(directory, rows) {
  const table = [[
    'variant', 'trial', 'kind', 'prompt', 'first_cue', 'second_cue', 'second_timing',
    'scheduled_second', 'scheduled_second_start_ms', 'requested_motion_matched', 'relevance_notes',
  ]];
  const ordered = [...rows].sort((a, b) => a.id.localeCompare(b.id) || a.variant.localeCompare(b.variant));
  for (const row of ordered) {
    const [first, second] = row.raw ?? [];
    const scheduledSecond = row.scheduled?.[1];
    table.push([
      row.variant, row.id, row.kind, row.prompt, first?.id, second?.id, second?.timing,
      scheduledSecond?.id, scheduledSecond?.startMs, row.motion?.matched, '',
    ]);
  }
  writeFileSync(path.join(directory, 'second-cues.csv'), `${table.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Pass the directory of an existing gesture matrix run.');
  const directory = path.resolve(process.argv[2]);
  const rows = readFileSync(path.join(directory, 'trials.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  if (rows.some(row => row.variant)) writeComparisonReview(directory, rows);
  else console.log(JSON.stringify(writeGestureReview(directory, rows), null, 2));
}
