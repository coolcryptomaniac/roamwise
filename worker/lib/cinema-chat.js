/* Premiere-night live chat for /lauhmukut/. One Durable Object per hall, with hibernating WebSockets, so a quiet hall costs nothing.
 * The Worker (handlers/cinema.js) lets in only people with a ticket and passes their shown name; the browser never picks its own.
 * Messages are grouped and sent a few times a second, so a busy hall sends each person a handful of packets, not hundreds.
 * In:  {t:'say',text}  {t:'react',e}  host only: {t:'del',id} {t:'mute',who} {t:'slow',s}
 * Out: {t:'hello',log,n,slow}  {t:'batch',m:[...],r:{emoji:count},n}  {t:'del',id}  {t:'no',why} */
export const CHAT = Object.freeze({ hallMax: 1500, halls: 12, textMax: 200, slowMs: 3000, keep: 60, flushMs: 400, perFlush: 12, opensBeforeMs: 30 * 60000, closesAfterMs: 5 * 3600000 });
export const WATCH_MS = 6.5 * 60000;
export const REACTIONS = ['🔥', '👏', '❤️', '🦉', '😮', '😢'];
const tidy = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/* Abuse list kept short and plain: whole words in English and romanised Hindi, plus the common Devanagari forms. */
const ABUSE = /\b(?:f+u+c+k\w*|motherf\w*|bitch\w*|slut\w*|whore|nigg\w+|faggot|cunt|rape|madarch\w*|maderch\w*|behench\w*|bhench\w*|bhosd\w*|chut(?:iya|iye)\w*|gaand\w*|randi|lund)\b|मादरच|बहनच|भोसड|चूति|रंडी/i;
export const abusive = (t) => ABUSE.test(String(t));
export const contactish = (t) => /https?:|www\.|t\.me|wa\.me|\.(?:com|in|net|org|io|me|co)\b|@\w|\d[\d\s-]{7,}\d/i.test(String(t));
/* Returns { text } or { why }. */
export function chatCheck(raw, last, nowMs, slowMs = CHAT.slowMs) {
  const text = tidy(raw, CHAT.textMax);
  if (!text) return { why: 'empty' };
  if (last && nowMs - last.at < slowMs) return { why: 'slow' };
  if (last && last.text === text && nowMs - last.at < 60000) return { why: 'repeat' };
  if (contactish(text)) return { why: 'link' };
  if (abusive(text)) return { why: 'words' };
  return { text };
}
/* The chat is open from half an hour before the premiere until five hours after. config/cinema.chat: true keeps it open, false closes it. */
export const chatWindow = (premiereMs, nowMs, setting) => (setting === true ? true : setting === false ? false : nowMs >= premiereMs - CHAT.opensBeforeMs && nowMs < premiereMs + CHAT.closesAfterMs);

