import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupWatch, listBackups, backupSection, MAX_AGE_DAYS } from '../worker/lib/backup-watch.mjs';
import { verifyListing, listEncrypted } from '../tools/backup/verify.mjs';

const obj = (day, size) => ({ key: 'backups/roamwise-backup-' + day + '.tgz.enc', size });

test('a fresh backup of a normal size is fine and says nothing', () => {
  const b = backupWatch([obj('2026-12-05', 900), obj('2026-12-12', 1000), { key: 'backups/notes.txt', size: 5 }], '2026-12-18');
  assert.deepEqual(b, { level: 'ok', count: 2, newest: '2026-12-12', ageDays: 6, size: 1000, prevSize: 900 });
  assert.equal(backupSection(b), null);
});

test('no backup, a late backup and a suddenly small backup are each reported', () => {
  assert.equal(backupWatch([], '2026-12-18').level, 'none');
  assert.match(backupSection(backupWatch([], '2026-12-18')).items[0], /No encrypted backup was found/);
  const old = backupWatch([obj('2026-12-05', 1000)], '2026-12-18');
  assert.equal(old.level, 'old'); assert.equal(old.ageDays, 13); assert.ok(old.ageDays > MAX_AGE_DAYS);
  const note = backupSection(old);
  assert.equal(note.urgent, true); assert.equal(note.daily, true); assert.match(note.items[0], /from 2026-12-05 \(13 days ago\)/);
  const small = backupWatch([obj('2026-12-05', 1000), obj('2026-12-12', 400)], '2026-12-18');
  assert.equal(small.level, 'shrunk'); assert.equal(backupSection(small).daily, false);
  assert.equal(backupWatch([obj('2026-12-12', 0)], '2026-12-18').level, 'shrunk');
  assert.equal(backupWatch([obj('2026-12-09', 1000)], '2026-12-18').level, 'ok', 'nine days is still inside the grace');
});

test('listing pages through the bucket and reads names and sizes only', async () => {
  const calls = [];
  const bucket = { list: async (o) => { calls.push(o); return calls.length === 1 ? { objects: [{ key: obj('2026-12-05', 1).key, size: 1, body: 'never read' }], truncated: true, cursor: 'c1' } : { objects: [obj('2026-12-12', 2)], truncated: false }; } };
  const out = await listBackups(bucket);
  assert.deepEqual(out, [obj('2026-12-05', 1), obj('2026-12-12', 2)]);
  assert.deepEqual(calls.map((c) => c.cursor), [undefined, 'c1']);
  assert.equal(calls[0].prefix, 'backups/roamwise-backup-');
});

test('a backup listing must hold the manifest, a Firestore export and the KV records', () => {
  const good = verifyListing(['rw-backup/', 'rw-backup/MANIFEST.json', 'rw-backup/firestore-users.ndjson', 'rw-backup/firestore-users-trips.ndjson', 'rw-backup/kv-durable.ndjson', 'rw-backup/d1-roamwise-db.sql']);
  assert.deepEqual(good, { ok: true, missing: [], files: 5, firestore: 2, d1: true });
  const bad = verifyListing(['rw-backup/MANIFEST.json']);
  assert.equal(bad.ok, false); assert.deepEqual(bad.missing, ['firestore-*.ndjson', 'kv-durable.ndjson']); assert.equal(bad.d1, false);
});

test('round trip: a file encrypted the way the weekly job does it opens with the passphrase and not without', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rwbk-'));
  try {
    mkdirSync(join(dir, 'rw-backup'));
    for (const f of ['MANIFEST.json', 'firestore-users.ndjson', 'kv-durable.ndjson']) writeFileSync(join(dir, 'rw-backup', f), '{}\n');
    execFileSync('tar', ['-C', dir, '-czf', join(dir, 'rw.tgz'), 'rw-backup']);
    const enc = join(dir, 'roamwise-backup-2026-12-18.tgz.enc');
    execFileSync('openssl', ['enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-salt', '-in', join(dir, 'rw.tgz'), '-out', enc, '-pass', 'env:BACKUP_PASSPHRASE'], { env: { ...process.env, BACKUP_PASSPHRASE: 'correct horse' } });
    const names = await listEncrypted(enc, { ...process.env, BACKUP_PASSPHRASE: 'correct horse' });
    assert.equal(verifyListing(names).ok, true);
    await assert.rejects(listEncrypted(enc, { ...process.env, BACKUP_PASSPHRASE: 'wrong' }), /cannot_open_backup/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
