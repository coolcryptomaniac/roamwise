/* admin/people/people.js — People Hub: creators, artists and property partners in one sheet.
   Logic lives in people-core.mjs (tested). Founder/admin only (admins/{uid}), same as hub.js.
   Contact buttons open the phone, WhatsApp or mail app with a RoamWise-branded message and
   stamp lastContactAt on the CRM record. Nothing is sent automatically from this page. */
import { SEED_POLICIES, mergePolicies, policyFromPartner } from '../../creators/property-terms-core.mjs';
import { buildRoster } from '../../creators/roster-core.mjs';
import { TYPES, STAGES, PERFECT_SCORE, fromCreatorRow, fromPartner, fromCrmLead, fromArtist, mergePeople, peopleKpis, toCsv, phoneKey, messageTier } from './people-core.mjs';

const CFG = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', storageBucket: 'roamwisepro.firebasestorage.app', messagingSenderId: '299014744987', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
const $ = (q) => document.querySelector(q);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('en-IN');
const inr = (n) => '₹' + num(Math.round(n));
const DEMO = new URLSearchParams(location.search).has('demo');
const S = { people: [], raw: 0, kpis: null, errors: [], tab: 'sheet', q: '', type: 'all', stage: 'all', focus: 'all', outbox: [], db: null, money: null, moneyMsg: '' };

/* ---------- data ---------- */
function demo(){
  const rows = [
    { id: 'd1', name: 'Asha (sample)', email: 'asha@example.com', phone: '+91 90000 00001', handle: 'https://www.instagram.com/asha.sample', location: { town: 'nainital' }, niches: ['travel', 'food'], stage: 'new', flags: [], metrics: { metricsVerified: true }, best: { name: 'Sample Cottage', verdict: 'send', score: 91 } },
    { id: 'd2', name: 'Asha S (sample)', email: 'ASHA@example.com', location: { town: '' }, niches: ['food'], stage: 'contacted', flags: [], metrics: {} },
    { id: 'd3', name: 'Ravi (sample)', email: 'ravi@example.com', location: { town: '' }, niches: ['trek'], stage: 'new', flags: ['no phone / WhatsApp'], metrics: {}, best: { name: 'Sample Camp', verdict: 'negotiate', score: 58 } },
  ];
  const list = rows.map(fromCreatorRow).concat([fromPartner({ id: 'p', name: 'Sample Cottage', email: 'stay@example.com', city: 'nainital', status: 'live' }), fromArtist({ id: 'a', name: 'Sample Artist', instagram: 'https://www.instagram.com/sample.art', themes: ['aipan'] })]);
  S.raw = list.length; S.people = mergePeople(list);
  S.money = { desk: '', circle: [{ id: 'a1', name: 'Ravi (sample)', email: 'ravi@example.com', phone: '9000000002', city: 'Sample Town', handle: 'ravi.sample', followers: '3000', about: 'Sample application.', at: new Date().toISOString(), status: 'pending', code: '', check: { verdict: 'approve', reasons: ['Passed every check (follower count is their own figure)'], verified: false } }], screening: { auto: false, minFollowers: 1000, autoCash: true, cashCap: 100000 }, autoCashUsed: 1200,
    profiles: [{ email: 'asha@example.com', name: 'Asha (sample)', phone: '919000000001', roles: ['Creator Circle · Nainital', 'RoamWise Cash'], cash: 2000, earningsAvailable: 0, earningsProcessing: 0, earningsPaid: 0, payout: 'none', code: 'ASHA10', issues: [] },
      { email: 'stay@example.com', name: '', phone: '', roles: ['Earnings · property'], cash: 0, earningsAvailable: 24000, earningsProcessing: 0, earningsPaid: 0, payout: 'none', code: '', issues: ['No name', 'No phone number', 'Money waiting but no bank or UPI details'] }],
    orphans: [], counts: { profiles: 2, complete: 1, incomplete: 1, orphans: 0 } };
  S.outbox = [{ id: 'o1', status: 'draft', tier: 'review', toName: 'Ravi', subject: 'A stay collaboration for you at Sample Camp', reason: 'money or identity: needs Mohit', createdAt: new Date().toISOString(), channel: 'email' }, { id: 'o2', status: 'sent', tier: 'perfect', toName: 'Asha', subject: 'A stay collaboration for you at Sample Cottage', provider: 'brevo', createdAt: new Date().toISOString() }];
}

