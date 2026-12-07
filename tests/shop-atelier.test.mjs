import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, PERK_FROM, EXPERIENCE_FROM, priceNow, publicPieces, handleAtelier, certId } from '../worker/lib/shop-atelier.js';
import { signLink } from '../worker/lib/wallet-core.js';

function env() {
  const store = new Map();
  return { WALLET_LINK_SECRET: 'test-secret-test-secret', store,
    RECORDS: { get: async (k) => (store.has(k) ? { text: async () => store.get(k) } : null), put: async (k, v) => { store.set(k, String(v)); } } };
}
const deps = (alerts) => ({ overLimit: async () => false, alertFounder: async (_e, a) => { alerts.push(a); }, now: () => new Date('2026-12-08T06:00:00Z') });
const call = (e, path, init, d) => handleAtelier(new Request('https://x/' + path, init), e, path.split('?')[0], d);

test('founder rules: tiers, perks only from 2 lakh, experiences only above 5 lakh, fixed editions', () => {
  const band = { limited: [3000, 100000], reserve: [100000, 500000], luxury: [500000, 1e7], patron: [1e7, 1e9 + 1] };
  for (const p of PIECES) {
    assert.ok(p.price >= band[p.tier][0] && p.price <= band[p.tier][1], p.id + ' price in its tier');
    assert.ok(Number.isInteger(p.edition) && p.edition >= 1 && p.edition <= 25, p.id);
    if (p.perks.length) assert.ok(p.price >= PERK_FROM, p.id + ' perks need Rs 2 lakh');
    if (p.experiences.length) assert.ok(p.price > EXPERIENCE_FROM, p.id + ' experiences need more than Rs 5 lakh');
    assert.ok(p.includes.some((x) => /certificate/i.test(x)), p.id + ' has a certificate');
    assert.ok(priceNow(p, 1) >= priceNow(p, 0), 'the price never falls');
  }
  assert.equal(Math.max(...PIECES.map((p) => p.price)), 100 * 1e7);
});

test('request to buy: stored, founder alerted with an issue link, no payment, bad input refused', async () => {
  const e = env(), alerts = [];
  const post = (b) => call(e, 'shop/atelier/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }, deps(alerts));
  assert.equal((await post({ piece: 'nope', name: 'Asha', phone: '9876543210' })).status, 404);
  assert.equal((await post({ piece: 'alpenglow', name: 'Asha' })).status, 422);
  const r = await post({ piece: 'alpenglow', name: 'Asha <b>', phone: '98765 43210', note: 'hello' });
  assert.equal(r.status, 200);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /shop\/atelier\/issue\?p=alpenglow&t=/);
  const saved = JSON.parse([...e.store.entries()].find(([k]) => k.startsWith('shop-atelier/requests/'))[1]);
  assert.equal(saved.name, 'Asha b'); assert.equal(saved.price, 2500000);
});

test('certificates: only a signed founder link issues; number is checked against the ledger; forged numbers fail; editions never exceed', async () => {
  const e = env(), d = deps([]);
  const t = await signLink(e.WALLET_LINK_SECRET, 'atelier-issue', 'singori-reserve', Date.parse('2026-12-20T00:00:00Z'));
  const form = (owner, tok = t) => { const f = new FormData(); f.set('p', 'singori-reserve'); f.set('t', tok); f.set('owner', owner); f.set('city', 'Delhi'); return call(e, 'shop/atelier/issue', { method: 'POST', body: f }, d); };
  assert.equal((await form('Asha', '1.' + 'a'.repeat(32))).status, 403);
  assert.equal((await call(e, 'shop/atelier/issue?p=singori-reserve&t=' + encodeURIComponent(t), {}, d)).status, 200);
  assert.equal((await form('Asha Rawat')).status, 200);
  const ledger = JSON.parse(e.store.get('shop-atelier/ledger.json')), entry = ledger.sold['singori-reserve'][0];
  const c = await certId(e.WALLET_LINK_SECRET, 'singori-reserve', entry);
  const v = await (await call(e, 'shop/atelier/verify?c=' + c, {}, d)).json();
  assert.equal(v.genuine, true); assert.equal(v.number, 1); assert.equal(v.edition, 2); assert.equal(v.owner, 'Asha Rawat');
  // public proof: the fingerprint is the SHA-256 of the statement on the certificate, and it is in the chain
  const fp = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v.statement)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(v.sha256, fp); assert.equal(v.inChain, true); assert.equal(v.previous, 'genesis');
  assert.match(v.statement, /Asha Rawat \| Delhi \| signed 2026-12-08T06:00:00.000Z \| by Mohit Pandey, Founder/);
  const proof = await (await call(e, 'shop/atelier/proof', {}, d)).json();
  assert.equal(proof.head, fp); assert.equal(proof.count, 1); assert.ok(!JSON.stringify(proof).includes('Asha'));
  const forged = c.slice(0, -1) + (c.endsWith('0') ? '1' : '0');
  assert.equal((await (await call(e, 'shop/atelier/verify?c=' + forged, {}, d)).json()).genuine, false);
  assert.equal((await (await call(e, 'shop/atelier/verify?c=RW-SINGORI-RESERVE-2-' + '0'.repeat(20), {}, d)).json()).genuine, false);
  // the price climbs for number 2, then the edition is complete
  const pub = publicPieces(ledger).find((p) => p.id === 'singori-reserve');
  assert.equal(pub.left, 1); assert.equal(pub.price, 330000);
  assert.equal((await form('Second Collector')).status, 200);
  assert.equal((await form('Third')).status, 409);
  const p2 = await (await call(e, 'shop/atelier/proof', {}, d)).json();
  assert.equal(p2.count, 2); assert.equal(p2.chain[1].previous, p2.chain[0].hash);
  const after = await (await call(e, 'shop/atelier/pieces', {}, d)).json();
  assert.equal(after.pieces.find((p) => p.id === 'singori-reserve').price, null);
  const gone = await call(e, 'shop/atelier/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ piece: 'singori-reserve', name: 'Late', phone: '9876543210' }) }, d);
  assert.equal(gone.status, 409);
});
