import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRoamwiseMcp} from '../worker/handlers/roamwise-discovery.js';
import {handleStayLead} from '../worker/handlers/stay-lead.js';

const call = async (method, params, env = {}, deps = {}) => (await (await handleRoamwiseMcp(new Request('https://x/mcp', {method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})}), env, deps)).json());
const good = {listingId: 'soulmate-homestay', checkin: '2026-12-20', checkout: '2026-12-22', guests: 2, name: 'Asha Rawat', phone: '+91 98765 43210', consent: true};
const memCache = () => { const m = new Map(); return {match: async (k) => m.has(k.url) ? new Response(m.get(k.url)) : undefined, put: async (k, r) => { m.set(k.url, await r.text()); }}; };
function leadDeps() {
  const saved = [], cache = memCache();
  const store = {configured: () => true, create: async (id, v) => { saved.push(v); return true; }};
  return {saved, deps: {stayLead: (r, e) => handleStayLead(r, e, store, cache)}};
}

test('actions are hidden and refused while the switch is off', async () => {
  const list = await call('tools/list', {});
  assert.ok(!list.result.tools.some(t => t.name === 'request_roamwise_stay'));
  const r = await call('tools/call', {name: 'request_roamwise_stay', arguments: good});
  assert.match(r.error.message, /Unknown tool/);
});

test('when switched on, the tool is listed with write annotations', async () => {
  const list = await call('tools/list', {}, {MCP_ACTIONS: 'on'});
  const t = list.result.tools.find(x => x.name === 'request_roamwise_stay');
  assert.equal(t.annotations.readOnlyHint, false);
  assert.equal(t.annotations.destructiveHint, false);
  assert.ok(list.result.tools.find(x => x.name === 'search_roamwise').annotations.readOnlyHint);
});

test('a valid request is stored through the website lead pipeline', async () => {
  const {saved, deps} = leadDeps();
  const r = await call('tools/call', {name: 'request_roamwise_stay', arguments: good}, {MCP_ACTIONS: 'on'}, deps);
  const d = r.result.structuredContent;
  assert.equal(d.ok, true);
  assert.equal(d.bookingConfirmed, false);
  assert.equal(d.paymentStarted, false);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].phone, '9876543210');
  assert.equal(saved[0].waConsent, true);
  assert.equal(saved[0].items[0].partnerId, 'soulmate');
  assert.match(saved[0].note, /via AI assistant/);
});

test('no consent, bad phone or bad dates are refused with a reason and nothing stored', async () => {
  const {saved, deps} = leadDeps();
  for (const [patch, re] of [[{consent: false}, /agreed to be contacted/], [{phone: '12345'}, /10-digit Indian mobile/], [{checkout: '2026-12-19'}, /must be after checkin/], [{listingId: 'taj'}, /listingId must be one of/]]) {
    const r = await call('tools/call', {name: 'request_roamwise_stay', arguments: {...good, ...patch}}, {MCP_ACTIONS: 'on'}, deps);
    assert.equal(r.result.isError, true);
    assert.match(r.result.structuredContent.message, re);
  }
  assert.equal(saved.length, 0);
});

test('the same phone is rate limited, not the whole assistant platform', async () => {
  const {saved, deps} = leadDeps();
  for (let i = 0; i < 5; i++) assert.equal((await call('tools/call', {name: 'request_roamwise_stay', arguments: good}, {MCP_ACTIONS: 'on'}, deps)).result.structuredContent.ok, true);
  const sixth = await call('tools/call', {name: 'request_roamwise_stay', arguments: good}, {MCP_ACTIONS: 'on'}, deps);
  assert.equal(sixth.result.structuredContent.error, 'slow_down');
  const other = await call('tools/call', {name: 'request_roamwise_stay', arguments: {...good, phone: '9123456780'}}, {MCP_ACTIONS: 'on'}, deps);
  assert.equal(other.result.structuredContent.ok, true);
  assert.equal(saved.length, 6);
});
