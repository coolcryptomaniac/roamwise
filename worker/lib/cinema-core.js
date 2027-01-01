/* Pure rules for the RoamWise cinema (paid films on our own Cloudflare storage). No network here, so every rule is tested.
 * Used by worker/handlers/cinema.js and by the packaging tool tools/cinema/package.mjs (both must derive the same keys).
 * Money is integer paise. Prices only ever come from here. */
export const FEST_ENDS_MS = Date.parse('2027-01-31T23:59:59+05:30');   // launch price ends; the later price is then really charged
const FILM_HOURS = 48, LEARN_HOURS = 365 * 24, CALL_HOURS = 90 * 24;
/* Where film buyers and partners write. The address must exist before the cinema is enabled (see LAUNCH.md). */
export const ENQUIRY_EMAIL = 'films@roamwise.co.in';
/* Premiere: Friday 15 January 2027 (Uttarayani), 6 pm IST. The page counts down to it; config/cinema.premiereAt overrides it. It opens nothing by itself. */
export const PREMIERE_AT = '2027-01-15T18:00:00+05:30';

export const TITLE = Object.freeze({
  id: 'lauh-mukut', name: 'Lauh-Mukut', native: 'लौह-मुकुट', strap: 'The Iron Crown of Kumaon', language: 'Kumaoni, with English and Hindi subtitles',
  logline: 'In the hills of Kumaon, a thief who spins dreams for coins, and loses a memory with every one, must enter an iron crown that has put the whole kingdom to sleep, and steal the one thing it cannot take.',
  credit: 'Written, directed and composed by Mohit Pandey. Made with AI tools in Almora.',
});
/* What can be unlocked. `video` assets are encrypted HLS; `notes` is stamped text. */
export const ASSETS = Object.freeze({
  'lauh-mukut': Object.freeze({ kind: 'video', label: 'The film', hours: FILM_HOURS }),
  'lauh-mukut-tutorial': Object.freeze({ kind: 'video', label: 'How the film was made: the tutorial', hours: LEARN_HOURS }),
  'lauh-mukut-prompts': Object.freeze({ kind: 'notes', label: 'Prompts and workflow notes', hours: LEARN_HOURS }),
  /* A right to ask for one private call. Nothing is stored for it; it is ready whenever the pack's other parts are. */
  'lauh-mukut-call': Object.freeze({ kind: 'call', label: 'Private 20-minute video Q&A with Mohit Pandey', hours: CALL_HOURS }),
});
export const PACKS = Object.freeze({
  film: Object.freeze({ label: 'Film', festPaise: 4900, laterPaise: 9900, assets: ['lauh-mukut'] }),
  learn: Object.freeze({ label: 'Film + tutorial', festPaise: 14900, laterPaise: 24900, assets: ['lauh-mukut', 'lauh-mukut-tutorial'] }),
  creator: Object.freeze({ label: 'Film + tutorial + prompts', festPaise: 29900, laterPaise: 49900, assets: ['lauh-mukut', 'lauh-mukut-tutorial', 'lauh-mukut-prompts'] }),
  /* Priced high on purpose: the maker's time is the scarce part. No launch discount, and only CALL_MONTHLY_MAX are sold in any 30 days. */
  meet: Object.freeze({ label: 'Everything + a private video Q&A with the maker', festPaise: 999900, laterPaise: 999900, limited: true, assets: ['lauh-mukut', 'lauh-mukut-tutorial', 'lauh-mukut-prompts', 'lauh-mukut-call'] }),
});
export const CALL_MONTHLY_MAX = 8;
/* How many limited packs were paid for in the last 30 days (the cap on private calls). */
export const limitedSold = (orders, nowMs) => (orders || []).filter((o) => o && o.status === 'paid' && nowMs - Date.parse(o.paidAt) < 30 * 86400000).length;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const packById = (id) => (own(PACKS, id) ? PACKS[id] : null);
export const assetById = (id) => (own(ASSETS, id) ? ASSETS[id] : null);
export const pricePaise = (pack, nowMs) => (nowMs <= FEST_ENDS_MS ? pack.festPaise : pack.laterPaise);

/* Access comes straight from paid orders, so a refund (status changed) closes it at once. Returns { assetId: endsAtMs }. */
/* opensMs is the premiere: a film bought before it (advance booking) starts its viewing time at the premiere, not at payment. */
export function accessFrom(orders, nowMs, opensMs = 0) {
  const out = {};
  for (const o of orders || []) {
    const pack = o && o.status === 'paid' ? packById(o.pack) : null, paid = Date.parse(o && o.paidAt);
    if (!pack || !Number.isFinite(paid)) continue;
    for (const a of pack.assets) {
      const end = (a === TITLE.id ? Math.max(paid, opensMs || 0) : paid) + ASSETS[a].hours * 3600000;
      if (end > nowMs && end > (out[a] || 0)) out[a] = end;
    }
  }
  return out;
}

