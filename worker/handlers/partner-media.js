/* ============================================================================
   worker/handlers/partner-media.js — property photos and videos, uploaded by the owner
   ============================================================================
   GET    /partner/media                      signed-in owner: what is uploaded, limits, whether uploads are open
   PUT    /partner/media/photo                signed-in owner: raw image body (JPG/PNG/WebP, ≤ 5 MB)
   POST   /partner/media/video/start          signed-in owner: { size, type } → multipart upload (≤ 200 MB, ≤ 3 videos)
   PUT    /partner/media/video/part?u=&n=     signed-in owner: one 10 MB part
   POST   /partner/media/video/complete       signed-in owner: { u, parts:[{n, etag}] }
   DELETE /partner/media?key=                 signed-in owner: remove one file
   GET    /media/p/<key>                      public: serves an uploaded file (unguessable key, range requests for video)

   Storage: R2 bucket MEDIA (roamwise-media), keys partner-media/<uid>/<p|v>-<random>.<ext>. The list lives on
   partners/<uid>.media (written here, never by the browser). Every byte is counted in KV media:partner:bytes; when
   the shared budget (PARTNER_MEDIA_BUDGET_GB, default 6 GB of R2's 10 GB free tier) is reached, uploads close and
   the form asks for a Google Drive / YouTube link instead, so storage never starts costing money by surprise.
   ========================================================================= */
import { json } from '../lib/http.js';
import { realDeps, bearerUser, randomId, API } from '../lib/onboard-store.js';
import { MEDIA as ROLE_MEDIA } from '../../onboard/roles.mjs';

export const LIMITS = { photoBytes: 5 * 1024 * 1024, photos: 40, videoBytes: 200 * 1024 * 1024, videos: 3, partBytes: 10 * 1024 * 1024 };
const MB = 1024 * 1024;
const BUDGET_KEY = 'media:partner:bytes';
const KEY_RE = /^(partner-media\/[A-Za-z0-9]{6,40}|onboard-media\/[A-Za-z0-9]{6,40}\/[a-z]{3,12})\/[pv]-[A-Z0-9]{16}\.(jpg|png|webp|mp4|mov|webm)$/;
const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

export function sniffImage(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'webp';
  return '';
}
export function sniffVideo(b) {
  if (b.length > 12 && String.fromCharCode(...b.slice(4, 8)) === 'ftyp') return String.fromCharCode(...b.slice(8, 10)) === 'qt' ? 'mov' : 'mp4';
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  return '';
}
const CT = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
export const publicUrl = (key) => API + '/media/p/' + key;

export function budgetBytes(env) { const g = Number(env.PARTNER_MEDIA_BUDGET_GB || 6); return (Number.isFinite(g) && g > 0 ? g : 6) * 1024 * MB; }
async function used(env) { return Number((env.RW_KV && await env.RW_KV.get(BUDGET_KEY)) || 0); }
async function addUsed(env, n) { if (env.RW_KV) await env.RW_KV.put(BUDGET_KEY, String(Math.max(0, (await used(env)) + n))); }

function summary(media, env, usedBytes) {
  const m = media || {};
  return { photos: m.photos || [], videos: m.videos || [], limits: { photoMB: LIMITS.photoBytes / MB, photos: LIMITS.photos, videoMB: LIMITS.videoBytes / MB, videos: LIMITS.videos, partMB: LIMITS.partBytes / MB },
    uploadsOpen: !!env.MEDIA && usedBytes < budgetBytes(env) };
}

