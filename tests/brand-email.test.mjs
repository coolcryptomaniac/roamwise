import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, render, brandEmail, brandWrap, brandFromText, isBranded, BRAND } from '../worker/lib/brand-email.js';
import { partnerEmail } from '../worker/lib/partner-email.js';
import { brandedMail } from '../worker/relationship-crm/core.mjs';

const base = { subject: 'S', headline: 'H', greeting: 'Hi A,', intro: 'Intro <b>x</b>', why: ['a'], steps: ['b'], ask: 'ask',
  reference: 'RW-1', offer: 'o', cta: { label: 'Go', url: 'https://roamwise.co.in' }, unsubUrl: 'https://roamwise.co.in/u', action: 'do it', facts: { Day: '10 Dec' } };

test('all 7 templates render branded, escaped, signed', () => {
  assert.equal(Object.keys(TEMPLATES).length, 7);
  for (const name of Object.keys(TEMPLATES)) {
    const html = render(name, base);
    assert.ok(isBranded(html), name);
    assert.ok(html.includes(BRAND.navy) && html.includes(BRAND.crimson), name);
    assert.ok(html.includes('Intro &lt;b&gt;x&lt;/b&gt;'), name + ' escapes text');
    assert.ok(html.includes('Mohit Pandey'), name + ' signed');
  }
});

test('red accent is reserved for alerts', () => {
  assert.ok(render('alert', base).includes(`background:${BRAND.red}`));
  for (const n of ['partner_outreach', 'partner_welcome', 'investor', 'booking_confirmation', 'promotion', 'team_hr'])
    assert.ok(!render(n, base).includes(BRAND.red), n);
});

test('missing required fields throw', () => {
  assert.throws(() => render('investor', { subject: 'x' }), /missing/);
  assert.throws(() => render('nope', {}), /Unknown/);
});

test('promotion carries an unsubscribe link', () => {
  assert.ok(render('promotion', base).includes('https://roamwise.co.in/u'));
});

test('brandWrap wraps legacy mail once and leaves branded mail alone', () => {
  const legacy = '<!doctype html><html><body style="background:#f4efe6"><p>Order shipped</p></body></html>';
  const w = brandWrap(legacy, { subject: 'Your order shipped' });
  assert.ok(isBranded(w) && w.includes('Order shipped') && !w.includes('<!doctype html><html><body style="background:#f4efe6">'));
  assert.equal(brandWrap(w, { subject: 'x' }), w);
  assert.ok(brandWrap('<p>x</p>', { subject: 'Payment failed' }).includes(`background:${BRAND.red}`));
  assert.equal(brandWrap('', {}), '');
});

test('migrated builders use the brand shell', () => {
  const p = partnerEmail({ kind: 'match', name: 'Asha K', propertyName: 'Binsar House', unsubUrl: 'https://x/u' });
  assert.ok(isBranded(p.html) && p.html.includes('Binsar House'));
  const c = brandedMail('Happy birthday', 'Dear A,\n\nWarm wishes', 'https://x/u');
  assert.ok(isBranded(c.html) && c.html.includes('Warm wishes'));
  assert.ok(isBranded(brandFromText('S', 'a\n\nb')));
  assert.ok(isBranded(brandEmail({ subject: 's' })));
});
