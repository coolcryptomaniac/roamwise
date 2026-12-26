/* RoamWise Vibe Match page. Logic lives in vibe-core.mjs; this file only renders and shares.
   Design owns colours through CSS variables (--vb-*), which the share card reads too. */
import {
  QUESTIONS, AXES, profileFrom, personaFor, personaById, matchCatalogue, outboundUrl,
  shareLink, shareText, whatsappLink
} from './vibe-core.mjs';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const SUPPORT_WA = '919987379730';
const AXIS_LABEL = { social: ['Solo', 'Crowd'], pace: ['Slow', 'Packed'], thrill: ['Calm', 'Thrill'], plan: ['Spontaneous', 'Planned'], comfort: ['Shoestring', 'Comfort'] };
const STORE = 'rwVibeResult';

const state = { i: 0, answers: {}, profile: null, persona: null, type: 'trip', catalogue: [] };

/* Referral code: only the visitor's own code (cached by the main app's invite loop). A friend's code is
   remembered separately as the inbound referral and never re-shared as if it were ours. */
function refCode() {
  try { if (typeof window.rwMyRefCode === 'function') return window.rwMyRefCode() || ''; } catch { /* optional */ }
  return '';
}
const supportWa = text => 'https://wa.me/' + SUPPORT_WA + '?text=' + encodeURIComponent(text);
function rememberIncomingRef() {
  const r = params.get('ref');
  if (r && /^RW[A-Z2-7]{8}$/.test(r)) { try { localStorage.setItem('rwInboundRef', r); } catch { /* storage may be off */ } }
}

function show(id) { for (const s of ['hero', 'quiz', 'result', 'matches']) $(s).hidden = !(s === id || (id === 'result' && s === 'matches')); }

/* ---------- quiz ---------- */
function renderQuestion() {
  const q = QUESTIONS[state.i];
  $('stepLabel').textContent = 'Question ' + (state.i + 1) + ' of ' + QUESTIONS.length;
  $('qText').textContent = q.text;
  $('progress').setAttribute('aria-valuenow', String(state.i));
  $('progressBar').style.width = (100 * state.i / QUESTIONS.length) + '%';
  $('qOptions').innerHTML = q.options.map(o => '<button type="button" data-o="' + o.id + '" class="' + (state.answers[q.id] === o.id ? 'on' : '') + '">' + esc(o.label) + '</button>').join('');
  $('backBtn').hidden = state.i === 0;
  const first = $('qOptions').querySelector('button'); if (first) first.focus({ preventScroll: true });
}
$('qOptions').addEventListener('click', e => {
  const b = e.target.closest('button[data-o]'); if (!b) return;
  state.answers[QUESTIONS[state.i].id] = b.dataset.o;
  if (state.i < QUESTIONS.length - 1) { state.i++; renderQuestion(); } else finish();
});
$('backBtn').addEventListener('click', () => { if (state.i > 0) { state.i--; renderQuestion(); } });
$('startBtn').addEventListener('click', () => { state.i = 0; state.answers = {}; show('quiz'); renderQuestion(); });
$('retakeBtn').addEventListener('click', () => { try { localStorage.removeItem(STORE); } catch { /* ignore */ } state.i = 0; state.answers = {}; show('quiz'); renderQuestion(); });

function finish() {
  state.profile = profileFrom(state.answers);
  const res = personaFor(state.profile);
  state.persona = res.main;
  try { localStorage.setItem(STORE, JSON.stringify({ answers: state.answers, at: Date.now() })); } catch { /* ignore */ }
  renderResult(res);
}

/* ---------- result ---------- */
function renderResult(res) {
  const p = res.main;
  $('rEmoji').textContent = p.emoji; $('rName').textContent = p.name; $('rLine').textContent = p.line;
  $('rTraits').innerHTML = p.traits.map(t => '<li>' + esc(t) + '</li>').join('');
  $('rFit').textContent = res.fit + '% match · a little bit ' + res.runnerUp.emoji + ' ' + res.runnerUp.name;
  $('rAxes').innerHTML = AXES.map(a => '<div class="vb-axis"><span>' + AXIS_LABEL[a][0] + '</span><b><i style="left:' + (state.profile[a] * 10) + '%"></i></b><span>' + AXIS_LABEL[a][1] + '</span></div>').join('');
  const link = shareLink(p.id, refCode());
  $('waBtn').href = whatsappLink(shareText(p, link));
  $('navMatches').hidden = false;
  show('result');
  renderMatches();
  $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* ---------- share card (canvas) ---------- */
function cssVar(name, fallback) { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; }
function wrap(ctx, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = t; }
  if (line) ctx.fillText(line, x, y); return y + lh;
}
function drawCard() {
  const c = $('cardCanvas'), ctx = c.getContext('2d'), p = state.persona, W = c.width, H = c.height;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, cssVar('--vb-card-a', '#1b1145')); g.addColorStop(1, cssVar('--vb-card-b', '#0b5c63'));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = cssVar('--vb-card-ink', '#ffffff');
  ctx.font = '600 38px Outfit, sans-serif'; ctx.globalAlpha = 0.8; ctx.fillText('MY TRAVEL VIBE', W / 2, 170); ctx.globalAlpha = 1;
  ctx.font = '220px serif'; ctx.fillText(p.emoji, W / 2, 470);
  ctx.font = '800 104px Outfit, sans-serif'; let y = wrap(ctx, p.name, W / 2, 640, W - 160, 112);
  ctx.font = 'italic 500 48px Outfit, sans-serif'; y = wrap(ctx, '"' + p.line + '"', W / 2, y + 20, W - 200, 60);
  ctx.font = '500 42px Outfit, sans-serif'; y += 40;
  for (const t of p.traits) { ctx.fillText('· ' + t + ' ·', W / 2, y); y += 66; }
  ctx.fillStyle = cssVar('--vb-card-accent', '#ffd166'); ctx.font = '700 46px Outfit, sans-serif';
  ctx.fillText('What are you? roamwise.co.in/vibe', W / 2, H - 120);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }

