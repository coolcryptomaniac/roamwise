#!/usr/bin/env node
// node tools/artist-intake/cli.mjs assess <email-body.txt> [--attach a.jpg,b.jpg]   -> verdict JSON (also writes nothing)
// node tools/artist-intake/cli.mjs register <verdict.json> <images-dir>             -> resizes photos into assets/img/<id>/, adds the artist, builds pages + sitemap
// node tools/artist-intake/cli.mjs mail welcome|missing <verdict.json>              -> {subject, html, text} JSON for Gmail send
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
import { parseApplication, assess, welcomeMail, missingMail } from './intake-core.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataPath = path.join(root, 'creators/artists-data.json');
const [cmd, a, b] = process.argv.slice(2);
const flag = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
const data = () => JSON.parse(fs.readFileSync(dataPath, 'utf8'));
if (cmd === 'assess') {
  const d = data(), o = d.launchOffer || {}, used = d.artists.filter((x) => x.plan === 'founding').length;
  const v = assess(parseApplication(fs.readFileSync(a, 'utf8')), { attachments: (flag('--attach') || '').split(',').filter(Boolean), existingIds: d.artists.map((x) => x.id), existing: d.artists, foundingOpen: !!o.active && used < (o.limit || 0) });
  console.log(JSON.stringify(v, null, 2));
} else if (cmd === 'register') {
  const v = JSON.parse(fs.readFileSync(a, 'utf8'));
  if (v.verdict !== 'complete') { console.error('Only a complete verdict can be registered (got ' + v.verdict + ')'); process.exit(1); }
  const s = v.submission, out = path.join(root, 'assets/img', s.id); fs.mkdirSync(out, { recursive: true });
  for (const w of s.artworks) {
    const dest = path.join(root, w.image.replace(/^\//, ''));
    execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");im.thumbnail((1400,1400));im.save(sys.argv[2],quality=84,optimize=True)', path.join(b, w._sourceFile), dest]);
    delete w._sourceFile;
  }
  const tmp = path.join(root, '.artist-intake-submission.json'); fs.writeFileSync(tmp, JSON.stringify(s));
  try { execFileSync(process.execPath, [path.join(root, 'tools/add-artist.js'), tmp, '--write'], { stdio: 'inherit' }); execFileSync(process.execPath, [path.join(root, 'tools/generate-sitemap.js')], { stdio: 'inherit' }); } finally { fs.unlinkSync(tmp); }
  console.log('Registered ' + s.id + ' -> ' + SITE_PAGE(s.id));
} else if (cmd === 'mail') {
  const v = JSON.parse(fs.readFileSync(b, 'utf8')), s = v.submission || {};
  console.log(JSON.stringify(a === 'welcome' ? welcomeMail({ name: s.name, pageUrl: SITE_PAGE(s.id), hasPrice: s.artworks.every((w) => w.price && w.price !== 'Price on request') }) : missingMail({ name: s.name, missing: v.missing })));
} else { console.error('usage: see header of this file'); process.exit(2); }
function SITE_PAGE(id) { return 'https://roamwise.co.in/creators/' + id + '/'; }
