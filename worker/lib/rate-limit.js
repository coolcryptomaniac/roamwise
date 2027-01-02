/* ============================================================================
   worker/lib/rate-limit.js — generic per-key N-per-window limiter (additive).
   ============================================================================
   Uses the Cloudflare Cache API (free, no KV writes — see the "staying free"
   note in lib/http.js). Each hit claims one "slot" key for the current window;
   when all `limit` slots are taken the caller is limited.

   Honest limits: the cache is per data-centre and not atomic, so this is a
   speed bump against floods and scripts, not an exact meter. It FAILS OPEN
   (never blocks real users because the limiter itself broke). Money and
   entitlement checks stay in their own handlers and are not touched here.
   ========================================================================= */

export async function sha256Hex(text){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf)).slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* Returns true when this hit is OVER the limit. One counter per key per
   window: one cache read (+ one write) per request, however high the limit. */
export async function overLimit(name, key, limit, windowSec, cacheImpl){
  try{
    const cache = cacheImpl || caches.default;
    const win = Math.floor(Date.now() / (windowSec * 1000));
    const k = new Request(`https://rl.invalid/${name}/${key}/${win}`);
    const hit = await cache.match(k);
    const n = hit ? (parseInt(await hit.text(), 10) || 0) : 0;
    if(n >= limit) return true;
    await cache.put(k, new Response(String(n + 1), { headers: { 'Cache-Control': `max-age=${windowSec}` } }));
    return false;
  }catch(e){ return false; }
}

export function clientIp(request){
  return request.headers.get('CF-Connecting-IP') || 'anon';
}

/* Public routes → [name, per-IP backstop, windowSec, per-user limit].
   Phones on Jio/Airtel and college Wi-Fi share IPs, so the IP number is only a
   loose backstop; the tight limit is per signed-in user (hash of the bearer
   token). Forged tokens just land in their own bucket and are rejected 401 by
   the handler, and still count against the IP backstop. */
export const ROUTE_LIMITS = {
  'cashfree/order':          ['cf-order', 600, 600, 10],
  'bhakti/order':            ['bhakti-order', 600, 600, 10],
  'partner/cashfree/order':  ['pcf-order', 600, 600, 10],
  'payment-events':          ['pay-ev', 2000, 600, 120],
  'music-order':             ['music-order', 300, 600, 0],
  'cinema-order':            ['cinema-order', 600, 600, 10],
  'cinema-say':              ['cinema-say', 600, 600, 6],
  'cinema-screen':           ['cinema-screen', 60, 600, 0],
  'cinema-seat':             ['cinema-seat', 3000, 600, 20],
  'cinema-media':            ['cinema-media', 600, 600, 12],
  'shop-order':              ['shop-order', 300, 600, 0],
  'shop-quote':              ['shop-quote', 600, 600, 0],
  'trek-enquiry':            ['trek-enquiry', 20, 600, 0],
  'trek-order':              ['trek-order', 300, 600, 10],
  'trek-quote':              ['trek-quote', 400, 600, 0],
  'trek-status':             ['trek-status', 2000, 600, 120],
  'leads':                   ['leads', 12, 600, 0],
  'b2b-mou':                 ['b2b-mou', 30, 600, 0],
  'onboard':                 ['onboard', 120, 600, 12],
  'wallet-link':             ['wallet-link', 10, 600, 0],
  'exit':                    ['exit', 40, 600, 0],
  'wallet':                  ['wallet', 600, 600, 60],
  'stay-order':              ['stay-order', 300, 600, 0],
  'status':                  ['cf-status', 2000, 600, 120],
  'ai-anon':                 ['ai-anon', 200, 60, 0],
  'flood':                   ['flood', 1500, 60, 0]
};

