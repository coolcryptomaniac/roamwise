/* worker/handlers/discovery-drafts.js — daily: draft "something exciting" notifications from real content.

   runDiscoveryDrafts(env, { dry, now, deps }) runs in the daily cron BEFORE the team digest, so the
   founder's morning push can say "3 notifications ready to approve (shop, destination, offer)".

   It only CREATES notificationQueue drafts (status 'queued', source 'auto'). Delivery still needs the
   admin's "Review & approve" tap, and then goes only to people who switched that topic on.
   Limits: at most 2 new drafts a day, never more than MAX_QUEUED_AUTO unapproved auto drafts waiting,
   and each item is drafted once (a KV marker survives the admin deleting the draft).
   Switch off with the Worker var DISCOVERY_DRAFTS = "false". Wording and rules: lib/discovery-drafts-core.js. */
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { getDoc, createDocIfAbsent, queryEqualsString } from '../lib/firestore-rest.js';
import { SHOP_CATALOGUE } from '../lib/shop-catalogue.js';
import { liveProducts } from '../lib/shop-d1-catalogue.js';
import { publicCatalog } from '../lib/roamwise-discovery-catalog.js';
import * as core from '../lib/discovery-drafts-core.js';

const PER_DAY = 2;
const MARK_TTL = 365 * 86400;

async function d1CreatedAt(env) {
  if (!env || !env.DB) return {};
  try {
    const r = await env.DB.prepare("SELECT id, created_at FROM shop_products WHERE status = 'live'").all();
    return Object.fromEntries((r.results || []).map((x) => [x.id, x.created_at]));
  } catch (_) { return {}; }
}

function realDeps(env) {
  let auth = null;
  const ctx = async () => {
    if (!auth) auth = { projectId: parseServiceAccount(env).project_id, token: await getServiceAccountAccessToken(env) };
    return auth;
  };
  return {
    queued: async () => { const a = await ctx(); return queryEqualsString(env, a.token, a.projectId, 'notificationQueue', 'status', 'queued', 50); },
    offers: async () => { const a = await ctx(); const d = await getDoc(env, a.token, a.projectId, 'config/notificationOffers').catch(() => null); return d && Array.isArray(d.list) ? d.list : []; },
    products: async () => {
      const created = await d1CreatedAt(env);
      const live = (await liveProducts(env)).map((p) => ({ ...p, createdAt: created[p.id] || '' }));
      const have = new Set(SHOP_CATALOGUE.products.map((p) => p.id));
      return SHOP_CATALOGUE.products.concat(live.filter((p) => !have.has(p.id)));
    },
    places: async () => publicCatalog(),
    create: async (id, doc) => { const a = await ctx(); return createDocIfAbsent(env, a.token, a.projectId, 'notificationQueue', id, doc); },
    kv: env.RW_KV,
  };
}

export async function runDiscoveryDrafts(env, opts = {}) {
  const report = { dry: opts.dry === true, drafted: [], waiting: 0, skipped: null };
  if (env.DISCOVERY_DRAFTS === 'false') return { ...report, skipped: 'switched_off' };
  const d = opts.deps || (env.FIREBASE_SERVICE_ACCOUNT_JSON ? realDeps(env) : null);
  if (!d || !d.kv) return { ...report, skipped: 'not_configured' };
  const nowMs = opts.now || Date.now();

  const queued = await d.queued().catch(() => []);
  const autoWaiting = queued.filter((n) => n && n.source === 'auto').length;
  report.waiting = autoWaiting;
  let room = Math.min(PER_DAY, core.MAX_QUEUED_AUTO - autoWaiting);
  if (room <= 0) return { ...report, skipped: 'approvals_backlog' };

  const [products, places, offers] = await Promise.all([
    d.products().catch(() => []), d.places().catch(() => []), d.offers().catch(() => []),
  ]);
  const kindsToday = new Set();
  for (const c of core.candidateDrafts({ products, places, offers, nowMs })) {
    if (room <= 0) break;
    if (kindsToday.has(c.kind) && c.kind !== 'offer') continue; // a mix, not two tees in one day
    const mark = 'rw:draft:v1:' + c.id;
    if (await d.kv.get(mark)) continue;
    if (!report.dry) {
      const made = await d.create(c.id, core.queueDoc(c, new Date(nowMs).toISOString())).catch(() => false);
      await d.kv.put(mark, '1', { expirationTtl: MARK_TTL });
      if (!made) continue; // an older draft with this id already exists
    }
    report.drafted.push({ id: c.id, kind: c.kind, title: c.title });
    kindsToday.add(c.kind);
    room--;
  }
  report.waiting = autoWaiting + report.drafted.length;
  return report;
}
