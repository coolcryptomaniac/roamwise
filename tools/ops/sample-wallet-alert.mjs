#!/usr/bin/env node
/* Sends the founder a SAMPLE of the Qikink wallet-low alert (email + app push) so he can see what it looks like.
 * Uses the real alert builder (worker/lib/qikink-wallet-alert.js) with a made-up order and an in-memory store, so
 * nothing in the shop changes. Push goes to every RoamWise admin device through the service account; the email
 * text is written to build/sample-alert/ for the workflow's mail step. Needs FIREBASE_SERVICE_ACCOUNT_JSON. */
import fs from 'node:fs';
import { onWalletShort } from '../../worker/lib/qikink-wallet-alert.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../../worker/lib/service-account.js';

const env = { FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON, RW_KV: (() => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; })() };
let ctx = null;
try { ctx = { accessToken: await getServiceAccountAccessToken(env), projectId: parseServiceAccount(env).project_id }; } catch (e) { console.log('service account unavailable: ' + e.message); }
let mail = null;
const order = { orderId: 'RWS-SAMPLE0000', subtotalPaise: 199900, totalPaise: 199900, lines: [{ qty: 1 }] };
const r = await onWalletShort(env, order, 'wallet: Insufficient wallet balance (SAMPLE)', {
  ctx, sendMail: async (_e, m) => { mail = m; return { ok: true }; },
});
fs.mkdirSync('build/sample-alert', { recursive: true });
fs.writeFileSync('build/sample-alert/subject.txt', '[SAMPLE] ' + (mail ? mail.subject : 'Qikink wallet low'));
fs.writeFileSync('build/sample-alert/body.txt', 'This is a SAMPLE of the alert you will get when a paid shop order is waiting on a low Qikink wallet. Nothing needs doing.\n\n' + (mail ? mail.text : '') + '\n\n(In a real alert a "send now" link appears here.)');
console.log('channels:', JSON.stringify(r.channels || []), '(email is sent by the next workflow step)');
