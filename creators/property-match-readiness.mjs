/* Honest property-match readiness. Pure deterministic decisions, no network or deal side-effects.
   An open policy describes terms, not live inventory. A recommendation requires separately
   verified availability; the public match form does not currently have that evidence. */
const REQUIRED_SERVICES = Object.freeze({
  stories: ['stories'],
  standard: ['reel', 'stories'],
  feature: ['reel', 'stories', 'photos']
});
const serviceKeys = (values = []) => {
  const keys = new Set();
  for (const value of Array.isArray(values) ? values : []) {
    const s = String(value).toLowerCase();
    if (/\breels?\b/.test(s)) keys.add('reel');
    if (/\b(story|stories)\b/.test(s)) keys.add('stories');
    if (/\b(photos?|photography)\b/.test(s)) keys.add('photos');
  }
  return keys;
};
function validDay(s) {
  if (typeof s !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === s;
}
function endDay(s, nights) {
  return new Date(Date.parse(s + 'T00:00:00Z') + nights * 86400000).toISOString().slice(0,10);
}
export function propertyRecommendation({ policy = {}, creatorConsent, creatorAutopilot, creatorServices, fit, niche, distance, tripDistance, trip, nights, windowOk, asOf, availability } = {}) {
  const missing = [], conflicts = [];
  if (policy.status !== 'open') conflicts.push('Property has not opted in to hosted collaborations.');
  if (creatorConsent !== true || creatorAutopilot !== true) missing.push('Creator must explicitly opt in to matching.');
  if (!policy.freeStay || !(policy.freeStay.nights > 0) || !(policy.freeStay.maxPerMonth > 0)) conflicts.push('No hosted stay allowance is available.');
  if (policy.unconfirmed?.length) missing.push('Owner still needs to confirm some terms.');
  if (fit?.fit === 'no_fit') conflicts.push('Requested stay benefits or cash do not fit the offer.');
  else if (fit?.fit !== 'ready') missing.push('Confirm travel and stay terms first.');
  if (niche?.ok === false && niche.needs?.strict) conflicts.push('Creator does not match the property’s required niche.');
  const keys = serviceKeys(creatorServices);
  const absent = (REQUIRED_SERVICES[policy.package] || REQUIRED_SERVICES.standard).filter(x => !keys.has(x));
  if (absent.length) missing.push('Confirm deliverables: ' + absent.join(', ') + '.');
  const local = ['local','nearby'].includes(distance?.tier) ||
    ['local','nearby'].includes(tripDistance?.tier);
  if (!local) missing.push('Confirm location or a trip near this property.');
  const validTrip = validDay(trip?.from) && validDay(trip?.to) &&
    validDay(asOf) && trip.from >= asOf && Number.isInteger(nights) && nights >= 1 &&
    nights <= 30 && endDay(trip.from,nights) <= trip.to;
  if (!validTrip) missing.push('Choose a future check-in and checkout that fit the requested nights.');
  else if (windowOk !== true) conflicts.push('Chosen dates do not fit the owner’s stated restrictions.');
  // Availability is trusted only when explicitly verified against the exact property/date/nights.
  // Self-reported preferences, a static policy, or a calendar restriction check are insufficient.
  const live = validTrip && availability?.verified === true &&
    availability.propertyId === policy.propertyId &&
    availability.checkIn === trip.from && availability.nights === nights &&
    Number.isInteger(availability.roomsAvailable) && availability.roomsAvailable > 0 &&
    validDay(availability.checkedOn) && availability.checkedOn === asOf &&
    Number.isInteger(availability.remainingCreatorStays) && availability.remainingCreatorStays > 0;
  if (!live) missing.push('Property must verify live room availability and remaining creator-stay capacity.');
  const status = conflicts.length ? 'not_fit' : missing.length ? 'enquiry' : 'recommendation';
  return { status, conflicts, missing, canEnquire: conflicts.length === 0,
    label: status === 'recommendation' ? 'Verified fit · request approval' : status === 'enquiry' ? 'Enquiry only · not booked' : 'Does not fit',
    note: 'No stay, payment or collaboration is confirmed until both sides approve.' };
}

export function propertySetupChecklist({ town, niches, dealModes, hostedNights, autopilot, consent } = {}) {
  const missing = [];
  if (!String(town || '').trim()) missing.push('Provide the property town or location.');
  if (!Array.isArray(niches) || !niches.length) missing.push('Describe the creator content you want.');
  if (!Array.isArray(dealModes) || !dealModes.length) missing.push('Choose a collaboration type.');
  if (dealModes?.includes('barter') && !(hostedNights > 0)) missing.push('Enter the number of hosted nights you offer.');
  if (consent !== true) missing.push('Accept collaboration contact consent.');
  if (autopilot !== true) missing.push('Opt in to automatic shortlisting if you want it.');
  return { missing, next: ['Finish the property and manager verification.',
    'Confirm dates, room capacity and inclusions; add any restrictions.',
    'Agree deliverables and maximum cash (if any).',
    'Approve the exact brief before hosting.'],
    status: missing.length ? 'Complete your preferences' : 'Preferences ready for owner verification' };
}
