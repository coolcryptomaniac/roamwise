/* Qikink wallet low: tell the founder at once so a paid order is never stuck (1 Dec 2026).
 * Founder wants to keep only a small float in the Qikink wallet in lean periods and top it up per order, so the
 * moment Qikink refuses an order for balance he gets:
 *   - an email to founder@roamwise.co.in (always),
 *   - WhatsApp: the approved utility template `ops_qikink_wallet` when WHATSAPP_TEMPLATES_ENABLED, otherwise the free
 *     CallMeBot personal-alert API when CALLMEBOT_APIKEY is set (both to FOUNDER_WHATSAPP),
 *   - Telegram when TELEGRAM_BOT_TOKEN and FOUNDER_TELEGRAM_CHAT_ID are set.
 * Each message lists the waiting orders, what customers paid, a rough top-up amount and a signed "send now" link
 * that retries the waiting orders straight after the top-up (otherwise the hourly cron does it).
 * One alert per new waiting order; while orders keep waiting, a reminder at most every 6 hours.
 * No customer name, phone or address is ever included. Never throws. */
import { sendMail } from './mailer.js';
import { sendWhatsAppTemplate } from './whatsapp.js';
import { signLink, verifyLink } from './wallet-core.js';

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

export async function alertFounder(env, { subject, text, short, link, template, params = [] }, deps = {}) {
  const send = deps.sendMail || sendMail, wa = deps.whatsapp || sendWhatsAppTemplate, f = deps.fetch || fetch;
  const out = [];
  try { const r = await send(env, { to: FOUNDER, subject, text: text + (link ? '\n\nSend the waiting orders now: ' + link : '') }); if (r && r.ok !== false) out.push('email'); } catch (_) { /* next channel */ }
  const phone = String(env.FOUNDER_WHATSAPP || '').replace(/[^\d+]/g, '');
  if (phone) {
    let sent = false;
    if (env.WHATSAPP_TEMPLATES_ENABLED === 'true') { try { sent = !!(await wa(env, phone, template, params, link)).sent; } catch (_) { sent = false; } }
    if (!sent && env.CALLMEBOT_APIKEY) {
      const to = phone.startsWith('+') ? phone : '+' + (phone.length === 10 ? '91' + phone : phone);
      try { const r = await f('https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent(to) + '&apikey=' + encodeURIComponent(env.CALLMEBOT_APIKEY) + '&text=' + encodeURIComponent(short + (link ? '\n' + link : ''))); sent = r.ok; } catch (_) { sent = false; }
    }
    if (sent) out.push('whatsapp');
  }
  if (env.TELEGRAM_BOT_TOKEN && /^-?\d{3,20}$/.test(String(env.FOUNDER_TELEGRAM_CHAT_ID || ''))) {
    try {
      const r = await f('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: env.FOUNDER_TELEGRAM_CHAT_ID, text: short + (link ? '\n' + link : ''), disable_web_page_preview: true }) });
      if (r.ok) out.push('telegram');
    } catch (_) { /* best effort */ }
  }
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
    const channels = await alertFounder(env, { subject: 'Qikink wallet low: ' + n + ' paid order' + (n > 1 ? 's' : '') + ' waiting (top up ~₹' + need.toLocaleString('en-IN') + ')', text, short, link,
      template: 'ops_qikink_wallet', params: [String(n), '₹' + need.toLocaleString('en-IN')] }, deps);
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
