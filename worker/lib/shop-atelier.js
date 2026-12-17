/* RoamWise Atelier: limited, reserve and luxury pieces (founder, 7 Dec 2026).
 *
 * Rules the founder set, enforced here and in tests/shop-atelier.test.mjs:
 *   - Most of the shop stays Rs 200 to 3,000. The Atelier is the top of the ladder: limited (Rs 3,000 to 1 lakh),
 *     reserve (1 to 5 lakh), luxury (5 lakh and above) and patron (1 crore and above).
 *   - Every piece has a fixed number that will ever be made (edition). Once sold out it is retired for good.
 *   - Perks only from Rs 2 lakh. The four experiences (hosted Kumaon trip, original painting, yoga retreat,
 *     private music session) only above Rs 5 lakh. Each listing says exactly what the buyer receives.
 *   - Request to buy: nobody pays online here. A request reaches the founder, who agrees the details in writing
 *     and takes payment by bank transfer. Discount codes never apply.
 *   - Price ladder: each piece sold raises the price of the next one (step), so early collectors are rewarded and
 *     nobody gains by waiting.
 *   - Certificate of authenticity: issued by the founder from a signed link, recorded in a private ledger and
 *     signed with HMAC-SHA256. Anyone can check a certificate number at /shop/atelier/verify; a number that is
 *     not in the ledger or whose signature does not match is reported as not genuine.
 *   - Different from the shop in ways a buyer can check (founder, 7 Dec 2026: "Atelier designs are already in the shop
 *     at Rs 1,000 to 1,500, so how are we differentiating"): every piece has its own artwork that is never printed on
 *     a shop product; it is numbered by hand and signed by the founder; it comes boxed with its certificate; and when
 *     the edition is placed the artwork is retired. DIFFERENCE below is shown on the page.
 *   - Trails (shop-atelier-quests.js): a set number of each limited piece can be earned instead of bought. An earned
 *     piece takes an edition number and is marked 'earned' in the ledger and on its certificate.
 * Storage: R2 RECORDS shop-atelier/ledger.json and shop-atelier/requests/<id>.json (private). */
import { json } from './http.js';
import { signLink, verifyLink } from './wallet-core.js';
import { alertFounder } from './qikink-wallet-alert.js';
import { overLimit, clientIp } from './rate-limit.js';
import { questOf, earnedCount, publicQuests, handleQuest, handleTrail, EARN_PURPOSE } from './shop-atelier-quests.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const SITE = 'https://roamwise.co.in';
/* Atelier artwork lives apart from the shop's: no file here is ever used on a shop product (founder, 7 Dec 2026). */
const ART = SITE + '/shop/atelier/art/';
const LEDGER = 'shop-atelier/ledger.json';
const ISSUE_PURPOSE = 'atelier-issue';
const LAKH = 100000, CRORE = 10000000;
export const PERK_FROM = 2 * LAKH, EXPERIENCE_FROM = 5 * LAKH;

const HAND = 'Numbered by hand and signed by the founder in Almora before it reaches you, in a presentation box';
const CERT = 'Numbered certificate of authenticity signed by the founder, with a number anyone can verify online';
const EXPERIENCES = Object.freeze([
  'A hosted trip through Kumaon with the founder',
  'An original painting by a RoamWise artist, made for you',
  'A yoga retreat in the Kumaon hills',
  'A private music session',
]);
const AGREED = 'Dates, guests, duration and delivery are set out in a signed agreement before any payment.';

/* The master painting of each piece is kept privately (never in this public repository, never on the site). What is
 * public is its SHA-256 fingerprint: it is shown with the piece and sealed into every certificate, so the original can
 * always be told from a copy, and nobody, including us, can quietly swap the artwork later. The site shows a small
 * marked preview only. */
