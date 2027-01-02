/* Turn a finished film into encrypted streaming files for the RoamWise cinema.
 *   node tools/cinema/package.mjs <video file> <asset id> [output folder]
 * Needs ffmpeg and ffprobe. Asset ids: see ASSETS in worker/lib/cinema-core.js. Upload the result with upload.mjs.
 * NEVER commit the output: <out>/records holds the secret key seed. */
import { execFileSync } from 'node:child_process';
import { createCipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ASSETS, KEY_EVERY, SEGMENT_SEC, segmentIv, segmentKey, validManifest } from '../../worker/lib/cinema-core.js';

const [src, asset, out = 'cinema-out'] = process.argv.slice(2);
if (!src || !existsSync(src) || !ASSETS[asset] || ASSETS[asset].kind !== 'video') {
  console.error('Usage: node tools/cinema/package.mjs <video file> <' + Object.keys(ASSETS).filter((a) => ASSETS[a].kind === 'video').join('|') + '> [output folder]'); process.exit(1);
}
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', src])).streams[0];
/* Two sizes: 480p for campus and mobile networks, 720p for a good picture. Never scaled up. */
const sizes = [{ name: '480p', h: 480, rate: 900 }, { name: '720p', h: 720, rate: 2200 },
  /* For projectors only: never listed for home viewers. */
  ...(asset === 'lauh-mukut' ? [{ name: '1080p', h: 1080, rate: 7000, crf: '18', screenOnly: true }] : [])].filter((s, i) => i === 0 || probe.height >= s.h);
const seedHex = randomBytes(32).toString('hex'), root = join(out, 'media', 'cinema', asset), variants = [];
if (existsSync(root)) { console.error('Already packaged: ' + root + '. Delete that folder first.'); process.exit(1); }
for (const s of sizes) {
  const tmp = mkdtempSync(join(tmpdir(), 'cinema-')), dir = join(root, s.name); mkdirSync(dir, { recursive: true });
  try {
    console.log('Encoding ' + s.name + '…');
    execFileSync('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=-2:min(' + s.h + '\\,ih)', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'main', '-level', '3.1', '-pix_fmt', 'yuv420p',
      '-crf', s.crf || '22', '-maxrate', s.rate + 'k', '-bufsize', s.rate * 2 + 'k', '-force_key_frames', 'expr:gte(t,n_forced*' + SEGMENT_SEC + ')', '-sc_threshold', '0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000',
      '-f', 'hls', '-hls_time', String(SEGMENT_SEC), '-hls_playlist_type', 'vod', '-hls_segment_filename', join(tmp, '%05d.ts'), join(tmp, 'i.m3u8')], { stdio: 'inherit' });
    const segments = [...readFileSync(join(tmp, 'i.m3u8'), 'utf8').matchAll(/#EXTINF:([\d.]+)/g)].map((m) => Number(m[1]));
    let peak = 0;
    for (let n = 0; n < segments.length; n++) {
      const plain = readFileSync(join(tmp, String(n).padStart(5, '0') + '.ts'));
      peak = Math.max(peak, plain.length * 8 / segments[n]);
      const c = createCipheriv('aes-128-cbc', await segmentKey(seedHex, asset, s.name, Math.floor(n / KEY_EVERY)), Buffer.from(segmentIv(n), 'hex'));
      writeFileSync(join(dir, n + '.ts'), Buffer.concat([c.update(plain), c.final()]));
    }
    const w = Math.round(probe.width * Math.min(s.h, probe.height) / probe.height / 2) * 2;
    variants.push({ name: s.name, bandwidth: Math.ceil(peak), width: w, height: Math.min(s.h, probe.height), ...(s.screenOnly ? { screenOnly: true } : {}), segments });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
const manifest = { v: 1, seconds: Math.round(variants[0].segments.reduce((a, b) => a + b, 0)), variants };
if (!validManifest(manifest)) throw new Error('The packaged film failed its own check.');
mkdirSync(join(out, 'records', 'cinema-keys'), { recursive: true });
writeFileSync(join(out, 'records', 'cinema-keys', asset + '.txt'), seedHex, { mode: 0o600 });
writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest));
console.log('Done: ' + variants.map((v) => v.name + ' ' + v.segments.length + ' pieces').join(', ') + ' in ' + out + '. Next: node tools/cinema/upload.mjs ' + out);
