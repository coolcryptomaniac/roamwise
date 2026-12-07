/* RoamWise Atelier trails: earn a limited piece instead of buying it (founder, 7 Dec 2026).
 *
 * Founder: "create quests and milestones to complete to win a few Atelier clothes: instead of buying, they provide us
 * value or business of that value. Creators: reels, referrals, shout-outs. Users: tasks, trips taken, amount spent.
 * Partners: creator stays provided, cash given to creators. Make it interesting and a self-propagating network."
 *
 * Rules, enforced here and in tests/shop-atelier-quests.test.mjs:
 *   - Only limited-tier pieces can be earned, and only a set number of each edition (slots). Reserve, luxury and
 *     patron pieces are never earned.
 *   - An earned piece takes a real edition number and raises the price of the next one, exactly like a sale. So
 *     trails make the pieces scarcer for buyers and buyers make them scarcer for walkers.
 *   - Every trail asks for more than the piece is worth: shop spend at least five times its price, or work and
 *     referrals of that order. Nothing is drawn by lot; it is first to finish, checked by the founder.
 *   - Every trail has one milestone that brings other people in (a first order on your code, a creator you
 *     introduce, a host you introduce), and each of them sees the trails too. That is the loop.
 *   - Honest by design: paid-partnership labels on every post, no bought views, cancelled or self-placed orders
 *     do not count. A finished trail is checked by hand before a certificate is issued.
 * Storage: R2 RECORDS shop-atelier/quests.json (how many people are on each trail; contacts kept only as a hash)
 * and shop-atelier/claims/<id>.json (private). */
import { json } from './http.js';
import { signLink } from './wallet-core.js';
import { alertFounder } from './qikink-wallet-alert.js';
import { overLimit, clientIp } from './rate-limit.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const COUNTS = 'shop-atelier/quests.json';
export const EARN_PURPOSE = 'atelier-earn';
export const SPEND_MULTIPLE = 5; // a spend milestone is at least this many times the piece's opening price

export const TRACKS = Object.freeze({ traveller: 'For travellers', creator: 'For creators', partner: 'For hosts and partners' });
const LABEL = 'Every post carries a clear paid-partnership label.';
const CLEAN = 'Cancelled, refunded and self-placed orders do not count.';
/* days: the window from the day you start. spend (rupees) and counts are what the founder checks at the end. */
export const QUESTS = Object.freeze([
  { id: 'pahadi-regular', track: 'traveller', title: 'The Regular', piece: 'buransh-collector', slots: 6, days: 365, spend: 25000,
    line: 'For the ones who keep coming back to the hills, and bring friends.',
    steps: ['Shop orders adding up to ₹25,000 within a year', 'Three friends place their first order with your code', 'Two trips to Kumaon planned on RoamWise and shared as a trip story with your own photos'],
    rules: [CLEAN] },
  { id: 'family-trail', track: 'traveller', title: 'The Family Trail', piece: 'kale-kauva-family', slots: 5, days: 365, spend: 50000,
    line: 'One family, a year of journeys, and a set that only twenty families will ever own.',
    steps: ['Shop orders adding up to ₹50,000 within a year', 'Six friends or relatives place their first order with your code', 'Four trip stories from four different places, with your own photos'],
    rules: [CLEAN] },
  { id: 'reel-maker', track: 'creator', title: 'The Reel Maker', piece: 'buransh-collector', slots: 6, days: 90, refs: 10,
    line: 'Ninety days, eight honest reels, and proof that people listened.',
    steps: ['Eight original reels about RoamWise or the shop in 90 days, on Instagram and YouTube Shorts', 'A shout-out story every week for eight weeks', 'Ten first orders on your code', 'One creator you introduce joins the Creator Circle'],
    rules: [LABEL, 'Bought views, followers or comments end the trail.', CLEAN] },
  { id: 'voice-of-the-hills', track: 'creator', title: 'Voice of the Hills', piece: 'out-of-office-studio', slots: 2, days: 180, refs: 50,
    line: 'Half a year as the voice of your city for the hills.',
    steps: ['Twenty-four original reels in six months', 'Fifty first orders on your code', 'Three creators you introduce join the Creator Circle and each post their first reel', 'One trip to Kumaon filmed as a short series'],
    rules: [LABEL, 'Bought views, followers or comments end the trail.', CLEAN] },
  { id: 'open-door', track: 'partner', title: 'The Open Door', piece: 'out-of-office-studio', slots: 3, days: 365, stays: 5,
    line: 'For the homestay that opens its door to storytellers.',
    steps: ['Your stay is listed on RoamWise', 'Five Creator Circle members hosted for two nights each', 'Each stay ends in a reel that tags your property and RoamWise', 'One more host you introduce lists on RoamWise'],
    rules: ['Stays are arranged through RoamWise so both sides are looked after.', LABEL] },
  { id: 'patron-of-the-circle', track: 'partner', title: 'Patron of the Circle', piece: 'founders-box', slots: 1, days: 365, stays: 15, cash: 100000,
    line: 'For the partner who builds the next generation of hill storytellers.',
    steps: ['Fifteen Creator Circle members hosted for two nights each', '₹1,00,000 paid to Circle creators for their work, through RoamWise', 'Three hosts you introduce list on RoamWise', 'One creator from your own town joins the Circle'],
    rules: ['Creator fees are paid through RoamWise, with a receipt for each.', LABEL] },
]);
export const questOf = (id) => QUESTS.find((q) => q.id === id) || null;