const MASTER = Object.freeze({
  'buransh-collector': 'a8eee9cd309cc0de06c1e05ad2020a41063c3edf11e3584767a5a4384350f68f',
  'kale-kauva-family': '12ce7c53604e2ca4b7c74f16def8903e28e8739126f852d099c2264269b4b614',
  'out-of-office-studio': 'a36d701e9cb644e10a7fdc232b23a248fd5af6f0378d3ce526d46e5b530fbac7',
  'founders-box': '0410d94cd347c385a0c2e8fe9850a07aecfd53e59a8026f476974264ec8e3d7f',
  'jhoda-circle': '6aa8d51bec47fd5bdaf8853452ad79dbbbbd5dedcccb73ff220b852d693b83c7',
  'singori-reserve': '9309e33a1f56baaa0c2616fd7ed98e0d983edf7ef4f7c773b674fb91ee6cfc67',
  'hero-entry': '7c575b7ad53845bc06d644bc5144328b5df951fa821c14b9357e19a29faeb4bb',
  'alpenglow': '244b5f30e5111f3971d87ae1454353543e835c7403ea6944b171b276d21dc343',
  'kumaon-patron': 'deb14edf0763ae6c1e33d0489a9613d3057e34afddd080e8af95adcd43237061',
  'himalaya': 'b75eaf8efdc6dc3ead63c74ff2b47beb4648db164f88d1f95ed07fdac6c78e57',
});
/* price in whole rupees. step: each piece sold raises the next price by this fraction. */
export const PIECES = Object.freeze([
  { id: 'buransh-collector', tier: 'limited', title: 'Buransh, First Light', sub: 'Collector hoodie', art: 'buransh-first-light.jpg', edition: 25, price: 4999, step: 0.02,
    line: 'One branch of buransh at dawn, painted for the Atelier, on our heaviest hoodie. Twenty-five, then never again.',
    includes: ['Oversized heavyweight hoodie in your size', CERT] },
  { id: 'kale-kauva-family', tier: 'limited', title: 'Ghughutiya Morning', sub: 'Family set of four', art: 'ghughutiya-morning.jpg', edition: 20, price: 9999, step: 0.02,
    line: 'The courtyard, the garlands and the crows at sunrise. For two grown-ups, two children, one memory.',
    includes: ['Two adult tees and two kids\' tees in your sizes', 'Two enamel camping mugs with the artwork', CERT] },
  { id: 'out-of-office-studio', tier: 'limited', title: 'Chai Above the Clouds', sub: 'Canvas and hoodie', art: 'chai-above-clouds.jpg', edition: 10, price: 24999, step: 0.03,
    line: 'A kettle, a glass and a sea of cloud. For the wall and for the road.',
    includes: ['Canvas print of the artwork', 'Oversized heavyweight hoodie in your size', CERT] },
  { id: 'founders-box', tier: 'limited', title: 'Founder\'s Box', sub: 'The whole first season', art: 'founders-box.jpg', edition: 5, price: 99000, step: 0.05,
    line: 'One of everything from our first season, packed by hand in Almora.',
    includes: ['Varsity jacket, hoodie, acid-wash tee, cap, mug and tumbler in your sizes', 'Canvas print of an artwork you choose from the season', CERT] },
  { id: 'jhoda-circle', tier: 'reserve', title: 'Jhoda', sub: 'Circle of five', art: 'jhoda.jpg', edition: 5, price: 150000, step: 0.05,
    line: 'Five will ever exist: one for each hand in the circle.',
    includes: ['Varsity jacket, hoodie and tee with the artwork in your sizes', 'Large canvas print of the artwork', CERT] },
  { id: 'singori-reserve', tier: 'reserve', title: 'Lala Bazaar, Lamplight', sub: 'Almora reserve, one of two', art: 'lala-bazaar.jpg', edition: 2, price: 300000, step: 0.1,
    line: 'Almora\'s old bazaar after the shutters close, kept between two collectors.',
    includes: ['Varsity jacket, hoodie and tee with the artwork in your sizes', 'Large canvas print of the artwork', CERT],
    perks: ['A matching personalised set for up to four family members', 'First look at every future Atelier piece, before it is shown publicly', 'Your initials and city in the public record of the edition, if you wish'] },
  { id: 'hero-entry', tier: 'luxury', title: 'The Long Way Home', sub: 'One of two', art: 'long-way-home.jpg', edition: 2, price: 750000, step: 0.2,
    line: 'A shepherd, a dog and a ridge at golden hour. Two collectors, and the trail it came from.',
    includes: ['The complete wardrobe of the artwork in your sizes', 'Large canvas print of the artwork', CERT],
    perks: ['First look at every future Atelier piece', 'A matching personalised set for up to four family members'], experiences: EXPERIENCES },
  { id: 'alpenglow', tier: 'luxury', title: 'Alpenglow', sub: 'One of one', art: 'alpenglow.jpg', edition: 1, price: 2500000, step: 0,
    line: 'First light on the high Himalaya. One collector, ever.',
    includes: ['The complete wardrobe of the artwork in your sizes', 'Large canvas print of the artwork', CERT],
    perks: ['First look at every future Atelier piece', 'A matching personalised set for up to six family members'], experiences: EXPERIENCES },
  { id: 'kumaon-patron', tier: 'patron', title: 'The Kumaon Patron', sub: 'One of one', art: 'kumaon-patron.jpg', edition: 1, price: 1 * CRORE, step: 0,
    line: 'For one person who wants to stand behind the hills, their artists and their music.',
    includes: ['A wardrobe designed with you and never sold to anyone else', CERT],
    perks: ['Named patron of one RoamWise season, credited on every piece of that season if you wish', 'First look at every future Atelier piece, for life'], experiences: EXPERIENCES },
  { id: 'himalaya', tier: 'patron', title: 'Himalaya', sub: 'One of one', art: 'himalaya.jpg', edition: 1, price: 100 * CRORE, step: 0,
    line: 'The only one. Priced like the mountains: out of reach for almost everyone, on purpose.',
    includes: ['A wardrobe designed with you and never sold to anyone else', CERT],
    perks: ['Founding patron of RoamWise, credited as you wish', 'First look at every future Atelier piece, for life'], experiences: EXPERIENCES },
].map((p) => Object.freeze({ perks: Object.freeze([]), experiences: Object.freeze([]), fp: MASTER[p.id] || '', ...p, includes: Object.freeze([...p.includes.slice(0, -1), HAND, ...p.includes.slice(-1)]) })));
/* Shop and Atelier side by side, shown on the page so nobody has to guess what the higher price is for. */
export const DIFFERENCE = Object.freeze([
  ['Artwork', 'Open designs, printed as often as they are ordered', 'Painted for the Atelier alone. Never printed on any shop product, at any price'],
  ['How many', 'No limit', 'A fixed number, from twenty-five down to one. Then the artwork is retired'],
  ['Finish', 'Printed to order and sent straight to you', 'Numbered by hand and signed by the founder in Almora, in a presentation box'],
  ['The original', 'A print file, used for every order', 'One master painting, held privately. Its fingerprint is sealed into your certificate'],
  ['Proof', 'An invoice', 'A signed certificate with a number anyone can verify, today or in twenty years'],
  ['Price', 'Fixed. Codes and offers apply', 'Rises with every piece placed. No codes, no sales, ever'],
  ['How you get it', 'Checkout in a minute', 'By request, agreed in writing with the founder. Or earned on a trail'],
]);