export async function handlePartnerMedia(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (path.startsWith('media/p/')) return serve(request, env, path.slice(8));
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  /* Two owners of media: a stay partner (list on partners/<uid>.media) or a person joining through /onboard/
     (list in KV obmedia:<uid>:<role>; the keys go into the application when they submit). */
  const ob = path.startsWith('onboard/media');
  path = ob ? 'partner/media' + path.slice('onboard/media'.length) : path;
  const role = ob ? String(new URL(request.url).searchParams.get('role') || '') : '';
  if (ob && !ROLE_MEDIA[role]) return json({ error: 'bad_role', message: 'Uploads are not used for this role.' }, 400);
  const partner = ob ? {} : await deps.get('partners/' + user.uid).catch(() => null);
  if (!partner) return json({ error: 'not_found', message: 'Save your property application first.' }, 404);
  const obKey = 'obmedia:' + user.uid + ':' + role;
  const media = ob ? ((env.RW_KV && await env.RW_KV.get(obKey, 'json')) || { photos: [], videos: [] }) : (partner.media || { photos: [], videos: [] });
  const lim = ob ? { ...LIMITS, photos: ROLE_MEDIA[role].photos.max, videos: ROLE_MEDIA[role].videos.max } : LIMITS;
  const prefix = ob ? 'onboard-media/' + user.uid + '/' + role + '/' : 'partner-media/' + user.uid + '/';
  const save = async (next, extra) => { if (ob) await env.RW_KV.put(obKey, JSON.stringify(next), { expirationTtl: 60 * 60 * 24 * 400 }); else await deps.patch('partners/' + user.uid, { media: next, ...(extra || {}) }); };
  const usedBytes = await used(env);
  const closed = () => json({ error: 'uploads_closed', message: 'Uploads are full right now. Please share a Google Drive or YouTube link instead.' }, 507);
  const url = new URL(request.url);

  if (path === 'partner/media' && request.method === 'GET') return json({ ...summary(media, env, usedBytes), limits: { photoMB: lim.photoBytes / MB, photos: lim.photos, videoMB: lim.videoBytes / MB, videos: lim.videos, partMB: lim.partBytes / MB } });

  if (path === 'partner/media/photo' && request.method === 'PUT') {
    if (!env.MEDIA || usedBytes >= budgetBytes(env)) return closed();
    if ((media.photos || []).length >= lim.photos) return json({ error: 'too_many', message: 'You have uploaded the maximum of ' + lim.photos + ' photos. Remove one to add another.' }, 409);
    const len = Number(request.headers.get('content-length') || 0);
    if (len > LIMITS.photoBytes) return json({ error: 'too_large', message: 'Each photo must be 5 MB or smaller.' }, 413);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > LIMITS.photoBytes) return json({ error: 'too_large', message: 'Each photo must be 5 MB or smaller.' }, 413);
    const ext = sniffImage(buf);
    if (!ext) return json({ error: 'bad_type', message: 'Upload a JPG, PNG or WebP photo.' }, 415);
    const key = prefix + 'p-' + randomId(16) + '.' + ext;
    await env.MEDIA.put(key, buf, { httpMetadata: { contentType: CT[ext], cacheControl: 'public, max-age=31536000, immutable' } });
    await addUsed(env, buf.length);
    const item = { key, url: publicUrl(key), bytes: buf.length, at: new Date(deps.now()).toISOString(), caption: String(request.headers.get('x-caption') || '').slice(0, 120) };
    const photos = [...(media.photos || []), item];
    await save({ ...media, photos }, ob ? null : { updatedAt: item.at, ...(partner.photoUrl ? {} : { photoUrl: item.url }) });   // the go-live check needs one real photo
    return json({ ok: true, item, count: photos.length });
  }

  if (path === 'partner/media/video/start' && request.method === 'POST') {
    if (!env.MEDIA || usedBytes >= budgetBytes(env)) return closed();
    let b = {}; try { b = await request.json(); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const size = Number(b.size), ext = VIDEO_TYPES[String(b.type || '')];
    if (!ext) return json({ error: 'bad_type', message: 'Upload an MP4, MOV or WebM video.' }, 415);
    if (!Number.isFinite(size) || size <= 0 || size > LIMITS.videoBytes) return json({ error: 'too_large', message: 'Each video must be 200 MB or smaller. For longer videos, share a YouTube or Google Drive link.' }, 413);
    if ((media.videos || []).length >= lim.videos) return json({ error: 'too_many', message: 'You can upload up to ' + lim.videos + ' video' + (lim.videos > 1 ? 's' : '') + '.' }, 409);
    if (usedBytes + size > budgetBytes(env)) return closed();
    const key = prefix + 'v-' + randomId(16) + '.' + ext;
    const mp = await env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: CT[ext], cacheControl: 'public, max-age=31536000, immutable' } });
    await env.RW_KV.put('vup:' + mp.uploadId.slice(0, 200), JSON.stringify({ uid: user.uid, key, size, ext }), { expirationTtl: 86400 });
    return json({ ok: true, u: mp.uploadId, key, partBytes: LIMITS.partBytes, parts: Math.ceil(size / LIMITS.partBytes) });
  }

  if (path === 'partner/media/video/part' && request.method === 'PUT') {
    const u = String(url.searchParams.get('u') || ''), n = Number(url.searchParams.get('n'));
    const up = u && await env.RW_KV.get('vup:' + u.slice(0, 200), 'json');
    if (!up || up.uid !== user.uid) return json({ error: 'not_found', message: 'This upload expired. Please start again.' }, 404);
    if (!Number.isInteger(n) || n < 1 || n > Math.ceil(up.size / LIMITS.partBytes)) return json({ error: 'bad_part' }, 400);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > LIMITS.partBytes) return json({ error: 'bad_part' }, 400);
    if (n === 1 && sniffVideo(buf) === '') return json({ error: 'bad_type', message: 'That file is not a playable MP4, MOV or WebM video.' }, 415);
    const part = await env.MEDIA.resumeMultipartUpload(up.key, u).uploadPart(n, buf);
    return json({ ok: true, n, etag: part.etag });
  }

  if (path === 'partner/media/video/complete' && request.method === 'POST') {
    let b = {}; try { b = await request.json(); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const u = String(b.u || ''), up = u && await env.RW_KV.get('vup:' + u.slice(0, 200), 'json');
    if (!up || up.uid !== user.uid) return json({ error: 'not_found', message: 'This upload expired. Please start again.' }, 404);
    const parts = (Array.isArray(b.parts) ? b.parts : []).map((p) => ({ partNumber: Number(p.n), etag: String(p.etag || '') })).filter((p) => p.partNumber > 0 && p.etag);
    if (parts.length !== Math.ceil(up.size / LIMITS.partBytes)) return json({ error: 'incomplete', message: 'Some parts are missing. Please retry the upload.' }, 409);
    const obj = await env.MEDIA.resumeMultipartUpload(up.key, u).complete(parts);
    if (obj.size > LIMITS.videoBytes) { await env.MEDIA.delete(up.key); return json({ error: 'too_large', message: 'Each video must be 200 MB or smaller.' }, 413); }
    await env.RW_KV.delete('vup:' + u.slice(0, 200));
    await addUsed(env, obj.size);
    const item = { key: up.key, url: publicUrl(up.key), bytes: obj.size, at: new Date(deps.now()).toISOString() };
    await save({ ...media, videos: [...(media.videos || []), item] }, ob ? null : { updatedAt: item.at });
    return json({ ok: true, item });
  }

  if (path === 'partner/media' && request.method === 'DELETE') {
    const key = String(url.searchParams.get('key') || '');
    if (!KEY_RE.test(key) || !key.startsWith(prefix)) return json({ error: 'not_found' }, 404);
    const all = [...(media.photos || []), ...(media.videos || [])], it = all.find((x) => x.key === key);
    if (!it) return json({ error: 'not_found' }, 404);
    if (env.MEDIA) await env.MEDIA.delete(key);
    await addUsed(env, -(it.bytes || 0));
    const next = { ...media, photos: (media.photos || []).filter((x) => x.key !== key), videos: (media.videos || []).filter((x) => x.key !== key) };
    await save(next, ob ? null : { updatedAt: new Date(deps.now()).toISOString(), ...(partner.photoUrl === it.url ? { photoUrl: next.photos[0] ? next.photos[0].url : '' } : {}) });
    return json({ ok: true });
  }
  return json({ error: 'not_found' }, 404);
}

async function serve(request, env, key) {
  if (!KEY_RE.test(key) || !env.MEDIA) return new Response('Not found', { status: 404 });
  const range = request.headers.get('range');
  const m = range && /^bytes=(\d+)-(\d*)$/.exec(range);
  const obj = await env.MEDIA.get(key, m ? { range: m[2] ? { offset: Number(m[1]), length: Number(m[2]) - Number(m[1]) + 1 } : { offset: Number(m[1]) } } : {});
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers({ 'content-type': (obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
  if (m && obj.range) {
    const start = obj.range.offset || 0, len = obj.range.length || (obj.size - start);
    h.set('content-range', 'bytes ' + start + '-' + (start + len - 1) + '/' + obj.size); h.set('content-length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('content-length', String(obj.size));
  return new Response(obj.body, { headers: h });
}
