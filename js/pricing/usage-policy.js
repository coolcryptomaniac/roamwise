// @ts-check
/* Managed-compute policy for a perpetual RoamWise business.
   Core planning remains available without a paid model: the deterministic
   Smart Planner is unlimited and travellers may use their own provider key.
   A RoamWise-funded model is a separately metered convenience, because a
   one-time lifetime payment cannot safely promise unlimited third-party API
   spend forever. This module describes the contract; it does not reduce any
   existing tier feature or block the local/BYOK paths. */
(function(){
  /* Browser copy of worker/lib/tier-matrix.js (tests/tier-matrix.test.mjs keeps them identical).
     Every limit rises with price; Founder lifetime (first 1,000 members) = Elite. -1 = unlimited.
     managedAIRequests and premiumPdf are per month; basicAI, liveTravel and liveSearch are per day; nearbyPicks per week. */
  var POLICIES = {
    free:    { managedAIRequests:0,   basicAI:10, liveTravel:0,  liveSearch:0,  premiumPdf:0, nearbyPicks:1, matchLikes:10, matchPriority:1, matchRewinds:0, matchSeeLikes:0,  label:'Free' },
    plus:    { managedAIRequests:10,  basicAI:15, liveTravel:6,  liveSearch:2,  premiumPdf:10, nearbyPicks:2, matchLikes:25, matchPriority:3, matchRewinds:3, matchSeeLikes:5, label:'Plus' },
    pro:     { managedAIRequests:40,  basicAI:20, liveTravel:20, liveSearch:5,  premiumPdf:-1, nearbyPicks:3, matchLikes:50, matchPriority:5, matchRewinds:10, matchSeeLikes:20, label:'Pro' },
    elite:   { managedAIRequests:100, basicAI:30, liveTravel:50, liveSearch:10, premiumPdf:-1, nearbyPicks:4, matchLikes:100, matchPriority:10, matchRewinds:-1, matchSeeLikes:-1, label:'Elite' },
    founder: { managedAIRequests:100, basicAI:30, liveTravel:50, liveSearch:10, premiumPdf:-1, nearbyPicks:4, matchLikes:100, matchPriority:10, matchRewinds:-1, matchSeeLikes:-1, label:'Founder lifetime (Elite limits)' }
  };

  function policyFor(planId, tierId){
    var id = String(planId || '');
    if(id === 'founder') return POLICIES.founder;
    var tier = String(tierId || '').toLowerCase();
    return POLICIES[tier] || POLICIES.free;
  }

  function allowanceLabel(value, unit, period){
    if(value < 0) return 'Unlimited ' + unit;
    if(value === 0) return 'No included ' + unit;
    return value + ' ' + unit + ' / ' + (period || 'month');
  }

  function featureLabels(planId, tierId){
    var p = policyFor(planId, tierId);
    return [
      'Unlimited Smart Planner searches',
      'Unlimited AI with your own provider key',
      allowanceLabel(p.basicAI, 'included AI answers', 'day'),
      allowanceLabel(p.managedAIRequests, 'RoamWise-hosted AI enhancements'),
      allowanceLabel(p.liveTravel, 'live travel checks (traffic, drive times, nearby essentials)', 'day'),
      allowanceLabel(p.nearbyPicks, '"near you" picks by notification', 'week'),
      allowanceLabel(p.matchLikes, 'RoamWise Match collab likes', 'day'),
      allowanceLabel(p.matchPriority, 'priority likes', 'week'),
      allowanceLabel(p.liveSearch, 'live web searches', 'day'),
      allowanceLabel(p.premiumPdf, 'premium PDF exports')
    ];
  }

  function estimateMonthlyCost(planId, tierId, usage, rates){
    var p = policyFor(planId, tierId), u = usage || {}, r = rates || {};
    var hosted = Math.max(0, Math.min(Number(u.managedAIRequests)||0,
      p.managedAIRequests < 0 ? Number(u.managedAIRequests)||0 : p.managedAIRequests));
    var pdf = Math.max(0, Number(u.premiumPdf)||0);
    return hosted * Math.max(0, Number(r.managedAIRequestINR)||0)
      + pdf * Math.max(0, Number(r.premiumPdfINR)||0);
  }

  RWPricing.USAGE_POLICIES = POLICIES;
  RWPricing.usagePolicyFor = policyFor;
  RWPricing.usageFeatureLabels = featureLabels;
  RWPricing.estimateMonthlyVariableCost = estimateMonthlyCost;
})();