const pieceOf = (id) => PIECES.find((p) => p.id === id) || null;
const tidy = (r) => (r < 100000 ? Math.ceil(r / 100) * 100 - 1 : Math.ceil(r / 1000) * 1000);
export const priceNow = (p, sold) => (sold > 0 && p.step ? tidy(p.price * Math.pow(1 + p.step, sold)) : p.price);

async function readLedger(env) {
  try { const o = await env.RECORDS.get(LEDGER); const d = o ? JSON.parse(await o.text()) : null; return d && d.sold ? d : { sold: {} }; } catch (_) { return null; }
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sign(secret, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('atelier-cert|' + text))).slice(0, 20).toUpperCase();
}
const certText = (e, pid) => [pid, e.n, e.issuedAt, e.owner || '', e.city || ''].join('|');
/* Public proof (7 Dec 2026, founder: seal, dated digital signature, cryptographic proof). Besides the keyed
 * signature in the certificate number, every certificate is a link in a SHA-256 hash chain: its statement names
 * the piece, number, owner, city, time of signing and the fingerprint of the certificate issued before it.
 * Anyone can recompute the fingerprint from the statement printed on the certificate, and the chain
 * (/shop/atelier/proof, no names) shows no certificate was added, changed or removed afterwards. Hash chains are
 * the kind of proof that is not known to be breakable by quantum computers. */