async function load(){
  firebase.apps.length || firebase.initializeApp(CFG);
  const db = S.db = firebase.firestore(); S.errors = [];
  const safe = async (label, fn) => { try { return await fn(); } catch (e) { S.errors.push(label + ': ' + (e.code || e.message)); return null; } };
  const [apps, leads, parts, pol, artists, outbox] = await Promise.all([
    safe('Creator applications', () => db.collection('crm').where('seg', '==', 'creator').limit(500).get()),
    safe('Property and other leads', () => db.collection('crm').where('seg', 'in', ['property', 'trek-company', 'yogapreneur']).limit(1000).get()),
    safe('Property partners', () => db.collection('partners').limit(500).get()),
    safe('Property terms', () => db.collection('config').doc('creatorPolicies').get()),
    safe('Artists', async () => { const r = await fetch('../../creators/artists-data.json', { cache: 'no-store' }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); }),
    safe('Outbox', () => db.collection('outbox').orderBy('createdAt', 'desc').limit(100).get()),
  ]);
  const docs = (q) => (q ? q.docs.map((d) => ({ id: d.id, ...d.data() })) : []);
  const partners = docs(parts);
  const override = pol && pol.exists && Array.isArray((pol.data() || {}).list) ? pol.data().list : [];
  const policies = mergePolicies(mergePolicies(SEED_POLICIES, override), partners.filter((p) => p.creatorMatching && p.creatorMatching.enabled).map((p) => policyFromPartner(p.id, p)));
  const list = buildRoster(docs(apps), policies).map(fromCreatorRow)
    .concat(partners.map(fromPartner), docs(leads).map(fromCrmLead).filter(Boolean), ((artists && artists.artists) || []).map(fromArtist));
  S.raw = list.length; S.people = mergePeople(list);
  S.outbox = docs(outbox);
}

/* ---------- actions ---------- */
const first = (p) => String(p.name || '').split(/\s+/)[0] || 'there';
function message(p){
  const hi = 'Hi ' + first(p) + ', Mohit here from RoamWise (roamwise.co.in).';
  if (p.bestMatch && p.bestMatch.verdict === 'send') return hi + ' We have a stay collaboration at ' + p.bestMatch.name + ' that fits your content. Can I share the details?';
  if (!p.town) return hi + ' Thanks for joining us! Which town are you based in? We match partners nearby first.';
  if (p.types.includes('property')) return hi + ' Quick check-in on your listing: anything you need from us this week?';
  return hi + ' Thanks for being part of the RoamWise network. Are you travelling anywhere in the next few weeks? We can line up stays and collaborations on your route.';
}
async function stamp(p, patch){
  if (DEMO || !S.db) return;
  const ids = p.sources.filter((x) => /^(creator|lead|trek|yoga):/.test(x)).map((x) => x.split(':')[1]);
  await Promise.all(ids.map((id) => S.db.collection('crm').doc(id).update(patch).catch((e) => S.errors.push('Save ' + id + ': ' + (e.code || e.message)))));
}
window.ppContact = async (i, how) => {
  const p = S.view[i]; if (!p) return;
  const text = message(p), ph = phoneKey(p.phone);
  const url = how === 'call' ? 'tel:+91' + ph
    : how === 'wa' ? 'https://wa.me/91' + ph + '?text=' + encodeURIComponent(text)
    : 'mailto:' + encodeURIComponent(p.email) + '?subject=' + encodeURIComponent('RoamWise: ' + (p.bestMatch && p.bestMatch.verdict === 'send' ? 'a stay collaboration for you' : 'checking in')) + '&body=' + encodeURIComponent(text + '\n\nRegards,\nMohit Pandey\nFounder, RoamWise\nroamwise.co.in');
  const at = new Date().toISOString();
  stamp(p, { lastContactAt: at, ...(p.stage === 'new' ? { stage: 'contacted' } : {}) });
  p.lastContactAt = at; if (p.stage === 'new') p.stage = 'contacted';
  window.open(url, how === 'call' ? '_self' : '_blank', 'noopener');
};
window.ppDecide = async (i, status) => {
  const m = S.outbox[i]; if (!m || m.status !== 'draft') return;
  if (!DEMO) { try { await S.db.collection('outbox').doc(m.id).update({ status, decidedAt: new Date().toISOString() }); } catch (e) { S.errors.push('Outbox: ' + (e.code || e.message)); render(); return; } }
  m.status = status; render();
};
window.ppStage = async (i, stage) => { const p = S.view[i]; if (!p || !STAGES.includes(stage)) return; p.stage = stage; await stamp(p, { stage }); render(); };

