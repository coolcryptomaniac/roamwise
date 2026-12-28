/* Exit feedback: invite-only links (24 h, one use) and encrypted responses, with in-memory fakes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleExitFeedback, EXIT_TTL_MS, JOIN_TTL_MS } from '../worker/handlers/exit-feedback.js';
import { routeKey } from '../worker/lib/rate-limit.js';

const T0 = Date.parse('2026-12-18T05:00:00Z');
const CODE = 'RWEXIT2.' + 'A'.repeat(512) + '.' + 'B'.repeat(16) + '.' + 'C'.repeat(400) + '.END';
function world({ admin = true } = {}) {
  const db = {}, mails = [];
  let now = T0;
  if (admin) db['admins/adm'] = { role: 'founder' };
  const users = { tokAdmin: { uid: 'adm', email: 'founder@roamwise.co.in', email_verified: true }, tokOther: { uid: 'x', email: 'x@example.com', email_verified: true } };
  const deps = {
    configured: () => true, now: () => now,
    async verify(t) { if (!users[t]) throw new Error('bad'); return users[t]; },
    async get(p) { return db[p] ? JSON.parse(JSON.stringify(db[p])) : null; },
    async patch(p, v) { db[p] = { ...(db[p] || {}), ...v }; },
    async create(c, id, v) { if (db[c + '/' + id]) return false; db[c + '/' + id] = JSON.parse(JSON.stringify(v)); return true; },
    async list(c) { return Object.keys(db).filter((k) => k.startsWith(c + '/')).map((k) => ({ id: k.split('/')[1], ...db[k] })); },
    async del(p) { delete db[p]; },
    async isAdmin(u) { return !!db['admins/' + u]; },
    async mail(m) { mails.push(m); return { ok: true }; },
    async exitDriveCopy() { return true; },
  };
  return { db, mails, deps, tick: (ms) => { now += ms; } };
}
const req = (path, { method = 'GET', body, token } = {}) => new Request('https://api.test/' + path, { method, headers: token ? { authorization: 'Bearer ' + token } : {}, body: body ? JSON.stringify(body) : undefined });
const call = async (w, path, o) => { const r = await handleExitFeedback(req(path, o), {}, path.split('?')[0], w.deps); return { status: r.status, body: await r.json() }; };
const tokenOf = (link) => /#t=([A-Za-z0-9_-]{32})$/.exec(link)[1];

test('only the founder can make invites', async () => {
  const w = world();
  assert.equal((await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'a@b.co' } })).status, 403);
  assert.equal((await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'a@b.co' }, token: 'tokOther' })).status, 403);
  const ok = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'Intern@Example.com', name: 'Asha Rawat', kind: 'Intern' }, token: 'tokAdmin' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.mailed, true);
  assert.equal(w.mails[0].to, 'intern@example.com');
  assert.ok(w.mails[0].html.includes(ok.body.link));
  /* only a hash of the token is stored */
  const stored = JSON.stringify(w.db);
  assert.ok(!stored.includes(tokenOf(ok.body.link)));
});

test('a link works once, then reports used', async () => {
  const w = world();
  const { body } = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'a@example.com', name: 'Asha', kind: 'Employee' }, token: 'tokAdmin' });
  const t = tokenOf(body.link);
  const chk = await call(w, 'exit/check?t=' + t);
  assert.equal(chk.status, 200); assert.equal(chk.body.name, 'Asha'); assert.equal(chk.body.kind, 'Employee');
  assert.equal((await call(w, 'exit/submit', { method: 'POST', body: { t, c: CODE } })).status, 200);
  assert.equal((await call(w, 'exit/submit', { method: 'POST', body: { t, c: CODE } })).status, 409);
  assert.equal((await call(w, 'exit/check?t=' + t)).status, 409);
  /* the saved response is not linked to the invite or the email */
  const fb = Object.keys(w.db).filter((k) => k.startsWith('exitFeedback/'));
  assert.equal(fb.length, 1);
  assert.deepEqual(Object.keys(w.db[fb[0]]).sort(), ['code', 'day', 'kind', 'stage']);
  const list = await call(w, 'admin/exit/invites', { token: 'tokAdmin' });
  assert.equal(list.body.invites[0].status, 'submitted');
  const resp = await call(w, 'admin/exit/responses', { token: 'tokAdmin' });
  assert.equal(resp.body.responses[0].code, CODE);
});

