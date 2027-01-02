/* Big-screen shows: /lauhmukut/screen/ . Made by createCinemaHandler (handlers/cinema.js), which lends it storage, keys and sign-in checks.
 *   POST /cinema/screen/open   {code,key,ts,sig}   a venue's computer starts a check or the show
 *   GET  /cinema/screen/key/<asset>/<variant>/<n>?code=&sid=&ts=&sig=   the unlocking key for that computer only
 *   GET|POST /cinema/admin/screening               admins: make, stop, free the computer, list
 * Firestore: cinemaScreenings/<code>, cinemaScreenDevices/<code> (the one computer), cinemaScreenLog/<code>-<sid>.
 * With the Worker secret VDOCIPHER_API_SECRET and config/cinema.drmVideo the show itself runs through hardware DRM (Safari on a Mac). */
import { KEY_EVERY, TITLE, segmentKey } from '../lib/cinema-core.js';
import { signLink } from '../lib/wallet-core.js';
import { isMacSafari, licenceCheck, publicKey, screenCode, screenMode, signedBy, TAIL_MS } from '../lib/screening-rules.js';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function createScreenings({ deps, api, config, manifest, seed, ready, isAdmin, body, fail, json, hex, clean, PRIVATE, linkMs }) {
  const SAY = { off: 'This screening code is not active. Please write to lauhmukut@roamwise.co.in.', over: 'The time for this screening has ended.' };
  const find = async (env, ctx, code) => Promise.all([deps.getDoc(env, ctx.t, ctx.p, 'cinemaScreenings/' + code), deps.getDoc(env, ctx.t, ctx.p, 'cinemaScreenDevices/' + code)]);
  async function drm(env, ctx, lic, test) {
    const c = await config(env, ctx), id = String((test ? c.drmTestVideo : c.drmVideo) || '');
    if (!env.VDOCIPHER_API_SECRET || !/^[0-9a-f]{32}$/.test(id)) return null;
    const mark = (lic.venue + ', ' + lic.city).replace(/['"\\{}]/g, '');
    const r = await deps.fetchImpl('https://dev.vdocipher.com/api/videos/' + id + '/otp', { method: 'POST', headers: { authorization: 'Apisecret ' + env.VDOCIPHER_API_SECRET, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ ttl: 300, whitelisthref: 'roamwise.co.in', annotate: JSON.stringify([{ type: 'rtext', text: mark, alpha: '0.20', color: '0xFFFFFF', size: '18', interval: '60000' }]) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.otp || !d.playbackInfo) throw new Error('drm');
    return { otp: d.otp, playbackInfo: d.playbackInfo };
  }
  async function open(request, env, ctx) {
    const b = await body(request), code = screenCode(b.code), now = deps.now(), key = publicKey(b.key);
    if (!code) return fail(422, 'invalid_code', 'Type the screening code as it was given to you. It starts with SC.');
    if (!key || !(await signedBy(key, 'open|' + code, b.sig, b.ts, now))) return fail(422, 'clock', 'Please check that the date and time on this computer are right, then try again.');
    let [lic, dev] = await find(env, ctx, code);
    const mode = screenMode(lic, now);
    if (!lic) return fail(404, 'invalid_code', 'We do not know this code.');
    if (mode === 'off' || mode === 'over') return fail(403, mode, SAY[mode]);
    /* The first computer that opens the code keeps it. */
    if (!dev) { const d = { x: key.x, y: key.y, at: new Date(now).toISOString(), ua: clean(request.headers.get('user-agent'), 200) }; if (await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaScreenDevices', code, d)) dev = d; else dev = (await find(env, ctx, code))[1]; }
    if (!dev || dev.x !== key.x || dev.y !== key.y) return fail(409, 'other_computer', 'This code already belongs to another computer or browser. Use that one, or write to us and we will free the code.');
    const info = { venue: lic.venue, city: lic.city, from: lic.from, to: lic.to, mode, serverNow: now };
    let d = null;
    try { d = await drm(env, ctx, lic, mode === 'test'); } catch (_) { return fail(502, 'drm', 'The protected player did not answer. Please try again in a minute.'); }
    if (d && !isMacSafari(request.headers.get('user-agent') || '')) return fail(409, 'browser', 'This show is protected by hardware. Please open this page in Safari on a Mac, connected to the projector by HDMI.');
    const sid = hex(deps.randomBytes(12));
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaScreenings/' + code, { sid, sidAt: new Date(now).toISOString() });
    await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaScreenLog', code + '-' + sid, { code, venue: lic.venue, mode, at: new Date(now).toISOString(), country: (request.cf && request.cf.country) || '', ua: clean(request.headers.get('user-agent'), 200) });
    if (d) return json({ ...info, sid, drm: d });
    if (!env.WALLET_LINK_SECRET || !(await ready(env, TITLE.id))) return fail(409, 'not_ready', 'The film is not on the server yet. Your code is fine; please try again later.');
    const t = 's.' + await signLink(env.WALLET_LINK_SECRET, 'cinema-screen', TITLE.id, Math.min(now + linkMs, mode === 'test' ? now + 3600000 : Date.parse(lic.to) + TAIL_MS));
    return json({ ...info, sid, src: api + '/cinema/hls/' + TITLE.id + '/master.m3u8?t=' + t, mark: lic.venue + ' · ' + lic.city + ' · ' + code.slice(-4) });
  }
  async function key(request, env, ctx, path) {
    const m = /^cinema\/screen\/key\/([a-z0-9-]+)\/(\d{3,4}p)\/(\d{1,4})$/.exec(path), q = new URL(request.url).searchParams, code = screenCode(q.get('code')), now = deps.now();
    const man = m && m[1] === TITLE.id ? await manifest(env, m[1]) : null, v = man && man.variants.find((x) => x.name === m[2]), n = m && Number(m[3]);
    if (!code || !v || n * KEY_EVERY >= v.segments.length) return fail(404, 'not_found');
    const [lic, dev] = await find(env, ctx, code), mode = screenMode(lic, now);
    if (!dev || !(await signedBy({ kty: 'EC', crv: 'P-256', x: dev.x, y: dev.y }, 'key|' + code + '|' + q.get('sid') + '|' + m[2] + '|' + n, q.get('sig'), q.get('ts'), now))) return fail(403, 'not_this_computer', 'This computer does not hold the licence.');
    if (mode === 'off' || mode === 'over') return fail(403, mode, SAY[mode]);
    if (lic.sid !== q.get('sid')) return fail(409, 'other_window', 'The show was opened again in another window.');
    if (mode === 'test' && n > 0) return fail(403, 'test_only', 'The check covers the first five minutes. The full film opens 15 minutes before the show.');
    return new Response(await segmentKey(await seed(env, m[1]), m[1], v.name, n), { headers: { 'content-type': 'application/octet-stream', ...PRIVATE } });
  }
  async function admin(request, env, ctx, who) {
    if (!(await isAdmin(env, ctx, who))) return fail(403, 'forbidden', 'Founder or admin sign-in needed.');
    const now = deps.now(), stamp = { changedBy: who.email, changedAt: new Date(now).toISOString() };
    if (request.method === 'POST') {
      const b = await body(request), code = screenCode(b.code);
      if (b.act === 'stop' || b.act === 'free') {
        if (!code || !(await deps.getDoc(env, ctx.t, ctx.p, 'cinemaScreenings/' + code))) return fail(404, 'not_found', 'We do not know this code.');
        if (b.act === 'stop') await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaScreenings/' + code, { active: false, ...stamp });
        else { await deps.deleteDocument(env, ctx.t, ctx.p, 'cinemaScreenDevices/' + code); await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaScreenings/' + code, { sid: '', ...stamp }); }
        return json({ ok: true });
      }
      const c = licenceCheck(b, now); if (c.why) return fail(422, 'invalid', c.why);
      const made = 'SC' + Array.from(deps.randomBytes(12), (x) => ABC[x % ABC.length]).join('');
      if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaScreenings', made, { code: made, kind: 'screening', ...c.value, createdAt: new Date(now).toISOString(), createdBy: who.email }))) return fail(503, 'not_saved', 'Please try again.');
      return json({ ok: true, code: made });
    }
    const list = await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaScreenings', 'kind', 'screening', 100);
    return json({ drm: !!env.VDOCIPHER_API_SECRET && /^[0-9a-f]{32}$/.test(String((await config(env, ctx)).drmVideo || '')), screenings: list.sort((a, b) => String(b.from).localeCompare(String(a.from))).map((l) => ({ code: l.code, venue: l.venue, city: l.city, contact: l.contact, from: l.from, to: l.to, permit: l.permit, permitRef: l.permitRef, fee: l.fee, mode: screenMode(l, now), lastOpened: l.sidAt || '' })) });
  }
  return { open, key, admin };
}