const sha256 = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
export const statementOf = (p, e) => ['RoamWise Atelier', p.title + ' · ' + p.sub, e.n + ' of ' + p.edition, e.owner || '', e.city || '', 'signed ' + e.issuedAt, 'by Mohit Pandey, Founder',
  ...(e.art ? ['artwork sha256 ' + e.art] : []), 'previous ' + (e.prev || 'genesis')].join(' | ');
export async function certId(secret, pid, e) { return 'RW-' + pid.toUpperCase() + '-' + e.n + '-' + (await sign(secret, certText(e, pid))); }

export function publicPieces(ledger) {
  return PIECES.map((p) => {
    const sold = ((ledger && ledger.sold[p.id]) || []).length, left = Math.max(0, p.edition - sold);
    return { id: p.id, tier: p.tier, title: p.title, sub: p.sub, line: p.line, image: ART + p.art + '?v=2', edition: p.edition, sold, left, price: left ? priceNow(p, sold) : null,
      nextPrice: left > 1 && p.step ? priceNow(p, sold + 1) : null, fingerprint: p.fp, includes: p.includes, perks: p.perks, experiences: p.experiences,
      note: p.experiences.length || p.price >= PERK_FROM ? AGREED : '' };
  });
}

const clean = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (r) => '₹' + Number(r).toLocaleString('en-IN');
const page = (title, body, status = 200) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + esc(title) + '</title><style>body{font:16px Georgia,serif;background:#0b0a08;color:#f3ead8;padding:24px;max-width:560px;margin:auto}input{display:block;width:100%;box-sizing:border-box;margin:6px 0 14px;padding:12px;border-radius:8px;border:1px solid #5a4a2a;background:#15120c;color:#fff;font:inherit}button,.btn{display:inline-block;background:#c9a55a;color:#140f05;border:0;border-radius:4px;padding:14px 20px;font:700 15px system-ui;text-decoration:none}</style><h1>' + esc(title) + '</h1>' + body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleAtelier(request, env, path, deps = {}) {
  const now = (deps.now ? deps.now() : new Date()), nowMs = now.getTime();
  const u = new URL(request.url);
  if (!env.RECORDS) return json({ error: 'unavailable' }, 503);

  if (path === 'shop/atelier/pieces' && request.method === 'GET') {
    const l = await readLedger(env);
    if (!l) return json({ error: 'unavailable' }, 503);
    let counts = { on: {} };
    try { const o = await env.RECORDS.get('shop-atelier/quests.json'); const c = o ? JSON.parse(await o.text()) : null; if (c && c.on) counts = c; } catch (_) { /* counts are decoration */ }
    const pieces = publicPieces(l);
    const r = json({ pieces, difference: DIFFERENCE, perkFrom: PERK_FROM, experienceFrom: EXPERIENCE_FROM, ...publicQuests(l, counts, pieces) });
    r.headers.set('cache-control', 'public, max-age=120');
    return r;
  }

  if (path === 'shop/atelier/verify' && request.method === 'GET') {
    const c = clean(u.searchParams.get('c'), 80).toUpperCase();
    const m = /^RW-([A-Z0-9-]{3,40})-(\d{1,3})-([0-9A-F]{20})$/.exec(c);
    const l = m && env.WALLET_LINK_SECRET ? await readLedger(env) : null;
    const p = m && pieceOf(m[1].toLowerCase());
    const e = l && p ? (l.sold[p.id] || []).find((x) => x.n === Number(m[2])) : null;
    if (!e || (await certId(env.WALLET_LINK_SECRET, p.id, e)) !== c) return json({ genuine: false });
    return json({ genuine: true, certificate: c, piece: p.title, sub: p.sub, number: e.n, edition: p.edition, issued: e.issuedAt.slice(0, 10), signedAt: e.issuedAt, owner: e.owner || '', city: e.city || '', image: ART + p.art + '?v=2', earned: (e.earned && (questOf(e.earned) || {}).title) || '',
      artwork: e.art || '', statement: statementOf(p, e), sha256: e.hash || '', previous: e.prev || 'genesis', inChain: !!(e.hash && (l.chain || []).some((x) => x.hash === e.hash)) });
  }

  if (path === 'shop/atelier/proof' && request.method === 'GET') {
    const l = await readLedger(env);
    if (!l) return json({ error: 'unavailable' }, 503);
    const chain = l.chain || [];
    return json({ algorithm: 'SHA-256 hash chain', count: chain.length, head: chain.length ? chain[chain.length - 1].hash : 'genesis', chain });
  }

  if (path === 'shop/atelier/trail' && request.method === 'GET') return handleTrail(request, env, deps, { now });
  if (path === 'shop/atelier/quest' && request.method === 'POST') return handleQuest(request, env, deps, { now, readLedger, pieces: publicPieces });

  if (path === 'shop/atelier/request' && request.method === 'POST') {
    if (await (deps.overLimit || overLimit)('atelier-req', clientIp(request), 5, 3600)) return json({ error: 'slow', message: 'Please try again in a little while.' }, 429);
    let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad' }, 400); }
    const p = pieceOf(clean(b.piece, 40));
    const name = clean(b.name, 60), phone = clean(b.phone, 20).replace(/[^\d+]/g, ''), email = clean(b.email, 120), city = clean(b.city, 60), note = clean(b.note, 600);
    if (!p) return json({ error: 'piece', message: 'That piece was not found.' }, 404);
    if (name.length < 2 || (phone.replace(/\D/g, '').length < 10 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return json({ error: 'contact', message: 'Please give your name and a mobile number or email.' }, 422);
    const l = await readLedger(env);
    if (!l) return json({ error: 'unavailable' }, 503);
    const sold = (l.sold[p.id] || []).length;
    if (sold >= p.edition) return json({ error: 'gone', message: 'This piece is fully placed and retired.' }, 409);
    const id = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + hex(crypto.getRandomValues(new Uint8Array(4)));
    await env.RECORDS.put('shop-atelier/requests/' + id + '.json', JSON.stringify({ id, piece: p.id, price: priceNow(p, sold), name, phone, email, city, note, at: now.toISOString() }), { httpMetadata: { contentType: 'application/json' } });
    const issue = env.WALLET_LINK_SECRET ? API + '/shop/atelier/issue?p=' + p.id + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, ISSUE_PURPOSE, p.id, nowMs + 60 * 86400000)) : '';
    try {
      await (deps.alertFounder || alertFounder)(env, { subject: 'Atelier request: ' + p.title + ' (' + inr(priceNow(p, sold)) + ')', short: name + ' wants ' + p.title + ' · ' + p.sub + '. Call them.',
        text: ['Piece: ' + p.title + ' · ' + p.sub + ' (number ' + (sold + 1) + ' of ' + p.edition + ')', 'Price now: ' + inr(priceNow(p, sold)), 'Name: ' + name, 'Mobile: ' + (phone || 'not given'), 'Email: ' + (email || 'not given'), 'City: ' + (city || 'not given'), 'Note: ' + (note || 'none'), '',
          'Next: call them, agree the details in writing, take payment by bank transfer, then issue the certificate:', issue].join('\n'), link: issue });
    } catch (_) { /* the request is stored; the weekly check lists unanswered ones */ }
    return json({ ok: true, message: 'Thank you. Mohit will contact you personally within two days.' });
  }

  if (path === 'shop/atelier/issue' && (request.method === 'GET' || request.method === 'POST')) {
    let f = null;
    if (request.method === 'POST') { try { f = await request.formData(); } catch (_) { return page('Try again', '<p>Could not read the form.</p>', 400); } }
    const pid = clean(f ? f.get('p') : u.searchParams.get('p'), 40), t = String((f ? f.get('t') : u.searchParams.get('t')) || '');
    const p = pieceOf(pid);
    /* an earned piece (a finished trail) is issued from its own signed link, which names the trail */
    const qid = clean(f ? f.get('q') : u.searchParams.get('q'), 40), q = qid ? questOf(qid) : null;
    if (qid && (!q || !p || q.piece !== p.id)) return page('Link not valid', '<p>Use the link from the trail email.</p>', 403);
    if (!p || !env.WALLET_LINK_SECRET || !(await verifyLink(env.WALLET_LINK_SECRET, q ? EARN_PURPOSE : ISSUE_PURPOSE, q ? p.id + ':' + q.id : p.id, t, nowMs))) return page('Link not valid', '<p>Use the link from the newest Atelier request email.</p>', 403);
    const l = await readLedger(env);
    if (!l) return page('Try again', '<p>The ledger is unavailable.</p>', 503);
    const list = l.sold[p.id] || (l.sold[p.id] = []);
    if (list.length >= p.edition) return page('Edition complete', '<p>All ' + p.edition + ' of ' + esc(p.title) + ' are placed. Nothing more can be issued.</p>', 409);
    if (q && earnedCount(l, q.id) >= q.slots) return page('Trail complete', '<p>Every place on ' + esc(q.title) + ' has been earned.</p>', 409);
    if (!f) return page('Issue certificate', '<p>' + esc(p.title) + ' · ' + esc(p.sub) + '<br>This will be number <b>' + (list.length + 1) + ' of ' + p.edition + '</b>'
      + (q ? ', earned on the trail <b>' + esc(q.title) + '</b>. Issue only after you have checked every milestone.' : ' at ' + inr(priceNow(p, list.length)) + '. Issue only after payment has arrived.') + ' It cannot be undone.</p>'
      + '<form method="post" action="/shop/atelier/issue"><input type="hidden" name="p" value="' + esc(p.id) + '"><input type="hidden" name="t" value="' + esc(t) + '">' + (q ? '<input type="hidden" name="q" value="' + esc(q.id) + '">' : '')
      + '<label>Name on the certificate<input name="owner" required maxlength="60"></label><label>City (optional)<input name="city" maxlength="60"></label><button type="submit">Issue certificate</button></form>');
    const owner = clean(f.get('owner'), 60), city = clean(f.get('city'), 60);
    if (owner.length < 2) return page('Name needed', '<p>Go back and add the name for the certificate.</p>', 422);
    const chain = l.chain || (l.chain = []);
    const e = { n: list.length + 1, issuedAt: now.toISOString(), owner, city, price: q ? 0 : priceNow(p, list.length), ...(q ? { earned: q.id } : {}), ...(p.fp ? { art: p.fp } : {}), prev: chain.length ? chain[chain.length - 1].hash : 'genesis' };
    e.hash = await sha256(statementOf(p, e));
    list.push(e);
    chain.push({ certificate: await certId(env.WALLET_LINK_SECRET, p.id, e), hash: e.hash, previous: e.prev, signedAt: e.issuedAt });
    await env.RECORDS.put(LEDGER, JSON.stringify(l), { httpMetadata: { contentType: 'application/json' } });
    const c = await certId(env.WALLET_LINK_SECRET, p.id, e), link = SITE + '/shop/atelier/certificate.html?c=' + encodeURIComponent(c);
    return page('Certificate issued', '<p><b>' + esc(c) + '</b><br>' + esc(p.title) + ', number ' + e.n + ' of ' + p.edition + ', for ' + esc(owner) + '.</p><p><a class="btn" href="' + esc(link) + '">Open the certificate</a></p><p>Send this link to the collector. Print it on heavy paper and sign it for the box.</p>');
  }
  return json({ error: 'not_found' }, 404);
}