/* One key covers KEY_EVERY segments (about 5 minutes), so the viewer's access is checked again throughout the film. */
export const SEGMENT_SEC = 10;
export const KEY_EVERY = 30;
export async function segmentKey(seedHex, asset, variant, keyNo) {
  if (!/^[0-9a-f]{64}$/.test(String(seedHex))) throw new Error('bad seed');
  const raw = Uint8Array.from(seedHex.match(/../g), (h) => parseInt(h, 16));
  const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(asset + '|' + variant + '|' + keyNo))).slice(0, 16);
}
export const segmentIv = (n) => n.toString(16).padStart(32, '0');

/* Manifest written by the packaging tool: { v:1, seconds, variants:[{ name, bandwidth, width, height, codecs, segments:[seconds,...] }] } */
export function validManifest(m) {
  return !!m && m.v === 1 && Array.isArray(m.variants) && m.variants.length > 0 && m.variants.every((v) => /^\d{3,4}p$/.test(v.name) && v.bandwidth > 0
    && Array.isArray(v.segments) && v.segments.length > 0 && v.segments.every((s) => s > 0 && s <= 60));
}
export function masterPlaylist(m, token) {
  return ['#EXTM3U', '#EXT-X-VERSION:3', ...m.variants.flatMap((v) => [
    '#EXT-X-STREAM-INF:BANDWIDTH=' + Math.round(v.bandwidth) + ',RESOLUTION=' + v.width + 'x' + v.height + (v.codecs ? ',CODECS="' + v.codecs + '"' : ''), v.name + '.m3u8?t=' + token])].join('\n') + '\n';
}
export function variantPlaylist(v, asset, token, keyBase) {
  const out = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(...v.segments)), '#EXT-X-MEDIA-SEQUENCE:0'];
  v.segments.forEach((d, n) => {
    out.push('#EXT-X-KEY:METHOD=AES-128,URI="' + keyBase + asset + '/' + v.name + '/' + Math.floor(n / KEY_EVERY) + '",IV=0x' + segmentIv(n));
    out.push('#EXTINF:' + d.toFixed(3) + ',', v.name + '/' + n + '.ts?t=' + token);
  });
  return out.concat('#EXT-X-ENDLIST').join('\n') + '\n';
}

/* The buyer's email and order go at the top and under every heading of the notes. */
export function stampNotes(text, who) {
  const line = 'Licensed to ' + who + '. Personal copy, not for sharing.';
  return line + '\n\n' + String(text).replace(/\r\n/g, '\n').replace(/^(#{1,3} .+)$/gm, '$1\n[' + line + ']') + '\n\n' + line + '\n';
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCinemaOrderId = (bytes) => 'RWC-' + Array.from(bytes.slice(0, 12), (b) => ALPHABET[b % ALPHABET.length]).join('');
export const CINEMA_ORDER_RE = /^RWC-[A-HJKMNP-Z2-9]{12}$/;

/* ---- Reviews: buyers only, one per account. Anything that looks like a link, an address or a phone number waits for a person to approve it. ---- */
export const REVIEW_MAX = 600;
const tidy = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export function reviewCheck(stars, text) {
  const s = Number(stars);
  if (!Number.isInteger(s) || s < 1 || s > 5) return null;
  const t = tidy(text, REVIEW_MAX), risky = /https?:|www\.|\.(?:com|in|net|org|io|me)\b|@|\d[\d\s-]{7,}\d/i.test(t);
  return { stars: s, text: t, status: risky ? 'pending' : 'published' };
}
/* True once the account has ever paid for a pack that holds the asset, even if the viewing time is over. */
export const everBought = (orders, asset) => (orders || []).some((o) => { const p = o && o.status === 'paid' ? packById(o.pack) : null; return !!p && p.assets.includes(asset); });
/* "Asha Rawat" -> "Asha R." so a review never shows a full name. */
export function reviewName(name) {
  const w = tidy(name, 80).split(' ').filter(Boolean);
  return w.length ? w[0].slice(0, 20) + (w.length > 1 ? ' ' + w[w.length - 1][0].toUpperCase() + '.' : '') : 'A viewer';
}
export function reviewSummary(list) {
  const ok = (list || []).filter((r) => r && r.status === 'published' && r.stars >= 1 && r.stars <= 5);
  const reviews = ok.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30).map((r) => ({ name: r.name, stars: r.stars, text: r.text, at: r.at }));
  return { count: ok.length, average: ok.length ? Math.round(ok.reduce((n, r) => n + r.stars, 0) / ok.length * 10) / 10 : null, reviews };
}
/* A private-call request: when the buyer is free and what they want to ask. */
export function callRequest(times, topic) {
  const t = tidy(times, 300), q = tidy(topic, 600);
  return t.length >= 5 && q.length >= 10 ? { times: t, topic: q } : null;
}

/* ---- Group passes: a code an organiser hands out (a fest, a school). Each account may use a code once; the code stops at its cap. ---- */
export const PASS_RE = /^[A-Z0-9]{6,16}$/;
export const passCode = (v) => { const c = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return PASS_RE.test(c) ? c : ''; };
/* A pass record is usable when it is switched on, names the film pack, has a sane cap and has not expired. */
export function passUsable(pass, nowMs) {
  const max = Number(pass && pass.max), exp = Date.parse((pass && pass.expiresAt) || '');
  return !!pass && pass.active === true && pass.pack === 'film' && Number.isInteger(max) && max >= 1 && max <= 5000 && (!Number.isFinite(exp) || exp > nowMs);
}
