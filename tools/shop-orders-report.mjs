// Read-only shop order report for the founder (no personal data is printed: the repo and its logs are public).
// Run by .github/workflows/shop-orders-report.yml with the FIREBASE_SERVICE_ACCOUNT repository secret.
import { getServiceAccountAccessToken, parseServiceAccount } from '../worker/lib/service-account.js';
import { getDoc, listDocs } from '../worker/lib/firestore-rest.js';

const env = { FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT };
const sa = parseServiceAccount(env);
const token = await getServiceAccountAccessToken(env);
const cfg = await getDoc(env, token, sa.project_id, 'config/shop');
console.log('config/shop:', JSON.stringify(Object.fromEntries(Object.entries(cfg || {}).filter(([k]) => !/by$/i.test(k)))));
const all = await listDocs(env, token, sa.project_id, 'shopOrders', 500);
all.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
console.log('orders:', all.length);
for (const o of all.slice(0, 15)) {
  console.log(JSON.stringify({
    id: o.id || o.orderId, createdAt: o.createdAt, status: o.status, method: o.method, env: o.environment,
    totalRs: (o.totalPaise || 0) / 100, lines: (o.lines || []).map((l) => (l.productId || l.name) + ' x' + l.qty + (l.variantLabel ? ' ' + l.variantLabel : '')),
    cashfreeOrder: !!o.cashfreeOrderId, paidAt: o.paidAt || null, fulfilment: o.fulfilmentState, note: o.fulfilmentNote || null,
    qikinkOrderId: o.qikinkOrderId || o.qikinkOrder || null, attention: !!o.attentionAlerted, integrityFlag: !!o.integrityFlag,
  }));
}

// Qikink side: look up the submitted orders (status, AWB, tracking). Prints no address or phone.
if (process.env.QK_ID && process.env.QK_LIVE) {
  const base = 'https://api.qikink.com';
  const t = await fetch(base + '/api/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ClientId: process.env.QK_ID, client_secret: process.env.QK_LIVE }).toString() }).then((r) => r.json()).catch(() => ({}));
  if (!t.Accesstoken) console.log('qikink: token failed');
  for (const o of all.filter((x) => x.qikinkOrderId).slice(0, 5)) {
    const r = await fetch(base + '/api/order?id=' + encodeURIComponent(o.qikinkOrderId), { headers: { ClientId: process.env.QK_ID, Accesstoken: t.Accesstoken } });
    const j = await r.json().catch(() => null);
    const pick = (x) => x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => /status|awb|track|courier|ship|date|number|id|sku|quantity|price|total/i.test(k) && !/phone|mobile|email|address|zip|pin|name/i.test(k))) : x;
    const rows = Array.isArray(j) ? j : (j && (j.data || j.order || j.orders)) || j;
    console.log('qikink fields', JSON.stringify(Object.keys(Array.isArray(j) ? (j[0] || {}) : (j || {}))));
    const deep = (x, d = 0) => x && typeof x === 'object' && d < 3 ? Object.fromEntries(Object.entries(x).filter(([k]) => !/phone|mobile|email|address|zip|pin|name|city|province/i.test(k)).map(([k, v]) => [k, deep(v, d + 1)])) : x;
    console.log('qikink detail', JSON.stringify(deep(Array.isArray(j) ? j[0] : j)).slice(0, 3000));
    console.log('qikink order', o.qikinkOrderId, 'http', r.status, JSON.stringify(Array.isArray(rows) ? rows.map(pick) : pick(rows)).slice(0, 1500));
    if (Array.isArray(rows) && rows[0] && rows[0].line_items) console.log('  lines', JSON.stringify(rows[0].line_items.map(pick)).slice(0, 800));
  }
}
