/* partner/join/extras.js — stay-partner form upgrades (29 Nov 2026)
   - Plan choice before the MOU (Partner Free 7% / Desk / Annual / 3 Year at 5%), paid via Cashfree after saving
   - Photo (≤ 5 MB each, up to 40) and video (≤ 200 MB each, up to 3) uploads, or a Google Drive / YouTube link
   - Bank account + IFSC + account type + UPI, sent only to the Worker's payout vault (never Firestore)
   - Calendar links from other booking sites, so guests can book instantly without a call
   - "Why this helps" tips and highlights on the fields that matter most
   Hooks into the page through window.rwJoinValidate / rwJoinDraftExtra / rwJoinExtra / rwJoinDone (chained). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var API = ((window.RW_CONFIG && window.RW_CONFIG.workerUrl) || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var inr = function (n) { return '₹' + Math.round(n).toLocaleString('en-IN'); };
  var MB = 1024 * 1024;
  var LIM = { photoMB: 5, photos: 40, videoMB: 200, videos: 3, partMB: 10 };
  var PLANS = [
    { id: 'free', label: 'Partner Free', inr: 0, per: '', pct: 7, perks: ['Listed on RoamWise, the map and Ailon Tusk', 'Instant booking with calendar sync', 'Paid after each guest checks in'] },
    { id: 'desk', label: 'Partner Desk', inr: 249, per: 'per month', months: 1, pct: 5, perks: ['5% commission instead of 7%', 'Priority review and go-live', 'Priority WhatsApp support'] },
    { id: 'annual', label: 'Partner Annual', inr: 2499, per: 'per year', months: 12, pct: 5, best: true, perks: ['5% commission for 12 months', 'Two months free vs Desk', 'Priority review and support'] },
    { id: 'three_year', label: 'Partner 3 Year', inr: 5999, per: 'once, 3 years', months: 36, pct: 5, perks: ['5% commission for 36 months', 'Lowest cost per month', 'Priority review and support'] }
  ];
  var state = { plan: 'free', photos: [], videos: [], monthly: 0 };
  try { var saved = JSON.parse(sessionStorage.getItem('rwxDraft') || '{}'); if (saved.plan) state.plan = saved.plan; } catch (e) { /* fresh form */ }
  var q = new URLSearchParams(location.search);
  if (q.get('renew') && PLANS.some(function (p) { return p.id === q.get('renew'); })) state.plan = q.get('renew');

  /* ---------------- tips and highlights ---------------- */
  var TIPS = {
    propertyName: 'Use the same name guests see on Google Maps, so they trust it is the same place.',
    city: 'Guests search by town. The right town puts you in the right search results and in Ailon Tusk’s suggestions.',
    roomCount: 'With a room count we can sell more than one room at once for groups and weddings.',
    startPrice: 'Listings with a real price can be booked instantly. Without one, guests wait for a quote and many give up.',
    hook: 'This becomes the first line of your listing. Say what guests cannot get elsewhere: the view, home food, a walk.',
    rwxPhotoPick: 'Real, bright photos are the biggest reason guests book. Add rooms, bathroom, view, food and the way in. 8 or more is ideal.',
    rwxVideoPick: 'A 30–60 second walkthrough answers guests’ questions before they ask, and is great for Reels.',
    rwxDrive: 'Big albums are easier as one shared folder. Set it to “Anyone with the link can view”.',
    phone: 'Booking alerts and the one-tap confirm link come to this WhatsApp, so keep it the number you check most.',
    gstin: 'With a verified GSTIN, business travellers can claim GST and you can switch on instant booking sooner.',
    payoutAccount: 'Your share is paid here automatically after check-in. A wrong digit delays your money, so check twice.',
    payoutIfsc: 'We show the bank name as you type, so you know the IFSC is right.',
    payoutUpi: 'UPI makes small payouts land in seconds.',
    mouSign: 'Your typed name is your signature. The date, RoamWise’s seal and the founder’s countersignature are added automatically.',
    rwxCalUrl0: 'Connect your calendars and guests can book instantly: no calls, no double bookings, no confirming by hand.'
  };
  function showTip(id, el) {
    var t = TIPS[id]; if (!t) return;
    var box = $('rwxTip');
    if (box && getComputedStyle(box.parentNode).display !== 'none') {
      box.classList.remove('rwx-pop'); void box.offsetWidth; box.classList.add('rwx-pop');
      box.innerHTML = '<b>Why this helps</b><span>' + esc(t) + '</span>';
    } else if (el) {
      var f = el.closest('.field') || el.parentNode, x = f.querySelector('.rwx-inline-tip');
      document.querySelectorAll('.rwx-inline-tip').forEach(function (n) { if (n !== x) n.remove(); });
      if (!x) { x = document.createElement('div'); x.className = 'rwx-inline-tip'; f.appendChild(x); }
      x.textContent = t;
    }
  }
  document.addEventListener('focusin', function (e) { var id = e.target && e.target.id; if (id) showTip(id, e.target); });
  var BADGES = { startPrice: '⚡ Instant booking', hook: '★ First thing guests read', photoUrl: '', gstin: '⚡ Faster go-live', phone: '🔔 Booking alerts' };
  Object.keys(BADGES).forEach(function (id) {
    var el = $(id), lab = el && document.querySelector('label[for="' + id + '"]');
    if (lab && BADGES[id]) lab.insertAdjacentHTML('beforeend', ' <span class="rwx-badge">' + BADGES[id] + '</span>');
  });

  /* ---------------- media ---------------- */
  function mediaBox() {
    var box = $('rwxMedia'); if (!box) return;
    box.innerHTML = '<div class="rwx-card">'
      + '<div class="rwx-head"><span class="eyebrow">Photos &amp; videos</span><span class="rwx-badge">★ Most important for bookings</span></div>'
      + '<p class="helper">Photos: JPG, PNG or WebP, up to ' + LIM.photoMB + ' MB each, up to ' + LIM.photos + '. Videos: MP4 or MOV, up to ' + LIM.videoMB + ' MB each, up to ' + LIM.videos + '. They upload securely as soon as your application is saved.</p>'
      + '<div class="rwx-pickers"><label class="rwx-pick" for="rwxPhotoPick"><span>📷</span><b>Add photos</b><small id="rwxPhotoCount">0 / ' + LIM.photos + '</small></label><input id="rwxPhotoPick" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>'
      + '<label class="rwx-pick" for="rwxVideoPick"><span>🎬</span><b>Add videos</b><small id="rwxVideoCount">0 / ' + LIM.videos + '</small></label><input id="rwxVideoPick" type="file" accept="video/mp4,video/quicktime,video/webm" multiple hidden></div>'
      + '<div class="rwx-grid" id="rwxGrid"></div><p class="status bad" id="rwxMediaMsg" role="alert"></p>'
      + '<details class="rwx-how"><summary>Prefer a link? Share a Google Drive folder, Google Photos album or YouTube video</summary>'
      + '<div class="field"><label for="rwxDrive">Folder, album or video link</label><input id="rwxDrive" type="url" inputmode="url" maxlength="500" placeholder="https://drive.google.com/drive/folders/…"></div>'
      + '<ol><li><b>Google Drive:</b> put the photos in one folder → tap ⋮ (or right-click) → <i>Share</i> → under <i>General access</i> choose <i>Anyone with the link</i> → <i>Viewer</i> → <i>Copy link</i>.</li>'
      + '<li><b>Google Photos:</b> make an album → <i>Share</i> → <i>Create link</i> → copy.</li>'
      + '<li><b>YouTube:</b> upload as <i>Unlisted</i> (or Public) → <i>Share</i> → copy the link.</li>'
      + '<li>Please share only photos and videos you took or have permission to use.</li></ol></details></div>';
    $('rwxPhotoPick').addEventListener('change', function (e) { addFiles(e.target.files, 'photo'); e.target.value = ''; });
    $('rwxVideoPick').addEventListener('change', function (e) { addFiles(e.target.files, 'video'); e.target.value = ''; });
    try { var d = JSON.parse(sessionStorage.getItem('rwxDraft') || '{}'); if (d.drive) $('rwxDrive').value = d.drive; } catch (e) { /* none */ }
  }
  function addFiles(list, kind) {
    var msgs = [], arr = kind === 'photo' ? state.photos : state.videos, max = kind === 'photo' ? LIM.photos : LIM.videos, cap = (kind === 'photo' ? LIM.photoMB : LIM.videoMB) * MB;
    Array.prototype.forEach.call(list || [], function (f) {
      if (arr.length >= max) { msgs.push('You can add up to ' + max + ' ' + kind + 's.'); return; }
      var okType = kind === 'photo' ? /^image\/(jpeg|png|webp)$/.test(f.type) : /^video\/(mp4|quicktime|webm)$/.test(f.type);
      if (!okType) { msgs.push(f.name + ': ' + (kind === 'photo' ? 'use JPG, PNG or WebP.' : 'use MP4, MOV or WebM.')); return; }
      if (f.size > cap) { msgs.push(f.name + ' is ' + (f.size / MB).toFixed(1) + ' MB; the limit is ' + cap / MB + ' MB.' + (kind === 'video' ? ' Share longer videos as a YouTube or Drive link.' : '')); return; }
      arr.push({ file: f, url: URL.createObjectURL(f), status: 'ready', pct: 0 });
    });
    $('rwxMediaMsg').textContent = msgs.slice(0, 3).join(' ');
    renderGrid();
  }
  function renderGrid() {
    var g = $('rwxGrid'); if (!g) return;
    var all = state.photos.map(function (x, i) { return { x: x, i: i, k: 'photo' }; }).concat(state.videos.map(function (x, i) { return { x: x, i: i, k: 'video' }; }));
    g.innerHTML = all.map(function (a) {
      var m = a.k === 'photo' ? '<img src="' + a.x.url + '" alt="">' : '<video src="' + a.x.url + '" muted preload="metadata"></video><span class="rwx-play">▶</span>';
      var st = a.x.status === 'done' ? '<span class="rwx-ok">✓</span>' : a.x.status === 'up' ? '<span class="rwx-bar"><i style="width:' + a.x.pct + '%"></i></span>' : a.x.status === 'fail' ? '<span class="rwx-fail">retry</span>' : '';
      return '<figure class="rwx-thumb">' + m + st + (a.x.status === 'ready' || a.x.status === 'fail' ? '<button type="button" aria-label="Remove" data-k="' + a.k + '" data-i="' + a.i + '">×</button>' : '') + '</figure>';
    }).join('');
    g.querySelectorAll('button[data-k]').forEach(function (b) { b.onclick = function () { var arr = b.dataset.k === 'photo' ? state.photos : state.videos; URL.revokeObjectURL(arr[+b.dataset.i].url); arr.splice(+b.dataset.i, 1); renderGrid(); }; });
    $('rwxPhotoCount').textContent = state.photos.length + ' / ' + LIM.photos;
    $('rwxVideoCount').textContent = state.videos.length + ' / ' + LIM.videos;
  }
  /* Photos are resized to 1920 px WebP before upload: sharp on any screen, a fraction of the data on hill networks. */
  function shrink(file) {
    if (!window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file).then(function (bmp) {
      var s = Math.min(1, 1920 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) { c.toBlob(function (b) { res(b && b.size < file.size ? b : file); }, 'image/webp', 0.84); });
    }).catch(function () { return file; });
  }

  /* ---------------- calendars (instant booking) ---------------- */
  var SITES = ['Airbnb', 'Booking.com', 'Agoda', 'MakeMyTrip / Goibibo', 'Expedia / Vrbo', 'Google Calendar', 'Hostelworld', 'Own website', 'Other'];
  function calBox() {
    var box = $('rwxCal'); if (!box) return;
    var rows = '';
    for (var i = 0; i < 10; i++) rows += '<div class="rwx-calrow"' + (i > 1 ? ' hidden' : '') + '><select id="rwxCalSite' + i + '" aria-label="Site">' + SITES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select><input id="rwxCalUrl' + i + '" type="url" inputmode="url" maxlength="600" placeholder="Calendar (iCal) link, ends in .ics or contains ical"><input id="rwxCalUnits' + i + '" type="number" min="1" max="200" value="1" aria-label="Rooms this calendar covers" title="Rooms this calendar covers"></div>';
    var CMS = ['STAAH', 'eZee Centrix / Absolute', 'AxisRooms', 'Stayflexi', 'RateGain', 'Djubo', 'Hotelogix', 'Cloudbeds', 'SiteMinder', 'Other'];
    var rc = Number(($('roomCount') || {}).value || 0) || '';
    box.innerHTML = '<div class="rwx-card rwx-srccard"><span class="eyebrow">Bookings</span><h3 class="rwx-srch">How do you take bookings today?</h3>'
      + '<p class="helper">Pick the closest. RoamWise then keeps your rooms in sync so a room is never sold twice.</p>'
      + '<div class="rwx-src" role="radiogroup" aria-label="How you take bookings">'
      + '<label><input type="radio" name="rwxSrc" value="sites" checked> <b>On Airbnb, Booking.com or other sites</b><small>Paste their calendar links. Instant booking, no calls.</small></label>'
      + '<label><input type="radio" name="rwxSrc" value="cm"> <b>With a channel manager or hotel software</b><small>STAAH, eZee, AxisRooms, Stayflexi, RateGain and others.</small></label>'
      + '<label><input type="radio" name="rwxSrc" value="none"> <b>Phone, WhatsApp or a register</b><small>No software needed. Use the free RoamWise calendar.</small></label></div>'
      + '<div id="rwxSrcCm" class="rwx-srcpane" hidden><label>Your channel manager<select id="rwxCm">' + CMS.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></label>'
      + '<input id="rwxCmOther" maxlength="40" placeholder="Name of your software" hidden>'
      + '<label>Rooms a night RoamWise can sell (allotment)<input id="rwxCmRooms" type="number" min="1" max="500" inputmode="numeric" value="' + (rc ? Math.min(rc, 2) : '') + '"></label>'
      + '<p class="helper">In your channel manager, keep these rooms aside for RoamWise, the same way you set an allotment for any other channel. RoamWise sells only within it, and you get each booking on WhatsApp and email at once. We are asking the most-used channel managers to connect RoamWise directly; telling us yours puts it higher on that list, and we will tell you as soon as live sync is ready.</p></div>'
      + '<div id="rwxSrcNone" class="rwx-srcpane" hidden><label>How many rooms (or beds you rent separately) do you have?<input id="rwxOwnRooms" type="number" min="1" max="500" inputmode="numeric" value="' + rc + '"></label>'
      + '<p class="helper">RoamWise keeps a simple calendar for you. When a room is booked by phone or walk-in, block those dates in a few taps at <b>roamwise.co.in/partner/calendar</b>. Every RoamWise booking blocks the dates by itself. If you join Airbnb or Booking.com later, add their calendar links there.</p></div></div>'
      + '<details class="rwx-card rwx-calcard" id="rwxSrcSites" open><summary><span class="eyebrow">Recommended</span> Instant booking: connect the calendars of the sites you are already on <span class="rwx-badge">⚡ No calls needed</span></summary>'
      + '<p class="helper">When a guest picks dates, RoamWise checks these calendars live. If every one shows the room free, the booking is confirmed instantly and the dates are blocked on all your sites through RoamWise’s own calendar link (you get it after saving). If anything is unclear, you get a one-tap confirm on WhatsApp and have 20 minutes; after that the guest is refunded automatically.</p>'
      + '<div class="rwx-mode"><label><input type="radio" name="rwxMode" value="instant" checked> <b>Instant</b>: confirm automatically when my calendars show the dates free</label><label><input type="radio" name="rwxMode" value="ask"> <b>Ask me first</b>: I confirm each booking within 20 minutes</label></div>'
      + '<div class="rwx-calhead"><span>Site</span><span>Calendar link</span><span>Rooms</span></div>' + rows
      + '<button type="button" class="btn secondary rwx-more" id="rwxCalMore">+ Add another site</button>'
      + '<details class="rwx-how"><summary>Where do I find the calendar link?</summary><ol>'
      + '<li><b>Airbnb:</b> Calendar → Availability → <i>Connect to another website</i> → copy the Airbnb calendar link.</li>'
      + '<li><b>Booking.com:</b> Extranet → Rates &amp; Availability → <i>Sync calendars</i> → Export calendar → copy the link.</li>'
      + '<li><b>Agoda, Expedia, Vrbo, Hostelworld:</b> look for <i>Calendar sync</i>, <i>iCal</i> or <i>Export calendar</i> in the property settings.</li>'
      + '<li><b>Google Calendar:</b> Settings → your calendar → <i>Secret address in iCal format</i>.</li>'
      + '<li><b>MakeMyTrip / Goibibo:</b> they usually sync through a channel manager. Paste the channel manager’s iCal link, or choose “Ask me first”.</li>'
      + '<li>One link per room or listing. If one link covers several identical rooms, set how many.</li></ol></details></details>';
    var modeBox = box.querySelector('.rwx-mode');
    function srcSync() {
      var v = src();
      $('rwxSrcSites').hidden = v !== 'sites'; $('rwxSrcCm').hidden = v !== 'cm'; $('rwxSrcNone').hidden = v !== 'none';
      (v === 'sites' ? $('rwxSrcSites') : v === 'cm' ? $('rwxSrcCm') : $('rwxSrcNone')).appendChild(modeBox);
      if (v === 'cm') { var ask = modeBox.querySelector('input[value="ask"]'); if (ask && !state.cmTouched) ask.checked = true; }
    }
    box.querySelectorAll('input[name="rwxSrc"]').forEach(function (r) { r.onchange = srcSync; });
    modeBox.addEventListener('change', function () { if (src() === 'cm') state.cmTouched = true; });
    $('rwxCm').onchange = function () { $('rwxCmOther').hidden = this.value !== 'Other'; };
    $('rwxCalMore').onclick = function () { var h = box.querySelector('.rwx-calrow[hidden]'); if (h) { h.hidden = false; h.querySelector('input').focus(); } if (!box.querySelector('.rwx-calrow[hidden]')) this.hidden = true; };
  }
  function src() { var r = document.querySelector('input[name="rwxSrc"]:checked'); return r ? r.value : 'sites'; }
  function ownRooms() { var v = src(), el = $(v === 'cm' ? 'rwxCmRooms' : 'rwxOwnRooms'); return Math.max(0, Math.min(500, Math.round(Number(el && el.value) || 0))); }
  function calPayload() {
    var v = src(), cals = calendars(), b = { source: v, mode: calMode(), feeds: cals };
    if (v === 'cm') { b.channelManager = $('rwxCm').value; b.channelManagerOther = ($('rwxCmOther').value || '').trim(); }
    if (v !== 'sites') b.manual = { rooms: ownRooms() };
    if (v === 'sites' && !cals.length) b.mode = 'ask';
    return b;
  }
  function calendars() {
    if (src() !== 'sites') return [];
    var out = [];
    for (var i = 0; i < 10; i++) { var u = $('rwxCalUrl' + i); if (u && u.value.trim()) out.push({ site: $('rwxCalSite' + i).value, url: u.value.trim(), units: Math.max(1, Math.min(200, Number($('rwxCalUnits' + i).value) || 1)) }); }
    return out;
  }
  function calMode() { var r = document.querySelector('input[name="rwxMode"]:checked'); return r ? r.value : 'ask'; }

  /* ---------------- plans ---------------- */
  function monthlyGuess() {
    var p = Number(($('startPrice') || {}).value || 0), r = Number(($('roomCount') || {}).value || 0);
    return p ? Math.round(p * Math.max(1, Math.min(r || 1, 4)) * 8) : 30000;     // ~8 booked nights a month across up to 4 rooms
  }
  function plansBox() {
    var box = $('rwxPlans'); if (!box) return;
    state.monthly = state.monthly || monthlyGuess();
    box.innerHTML = '<div class="rwx-card rwx-plancard"><div class="rwx-head"><span class="eyebrow">Choose your plan</span><span class="rwx-badge">Before you sign</span></div>'
      + '<p class="helper">Your plan is written into the MOU you sign below. Partner Free costs nothing; paid plans lower your commission from 7% to 5% and are paid securely with Cashfree after you save.</p>'
      + '<label class="rwx-calc" for="rwxMonthly">If RoamWise brings you about <b id="rwxMonthlyOut"></b> of bookings a month<input id="rwxMonthly" type="range" min="5000" max="500000" step="5000" value="' + state.monthly + '"></label>'
      + '<div class="rwx-plans-grid" role="radiogroup" aria-label="Plan">' + PLANS.map(function (p) {
        return '<label class="rwx-plan' + (p.best ? ' best' : '') + '" data-plan="' + p.id + '"><input type="radio" name="rwxPlan" value="' + p.id + '"' + (state.plan === p.id ? ' checked' : '') + '>'
          + (p.best ? '<span class="rwx-ribbon">Best value</span>' : '') + '<b>' + p.label + '</b><span class="rwx-price">' + (p.inr ? inr(p.inr) : '₹0') + ' <small>' + esc(p.per) + '</small></span>'
          + '<span class="rwx-pct">' + p.pct + '% commission</span><span class="rwx-cost" data-cost="' + p.id + '"></span><ul>' + p.perks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></label>';
      }).join('') + '</div><p class="fine">Paid plans start the day you pay. Ask for a full refund within 7 days if no booking has used the lower commission yet. A lapsed paid plan moves new bookings back to Partner Free.</p></div>';
    box.querySelectorAll('input[name="rwxPlan"]').forEach(function (r) { r.onchange = function () { state.plan = r.value; persist(); paint(); }; });
    $('rwxMonthly').oninput = function () { state.monthly = +this.value; paint(); };
    paint();
  }
  function paint() {
    var m = state.monthly; $('rwxMonthlyOut').textContent = inr(m);
    var free = m * 0.07;
    PLANS.forEach(function (p) {
      var monthlyFee = p.inr ? p.inr / p.months : 0, cost = m * p.pct / 100 + monthlyFee, save = free - cost, el = document.querySelector('[data-cost="' + p.id + '"]');
      if (el) el.innerHTML = 'About ' + inr(cost) + ' a month' + (p.inr ? (save > 0 ? ' · <em>saves ' + inr(save) + '</em>' : ' · costs ' + inr(-save) + ' more') : '');
      var card = document.querySelector('.rwx-plan[data-plan="' + p.id + '"]'); if (card) card.classList.toggle('on', state.plan === p.id);
    });
    var link = document.querySelector('a[href^="../mou/"]');
    if (link) link.href = '../mou/?plan=' + encodeURIComponent(state.plan) + '&property=' + encodeURIComponent(($('propertyName') || {}).value || '') + '&city=' + encodeURIComponent(($('city') || {}).value || '');
  }

  /* ---------------- bank details ---------------- */
  var ifscCache = {};
  function ifscLookup() {
    var el = $('payoutIfsc'), out = $('ifscBank'); if (!el || !out) return;
    var v = el.value.trim().toUpperCase(); el.value = v;
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v)) { out.textContent = v.length >= 11 ? 'IFSC should look like SBIN0001234.' : 'Printed on your cheque book or passbook.'; out.className = 'helper' + (v.length >= 11 ? ' rwx-warn' : ''); return; }
    if (ifscCache[v]) { out.textContent = ifscCache[v]; out.className = 'helper rwx-good'; return; }
    out.textContent = 'Checking…';
    fetch('https://ifsc.razorpay.com/' + v).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      ifscCache[v] = j ? '✓ ' + j.BANK + ', ' + j.BRANCH : 'We could not find this IFSC. Please check it.';
      out.textContent = ifscCache[v]; out.className = 'helper ' + (j ? 'rwx-good' : 'rwx-warn');
    }).catch(function () { out.textContent = 'Format looks right.'; out.className = 'helper'; });
  }
  function bank() {
    var g = function (id) { return (($(id) || {}).value || '').replace(/\s/g, ''); };
    return { holder: (($('payoutHolder') || {}).value || '').trim(), account: g('payoutAccount'), account2: g('payoutAccount2'), ifsc: g('payoutIfsc').toUpperCase(), type: ($('payoutType') || {}).value, upi: g('payoutUpi') };
  }
  function bankError() {
    var b = bank();
    if (!b.account && !b.ifsc && !b.upi) return '';
    if (b.account || b.ifsc) {
      if (!/^\d{9,18}$/.test(b.account)) return ['payoutAccount', 'Bank account number should be 9 to 18 digits.'];
      if (b.account !== b.account2) return ['payoutAccount2', 'The two account numbers do not match.'];
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(b.ifsc)) return ['payoutIfsc', 'IFSC should have 11 characters, like SBIN0001234.'];
    }
    if (b.upi && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/.test(b.upi)) return ['payoutUpi', 'UPI ID should look like name@bank.'];
    if (b.holder.length < 3) return ['payoutHolder', 'Enter the account holder name exactly as on the account.'];
    return '';
  }

  function persist() { try { sessionStorage.setItem('rwxDraft', JSON.stringify({ plan: state.plan, drive: ($('rwxDrive') || {}).value || '' })); } catch (e) { /* private mode */ } }

  /* ---------------- chained page hooks ---------------- */
  var prevValidate = window.rwJoinValidate, prevDraft = window.rwJoinDraftExtra, prevExtra = window.rwJoinExtra, prevDone = window.rwJoinDone;
  window.rwJoinValidate = function (step) {
    var msg = prevValidate ? prevValidate(step) : ''; if (msg) return msg;
    if (step === 1) {
      var d = (($('rwxDrive') || {}).value || '').trim();
      if (d && !/^https:\/\/(drive\.google\.com|photos\.app\.goo\.gl|photos\.google\.com|(www\.)?youtube\.com|youtu\.be|www\.dropbox\.com|1drv\.ms|onedrive\.live\.com)\//.test(d)) { $('rwxDrive').focus(); return 'Share a Google Drive, Google Photos, YouTube, Dropbox or OneDrive link that starts with https://'; }
      var bad = calendars().filter(function (c) { return !/^https:\/\/\S+$/.test(c.url) || /^https:\/\/(www\.)?airbnb\.[^/]+\/rooms\//.test(c.url); })[0];
      if (bad) return 'Calendar links start with https:// and are the export or iCal link, not the listing page (' + bad.site + ').';
      if (src() !== 'sites' && !ownRooms()) { $(src() === 'cm' ? 'rwxCmRooms' : 'rwxOwnRooms').focus(); return src() === 'cm' ? 'Enter how many rooms a night RoamWise can sell (your allotment).' : 'Enter how many rooms you have, so RoamWise knows when you are full.'; }
      if (src() === 'cm' && $('rwxCm').value === 'Other' && !($('rwxCmOther').value || '').trim()) { $('rwxCmOther').focus(); return 'Type the name of your channel manager or hotel software.'; }
    }
    if (step === 2) {
      var e = bankError(); if (e) { $(e[0]).focus(); return e[1]; }
      var l4 = bank().account.slice(-4); if ($('payoutAcctLast4')) $('payoutAcctLast4').value = l4;
    }
    return '';
  };
  window.rwJoinDraftExtra = function (d) { if (prevDraft) prevDraft(d); persist(); };
  window.rwJoinExtra = function (doc) {
    if (prevExtra) prevExtra(doc);
    var plan = PLANS.filter(function (p) { return p.id === state.plan; })[0] || PLANS[0];
    doc.planChoice = { id: plan.id, label: plan.label, inr: plan.inr, commissionPct: plan.pct, chosenAt: new Date().toISOString(), paid: false };
    var d = (($('rwxDrive') || {}).value || '').trim(); if (d) doc.mediaLinks = { drive: d };
    var cp = calPayload();
    doc.bookingMode = cp.mode; doc.bookingSource = cp.source;
    if (cp.channelManager) doc.channelManager = cp.channelManager === 'Other' ? (cp.channelManagerOther || 'Other') : cp.channelManager;
    doc.calendarSites = calendars().map(function (c) { return c.site; });
    doc.payoutAcctLast4 = bank().account.slice(-4);
    if (doc.onboarding) doc.onboarding.mouAnnexB = '2026-11-29';
  };
  window.rwJoinDone = function () { finish().then(function () { if (prevDone) prevDone(); }); };

  /* ---------------- after save: payout → calendars → uploads → plan checkout ---------------- */
  function token() { var u = window.firebase && firebase.auth && firebase.auth().currentUser; return u ? u.getIdToken() : Promise.reject(new Error('signed out')); }
  function call(path, opts) { return token().then(function (t) { opts = opts || {}; opts.headers = Object.assign({ authorization: 'Bearer ' + t }, opts.headers || {}); return fetch(API + path, opts); }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); }); }
  function panel() {
    var p = $('rwxDone');
    if (!p) { p = document.createElement('div'); p.id = 'rwxDone'; p.className = 'rwx-done'; var d = $('done'); d.insertBefore(p, $('doneEmail')); }
    return p;
  }
  var lines = {};
  function line(k, html) { lines[k] = html; panel().innerHTML = '<ul>' + Object.keys(lines).map(function (x) { return '<li>' + lines[x] + '</li>'; }).join('') + '</ul>'; }
  function finish() {
    var b = bank(), cp = calPayload(), jobs = Promise.resolve();
    if (b.account || b.upi) jobs = jobs.then(function () { line('pay', '⏳ Saving your payout details securely…'); return call('/partner/payout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(function (j) { line('pay', j.ok ? '✓ Payouts go to ' + esc(j.hint) : '⚠ Payout details not saved: ' + esc(j.message || 'try again from your partner hub')); }); });
    jobs = jobs.then(function () {
      line('cal', '⏳ Setting up instant booking…');
      return call('/partner/calendar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cp) }).then(function (j) {
        if (!j.ok) { line('cal', '⚠ Calendar not saved: ' + esc(j.message || 'add it later from your partner hub')); return; }
        var how = j.source === 'cm' ? '✓ ' + (j.rooms || '') + ' rooms a night on RoamWise from your ' + esc(j.channelManager || 'channel manager') + ' allotment' : j.source === 'none' ? '✓ Your RoamWise calendar is ready (' + (j.rooms || '') + ' rooms)' : (j.mode === 'instant' ? '✓ Instant booking is on' : '✓ Booking requests come to your WhatsApp with a 20-minute confirm link');
        line('cal', how + (j.source !== 'sites' ? (j.mode === 'instant' ? '. Bookings within it confirm instantly' : '. Each booking comes to your WhatsApp with a 20-minute confirm link') : '')
          + '. Block dates or change this any time at <a href="/partner/calendar/">your calendar</a>'
          + (j.exportUrl ? '. <b>If you are on Airbnb or Booking.com, paste this link into their “Import calendar”</b> so RoamWise bookings block those dates too: <input class="rwx-copy" readonly value="' + esc(j.exportUrl) + '" onclick="this.select()">' : '') + '.');
      });
    }).catch(function () { line('cal', '⚠ Calendar not saved. Add it later from your partner hub.'); });
    jobs = jobs.then(uploadAll);
    return jobs.then(planStep).catch(function () { /* each step reports itself */ });
  }
  function uploadAll() {
    var total = state.photos.length + state.videos.length; if (!total) return;
    var done = 0, failed = 0, tick = function () { line('media', (done + failed < total ? '⏳ Uploading ' : failed ? '⚠ Uploaded ' : '✓ Uploaded ') + done + ' of ' + total + ' photos and videos' + (failed ? ' (' + failed + ' failed; reopen this form to retry)' : '')); renderGrid(); };
    tick();
    var seq = Promise.resolve();
    state.photos.forEach(function (x) {
      seq = seq.then(function () {
        x.status = 'up'; x.pct = 30; renderGrid();
        return shrink(x.file).then(function (blob) { return call('/partner/media/photo', { method: 'PUT', headers: { 'content-type': blob.type || x.file.type }, body: blob }); })
          .then(function (j) { if (!j.ok) throw Error(j.message); x.status = 'done'; done++; tick(); })
          .catch(function () { x.status = 'fail'; failed++; tick(); });
      });
    });
    state.videos.forEach(function (x) { seq = seq.then(function () { return uploadVideo(x).then(function () { x.status = 'done'; done++; tick(); }).catch(function () { x.status = 'fail'; failed++; tick(); }); }); });
    return seq;
  }
  function uploadVideo(x) {
    x.status = 'up'; x.pct = 1; renderGrid();
    return call('/partner/media/video/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size: x.file.size, type: x.file.type }) }).then(function (s) {
      if (!s.ok) throw Error(s.message || 'start');
      var parts = [], n = 0, size = s.partBytes, chain = Promise.resolve();
      for (var i = 0; i < s.parts; i++) (function (i) {
        chain = chain.then(function () {
          var tries = 0, blob = x.file.slice(i * size, Math.min(x.file.size, (i + 1) * size));
          var put = function () { return call('/partner/media/video/part?u=' + encodeURIComponent(s.u) + '&n=' + (i + 1), { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: blob }).then(function (j) { if (!j.ok) throw Error(j.message || 'part'); return j; }).catch(function (e) { if (++tries < 3) return put(); throw e; }); };
          return put().then(function (j) { parts.push({ n: i + 1, etag: j.etag }); n++; x.pct = Math.round(n / s.parts * 100); renderGrid(); });
        });
      })(i);
      return chain.then(function () { return call('/partner/media/video/complete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ u: s.u, parts: parts }) }); }).then(function (j) { if (!j.ok) throw Error(j.message); });
    });
  }
  function planStep() {
    var plan = PLANS.filter(function (p) { return p.id === state.plan; })[0];
    if (!plan || !plan.inr) { line('plan', '✓ You are on Partner Free (7% on completed stays). Switch to a paid plan any time.'); return; }
    line('plan', '<b>' + esc(plan.label) + '</b>: ' + inr(plan.inr) + ' ' + esc(plan.per) + '. <button type="button" class="btn rwx-paybtn" id="rwxPay">Pay ' + inr(plan.inr) + ' securely with Cashfree</button> <span class="fine">or stay on Partner Free for now.</span>');
    $('rwxPay').onclick = pay;
  }
  function pay() {
    var b = $('rwxPay'); if (b) { b.disabled = true; b.textContent = 'Opening secure payment…'; }
    call('/partner/plan/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan: state.plan }) }).then(function (j) {
      if (!j.payment_session_id) throw Error(j.message || 'Payment could not start. Nothing was charged.');
      return new Promise(function (res, rej) { if (window.Cashfree) return res(); var s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = res; s.onerror = function () { rej(Error('Payment page could not load.')); }; document.head.appendChild(s); })
        .then(function () { return window.Cashfree({ mode: j.environment === 'production' ? 'production' : 'sandbox' }).checkout({ paymentSessionId: j.payment_session_id, redirectTarget: '_self' }); });
    }).catch(function (e) { if (b) { b.disabled = false; b.textContent = 'Try the payment again'; } line('planerr', '⚠ ' + esc(e.message)); });
  }
  /* Back from Cashfree: confirm and show the result. */
  function returned() {
    var id = q.get('plan_order'); if (!id || !/^ppl_[A-Z0-9]{16}$/.test(id)) return;
    $('joinForm').hidden = true; $('done').hidden = false;
    line('plan', '⏳ Confirming your payment with Cashfree…');
    var go = function () {
      call('/partner/plan/status?order=' + id).then(function (j) {
        if (j.state === 'paid') line('plan', '✓ <b>' + esc(j.label || 'Your plan') + ' is active.</b> Your commission is now 5%. A receipt and GST invoice are on their way by email.');
        else if (j.state === 'refunded') line('plan', 'This payment was refunded automatically (you already had this plan, or the property is closed).');
        else line('plan', 'Payment not completed yet (' + esc(j.state || 'pending') + '). If money left your account, it is confirmed automatically within an hour or refunded.');
      }).catch(function () { line('plan', 'Sign in again to see your payment status.'); });
    };
    if (window.firebase && firebase.auth) { var off = firebase.auth().onAuthStateChanged(function (u) { if (u) { off(); go(); } }); } else go();
  }

  window.rwxMediaCount = function () { return state.photos.length; };
  mediaBox(); calBox(); plansBox(); returned();
  ['startPrice', 'roomCount'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('change', function () { if (!$('rwxMonthly').dataset.touched) { state.monthly = monthlyGuess(); $('rwxMonthly').value = state.monthly; paint(); } }); });
  if ($('rwxMonthly')) $('rwxMonthly').addEventListener('input', function () { this.dataset.touched = '1'; });
  ['payoutIfsc'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('input', ifscLookup); });
  ['propertyName', 'city'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('change', paint); });
  if ($('rwxDrive')) $('rwxDrive').addEventListener('change', persist);
})();
