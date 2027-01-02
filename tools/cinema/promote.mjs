/* Put RoamWise's own promotion inside the finished film, so a copied film still leads people to us. Run BEFORE package.mjs.
 *   node tools/cinema/promote.mjs <final cut.mp4> <out.mp4> [plan.json]
 * Adds an opening card (6 s), a small corner note as some songs start and at the interval, and an end card with a QR code (25 s).
 * The plan (default cards/plan.json) lists the notes by time in the final cut. Chapters on the page then start 6 seconds later:
 * the tool prints the shift and writes <out>.chapters.json from lauhmukut/chapters.json. Needs ffmpeg and ffprobe. Pictures: cards/build.py */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), CARDS = ['song', 'interval'];
/* Notes that are valid, inside the film, in order, and at least a minute apart. */
export function checkPlan(plan, seconds) {
  const notes = (plan.notes || []).map((n) => ({ at: Number(n.at), sec: Number(n.sec || 8), card: n.card })).sort((a, b) => a.at - b.at);
  for (const [i, n] of notes.entries()) {
    if (!CARDS.includes(n.card) || !(n.at >= 0) || !(n.sec >= 3 && n.sec <= 20) || n.at + n.sec > seconds) throw new Error('This note does not fit the film: ' + JSON.stringify(n));
    if (i && n.at - notes[i - 1].at < 60) throw new Error('Two notes are less than a minute apart, at ' + notes[i - 1].at + ' and ' + n.at + ' seconds.');
  }
  const open = Number(plan.open ?? 6), end = Number(plan.end ?? 25); if (!(open >= 3 && open <= 15 && end >= 10 && end <= 60)) throw new Error('The opening card takes 3 to 15 seconds and the end card 10 to 60.');
  return { open, end, notes };
}
export const shiftChapters = (all, by) => ({ ...all, 'lauh-mukut': (all['lauh-mukut'] || []).map(([t, name]) => [t + by, name]) });
export function graph({ open, end, notes }, w, h, fps) {
  const fit = 'scale=' + w + ':' + h + ',setsar=1,format=yuv420p', f = ['[0:v]fps=' + fps + ',' + fit + '[v0]', '[0:a]aformat=sample_rates=48000:channel_layouts=stereo[fa]'];
  notes.forEach((n, i) => f.push('[' + (CARDS.indexOf(n.card) + 3) + ':v]scale=' + w + ':' + h + ',format=rgba,trim=duration=' + n.sec + ',fade=t=in:d=0.6:alpha=1,fade=t=out:st=' + (n.sec - 0.6) + ':d=0.6:alpha=1,setpts=PTS-STARTPTS+' + n.at + '/TB[n' + i + ']',
    '[v' + i + '][n' + i + ']overlay=eof_action=pass:enable=between(t\\,' + n.at + '\\,' + (n.at + n.sec) + ')[v' + (i + 1) + ']'));
  const card = (k, d, out) => f.push('[' + k + ':v]' + fit + ',fps=' + fps + ',trim=duration=' + d + ',fade=t=in:d=0.8,fade=t=out:st=' + (d - 0.8) + ':d=0.8[' + out + 'v]', 'anullsrc=r=48000:cl=stereo,atrim=duration=' + d + '[' + out + 'a]');
  card(1, open, 'o'); card(2, end, 'e');
  return f.concat('[ov][oa][v' + notes.length + '][fa][ev][ea]concat=n=3:v=1:a=1[v][a]').join(';');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, out, planFile = join(HERE, 'cards/plan.json')] = process.argv.slice(2);
  if (!src || !out || !existsSync(src)) { console.error('Usage: node tools/cinema/promote.mjs <final cut.mp4> <out.mp4> [plan.json]'); process.exit(1); }
  const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', src])), v = p.streams.find((s) => s.codec_type === 'video');
  if (!v || !p.streams.some((s) => s.codec_type === 'audio')) { console.error('The film needs a picture and a sound track.'); process.exit(1); }
  const plan = checkPlan(JSON.parse(readFileSync(planFile, 'utf8')), Number(p.format.duration)), pics = ['open', 'end', ...CARDS].flatMap((c) => ['-loop', '1', '-framerate', v.r_frame_rate, '-i', join(HERE, 'cards', c + '.png')]);
  /* Overlays read a picture once per note, so a card used for several notes needs its own copy of the input. */
  let g = graph(plan, v.width, v.height, v.r_frame_rate); CARDS.forEach((c, k) => { const at = '[' + (k + 3) + ':v]', uses = g.split(at).length - 1; if (uses > 1) { let i = 0; g = at + 'split=' + uses + Array.from({ length: uses }, (_, x) => '[c' + k + '_' + x + ']').join('') + ';' + g.replaceAll(at, () => '[c' + k + '_' + i++ + ']'); } });
  const unused = CARDS.map((c, k) => (g.includes('[' + (k + 3) + ':v]') ? null : c));
  if (unused.some(Boolean)) console.log('Not used in this plan: ' + unused.filter(Boolean).join(', '));
  execFileSync('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', src, ...pics, '-filter_complex', g, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', process.env.PRESET || 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], { stdio: 'inherit' });
  writeFileSync(out + '.chapters.json', JSON.stringify(shiftChapters(JSON.parse(readFileSync(join(HERE, '../../lauhmukut/chapters.json'), 'utf8')), plan.open), null, 1));
  console.log('Done: ' + out + '. Chapters now start ' + plan.open + ' seconds later; the shifted list is in ' + out + '.chapters.json. Next: package.mjs');
}
