// Snapshot, list, and restore Steve's memory.
//   npm run memory -- snapshot [label]   save a snapshot now (Steve can be running)
//   npm run memory -- list               show snapshots, newest first
//   npm run memory -- restore <name>     put one back (stop Steve first)
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { listSnapshots, restoreSnapshot, takeSnapshot } from '../server/memory-snapshots.mjs';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const [command, arg] = process.argv.slice(2);

const describe = snap => {
  const c = snap.counts || {};
  return `${snap.name}\n    ${c.memories ?? '?'} memories · ${c.pendingSuggestions ?? '?'} suggestions waiting · ${c.links ?? '?'} links · `
    + `${c.conversations ?? '?'} conversations · ${c.dreams ?? '?'} dreams · ${c.identityRevisions ?? '?'} identity versions`;
};

function steveIsRunning(port = Number(process.env.PORT) || 3737) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port }, () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
}

try {
  if (command === 'snapshot') {
    const db = new DatabaseSync(path.join(dataDir, 'steve.db'));
    try {
      console.log(`Saved ${describe(takeSnapshot({ dataDir, db, label: arg || 'manual' }))}`);
    } finally {
      db.close();
    }
  } else if (command === 'list') {
    const snaps = listSnapshots(dataDir);
    console.log(snaps.length ? snaps.map(describe).join('\n') : 'No snapshots yet.');
  } else if (command === 'restore') {
    if (!arg) throw new Error('Name the snapshot to restore. `npm run memory -- list` shows them.');
    if (await steveIsRunning()) throw new Error('Steve is running. Stop him first, then restore, then start him again.');
    const { restored, safety } = restoreSnapshot({ dataDir, name: arg });
    console.log(`Restored ${describe(restored)}`);
    if (safety) console.log(`\nWhat was there before is saved as ${safety.name}, in case you want it back.`);
  } else {
    console.log('Usage: npm run memory -- snapshot [label] | list | restore <name>');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
