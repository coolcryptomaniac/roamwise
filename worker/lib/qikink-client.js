/* Qikink Order API client. Secrets come only from Worker secrets (QIKINK_CLIENT_ID, QIKINK_CLIENT_SECRET).
 * Qikink issues a NEW access token on every token call and invalidates the previous one, so the token is
 * cached by the caller (Firestore, server-only) and refreshed at most once per request on a 401/403.
 * Results are classified so callers never double-submit: ok | retryable (safe to try again) | permanent. */
const SANDBOX = 'https://sandbox.qikink.com';
const LIVE = 'https://api.qikink.com';

export const qikinkEnvName = (env) => (String(env.QIKINK_ENV || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox');
export const qikinkConfigured = (env) => !!(env && env.QIKINK_CLIENT_ID && env.QIKINK_CLIENT_SECRET);

const safeText = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);

/* store = { read(): Promise<{token, expiresAt}|null>, write({token, expiresAt}): Promise<void> } */
export function createQikinkClient({ env, fetchImpl = (...a) => fetch(...a), now = () => Date.now(), store }) {
  const base = qikinkEnvName(env) === 'live' ? LIVE : SANDBOX;

  async function freshToken() {
    const res = await fetchImpl(`${base}/api/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ClientId: String(env.QIKINK_CLIENT_ID), client_secret: String(env.QIKINK_CLIENT_SECRET) }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.Accesstoken) throw new Error('qikink_token_failed_' + res.status);
    const ttl = Math.max(60, Number(data.expires_in) || 3600);
    const entry = { token: String(data.Accesstoken), expiresAt: now() + (ttl - 120) * 1000 };
    if (store) { try { await store.write(entry); } catch (_) { /* cache is best effort */ } }
    return entry.token;
  }

  async function getToken(force) {
    if (!force && store) {
      let c = null;
      try { c = await store.read(); } catch (_) { c = null; }
      if (c && c.token && Number(c.expiresAt) > now()) return c.token;
    }
    return freshToken();
  }

  async function post(path, body, token) {
    return fetchImpl(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ClientId: String(env.QIKINK_CLIENT_ID), Accesstoken: token },
      body: JSON.stringify(body),
    });
  }

  /* Submit one order. Never throws. */
  async function createOrder(body) {
    let res;
    try {
      let token = await getToken(false);
      res = await post('/api/order/create', body, token);
      if (res.status === 401 || res.status === 403) { token = await getToken(true); res = await post('/api/order/create', body, token); }
    } catch (e) {
      return { retryable: true, reason: safeText(e && e.message || 'network_error') };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.order_id != null) return { ok: true, qikinkOrderId: String(data.order_id) };
    if (res.status === 429 || res.status >= 500) return { retryable: true, reason: 'http_' + res.status };
    if (res.status === 401 || res.status === 403) return { retryable: true, reason: 'auth_' + res.status };
    /* Empty prepaid wallet (30 Nov 2026): Qikink refuses the order without creating it, so it is safe to retry.
     * The hourly cron resends it (up to MAX_ATTEMPTS) and it goes out by itself once the wallet is topped up. */
    const msg = safeText(data.error || data.message || '');
    if (/wallet|balance|insufficient|recharge|low fund|add fund/i.test(msg)) return { retryable: true, reason: 'wallet: ' + msg };
    return { permanent: true, reason: safeText(data.error || data.message || 'http_' + res.status) };
  }

  /* Read one order back (status, AWB, courier). Never throws. GET /api/order?id=<qikink order id>. */
  async function getOrder(qikinkOrderId) {
    const get = (token) => fetchImpl(`${base}/api/order?id=${encodeURIComponent(String(qikinkOrderId))}`, { headers: { ClientId: String(env.QIKINK_CLIENT_ID), Accesstoken: token } });
    try {
      let token = await getToken(false);
      let res = await get(token);
      if (res.status === 401 || res.status === 403) { token = await getToken(true); res = await get(token); }
      if (!res.ok) return { ok: false, reason: 'http_' + res.status };
      const data = await res.json().catch(() => null);
      const row = Array.isArray(data) ? data[0] : (data && (Array.isArray(data.data) ? data.data[0] : data.data || data.order)) || data;
      if (!row || typeof row !== 'object') return { ok: false, reason: 'empty' };
      return { ok: true, ...qikinkTracking(row), costRs: qikinkCostRs(row) };
    } catch (e) { return { ok: false, reason: safeText(e && e.message || 'network_error') }; }
  }

  return { createOrder, getOrder, getToken };
}

/* Status, AWB, courier and tracking link out of a Qikink order row, whatever the field names (they vary). */
export function qikinkTracking(row) {
  const flat = {};
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 3) return;
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object') walk(v, depth + 1);
      else if (v != null && v !== '' && flat[k.toLowerCase()] === undefined) flat[k.toLowerCase()] = String(v);
    }
  })(row, 0);
  const pick = (re) => { for (const [k, v] of Object.entries(flat)) if (re.test(k)) return v.slice(0, 200); return ''; };
  const trackingUrl = pick(/track(ing)?_?(url|link)/);
  return {
    status: String(row.status || pick(/^(order_)?status$/) || '').slice(0, 60),
    awb: pick(/awb|tracking_?(no|number|id)$/),
    courier: pick(/courier|carrier|shipping_?partner/),
    trackingUrl: /^https:\/\//.test(trackingUrl) ? trackingUrl : '',
  };
}

/* What Qikink charges for the goods on this order, before GST and courier: (blank + every print) x quantity. */
export function qikinkCostRs(row) {
  const items = row && (Array.isArray(row.line_items) ? row.line_items : row.line_items && typeof row.line_items === 'object' ? Object.values(row.line_items) : []);
  if (!items || !items.length) return null;
  let total = 0;
  for (const it of items) {
    const prints = (Array.isArray(it.designs) ? it.designs : []).reduce((a, d) => a + (Number(d.printing_cost) || 0), 0);
    total += ((Number(it.price) || 0) + prints) * (Number(it.quantity) || 1);
  }
  return total > 0 ? Math.round(total * 100) / 100 : null;
}
