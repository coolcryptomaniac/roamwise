/* RoamWise Match: swipe deck for creators x stays (page: creators/swipe.html).
   Server: worker/handlers/match-swipe.js (deck, likes with plan limits, report/block).
   On-device learning and streaks: creators/swipe-core.mjs (passes never leave the device). */
import { KEY, emptyState, learn, rank, tasteLine, touchDay, canRewind, rewind } from './swipe-core.mjs';

const CFG = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', storageBucket: 'roamwisepro.firebasestorage.app', messagingSenderId: '299014744987', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
const API = (window.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let auth = null, user = null, data = null, tags = {}, queue = [], all = [], busy = false, previewRole = '';
let state = load();

function load(){ try{ return Object.assign(emptyState(), JSON.parse(localStorage.getItem(KEY) || '{}')); }catch(_){ return emptyState(); } }
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(_){ /* private mode */ } }
function status(t){ $('swStatus').textContent = t; $('swStatus').hidden = !t; }
function buzz(ms){ try{ const H = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Haptics; if(H) H.impact({ style: ms > 20 ? 'MEDIUM' : 'LIGHT' }); else if(navigator.vibrate) navigator.vibrate(ms); }catch(_){ /* no haptics */ } }

async function token(){ return user ? user.getIdToken() : ''; }
async function api(path, opts = {}){
  const t = await token(), h = { 'content-type': 'application/json' };
  if(t) h.authorization = 'Bearer ' + t;
  const r = await fetch(API + path, { ...opts, headers: h });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}