async function askTusk(){
  const out = $('#pAskOut'); out.hidden = false; out.textContent = 'Asking Tusk…';
  const k = S.kpis; /* aggregates only: no names, emails or phone numbers leave this page */
  const prompt = 'You are helping the founder of RoamWise (travel startup) run his partner network. Numbers: ' + JSON.stringify({ people: k.people, merged: k.merged, types: k.types, funnel: k.funnel, reachable: k.reachable, optedIn: k.optedIn, verified: k.verified, missingTown: k.missingTown, readyOffers: k.readyOffers, avgCompleteness: k.avgCompleteness }) + '. Give the 3 highest-impact actions for this week, one line each, most important first.';
  if (DEMO) { out.textContent = '1. Send the ready offers today.\n2. Ask everyone without a town for it.\n3. Verify Instagram numbers for the top 10.'; return; }
  try {
    const tok = await firebase.auth().currentUser.getIdToken();
    const r = await fetch('https://roamwise-api.founder-f53.workers.dev/ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ prompt, expanded: true }) });
    const j = await r.json(); out.textContent = j.text || j.message || 'Tusk is not available right now.';
  } catch (e) { out.textContent = 'Tusk is not available right now.'; }
}

/* ---------- views ---------- */
function filtered(){
  const q = S.q.toLowerCase();
  return S.people.filter((p) => (S.type === 'all' || p.types.includes(S.type)) && (S.stage === 'all' || p.stage === S.stage)
    && (S.focus === 'all' || (S.focus === 'ready' && p.bestMatch && p.bestMatch.verdict === 'send') || (S.focus === 'fix' && p.flags.length) || (S.focus === 'nocontact' && !p.email && !phoneKey(p.phone)) || (S.focus === 'stale' && (!p.lastContactAt || Date.now() - Date.parse(p.lastContactAt) > 21 * 864e5)))
    && (!q || [p.name, p.email, p.town, p.state, p.instagram, p.niches.join(' ')].join(' ').toLowerCase().includes(q)));
}
const chip = (key, val, label) => `<button class="pp-chip" aria-pressed="${S[key] === val}" onclick="ppSet('${key}','${val}')">${esc(label)}</button>`;
window.ppSet = (k, v) => { S[k] = v; render(); };

function card(p, i){
  const ph = phoneKey(p.phone), perfect = p.bestMatch && p.bestMatch.score >= PERFECT_SCORE && p.bestMatch.verdict === 'send';
  return `<article class="pp-card${perfect ? ' pp-perfect' : ''}">
    <div class="pp-top"><div><div class="pp-name">${esc(p.name)}</div>
      <div class="pp-sub">${esc([p.town || 'Town not set', p.state].filter(Boolean).join(', '))}${p.lastContactAt ? ' · contacted ' + esc(p.lastContactAt.slice(0, 10)) : ''}</div></div>
      <div class="pp-next">${esc(p.nextAction)}</div></div>
    <div class="pp-tags">${p.types.map((t) => `<span class="pp-tag t-${t}">${esc(TYPES[t] || t)}</span>`).join('')}${p.verified ? '<span class="pp-tag">verified</span>' : ''}${p.niches.slice(0, 3).map((n) => `<span class="pp-tag">${esc(n)}</span>`).join('')}${p.flags.slice(0, 3).map((f) => `<span class="pp-tag warn">${esc(f)}</span>`).join('')}</div>
    ${p.bestMatch ? `<div class="pp-sub">Best match: <b>${esc(p.bestMatch.name)}</b> · ${esc(p.bestMatch.verdict === 'send' ? 'ready to offer' : 'needs a chat')} · score ${esc(p.bestMatch.score)}${perfect ? ' · perfect' : ''}</div>` : ''}
    <div class="pp-meter" title="Profile ${p.completeness}% complete"><u style="width:${p.completeness}%"></u></div>
    <div class="pp-acts">
      ${ph ? `<button onclick="ppContact(${i},'call')">Call</button><button class="wa" onclick="ppContact(${i},'wa')">WhatsApp</button>` : ''}
      ${p.email ? `<button onclick="ppContact(${i},'mail')">Email</button>` : ''}
      ${p.instagram ? `<a href="https://www.instagram.com/${esc(p.instagram)}/" target="_blank" rel="noopener">Instagram</a>` : p.profileUrl ? `<a href="${esc(p.profileUrl)}" target="_blank" rel="noopener">Profile</a>` : ''}
      ${p.sources.some((x) => /^(creator|lead|trek|yoga):/.test(x)) ? `<select aria-label="Stage" onchange="ppStage(${i},this.value)">${STAGES.map((s) => `<option${s === p.stage ? ' selected' : ''}>${s}</option>`).join('')}</select>` : `<span class="pp-tag">${esc(p.stage)}</span>`}
    </div></article>`;
}

function sheet(){
  S.view = filtered();
  return `<div class="pp-bar"><input placeholder="Search name, town, niche, email" value="${esc(S.q)}" oninput="ppSet('q',this.value)">
    <select onchange="ppSet('stage',this.value)"><option value="all">All stages</option>${STAGES.map((s) => `<option${S.stage === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="pp-chips">${chip('type', 'all', 'Everyone')}${Object.keys(TYPES).filter((t) => S.kpis.types[t]).map((t) => chip('type', t, TYPES[t] + ' ' + S.kpis.types[t])).join('')}</div>
    <div class="pp-chips">${chip('focus', 'all', 'All')}${chip('focus', 'ready', 'Ready to offer')}${chip('focus', 'fix', 'Needs fixing')}${chip('focus', 'stale', 'Not contacted 3+ weeks')}${chip('focus', 'nocontact', 'No contact')}</div>
    <p class="pp-note">${num(S.view.length)} shown · ${num(S.kpis.people)} people from ${num(S.kpis.records)} records (${num(S.kpis.merged)} duplicates merged).</p>
    <div class="pp-list">${S.view.map(card).join('') || '<div class="pp-empty">Nobody matches these filters.</div>'}</div>`;
}

/* Match card: person on the left, property on the right, score in the middle. */
const initial = (n) => esc(String(n || '?').trim().charAt(0).toUpperCase() || '?');
function matchCard(p, i){
  const ph = phoneKey(p.phone), m = p.bestMatch, perfect = m.score >= PERFECT_SCORE && m.verdict === 'send';
  return `<article class="pp-card pp-match${perfect ? ' pp-perfect' : ''}">
    <div class="pp-pair">
      <div class="pp-side"><span class="pp-av">${initial(p.name)}</span><div class="pp-name">${esc(p.name)}</div><div class="pp-sub">${esc(p.town || 'Town not set')}</div></div>
      <div class="pp-score" style="--s:${Math.max(0, Math.min(100, Number(m.score) || 0))}"><b>${esc(m.score)}</b><span>${perfect ? 'perfect' : m.verdict === 'send' ? 'ready' : 'chat first'}</span></div>
      <div class="pp-side"><span class="pp-av pp-av-p">${initial(m.name)}</span><div class="pp-name">${esc(m.name)}</div><div class="pp-sub">property</div></div>
    </div>
    <div class="pp-tags">${p.niches.slice(0, 4).map((n) => `<span class="pp-tag">${esc(n)}</span>`).join('')}${p.verified ? '<span class="pp-tag">verified</span>' : ''}</div>
    <div class="pp-next">${esc(p.nextAction)}</div>
    <div class="pp-acts">
      ${ph ? `<button class="wa" onclick="ppContact(${i},'wa')">WhatsApp</button><button onclick="ppContact(${i},'call')">Call</button>` : ''}
      ${p.email ? `<button onclick="ppContact(${i},'mail')">Email</button>` : ''}
      ${p.instagram ? `<a href="https://www.instagram.com/${esc(p.instagram)}/" target="_blank" rel="noopener">Instagram</a>` : ''}
    </div></article>`;
}

function matches(){
  S.view = S.people.filter((p) => p.bestMatch).sort((a, b) => b.bestMatch.score - a.bestMatch.score);
  return `<p class="pp-note">Best property for each creator from the strict matcher (niche, distance, terms, rating). Gold border = perfect match (score ${PERFECT_SCORE}+ and ready): these will auto-inform first once the outbox engine is on.</p>
    <div class="pp-list">${S.view.map(matchCard).join('') || '<div class="pp-empty">No matches yet. Open more property offers in Creator admin, or ask creators for their home town.</div>'}</div>`;
}

const kpi = (v, l, sub) => `<div class="hb-kpi"><b>${esc(v)}</b><span>${esc(l)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
const bars = (items) => { const max = Math.max(1, ...items.map((i) => i[1])); return '<div class="hb-bars">' + items.map(([l, v]) => `<div class="hb-bar"><span>${esc(l)}</span><i><u style="width:${Math.round(v / max * 100)}%"></u></i><em>${num(v)}</em></div>`).join('') + '</div>'; };
function kpis(){
  const k = S.kpis;
  const towns = {}; S.people.forEach((p) => { if (p.town) towns[p.town] = (towns[p.town] || 0) + 1; });
  return `<div class="hb-kpis">${kpi(num(k.people), 'People', num(k.merged) + ' duplicates merged')}${kpi(num(k.reachable), 'Reachable', 'email or phone')}${kpi(num(k.optedIn), 'Opted in to contact')}${kpi(num(k.verified), 'Verified')}${kpi(num(k.active), 'Active')}${kpi(num(k.readyOffers), 'Offers ready to send')}${kpi(k.avgCompleteness + '%', 'Avg profile complete')}${kpi(num(k.missingTown), 'Missing town')}</div>
    <h2>Pipeline</h2>${bars(k.funnel)}
    <h2>By type</h2>${bars(Object.entries(k.types).map(([t, n]) => [TYPES[t] || t, n]))}
    <h2>Top towns</h2>${bars(Object.entries(towns).sort((a, b) => b[1] - a[1]).slice(0, 8))}
    <h2>Network data worth</h2><div class="hb-kpis">${kpi(inr(k.dataWorth), 'Estimated replacement cost')}</div><p class="pp-note">${esc(k.worthNote)}</p>`;
}

function outbox(){
  const tiers = { perfect: 0, routine: 0, review: 0, skip: 0 };
  S.people.forEach((p) => { if (p.bestMatch) tiers[messageTier(p, { kind: 'match', score: p.bestMatch.score, verdict: p.bestMatch.verdict })]++; });
  const rows = S.outbox.map((m, i) => `<div class="pp-card${m.status === 'draft' ? ' pp-perfect' : ''}"><div class="pp-top"><div><div class="pp-name">${esc(m.subject || m.kind || 'Message')}</div><div class="pp-sub">${esc(m.toName || '')} · ${esc(m.tier || '')} · ${esc(m.provider || m.channel || 'email')} · ${esc(String(m.createdAt || '').slice(0, 16).replace('T', ' '))}${m.reason ? ' · ' + esc(m.reason) : ''}</div></div><div class="pp-next">${esc(m.status || '')}</div></div>${m.status === 'draft' ? `<div class="pp-acts"><button class="wa" onclick="ppDecide(${i},'approved')">Approve and send</button><button onclick="ppDecide(${i},'cancelled')">Cancel</button></div>` : ''}</div>`).join('');
  return `<p class="pp-note">Auto-inform rules: people who opted in get <b>perfect</b> matches straight away (even past the daily cap), <b>routine</b> updates within the daily cap, and anything about money, refunds, payouts, contracts or disputes waits here as a <b>draft for you</b>. Every message is RoamWise-branded HTML.</p>
    <div class="hb-kpis">${kpi(tiers.perfect, 'Perfect: send now')}${kpi(tiers.routine, 'Routine: within cap')}${kpi(tiers.review, 'Drafts for you')}${kpi(tiers.skip, 'Skipped: no consent or contact')}</div>
    <h2>Recent messages</h2><div class="pp-list">${rows || '<div class="pp-empty">No messages yet. The engine runs every hour between 8:30 am and 8:30 pm.</div>'}</div>`;
}

/* ---------- Creator Circle + money profiles (worker: /admin/people/money) ---------- */
const API = 'https://roamwise-api.founder-f53.workers.dev';
async function loadMoney(){
  if (DEMO) return;
  try {
    const u = firebase.auth().currentUser; if (!u) throw Error('Sign in again.');
    const r = await fetch(API + '/admin/people/money', { headers: { authorization: 'Bearer ' + await u.getIdToken() } });
    const d = await r.json();
    if (!r.ok) throw Error(d.message || 'Could not load.');
    S.money = d; S.moneyMsg = '';
  } catch (e) { S.moneyMsg = 'Creator Circle and money profiles: ' + (e.message || 'could not load'); }
}
window.ppScreen = async (auto, cash) => {
  const body = { minFollowers: Number($('#ppMinF').value), cashCap: Number($('#ppCap').value) }; if (auto != null) body.auto = auto; if (cash != null) body.autoCash = cash;
  if (DEMO) { S.money.screening = { ...S.money.screening, ...body }; return render(); }
  try {
    const u = firebase.auth().currentUser;
    const r = await fetch(API + '/admin/people/circle-config', { method: 'POST', headers: { authorization: 'Bearer ' + await u.getIdToken(), 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json(); if (!r.ok) throw Error(d.message || 'Could not save.');
    S.money.screening = d.screening; render();
  } catch (e) { S.errors.push('Settings: ' + (e.message || 'could not save')); render(); }
};
const waHref = (phone, name) => { const d = String(phone || '').replace(/\D/g, ''); return d.length >= 10 ? 'https://wa.me/' + (d.length === 10 ? '91' + d : d) + '?text=' + encodeURIComponent('Hi ' + (String(name || '').split(/\s+/)[0] || 'there') + ', Mohit here from RoamWise (roamwise.co.in).') : ''; };
function money(){
  const m = S.money;
  if (!m) return `<div class="pp-empty">${esc(S.moneyMsg || 'Loading…')}</div>`;
  const q = S.q.trim().toLowerCase(), hit = (o) => !q || [o.name, o.email, o.phone, o.city, o.handle, o.code].join(' ').toLowerCase().includes(q);
  const TAG = { pending: 'Waiting for your approval', waitlist: 'Waiting list (city taken)', approved: 'Approved', ended: 'Ended' };
  const circle = m.circle.filter(hit).map((a) => { const wa = waHref(a.phone, a.name); return `<article class="pp-card${a.status === 'pending' ? ' pp-perfect' : ''}">
      <div class="pp-top"><div><div class="pp-name">${esc(a.name)}</div><div class="pp-sub">${esc(a.city)} · @${esc(a.handle)}${a.followers ? ' · ' + esc(a.followers) + ' followers' : ''}</div></div><span class="pp-tag">${esc(TAG[a.status] || a.status)}</span></div>
      <div class="pp-sub"><b>${esc(a.email)}</b> · ${esc(a.phone)}${a.code ? ' · code <b>' + esc(a.code) + '</b>' : ''} · applied ${esc(String(a.at).slice(0, 10))}</div>
      ${a.check ? `<div class="pp-sub">Automatic check: <b>${esc({ approve: 'looks good to approve', review: 'please look first', waitlist: 'waiting list' }[a.check.verdict] || a.check.verdict)}</b> · ${a.check.reasons.map(esc).join('; ')}${a.approvedBy === 'auto' ? ' · approved automatically' : ''}</div>` : ''}
      ${a.about ? `<div class="pp-next">${esc(a.about)}</div>` : ''}
      <div class="pp-acts">${a.approveLink ? `<a href="${esc(a.approveLink)}" target="_blank" rel="noopener">Review and approve</a>` : ''}<a href="mailto:${esc(a.email)}">Email</a>${wa ? `<a class="wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<a href="https://www.instagram.com/${encodeURIComponent(a.handle)}/" target="_blank" rel="noopener">Instagram</a></div></article>`; }).join('');
  const PAY = { none: 'no payout details', submitted: 'payout details submitted', verified: 'payout details verified' };
  const rows = m.profiles.filter(hit).map((p) => `<article class="pp-card">
      <div class="pp-top"><div><div class="pp-name">${esc(p.name || 'No name on record')}</div><div class="pp-sub"><b>${esc(p.email)}</b>${p.phone ? ' · +' + esc(p.phone) : ''}</div></div><span class="pp-tag">${p.issues.length ? esc(p.issues.length + ' to fix') : 'Complete'}</span></div>
      <div class="pp-tags">${p.roles.map((r) => `<span class="pp-tag">${esc(r)}</span>`).join('')}</div>
      <div class="pp-sub">RoamWise Cash ${inr(p.cash)} · earnings waiting ${inr(p.earningsAvailable + p.earningsProcessing)} · paid so far ${inr(p.earningsPaid)} ${p.earningsAvailable + p.earningsProcessing + p.earningsPaid > 0 || p.payout !== 'none' ? ' · ' + esc(PAY[p.payout] || p.payout) : ''}${p.code ? ' · code ' + esc(p.code) : ''}</div>
      ${p.issues.length ? `<div class="pp-next">${p.issues.map(esc).join(' · ')}</div>` : ''}</article>`).join('');
  return `<p class="pp-note">Everyone who applied to the Creator Circle, and everyone RoamWise credits or pays (RoamWise Cash, earnings, payouts). Each person is one row, keyed by email. Nothing is paid from this page.</p>
    <div class="pp-bar"><input placeholder="Search name, email, phone, city or code" value="${esc(S.q)}" oninput="ppSet('q',this.value)" aria-label="Search"></div>
    <div class="hb-kpis">${kpi(num(m.circle.filter((a) => a.status === 'pending').length), 'Applications waiting')}${kpi(num(m.circle.filter((a) => a.status === 'approved').length), 'Circle seats filled')}${kpi(num(m.counts.profiles), 'Money profiles')}${kpi(num(m.counts.incomplete), 'Profiles to fix')}</div>
    ${m.orphans.length ? `<div class="hb-err">${esc(m.orphans.length + ' money record(s) have no usable email: ' + [...new Set(m.orphans.map((o) => o.source))].join(', '))}</div>` : ''}
    <h2>Automatic screening</h2>
    <p class="pp-note">Every application is checked as it arrives (city free, not a repeat, real-looking handle and email, enough followers, wrote about themselves). Auto-approve is <b>${m.screening && m.screening.auto ? 'ON' : 'OFF'}</b>: ${m.screening && m.screening.auto ? 'applications that pass every check get their seat and code at once, and you get an email each time.' : 'nothing is approved without you.'} Approval never credits RoamWise Cash.</p>
    <div class="pp-bar"><label>Minimum followers <input id="ppMinF" inputmode="numeric" value="${esc(m.screening ? m.screening.minFollowers : 1000)}" style="width:7em"></label>
      <button class="hb-btn" type="button" onclick="ppScreen(null)">Save minimum</button>
      <button class="hb-btn" type="button" onclick="ppScreen(${m.screening && m.screening.auto ? 'false' : 'true'})">${m.screening && m.screening.auto ? 'Turn auto-approve off' : 'Turn auto-approve on'}</button></div>
    <h2>Automatic RoamWise Cash</h2>
    <p class="pp-note">Once a month each creator's commission (10% of paid orders on their code, once an order is 15 days old) is credited as RoamWise Cash by itself: <b>${m.screening && m.screening.autoCash ? 'ON' : 'OFF'}</b>. Used this month: <b>${inr(m.autoCashUsed || 0)}</b> of ${inr(m.screening ? m.screening.cashCap : 100000)}. Anything over the limit waits for you. The ₹2,000 content credit is always yours to give from the desk.</p>
    <div class="pp-bar"><label>Monthly limit ₹ <input id="ppCap" inputmode="numeric" value="${esc(m.screening ? m.screening.cashCap : 100000)}" style="width:8em"></label>
      <button class="hb-btn" type="button" onclick="ppScreen(null)">Save limit</button>
      <button class="hb-btn" type="button" onclick="ppScreen(null,${m.screening && m.screening.autoCash ? 'false' : 'true'})">${m.screening && m.screening.autoCash ? 'Turn automatic credit off' : 'Turn automatic credit on'}</button></div>
    <h2>Creator Circle applications</h2>${m.desk ? `<p class="pp-note"><a href="${esc(m.desk)}" target="_blank" rel="noopener">Open the creator desk (monthly credits)</a></p>` : ''}
    <div class="pp-list">${circle || '<div class="pp-empty">No applications match.</div>'}</div>
    <h2>Money profiles</h2><div class="pp-list">${rows || '<div class="pp-empty">No money profiles match.</div>'}</div>`;
}

const VIEWS = { sheet, matches, kpis, outbox, money };
function render(){
  S.kpis = peopleKpis(S.people, S.raw);
  $('#pErrors').innerHTML = S.errors.map((e) => `<div class="hb-err">${esc(e)}</div>`).join('');
  document.querySelectorAll('#pNav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === S.tab));
  Object.keys(VIEWS).forEach((t) => { $('#tab-' + t).hidden = t !== S.tab; });
  const keep = document.activeElement && document.activeElement.tagName === 'INPUT' ? document.activeElement.selectionStart : null;
  $('#tab-' + S.tab).innerHTML = VIEWS[S.tab]();
  if (keep != null) { const inp = $('#tab-' + S.tab + ' input'); if (inp) { inp.focus(); inp.setSelectionRange(keep, keep); } }
  $('#pStamp').textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
async function enter(){
  $('#pAuth').hidden = true; $('#pApp').hidden = false; $('#pDemo').hidden = !DEMO;
  if (!DEMO) { await load(); await loadMoney(); if (S.moneyMsg) S.errors.push(S.moneyMsg); }
  S.tab = (location.hash || '#sheet').slice(1); if (!VIEWS[S.tab]) S.tab = 'sheet';
  render();
}
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (VIEWS[t]) { S.tab = t; render(); } });
$('#pRefresh').addEventListener('click', async () => { if (!DEMO) { await load(); await loadMoney(); if (S.moneyMsg) S.errors.push(S.moneyMsg); } render(); });
$('#pAsk').addEventListener('click', askTusk);
$('#pCsv').addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toCsv(filtered())], { type: 'text/csv' })); a.download = 'roamwise-people-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click(); });

if (DEMO) { demo(); enter(); }
else {
  firebase.apps.length || firebase.initializeApp(CFG);
  const auth = firebase.auth(), db = firebase.firestore();
  const isAdmin = async (u) => { try { return !!u && u.emailVerified && (await db.collection('admins').doc(u.uid).get()).exists; } catch (_) { return false; } };
  auth.onAuthStateChanged(async (u) => {
    if (u && await isAdmin(u)) return enter();
    $('#pApp').hidden = true; $('#pAuth').hidden = false;
    if (u) { $('#pAuthMsg').textContent = 'This account is not a founder/admin account.'; auth.signOut(); }
  });
  $('#pLogin').addEventListener('submit', async (e) => {
    e.preventDefault(); $('#pAuthMsg').textContent = '';
    try { await auth.signInWithEmailAndPassword($('#pEmail').value.trim(), $('#pPass').value); } catch (err) { $('#pAuthMsg').textContent = 'Sign-in failed: ' + (err.code || err.message); }
  });
  $('#pOut').addEventListener('click', () => auth.signOut());
}
