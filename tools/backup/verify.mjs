#!/usr/bin/env node
/* tools/backup/verify.mjs — prove an encrypted backup can be opened again (run by .github/workflows/weekly-backup.yml).
   A backup nobody can decrypt is not a backup. This decrypts the file with BACKUP_PASSPHRASE into a pipe (nothing
   readable is written to disk), lists what is inside, and fails when the passphrase is wrong, the archive is damaged
   or an expected file is missing. It prints file counts only, never contents.
   Usage: BACKUP_PASSPHRASE=... node tools/backup/verify.mjs <roamwise-backup-YYYY-MM-DD.tgz.enc> */
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function verifyListing(names) {
  const files = (names || []).map((n) => String(n).trim()).filter((n) => n && !n.endsWith('/'));
  const base = files.map((n) => n.split('/').pop());
  const firestore = base.filter((n) => /^firestore-.+\.ndjson$/.test(n)).length;
  const missing = [];
  if (!base.includes('MANIFEST.json')) missing.push('MANIFEST.json');
  if (!firestore) missing.push('firestore-*.ndjson');
  if (!base.includes('kv-durable.ndjson')) missing.push('kv-durable.ndjson');
  return { ok: missing.length === 0, missing, files: files.length, firestore, d1: base.includes('d1-roamwise-db.sql') };
}

export function listEncrypted(file, env = process.env) {
  return new Promise((resolve, reject) => {
    const p = spawn('bash', ['-c', 'set -o pipefail; openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$0" -pass env:BACKUP_PASSPHRASE | tar -tzf -', file], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out.split('\n').filter(Boolean)) : reject(new Error('cannot_open_backup: ' + (err.trim().split('\n')[0] || 'exit ' + code)))));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const file = process.argv[2];
  if (!file || !process.env.BACKUP_PASSPHRASE) { console.error('::error::Usage: BACKUP_PASSPHRASE=... node tools/backup/verify.mjs <file.tgz.enc>'); process.exit(2); }
  try {
    const r = verifyListing(await listEncrypted(file));
    console.log('Backup opens: ' + r.files + ' files, ' + r.firestore + ' Firestore exports, D1 ' + (r.d1 ? 'included' : 'NOT included') + '.');
    if (!r.d1) console.log('::warning::The D1 database export is not inside this backup (see the D1 step above).');
    if (!r.ok) { console.error('::error::The backup opens but is missing: ' + r.missing.join(', ')); process.exit(1); }
  } catch (e) {
    console.error('::error::The backup made by this run cannot be opened again (' + e.message + '). Check BACKUP_PASSPHRASE; do not rely on this file.');
    process.exit(1);
  }
}