/* ---------- cards ---------- */
const EMOJI = { food: '🍜', mountains: '🏔', culture: '🎎', budget: '🎒', wellness: '🧘', yoga: '🧘', adventure: '🧗', trek: '🥾', luxury: '🥂', spiritual: '🕉', himalayan: '🏔', art: '🎨', music: '🎶', photography: '📸', family: '👨‍👩‍👧', couple: '💑', wedding: '💍' };
function initials(n){ return String(n || '?').split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase(); }
function hue(k){ let h = 0; for(const c of k) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function tagChip(t){ const d = tags[t]; return d ? `<span class="sw-tag t-${esc(t)}" title="${esc(d.why)}">${esc(d.icon)} ${esc(d.label)}</span>` : ''; }
function why(c){
  const out = [];
  if((c.tags || []).includes('likedYou')) out.push('They already liked you');
  const needs = (c.offer && c.offer.needs) || [];
  if(needs.length) out.push('Looking for ' + needs.slice(0, 2).join(' & ') + ' creators');
  if(c.offer && c.offer.nights) out.push(c.offer.nights + ' hosted night' + (c.offer.nights > 1 ? 's' : '') + (c.offer.weekdaysOnly ? ' (weekdays)' : ''));
  if(c.offer && c.offer.cashMax) out.push('Cash up to ₹' + Number(c.offer.cashMax).toLocaleString('en-IN'));
  if(c.role === 'creator' && c.modes && c.modes.length) out.push('Open to ' + c.modes.map((m) => (m === 'barter' ? 'hosted barter' : m)).join(', '));
  const t = tasteLine(state, 5), hit = (c.themes || []).filter((x) => t.includes(x));
  if(hit.length) out.push('You often like ' + hit.slice(0, 2).join(' & '));
  return out.slice(0, 3);
}
function cardHtml(c, i){
  const pics = (c.photos && c.photos.length ? c.photos : c.photo ? [c.photo] : []).slice(0, 4);
  const bars = pics.length > 1 ? `<div class="sw-bars">${pics.map((_, n) => `<i class="${n ? '' : 'on'}"></i>`).join('')}</div>` : '';
  const art = `<div class="sw-art" style="--h:${hue(c.key)}"><b>${esc(initials(c.name))}</b><span>${(c.themes || []).slice(0, 3).map((t) => EMOJI[t] || '').join(' ')}</span></div>`;
  const img = art + (pics.length ? bars + pics.map((p, n) => `<img src="${esc(p)}" alt="" class="${n ? '' : 'on'}" loading="${i || n ? 'lazy' : 'eager'}" draggable="false" referrerpolicy="no-referrer" onerror="this.remove()">`).join('') : '');
  const chips = (c.tags || []).slice(0, 4).map(tagChip).join('');
  const reasons = why(c).map((r) => `<li>${esc(r)}</li>`).join('');
  return `<article class="sw-card${(c.tags || []).includes('likedYou') ? ' liked-you' : ''}${c._explore ? ' wild' : ''}" data-key="${esc(c.key)}" data-i="${i}" style="--i:${i}" tabindex="${i ? -1 : 0}" aria-label="${esc(c.name)}">
    <div class="sw-media">${img}<div class="sw-shade"></div></div>
    <span class="sw-stamp s-like">COLLAB</span><span class="sw-stamp s-pass">PASS</span><span class="sw-stamp s-prio">PRIORITY</span>
    ${c._explore ? '<span class="sw-wild">🎲 Wildcard</span>' : ''}
    <div class="sw-info">
      <div class="sw-tags">${chips}</div>
      <h2>${esc(c.name)} <small>${esc(c.kind || '')}</small></h2>
      <p class="sw-place">${esc([c.place, c.region].filter(Boolean).join(', ') || (c.role === 'creator' ? 'Creator' : 'RoamWise partner stay'))}</p>
      ${c.blurb ? `<p class="sw-blurb">${esc(c.blurb)}</p>` : ''}
      ${reasons ? `<ul class="sw-why">${reasons}</ul>` : ''}
    </div>
  </article>`;
}
function render(){
  const deck = $('swDeck');
  deck.innerHTML = queue.slice(0, 3).map(cardHtml).reverse().join('');
  const top = topCard();
  if(top){ bindDrag(top); }
  $('swActions').hidden = !queue.length;
  if(!queue.length) empty();
  else $('swEmpty').hidden = true;
  meters();
}
const topCard = () => $('swDeck').querySelector('.sw-card[data-i="0"]');

function meters(){
  const s = $('swStreak'); s.hidden = !state.streak; s.querySelector('b').textContent = state.streak;
  const l = $('swLeft');
  if(data && data.left && Number.isFinite(data.left.likes)){ l.hidden = false; l.querySelector('b').textContent = data.left.likes; }
  const t = tasteLine(state);
  $('swTaste').hidden = !t.length; $('swTaste').innerHTML = t.length ? 'Learning your taste: <b>' + t.map(esc).join('</b> · <b>') + '</b>' : '';
  const r = data && data.allowances ? data.allowances.rewinds : 0;
  $('swRewind').disabled = !(r !== 0 && canRewind(state, r) && (state.history || []).some((h) => h.a === 'pass'));
}

function empty(){
  const e = $('swEmpty'); e.hidden = false;
  const t = tasteLine(state);
  e.innerHTML = `<div class="sw-done">🎒</div><h2>You're all caught up</h2>
    <p>${state.likes} like${state.likes === 1 ? '' : 's'} sent · 🔥 ${state.streak}-day streak. New ${previewRole === 'property' ? 'creators' : 'stays'} join every week, so check back tomorrow.</p>
    ${t.length ? `<p class="sw-hint">We'll show you more <b>${t.map(esc).join(', ')}</b>.</p>` : ''}
    <div class="sw-row"><a class="sw-cta" href="matches.html">See my matches</a><button class="sw-ghost" id="swShare">Invite a ${previewRole === 'property' ? 'creator' : 'stay'}</button></div>`;
  $('swShare').onclick = () => {
    const url = location.origin + '/creators/swipe.html';
    const text = 'Swipe to collab on RoamWise Match: creators and stays, contacts unlock only on a mutual yes.';
    if(navigator.share) navigator.share({ title: 'RoamWise Match', text, url }).catch(() => {}); else window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener');
  };
}

/* ---------- swiping ---------- */
function bindDrag(el){
  let x0 = 0, y0 = 0, dx = 0, dy = 0, down = false, moved = false;
  const set = () => {
    const rot = dx / 18;
    el.style.transform = `translate(${dx}px,${dy}px) rotate(${rot}deg)`;
    el.style.setProperty('--like', Math.max(0, Math.min(1, dx / 110)));
    el.style.setProperty('--pass', Math.max(0, Math.min(1, -dx / 110)));
    el.style.setProperty('--prio', Math.max(0, Math.min(1, -dy / 120 - Math.abs(dx) / 300)));
    const n = el.parentNode && el.parentNode.querySelector('.sw-card[data-i="1"]');
    if(n) n.style.setProperty('--lift', Math.min(1, Math.hypot(dx, dy) / 160));
  };
  el.addEventListener('pointerdown', (e) => { if(busy || e.button > 0) return; down = true; moved = false; x0 = e.clientX; y0 = e.clientY; el.setPointerCapture(e.pointerId); el.classList.add('drag'); });
  el.addEventListener('pointermove', (e) => { if(!down) return; dx = e.clientX - x0; dy = e.clientY - y0; if(Math.hypot(dx, dy) > 6) moved = true; requestAnimationFrame(set); });
  const up = () => {
    if(!down) return; down = false; el.classList.remove('drag');
    if(!moved){
      /* Tinder-style: tap the left or right edge of the photo to flip photos, the middle for details. */
      const imgs = el.querySelectorAll('.sw-media img'), r = el.getBoundingClientRect(), fx = (x0 - r.left) / r.width;
      if(imgs.length > 1 && (fx < 0.3 || fx > 0.7) && (y0 - r.top) / r.height < 0.6){
        let cur = [...imgs].findIndex((m) => m.classList.contains('on')); const nx = Math.max(0, Math.min(imgs.length - 1, cur + (fx > 0.5 ? 1 : -1)));
        if(nx === cur){ el.classList.add('nudge'); setTimeout(() => el.classList.remove('nudge'), 300); }
        imgs.forEach((m, k) => m.classList.toggle('on', k === nx)); el.querySelectorAll('.sw-bars i').forEach((b, k) => b.classList.toggle('on', k === nx)); buzz(6);
      } else details(queue[0]);
      dx = dy = 0; set(); return;
    }
    if(dx > 110) return decide('like'); if(dx < -110) return decide('pass'); if(dy < -130) return decide('priority');
    el.classList.add('spring'); dx = dy = 0; set(); setTimeout(() => el.classList.remove('spring'), 400);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

function fly(el, action){
  return new Promise((ok) => {
    if(!el){ ok(); return; }
    const w = innerWidth;
    const to = action === 'like' ? `translate(${w}px,-40px) rotate(28deg)` : action === 'pass' ? `translate(${-w}px,-20px) rotate(-26deg)` : 'translate(0,-120vh) rotate(-4deg) scale(1.05)';
    el.style.setProperty(action === 'like' ? '--like' : action === 'pass' ? '--pass' : '--prio', 1);
    el.classList.add('out'); el.style.transform = to;
    setTimeout(ok, reduced ? 10 : 360);
  });
}

async function decide(action){
  if(busy || !queue.length) return;
  const card = queue[0];
  if(action !== 'pass' && (!data || data.preview)) return joinPrompt(card);
  busy = true;
  buzz(action === 'priority' ? 30 : 12);
  const el = topCard();
  let res = { ok: true };
  if(action !== 'pass'){
    res = await api('/match/swipe', { method: 'POST', body: JSON.stringify({ to: card.key, action }) }).catch(() => ({ ok: false, error: 'offline' }));
    if(!res.ok){
      busy = false;
      if(el){ el.classList.add('spring'); el.style.transform = ''; ['--like', '--pass', '--prio'].forEach((p) => el.style.setProperty(p, 0)); }
      if(res.status === 429) return upsell(action, res);
      if(res.error === 'not_linked') return joinPrompt(card);
      return status(res.error === 'unavailable' ? 'This profile is not available.' : 'Could not send that. Check your connection and try again.');
    }
    if(data && data.left){ if(action === 'like') data.left.likes = res.left; }
  }
  await fly(el, action);
  state = learn(touchDay(state, today()), card, action); state.todaySwipes++; save();
  queue.shift(); busy = false; render(); status('');
  if(res.mutual) celebrate(card);
  else if(action === 'priority') toast('⭐ Priority like sent. ' + card.name + ' sees you first.');
}

/* ---------- sheets ---------- */
function sheet(html){ $('swSheetBody').innerHTML = html; $('swSheet').hidden = false; requestAnimationFrame(() => $('swSheet').classList.add('on')); }
function close(){ ['swSheet', 'swMatch'].forEach((id) => { const n = $(id); n.classList.remove('on'); setTimeout(() => { n.hidden = true; }, 220); }); }
document.addEventListener('click', (e) => { if(e.target.closest && (e.target.closest('[data-close]') || e.target.id === 'swSheet' || e.target.id === 'swMatch')) close(); });
function toast(t){ const n = document.createElement('div'); n.className = 'sw-toast'; n.textContent = t; document.body.appendChild(n); setTimeout(() => n.classList.add('on'), 10); setTimeout(() => { n.classList.remove('on'); setTimeout(() => n.remove(), 300); }, 2600); }

function details(c){
  if(!c) return;
  state = learn(state, c, 'info'); save();
  const list = (label, a) => (a && a.length ? `<p><b>${label}</b> ${a.map(esc).join(' · ')}</p>` : '');
  const o = c.offer || {};
  sheet(`<h3 id="swSheetH">${esc(c.name)} <small>${esc(c.kind || '')}</small></h3>
    <p class="sw-place">${esc([c.place, c.region].filter(Boolean).join(', '))}</p>
    <div class="sw-tags">${(c.tags || []).map(tagChip).join('')}</div>
    ${c.blurb ? `<p>${esc(c.blurb)}</p>` : ''}
    ${list('Niches', c.themes)}${list('Platforms', c.platforms)}${list('Services', c.services)}${list('Travels to', c.destinations)}
    ${c.role === 'property' ? `<p><b>Creator terms</b> ${o.openStatus === 'open' ? 'Open now' : 'Ask the property'}${o.nights ? ' · ' + o.nights + ' hosted night(s)' + (o.weekdaysOnly ? ', weekdays' : '') + (o.meals ? ', meals' : '') : ''}${o.cashMax ? ' · cash up to ₹' + Number(o.cashMax).toLocaleString('en-IN') : ''}${o.needs && o.needs.length ? ' · wants ' + o.needs.map(esc).join(', ') : ''}</p>` : ''}
    ${c.role === 'creator' && o.minimumCash ? `<p><b>Starts from</b> ₹${Number(o.minimumCash).toLocaleString('en-IN')} cash, or a hosted stay</p>` : ''}
    <p class="sw-hint">Every term is agreed in writing in RoamWise before anyone travels. No fees unless both sides confirm.</p>
    <div class="sw-row">${c.link ? `<a class="sw-ghost" href="${esc(c.link)}" target="_blank" rel="noopener">${c.role === 'property' ? 'See the stay' : 'See their profile'}</a>` : ''}<button class="sw-ghost warn" id="swReport">⚑ Report or block</button></div>`);
  $('swReport').onclick = () => report(c);
}

function report(c){
  if(!user) return joinPrompt(c);
  const reasons = [['fake', 'Fake or impersonating someone'], ['spam', 'Spam or selling something'], ['payment', 'Asked to pay outside RoamWise'], ['unsafe', 'Unsafe or threatening'], ['rude', 'Rude or harassing'], ['other', 'Something else'], ['block', 'Just block (no report)']];
  sheet(`<h3 id="swSheetH">Report or block ${esc(c.name)}</h3><p class="sw-hint">They are not told. You won't see them again. Reports are reviewed by RoamWise.</p>
    <div class="sw-reasons">${reasons.map(([k, l]) => `<label><input type="radio" name="rr" value="${k}"> ${l}</label>`).join('')}</div>
    <textarea id="swNote" maxlength="300" placeholder="Anything we should know? (optional)"></textarea>
    <button class="sw-cta" id="swSendReport">Send</button>`);
  $('swSendReport').onclick = async () => {
    const r = document.querySelector('input[name="rr"]:checked'); if(!r) return toast('Pick a reason');
    const res = await api('/match/report', { method: 'POST', body: JSON.stringify({ key: c.key, reason: r.value, note: $('swNote').value }) }).catch(() => ({}));
    close();
    if(res.ok){ queue = queue.filter((x) => x.key !== c.key); render(); toast(r.value === 'block' ? 'Blocked.' : 'Thanks. Reported and hidden.'); }
    else toast('Could not send. Please try again.');
  };
}

function safety(){
  sheet(`<h3 id="swSheetH">🛡 Safety centre</h3>
    <ol class="sw-rules">
      <li><b>Nothing personal before a mutual yes.</b> Phone, WhatsApp and email unlock only when both of you like each other.</li>
      <li><b>Never pay outside RoamWise</b> for a collaboration, a "booking deposit" or a "verification fee". Report it.</li>
      <li><b>Agree the brief in writing</b>: dates, nights, meals, deliverables, usage rights and any cash, before anyone travels.</li>
      <li><b>Look for ✔ Verified.</b> RoamWise has checked those listings or profiles.</li>
      <li><b>Share your trip.</b> Tell a friend where you are staying and when.</li>
      <li><b>Report anything off</b> from the card's ⚑ button. They are not told who reported.</li>
    </ol>
    <p class="sw-hint">Emergency: call 112. Problem with a collab: support@roamwise.co.in.</p>
    <button class="sw-cta" data-close>Got it</button>`);
  try{ localStorage.setItem('rw_match_safety_seen', '1'); }catch(_){ /* private mode */ }
}

function upsell(action, res){
  const what = action === 'priority' ? 'priority likes this week' : 'collab likes for today';
  sheet(`<h3 id="swSheetH">You've used your ${what}</h3>
    <p>Scarce likes keep every like meaningful. Members get more, and see who liked them first.</p>
    <table class="sw-plans"><tr><th></th><th>Free</th><th>Plus</th><th>Pro</th><th>Elite</th></tr>
      <tr><td>Likes a day</td><td>10</td><td>25</td><td>50</td><td>100</td></tr>
      <tr><td>Priority a week</td><td>1</td><td>3</td><td>5</td><td>10</td></tr>
      <tr><td>Rewinds a day</td><td>-</td><td>3</td><td>10</td><td>∞</td></tr>
      <tr><td>Liked you first</td><td>-</td><td>5</td><td>20</td><td>∞</td></tr></table>
    <p class="sw-hint">Founding members get Elite limits. Passing is always free and unlimited.</p>
    <div class="sw-row"><a class="sw-cta" href="${esc(res.upgrade || '/pricing.html#match-limits')}">See plans</a><button class="sw-ghost" data-close>Not now</button></div>`);
}

function joinPrompt(c){
  const creator = (c && c.role === 'property') || previewRole !== 'property';
  sheet(`<h3 id="swSheetH">${user ? 'One step to start matching' : 'Sign in to send collab likes'}</h3>
    <p>${user ? (creator ? 'Join the creator network with your public profile link. It takes a minute; your likes then go straight to the stays you pick.' : 'List your property free. Once it is live, your likes go straight to the creators you pick.') : 'Your likes are private until it is mutual. Sign in, then join as a creator or list your stay.'}</p>
    <div class="sw-row">${user ? '' : '<button class="sw-cta" id="swSignin">Sign in with Google</button>'}<a class="${user ? 'sw-cta' : 'sw-ghost'}" href="${creator ? 'match.html?role=creator' : '/partner/join/?source=match'}">${creator ? 'Join as a creator' : 'List my stay free'}</a></div>`);
  const b = $('swSignin');
  if(b) b.onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(close).catch((e) => toast('Sign-in failed: ' + (e.code || e.message)));
}

/* ---------- celebration ---------- */
function celebrate(c){
  buzz(60);
  $('swMatchAv').innerHTML = `<span style="--h:${hue(c.key)}">${c.photo ? `<img src="${esc(c.photo)}" alt="">` : esc(initials(c.name))}</span><i>♥</i><span class="me">${esc(initials((data && data.me && data.me.name) || 'You'))}</span>`;
  $('swMatchText').textContent = 'You and ' + c.name + ' both want to collaborate. Your contact cards are unlocked.';
  $('swMatch').hidden = false; requestAnimationFrame(() => $('swMatch').classList.add('on'));
  if(!reduced) confetti($('swConfetti'));
}
function confetti(cv){
  const ctx = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight, cols = ['#f5c542', '#ff6b8b', '#62e0c2', '#8b7bff', '#ffffff'];
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.45, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, r: 3 + Math.random() * 4, c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6 }));
  let t = 0;
  (function step(){ ctx.clearRect(0, 0, W, H); for(const p of ps){ p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); } if(++t < 110) requestAnimationFrame(step); else ctx.clearRect(0, 0, W, H); })();
}

/* ---------- loading ---------- */
async function loadDeck(){
  status('Shuffling the deck…');
  const q = !user ? '?preview=' + (previewRole || 'creator') : '';
  data = await api('/match/deck' + q).catch(() => null);
  if(!data || !Array.isArray(data.cards)){ status('Could not load the deck. Check your connection.'); return; }
  tags = data.tags || {};
  if(user && !data.preview){
    const me = await api('/match/me').catch(() => null);
    if(me && me.left) data.left = me.left;
    if(me && me.waiting){ const n = me.waiting.incoming + me.waiting.mutual; const b = $('swBadge'); b.hidden = !n; b.textContent = n; }
    previewRole = data.me.role;
  }
  all = data.cards;
  queue = rank(all, state, { day: today() });
  status(data.preview ? (user ? 'Preview: join as a creator or list your stay to send likes.' : 'Preview mode. Swipe for fun; sign in to send real collab likes.') : (data.likedYouCount && !data.likedYouShown ? `💛 ${data.likedYouCount} already liked you. Plus shows them first.` : ''));
  if(data.likedYouShown) toast('💛 ' + data.likedYouShown + ' of them already liked you. They are at the top.');
  render();
}

function start(){
  try{ if(!firebase.apps.length) firebase.initializeApp(CFG); }catch(_){ /* already */ }
  auth = firebase.auth();
  state = touchDay(state, today()); save();
  $('swPass').onclick = () => decide('pass'); $('swLike').onclick = () => decide('like'); $('swPrio').onclick = () => decide('priority');
  $('swInfo').onclick = () => details(queue[0]);
  $('swRewind').onclick = () => {
    const r = data && data.allowances ? data.allowances.rewinds : 0;
    if(!r) return upsell('rewind', {});
    if(!canRewind(state, r)) return toast('No rewinds left today.');
    const k = rewind(state); save();
    const c = all.find((x) => x.key === k);
    if(c){ queue.unshift(c); render(); toast('↺ Brought back ' + c.name); }
  };
  $('swSafetyBtn').onclick = safety; $('swSafetyLink').onclick = (e) => { e.preventDefault(); safety(); };
  document.querySelectorAll('#swRole [data-role]').forEach((b) => { b.onclick = () => { previewRole = b.dataset.role; $('swRole').hidden = true; loadDeck(); }; });
  addEventListener('keydown', (e) => {
    if(!$('swSheet').hidden || !$('swMatch').hidden){ if(e.key === 'Escape') close(); return; }
    if(e.key === 'ArrowRight') decide('like'); else if(e.key === 'ArrowLeft') decide('pass'); else if(e.key === 'ArrowUp') decide('priority');
    else if(e.key === ' '){ e.preventDefault(); details(queue[0]); } else if(e.key === 'Backspace') $('swRewind').click();
  });
  auth.onAuthStateChanged((u) => {
    user = u;
    if(!u && !previewRole){ $('swRole').hidden = false; status(''); return; }
    loadDeck();
    try{ if(!localStorage.getItem('rw_match_safety_seen')) setTimeout(safety, 900); }catch(_){ /* private mode */ }
  });
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
