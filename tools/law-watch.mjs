#!/usr/bin/env node
/* ============================================================================
   tools/law-watch.mjs — weekly scan of official regulator feeds for anything that
   touches RoamWise's money, data or partner rules.
   ============================================================================
   Reads public RSS feeds (no keys, no cost), keeps items from the last N days
   (default 8) whose title matches the watch words, and prints a Markdown digest.
   Writes law-watch-report.md and exits 0 always; the workflow opens an issue only
   when something matched. A feed that cannot be read is reported, never fatal.
   Add a feed: one line in FEEDS. Add a topic: one word in WATCH.
   ========================================================================= */
import fs from 'node:fs';

const DAYS = Number(process.env.LAW_WATCH_DAYS || 8);
const FEEDS = [
  { name: 'RBI press releases', url: 'https://rbi.org.in/pressreleases_rss.xml', laws: 'in.rbi.*' },
  { name: 'RBI notifications', url: 'https://rbi.org.in/notifications_rss.xml', laws: 'in.rbi.*' },
  { name: 'PIB (Government of India)', url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', laws: 'in.*' },
  { name: 'EU tax & customs news (TAXUD)', url: 'https://taxation-customs.ec.europa.eu/node/2/rss_en', laws: 'eu.*' },
  { name: 'OFAC recent actions', url: 'https://ofac.treasury.gov/recent-actions/rss.xml', laws: 'global.sanctions' },
];
const WATCH = /prepaid|\bPPI\b|payment aggregator|cross[- ]border|\bKYC\b|tokeni[sz]ation|FEMA|remittance|LRS|data protection|\bDPDP\b|personal data|e-?commerce|consumer protection|dark pattern|influencer|endorsement|TDS|income[- ]tax|GST|tourism|homestay|DAC7|platform operator|sanction|Russia|Iran|Syria|Cuba|Korea|digital services|refund/i;

const strip = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
export function parseFeed(xml) {
  const items = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const b = m[0], tag = (t) => { const x = new RegExp('<' + t + '\\b[^>]*>([\\s\\S]*?)</' + t + '>', 'i').exec(b); return x ? strip(x[1]) : ''; };
    const href = /<link[^>]*href="([^"]+)"/i.exec(b);
    items.push({ title: tag('title'), link: tag('link') || (href ? href[1] : ''), date: tag('pubDate') || tag('updated') || tag('published') || tag('dc:date') });
  }
  return items;
}
export function relevant(items, nowMs = Date.now(), days = DAYS) {
  return items.filter((i) => WATCH.test(i.title) && (!i.date || isNaN(Date.parse(i.date)) || nowMs - Date.parse(i.date) <= days * 86400000));
}

async function main() {
  const out = ['# Law watch — ' + new Date().toISOString().slice(0, 10), '', `Official feeds, last ${DAYS} days, filtered for payments, data, tax, consumer and sanctions topics. For each item: read it, then update \`compliance/registry.mjs\` (rule, facts, reviewedOn) and run \`npm run compliance:check\`.`, ''];
  let hits = 0;
  for (const f of FEEDS) {
    try {
      const r = await fetch(f.url, { headers: { 'user-agent': 'RoamWise-law-watch/1.0 (+https://roamwise.co.in)' }, signal: AbortSignal.timeout(25000) });
      if (!r.ok) { out.push(`- ⚠️ ${f.name}: feed answered ${r.status} (${f.url})`); continue; }
      const rel = relevant(parseFeed(await r.text()));
      hits += rel.length;
      out.push(`## ${f.name} → ${f.laws}`, ...(rel.length ? rel.map((i) => `- [${i.title}](${i.link})${i.date ? ' — ' + i.date : ''}`) : ['- nothing relevant']), '');
    } catch (e) { out.push(`- ⚠️ ${f.name}: could not read feed (${e.name}). Check ${f.url} by hand.`); }
  }
  const md = out.join('\n');
  fs.writeFileSync('law-watch-report.md', md + '\n');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'hits=' + hits + '\n');
  console.log(md);
}
if (import.meta.url === 'file://' + process.argv[1]) main();
