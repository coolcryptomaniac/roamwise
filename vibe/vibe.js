/* RoamWise Vibe Match page. Logic lives in vibe-core.mjs; this file only renders and shares.
   Design owns colours through CSS variables (--vb-*), which the share card reads too. */
import {
  QUESTIONS, AXES, profileFrom, personaFor, personaById, matchCatalogue, outboundUrl,
  shareLink, shareText, whatsappLink, eventPayload
} from './vibe-core.mjs';

const $ = id => document.getElementById(id);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const SUPPORT_WA = '919987379730';
const AXIS_LABEL = { social: ['Solo', 'Crowd'], pace: ['Slow', 'Packed'], thrill: ['Calm', 'Thrill'], plan: ['Spontaneous', 'Planned'], comfort: ['Shoestring', 'Comfort'] };
const STORE = 'rwVibeResult';

const state = { i: 0, answers: {}, profile: null, persona: null, type: 'trip', catalogue: [], learned: null };
const EVENTS_URL = 'https://roamwise-api.founder-f53.workers.dev/vibe/event';

/* Anonymous learning counters: persona + listing id + kind only. Never blocks the visitor. Off in preview. */
function countVibe(kind, itemId) {
  if (preview) return;
  const body = eventPayload(kind, state.persona && state.persona.id, itemId);
  if (!body) return;
  try { if (navigator.sendBeacon && navigator.sendBeacon(EVENTS_URL, JSON.stringify(body))) return; } catch { /* fall through */ }
  try { fetch(EVENTS_URL, { method: 'POST', body: JSON.stringify(body), keepalive: true, mode: 'no-cors' }); } catch { /* best effort */ }
}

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

function finish(fresh = true) {
  state.profile = profileFrom(state.answers);
  const res = personaFor(state.profile);
  state.persona = res.main;
  try { localStorage.setItem(STORE, JSON.stringify({ answers: state.answers, at: Date.now() })); } catch { /* ignore */ }
  renderResult(res);
  if (fresh) countVibe('result');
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
  loadArt(); // warm the card art so sharing is instant
  show('result');
  renderMatches();
  $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* ---------- share card (canvas) ---------- */
function cssVar(name, fallback) { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; }
function wrapLines(ctx, text, maxW) {
  const words = text.split(' '), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
let artPromise = null;
function loadArt() {
  if (!artPromise) artPromise = new Promise(res => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = 'art/himalaya-cinematic.webp'; });
  return artPromise;
}
/* Cinematic card, 1080x1350, per ChatGPT's SHARE-CARD-MEASUREMENTS (V2). Falls back to the gradient if the art fails. */
async function drawCard() {
  const c = $('cardCanvas'), ctx = c.getContext('2d'), p = state.persona, W = c.width, H = c.height;
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch { /* draw anyway */ }
  const gold = cssVar('--vb-card-accent', '#e8c37a'), ink = cssVar('--vb-card-ink', '#ffffff'), navy = '#0f1a2e';
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, cssVar('--vb-card-a', '#1b1145')); g.addColorStop(1, cssVar('--vb-card-b', '#0b5c63'));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const img = await loadArt();
  if (img) { // cover fit, centred horizontally, crop biased upward to keep the peaks
    const sc = Math.max(W / img.width, H / img.height), dw = img.width * sc, dh = img.height * sc;
    ctx.drawImage(img, (W - dw) / 2, Math.min(0, (H - dh) * 0.3), dw, dh);
    const s = ctx.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, 'rgba(12,24,40,.10)'); s.addColorStop(0.28, 'rgba(12,24,40,.10)'); s.addColorStop(0.5, 'rgba(12,28,44,.55)'); s.addColorStop(0.75, 'rgba(13,40,48,.92)'); s.addColorStop(1, 'rgba(13,40,48,.95)');
    ctx.fillStyle = s; ctx.fillRect(0, 0, W, H);
  }
  ctx.strokeStyle = gold; ctx.lineWidth = 3; roundRect(ctx, 38, 38, W - 76, H - 76, 28); ctx.stroke();
  ctx.lineWidth = 1; roundRect(ctx, 52, 52, W - 104, H - 104, 19); ctx.stroke();
  ctx.fillStyle = 'rgba(12,20,36,.92)'; roundRect(ctx, 280, 85, 520, 73, 10); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = gold; ctx.font = '700 28px Outfit, sans-serif'; ctx.fillText('ROAMWISE VIBE MATCH', W / 2, 122);
  ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(540, 456, 141, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = navy; ctx.beginPath(); ctx.arc(540, 456, 126, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = ink; ctx.font = '150px serif'; ctx.fillText(p.emoji, 540, 466);
  ctx.fillStyle = gold; ctx.font = '700 24px Outfit, sans-serif'; ctx.fillText('YOUR TRAVEL PERSONALITY', W / 2, 621);
  ctx.fillStyle = ink; let size = 78; ctx.font = '800 ' + size + 'px Outfit, sans-serif';
  while (ctx.measureText(p.name).width > 920 && size > 54) { size -= 4; ctx.font = '800 ' + size + 'px Outfit, sans-serif'; }
  ctx.fillText(p.name, W / 2, 680);
  ctx.font = 'italic 400 40px Outfit, sans-serif'; let y = 770;
  for (const l of wrapLines(ctx, p.line, 880)) { ctx.fillText(l, W / 2, y); y += 50; }
  ctx.font = '600 28px Outfit, sans-serif'; y = Math.max(y + 40, 863);
  for (const t of p.traits) {
    ctx.fillStyle = 'rgba(15,26,46,.88)'; roundRect(ctx, 238, y - 27, 604, 54, 8); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = ink; ctx.fillText(t, W / 2, y); y += 66;
  }
  ctx.strokeStyle = gold; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(128, 1149); ctx.lineTo(952, 1149); ctx.stroke();
  ctx.fillStyle = gold; ctx.font = '700 37px Outfit, sans-serif'; ctx.fillText('Discover your travel vibe', W / 2, 1195);
  ctx.fillStyle = ink; ctx.font = '500 30px Outfit, sans-serif'; ctx.fillText('roamwise.co.in/vibe', W / 2, 1247);
  ctx.textBaseline = 'alphabetic';
  return new Promise(r => c.toBlob(r, 'image/png'));
}
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }

