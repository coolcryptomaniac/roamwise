#!/usr/bin/env node
/* Read-only: lists shop orders from the last 3 days (id, time, status, method, total, Qikink state, environment).
 * No names, phones, emails or addresses are printed. Needs FIREBASE_SERVICE_ACCOUNT_JSON. */
import { getServiceAccountAccessToken, parseServiceAccount } from '../../worker/lib/service-account.js';
import { listDocs } from '../../worker/lib/firestore-rest.js';
const env = { FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON };
const token = await getServiceAccountAccessToken(env), pid = parseServiceAccount(env).project_id;
const since = new Date(Date.now() - 3 * 86400000).toISOString();
const docs = await listDocs(env, token, pid, 'shopOrders', 1000);
const rows = docs.map((d) => ({ id: d.id, at: d.createdAt || d.paidAt || d.updatedAt || '', status: d.status, method: d.method, total: '₹' + Math.round((d.totalPaise || 0) / 100), q: d.fulfilmentState || '', env: d.environment || d.qikinkEnvironment || '', items: (d.lines || []).map((l) => l.id + '×' + l.qty).join(' ') }))
  .filter((r) => r.at >= since).sort((a, b) => (a.at < b.at ? 1 : -1));
console.log('orders in the last 3 days:', rows.length, '(all time:', docs.length + ')');
for (const r of rows) console.log([r.at, r.id, r.status, r.method, r.total, r.q, r.env, r.items].join(' | '));
