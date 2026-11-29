/* RoamWise plan limits: ONE table for every premium feature that has a usage limit, ordered by price.
   Rule (founder decision, 29 Nov 2026): the higher the plan, the more of everything; Elite gets the most;
   Free and the cheapest plan get the least; the first 1,000 Founder lifetime members get Elite limits.
   -1 = unlimited, 0 = not included. Days reset 00:00 UTC (05:30 IST); months on the 1st (UTC).
   Every paid outside provider ALSO has an app-wide cap below its free allowance (metered-services.js,
   spend-governor.js), so bigger plans can never create a bill RoamWise did not plan for.
   The browser copy lives in js/pricing/usage-policy.js; tests/tier-matrix.test.mjs keeps them identical
   and checks that every limit rises with price. */
export const TIER_ORDER = Object.freeze(['free', 'plus', 'pro', 'elite']);
export const MONTHLY_PRICE_INR = Object.freeze({ free: 0, plus: 99, pro: 299, elite: 499 });
export const FOUNDER_MATCHES = 'elite';

export const LIMITS = Object.freeze({
  // RoamWise-hosted premium AI answers (paid models, spend-governed).
  managedAI:  { unit: 'month', label: 'Premium AI answers (RoamWise-hosted)', free: 0, plus: 10, pro: 40, elite: 100 },
  // Included AI answers on Cloudflare Workers AI (shared free pool; verified account needed).
  basicAI:    { unit: 'day', label: 'Included AI answers', free: 10, plus: 15, pro: 20, elite: 30 },
  // TomTom: live traffic, drive time with live delay, nearby essentials (one shared allowance).
  liveTravel: { unit: 'day', label: 'Live travel checks (traffic, drive times, nearby essentials)', free: 0, plus: 6, pro: 20, elite: 50 },
  // Brave live web search for questions RoamWise's own sources cannot answer.
  liveSearch: { unit: 'day', label: 'Live web searches', free: 0, plus: 2, pro: 5, elite: 10 },
  // Premium PDF trip exports.
  premiumPdf: { unit: 'month', label: 'Premium PDF exports', free: 0, plus: 10, pro: -1, elite: -1 },
  // "Near you" push picks (villages, itineraries, partner stays, shop and offers) for people who switch on
  // Suggestions near me. Push is free (FCM); paid plans' picks also carry a live drive time (TomTom, from liveTravel).
  nearbyPicks: { unit: 'week', label: 'Personal "near you" picks by notification', free: 1, plus: 2, pro: 3, elite: 4 },
  // RoamWise Match (creator <-> property swipe deck, worker/handlers/match-swipe.js). Free to run (Firestore + D1),
  // so the limits are about quality: scarce likes keep every like meaningful, like Tinder / CoffeeSpace.
  matchLikes: { unit: 'day', label: 'RoamWise Match collab likes', free: 10, plus: 25, pro: 50, elite: 100 },
  matchPriority: { unit: 'week', label: 'Priority likes (pinned to the top, with a notification)', free: 1, plus: 3, pro: 5, elite: 10 },
  matchRewinds: { unit: 'day', label: 'Rewinds (undo a pass)', free: 0, plus: 3, pro: 10, elite: -1 },
  matchSeeLikes: { unit: 'day', label: '"Liked you" revealed first in your deck', free: 0, plus: 5, pro: 20, elite: -1 },
});

/* limit('liveTravel', 'founder') -> Elite's number. Unknown tiers get Free. */
export function limit(feature, tier){
  const row = LIMITS[feature]; if(!row) return 0;
  const t = tier === 'founder' ? FOUNDER_MATCHES : (TIER_ORDER.includes(tier) ? tier : 'free');
  return row[t];
}
