/* ============================================================================
   worker/handlers/exit-feedback.js — invite-only, encrypted team feedback (leaving and joining)
   ============================================================================
   Two forms share this flow: exit feedback (stage 'exit', /exitfeedback/, link valid 24 hours) and joining
   feedback for a new team member's first days (stage 'join', /joinfeedback/, link valid 7 days). A joining link's
   email also carries the person's shop sales link when their email is on the admin page's Shop sales links list.
   Founder (admins/{uid} only, Firebase ID token):
     POST /admin/exit/invite     { email, name?, kind?, stage?, tasks? }  makes a one-time link and emails it (tasks: joining only,
                                 lines to remind them of, shown before their open portal tasks)
     GET  /admin/exit/invites    the last 200 invites and whether each was used or expired
     GET  /admin/exit/responses  the saved feedback, still encrypted (opened in the founder's browser)
   Person leaving (the link's token is the only key; no account needed):
     GET  /exit/check?t=         is this link still valid?  -> { ok, name, kind, stage, expiresAt } | 404 invalid | 409 used | 410 expired
     POST /exit/submit           { t, c }  c = the RWEXIT2 code made in the browser

   Privacy and safety:
   - The answers are encrypted in the browser with the founder's public key; the Worker only ever sees ciphertext.
   - Only sha256(token) is stored, so a database read cannot rebuild a working link.
   - One link = one response: exitInviteUses/{hash} is created with a precondition, so two taps can't both count.
   - exitFeedback docs carry no link to the invite or the email, and only the day, so an anonymous answer stays anonymous.
   - Optional copy to Drive: set EXIT_FEEDBACK_DRIVE_FOLDER_ID and share that folder with the service account as Editor.
   Storage (server-only; firestore.rules default-deny): exitInvites/{hash}, exitInviteUses/{hash}, exitFeedback/{id}
   ========================================================================= */
import { json } from '../lib/http.js';
import { realDeps, bearerUser, safeMail, sha256, randomId, SITE } from '../lib/onboard-store.js';
import { getServiceAccountAccessToken } from '../lib/service-account.js';
import { loadReferrers } from '../lib/shop-referrers.js';

