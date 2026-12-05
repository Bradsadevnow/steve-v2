// Snapshots of Steve's memory, so a consolidation run (or anything else) can be rolled back.
// A snapshot is a folder under data/snapshots: a consistent copy of steve.db, his identity notes,
// his pinned notes, and the dream files, plus a manifest with counts so you can tell snapshots apart.
// The receipts log is not rolled back: it is the record of what happened.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const KEEP = 30;
const FILES = ['identity_context_v2.md', 'identity_anchors.json'];

export const snapshotsDir = dataDir => path.join(dataDir, 'snapshots');
const stamp = () => new Date().toISOString().replace(/[:.]/gu, '-');
const slug = label => String(label || 'manual').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 48) || 'manual';

function counts(db) {
  const count = (sql) => { try { return db.prepare(sql).get().n; } catch { return null; } };
  return {
    memories: count("SELECT count(*) AS n FROM ltm_facts WHERE generation = 2 AND status = 'active'"),
    pendingSuggestions: count("SELECT count(*) AS n FROM memory_proposals WHERE status = 'pending'"),
    links: count("SELECT count(*) AS n FROM memory_links WHERE status = 'approved'"),
    conversations: count('SELECT count(*) AS n FROM training_exchanges'),
    dreams: count('SELECT count(*) AS n FROM dreams'),
    identityRevisions: count('SELECT count(*) AS n FROM identity_revisions'),
  };
}

/**
 * Copies Steve's memory into a new snapshot folder and returns its manifest.
 * `db` is an open connection to steve.db; VACUUM INTO gives a consistent copy even while Steve is running.
 */
export function takeSnapshot({ dataDir, db, label = 'manual' }) {
  const dir = path.join(snapshotsDir(dataDir), `${stamp()}-${slug(label)}`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    db.exec(`VACUUM INTO '${path.join(dir, 'steve.db').replaceAll("'", "''")}'`);
    for (const file of FILES) {
      if (fs.existsSync(path.join(dataDir, file))) fs.copyFileSync(path.join(dataDir, file), path.join(dir, file));
    }
    if (fs.existsSync(path.join(dataDir, 'dreams'))) fs.cpSync(path.join(dataDir, 'dreams'), path.join(dir, 'dreams'), { recursive: true });
    const manifest = { name: path.basename(dir), label: String(label), createdAt: new Date().toISOString(), counts: counts(db) };
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    prune(dataDir);
    return manifest;
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** Newest first. */
export function listSnapshots(dataDir) {
  const root = snapshotsDir(dataDir);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).sort().reverse().map(name => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, name, 'manifest.json'), 'utf8'));
    } catch {
      return null;
    }
  }).filter(Boolean);
}

function prune(dataDir) {
  for (const old of listSnapshots(dataDir).slice(KEEP)) {
    fs.rmSync(path.join(snapshotsDir(dataDir), old.name), { recursive: true, force: true });
  }
}

const validName = name => /^[A-Za-z0-9-]{1,120}$/u.test(String(name || ''));

/** Deletes one snapshot folder. */
export function deleteSnapshot({ dataDir, name }) {
  const dir = path.join(snapshotsDir(dataDir), String(name || ''));
  if (!validName(name) || !fs.existsSync(path.join(dir, 'manifest.json'))) throw new Error(`No snapshot named "${name}".`);
  fs.rmSync(dir, { recursive: true, force: true });
}

/**
 * Puts a snapshot back. Steve must be stopped: this replaces steve.db on disk.
 * The current state is snapshotted first, so the restore itself can be undone.
 */
export function restoreSnapshot({ dataDir, name }) {
  const source = path.join(snapshotsDir(dataDir), path.basename(String(name || '')));
  if (!validName(name) || !fs.existsSync(path.join(source, 'manifest.json')) || !fs.existsSync(path.join(source, 'steve.db'))) {
    throw new Error(`No snapshot named "${name}".`);
  }
  const dbPath = path.join(dataDir, 'steve.db');
  let safety = null;
  if (fs.existsSync(dbPath)) {
    const current = new DatabaseSync(dbPath);
    try {
      safety = takeSnapshot({ dataDir, db: current, label: `before-restore-of-${name}` });
    } finally {
      current.close();
    }
  }
  for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });
  fs.copyFileSync(path.join(source, 'steve.db'), dbPath);
  for (const file of FILES) {
    if (fs.existsSync(path.join(source, file))) fs.copyFileSync(path.join(source, file), path.join(dataDir, file));
  }
  const dreams = path.join(dataDir, 'dreams');
  if (fs.existsSync(path.join(source, 'dreams'))) {
    fs.rmSync(dreams, { recursive: true, force: true });
    fs.cpSync(path.join(source, 'dreams'), dreams, { recursive: true });
  }
  return { restored: JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8')), safety };
}
