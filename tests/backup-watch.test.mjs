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

/* ---------- keeping backups small ---------- */
import { readFileSync } from 'node:fs';
import { retentionPlan, bucketUse, storageNote, KEEP, FREE_BYTES } from '../worker/lib/backup-watch.mjs';

test('retention: every week for 13 weeks, first of the month for two years, first of the year for good', () => {
  const days = ['2025-01-04', '2025-01-11', '2025-06-07', '2025-06-14', '2026-01-03', '2026-01-10', '2026-03-07', '2026-03-14', '2027-09-04', '2027-09-11', '2027-11-27', '2027-12-04', '2027-12-11', '2027-12-18'];
  const plan = retentionPlan([...days.map((d) => obj(d, 1000)), { key: 'backups/keep-me.txt', size: 1 }, { key: 'books/2027-11/pnl.json', size: 1 }], '2027-12-20');
  const short = (keys) => keys.map((k) => k.slice(24, 34));
  assert.deepEqual(short(plan.drop), ['2025-01-11', '2025-06-07', '2025-06-14', '2026-01-10', '2026-03-14', '2027-09-11']);
  assert.deepEqual(short(plan.keep), ['2025-01-04', '2026-01-03', '2026-03-07', '2027-09-04', '2027-11-27', '2027-12-04', '2027-12-11', '2027-12-18']);
  assert.ok(![...plan.keep, ...plan.drop].some((k) => !/roamwise-backup-/.test(k)), 'files that are not weekly backups are never touched');
});

test('retention is cautious: the newest four always stay, and one run removes a few at most', () => {
  const stale = ['2020-02-08', '2020-02-15', '2020-02-22', '2020-02-29'].map((d) => obj(d, 1));
  assert.deepEqual(retentionPlan(stale, '2027-12-20').drop, [], 'even very old files stay when they are all there is');
  const many = Array.from({ length: 30 }, (_, i) => obj('2024-03-' + String(i + 1).padStart(2, '0'), 1)).concat(['2027-11-27', '2027-12-04', '2027-12-11', '2027-12-18'].map((d) => obj(d, 1)));
  assert.equal(retentionPlan(many, '2027-12-20').drop.length, KEEP.maxDropPerRun);
  assert.deepEqual(retentionPlan([], '2027-12-20'), { keep: [], drop: [] });
});

test('storage: sizes are added from names only, and the notice comes at 15% of the free allowance', async () => {
  const pages = [{ objects: [{ key: 'a', size: 10 }, { key: 'b', size: 5 }], truncated: true, cursor: 'c' }, { objects: [{ key: 'c', size: 1 }], truncated: false }];
  let n = 0;
  assert.deepEqual(await bucketUse({ list: async () => pages[n++] }), { bytes: 16, objects: 3, partial: false });
  assert.equal((await bucketUse({ list: async () => ({ objects: [{ key: 'x', size: 1 }], truncated: true, cursor: 'more' }) }, { pages: 2 })).partial, true);
  assert.equal(storageNote({ records: { bytes: 50 * 1048576 }, uploads: { bytes: 200 * 1048576 } }), null);
  const early = storageNote({ records: { bytes: 0.1 * FREE_BYTES }, uploads: { bytes: 0.07 * FREE_BYTES } });
  assert.equal(early.urgent, false); assert.match(early.items[0], /1\.7 GB of the free 10 GB/); assert.match(early.items[0], /Nothing is charged yet/);
  assert.equal(storageNote({ uploads: { bytes: 0.8 * FREE_BYTES } }).urgent, true);
});

test('the second homes stay off without their secrets, copy only what is new, and never ship plain files', () => {
  const wf = readFileSync(new URL('../.github/workflows/weekly-backup.yml', import.meta.url), 'utf8');
  const sh = readFileSync(new URL('../tools/backup/offsite.sh', import.meta.url), 'utf8');
  execFileSync('bash', ['-n', new URL('../tools/backup/offsite.sh', import.meta.url).pathname]);
  assert.equal((wf.match(/if: steps\.gate\.outputs\.on == 'true'/g) || []).length, 5, 'every working step of both jobs is gated');
  assert.match(wf, /refs\/remotes\/origin\/main:refs\/heads\/main/); assert.match(wf, /persist-credentials: false/);
  assert.doesNotMatch(wf, /git push[^\n]*--mirror|--all/, 'only main and tags are pushed, never pull-request refs or every branch');
  assert.match(sh, /RCLONE_CONFIG_VAULT_TYPE=crypt/); assert.match(sh, /RCLONE_CONFIG_GDRIVE_SCOPE=drive\.file/);
  assert.match(sh, /rclone copy "\$src" "vault:/, 'every copy goes through the encrypted remote');
  assert.doesNotMatch(sh, /rclone (sync|move|delete|purge)/, 'the copy never deletes anything');
  assert.match(sh, /--exclude "backups\/\*\*"/); assert.match(sh, /--max-transfer/); assert.match(sh, /BUDGET_BYTES/);
});
