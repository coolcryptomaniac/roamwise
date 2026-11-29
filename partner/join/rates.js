/* partner/join/rates.js — make a property bookable the moment it is approved (29 Nov 2026)
   - Rooms & rates card: room types, rooms, guests, nightly rate, "price to guests" or "net rate to RoamWise",
     meal plan, extra person, weekend rate; check-in/out times; a standard cancellation policy
   - State (needed for GST) and PIN; a free-text box for anything unique to the property
   - Field rules with live, friendly messages; only what is truly needed to go live is mandatory
   - Quiet human check (assets/forms/rw-human.js) and the optional voluntary contribution (rw-contribute.js)
   Chains window.rwJoinValidate / rwJoinExtra / rwJoinDone like extras.js. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var STATES = ['Uttarakhand', 'Himachal Pradesh', 'Jammu and Kashmir', 'Ladakh', 'Sikkim', 'West Bengal', 'Rajasthan', 'Goa', 'Kerala', 'Karnataka', 'Tamil Nadu', 'Maharashtra', 'Gujarat', 'Madhya Pradesh', 'Uttar Pradesh', 'Delhi', 'Punjab', 'Haryana', 'Chandigarh', 'Andhra Pradesh', 'Telangana', 'Odisha', 'Assam', 'Meghalaya', 'Arunachal Pradesh', 'Nagaland', 'Manipur', 'Mizoram', 'Tripura', 'Bihar', 'Jharkhand', 'Chhattisgarh', 'Puducherry', 'Andaman and Nicobar Islands', 'Lakshadweep', 'Dadra and Nagar Haveli and Daman and Diu', 'Outside India'];
  var MEALS = [['EP', 'Room only'], ['CP', 'With breakfast'], ['MAP', 'Breakfast + dinner'], ['AP', 'All meals']];
  var POLICIES = [['flexible', 'Flexible: free cancellation until 24 h before check-in'], ['moderate', 'Moderate: free until 5 days before, then 50%'], ['strict', 'Strict: 50% refund until 7 days before, then none'], ['nonrefundable', 'Non-refundable (lower price)']];
  var RULES = {
    propertyName: { req: true, re: /^(?!.*(https?:|www\.))[\p{L}\p{N} .,'&()\-/]{3,110}$/u, msg: 'Use the real property name (3–110 letters, no links).' },
    city: { req: true, re: /^[\p{L} .'\-]{2,70}$/u, msg: 'Town name in letters, like Almora.' },
    rwState: { req: true, re: /.+/, msg: 'Choose the state (needed for the GST invoice).' },
    rwPin: { re: /^[1-9][0-9]{5}$/, msg: 'PIN code has 6 digits and does not start with 0.' },
    website: { re: /^https:\/\/\S+\.\S+$/, msg: 'Paste a full link that starts with https://' },
    photoUrl: { re: /^https:\/\/\S+\.\S+$/, msg: 'Paste a full link that starts with https://' },
    videoUrl: { re: /^https:\/\/(www\.)?(youtube\.com|youtu\.be|instagram\.com|drive\.google\.com)\/\S+$/, msg: 'Use a YouTube, Instagram or Google Drive link.' },
    instagramUrl: { re: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?(\?.*)?$/, msg: 'Instagram profile link, like https://instagram.com/yourplace' },
    whatsappUrl: { re: /^https:\/\/(wa\.me\/\d{10,15}|api\.whatsapp\.com\/send\?phone=\d{10,15})\S*$/, msg: 'WhatsApp link like https://wa.me/919876543210' },
    ownerName: { req: true, re: /^[\p{L} .'\-]{2,100}$/u, msg: 'Your name in letters (2–100).' },
    phone: { req: true, test: function (v) { var d = v.replace(/[\s()\-]/g, ''); return /^(\+?91)?[6-9]\d{9}$/.test(d) || /^\+[1-9]\d{7,14}$/.test(d); }, msg: 'A 10-digit Indian mobile (starts with 6–9), or +country code for other countries.' },
    rwNotes: { re: /^[\s\S]{0,1500}$/, msg: 'Keep it under 1,500 characters.' }
  };
  function fieldOf(el) { return el.closest('.field') || el.parentNode; }
  function mark(el, msg) {
    var f = fieldOf(el), e = f.querySelector('.rwr-err');
    el.setAttribute('aria-invalid', msg ? 'true' : 'false'); el.classList.toggle('rwr-bad', !!msg);
    if (msg) { if (!e) { e = document.createElement('span'); e.className = 'rwr-err'; e.setAttribute('role', 'alert'); f.appendChild(e); } e.textContent = msg; } else if (e) e.remove();
  }
  function check(id) {
    var el = $(id), r = RULES[id]; if (!el || !r) return true;
    var v = (el.value || '').trim();
    if (!v) { if (r.req) { mark(el, 'Required.'); return false; } mark(el, ''); return true; }
    var ok = r.test ? r.test(v) : r.re.test(v); mark(el, ok ? '' : r.msg); return ok;
  }

  /* ---------- location + notes + human + contribution placeholders ---------- */
  var area = $('area');
  if (area && !$('rwState')) fieldOf(area).insertAdjacentHTML('afterend', '<div class="field"><label for="rwState">State <span class="req">*</span></label><select id="rwState"><option value="">Choose…</option>' + STATES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></div><div class="field"><label for="rwPin">PIN code</label><input id="rwPin" inputmode="numeric" maxlength="6" placeholder="263601"></div>');
  var cal = $('rwxCal');
  if (cal && !$('rwNotes')) cal.insertAdjacentHTML('afterend', '<div class="field full rwr-notes"><label for="rwNotes">Anything else guests or we should know? <span class="rwx-badge">Your words</span></label><textarea id="rwNotes" maxlength="1500" placeholder="Unique things not covered above: the walk to the property, parking, pets, generator hours, festivals you host, house rules, languages you speak…"></textarea><span class="helper">Optional. Shown on your listing after a quick check.</span></div>');
  var plans = $('rwxPlans');
  if (plans && !$('rwContrib')) plans.insertAdjacentHTML('afterend', '<div id="rwContrib"></div><div id="rwHuman"></div>');

  /* ---------- rooms & rates ---------- */
  var rc = $('roomCount'), sp = $('startPrice');
  if (rc) fieldOf(rc).hidden = true;
  if (sp) fieldOf(sp).hidden = true;
  var host = rc ? fieldOf(rc) : null;
  if (host && !$('rwRates')) host.insertAdjacentHTML('beforebegin', '<div class="full rwx-card rwr" id="rwRates"><div class="rwx-head"><span class="eyebrow">Rooms &amp; rates <span class="req">*</span></span><span class="rwx-badge">⚡ Bookable with Cashfree as soon as you are approved</span></div>'
    + '<p class="helper">Add each kind of room once. Give the price the way you already work: the price guests pay, or your net rate to RoamWise (we add our commission and tax on top). Prices are checked before going live and never shown as a guess.</p>'
    + '<div id="rwRateRows"></div><button type="button" class="btn secondary rwx-more" id="rwAddRate">+ Add another room type</button>'
    + '<div class="fields rwr-pol"><div class="field"><label for="rwCheckin">Check-in from</label><input id="rwCheckin" type="time" value="12:00"></div><div class="field"><label for="rwCheckout">Check-out by</label><input id="rwCheckout" type="time" value="11:00"></div>'
    + '<div class="field full"><label for="rwPolicy">Cancellation policy</label><select id="rwPolicy">' + POLICIES.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select><span class="helper">Shown to guests before they pay. Flexible gets the most bookings.</span></div>'
    + '<label class="tick full"><input type="checkbox" id="rwGstIncl" checked> My prices to guests already include GST (if I charge it)</label></div></div>');
  var n = 0;
  function row(d) {
    d = d || {}; var i = n++;
    var h = '<div class="rwr-row" data-i="' + i + '"><div class="fields">'
      + '<div class="field full"><label for="rrName' + i + '">Room type</label><input id="rrName' + i + '" maxlength="40" placeholder="e.g. Deluxe valley-view room" value="' + esc(d.name || '') + '"></div>'
      + '<div class="field"><label for="rrRooms' + i + '">How many rooms of this type</label><input id="rrRooms' + i + '" type="number" min="1" max="500" inputmode="numeric" value="' + esc(d.rooms || '') + '" placeholder="e.g. 3"></div>'
      + '<div class="field"><label for="rrGuests' + i + '">Guests per room</label><input id="rrGuests' + i + '" type="number" min="1" max="50" inputmode="numeric" value="' + esc(d.guests || 2) + '"></div>'
      + '<div class="field"><label for="rrPrice' + i + '">Price per night (₹)</label><input id="rrPrice' + i + '" type="number" min="300" max="500000" inputmode="numeric" value="' + esc(d.price || '') + '" placeholder="e.g. 2500"></div>'
      + '<div class="field"><label for="rrBasis' + i + '">This price is</label><select id="rrBasis' + i + '"><option value="sell">What guests pay</option><option value="net"' + (d.basis === 'net' ? ' selected' : '') + '>My net rate to RoamWise</option></select></div>'
      + '<div class="field"><label for="rrMeal' + i + '">Includes</label><select id="rrMeal' + i + '">' + MEALS.map(function (m) { return '<option value="' + m[0] + '"' + (d.meal === m[0] ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') + '</select></div>'
      + '<div class="field"><label for="rrExtra' + i + '">Extra person / night (₹)</label><input id="rrExtra' + i + '" type="number" min="0" max="50000" inputmode="numeric" value="' + esc(d.extra || '') + '" placeholder="optional"></div>'
      + '<div class="field"><label for="rrWeekend' + i + '">Weekend price (₹)</label><input id="rrWeekend' + i + '" type="number" min="300" max="500000" inputmode="numeric" value="' + esc(d.weekend || '') + '" placeholder="optional"></div>'
      + '</div><p class="rwr-calc" id="rrCalc' + i + '"></p>' + (i ? '<button type="button" class="rwr-del" aria-label="Remove this room type">Remove</button>' : '') + '</div>';
    $('rwRateRows').insertAdjacentHTML('beforeend', h);
    var el = document.querySelector('.rwr-row[data-i="' + i + '"]');
    el.addEventListener('input', sync); el.addEventListener('change', sync);
    var del = el.querySelector('.rwr-del'); if (del) del.onclick = function () { el.remove(); sync(); };
  }
  function rows() {
    return Array.prototype.map.call(document.querySelectorAll('.rwr-row'), function (el) {
      var i = el.dataset.i, g = function (k) { return ($('rr' + k + i) || {}).value || ''; };
      return { i: i, name: g('Name').trim(), rooms: Math.round(+g('Rooms') || 0), guests: Math.round(+g('Guests') || 0), price: Math.round(+g('Price') || 0), basis: g('Basis'), meal: g('Meal'), extra: Math.round(+g('Extra') || 0), weekend: Math.round(+g('Weekend') || 0) };
    });
  }
  /* What a guest would pay for a "net" price: commission is a share of the selling price (7% Free, 5% paid). */
  function pct() { var p = document.querySelector('input[name="rwxPlan"]:checked'); return p && p.value !== 'free' ? 5 : 7; }
  function sync() {
    var rs = rows(), total = 0, min = 0;
    rs.forEach(function (r) {
      total += r.rooms || 0;
      var sell = r.basis === 'net' && r.price ? Math.ceil(r.price / (1 - pct() / 100)) : r.price;
      if (sell && (!min || sell < min)) min = sell;
      var c = $('rrCalc' + r.i);
      if (c) c.textContent = r.price ? (r.basis === 'net' ? 'Guests see about ₹' + sell.toLocaleString('en-IN') + ' a night; you receive ₹' + r.price.toLocaleString('en-IN') + '.' : 'You receive about ₹' + Math.floor(r.price * (1 - pct() / 100)).toLocaleString('en-IN') + ' a night after the ' + pct() + '% commission.') : '';
    });
    if (rc) rc.value = total || ''; if (sp) sp.value = min || '';
    try { rc.dispatchEvent(new Event('change')); } catch (e) { /* plan calculator listens */ }
  }
  if ($('rwRateRows')) { row(); $('rwAddRate').onclick = function () { row(); }; }
  document.addEventListener('change', function (e) { if (e.target && e.target.name === 'rwxPlan') sync(); });
  function rateError() {
    var rs = rows();
    if (!rs.length) return ['rwAddRate', 'Add at least one room type with a nightly rate.'];
    for (var k = 0; k < rs.length; k++) {
      var r = rs[k], fail = function (key, m) { var el = $('rr' + key + r.i); mark(el, m); return ['rr' + key + r.i, m]; };
      if (r.name.length < 2) return fail('Name', 'Name this room type, like "Deluxe room".');
      if (!(r.rooms >= 1 && r.rooms <= 500)) return fail('Rooms', 'How many rooms of this type (1–500)?');
      if (!(r.guests >= 1 && r.guests <= 50)) return fail('Guests', 'Guests per room (1–50).');
      if (!(r.price >= 300 && r.price <= 500000)) return fail('Price', 'Nightly price between ₹300 and ₹5,00,000.');
      if (r.weekend && !(r.weekend >= 300 && r.weekend <= 500000)) return fail('Weekend', 'Weekend price between ₹300 and ₹5,00,000, or leave it empty.');
      ['Name', 'Rooms', 'Guests', 'Price', 'Weekend'].forEach(function (key) { var el = $('rr' + key + r.i); if (el) mark(el, ''); });
    }
    return '';
  }

  /* ---------- live checks ---------- */
  Object.keys(RULES).forEach(function (id) { var el = $(id); if (el) { el.addEventListener('blur', function () { check(id); }); el.addEventListener('input', function () { if (el.classList.contains('rwr-bad')) check(id); }); } });
  ['propertyName', 'city', 'rwState', 'ownerName', 'phone'].forEach(function (id) { var lab = document.querySelector('label[for="' + id + '"]'); if (lab && !lab.querySelector('.req')) lab.insertAdjacentHTML('beforeend', ' <span class="req">*</span>'); });

  var humanPass = null, humanP = null;
  var prevValidate = window.rwJoinValidate, prevExtra = window.rwJoinExtra, prevDone = window.rwJoinDone;
  window.rwJoinValidate = function (step) {
    var ids = step === 0 ? ['propertyName', 'city', 'rwState', 'rwPin', 'website'] : step === 1 ? ['photoUrl', 'videoUrl', 'instagramUrl', 'whatsappUrl', 'rwNotes'] : step === 2 ? ['ownerName', 'phone'] : [];
    for (var k = 0; k < ids.length; k++) if (!check(ids[k])) { $(ids[k]).focus(); return fieldOf($(ids[k])).querySelector('.rwr-err').textContent.replace(/^Required\.$/, 'Please fill in the highlighted field.'); }
    if (step === 1) {
      var re = rateError(); if (re) { var f = $(re[0]); if (f) f.focus(); return re[1]; }
      var photos = (window.rwxMediaCount ? window.rwxMediaCount() : 0) + (($('photoUrl') || {}).value ? 1 : 0) + ((($('rwxDrive') || {}).value || '').trim() ? 1 : 0);
      if (!photos) { var p = $('rwxPhotoPick'); if (p) p.closest('.rwx-card').scrollIntoView({ behavior: 'smooth', block: 'center' }); return 'Add at least one real photo (upload, photo link or Drive folder). Guests book what they can see.'; }
    }
    var msg = prevValidate ? prevValidate(step) : ''; if (msg) return msg;
    if (step === 2) {
      if (window.RWContribute) { var cm = RWContribute.problem(); if (cm) return cm; }
      if (window.RWHuman && !humanP) humanP = RWHuman.pass().then(function (t) { humanPass = t; return t; }).catch(function () { humanP = null; return null; });
    }
    return '';
  };
  window.rwJoinExtra = function (doc) {
    if (prevExtra) prevExtra(doc);
    var st = ($('rwState') || {}).value || '', pin = (($('rwPin') || {}).value || '').trim(), notes = (($('rwNotes') || {}).value || '').trim();
    if (st) { doc.state = st; doc.country = st === 'Outside India' ? doc.country : 'India'; }
    if (/^[1-9][0-9]{5}$/.test(pin)) doc.pin = pin;
    if (notes) doc.ownerNotes = notes.slice(0, 1500);
    doc.rateCard = rows().filter(function (r) { return r.name && r.price; }).map(function (r) { var o = { name: r.name, rooms: r.rooms, guests: r.guests, price: r.price, basis: r.basis === 'net' ? 'net' : 'sell', meal: r.meal }; if (r.extra) o.extra = r.extra; if (r.weekend) o.weekend = r.weekend; return o; });
    doc.stayPolicy = { checkin: ($('rwCheckin') || {}).value || '12:00', checkout: ($('rwCheckout') || {}).value || '11:00', cancellation: ($('rwPolicy') || {}).value || 'flexible', gstIncluded: !!($('rwGstIncl') || {}).checked };
    if (humanPass) doc.captchaPass = humanPass;
    if (window.RWContribute && RWContribute.amount()) doc.contributionIntent = RWContribute.amount();
  };
  window.rwJoinDone = function () {
    var go = function () { if (prevDone) prevDone(); };
    var u = window.firebase && firebase.auth && firebase.auth().currentUser;
    /* If the quiet check finished after saving, attach it now so the go-live check can see it. */
    var attach = humanPass || !humanP || !u ? Promise.resolve() : humanP.then(function (t) { if (t && window.db) return db.collection('partners').doc(u.uid).set({ captchaPass: t }, { merge: true }); }).catch(function () {});
    attach.then(function () {
      if (window.RWContribute && RWContribute.amount()) {
        var d = $('done'), x = document.createElement('div'); x.className = 'rwc'; x.style.marginTop = '12px';
        x.innerHTML = '<p>Thank you for offering a voluntary contribution.</p>' + RWContribute.button({ name: ($('ownerName') || {}).value, email: u && u.email, phone: ($('phone') || {}).value });
        d.insertBefore(x, $('doneEmail'));
      }
      go();
    });
  };
  if (window.RWContribute) { RWContribute.mount($('rwContrib'), { from: 'property' }); RWContribute.returned($('done') && $('done').parentNode); }
  if (window.RWHuman) RWHuman.mount($('rwHuman'));
})();
