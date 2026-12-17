import test from 'node:test';
import assert from 'node:assert/strict';
import { runQikinkAutosetup, blanksFor, qikinkStatus, testOrder, _test } from '../worker/lib/qikink-autosetup.js';
import { productFromDesign, PRODUCT_TYPES } from '../worker/lib/shop-engine-core.js';
import { buildQikinkOrder } from '../worker/lib/qikink-core.js';

const r2 = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); } }; };
const db = () => ({ prepare: () => ({ bind: (t) => ({ first: async () => ({ id: 'auto-20261128-kafal-pako', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg', print_w_in: t === 'tote' ? 10 : 12, print_h_in: 14 }) }) }) });
/* Fake Qikink sandbox: accepts these SKUs only; tote only with print_type_id 1. */
function qikink(accept, sent) {
  return async (url, init) => {
    if (url.endsWith('/api/token')) return new Response(JSON.stringify({ Accesstoken: 'tok', expires_in: 3600 }), { status: 200 });
    const b = JSON.parse(init.body); sent.push(b);
    const li = b.line_items[0];
    assert.equal(init.headers.Accesstoken, 'tok'); assert.equal(li.search_from_my_products, 0);
    if (!li.print_type_id) return new Response(JSON.stringify({ error: 'print_type_id  field is missing for one or more products', status_code: '400' }), { status: 400 });
    if (li.designs[0].design_code.length > 20) return new Response(JSON.stringify({ error: 'Design code cannot exceed 20 chars', status_code: '400' }), { status: 400 });
    assert.ok(b.order_number.length <= 15 && /^[a-z0-9_]+$/i.test(b.order_number));
    if (li.sku.startsWith('ULargeTb') && li.print_type_id !== '17') return new Response(JSON.stringify({ error: 'Invalid print type for this sku', status_code: '400' }), { status: 400 });
    return accept.some((p) => li.sku.startsWith(p)) ? new Response(JSON.stringify({ order_id: 900 + sent.length, status_code: '200' }), { status: 200 })
      : new Response(JSON.stringify({ error: 'Invalid sku', status_code: '400' }), { status: 400 });
  };
}

test('needs credentials, then sandbox secret, before doing anything', async () => {
  const env = { RECORDS: r2(), DB: db() };
  assert.equal((await runQikinkAutosetup(env)).state, 'needs_credentials');
  const bad = { ...env, QIKINK_CLIENT_ID: 'id', QIKINK_CLIENT_SECRET: 'live' };
  const s = await runQikinkAutosetup(bad, { fetchImpl: async () => new Response('{}', { status: 401 }) });
  assert.equal(s.state, 'needs_sandbox_secret');
  assert.match((await qikinkStatus(bad)).next, /QIKINK_SANDBOX_CLIENT_SECRET/);
});

test('proves blanks with sandbox orders and the engine then sells on them', async () => {
  _test.reset();
  const sent = [], env = { RECORDS: r2(), DB: db(), QIKINK_CLIENT_ID: 'id', QIKINK_SANDBOX_CLIENT_SECRET: 's' };
  const fake = qikink(['UOsMRnHs', 'UOsHd', 'ULargeTb', 'MRnHs', 'USs-', 'UBCM', 'UFPos', 'UiPhGlCs', 'USbcap', 'FRnHs', 'FCpTp', 'FFCpTnk', 'FBbyTrnHs', 'FCpHd', 'UScarf', 'UStole', 'UFcBndna', 'UAOPHdBnd', 'UAOPScrn', 'UBktht', 'UUBneCap', 'GRnHs', 'KRp', 'UJog', 'USwtpt', 'UTShorts', 'UAOsMrnhs', 'UTrkCap', 'UTumb', 'USSBl', 'UWECM', 'BRnHs', 'KHd', 'MPHs', 'MRnFs', 'UVarJac', 'FTt-', 'UDogtnk', 'UPtBndna', 'UAopCuCvr', 'UCanvas', 'UWCM', 'UWtrbtl', 'UNotebook'], sent);
  let s = await runQikinkAutosetup(env, { fetchImpl: fake });
  for (let i = 0; i < 20 && s.missing && s.missing.length; i++) s = await runQikinkAutosetup(env, { fetchImpl: fake }); // at most 25 sandbox orders per run
  assert.deepEqual(s.missing, []);
  for (let i = 0; i < 6; i++) s = await runQikinkAutosetup(env, { fetchImpl: fake }); // colours: one sandbox order each
  _test.reset();
  const pcb = (await blanksFor(env, {}))['phone-case'];
  assert.equal(pcb[0].sku, 'UiPhGlCs-Wh-iPhone 15'); assert.equal(pcb[0].label, 'Glass case · iPhone 15');
  assert.ok(pcb.some((b) => b.label === 'Glass case · iPhone 13 Pro'));
  assert.ok(s.state === 'done' || s.done);
  const blanks = await blanksFor(env, { 'oversized-tee': [], hoodie: [], tote: [] });
  assert.deepEqual(blanks['oversized-tee'].filter((b) => /-Bk-/.test(b.sku)).map((b) => b.sku), ['UOsMRnHs-Bk-S', 'UOsMRnHs-Bk-M', 'UOsMRnHs-Bk-L', 'UOsMRnHs-Bk-XL', 'UOsMRnHs-Bk-XXL']);
  /* colours (5 Dec 2026): proven with one sandbox order each, then every size; light ones only for personalised designs */
  const navy = blanks['oversized-tee'].filter((b) => b.colour === 'Nb');
  assert.deepEqual(navy.map((b) => b.id), ['navy-blue-s', 'navy-blue-m', 'navy-blue-l', 'navy-blue-xl', 'navy-blue-xxl']); assert.equal(navy[1].label, 'Navy Blue · M'); assert.equal(navy[1].sku, 'UOsMRnHs-Nb-M');
  assert.ok(blanks['oversized-tee'].some((b) => b.colour === 'Wh' && b.light));
  const shopTee = productFromDesign({ id: 'auto-20261203-slogan-x', product_type: 'oversized-tee', status: 'live', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' }, blanks);
  assert.ok(shopTee.variants.some((v) => v.colour === 'Nb')); assert.ok(!shopTee.variants.some((v) => v.colour === 'Wh'), 'no white for art made for dark garments');
  const pzTee = productFromDesign({ id: 'auto-20261205-pz-abcdefghjk', product_type: 'oversized-tee', status: 'live', placement: 'front', source: 'personal:birthday', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' }, blanks);
  assert.ok(pzTee.variants.some((v) => v.colour === 'Wh'));
  assert.ok(sent.some((b) => b.line_items[0].sku === 'UOsMRnHs-Wh-M'), 'each colour proven by a sandbox order');
  assert.deepEqual(blanks.mug, [{ id: 'black-11-oz', label: 'Black · 11 oz', sku: 'UBCM-Bk-11 OZ', printTypeId: '23' }]);
  assert.equal(blanks['framed-poster'][0].sku, 'UFPos-Bk-A3 Frame poster');
  const mugOrder = sent.find((b) => b.line_items[0].sku === 'UBCM-Bk-11 OZ');
  assert.equal(mugOrder.line_items[0].designs[0].placement_sku, 'fr'); assert.match(mugOrder.line_items[0].designs[0].design_link, /mug\.png$/);
  assert.equal(blanks.hoodie[0].sku, 'UOsHd-Bk-S');
  assert.deepEqual(blanks.tote, [{ id: 'black-na', label: 'Black', sku: 'ULargeTb-Bk-NA', printTypeId: '17' }]);
  assert.equal(blanks.hoodie[0].printTypeId, '1');
  assert.ok((await qikinkStatus(env)).sandboxOrdersAccepted >= 3);
  /* print type carries through to the real order body */
  const p = productFromDesign({ id: 'auto-20261128-kafal-pako', product_type: 'tote', status: 'live', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' }, blanks);
  const v = p.variants[0];
  const built = buildQikinkOrder({ orderId: 'RWS-AB12CD34', customer: { name: 'A B', email: 'a@b.co', phone: '9876543210' },
    ship: { line1: 'x', city: 'Almora', pin: '263601', state: 'Uttarakhand' }, lines: [{ id: p.id, variant: v.id, qty: 1, unitPaise: 59900 }] },
  () => ({ sku: v.qikinkSku, design: v.design }));
  assert.ok(built.body, JSON.stringify(built)); assert.equal(built.body.line_items[0].print_type_id, '17'); assert.ok(built.body.line_items[0].designs[0].design_code.length <= 20);
  /* a second run does nothing */
  const before = sent.length; await runQikinkAutosetup(env, { fetchImpl: qikink([], sent) }); assert.equal(sent.length, before);
});

test('static blanks win over proven ones; hourly runs do not re-search SKUs', async () => {
  _test.reset();
  const sent = [], env = { RECORDS: r2(), DB: db(), QIKINK_CLIENT_ID: 'id', QIKINK_SANDBOX_CLIENT_SECRET: 's' };
  await runQikinkAutosetup(env, { fetchImpl: qikink(['UOsHd'], sent) });
  assert.equal((await qikinkStatus(env)).state, 'partial');
  const n = sent.length; await runQikinkAutosetup(env, { hourly: true, fetchImpl: qikink(['UOsHd'], sent) }); assert.ok(sent.slice(n).every((b) => !/-Bk-/.test(b.line_items[0].sku)), 'hourly runs only prove colours, never re-search SKUs');
  _test.reset();
  const b = await blanksFor(env, { hoodie: [{ id: 'black-s', label: 'Black · S', sku: 'STATIC' }], 'oversized-tee': [] });
  assert.equal(b.hoodie[0].sku, 'STATIC'); assert.deepEqual(b['oversized-tee'], []);
});

test('test order body follows the documented shape', () => {
  const o = testOrder('UOsHd-Bk-S', { id: 'auto-20261128-very-long-design-name-here', print: 'https://x/p.png', mockup: 'https://x/m.jpg', w: 12, h: 14 }, '1', 3);
  assert.equal(o.line_items[0].designs[0].design_code.length <= 20, true);
  assert.equal(o.shipping_address.country_code, 'IN'); assert.equal(o.qikink_shipping, '1');
  assert.equal(o.line_items[0].print_type_id, '1');
  assert.match(o.line_items[0].designs[0].design_code, /^rw261128[0-9a-f]{8}$/);
});

test('extra candidate codes from R2 are tried first; a SKU Qikink called invalid is not retried', async () => {
  _test.reset();
  const sent = [], env = { RECORDS: r2(), DB: db(), QIKINK_CLIENT_ID: 'id', QIKINK_SANDBOX_CLIENT_SECRET: 's' };
  await env.RECORDS.put('shop-engine/qikink-candidates.json', JSON.stringify({ sweatshirt: [{ code: 'UH26X', label: 'Black' }] }));
  await runQikinkAutosetup(env, { fetchImpl: qikink(['UH26X'], sent) });
  const sw = sent.filter((b) => /^(UH26X|USs)-/.test(b.line_items[0].sku));
  assert.equal(sw[0].line_items[0].sku, 'UH26X-Bk-S');
  const b = await blanksFor(env, {});
  assert.equal(b.sweatshirt.filter((x) => /-Bk-/.test(x.sku)).length, 5);
  /* next daily run: tee candidates already rejected as invalid SKUs are skipped */
  const before = sent.length;
  const st = JSON.parse(await (await env.RECORDS.get('shop-engine/qikink-probe.json')).text()); st.at = '2000-01-01T00:00:00Z';
  await env.RECORDS.put('shop-engine/qikink-probe.json', JSON.stringify(st));
  await runQikinkAutosetup(env, { fetchImpl: qikink([], sent) });
  assert.ok(!sent.slice(before).some((x) => x.line_items[0].sku === 'UOsMRnHs-Bk-S'));
});

test('design codes are short, stable and distinct; real orders always carry a print type', async () => {
  const { qikinkDesignCode } = await import('../worker/lib/qikink-core.js');
  const a = qikinkDesignCode('auto-20261128-kafal-pako'), b = qikinkDesignCode('auto-20261128-bedu-pako');
  assert.ok(a.length <= 20 && b.length <= 20); assert.notEqual(a, b); assert.equal(a, qikinkDesignCode('auto-20261128-kafal-pako'));
  assert.equal(qikinkDesignCode('short-id'), 'short-id');
});

test('batch A: women\'s tops print on the front at their own size; a rejected print type is never retried', async () => {
  _test.reset();
  const sent = [], env = { RECORDS: r2(), DB: db(), QIKINK_CLIENT_ID: 'id', QIKINK_SANDBOX_CLIENT_SECRET: 's' };
  /* the scarf takes only print type 23 (sublimation); others are rejected */
  const base = qikink(['UOsMRnHs', 'UOsHd', 'ULargeTb', 'MRnHs', 'USs-', 'UBCM', 'UFPos', 'UiPhGlCs', 'USbcap', 'FRnHs', 'FCpTp', 'FFCpTnk', 'FBbyTrnHs', 'FCpHd', 'UScarf', 'UStole', 'UFcBndna', 'UAOPHdBnd', 'UAOPScrn', 'UBktht', 'UUBneCap', 'GRnHs', 'KRp', 'UJog', 'USwtpt', 'UTShorts', 'UAOsMrnhs', 'UTrkCap', 'UTumb', 'USSBl', 'UWECM', 'BRnHs', 'KHd', 'MPHs', 'MRnFs', 'UVarJac', 'FTt-', 'UDogtnk', 'UPtBndna', 'UAopCuCvr', 'UCanvas', 'UWCM', 'UWtrbtl', 'UNotebook'], sent);
  const fake = async (url, init) => {
    if (!url.endsWith('/api/token')) { const li = JSON.parse(init.body).line_items[0];
      if (li.sku.startsWith('UScarf') && li.print_type_id !== '23') { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ error: 'Invalid Print Type ID for This SKU' }), { status: 400 }); } }
    return base(url, init);
  };
  for (let i = 0; i < 24; i++) await runQikinkAutosetup(env, { fetchImpl: fake });
  assert.deepEqual((await qikinkStatus(env)).missing, []);
  const blanks = await blanksFor(env, {});
  assert.deepEqual(blanks.scarf, [{ id: 'black-55x55cm', label: 'Scarf · 55 cm', sku: 'UScarf-Wh-55x55cm', printTypeId: '23' }]);
  const scarfTries = sent.filter((b) => b.line_items[0].sku === 'UScarf-Wh-55x55cm').map((b) => b.line_items[0].print_type_id);
  assert.equal(new Set(scarfTries).size, scarfTries.length, 'no print type tried twice for the same SKU');
  const crop = sent.find((b) => b.line_items[0].sku === 'FCpTp-Bk-XS').line_items[0].designs[0];
  assert.equal(crop.placement_sku, 'fr'); assert.equal(crop.width_inches, '9'); assert.equal(crop.height_inches, '10.5');
  assert.equal(blanks['crop-top'].filter((b) => /-Bk-/.test(b.sku)).length, 6);
  assert.equal(blanks.beanie[0].sku, 'UUBneCap-OFw-Onesize'); assert.equal(blanks.beanie[0].label, 'Off-white beanie'); assert.equal(blanks.beanie[0].printTypeId, '3');
  /* bottomwear prints on the pocket only: the first pocket code the sandbox accepts is saved with every size */
  const jog = sent.find((b) => b.line_items[0].sku === 'UJog-Bk-S').line_items[0].designs[0];
  assert.equal(jog.placement_sku, 'lp'); assert.equal(jog.width_inches, '3.5'); assert.match(jog.design_link, /legpocket\.png$/);
  assert.equal(blanks.joggers.length, 5); assert.ok(blanks.joggers.every((b) => b.placementSku === 'lp'));
  assert.ok(!('placementSku' in blanks['crop-top'][0]), 'ordinary front and back prints carry no extra code');
  /* the engine lists a crop top for a tee design, printed on the front, no pocket badge */
  const p = productFromDesign({ id: 'auto-20261128-kafal-pako', product_type: 'oversized-tee', status: 'live', extras: 'pocket', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' }, blanks, { type: 'crop-top' });
  assert.equal(p.id, 'auto-20261128-kafal-pako--cr'); assert.equal(p.variants[0].design.placement, 'front'); assert.equal(p.variants[0].design.pocket, undefined);
  assert.equal(p.variants[0].design.widthIn, 9); assert.equal(p.pricePaise, PRODUCT_TYPES['crop-top'].pricePaise);
});

test('headband orders carry both panels Qikink requires (Front + Back)', async () => {
  const blanks = { headband: [{ id: 'black-na', label: 'Headband', sku: 'UAOPHdBnd-Wh-NA', printTypeId: '2' }] };
  const p = productFromDesign({ id: 'auto-20261128-kafal-pako', product_type: 'oversized-tee', status: 'live', extras: 'headband', print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' }, blanks, { type: 'headband' });
  const v = p.variants[0];
  const built = buildQikinkOrder({ orderId: 'RWS-AB12CD34', customer: { name: 'A B', email: 'a@b.co', phone: '9876543210' },
    ship: { line1: 'x', city: 'Almora', pin: '263601', state: 'Uttarakhand' }, lines: [{ id: p.id, variant: v.id, qty: 1, unitPaise: 34900 }] }, () => ({ sku: v.qikinkSku, design: v.design }));
  assert.deepEqual(built.body.line_items[0].designs.map((d) => d.placement_sku), ['fr', 'bk']);
  assert.ok(built.body.line_items[0].designs.every((d) => /headband\.png$/.test(d.design_link) && d.design_code.length <= 20));
  assert.equal(new Set(built.body.line_items[0].designs.map((d) => d.design_code)).size, 2);
});