export const EXIT_TTL_MS = 24 * 60 * 60 * 1000;
export const JOIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STAGES = ['exit', 'join'];
export const CODE_RE = /^RWEXIT2\.[A-Za-z0-9_-]{100,1200}\.[A-Za-z0-9_-]{8,40}\.[A-Za-z0-9_-]{20,60000}\.END$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,24}$/;
const KINDS = ['Intern', 'Employee'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function newToken() { return b64url(crypto.getRandomValues(new Uint8Array(24))); }
export function inviteLink(token, stage) { return SITE + (stage === 'join' ? '/joinfeedback/#t=' : '/exitfeedback/#t=') + token; }

export function inviteMail({ name, kind, link, expiresAt }) {
  const hi = name ? 'Hi ' + esc(name.split(' ')[0]) + ',' : 'Hi,';
  const until = new Date(expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return {
    subject: 'Your RoamWise exit feedback link',
    html: `<p>${hi}</p><p>Thank you for your time at RoamWise as ${kind === 'Employee' ? 'part of the team' : 'an intern'}. Before you go, please share honest feedback — it takes about 5 minutes, and you can stay anonymous.</p>`
      + `<p><a href="${esc(link)}" style="display:inline-block;background:#D7A84E;color:#10162A;padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none">Open my feedback form</a></p>`
      + `<p style="color:#666;font-size:13px">This link is only for you, works once, and expires on ${esc(until)} IST. Your answers are encrypted on your phone and only the founder can read them. If the button doesn't work, copy this link: ${esc(link)}</p>`
      + '<p>— Mohit, RoamWise</p>',
    text: `${name ? 'Hi ' + name.split(' ')[0] + ',' : 'Hi,'}\n\nPlease share your RoamWise exit feedback (about 5 minutes, anonymous option): ${link}\n\nThis link is only for you, works once, and expires on ${until} IST.\n\n— Mohit, RoamWise`,
  };
}

export function joinMail({ name, link, expiresAt, shopLink, tasks }) {
  const first = name ? esc(name.split(' ')[0]) : '';
  const until = new Date(expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const shop = /^https:\/\/roamwise\.co\.in\/shop\/\?via=[a-z0-9-]{3,40}$/.test(shopLink || '') ? shopLink : '';
  const todo = (Array.isArray(tasks) ? tasks : []).filter((t) => t && t.title).slice(0, 10).map((t) => ({ title: String(t.title).slice(0, 160), due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '' }));
  const dueTxt = (d) => (d ? ' (by ' + new Date(d + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ')' : '');
  return {
    subject: 'Welcome to RoamWise: your first-days feedback link',
    html: `<p>${first ? 'Hi ' + first + ',' : 'Hi,'}</p><p>Welcome to RoamWise. I'd like to hear how your first days are going, so I can fix what's unclear early. It takes about 5 minutes.</p>`
      + `<p><a href="${esc(link)}" style="display:inline-block;background:#D7A84E;color:#10162A;padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none">Open my feedback form</a></p>`
      + (todo.length ? `<p><b>Your tasks right now:</b></p><ul>${todo.map((t) => '<li>' + esc(t.title) + esc(dueTxt(t.due)) + '</li>').join('')}</ul><p>You can tick them off and log your day at <a href="${SITE}/work/">roamwise.co.in/work</a>.</p>` : '')
      + (shop ? `<p><b>Your shop sales link:</b> <a href="${esc(shop)}">${esc(shop.replace('https://', ''))}</a><br>Share it with buyers. A sale counts when the payment reaches RoamWise through your link.</p>` : '')
      + `<p style="color:#666;font-size:13px">The feedback link is only for you, works once, and expires on ${esc(until)} IST. Your answers are encrypted on your phone and only the founder can read them. If the button doesn't work, copy this link: ${esc(link)}</p>`
      + '<p>— Mohit, RoamWise</p>',
    text: `${name ? 'Hi ' + name.split(' ')[0] + ',' : 'Hi,'}\n\nWelcome to RoamWise. Please share how your first days are going (about 5 minutes): ${link}\n\n`
      + (todo.length ? 'Your tasks right now:\n' + todo.map((t) => '- ' + t.title + dueTxt(t.due)).join('\n') + `\nTick them off and log your day at ${SITE}/work/\n\n` : '')
      + (shop ? `Your shop sales link: ${shop}\nShare it with buyers. A sale counts when the payment reaches RoamWise through your link.\n\n` : '')
      + `The feedback link is only for you, works once, and expires on ${until} IST.\n\n— Mohit, RoamWise`,
  };
}

/* Makes one invite: stores only sha256(token) and mails the one-time link. Used by the founder route below and by
 * Autopilot on a team member's last day (handlers/autopilot.js). Returns { link, expiresAt, sent } or { error }. */
export async function createExitInvite(deps, { email, name, kind, by, send = true, stage = 'exit', shopLink = '', tasks = [] }) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'bad_email' };
  name = String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
  kind = KINDS.includes(kind) ? kind : 'Intern';
  stage = STAGES.includes(stage) ? stage : 'exit';
  const token = newToken(), hash = await sha256('rw-exit|' + token);
  const expiresAt = new Date(deps.now() + (stage === 'join' ? JOIN_TTL_MS : EXIT_TTL_MS)).toISOString();
  await deps.create('exitInvites', hash, { email, name, kind, stage, createdAt: new Date(deps.now()).toISOString(), expiresAt, by: String(by || 'founder').slice(0, 120) });
  const link = inviteLink(token, stage);
  const mail = stage === 'join' ? joinMail({ name, link, expiresAt, shopLink, tasks }) : inviteMail({ name, kind, link, expiresAt });
  const sent = send ? await safeMail(deps, email, mail) : { ok: false, reason: 'skipped' };
  return { link, expiresAt, sent, ...(stage === 'join' && shopLink ? { shopLink } : {}) };
}

/* Checks a token and returns { hash, invite } or { status, error }. */
export async function inviteState(deps, token) {
  if (!TOKEN_RE.test(String(token || ''))) return { status: 404, error: 'invalid' };
  const hash = await sha256('rw-exit|' + token);
  const invite = await deps.get('exitInvites/' + hash);
  if (!invite) return { status: 404, error: 'invalid' };
  if (await deps.get('exitInviteUses/' + hash)) return { status: 409, error: 'used' };
  if (!(Date.parse(invite.expiresAt) > deps.now())) return { status: 410, error: 'expired' };
  return { hash, invite };
}

/* Best-effort Google Doc copy in the founder's Drive folder (never blocks a submission). */
async function driveCopy(env, code, fetchImpl = fetch) {
  const folder = env && env.EXIT_FEEDBACK_DRIVE_FOLDER_ID;
  if (!folder || !/^[A-Za-z0-9_-]{10,80}$/.test(folder) || !env.FIREBASE_SERVICE_ACCOUNT_JSON) return null;
  try {
    const token = await getServiceAccountAccessToken(env, 'https://www.googleapis.com/auth/drive.file');
    const boundary = 'rwexit' + randomId(10);
    const meta = { name: 'RoamWise exit feedback ' + new Date().toISOString().slice(0, 10) + ' ' + randomId(6), parents: [folder], mimeType: 'application/vnd.google-apps.document' };
    const body = '--' + boundary + '\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\ncontent-type: text/plain; charset=UTF-8\r\n\r\n' + code + '\r\n--' + boundary + '--';
    const res = await fetchImpl('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'multipart/related; boundary=' + boundary }, body });
    return res.ok ? true : null;
  } catch (_) { return null; }
}

async function readJson(request, max) {
  try { const t = await request.text(); if (t.length > max) return null; return JSON.parse(t); } catch (_) { return null; }
}

export async function handleExitFeedback(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const now = () => new Date(deps.now()).toISOString();

  /* ---------- person leaving ---------- */
  if (path === 'exit/check' && request.method === 'GET') {
    const s = await inviteState(deps, new URL(request.url).searchParams.get('t'));
    if (s.error) return json({ error: s.error }, s.status);
    return json({ ok: true, name: s.invite.name || '', kind: s.invite.kind || '', stage: s.invite.stage === 'join' ? 'join' : 'exit', expiresAt: s.invite.expiresAt });
  }

  if (path === 'exit/submit' && request.method === 'POST') {
    const b = await readJson(request, 64000);
    if (!b) return json({ error: 'bad_request' }, 400);
    const code = String(b.c || '');
    if (!CODE_RE.test(code)) return json({ error: 'bad_code' }, 400);
    const s = await inviteState(deps, b.t);
    if (s.error) return json({ error: s.error }, s.status);
    const day = now().slice(0, 10);
    if (!(await deps.create('exitInviteUses', s.hash, { usedOn: day }))) return json({ error: 'used' }, 409);
    try {
      await deps.create('exitFeedback', day.replace(/-/g, '') + '_' + randomId(12), { code, kind: KINDS.includes(s.invite.kind) ? s.invite.kind : '', stage: s.invite.stage === 'join' ? 'join' : 'exit', day });
    } catch (e) {
      try { await deps.del('exitInviteUses/' + s.hash); } catch (_) { /* the founder can re-invite */ }
      return json({ error: 'save_failed' }, 503);
    }
    const drive = deps.exitDriveCopy ? await deps.exitDriveCopy(code) : await driveCopy(env, code);
    return json({ ok: true, drive: !!drive });
  }

  /* ---------- founder ---------- */
  if (!path.startsWith('admin/exit/')) return json({ error: 'not_found' }, 404);
  const user = await bearerUser(request, deps);
  if (!user || !user.emailVerified || !(await deps.isAdmin(user.uid))) return json({ error: 'forbidden' }, 403);

  if (path === 'admin/exit/invite' && request.method === 'POST') {
    const b = await readJson(request, 4000);
    if (!b) return json({ error: 'bad_request' }, 400);
    const stage = b.stage === 'join' ? 'join' : 'exit';
    let shopLink = '', tasks = [];
    if (stage === 'join') {
      try {
        const mail = String(b.email || '').trim().toLowerCase();
        const refs = deps.shopReferrers ? await deps.shopReferrers() : await loadReferrers(env);
        const ref = Object.values(refs || {}).find((x) => (x.emails || []).includes(mail));
        if (ref) shopLink = 'https://roamwise.co.in/shop/?via=' + ref.slug;
      } catch (_) { /* the feedback link goes out either way */ }
      try {
        const mail = String(b.email || '').trim().toLowerCase();
        tasks = deps.openTasks ? await deps.openTasks(mail) : (env && env.DB ? ((await env.DB.prepare("SELECT t.title, t.due FROM team_tasks t JOIN team_members m ON m.id = t.member_id WHERE lower(m.email) = ? AND t.status = 'open' ORDER BY t.due LIMIT 10").bind(mail).all()).results || []) : []);
      } catch (_) { tasks = []; }
      const typed = (Array.isArray(b.tasks) ? b.tasks : []).map((x) => String(x == null ? '' : x).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 160)).filter(Boolean).map((title) => ({ title, due: '' }));
      tasks = typed.concat(tasks).slice(0, 10);
    }
    const r = await createExitInvite(deps, { email: b.email, name: b.name, kind: b.kind, by: user.email, send: b.send !== false, stage, shopLink, tasks });
    if (r.error) return json({ error: r.error }, 400);
    return json({ ok: true, mailed: !!(r.sent && r.sent.ok), mailReason: r.sent && r.sent.reason || null, link: r.link, expiresAt: r.expiresAt, stage, shopLink: r.shopLink || null, tasks: tasks.length });
  }

  if (path === 'admin/exit/invites' && request.method === 'GET') {
    const [inv, uses] = await Promise.all([deps.list('exitInvites', 2000), deps.list('exitInviteUses', 2000)]);
    const used = new Map(uses.map((u) => [u.id, u.usedOn]));
    const t = deps.now();
    const rows = inv.map((i) => ({ id: i.id.slice(0, 10), email: i.email, name: i.name, kind: i.kind, stage: i.stage === 'join' ? 'join' : 'exit', createdAt: i.createdAt, expiresAt: i.expiresAt,
      status: used.has(i.id) ? 'submitted' : (Date.parse(i.expiresAt) > t ? 'waiting' : 'expired'), usedOn: used.get(i.id) || null }))
      .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))).slice(0, 200);
    return json({ invites: rows });
  }

  if (path === 'admin/exit/responses' && request.method === 'GET') {
    const docs = await deps.list('exitFeedback', 2000);
    return json({ responses: docs.map((d) => ({ id: d.id, day: d.day, kind: d.kind, stage: d.stage === 'join' ? 'join' : 'exit', code: d.code })).sort((x, y) => String(y.id).localeCompare(String(x.id))) });
  }

  return json({ error: 'not_found' }, 404);
}
