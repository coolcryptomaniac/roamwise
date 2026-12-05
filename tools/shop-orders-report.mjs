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
