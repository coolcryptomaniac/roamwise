#!/usr/bin/env node
/* tools/email/brand-report.mjs — turn a Markdown/plain report into a RoamWise-branded HTML email.
   Usage: node tools/email/brand-report.mjs <in.md> <out.html> "<headline>" [kicker]
   Used by the GitHub Actions report mails so they share the one RoamWise look (worker/lib/brand-email.js). */
import { readFileSync, writeFileSync } from 'node:fs';
import { brandEmail, esc } from '../../worker/lib/brand-email.js';

const [, , inFile, outFile, headline = 'RoamWise report', kicker = 'Founder report'] = process.argv;
if (!inFile || !outFile) { console.error('usage: brand-report.mjs <in.md> <out.html> "<headline>" [kicker]'); process.exit(2); }

const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/`([^`]+)`/g, '<code style="background:#FBF6EC;padding:1px 4px;border-radius:4px;">$1</code>')
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" style="color:#9B1B30;">$1</a>')
  .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" style="color:#9B1B30;">$2</a>');

export function mdToHtml(md) {
  const out = []; let list = null, para = [];
  const flushP = () => { if (para.length) { out.push(`<p style="margin:0 0 14px;">${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushL = () => { if (list) { out.push(`<ul style="margin:0 0 16px;padding-left:20px;">${list.map((i) => `<li style="margin:0 0 6px;">${inline(i)}</li>`).join('')}</ul>`); list = null; } };
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushP(); flushL(); continue; }
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      flushP(); flushL();
      const lvl = m[1].length;
      out.push(lvl <= 2
        ? `<h2 style="margin:18px 0 10px;font-size:18px;color:#10162A;border-bottom:2px solid #D7A84E;padding-bottom:4px;">${inline(m[2])}</h2>`
        : `<h3 style="margin:14px 0 8px;font-size:15px;color:#9B1B30;">${inline(m[2])}</h3>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) { flushP(); (list ||= []).push(line.replace(/^\s*[-*]\s+/, '')); continue; }
    if (/^---+$/.test(line.trim())) { flushP(); flushL(); out.push('<hr style="border:0;border-top:1px solid #E9DFC9;margin:16px 0;">'); continue; }
    flushL(); para.push(line);
  }
  flushP(); flushL();
  return out.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const md = readFileSync(inFile, 'utf8');
  writeFileSync(outFile, brandEmail({ subject: headline, headline, kicker, accent: 'blue', bodyHtml: mdToHtml(md), signoff: false,
    footNote: 'Automated RoamWise report, sent to the founder only.' }));
  console.log('wrote', outFile);
}
