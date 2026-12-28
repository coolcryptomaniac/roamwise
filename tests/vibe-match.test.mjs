import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PERSONAS, QUESTIONS, AXES, profileFrom, personaFor, personaById, fairRating, validEntry, safetyBadge,
  matchCatalogue, outboundUrl, shareLink, shareText, whatsappLink
} from '../vibe/vibe-core.mjs';

const pick = letters => Object.fromEntries(QUESTIONS.map((q, i) => [q.id, letters[i]]));

test('every question has four options and only touches known axes', () => {
  assert.equal(QUESTIONS.length, 8);
  for (const q of QUESTIONS) {
    assert.equal(q.options.length, 4);
    for (const o of q.options) for (const k of Object.keys(o.d)) assert.ok(AXES.includes(k), q.id + ' uses ' + k);
  }
  assert.equal(new Set(PERSONAS.map(p => p.id)).size, PERSONAS.length);
});

test('profile stays in range and ignores tampered answers', () => {
  const p = profileFrom({ q1: 'zzz', q2: '<script>', nope: 'a' });
  for (const a of AXES) assert.equal(p[a], 5);
  const extreme = profileFrom(pick('cdacddbb'));
  for (const a of AXES) assert.ok(extreme[a] >= 0 && extreme[a] <= 10);
});

test('clear answer patterns land on the expected persona', () => {
  assert.equal(personaFor(profileFrom(pick('acdaaaaa'))).main.id, 'mountain-monk');
  assert.equal(personaFor(profileFrom(pick('dcbcccbc'))).main.id, 'trail-hunter');
  assert.equal(personaFor(profileFrom(pick('cdadddbb'))).main.id, 'party-nomad');
  assert.equal(personaFor(profileFrom(pick('ddddbbdd'))).main.id, 'comfort-explorer');
});

test('every persona is reachable from some combination of answers', () => {
  const seen = new Set();
  const L = ['a', 'b', 'c', 'd'];
  for (let n = 0; n < 4 ** 8; n += 7) {
    const ans = {}; let x = n;
    for (const q of QUESTIONS) { ans[q.id] = L[x % 4]; x = Math.floor(x / 4); }
    seen.add(personaFor(profileFrom(ans)).main.id);
  }
  assert.deepEqual([...seen].sort(), PERSONAS.map(p => p.id).sort());
});

test('fair rating pulls small review counts toward the prior', () => {
  const few = fairRating({ value: 5, count: 1 });
  const many = fairRating({ value: 4.7, count: 200 });
  assert.ok(many.score > few.score);
  assert.equal(fairRating({ value: 5, count: 0 }), null);
  assert.equal(fairRating(null), null);
  assert.ok(fairRating({ value: 99, count: 5 }).score <= 5);
});

test('catalogue hides samples unless previewing and drops unsafe entries', () => {
  const cat = JSON.parse(readFileSync(new URL('../vibe/catalog.json', import.meta.url)));
  assert.ok(Array.isArray(cat.entries));
  for (const e of cat.entries) assert.ok(validEntry(e), e.id + ' should be valid');
  const prof = profileFrom(pick('acdaaaaa')), per = personaFor(prof).main;
  assert.equal(matchCatalogue(prof, per, cat.entries).filter(m => m.e.sample).length, 0);
  const prev = matchCatalogue(prof, per, cat.entries, {}, true);
  assert.ok(prev.length >= 1);
  for (let i = 1; i < prev.length; i++) assert.ok(prev[i - 1].score >= prev[i].score);
  const bad = [{ type: 'trip', name: 'x', url: 'http://insecure', vibe: {} }, { type: 'bus', name: 'y', url: 'https://a.b', vibe: {} }, null];
  assert.equal(matchCatalogue(prof, per, bad).length, 0);
});

test('filters and safety badge behave', () => {
  const entries = [
    { type: 'trip', name: 'Cheap', url: 'https://a.in', priceFrom: 3000, place: 'Kumaon', vibe: { social: 8 }, safety: { registered: true, insured: true } },
    { type: 'trip', name: 'Dear', url: 'https://b.in', priceFrom: 30000, place: 'Spiti', vibe: { social: 8 }, safety: { registered: true } },
    { type: 'hostel', name: 'Bed', url: 'https://c.in', priceFrom: 700, place: 'Kumaon', vibe: {} }
  ];
  const prof = profileFrom({}), per = PERSONAS[0];
  assert.deepEqual(matchCatalogue(prof, per, entries, { type: 'trip', maxPrice: 5000 }).map(m => m.e.name), ['Cheap']);
  assert.deepEqual(matchCatalogue(prof, per, entries, { place: 'kumaon' }).map(m => m.e.name).sort(), ['Bed', 'Cheap']);
  assert.equal(safetyBadge(entries[0]), true); assert.equal(safetyBadge(entries[1]), false);
});

test('links are https-only, attributed, and never carry a bad referral code', () => {
  assert.match(outboundUrl('https://organiser.in/trip?x=1', 'trail-hunter'), /utm_source=roamwise.*utm_campaign=trail-hunter/);
  assert.equal(outboundUrl('javascript:alert(1)'), '');
  assert.equal(outboundUrl('http://plain.in'), '');
  assert.equal(shareLink('party-nomad', 'RWABCDEFGH'), 'https://roamwise.co.in/vibe/?p=party-nomad&ref=RWABCDEFGH');
  assert.equal(shareLink('not-real', '<x>'), 'https://roamwise.co.in/vibe/');
  const t = shareText(personaById('laptop-yogi'), 'https://roamwise.co.in/vibe/');
  assert.match(t, /Laptop Yogi/); assert.match(whatsappLink(t), /^https:\/\/wa\.me\/\?text=/);
});

test('real catalogue entries carry sources and never copied ratings or safety claims', () => {
  const cat = JSON.parse(readFileSync(new URL('../vibe/catalog.json', import.meta.url)));
  const real = cat.entries.filter(e => !e.sample);
  assert.ok(real.length >= 40);
  assert.equal(new Set(cat.entries.map(e => e.id)).size, cat.entries.length);
  for (const e of real) {
    assert.ok(validEntry(e), e.id);
    assert.equal(e.rating, undefined, e.id + ' must not copy a rating');
    assert.equal(e.safety, undefined, e.id + ' must not claim safety without proof');
    assert.match(e.sourceUrl, /^https:\/\//, e.id); assert.match(e.checked, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.doesNotMatch(e.url, /instagram\.com/, e.id);
    if (e.priceFrom != null) assert.ok(Number.isInteger(e.priceFrom) && e.priceFrom > 0, e.id);
  }
});