$('shareBtn').addEventListener('click', async () => {
  const p = state.persona, link = shareLink(p.id, refCode()), text = shareText(p, link);
  try {
    const blob = await drawCard(); const file = new File([blob], 'roamwise-vibe-' + p.id + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text, title: 'My travel vibe' }); return; }
    if (navigator.share) { await navigator.share({ text, url: link, title: 'My travel vibe' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open(whatsappLink(text), '_blank', 'noopener');
});
$('dlBtn').addEventListener('click', async () => {
  const blob = await drawCard(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'roamwise-vibe-' + state.persona.id + '.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
$('copyBtn').addEventListener('click', async () => {
  const link = shareLink(state.persona.id, refCode());
  try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { prompt('Copy this link', link); }
});

/* ---------- matches ---------- */
function money(n) { return Number.isFinite(n) ? '₹' + n.toLocaleString('en-IN') : ''; }
function cardHtml(m) {
  const e = m.e, who = e.type === 'trip' ? e.operator : e.chain;
  const meta = [e.place, e.days ? e.days + ' days' : '', e.groupAge ? 'ages ' + e.groupAge : '', e.groupSize ? 'group of ' + e.groupSize : ''].filter(Boolean).map(esc).join(' · ');
  const rating = m.rating ? '<span class="vb-rate">★ ' + m.rating.score + ' <small>(' + m.rating.count + ')</small></span>' : '<span class="vb-rate none">No RoamWise reviews yet</span>';
  const href = outboundUrl(e.url, state.persona.id);
  return '<article class="vb-item' + (e.sample ? ' sample' : '') + '"><div class="vb-score"><b>' + m.score + '</b><small>vibe fit</small></div>'
    + '<div class="vb-body"><h3>' + esc(e.name) + (m.safe ? ' <span title="Registration and insurance shown to RoamWise">🛡️</span>' : '') + '</h3>'
    + '<p>' + (who ? esc(who) + ' · ' : '') + meta + '</p><p>' + rating + (e.priceFrom ? ' · from <b>' + money(e.priceFrom) + '</b>' : '') + '</p></div>'
    + (href && !e.sample ? '<a class="vb-btn small" href="' + esc(href) + '" target="_blank" rel="noopener sponsored">View</a>' : '<span class="vb-tag">Sample</span>') + '</article>';
}
function renderMatches() {
  if (!state.persona) return;
  const filters = { type: state.type, maxPrice: Number($('maxPrice').value) || 0, place: $('placeQ').value };
  const list = matchCatalogue(state.profile, state.persona, state.catalogue, filters, preview).slice(0, 12);
  const what = state.type === 'trip' ? 'group trips' : 'hostels';
  $('list').innerHTML = list.length ? list.map(cardHtml).join('')
    : '<div class="vb-empty"><p>We are adding verified ' + what + ' for your vibe right now.</p><a class="vb-btn small" target="_blank" rel="noopener" href="' + esc(supportWa('Hi RoamWise, I am a ' + state.persona.name + ' looking for ' + what + '. Please send me options.')) + '">Get options on WhatsApp</a></div>';
}
document.querySelector('.vb-tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-type]'); if (!b) return;
  state.type = b.dataset.type;
  for (const t of document.querySelectorAll('.vb-tabs button')) { const on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
  renderMatches();
});
$('maxPrice').addEventListener('change', renderMatches);
$('placeQ').addEventListener('input', renderMatches);
$('listYours').href = supportWa('Hi RoamWise, I run group trips / a hostel and want to be listed on Vibe Match.');

/* ---------- boot ---------- */
async function loadCatalogue() {
  try { const r = await fetch('catalog.json', { cache: 'no-cache' }); const j = await r.json(); state.catalogue = Array.isArray(j.entries) ? j.entries : []; }
  catch { state.catalogue = []; }
  renderMatches();
}
function boot() {
  rememberIncomingRef();
  const friend = personaById(params.get('p'));
  if (friend) { $('friendLine').hidden = false; $('friendLine').textContent = 'Your friend is a ' + friend.emoji + ' ' + friend.name + '. What are you?'; }
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.answers && !friend) { state.answers = saved.answers; finish(); }
  } catch { /* fresh start */ }
  loadCatalogue();
}
boot();