export function routeKey(path, method){
  if(method === 'POST' && (path === 'cashfree/order' || path === 'bhakti/order' || path === 'partner/cashfree/order' || path === 'payment-events' || path === 'music/order')) return path;
  if(method === 'POST' && path === 'cinema/screen/open') return 'cinema-screen';
  if(method === 'POST' && path === 'cinema/chat/ticket') return 'cinema-seat';
  if(method === 'PUT' && path === 'cinema/review/media') return 'cinema-media';
  if(method === 'POST' && path === 'cinema/order') return 'cinema-order';
  if(method === 'POST' && (path === 'cinema/review' || path === 'cinema/call' || path === 'cinema/redeem')) return 'cinema-say';
  if(method === 'POST' && path === 'shop/order') return 'shop-order';
  if(method === 'POST' && path === 'shop/quote') return 'shop-quote';
  if(method === 'POST' && path === 'treks/enquiry') return 'trek-enquiry';
  if(method === 'POST' && path === 'treks/order') return 'trek-order';
  if(method === 'POST' && path === 'treks/quote') return 'trek-quote';
  if(method === 'GET' && /^treks\/order\/rwtrek_[a-f0-9]{32}\/status$/.test(path)) return 'trek-status';
  if(method === 'GET' && /^shop\/order\/[^/]+\/status$/.test(path)) return 'status';
  if(method === 'GET' && (path === 'bhakti/access' || /^bhakti\/order\/[^/]+\/status$/.test(path)))return 'status';
  if(method === 'GET' && /^music\/(order\/[^/]+\/status|download\/[^/]+|licence\/[^/]+)$/.test(path)) return 'status';
  if(path === 'leads') return 'leads';
  if(method === 'POST' && path === 'b2b/mou-signed') return 'b2b-mou';
  if(method === 'POST' && (path === 'onboard/submit' || path === 'onboard/pay' || path === 'onboard/refund' || path === 'onboard/withdraw' || path === 'onboard/payout' || path === 'onboard/ask' || path === 'partner/plan/pay' || path === 'partner/plan/refund' || path === 'partner/payout' || path === 'partner/media/video/start' || path === 'featured/order' || path === 'pay/agreed' || path === 'contribute' || path === 'captcha/verify' || path === 'onboard/media/video/start')) return 'onboard';
  if((method === 'GET' && path === 'exit/check') || (method === 'POST' && path === 'exit/submit')) return 'exit';
  if(method === 'POST' && path === 'wallet/link') return 'wallet-link';
  if(path === 'wallet' || /^wallet\/(keep|bank)$/.test(path) || path === 'stays/decide' || path === 'shop/decide') return 'wallet';
  if(method === 'POST' && (path === 'stays/checkout' || path === 'stays/quote')) return 'stay-order';
  if(method === 'GET' && /^(partner\/)?cashfree\/order\/[^/]+\/status$/.test(path)) return 'status';
  return null;
}

export const MAX_BODY_BYTES = 65536;   /* public JSON routes never need more */

/* Returns a {status, error} when the request should be refused, else null. */
export async function abuseGuard(request, path, cacheImpl){
  if(path === 'health') return null;
  /* Read-only public data routes are already cached at the edge and are hit by everyone on a shared Wi-Fi; never throttle them. */
  if(request.method === 'GET' && /^(geo|news|events|home\/daily)$/.test(path)) return null;
  const ip = clientIp(request);
  const len = Number(request.headers.get('content-length') || 0);
  const rk = routeKey(path, request.method);
  if(rk && request.method === 'POST' && len > MAX_BODY_BYTES) return { status: 413, error: 'request_too_large' };
  if(await overLimit(ROUTE_LIMITS.flood[0], ip, ROUTE_LIMITS.flood[1], ROUTE_LIMITS.flood[2], cacheImpl))
    return { status: 429, error: 'Too many requests — slow down and try again shortly.' };
  if(rk){
    const [name, limit, win, perUser] = ROUTE_LIMITS[rk];
    if(await overLimit(name, ip, limit, win, cacheImpl))
      return { status: 429, error: 'Too many requests — try again in a few minutes.' };
    const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
    if(perUser && m && await overLimit(name + '-u', await sha256Hex(m[1]), perUser, win, cacheImpl))
      return { status: 429, error: 'Too many requests — try again in a few minutes.' };
  }
  return null;
}

/* /ai: one request per signed-in user per minute (keyed by a hash of the
   bearer token, so a whole college sharing one IP is NOT throttled together).
   Requests with no token get a looser per-IP limit and are rejected as 401
   by the handler anyway. */
export async function aiGuard(request, cacheImpl){
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if(m) return overLimit('ai-user', await sha256Hex(m[1]), 1, 60, cacheImpl);
  const [name, limit, win] = ROUTE_LIMITS['ai-anon'];
  return overLimit(name, clientIp(request), limit, win, cacheImpl);
}
