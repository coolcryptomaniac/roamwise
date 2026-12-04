/* /partner/calendar/ — the owner's booking calendar (stay-availability.js):
   close dates (phone / walk-in / other bookings), see RoamWise bookings, and choose how rooms stay in sync:
   calendar links from other sites, a channel-manager allotment, or the RoamWise calendar for no-software stays. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var API = ((window.RW_CONFIG && window.RW_CONFIG.workerUrl) || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var CMS = ['STAAH', 'eZee Centrix / Absolute', 'AxisRooms', 'Stayflexi', 'RateGain', 'Djubo', 'Hotelogix', 'Cloudbeds', 'SiteMinder', 'Other'];
  var SITES = ['Airbnb', 'Booking.com', 'Agoda', 'MakeMyTrip / Goibibo', 'Expedia / Vrbo', 'Google Calendar', 'Hostelworld', 'Own website', 'Other'];
  var view = null, auth = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }); } catch (e) { return d; } }
  function nights(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function say(id, text, bad) { var m = $(id); m.textContent = text || ''; m.className = 'msg' + (bad ? ' bad' : ''); }
  function call(path, opts) {
    var u = auth && auth.currentUser; if (!u) return Promise.reject(new Error('Please sign in again.'));
    return u.getIdToken().then(function (t) {
      opts = opts || {}; opts.headers = Object.assign({ authorization: 'Bearer ' + t }, opts.body ? { 'content-type': 'application/json' } : {}, opts.headers || {});
      return fetch(API + path, opts);
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }
  function rooms() {
    if (!view) return 1;
    if (view.rooms) return view.rooms;
    return (view.feeds || []).reduce(function (t, f) { return t + (f.units || 1); }, 0) || 1;
  }

  /* ---------- render ---------- */
  function render() {
    var v = view, src = v.source || 'none';
    var what = v.mode === 'none' ? 'Not set up yet. Choose how you take bookings below.'
      : src === 'cm' ? (v.rooms + ' rooms a night from your ' + (v.channelManager || 'channel manager') + ' allotment')
      : src === 'none' ? ('RoamWise calendar · ' + v.rooms + ' rooms')
      : ((v.feeds || []).length + ' calendar link' + ((v.feeds || []).length === 1 ? '' : 's') + ' connected');
    $('status').innerHTML = '<span class="pill ' + (v.mode === 'instant' ? 'on' : '') + '">' + (v.mode === 'instant' ? '⚡ Instant booking' : v.mode === 'ask' ? 'Ask me first (20 min)' : 'Not set up') + '</span><p>' + esc(what) + '</p>';
    $('bUnits').max = rooms(); if (!$('bUnits').value) $('bUnits').value = rooms();
    $('blocks').innerHTML = (v.blocks || []).length ? v.blocks.map(function (b) {
      return '<li><span><b>' + day(b.checkin) + ' → ' + day(b.checkout) + '</b> · ' + nights(b.checkin, b.checkout) + ' night' + (nights(b.checkin, b.checkout) === 1 ? '' : 's') + ' · ' + b.units + ' room' + (b.units === 1 ? '' : 's') + (b.note ? ' · ' + esc(b.note) : '') + '</span><button class="btn small secondary" data-open="' + esc(b.id) + '">Reopen</button></li>';
    }).join('') : '<li class="empty">No closed dates.</li>';
    $('bookings').innerHTML = (v.bookings || []).length ? v.bookings.map(function (b) {
      return '<li><span><b>' + day(b.checkin) + ' → ' + day(b.checkout) + '</b> · ' + b.units + ' room' + (b.units === 1 ? '' : 's') + '</span><span class="pill ' + (b.status === 'confirmed' ? 'on' : '') + '">' + (b.status === 'confirmed' ? 'Confirmed' : 'Awaiting you') + '</span></li>';
    }).join('') : '<li class="empty">No upcoming RoamWise bookings yet.</li>';
    document.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { reopen(b.dataset.open, b); }; });
    var r = document.querySelector('input[name="src"][value="' + (v.mode === 'none' ? 'sites' : src) + '"]'); if (r) r.checked = true;
    var m = document.querySelector('input[name="mode"][value="' + (v.mode === 'instant' ? 'instant' : 'ask') + '"]'); if (m) m.checked = true;
    $('cm').value = CMS.indexOf(v.channelManager) >= 0 ? v.channelManager : 'STAAH'; $('cmOther').hidden = $('cm').value !== 'Other';
    $('cmRooms').value = src === 'cm' ? (v.rooms || '') : ''; $('ownRooms').value = src === 'none' ? (v.rooms || '') : '';
    $('feeds').innerHTML = ''; (v.feeds && v.feeds.length ? v.feeds : [{}]).forEach(addFeedRow);
    panes();
    if (v.exportUrl) { $('exportCard').hidden = false; $('exportUrl').value = v.exportUrl; }
  }
  function addFeedRow(f) {
    var row = document.createElement('div'); row.className = 'feed';
    row.innerHTML = '<select aria-label="Site">' + SITES.map(function (s) { return '<option' + (f && f.site === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>'
      + '<input type="url" inputmode="url" maxlength="600" placeholder="Calendar (iCal) link" value="' + esc((f && f.url) || '') + '">'
      + '<input type="number" min="1" max="200" aria-label="Rooms this link covers" title="Rooms this link covers" value="' + ((f && f.units) || 1) + '">';
    $('feeds').appendChild(row);
  }
  function src() { var r = document.querySelector('input[name="src"]:checked'); return r ? r.value : 'sites'; }
  function panes() { var s = src(); $('paneSites').hidden = s !== 'sites'; $('paneCm').hidden = s !== 'cm'; $('paneNone').hidden = s !== 'none'; }

  /* ---------- actions ---------- */
  function load() {
    return call('/partner/calendar').then(function (j) {
      if (j._status === 404) { $('status').innerHTML = '<p>List your property first at <a href="/partner/join/">roamwise.co.in/partner/join</a>, then come back here.</p>'; return; }
      if (j._status >= 400) throw new Error(j.message || 'Could not load your calendar.');
      view = j; render(); goLive();
    }).catch(function (e) { $('status').innerHTML = '<p class="bad">' + esc(e.message) + '</p>'; });
  }
  /* Go-live checklist (partner-auto-approve.js): what is done, what the owner can fix, what RoamWise looks at. */
  function goLive() {
    return call('/partner/go-live').then(function (j) {
      if (j._status >= 400 || !j.checks) return;
      var live = j.decision === 'done', note = live ? 'Your property is live on RoamWise.'
        : j.decision === 'approve' ? (j.automatic ? 'Everything is ready. You go live within the hour, automatically.' : 'Everything is ready. RoamWise will switch you on shortly.')
        : j.decision === 'review' ? 'RoamWise is checking one item with you (marked below). Everything else is done.'
        : 'Finish the items below and your property goes live by itself. No call needed.';
      $('goLiveNote').textContent = note;
      $('goLiveList').innerHTML = live ? '' : j.checks.map(function (c) {
        return '<li class="' + (c.ok ? 'ok' : c.needsRoamWise ? 'wait' : 'todo') + '"><span>' + (c.ok ? '✓' : c.needsRoamWise ? '…' : '○') + '</span><div><b>' + esc(c.label) + '</b>' + (c.ok ? '' : '<small>' + esc(c.fix) + '</small>') + '</div></li>';
      }).join('');
      $('goLive').hidden = false;
    }).catch(function () { /* the calendar still works */ });
  }
  function reopen(id, btn) {
    btn.disabled = true;
    call('/partner/calendar/unblock', { method: 'POST', body: JSON.stringify({ id: id }) }).then(function (j) {
      if (!j.ok) throw new Error(j.message || 'Could not reopen. Try again.');
      say('blockMsg', 'Reopened. Those nights can be booked again.'); return load();
    }).catch(function (e) { btn.disabled = false; say('blockMsg', e.message, true); });
  }
  $('blockForm').onsubmit = function (e) {
    e.preventDefault();
    var from = $('bFrom').value, to = $('bTo').value;
    if (!from || !to || to <= from) return say('blockMsg', 'The check-out day must be after the first night.', true);
    say('blockMsg', 'Closing…');
    call('/partner/calendar/block', { method: 'POST', body: JSON.stringify({ checkin: from, checkout: to, units: Number($('bUnits').value) || rooms(), note: $('bNote').value.trim() }) }).then(function (j) {
      if (!j.ok) throw new Error(j.message || 'Could not close these dates.');
      $('blockForm').reset(); $('bUnits').value = rooms();
      say('blockMsg', 'Closed. RoamWise will not sell these nights' + (view && view.exportUrl ? ', and sites that import your RoamWise link will close them too.' : '.')); return load();
    }).catch(function (e2) { say('blockMsg', e2.message, true); });
  };
  $('setupForm').onsubmit = function (e) {
    e.preventDefault();
    var s = src(), mode = (document.querySelector('input[name="mode"]:checked') || {}).value || 'ask', body = { source: s, mode: mode, feeds: [] };
    if (s === 'sites') {
      $('feeds').querySelectorAll('.feed').forEach(function (r) { var u = r.querySelector('input[type=url]').value.trim(); if (u) body.feeds.push({ site: r.querySelector('select').value, url: u, units: Number(r.querySelector('input[type=number]').value) || 1 }); });
      if (!body.feeds.length) return say('setupMsg', 'Add at least one calendar link, or choose another option.', true);
    } else {
      var n = Number($(s === 'cm' ? 'cmRooms' : 'ownRooms').value);
      if (!(n >= 1)) return say('setupMsg', s === 'cm' ? 'Enter your RoamWise allotment (rooms a night).' : 'Enter how many rooms you have.', true);
      body.manual = { rooms: n };
      if (s === 'cm') { body.channelManager = $('cm').value; body.channelManagerOther = $('cmOther').value.trim(); if (body.channelManager === 'Other' && !body.channelManagerOther) return say('setupMsg', 'Type the name of your software.', true); }
    }
    say('setupMsg', 'Saving…');
    call('/partner/calendar', { method: 'POST', body: JSON.stringify(body) }).then(function (j) {
      if (!j.ok) throw new Error(j.message || 'Could not save.');
      say('setupMsg', 'Saved.' + (body.mode === 'instant' && j.mode !== 'instant' ? ' Instant booking starts once every calendar link can be read.' : '') + (j.message ? ' ' + j.message : '')); return load();
    }).catch(function (e2) { say('setupMsg', e2.message, true); });
  };
  document.querySelectorAll('input[name="src"]').forEach(function (r) { r.onchange = panes; });
  $('cm').innerHTML = CMS.map(function (c) { return '<option>' + c + '</option>'; }).join('');
  $('cm').onchange = function () { $('cmOther').hidden = this.value !== 'Other'; };
  $('addFeed').onclick = function () { addFeedRow({}); };
  $('copyBtn').onclick = function () { $('exportUrl').select(); try { navigator.clipboard.writeText($('exportUrl').value); this.textContent = 'Copied'; } catch (e) { document.execCommand('copy'); } };

  /* ---------- sign-in ---------- */
  var cfg = (window.RW_PARTNER_CONFIG || {}).firebase;
  if (!window.firebase || !cfg) { $('signin').hidden = false; say('signinMsg', 'Sign-in could not load. Check your connection and reload.', true); return; }
  if (!firebase.apps.length) firebase.initializeApp(cfg);
  auth = firebase.auth();
  auth.onAuthStateChanged(function (u) {
    $('signin').hidden = !!u; $('app').hidden = !u;
    if (u) load();
  });
  $('google').onclick = function () {
    var p = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(p).catch(function (e) { if (e && /popup/.test(e.code || '')) return auth.signInWithRedirect(p); say('signinMsg', (e && e.message) || 'Sign-in did not complete.', true); });
  };
  $('emailForm').onsubmit = function (e) {
    e.preventDefault();
    auth.signInWithEmailAndPassword($('email').value.trim(), $('password').value).catch(function (e2) { say('signinMsg', e2.code === 'auth/invalid-credential' ? 'Email or password is not right.' : (e2.message || 'Sign-in failed.'), true); });
  };
})();