const clean = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const inr = (r) => '₹' + Number(r).toLocaleString('en-IN');
async function readCounts(env) {
  try { const o = await env.RECORDS.get(COUNTS); const d = o ? JSON.parse(await o.text()) : null; return d && d.on ? d : { on: {} }; } catch (_) { return { on: {} }; }
}
export const earnedCount = (ledger, qid) => Object.values((ledger && ledger.sold) || {}).reduce((n, list) => n + list.filter((e) => e.earned === qid).length, 0);

/* What the page shows: the trails, how many slots are left, how many people are walking each, and the roll of honour. */
export function publicQuests(ledger, counts, pieces) {
  const quests = QUESTS.map((q) => {
    const p = pieces.find((x) => x.id === q.piece), earned = earnedCount(ledger, q.id);
    const left = p ? Math.max(0, Math.min(q.slots - earned, p.left)) : 0;
    return { id: q.id, track: q.track, trackName: TRACKS[q.track], title: q.title, line: q.line, piece: q.piece, pieceTitle: p ? p.title + ' · ' + p.sub : '', image: p ? p.image : '',
      worth: p ? p.price : null, slots: q.slots, earned, left, days: q.days, steps: q.steps, rules: q.rules, walking: ((counts.on[q.id] || []).length) };
  });
  const roll = [];
  for (const [pid, list] of Object.entries((ledger && ledger.sold) || {})) {
    const p = pieces.find((x) => x.id === pid);
    for (const e of list) { const q = e.earned && questOf(e.earned); if (p && q) roll.push({ name: e.owner || '', city: e.city || '', trail: q.title, piece: p.title, number: e.n, edition: p.edition, on: String(e.issuedAt || '').slice(0, 10) }); }
  }
  roll.sort((a, b) => (a.on < b.on ? 1 : -1));
  return { quests, roll: roll.slice(0, 30) };
}

