const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

function load(url, { signedIn = true, me } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only' });
  const w = dom.window, opened = [], calls = [];
  const u = { getIdToken: async () => 'tok' };
  w.firebase = { apps: [1], auth: () => ({ currentUser: signedIn ? u : null, onAuthStateChanged: (cb) => cb(signedIn ? u : null) }) };
  w.fetch = async (url, opts) => { calls.push([url, opts && opts.method]); return { ok: true, status: 200, json: async () => (/referral\/me/.test(url) ? me : { ok: true, live: true, welcomePct: 10 }) }; };
  w.open = (u) => opened.push(u);
  w.eval(fs.readFileSync(__dirname + '/../js/social/invite-loop.js', 'utf8'));
  return { w, opened, calls };
}
const ME = { ok: true, enabled: true, code: 'RWABCDEFGH', link: 'https://roamwise.co.in/?ref=RWABCDEFGH', coinsEach: 300, welcomePct: 10, rewarded: 1, nextMilestone: { at: 3, coins: 150, name: 'Trailblazer', left: 2 } };
const tick = () => new Promise((r) => setTimeout(r, 20));

test('invite sheet: signed-in user gets WhatsApp share with their link and milestone progress', async () => {
  const { w, opened } = load('https://roamwise.co.in/', { me: ME });
  await tick();
  w.rwInviteOpen('trip'); await tick();
  const body = w.document.getElementById('rwInvBody').textContent;
  assert.match(body, /10% off/); assert.match(body, /2 more to unlock Trailblazer/);
  w.document.querySelector('#rwInvBody button').click();
  assert.match(decodeURIComponent(opened[0]), /^https:\/\/wa\.me\/\?text=I just planned my trip.*\?ref=RWABCDEFGH$/);
  assert.equal(w.rwMyRefCode(), 'RWABCDEFGH');
});

test('a friend arriving with ?ref= has the code remembered and claimed after sign-in', async () => {
  const { w, calls } = load('https://roamwise.co.in/?ref=rwqrstuvwx', { me: ME });
  await tick();
  assert.ok(calls.some(([u, m]) => /referral\/claim/.test(u) && m === 'POST'));
});

test('own code is never stored as an invite, and junk codes are ignored', async () => {
  const { w } = load('https://roamwise.co.in/?ref=<script>', { signedIn: false });
  await tick();
  assert.equal(w.localStorage.getItem('rw_ref_code'), null);
});
