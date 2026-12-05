import test from 'node:test';
import assert from 'node:assert/strict';
import { handleScreening, parseRange, streamUrl } from '../worker/handlers/screening.js';
import { createMusicHandlers } from '../worker/handlers/music-order.js';
import { priceItem } from '../worker/lib/music-core.js';
import { SCREENINGS, RENT_HOURS } from '../worker/lib/screening-catalogue.js';
import { MUSIC_CATALOGUE } from '../worker/lib/music-catalogue.js';

const NOW = Date.parse('2026-12-20T10:00:00Z');
const SECRET = 'w'.repeat(64);
function media(files = {}) {
  const m = new Map(Object.entries(files));
  return {
    head: async (k) => (m.has(k) ? { size: m.get(k).length } : null),
    get: async (k, o) => { if (!m.has(k)) return null; const b = m.get(k); const r = o && o.range; return { body: r ? b.slice(r.offset, r.offset + r.length) : b }; },
  };
}
const film = 'FILMBYTES-0123456789';
const envOf = (files) => ({ WALLET_LINK_SECRET: SECRET, MEDIA: media(files) });
const pass = (tier) => ({ planOf: async () => (tier ? { uid: 'u1', tier } : { uid: '', tier: 'anon' }) });
const post = (body) => new Request('https://api.test/screen/pass', { method: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify(body) });

test('catalogue: every film is a rental under Rs 1,000; coming soon until the file exists', async () => {
  for (const s of SCREENINGS) assert.ok(s.rentPaise > 0 && s.rentPaise < 100000, s.id);
  const c = await (await handleScreening(new Request('https://api.test/screen/catalogue'), envOf({ 'films/ghughu.mp4': film }), 'screen/catalogue', NOW)).json();
  assert.equal(c.films.find((f) => f.id === 'lauh-jaagar').ready, false);
  assert.equal(c.films.find((f) => f.id === 'ghughu').ready, true);
  assert.doesNotMatch(JSON.stringify(c), /films\/|SECRET/);
  assert.equal(priceItem({ kind: 'watch', releaseId: 'lauh-jaagar' }).totalPaise, 9900);
  assert.equal(priceItem({ kind: 'watch', releaseId: 'nope' }).error, 'unknown_film');
});

test('subscribers get a stream link; free users are offered a rental; signed out must sign in', async () => {
  const env = envOf({ 'films/lauh-jaagar.mp4': film });
  assert.equal((await handleScreening(post({ kind: 'film', id: 'lauh-jaagar' }), env, 'screen/pass', NOW, pass(null))).status, 401);
  const free = await handleScreening(post({ kind: 'film', id: 'lauh-jaagar' }), env, 'screen/pass', NOW, pass('free'));
  assert.equal(free.status, 402); assert.match((await free.json()).message, /Rent it for 48 hours/);
  const pro = await (await handleScreening(post({ kind: 'film', id: 'lauh-jaagar' }), env, 'screen/pass', NOW, pass('voyager'))).json();
  assert.match(pro.url, /\/screen\/stream\/film\/lauh-jaagar\?t=/);
  assert.equal((await handleScreening(post({ kind: 'film', id: 'ghughu' }), env, 'screen/pass', NOW, pass('founder'))).status, 409, 'coming soon');
  assert.equal((await handleScreening(post({ kind: 'song', id: 'not-a-song' }), env, 'screen/pass', NOW, pass('founder'))).status, 404);
});

test('stream: signed, expiring, ranged, inline only', async () => {
  const env = envOf({ 'films/lauh-jaagar.mp4': film, ['stream/tracks/' + MUSIC_CATALOGUE.releases[0].id + '.mp3']: 'MP3' });
  const url = await streamUrl(env, 'film', 'lauh-jaagar', NOW);
  const path = new URL(url).pathname.slice(1);
  const full = await handleScreening(new Request(url), env, path, NOW);
  assert.equal(full.status, 200); assert.equal(await full.text(), film); assert.equal(full.headers.get('content-disposition'), 'inline');
  const part = await handleScreening(new Request(url, { headers: { range: 'bytes=10-14' } }), env, path, NOW);
  assert.equal(part.status, 206); assert.equal(await part.text(), '01234'); assert.equal(part.headers.get('content-range'), 'bytes 10-14/' + film.length);
  assert.equal((await handleScreening(new Request(url, { headers: { range: 'bytes=999-' } }), env, path, NOW)).status, 416);
  assert.equal((await handleScreening(new Request(url), env, path, NOW + 4 * 3600000)).status, 403, 'expired after 3 hours');
  assert.equal((await handleScreening(new Request(url.replace('lauh-jaagar?', 'ghughu?')), env, 'screen/stream/film/ghughu', NOW)).status, 403, 'a link opens only its own title');
  assert.deepEqual(parseRange('bytes=-5', 20), { offset: 15, length: 5 });
  assert.equal(parseRange('items=1-2', 20), null);
});

