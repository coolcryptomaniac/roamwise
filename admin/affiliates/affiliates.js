/* admin/affiliates/affiliates.js — the partner (affiliate) dashboard page.
   Reads data/partner-offers.json and the Worker's admin-only GET /aff/stats; saves switches with
   POST /aff/config. ?demo=1 shows clearly-labelled sample numbers without signing in (design preview). */
import { $, esc, rs, API, onUser, googleSignIn, initAuth, api } from '../../onboard/client.js';
import { summarise, estimate, pipeline, commissionText, demoRows } from './aff-core.mjs';

const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const SITE = 'https://roamwise.co.in';
const istToday = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const num = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const pct = (v) => (v == null ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%');
let cat = { offers: [], placements: {}, disclosure: '' }, rows = [], off = [], sum = null;

const live = () => cat.offers.filter((o) => o.status === 'live' && /^https:\/\//.test(o.url || ''));
const nameOf = (id) => (cat.offers.find((o) => o.id === id) || {}).name || id;
const placeName = (id) => cat.placements[id] || id;
function goLink(id, placement, campaign) {
  const c = String(campaign || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return SITE + '/go/?o=' + encodeURIComponent(id) + '&p=' + placement + (c ? '&c=' + c : '');
}

function kpis() {
  const e = calcNow();
  const tiles = [
    ['Clicks · 7 days', num(sum.week.clicks), num(sum.week.views) + ' card views'],
    ['Clicks · 30 days', num(sum.totals.clicks), num(sum.totals.views) + ' card views'],
    ['Card click rate', pct(sum.cardCtr), 'Tusk and in-page cards'],
    ['Programmes', live().length + ' live', pipeline(cat.offers).length + ' to join next'],
    ['Steady monthly, if…', rs(e.steadyMonthly), 'estimate from your assumptions']
  ];
  $('kpis').innerHTML = tiles.map(([a, b, c]) => '<div class="af-kpi"><small>' + esc(a) + '</small><b>' + esc(b) + '</b><span>' + esc(c) + '</span></div>').join('');
}

function chart() {
  const d = sum.byDay, W = 640, H = 290, L = 30, B = 22, T = 10, w = (W - L - 6) / d.length;
  const maxC = Math.max(1, ...d.map((x) => x.clicks)), maxV = Math.max(1, ...d.map((x) => x.views));
  const y = (v, max) => T + (H - T - B) * (1 - v / max);
  const bars = d.map((x, i) => '<rect class="bar" x="' + (L + i * w + 1.5).toFixed(1) + '" y="' + y(x.clicks, maxC).toFixed(1) + '" width="' + Math.max(1, w - 3).toFixed(1) + '" height="' + (H - B - y(x.clicks, maxC)).toFixed(1) + '" rx="2"><title>' + x.key + ': ' + x.clicks + ' clicks, ' + x.views + ' views</title></rect>').join('');
  const line = d.map((x, i) => (L + i * w + w / 2).toFixed(1) + ',' + y(x.views, maxV).toFixed(1)).join(' ');
  const ticks = [0, 0.5, 1].map((f) => '<text x="' + (L - 5) + '" y="' + (y(maxC * f, maxC) + 3).toFixed(1) + '" text-anchor="end">' + Math.round(maxC * f) + '</text><line x1="' + L + '" x2="' + W + '" y1="' + y(maxC * f, maxC).toFixed(1) + '" y2="' + y(maxC * f, maxC).toFixed(1) + '" stroke="rgba(255,255,255,.07)"/>').join('');
  const labels = d.map((x, i) => (i % 5 === 0 || i === d.length - 1 ? '<text x="' + (L + i * w + w / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + x.key.slice(8) + '/' + x.key.slice(5, 7) + '</text>' : '')).join('');
  $('chart').innerHTML = sum.totals.clicks + sum.totals.views === 0
    ? '<p class="af-note">No views or clicks counted yet. Numbers appear here after the first visitor sees or opens a partner offer.</p>'
    : '<svg class="af-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Clicks and card views per day for the last 30 days"><defs><linearGradient id="afGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4d08f"/><stop offset="1" stop-color="#c8913e"/></linearGradient></defs>' + ticks + bars + '<polyline class="line" points="' + line + '"/>' + labels + '</svg>';
}

function table(list, label, namer) {
  if (!list.length) return '<p class="af-note">Nothing counted yet.</p>';
  const max = Math.max(1, ...list.map((r) => r.clicks));
  return '<table class="af"><thead><tr><th>' + label + '</th><th class="n">Card views</th><th class="n">Clicks</th><th class="n">Card rate</th></tr></thead><tbody>' + list.map((r) =>
    '<tr><td>' + esc(namer(r.key)) + '<div class="af-meter"><i style="width:' + Math.round((r.clicks / max) * 100) + '%"></i></div></td><td class="n">' + (r.views ? num(r.views) : '—') + '</td><td class="n">' + num(r.clicks) + '</td><td class="n">' + pct(r.ctr) + '</td></tr>').join('') + '</tbody></table>';
}

function calcNow() {
  return estimate({ clicks: $('cClicks').value, conversionPct: $('cConv').value, planValue: $('cPlan').value, commissionPct: $('cRate').value, months: $('cMonths').value });
}
function calc() {
  const e = calcNow();
  $('calc').innerHTML = [
    [e.customers.toLocaleString('en-IN', { maximumFractionDigits: 1 }), 'new paying customers a month'],
    [rs(e.firstMonth), 'commission in month 1'],
    [rs(e.steadyMonthly), 'a month once it levels off'],
    [rs(e.yearTotal), 'first 12 months, total']
  ].map(([a, b]) => '<div><b>' + esc(a) + '</b><small>' + esc(b) + '</small></div>').join('');
  if (sum) kpis();
}
function pickOffer() {
  const o = cat.offers.find((x) => x.id === $('cOffer').value) || {};
  $('cRate').value = (o.commission && o.commission.unit === 'percent' && o.commission.rate) || 0;
  const clicks = sum ? (sum.byOffer.find((r) => r.key === o.id) || {}).clicks || 0 : 0;
  $('cClicks').value = clicks;
  calc();
}

function liveCards() {
  $('live').innerHTML = live().map((o) => {
    const links = ['email', 'push', 'social', 'direct'].map((p) => '<div class="af-link"><span style="width:92px;color:var(--mut)">' + esc(placeName(p).replace(/^Link /, '').replace(/^in an? /, '')) + '</span><code>' + esc(goLink(o.id, p)) + '</code><button class="ob-btn alt small" type="button" data-copy="' + esc(goLink(o.id, p)) + '">Copy</button></div>').join('');
    return '<div class="af-offer"><h3>' + esc(o.name) + ' <span class="af-pill live">live</span> <span class="af-pill">' + esc(commissionText(o.commission)) + '</span></h3>'
      + '<div class="ob-hint">' + esc((o.commission || {}).note || '') + '</div>'
      + '<div class="af-links">' + links + '</div>'
      + (o.rules && o.rules.length ? '<ul class="af-rules">' + o.rules.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul>' : '') + '</div>';
  }).join('') || '<p class="af-note">No programme is live yet.</p>';
}
function pipe() {
  const list = pipeline(cat.offers);
  $('pipe').innerHTML = '<table class="af"><thead><tr><th>Programme</th><th>Commission (as published)</th><th>Checked</th><th></th></tr></thead><tbody>' + list.map((o) =>
    '<tr><td><b>' + esc(o.name) + '</b><br><span class="af-pill apply">' + esc(o.category) + '</span></td><td>' + esc(commissionText(o.commission)) + '<div class="ob-hint" style="margin:2px 0 0">' + esc((o.commission || {}).note || '') + '</div></td><td>' + esc(o.checked) + '</td><td>'
    + (o.applyUrl ? '<a class="ob-btn alt small" href="' + esc(o.applyUrl) + '" target="_blank" rel="noopener">Apply</a>' : '<span class="af-note">see REVENUE-INTEGRATIONS.md</span>') + '</td></tr>').join('') + '</tbody></table>';
}
function switches() {
  const row = (key, label) => '<label class="af-switch"><input type="checkbox" data-sw="' + esc(key) + '"' + (off.includes(key) ? '' : ' checked') + '> ' + esc(label) + '</label>';
  $('switches').innerHTML = row('tusk', 'Cards under Ailon Tusk answers') + row('inline', 'Cards inside pages (Memories, Nomads)') + live().map((o) => row('offer:' + o.id, 'Programme: ' + o.name)).join('');
}
function builder() { $('bUrl').textContent = goLink($('bOffer').value, $('bPlace').value, $('bCamp').value); }

function draw() {
  sum = summarise(rows, { today: istToday(), days: 30 });
  const opts = live().map((o) => '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>').join('');
  $('cOffer').innerHTML = opts; $('bOffer').innerHTML = opts;
  $('discl').textContent = cat.disclosure || '';
  pickOffer(); kpis(); chart();
  $('placements').innerHTML = table(sum.byPlacement, 'Placement', placeName);
  $('offers').innerHTML = table(sum.byOffer, 'Programme', nameOf);
  $('campaigns').innerHTML = table(sum.byCampaign, 'Campaign', (k) => k);
  liveCards(); pipe(); switches(); builder();
  $('app').hidden = false;
}

async function load() {
  cat = await (await fetch('/data/partner-offers.json', { cache: 'no-cache' })).json();
  if (DEMO) { rows = demoRows(istToday()); $('demo').hidden = false; return draw(); }
  const [stats, cfg] = await Promise.all([api('aff/stats?days=90'), fetch(API + '/aff/config').then((r) => r.json()).catch(() => ({ off: [] }))]);
  off = Array.isArray(cfg.off) ? cfg.off : [];
  if (stats.status === 401 || stats.status === 403) { $('msg').className = 'ob-msg bad'; $('msg').textContent = 'This account is not an admin.'; return; }
  rows = (stats.data && stats.data.rows) || [];
  if (!stats.ok) { $('msg').className = 'ob-msg bad'; $('msg').textContent = 'Counters are not reachable yet (the Worker may still be deploying). Showing the programme list only.'; }
  else if (stats.data.note) { $('msg').className = 'ob-msg'; $('msg').textContent = stats.data.note; }
  draw();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1200); } catch (_) { prompt('Copy this link', b.dataset.copy); }
});
['cClicks', 'cConv', 'cPlan', 'cRate', 'cMonths'].forEach((id) => $(id).addEventListener('input', calc));
$('cOffer').addEventListener('change', pickOffer);
['bOffer', 'bPlace', 'bCamp'].forEach((id) => $(id).addEventListener('input', builder));
$('bCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('bUrl').textContent); $('bCopy').textContent = 'Copied'; setTimeout(() => { $('bCopy').textContent = 'Copy'; }, 1200); } catch (_) { prompt('Copy this link', $('bUrl').textContent); } });
$('saveSw').addEventListener('click', async () => {
  const next = [...document.querySelectorAll('[data-sw]')].filter((c) => !c.checked).map((c) => c.dataset.sw);
  if (DEMO) { $('msg').className = 'ob-msg'; $('msg').textContent = 'Preview only: switches are not saved in demo mode.'; return; }
  const r = await api('aff/config', { method: 'POST', body: { off: next } });
  $('msg').className = 'ob-msg ' + (r.ok ? 'ok' : 'bad');
  $('msg').textContent = r.ok ? 'Saved. Visitors see the change within 5 minutes.' : 'Could not save the switches (' + (r.status || 'offline') + ').';
  if (r.ok) off = r.data.off || next;
});

if (DEMO) load().catch((err) => { $('msg').className = 'ob-msg bad'; $('msg').textContent = 'Could not load the catalogue: ' + err.message; });
else {
  initAuth();
  $('g').onclick = () => googleSignIn().catch((e) => { $('msg').textContent = e.message; });
  onUser((u) => { $('signin').hidden = !!u; $('who').textContent = u ? u.email : ''; if (u) load().catch((err) => { $('msg').className = 'ob-msg bad'; $('msg').textContent = 'Could not load: ' + err.message; }); else $('app').hidden = true; });
}
