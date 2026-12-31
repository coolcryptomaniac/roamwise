import test from 'node:test';
import assert from 'node:assert/strict';
import { propertyRecommendation, propertySetupChecklist } from '../creators/property-match-readiness.mjs';

const fixture = () => ({
  policy: { propertyId: 'p_verified', status: 'open', package: 'standard',
    freeStay: { nights: 2, maxPerMonth: 2 }, unconfirmed: [] },
  creatorConsent: true, creatorAutopilot: true, creatorServices: ['reel','stories'],
  fit: { fit: 'ready' }, niche: { ok: true, needs: { strict: true } },
  distance: { tier: 'local' }, trip: { from:'2027-01-12', to:'2027-01-14' },
  nights: 2, windowOk: true, asOf: '2026-12-31',
  availability: { verified:true, propertyId:'p_verified', checkIn:'2027-01-12', nights:2,
    roomsAvailable:1, checkedOn:'2026-12-31', remainingCreatorStays:1 }
});
test('exact verified offer produces recommendation only, never acceptance', () => {
  const out = propertyRecommendation(fixture());
  assert.equal(out.status,'recommendation'); assert.equal(out.canEnquire,true);
  assert.match(out.note,/No stay, payment or collaboration is confirmed/);
});
test('public terms alone never imply live availability', () => {
  const f=fixture(); delete f.availability; f.policy.instantAccept=true;
  const out=propertyRecommendation(f);
  assert.equal(out.status,'enquiry'); assert.match(out.label,/not booked/);
  assert.ok(out.missing.some(x=>x.includes('live room availability')));
});
test('availability must match property, dates, capacity and day of verification', () => {
  for (const field of [{propertyId:'wrong'},{checkIn:'2027-01-13'},{nights:1},{roomsAvailable:0},{remainingCreatorStays:0},{checkedOn:'2026-12-30'},{verified:false}]) {
    const f=fixture(); Object.assign(f.availability,field);
    assert.equal(propertyRecommendation(f).status,'enquiry');
  }
});
test('closed or pending policy never recommends', () => {
  for (const status of ['closed','pending']) {const f=fixture();f.policy.status=status;assert.equal(propertyRecommendation(f).status,'not_fit');}
});
test('strict niche and unbridgeable budget block the enquiry', () => {
  const f=fixture(); f.niche.ok=false;f.fit.fit='no_fit';
  const r=propertyRecommendation(f);assert.equal(r.status,'not_fit');assert.equal(r.canEnquire,false);
  assert.equal(r.conflicts.length,2);
});
test('missing deliverables, owner terms, consent and location require enquiry only', () => {
  const f=fixture(); f.creatorConsent=false; f.creatorAutopilot=false;f.creatorServices=['reel'];
  f.policy.unconfirmed=['dates'];f.distance={tier:'unknown'};
  const o=propertyRecommendation(f);assert.equal(o.status,'enquiry');assert.equal(o.missing.length,4);
});
test('invalid dates fail closed and invalid nights or owner restrictions do not recommend', () => {
  for(const trip of [{from:'2027-02-30',to:'2027-03-04'},{from:'2026-12-29',to:'2027-01-04'},{from:'2027-01-12',to:'2027-01-13'}]) {
    const f=fixture();f.trip=trip;assert.equal(propertyRecommendation(f).status,'enquiry');
  }
  const f=fixture();f.windowOk=false;assert.equal(propertyRecommendation(f).status,'not_fit');
});
test('property setup checklist uses actual provided fields, not synthetic score', () => {
  const partial=propertySetupChecklist({town:'',niches:[],dealModes:['barter'],hostedNights:0,consent:false,autopilot:false});
  assert.equal(partial.missing.length,5);
  const ready=propertySetupChecklist({town:'Almora',niches:['food'],dealModes:['barter'],hostedNights:2,consent:true,autopilot:true});
  assert.equal(ready.status,'Preferences ready for owner verification');assert.equal(ready.missing.length,0);
  assert.ok(ready.next.some(x=>x.includes('room capacity')));
});