test('rental through the music store: priced on the server, 48-hour stream link, never a download', async () => {
  const docs = new Map([['config/music', { enabled: true, environment: 'sandbox', cashfreeEnabled: true, upiEnabled: true }]]);
  let clock = NOW, seq = 0;
  const h = createMusicHandlers({
    context: async () => ({ accessToken: 't', projectId: 'roamwisepro' }),
    getDoc: async (_e, _t, _p, path) => docs.get(path) ?? null,
    createDocIfAbsent: async (_e, _t, _p, col, id, v) => { const k = col + '/' + id; if (docs.has(k)) return false; docs.set(k, v); return true; },
    updateDoc: async (_e, _t, _p, path, v) => { docs.set(path, { ...docs.get(path), ...v }); },
    fetchImpl: async (url, opts = {}) => {
      if (opts.method === 'POST') return { ok: true, status: 200, json: async () => ({ payment_session_id: 'sess', order_id: JSON.parse(opts.body).order_id }) };
      const id = decodeURIComponent(url.split('/pg/orders/')[1]); const o = [...docs.values()].find((d) => d.orderId === id);
      return { ok: true, status: 200, json: async () => ({ order_id: id, order_amount: o.totalPaise / 100, order_currency: 'INR', order_status: 'PAID' }) };
    },
    now: () => new Date(clock),
    randomBytes: (n) => { seq += 1; return new Uint8Array(n).map((_, i) => (i * 13 + seq * 19 + 5) % 251); },
  });
  const env = { CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'x'.repeat(32), CASHFREE_ENV: 'sandbox', FIREBASE_SERVICE_ACCOUNT_JSON: '{}', MUSIC_LINK_SECRET: 'm'.repeat(40),
    RW_BUCKET: { list: async () => ({ objects: [], truncated: false }), head: async () => null, get: async () => null }, WALLET_LINK_SECRET: SECRET, MEDIA: media({ 'films/lauh-jaagar.mp4': film }) };
  const buyer = { name: 'Asha Rawat', phone: '9876543210', email: 'a@example.com' };
  const body = (id) => new Request('https://w.test/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'cashfree', item: { releaseId: id, kind: 'watch' }, buyer, totalPaise: 1 }) });
  assert.equal((await h.handleMusicOrder(body('ghughu'), env)).status, 409, 'not released yet: no payment taken');
  const o = await (await h.handleMusicOrder(body('lauh-jaagar'), env)).json();
  assert.equal(o.totalPaise, 9900);
  const st = async () => (await h.handleMusicStatus(new Request('https://w.test/x', { headers: { authorization: 'Bearer ' + o.token } }), env, o.orderId)).json();
  const s1 = await st();
  assert.equal(s1.status, 'paid'); assert.equal(s1.download, undefined, 'rentals never get a download link');
  assert.equal(s1.watch.active, true); assert.match(s1.watch.url, /screen\/stream\/film\/lauh-jaagar/);
  const exp = Number(new URL(s1.watch.url).searchParams.get('t').split('.')[0] && parseInt(new URL(s1.watch.url).searchParams.get('t').split('.')[0], 36));
  assert.ok(exp * 1000 <= NOW + 3 * 3600000 + 1000);
  clock = NOW + (RENT_HOURS - 1) * 3600000;
  const s2 = await st(); const left = parseInt(new URL(s2.watch.url).searchParams.get('t').split('.')[0], 36) * 1000 - clock;
  assert.ok(left <= 3600000 + 1000, 'last link ends with the rental');
  clock = NOW + (RENT_HOURS + 1) * 3600000;
  const s3 = await st(); assert.equal(s3.watch.active, false); assert.equal(s3.watch.url, null);
  const dl = await h.handleMusicDownload(new Request('https://w.test/music/download/' + o.orderId + '?exp=1&sig=x'), env, o.orderId);
  assert.ok(dl.status >= 400);
});