export class CinemaChat {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.now = () => Date.now(); this.out = []; this.react = {}; this.timer = null; this.slow = CHAT.slowMs; this.log = null; }
  async load() { if (!this.log) { this.log = (await this.ctx.storage.get('log')) || []; this.muted = new Set((await this.ctx.storage.get('muted')) || []); this.slow = (await this.ctx.storage.get('slow')) || CHAT.slowMs; } }
  async fetch(request) {
    const u = new URL(request.url);
    if (u.pathname !== '/') return this.counter(u);
    if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    await this.load();
    const all = this.ctx.getWebSockets();
    const who = { id: u.searchParams.get('id'), name: u.searchParams.get('name'), badge: u.searchParams.get('badge') || '', host: u.searchParams.get('host') === '1' };
    if (!who.host && all.length >= Number(u.searchParams.get('max') || CHAT.hallMax)) return new Response('full', { status: 503 });
    /* One seat per person: an older tab of the same account is closed. */
    for (const w of this.ctx.getWebSockets(who.id)) { try { w.close(4001, 'opened elsewhere'); } catch (_) { /* gone */ } }
    const pair = new WebSocketPair(), [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [who.id]); server.serializeAttachment(who);
    server.send(JSON.stringify({ t: 'hello', me: who.id, host: who.host, log: this.log, n: this.count(), slow: this.slow }));
    this.plan();
    return new Response(null, { status: 101, webSocket: client });
  }
  /* One more object of this class, named "counter", knows how many people are watching and chatting right now. A viewer counts for WATCH_MS after the last sign of life. */
  counter(u) {
    const q = this.ctx.storage.sql, now = this.now();
    if (!this.tables) { this.tables = true; q.exec('CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at INTEGER)'); q.exec('CREATE INDEX IF NOT EXISTS seen_at ON seen (at)'); q.exec('CREATE TABLE IF NOT EXISTS hall (id TEXT PRIMARY KEY, n INTEGER, at INTEGER)'); }
    if (u.pathname === '/seen') { q.exec('INSERT OR REPLACE INTO seen (id, at) VALUES (?, ?)', u.searchParams.get('id'), now); return new Response('ok'); }
    if (u.pathname === '/hall') { q.exec('INSERT OR REPLACE INTO hall (id, n, at) VALUES (?, ?, ?)', u.searchParams.get('id'), Number(u.searchParams.get('n')) || 0, now); return new Response('ok'); }
    if (!this.live || now - this.live.at > 8000) {
      q.exec('DELETE FROM seen WHERE at < ?', now - WATCH_MS);
      this.live = { at: now, watching: Number(q.exec('SELECT COUNT(*) AS n FROM seen').one().n), chatting: Number(q.exec('SELECT COALESCE(SUM(n), 0) AS n FROM hall WHERE at > ?', now - 6 * 3600000).one().n) };
    }
    return Response.json({ watching: this.live.watching, chatting: this.live.chatting });
  }
  count() { return this.ctx.getWebSockets().length; }
  plan() { if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, CHAT.flushMs); }
  cast(o) { const s = JSON.stringify(o); for (const w of this.ctx.getWebSockets()) { try { w.send(s); } catch (_) { /* gone */ } } }
  flush() {
    /* Too many at once: the newest go out and the rest wait for the next round, at most two rounds' worth. */
    const m = this.out.splice(0, CHAT.perFlush); if (this.out.length > CHAT.perFlush * 2) this.out = this.out.slice(-CHAT.perFlush * 2);
    const r = this.react; this.react = {};
    this.cast({ t: 'batch', m, r, n: this.count() });
    this.report();
    if (this.out.length) this.plan();
    else if (this.dirty) { this.dirty = false; this.ctx.storage.put('log', this.log); }
  }
  /* Tell the counter how full this hall is, at most every 5 seconds. */
  report() {
    const n = this.count(), now = this.now(); if (n === this.told || !this.env.CINEMA_CHAT) return;
    if (now - (this.toldAt || 0) < 5000) { if (!this.later) this.later = setTimeout(() => { this.later = null; this.report(); }, 5200); return; }
    this.told = n; this.toldAt = now;
    this.ctx.waitUntil(this.env.CINEMA_CHAT.get(this.env.CINEMA_CHAT.idFromName('counter')).fetch('https://chat/hall?id=' + this.ctx.id.toString() + '&n=' + n).catch(() => {}));
  }
  async webSocketMessage(ws, raw) {
    await this.load();
    if (typeof raw !== 'string' || raw.length > 1200) return;
    let b; try { b = JSON.parse(raw); } catch (_) { return; }
    const at = ws.deserializeAttachment() || {}, now = this.now();
    if (b.t === 'react') {
      if (!REACTIONS.includes(b.e) || now - (at.r || 0) < 500) return;
      ws.serializeAttachment({ ...at, r: now }); this.react[b.e] = (this.react[b.e] || 0) + 1; return this.plan();
    }
    if (at.host && b.t === 'del') { this.log = this.log.filter((x) => x.id !== b.id); this.out = this.out.filter((x) => x.id !== b.id); await this.ctx.storage.put('log', this.log); return this.cast({ t: 'del', id: String(b.id) }); }
    if (at.host && b.t === 'mute') {
      const id = String(b.who || ''); this.muted.add(id); await this.ctx.storage.put('muted', [...this.muted].slice(-500));
      const gone = this.log.filter((x) => x.by === id); this.log = this.log.filter((x) => x.by !== id); this.out = this.out.filter((x) => x.by !== id); await this.ctx.storage.put('log', this.log);
      return gone.forEach((x) => this.cast({ t: 'del', id: x.id }));
    }
    if (at.host && b.t === 'slow') { this.slow = Math.min(60000, Math.max(1000, Number(b.s) * 1000 || CHAT.slowMs)); await this.ctx.storage.put('slow', this.slow); return this.cast({ t: 'slow', s: this.slow }); }
    if (b.t !== 'say') return;
    if (this.muted.has(at.id)) return ws.send(JSON.stringify({ t: 'no', why: 'muted' }));
    const c = chatCheck(b.text, at.last, now, at.host ? 300 : this.slow);
    if (c.why) return ws.send(JSON.stringify({ t: 'no', why: c.why, wait: c.why === 'slow' ? this.slow - (now - at.last.at) : undefined }));
    ws.serializeAttachment({ ...at, last: { at: now, text: c.text } });
    const m = { id: now.toString(36) + Math.floor(Math.random() * 1e6).toString(36), by: at.id, name: at.name, badge: at.badge, host: at.host || undefined, text: c.text };
    this.out.push(m); this.log = [...this.log, m].slice(-CHAT.keep); this.plan();
    this.dirty = true;   // saved when the burst is over, for people who join late
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (_) { /* closed */ } this.plan(); }
  webSocketError() { this.plan(); }
}