/* POST shop/atelier/quest { quest, stage: 'start' | 'claim', name, phone, email, city, handle, proof, invitedBy } */
export async function handleQuest(request, env, deps, ctx) {
  const now = ctx.now, nowMs = now.getTime();
  if (await (deps.overLimit || overLimit)('atelier-quest', clientIp(request), 5, 3600)) return json({ error: 'slow', message: 'Please try again in a little while.' }, 429);
  let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad' }, 400); }
  const q = questOf(clean(b.quest, 40)), stage = b.stage === 'claim' ? 'claim' : 'start';
  const name = clean(b.name, 60), phone = clean(b.phone, 20).replace(/[^\d+]/g, ''), email = clean(b.email, 120).toLowerCase(), city = clean(b.city, 60);
  const handle = clean(b.handle, 80), proof = clean(b.proof, 1500), invitedBy = clean(b.invitedBy, 80);
  if (!q) return json({ error: 'quest', message: 'That trail was not found.' }, 404);
  if (name.length < 2 || (phone.replace(/\D/g, '').length < 10 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return json({ error: 'contact', message: 'Please give your name and a mobile number or email.' }, 422);
  if (stage === 'claim' && proof.length < 20) return json({ error: 'proof', message: 'Please add links or order numbers that show each milestone.' }, 422);
  const ledger = await ctx.readLedger(env);
  if (!ledger) return json({ error: 'unavailable' }, 503);
  const view = publicQuests(ledger, { on: {} }, ctx.pieces(ledger)).quests.find((x) => x.id === q.id);
  if (!view.left) return json({ error: 'gone', message: 'Every place on this trail has been earned. Another trail may still be open.' }, 409);
  const id = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + hex(crypto.getRandomValues(new Uint8Array(4)));
  await env.RECORDS.put('shop-atelier/claims/' + id + '.json', JSON.stringify({ id, quest: q.id, stage, name, phone, email, city, handle, proof, invitedBy, at: now.toISOString() }), { httpMetadata: { contentType: 'application/json' } });
  /* one person counts once per trail: only a hash of the contact is kept beside the count */
  const who = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q.id + '|' + (phone.replace(/\D/g, '').slice(-10) || email)))).slice(0, 16);
  const counts = await readCounts(env), list = counts.on[q.id] || (counts.on[q.id] = []);
  const fresh = !list.includes(who);
  if (fresh && list.length < 5000) { list.push(who); await env.RECORDS.put(COUNTS, JSON.stringify(counts), { httpMetadata: { contentType: 'application/json' } }); }
  const details = ['Trail: ' + q.title + ' (' + TRACKS[q.track] + ')', 'Piece: ' + view.pieceTitle + ', worth ' + inr(view.worth) + ' today', 'Name: ' + name, 'Mobile: ' + (phone || 'not given'), 'Email: ' + (email || 'not given'),
    'City: ' + (city || 'not given'), 'Handle or property: ' + (handle || 'not given'), 'Invited by: ' + (invitedBy || 'nobody named')];
  try {
    if (stage === 'claim') {
      const issue = env.WALLET_LINK_SECRET ? API + '/shop/atelier/issue?p=' + q.piece + '&q=' + q.id + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, EARN_PURPOSE, q.piece + ':' + q.id, nowMs + 60 * 86400000)) : '';
      await (deps.alertFounder || alertFounder)(env, { subject: 'Atelier trail finished: ' + q.title + ' (' + name + ')', short: name + ' says they finished ' + q.title + '. Check the proof.',
        text: [...details, '', 'Milestones:', ...q.steps.map((s, i) => (i + 1) + '. ' + s), '', 'Their proof:', proof, '', 'Check every milestone against orders, codes and posts. Only if all are met, issue the earned certificate:', issue].join('\n'), link: issue });
    } else if (fresh) {
      await (deps.alertFounder || alertFounder)(env, { subject: 'Atelier trail started: ' + q.title + ' (' + name + ')', short: name + ' started ' + q.title + '.', text: [...details, '', 'Nothing to do yet. Their ' + q.days + ' days start today.'].join('\n') });
    }
  } catch (_) { /* stored; the weekly shop check lists unanswered claims */ }
  return json({ ok: true, message: stage === 'claim' ? 'Thank you. Mohit will check each milestone and write to you within a week.' : 'You are on the trail. Your ' + q.days + ' days start today. Come back to this page when every milestone is done.' });
}
