/* Direct-booking partners for a village: RoamWise stays a guest can actually book or enquire with, found by
   straight-line distance from the village. Partner records carry a town ("zone") rather than coordinates,
   so a stay without its own lat/lon is placed at its town's point and every distance is shown as approximate
   ("~12 km from Almora"). Only stays the site already shows publicly are used (rwListingAll applies the same
   approval and readiness rules as the Stays page); nothing here creates or upgrades a partner. */
(function (root) {
  'use strict';
  /* Town points for partner zones not in RW_PLACE_OVERRIDES. Jim Corbett stays use Ramnagar, the gateway town. */
  var ZONES = { almora: [29.5971, 79.6591], manali: [32.2432, 77.1892], tirthanvalley: [31.64, 77.41], lansdowne: [29.8418, 78.6801], jimcorbett: [29.3946, 79.1265], corbett: [29.3946, 79.1265] };
  function key(s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); }
  function km(a, b, c, d) {
    var R = 6371, p = Math.PI / 180, x = Math.sin((c - a) * p / 2), y = Math.sin((d - b) * p / 2);
    return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * p) * Math.cos(c * p) * y * y));
  }
  function point(p, overrides) {
    var lat = Number(p.lat), lon = Number(p.lon != null ? p.lon : p.lng);
    if (isFinite(lat) && isFinite(lon) && (lat || lon)) return { la: lat, lo: lon, exact: true };
    var k = key(p.zone), o = overrides && overrides[k];
    if (o && isFinite(o.lat) && isFinite(o.lon)) return { la: o.lat, lo: o.lon, exact: false, z: p.zone };
    var z = ZONES[k]; return z ? { la: z[0], lo: z[1], exact: false, z: p.zone } : null;
  }
  /* "Ghildiyal Gaon, P.O. Bansi" is in Ghildiyal; "Milan Chowk" is not in Mila: whole leading words only. */
  function sameVillage(area, name) {
    var a = String(area || '').toLowerCase().split(',')[0].trim().split(/\s+/), n = String(name || '').toLowerCase().trim().split(/\s+/);
    return n.join('').length >= 4 && n.every(function (w, i) { return a[i] === w; });
  }
  function publicStays(G) {
    G = G || root;
    var list = typeof G.rwListingAll === 'function' ? G.rwListingAll() : (G.RW_PARTNERS || []).filter(function (p) { return p.verified === 'signed' && p.listingReady === true; });
    return (list || []).filter(function (p) { return p && p.id && p.name && (!p.cat || p.cat === 'stay'); });
  }
  /* near(village, {max, stays, overrides}) → [{p, km, exact, zone, here}] nearest first. */
  function near(v, opts) {
    opts = opts || {}; var max = opts.max || 35, out = [];
    (opts.stays || publicStays()).forEach(function (p) {
      var here = sameVillage(p.area, v.n), pt = point(p, opts.overrides || root.RW_PLACE_OVERRIDES);
      if (!pt && !here) return;
      var d = pt ? km(v.la, v.lo, pt.la, pt.lo) : 0;
      if (here || d <= max) out.push({ p: p, km: here ? 0 : Math.max(1, Math.round(d)), exact: !!(pt && pt.exact), zone: pt && pt.z, here: here });
    });
    return out.sort(function (a, b) { return a.km - b.km; }).slice(0, 6);
  }
  function tier(p, G) {
    var T = ((G || root).RW_PARTNER_TIERS || []).filter(function (x) { return x.id === p.verified; })[0];
    return T ? T.label : '';
  }
  function open(p, G) {
    G = G || root;
    if (typeof G.rwListOpen === 'function') { G.rwListOpen(p.id); return true; }
    if (typeof G.openListing === 'function') { G.openListing(); return true; }
    return false;
  }
  var api = { near: near, publicStays: publicStays, tier: tier, open: open, km: km, ZONES: ZONES };
  root.RWVillagePartners = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
