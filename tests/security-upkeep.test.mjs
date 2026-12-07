import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('security.txt stays valid: renew Expires (yearly) before it is within 60 days', () => {
  const t = read('.well-known/security.txt');
  assert.match(t, /^Contact: mailto:support@roamwise\.co\.in$/m);
  const exp = Date.parse((/^Expires: (.+)$/m.exec(t) || [])[1]);
  assert.ok(exp - Date.now() > 60 * 864e5, 'security.txt Expires is in less than 60 days: set it one year ahead');
  assert.ok(exp - Date.now() < 400 * 864e5, 'RFC 9116: Expires should be less than a year away');
});

test('a security policy, CodeQL scan and encrypted backup workflow exist', () => {
  assert.ok(existsSync(new URL('../SECURITY.md', import.meta.url)));
  assert.match(read('.github/workflows/codeql.yml'), /security-extended/);
  assert.match(read('.github/workflows/weekly-backup.yml'), /aes-256-cbc -pbkdf2/);
});
