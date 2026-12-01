/* admin/affiliates/aff-core.mjs — pure maths for the partner dashboard (no DOM, tested in
   tests/partner-offers-admin.test.mjs). Rows come from Worker GET /aff/stats:
   {day:'YYYY-MM-DD', offer, placement, kind:'view'|'click', campaign, n}. */

export const ctr = (clicks, views) => (views > 0 ? Math.round((clicks / views) * 1000) / 10 : null);

export function dayList(today, days) {
  const out = [], t = Date.parse(today + 'T00:00:00Z');
  for (let i = days - 1; i >= 0; i--) out.push(new Date(t - i * 86400000).toISOString().slice(0, 10));
  return out;
}

/* Views are counted only for cards (tusk, inline); banner and shared links count clicks only.
   So a click rate is always "card clicks / card views", never all clicks over card views. */
const CARD = { tusk: 1, inline: 1 };
function bump(map, key, kind, n, placement) {
  const r = map.get(key) || { key, views: 0, clicks: 0, cardClicks: 0 };
  if (kind === 'click') { r.clicks += n; if (CARD[placement]) r.cardClicks += n; } else r.views += n;
  map.set(key, r);
}
const finish = (map) => [...map.values()].map(({ cardClicks, ...r }) => ({ ...r, ctr: ctr(cardClicks, r.views) })).sort((a, b) => b.clicks - a.clicks || b.views - a.views || a.key.localeCompare(b.key));

/* Totals for the last `days` days ending `today` (IST date string). Rows outside the window are ignored. */
export function summarise(rows, { today, days = 30 } = {}) {
  const list = dayList(today, days), inWindow = new Set(list), last7 = new Set(list.slice(-7));
  const byDay = new Map(list.map((d) => [d, { key: d, views: 0, clicks: 0 }]));
  const byPlacement = new Map(), byOffer = new Map(), byCampaign = new Map();
  const totals = { views: 0, clicks: 0 }, week = { views: 0, clicks: 0 };
  for (const r of rows || []) {
    const n = Number(r && r.n) || 0;
    if (!r || n <= 0 || !inWindow.has(r.day)) continue;
    const kind = r.kind === 'click' ? 'click' : 'view';
    bump(byDay, r.day, kind, n, r.placement); bump(byPlacement, r.placement, kind, n, r.placement); bump(byOffer, r.offer, kind, n, r.placement);
    if (r.campaign) bump(byCampaign, r.campaign, kind, n, r.placement);
    totals[kind === 'click' ? 'clicks' : 'views'] += n;
    if (last7.has(r.day)) week[kind === 'click' ? 'clicks' : 'views'] += n;
  }
  const cards = [...byPlacement.values()].reduce((a, r) => ({ views: a.views + r.views, clicks: a.clicks + r.cardClicks }), { views: 0, clicks: 0 });
  return {
    days, byDay: list.map((d) => { const { cardClicks, ...r } = byDay.get(d); return r; }), byPlacement: finish(byPlacement), byOffer: finish(byOffer), byCampaign: finish(byCampaign),
    totals, week, cardCtr: ctr(cards.clicks, cards.views)
  };
}

/* What-if only: every input except the commission rate is the founder's own assumption.
   customers a month = clicks x conversion; each stays `months` months on average. */
export function estimate({ clicks = 0, conversionPct = 0, planValue = 0, commissionPct = 0, months = 1 } = {}) {
  const num = (v) => Math.max(0, Number(v) || 0);
  const customers = num(clicks) * num(conversionPct) / 100, per = num(planValue) * num(commissionPct) / 100, keep = Math.max(1, Math.round(num(months)) || 1);
  let year = 0;
  for (let m = 1; m <= 12; m++) year += customers * Math.min(m, keep) * per;
  return { customers, firstMonth: customers * per, steadyMonthly: customers * keep * per, yearTotal: year };
}

const ORDER = { lifetime: 0, '12-months': 1, 'per-sale': 2, 'one-time': 3 };
export function pipeline(offers) {
  return (offers || []).filter((o) => o && o.status === 'apply')
    .sort((a, b) => (ORDER[(a.commission || {}).recurring] ?? 9) - (ORDER[(b.commission || {}).recurring] ?? 9) || ((b.commission || {}).rate || 0) - ((a.commission || {}).rate || 0) || a.name.localeCompare(b.name));
}
export function commissionText(c) {
  if (!c) return '';
  const rate = c.unit === 'percent' && c.rate ? c.rate + '%' : c.unit === 'usd-flat' && c.rate ? 'US$' + c.rate : 'varies';
  const how = { lifetime: 'recurring, lifetime', '12-months': 'recurring, 12 months', 'per-sale': 'per sale', 'one-time': 'one-time' }[c.recurring] || '';
  return rate + (how ? ' · ' + how : '');
}

/* Clearly-labelled sample rows for ?demo=1 (design preview before any real click exists). */
export function demoRows(today) {
  const rows = [], days = dayList(today, 30);
  days.forEach((day, i) => {
    const wave = 1 + Math.sin(i / 3) * 0.4 + i / 40;
    rows.push({ day, offer: 'videogen', placement: 'tusk', kind: 'view', campaign: '', n: Math.round(38 * wave) });
    rows.push({ day, offer: 'videogen', placement: 'tusk', kind: 'click', campaign: '', n: Math.round(4 * wave) });
    rows.push({ day, offer: 'videogen', placement: 'inline', kind: 'view', campaign: '', n: Math.round(55 * wave) });
    rows.push({ day, offer: 'videogen', placement: 'inline', kind: 'click', campaign: '', n: Math.round(3 * wave) });
    rows.push({ day, offer: 'videogen', placement: 'spotlight', kind: 'click', campaign: '', n: Math.round(6 * wave) });
    if (i % 7 === 2) rows.push({ day, offer: 'videogen', placement: 'email', kind: 'click', campaign: 'dec-newsletter', n: 21 });
    if (i % 5 === 1) rows.push({ day, offer: 'videogen', placement: 'social', kind: 'click', campaign: 'lauh-mukut-bts', n: 9 });
  });
  return rows;
}
