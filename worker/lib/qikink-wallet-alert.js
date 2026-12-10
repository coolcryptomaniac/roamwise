/* Qikink wallet low: tell the founder at once so a paid order is never stuck (1 Dec 2026).
 * Founder keeps only a small float in the Qikink wallet in lean periods and tops it up per order, so the moment
 * Qikink refuses an order for balance he gets (founder's choice: email and app notification only):
 *   - an email to founder@roamwise.co.in,
 *   - a push notification on every device of every RoamWise admin (Operations channel), which opens the
 *     signed "send now" link.
 * Each alert lists the waiting orders, what customers paid, a rough top-up amount and the "send now" link that
 * retries the waiting orders straight after the top-up (otherwise the hourly cron does it).
 * One alert per new waiting order; while orders keep waiting, a reminder at most every 6 hours.
 * No customer name, phone or address is ever included. Never throws. */
import { sendMail } from './mailer.js';
import { signLink, verifyLink } from './wallet-core.js';
import { getDoc, listDocs } from './firestore-rest.js';
import { pushTokensOf } from './reminder-core.js';
import { sendOne } from '../handlers/push.js';

export const FOUNDER = 'founder@roamwise.co.in';
const KEY = 'qkwallet:waiting', LAST = 'qkwallet:lastAlert';
export const REMIND_MS = 6 * 3600 * 1000;
const API = 'https://roamwise-api.founder-f53.workers.dev';
const rs = (p) => '₹' + Math.round((Number(p) || 0) / 100).toLocaleString('en-IN');

/* Rough Qikink charge: blank + print is about 30–40% of our price, plus about ₹70 shipping per order. Rounded up to
 * the next ₹100 so one top-up clears every waiting order. Qikink's dashboard shows the exact amount. */
export function topUpEstimate(list) {
  const r = list.reduce((s, o) => s + (Number(o.subtotalPaise) || 0) * 0.45 / 100 + 70, 0);
  return Math.max(100, Math.ceil(r / 100) * 100);
}

async function readList(env) { try { const l = JSON.parse((await env.RW_KV.get(KEY)) || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; } }

export async function retryLink(env, nowMs) {
  if (!env.WALLET_LINK_SECRET) return '';
  return API + '/shop/qikink/retry?t=' + await signLink(env.WALLET_LINK_SECRET, 'qkretry', 'all', nowMs + 3 * 86400000);
}
export async function retryLinkOk(env, t, nowMs) { return verifyLink(env.WALLET_LINK_SECRET, 'qkretry', 'all', t, nowMs); }

async function pushAdmins(env, ctx, { title, body, url }) {
  if (!ctx || !ctx.accessToken || !ctx.projectId) return 0;
  let sent = 0;
  const admins = await listDocs(env, ctx.accessToken, ctx.projectId, 'admins', 20).catch(() => []);
  for (const a of admins) {
    const user = await getDoc(env, ctx.accessToken, ctx.projectId, 'users/' + a.id).catch(() => null);
    for (const t of user ? pushTokensOf(user) : []) {
      try { const r = await sendOne(ctx.accessToken, ctx.projectId, t.token, { title, body }, { rw_category: 'operations', rw_url: url }, url); if (r && r.ok) sent++; } catch (_) { /* next device */ }
    }
  }
  return sent;
}

export async function alertFounder(env, { subject, text, short, link, linkLabel }, deps = {}) {
  const send = deps.sendMail || sendMail, push = deps.push || pushAdmins;
  const out = [];
  try { const r = await send(env, { to: FOUNDER, subject, text: text + (link ? '\n\n' + (linkLabel || 'Send the waiting orders now') + ': ' + link : '') }); if (r && r.ok !== false) out.push('email'); } catch (_) { /* next channel */ }
  try { if (await push(env, deps.ctx, { title: subject.slice(0, 80), body: short.slice(0, 180), url: link || 'https://dashboard.qikink.com' })) out.push('push'); } catch (_) { /* best effort */ }
  return out;
}

/* Called by shop fulfilment when Qikink refused an order for wallet balance. */
export async function onWalletShort(env, order, reason, deps = {}) {
  try {
    if (!env || !env.RW_KV) return { alerted: false, reason: 'no_kv' };
    const nowMs = deps.now ? deps.now() : Date.now();
    const id = String(order.orderId || order.id || '');
    const list = await readList(env);
    const isNew = !list.some((o) => o.id === id);
    if (isNew) list.push({ id, subtotalPaise: Number(order.subtotalPaise) || 0, totalPaise: Number(order.totalPaise) || 0,
      items: (order.lines || order.items || []).reduce((s, l) => s + (Number(l.qty) || 1), 0) || 1, at: nowMs });
    await env.RW_KV.put(KEY, JSON.stringify(list.slice(-50)), { expirationTtl: 7 * 86400 });
    const last = Number(await env.RW_KV.get(LAST)) || 0;
    if (!isNew && nowMs - last < REMIND_MS) return { alerted: false, reason: 'reminded_recently' };
    const paid = list.reduce((s, o) => s + o.totalPaise, 0), need = topUpEstimate(list);
    const link = await retryLink(env, nowMs);
    const n = list.length;
    const short = 'RoamWise shop: ' + n + ' paid order' + (n > 1 ? 's are' : ' is') + ' waiting. Qikink wallet is low. Top up about ₹' + need.toLocaleString('en-IN') + ' (customers paid ' + rs(paid) + ').';
    const text = [short, '', 'Waiting orders:', ...list.map((o) => '- ' + o.id + ' · ' + o.items + ' item' + (o.items > 1 ? 's' : '') + ' · customer paid ' + rs(o.totalPaise)),
      '', 'Qikink said: ' + String(reason || '').replace(/^wallet:\s*/, '').slice(0, 200), '',
      'Top up at https://dashboard.qikink.com (Wallet). The exact charge is shown there; ₹' + need.toLocaleString('en-IN') + ' is a safe estimate.',
      'After topping up, tap the link below to send the orders straight away. Otherwise they are retried every hour for a day.', '', 'RoamWise automation'].join('\n');
    const channels = await alertFounder(env, { subject: 'Qikink wallet low: ' + n + ' paid order' + (n > 1 ? 's' : '') + ' waiting (top up ~₹' + need.toLocaleString('en-IN') + ')', text, short, link }, deps);
    await env.RW_KV.put(LAST, String(nowMs), { expirationTtl: 7 * 86400 });
    return { alerted: true, channels };
  } catch (_) { return { alerted: false, reason: 'error' }; }
}

/* Called when an order reaches Qikink: it is no longer waiting. */
export async function onWalletCleared(env, orderId) {
  try {
    if (!env || !env.RW_KV) return;
    const list = await readList(env), id = String(orderId || '');
    if (!list.some((o) => o.id === id)) return;
    const rest = list.filter((o) => o.id !== id);
    if (rest.length) await env.RW_KV.put(KEY, JSON.stringify(rest), { expirationTtl: 7 * 86400 });
    else { await env.RW_KV.delete(KEY); await env.RW_KV.delete(LAST); }
  } catch (_) { /* best effort */ }
}
