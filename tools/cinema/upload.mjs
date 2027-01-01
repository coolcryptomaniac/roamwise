/* Upload packaged films to the private Cloudflare buckets: node tools/cinema/upload.mjs [folder]
 * Run `npx wrangler login` once first. The key goes first and each manifest last, so a title only becomes ready when complete. */
import { execFile } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
const out = process.argv[2] || 'cinema-out';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const jobs = [['records', 'roamwise-records'], ['media', 'roamwise-media']].flatMap(([d, bucket]) => walk(join(out, d)).map((file) => ({ file, key: bucket + '/' + relative(join(out, d), file).split(sep).join('/') })));
const put = (j) => new Promise((ok, no) => execFile('npx', ['wrangler', 'r2', 'object', 'put', j.key, '--file', j.file, '--remote'], (e, _o, se) => (e ? no(new Error(j.key + ': ' + String(se).slice(0, 300))) : ok())));
const retry = async (j) => { for (let i = 0; ; i++) { try { return await put(j); } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 2000 * (i + 1))); } } };
const rank = (j) => (j.key.includes('/cinema-keys/') ? 0 : j.key.endsWith('manifest.json') ? 2 : 1);
let done = 0;
for (const r of [0, 1, 2]) {
  const queue = jobs.filter((j) => rank(j) === r);
  await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = queue.shift());) { await retry(j); process.stdout.write('\r' + (++done) + ' of ' + jobs.length + ' uploaded'); } }));
}
console.log('\nAll uploaded.');
