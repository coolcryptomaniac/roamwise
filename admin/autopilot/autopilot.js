/* admin/autopilot/autopilot.js — founder view of the daily ops cycle (worker/handlers/autopilot.js).
   ?demo=1 shows sample data without signing in. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var $ = function (id) { return document.getElementById(id); };
  var inr = function (n) { n = Number(n || 0); return (n < 0 ? '-₹' : '₹') + Math.abs(n).toLocaleString('en-IN'); };
  var DEMO = new URLSearchParams(location.search).has('demo');
  var idToken = '', state = null;
  var KIND = { offer: 'Offer sent', ask_details: 'Asked to complete application', waitlist: 'Waitlisted (places full)', offer_lapsed: 'Offer lapsed', offer_reminder: 'Reminded: offer closing', shortlist: 'Ready for your yes or no', exit_feedback: 'Exit feedback link sent', onboarding_nudge: 'Reminded to finish joining', log_nudge: 'Reminded about daily log', start_exit: 'Exit started', alumni: 'Alumni, certificate sent', stipend_due: 'Stipend added to pay list' };
  var SAMPLE = {
    config: { interns: { autoOffer: true, maxActive: 8, defaultMonths: 2 }, compliance: { entity: 'unknown', gstRegistered: false, tds: true, taxAudit: false, domainRenewal: '' }, digest: { email: true } },
    last: { at: new Date().toISOString(), people: { actions: [{ kind: 'offer', name: 'Sample Applicant', start: '2026-12-21', end: '2027-02-21' }, { kind: 'log_nudge', name: 'Sample Intern', since: '2026-12-14' }] },
      sections: [{ title: 'Partner applications that need a person', items: ['2 waiting in Admin > Onboarding (oldest 2026-12-15).'] }, { title: 'Compliance due', urgent: true, items: ['In 1 day(s) 2026-12-15: Advance tax instalment (CA)'] }] },
    pnl: [{ month: '2026-11', revenue: 48200, costOfSales: 21000, grossProfit: 27200, operating: 9000, netProfit: 18200, missing: [] }],
    horizon: { register: [{ id: 'ai-models', cadence: 'quarterly', by: 'review', title: 'AI models and providers', where: 'worker AI routing', reviewedOn: null }, { id: 'pnl', cadence: 'monthly', by: 'auto:autopilot', title: 'Profit and loss', where: 'Admin > Autopilot' }, { id: 'mission', cadence: 'fixed', by: 'founder', title: 'Mission', where: 'README' }], seasons: [], events: [{ title: 'Haridwar Ardh Kumbh', start: '2027-01-14', end: '2027-04-20', lead: 90 }], milestones: [{ on: '2027-05-13', title: 'Data protection law fully in force', todo: 'Consent notices, notices to existing users, deletion on request', lead: 180 }, { on: '2038-01-19', title: 'Year-2038 clock rollover', todo: 'Confirm providers have no 32-bit time', lead: 1095 }], hazards: [{ id: 'snow-ice', months: [12, 1, 2], title: 'Snow, black ice and high-road closures', todo: 'Daylight driving, a buffer day at each end' }, { id: 'monsoon', months: [7, 8, 9], title: 'Cloudbursts, landslides and flash floods', todo: 'Flexible dates only' }], hazardsNow: ['snow-ice'], staff: [{ role: 'Finance controller', runs: 'capital guard, books', alone: ['books, P&L'], founder: ['payouts above limits'], kpi: 'books closed by the 3rd' }] },
    chronicle: { fy: 'FY2026-27', decisions: [{ at: '2026-12-18T10:00:00Z', text: 'Sample: stopped listing riverbank stays in the monsoon months.', by: 'founder' }], years: [] },
    compliance: [{ id: 'tdspay:2027-01-07', due: '2027-01-07', title: 'Deposit TDS deducted in 2026-12', who: 'CA', done: false }, { id: 'restore:2027-01-15', due: '2027-01-15', title: 'Test a restore from the weekly backup', who: 'Founder', done: false }]
  };
  function cell(tr, v, cls) { var td = document.createElement('td'); td.textContent = v; if (cls) td.className = cls; tr.append(td); return td; }
  function empty(tb, cols, text) { var tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = cols; td.textContent = text; tr.append(td); tb.append(tr); }
  function render(s) {
    state = s;
    var last = s.last;
    $('aAt').textContent = last ? 'Last run: ' + new Date(last.at).toLocaleString('en-IN') + (DEMO ? ' (sample data)' : '') : 'Not run yet. It runs by itself every morning.';
    var n = $('aNeeds'); n.replaceChildren();
    var secs = (last && last.sections) || [];
    if (!secs.length) { var ok = document.createElement('div'); ok.className = 'ap-ok'; ok.textContent = 'Nothing needs you. Everything ran on its own.'; n.append(ok); }
    secs.forEach(function (x) {
      var d = document.createElement('div'); d.className = 'ap-alert' + (x.urgent ? ' ap-urgent' : '');
      var b = document.createElement('b'); b.textContent = x.title; d.append(b);
      var ul = document.createElement('ul'); x.items.forEach(function (i) { var li = document.createElement('li'); li.textContent = i; ul.append(li); }); d.append(ul); n.append(d);
    });
    var p = $('aPnl'); p.replaceChildren();
    (s.pnl || []).forEach(function (m) {
      var tr = document.createElement('tr');
      cell(tr, m.month); cell(tr, inr(m.revenue), 'n'); cell(tr, inr(m.costOfSales), 'n'); cell(tr, inr(m.grossProfit), 'n'); cell(tr, inr(m.operating), 'n'); cell(tr, inr(m.netProfit) + (m.netProfit >= 0 ? ' profit' : ' loss'), 'n'); cell(tr, (m.missing || []).join(', ') || '—');
      p.append(tr);
    });
    if (!(s.pnl || []).length) empty(p, 7, 'No closed months yet. The first one closes on the 1st.');
    var pe = $('aPeople'); pe.replaceChildren();
    var acts = (last && last.people && last.people.actions) || [];
    acts.forEach(function (a) {
      var tr = document.createElement('tr'); cell(tr, a.name || ''); cell(tr, KIND[a.kind] || a.kind);
      cell(tr, a.kind === 'offer' ? a.start + ' to ' + a.end : a.kind === 'stipend_due' ? inr(a.amount) + ' for ' + a.period : a.since ? 'since ' + a.since : a.lastDay || (a.missing || []).join(', '));
      pe.append(tr);
    });
    if (!acts.length) empty(pe, 3, 'No intern actions on the last run.');
    var c = $('aComp'); c.replaceChildren();
    (s.compliance || []).forEach(function (i) {
      var tr = document.createElement('tr'); if (i.done) tr.className = 'ap-done';
      cell(tr, i.due); cell(tr, i.title + (i.why ? ' ' + i.why : '')); cell(tr, i.who);
      var td = document.createElement('td'), b = document.createElement('button'); b.className = 'hb-btn'; b.type = 'button'; b.textContent = i.done ? 'Undo' : 'Mark done';
      b.onclick = function () {
        if (DEMO) { i.done = !i.done; render(state); return; }
        call('admin/autopilot/done', 'POST', { id: i.id, undo: !!i.done }).then(function (r) { if (r.ok) load(); else $('aMsg').textContent = 'Could not save.'; });
      };
      td.append(b); tr.append(td); c.append(tr);
    });
    if (!(s.compliance || []).length) empty(c, 4, 'Nothing due in the next 60 days.');
    renderHorizon(s);
    var co = s.continuity || { enabled: false, quietDays: 21, graceDays: 7, stewards: [], state: {} };
    $('cOn').value = String(co.enabled); $('cQuiet').value = co.quietDays; $('cGrace').value = co.graceDays;
    for (var i = 0; i < 3; i++) { var st = co.stewards[i] || {}; $('sName' + i).value = st.name || ''; $('sEmail' + i).value = st.email || ''; $('sRole' + i).value = st.role || 'successor'; }
    var cst = co.state || {};
    $('cStatus').textContent = !co.enabled ? 'Continuity is off.' : (cst.handedOverAt ? 'SAFE MODE since ' + cst.handedOverAt.slice(0, 10) + '. Stewards have been told.' : 'Last check-in: ' + (cst.lastCheckIn ? new Date(cst.lastCheckIn).toLocaleString('en-IN') : 'now') + '. ' + co.stewards.length + ' steward(s) set.') + (co.you === 'steward' ? ' You are signed in as a steward.' : '');
    var cf = s.config;
    $('cEntity').value = cf.compliance.entity; $('cGst').value = String(cf.compliance.gstRegistered); $('cTds').value = String(cf.compliance.tds);
    $('cAudit').value = String(cf.compliance.taxAudit); $('cDomain').value = cf.compliance.domainRenewal || '';
    $('iAuto').value = String(cf.interns.autoOffer); $('iMax').value = cf.interns.maxActive; $('iMonths').value = cf.interns.defaultMonths; $('dEmail').value = String(cf.digest.email);
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function renderHorizon(s) {
    var h = s.horizon || { register: [], seasons: [], events: [], staff: [] }, last = s.last || {};
    var cb = $('aCash'); cb.replaceChildren();
    var cash = last.cash;
    if (cash && cash.known) cash.rows.forEach(function (r) { var tr = document.createElement('tr'); cell(tr, r.week); cell(tr, inr(r.inflow), 'n'); cell(tr, inr(r.out), 'n'); cell(tr, inr(r.balance), 'n'); if (cash.firstShort === r.week) tr.className = 'ap-alert'; cb.append(tr); });
    else empty(cb, 4, 'Add today\u2019s bank balance and monthly costs in Admin > Capital to see this.');
    var cad = $('hCad').value, rb = $('hReg'); rb.replaceChildren();
    h.register.filter(function (r) { return !cad || r.cadence === cad; }).forEach(function (r) {
      var tr = document.createElement('tr'); cell(tr, r.cadence); cell(tr, r.title + ' \u00b7 ' + r.where);
      cell(tr, r.by.indexOf('auto:') === 0 ? 'auto (' + r.by.slice(5) + ')' : r.by === 'ca' ? 'you + CA' : r.by === 'founder' ? 'you' : 'review');
      cell(tr, r.reviewedOn || '\u2014');
      var td = document.createElement('td');
      if (r.by.indexOf('auto:') !== 0 && r.cadence !== 'fixed') {
        var b = document.createElement('button'); b.className = 'hb-btn'; b.type = 'button'; b.textContent = 'Reviewed today';
        b.onclick = function () { if (DEMO) { r.reviewedOn = new Date().toISOString().slice(0, 10); renderHorizon(state); return; } call('admin/autopilot/reviewed', 'POST', { id: r.id }).then(function (x) { if (x.ok) load(); }); };
        td.append(b);
      }
      tr.append(td); rb.append(tr);
    });
    var eb = $('hEvents'); eb.replaceChildren();
    h.events.forEach(function (e) { var tr = document.createElement('tr'); cell(tr, e.title + (e.note ? ' \u2014 ' + e.note : '')); cell(tr, e.start + ' to ' + e.end + (e.approx ? ' (approx.)' : '')); var p = new Date(Date.parse(e.start) - e.lead * 864e5).toISOString().slice(0, 10); cell(tr, p); eb.append(tr); });
    var shape = last.season;
    $('hSeasonSrc').textContent = 'Demand by month (1 = average): ' + (shape ? shape.source : 'starting assumptions') + '. Switches to your own books after 12 closed months.';
    var sb = $('hSeasons'); sb.replaceChildren();
    h.seasons.forEach(function (x, i) { var tr = document.createElement('tr'); cell(tr, MONTHS[i]); cell(tr, String(shape ? shape.idx[i] : x.idx), 'n'); cell(tr, x.note); cell(tr, x.prep); sb.append(tr); });
    var mb = $('hMiles'); mb.replaceChildren();
    (h.milestones || []).forEach(function (m) { var tr = document.createElement('tr'); cell(tr, m.on + (m.approx ? ' (target)' : '')); cell(tr, m.title); cell(tr, m.todo); cell(tr, new Date(Date.parse(m.on) - m.lead * 864e5).toISOString().slice(0, 10)); mb.append(tr); });
    if (!(h.milestones || []).length) empty(mb, 4, 'None listed.');
    var hz = $('hHaz'); hz.replaceChildren();
    (h.hazards || []).forEach(function (x) { var tr = document.createElement('tr'); if ((h.hazardsNow || []).indexOf(x.id) >= 0) tr.className = 'ap-alert'; cell(tr, x.title); cell(tr, x.months.length === 12 ? 'All year' : x.months.map(function (n) { return MONTHS[n - 1]; }).join(', ')); cell(tr, x.todo); hz.append(tr); });
    var ch = s.chronicle || { fy: '', decisions: [], years: [] };
    $('mFy').textContent = ch.fy ? 'Goes into ' + ch.fy + '.' : '';
    var ml = $('mList'); ml.replaceChildren();
    ch.decisions.forEach(function (d) { var li = document.createElement('li'); li.textContent = String(d.at).slice(0, 10) + ': ' + d.text + (d.by === 'steward' ? ' (steward)' : ''); ml.append(li); });
    var my = $('mYears'); my.replaceChildren();
    ch.years.forEach(function (y) { var tr = document.createElement('tr'); cell(tr, y.fy); cell(tr, inr(y.revenue), 'n'); cell(tr, inr(y.netProfit), 'n'); cell(tr, String(y.monthsClosed), 'n'); cell(tr, String(y.decisions), 'n'); my.append(tr); });
    if (!ch.years.length) empty(my, 5, 'The first year letter is written in April.');
    var st = $('hStaff'); st.replaceChildren();
    h.staff.forEach(function (a) {
      var d = document.createElement('div'); d.className = 'ap-card';
      var t = document.createElement('b'); t.textContent = a.role; var r = document.createElement('small'); r.textContent = a.runs;
      var p1 = document.createElement('p'); p1.textContent = 'Alone: ' + a.alone.join('; ');
      var p2 = document.createElement('p'); p2.textContent = 'Asks you: ' + a.founder.join('; ');
      var k = document.createElement('small'); k.textContent = 'Measured by: ' + a.kpi;
      d.append(t, r, p1, p2, k); st.append(d);
    });
  }
  $('hCad').onchange = function () { if (state) renderHorizon(state); };
  function call(path, method, body) {
    return fetch(API + '/' + path, { method: method || 'GET', headers: { authorization: 'Bearer ' + idToken, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); });
  }
  function load() {
    $('aMsg').textContent = 'Loading…';
    call('admin/autopilot').then(function (r) { if (!r.ok) { $('aMsg').textContent = 'Could not load (founder account only).'; return; } render(r.d); $('aMsg').textContent = ''; })
      .catch(function () { $('aMsg').textContent = 'Could not reach RoamWise.'; });
  }
  $('aSave').onclick = function () {
    var body = { compliance: { entity: $('cEntity').value, gstRegistered: $('cGst').value === 'true', tds: $('cTds').value === 'true', taxAudit: $('cAudit').value === 'true', domainRenewal: $('cDomain').value },
      interns: { autoOffer: $('iAuto').value === 'true', maxActive: Number($('iMax').value), defaultMonths: Number($('iMonths').value) }, digest: { email: $('dEmail').value === 'true' } };
    if (DEMO) { $('aMsg').textContent = 'Sample data: nothing saved.'; return; }
    call('admin/autopilot/config', 'POST', body).then(function (r) { $('aMsg').textContent = r.ok ? 'Saved.' : 'Could not save.'; if (r.ok) load(); });
  };
  function run(dry, extra) {
    if (DEMO) { $('aMsg').textContent = 'Sample data: nothing run.'; return; }
    $('aMsg').textContent = dry ? 'Previewing (nothing is sent or changed)…' : 'Running…';
    call('admin/autopilot/run', 'POST', Object.assign({ dry: dry }, extra || {})).then(function (r) {
      if (!r.ok) { $('aMsg').textContent = 'Could not run.'; return; }
      if (dry) { var s = Object.assign({}, state, { last: r.d.run }); render(s); $('aMsg').textContent = 'Preview: this is what a run would do now. Nothing was sent.'; }
      else { $('aMsg').textContent = 'Done.'; load(); }
    });
  }
  $('cSave').onclick = function () {
    var stewards = [];
    for (var i = 0; i < 3; i++) if ($('sName' + i).value && $('sEmail' + i).value) stewards.push({ name: $('sName' + i).value, email: $('sEmail' + i).value, role: $('sRole' + i).value });
    if (DEMO) { $('aMsg').textContent = 'Sample data: nothing saved.'; return; }
    call('admin/autopilot/continuity', 'POST', { enabled: $('cOn').value === 'true', quietDays: Number($('cQuiet').value), graceDays: Number($('cGrace').value), stewards: stewards }).then(function (r) { $('aMsg').textContent = r.ok ? 'Continuity saved.' : (r.d.message || 'Could not save.'); if (r.ok) load(); });
  };
  $('cHere').onclick = function () { if (DEMO) { $('aMsg').textContent = 'Sample data.'; return; } call('admin/autopilot/checkin', 'POST', {}).then(function (r) { $('aMsg').textContent = r.ok ? (r.d.resumed ? 'Welcome back. Safe mode is off and payouts are released.' : 'Checked in.') : 'Could not check in.'; if (r.ok) load(); }); };
  $('mSave').onclick = function () {
    var t = $('mText').value.trim();
    if (t.length < 8) { $('aMsg').textContent = 'Write one or two plain sentences: what was decided and why.'; return; }
    if (DEMO) { state.chronicle.decisions.unshift({ at: new Date().toISOString(), text: t, by: 'founder' }); $('mText').value = ''; render(state); return; }
    call('admin/autopilot/decision', 'POST', { text: t }).then(function (r) { $('aMsg').textContent = r.ok ? 'Recorded.' : (r.d.message || 'Could not save.'); if (r.ok) { $('mText').value = ''; load(); } });
  };
  $('aDry').onclick = function () { run(true); };
  $('aRun').onclick = function () { run(false); };
  $('aClose').onclick = function () { var m = $('aMonth').value; if (!/^\d{4}-\d{2}$/.test(m)) { $('aMsg').textContent = 'Pick a month first.'; return; } run(false, { closeMonth: m }); };
  if (DEMO) { $('aMain').hidden = false; render(SAMPLE); return; }
  var auth;
  try { firebase.initializeApp(window.RW_PARTNER_CONFIG.firebase); auth = firebase.auth(); } catch (e) { $('aAuth').hidden = false; $('aAuthMsg').textContent = 'Sign-in is not available right now.'; return; }
  auth.onAuthStateChanged(function (u) {
    $('aAuth').hidden = !!u; $('aMain').hidden = !u;
    if (u) u.getIdToken().then(function (t) { idToken = t; load(); });
  });
  $('aLogin').onsubmit = function (e) {
    e.preventDefault();
    auth.signInWithEmailAndPassword($('aEmail').value, $('aPass').value).catch(function () { $('aAuthMsg').textContent = 'Sign-in failed. Check the email and password.'; });
  };
})();