$('shareBtn').addEventListener('click', async () => {
  countVibe('share');
  const p = state.persona, link = shareLink(p.id, refCode()), text = shareText(p, link);
  try {
    const blob = await drawCard(); const file = new File([blob], 'roamwise-vibe-' + p.id + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text, title: 'My travel vibe' }); return; }
    if (navigator.share) { await navigator.share({ text, url: link, title: 'My travel vibe' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open(whatsappLink(text), '_blank', 'noopener');
});
$('dlBtn').addEventListener('click', async () => {
  countVibe('share');
  const blob = await drawCard(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'roamwise-vibe-' + state.persona.id + '.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
$('copyBtn').addEventListener('click', async () => {
  countVibe('share');
  const link = shareLink(state.persona.id, refCode());
  try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { prompt('Copy this link', link); }
});

/* ---------- matches ---------- */
function money(n) { return Number.isFinite(n) ? '₹' + Math.round(n).toLocaleString('en-IN') : ''; }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function checkedOn(d) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] : ''; }
function cardHtml(m) {
  const e = m.e, who = e.type === 'trip' ? e.operator : e.chain;
  const meta = [e.place, e.days ? e.days + ' days' : '', e.groupAge ? 'ages ' + e.groupAge : '', e.groupSize ? 'group of ' + e.groupSize : ''].filter(Boolean).map(esc).join(' · ');
  const rating = m.rating ? '<span class="vb-rate">★ ' + m.rating.score + ' <small>(' + m.rating.count + ')</small></span>' : '<span class="vb-rate none">No RoamWise reviews yet</span>';
  const href = outboundUrl(e.url, state.persona.id);
  return '<article class="vb-item' + (e.sample ? ' sample' : '') + '"><div class="vb-score"><b>' + m.score + '</b><small>vibe fit</small></div>'
    + '<div class="vb-body"><h3>' + esc(e.name) + (m.safe ? ' <span title="Registration and insurance shown to RoamWise">🛡️</span>' : '') + '</h3>'
    + '<p>' + (who ? esc(who) + ' · ' : '') + meta + '</p><p>' + rating + (e.priceFrom ? ' · about <b>' + money(e.priceFrom) + '</b>' + (e.type === 'hostel' ? '/night' : '') + (checkedOn(e.checked) ? ' <small>(' + (m.stale ? 'price may be out of date, ' : '') + 'checked ' + checkedOn(e.checked) + ', changes by date)</small>' : '') : '') + '</p></div>'
    + (href && !e.sample ? '<a class="vb-btn small" href="' + esc(href) + '" data-item="' + esc(e.id || '') + '" target="_blank" rel="noopener sponsored">View</a>' : '<span class="vb-tag">Sample</span>') + '</article>';
}
function renderMatches() {
  if (!state.persona) return;
  const filters = { type: state.type, maxPrice: Number($('maxPrice').value) || 0, place: $('placeQ').value };
  const list = matchCatalogue(state.profile, state.persona, state.catalogue, filters, preview, state.learned).slice(0, 12);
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

$('waBtn').addEventListener('click', () => countVibe('share'));

/* ---------- boot ---------- */
async function loadCatalogue() {
  const get = f => fetch(f, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [cat, learned] = await Promise.all([get('catalog.json'), get('learned.json')]);
  state.catalogue = cat && Array.isArray(cat.entries) ? cat.entries : [];
  state.learned = learned && learned.personas ? learned : null;
  renderMatches();
}
$('list').addEventListener('click', e => { const a = e.target.closest('a[data-item]'); if (a) countVibe('click', a.dataset.item); });
function boot() {
  rememberIncomingRef();
  const friend = personaById(params.get('p'));
  if (friend) { $('friendLine').hidden = false; $('friendLine').textContent = 'Your friend is a ' + friend.emoji + ' ' + friend.name + '. What are you?'; }
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.answers && !friend) { state.answers = saved.answers; finish(false); }
  } catch { /* fresh start */ }
  loadCatalogue();
}
boot();
