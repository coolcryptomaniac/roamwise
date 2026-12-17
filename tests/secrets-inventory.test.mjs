import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/* Every secret the Worker or the workflows use must be listed in SECRETS-RECOVERY.md,
   so the founder can always tell what to back up and how to recreate it. */
const root = new URL('..', import.meta.url).pathname;
const doc = readFileSync(join(root, 'SECRETS-RECOVERY.md'), 'utf8');
const SECRET = /(KEY|SECRET|TOKEN|PASS|PASSWORD|SALT|JSON|CLIENT_ID|APP_ID|PASSPHRASE)$/;

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.')) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(m?js)$/.test(n) && !/\.test\./.test(n)) out.push(p);
  }
  return out;
}

test('every secret used by the Worker and the workflows is in SECRETS-RECOVERY.md', () => {
  const names = new Set();
  for (const f of walk(join(root, 'worker'))) for (const m of readFileSync(f, 'utf8').matchAll(/env\.([A-Z][A-Z0-9_]+)/g)) if (SECRET.test(m[1])) names.add(m[1]);
  const wf = join(root, '.github/workflows');
  for (const f of readdirSync(wf)) for (const m of readFileSync(join(wf, f), 'utf8').matchAll(/secrets\.([A-Z][A-Z0-9_]+)/g)) names.add(m[1]);
  const missing = [...names].filter((n) => !doc.includes('`' + n + '`'));
  assert.deepEqual(missing, [], 'add these to SECRETS-RECOVERY.md: ' + missing.join(', '));
});

test('the recovery guide never contains a secret value', () => {
  assert.doesNotMatch(doc, /-----BEGIN|sk-[A-Za-z0-9]{20}|AIza[0-9A-Za-z_-]{30}|cfsk_|[0-9a-f]{40}/);
});