test('a link expires after 24 hours', async () => {
  const w = world();
  const { body } = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'a@example.com' }, token: 'tokAdmin' });
  const t = tokenOf(body.link);
  w.tick(EXIT_TTL_MS + 1000);
  assert.equal((await call(w, 'exit/check?t=' + t)).status, 410);
  assert.equal((await call(w, 'exit/submit', { method: 'POST', body: { t, c: CODE } })).status, 410);
  assert.equal((await call(w, 'admin/exit/invites', { token: 'tokAdmin' })).body.invites[0].status, 'expired');
});

test('made-up links and bad answers are refused', async () => {
  const w = world();
  assert.equal((await call(w, 'exit/check?t=' + 'x'.repeat(32))).status, 404);
  assert.equal((await call(w, 'exit/check?t=short')).status, 404);
  const { body } = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'a@example.com' }, token: 'tokAdmin' });
  const t = tokenOf(body.link);
  assert.equal((await call(w, 'exit/submit', { method: 'POST', body: { t, c: 'hello' } })).status, 400);
  assert.equal((await call(w, 'exit/check?t=' + t)).status, 200); /* a bad answer does not use up the link */
});

test('public exit routes are rate limited', () => {
  assert.equal(routeKey('exit/check', 'GET'), 'exit');
  assert.equal(routeKey('exit/submit', 'POST'), 'exit');
});

test('joining links: 7 days, their own page, and the shop sales link when the email is a referrer', async () => {
  const w = world();
  w.deps.shopReferrers = async () => ({ priyanshu: { slug: 'priyanshu', emails: ['new@example.com'] } });
  w.deps.openTasks = async (mail) => (mail === 'new@example.com' ? [{ title: 'Finish GST registration', due: '2026-12-24' }, { title: 'Two shop sales', due: '' }] : []);
  const j = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'New@Example.com', name: 'New Intern', stage: 'join', tasks: ['Send your update on 26 Dec', ' ', '<b>x</b> tidy'] }, token: 'tokAdmin' });
  assert.equal(j.status, 200);
  assert.equal(j.body.stage, 'join');
  assert.match(j.body.link, /\/joinfeedback\/#t=/);
  assert.equal(j.body.shopLink, 'https://roamwise.co.in/shop/?via=priyanshu');
  assert.equal(Date.parse(j.body.expiresAt) - T0, JOIN_TTL_MS);
  assert.ok(w.mails[0].html.includes('roamwise.co.in/shop/?via=priyanshu'));
  assert.match(w.mails[0].subject, /Welcome/);
  assert.ok(w.mails[0].html.includes('Finish GST registration (by 24 Dec)'));
  assert.ok(w.mails[0].text.includes('- Two shop sales'));
  assert.equal(j.body.tasks, 4);
  assert.ok(w.mails[0].text.includes('- Send your update on 26 Dec\n'));
  assert.ok(!w.mails[0].html.includes('<b>x</b>'));
  const t = tokenOf(j.body.link);
  w.tick(3 * 24 * 3600 * 1000);
  const c = await call(w, 'exit/check?t=' + t);
  assert.equal(c.body.stage, 'join');
  assert.equal((await call(w, 'exit/submit', { method: 'POST', body: { t, c: CODE } })).status, 200);
  const r = await call(w, 'admin/exit/responses', { token: 'tokAdmin' });
  assert.equal(r.body.responses[0].stage, 'join');
  const inv = await call(w, 'admin/exit/invites', { token: 'tokAdmin' });
  assert.equal(inv.body.invites[0].stage, 'join');
  /* someone not on the shop list gets the feedback link alone */
  const k = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'other@example.com', stage: 'join' }, token: 'tokAdmin' });
  assert.equal(k.body.shopLink, null);
  assert.ok(!w.mails[1].html.includes('/shop/'));
  /* exit links are unchanged */
  const e = await call(w, 'admin/exit/invite', { method: 'POST', body: { email: 'leaver@example.com' }, token: 'tokAdmin' });
  assert.match(e.body.link, /\/exitfeedback\/#t=/);
  assert.equal(Date.parse(e.body.expiresAt) - (T0 + 3 * 24 * 3600 * 1000), EXIT_TTL_MS);
});
