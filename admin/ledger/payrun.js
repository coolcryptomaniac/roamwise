/* admin/ledger/payrun.js — Monthly payouts switch, settings, run lines and CA export (worker/handlers/payrun.js).
   Loaded after ledger.js, which initialises Firebase. ?demo=1 shows sample data without signing in. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var $ = function (id) { return document.getElementById(id); };
  var inr = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); };
  var DEMO = new URLSearchParams(location.search).has('demo');
  var token = '', state = null, previewing = false;
  var REASON = { below_minimum: 'Below minimum, rolls over', no_payout_details: 'No bank/UPI details yet', no_pan: 'No PAN yet', details_not_verified: 'Details not verified', details_changed: 'Details changed', transfer_failed: 'Transfer failed', above_auto_limit: 'Above the automatic limit, needs your OK', above_upi_limit: 'Above the UPI limit, needs a bank account or your OK', above_month_cap: 'Past this month\'s automatic total, needs your OK' };
  var STATUS = { ready: 'Ready', needs_approval: 'Needs your approval', manual: 'Pay by hand', sent: 'Sent, confirming', paid: 'Paid', held: 'Held', cancelled: 'Cancelled' };
  var SAMPLE = { config: { enabled: false, mode: 'auto', payDay: 5, holdDays: 15, minPayout: 500, approvalAbove: 50000, autoRunCap: 200000, tds: { creator: { rate: 0.1, threshold: 50000, section: '194J' } } }, autoReady: false, month: new Date().toISOString().slice(0, 7),
    payees: [{ email: 'asha@example.com', holder: 'Asha (sample)', hint: 'as•••@okaxis', pan: 'AB•••••34F', verified: false }],
    runs: [{ month: new Date().toISOString().slice(0, 7), totals: { gross: 9000, tds: 0, net: 9000, paid: 3000, held: 400 }, lines: [
      { email: 'asha@example.com', name: 'Asha (sample)', gross: 6000, tds: 0, net: 6000, status: 'manual', payee: 'as•••@okaxis' },
      { email: 'ravi@example.com', name: 'Ravi (sample)', gross: 3000, tds: 0, net: 3000, status: 'paid', utr: 'SAMPLE123456' },
      { email: 'neha@example.com', name: 'Neha (sample)', gross: 400, tds: 0, net: 400, status: 'held', reason: 'below_minimum' }], log: [{ at: new Date().toISOString(), by: 'cron', what: 'Run created: 3 line(s)' }] }] };

  function call(path, method, body) {
    if (DEMO) return Promise.resolve({ ok: false, d: { message: 'Sample data: nothing saved.' } });
    return fetch(API + '/' + path, { method: method || 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); });
  }
  function msg(t) { $('prMsg').textContent = t; }
  function td(tr, v) { var c = document.createElement('td'); if (v instanceof Node) c.append(v); else c.textContent = v; tr.append(c); return c; }
  function btn(label, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'hb-btn'; b.textContent = label; b.onclick = fn; return b; }

  function fill(cfg, autoReady) {
    $('prOn').checked = !!cfg.enabled; $('prOnTxt').textContent = cfg.enabled ? 'ON' : 'off';
    $('prMode').value = cfg.mode; $('prDay').value = cfg.payDay; $('prHold').value = cfg.holdDays; $('prMin').value = cfg.minPayout; $('prAppr').value = cfg.approvalAbove; $('prCap').value = cfg.autoRunCap;
    var t = (cfg.tds && cfg.tds.creator) || {}; $('prRate').value = Math.round((t.rate || 0) * 1000) / 10; $('prThr').value = t.threshold || 0; $('prSec').value = t.section || '';
    $('prAuto').textContent = autoReady ? 'Cashfree Payouts is connected: automatic mode can send money.' : 'Cashfree Payouts is not connected yet, so payouts are emailed to you to pay by hand even in automatic mode.';
  }
  function renderPayees(list) {
    var rows = $('prPayees'); rows.replaceChildren();
    list.forEach(function (p) {
      var tr = document.createElement('tr'); td(tr, (p.holder || '') + ' · ' + p.email); td(tr, p.hint); td(tr, p.pan || 'missing'); td(tr, p.verified ? 'Verified' : 'Not verified');
      td(tr, p.verified ? '' : btn('Verify', function () { if (!confirm('Did you confirm these details with ' + p.email + ' by phone?')) return; call('admin/payrun/verify-payee', 'POST', { email: p.email }).then(done); }));
      rows.append(tr);
    });
    if (!list.length) { var tr = document.createElement('tr'); td(tr, 'Nobody has sent payout details yet.').colSpan = 5; rows.append(tr); }
  }
  function renderRun(run, month, isPreview) {
    previewing = !!isPreview; $('prCsv').disabled = previewing;
    $('prRunTitle').textContent = run ? 'Run for ' + run.month : 'No run yet for ' + month;
    var t = run && run.totals;
    $('prTotals').textContent = t ? 'Gross ' + inr(t.gross) + ' · TDS kept ' + inr(t.tds) + ' · Net ' + inr(t.net) + ' · Paid ' + inr(t.paid) + ' · Held over ' + inr(t.held) : '';
    var rows = $('prLines'); rows.replaceChildren();
    ((run && run.lines) || []).forEach(function (l) {
      var tr = document.createElement('tr'); td(tr, (l.name || '') + ' · ' + l.email + (l.payee ? ' · ' + l.payee : '')); td(tr, inr(l.gross)); td(tr, l.tds ? inr(l.tds) + ' (' + l.section + ')' : '—'); td(tr, inr(l.net));
      td(tr, (previewing && l.status === 'ready' ? 'Eligible by saved rules (not approved)' : (STATUS[l.status] || l.status)) + (l.reason ? ': ' + (REASON[l.reason] || l.reason) : '') + (l.utr ? ' · UTR ' + l.utr : ''));
      var act = document.createElement('div'); act.className = 'lg-pay';
      if (!previewing && l.status === 'needs_approval') act.append(btn('Approve', function () { if (confirm('Approve ' + inr(l.net) + ' to ' + l.email + '?')) call('admin/payrun/approve', 'POST', { month: run.month, email: l.email }).then(done); }));
      if (!previewing && (l.status === 'manual' || l.status === 'ready' || l.status === 'needs_approval')) {
        var utr = document.createElement('input'); utr.placeholder = 'UTR'; utr.setAttribute('aria-label', 'UTR for ' + l.email);
        act.append(utr, btn('Mark paid', function () { call('admin/payrun/mark', 'POST', { month: run.month, email: l.email, utr: utr.value }).then(done); }));
      }
      if (!previewing && ['ready', 'manual', 'needs_approval', 'held'].indexOf(l.status) >= 0) act.append(btn('Cancel', function () { if (confirm('Cancel this payout? Their earnings go back to waiting.')) call('admin/payrun/cancel', 'POST', { month: run.month, email: l.email }).then(done); }));
      td(tr, previewing ? 'Review only' : act); rows.append(tr);
    });
    if (!run || !run.lines.length) { var tr = document.createElement('tr'); td(tr, run ? 'Nobody was due this month.' : 'The run is created on the pay day while the switch is on.').colSpan = 6; rows.append(tr); }
    var lg = $('prLog'); lg.replaceChildren();
    ((run && run.log) || []).slice().reverse().forEach(function (e) { var li = document.createElement('li'); li.textContent = new Date(e.at).toLocaleString('en-IN') + ' · ' + e.by + ' · ' + e.what; lg.append(li); });
  }
  function render(d) { state = d; fill(d.config, d.autoReady); renderPayees(d.payees || []); renderRun((d.runs || [])[0], d.month); }
  function done(r) { msg(r.ok ? 'Saved.' : (r.d.message || r.d.error || 'Could not save.')); if (r.ok) load(); }
  function load() { call('admin/payrun').then(function (r) { if (r.ok) render(r.d); else msg(r.d.message || 'Could not load payouts.'); }).catch(function () { msg('Could not reach RoamWise.'); }); }

  function settings() {
    return { enabled: $('prOn').checked, mode: $('prMode').value, payDay: Number($('prDay').value), holdDays: Number($('prHold').value), minPayout: Number($('prMin').value), approvalAbove: Number($('prAppr').value), autoRunCap: Number($('prCap').value),
      tds: { creator: { rate: Number($('prRate').value) / 100, threshold: Number($('prThr').value), section: $('prSec').value }, artist: { rate: Number($('prRate').value) / 100, threshold: Number($('prThr').value), section: $('prSec').value } } };
  }
  $('prOn').onchange = function () {
    var on = $('prOn').checked;
    if (on && !confirm('Turn monthly payouts ON? Each month on the pay day, everyone with verified details and money due will be put up for payment.')) { $('prOn').checked = false; return; }
    call('admin/payrun/config', 'POST', settings()).then(done);
  };
  $('prSave').onclick = function () { call('admin/payrun/config', 'POST', settings()).then(done); };
  $('prPreview').onclick = function () {
    if (DEMO) { renderRun(SAMPLE.runs[0], SAMPLE.month, true); msg('Sample review only. No money moved.'); return; }
    call('admin/payrun/preview', 'POST', {}).then(function (r) {
      if (!r.ok) return msg(r.d.message || 'Could not preview.');
      renderRun({ month: r.d.month + ' (preview, nothing saved)', lines: r.d.lines, totals: r.d.totals, log: [] }, r.d.month, true);
      var v = r.d.review;
      var note = 'Preview only. Nothing saved or paid. Uses saved payout settings; shop-only credits are excluded. Review CA classification and KYC before any payment.';
      if (v) {
        note += ' Eligible by rules: ' + v.eligible.people + ' · ' + inr(v.eligible.net) + ' net. Needs approval: ' + v.approval.people + ' · ' + inr(v.approval.net) + ' net. Held: ' + v.held.people + ' · ' + inr(v.held.gross) + ' gross.';
        note += v.switchEnabled ? ' Saved switch: ON.' : ' Saved switch: OFF.';
        note += v.providerConfigured ? ' Provider credentials configured (not a live verification).' : ' Provider not configured.';
        if (v.existingRun) note += ' A run already exists this month: this preview is not the existing run and does not create another.';
      }
      msg(note);
    }).catch(function () { msg('Could not load the payout preview. No changes made.'); });
  };
  $('prRunNow').onclick = function () { if (confirm('Create this month\'s payout run now?')) call('admin/payrun/run', 'POST', {}).then(done); };
  $('prCsv').onclick = function () {
    if (previewing) return msg('Review only. Reload to export a saved run.');
    if (DEMO) return msg('Sample data: no CSV.');
    var run = state && state.runs && state.runs[0]; if (!run) return msg('No run to export yet.');
    fetch(API + '/admin/payrun/export?month=' + run.month, { headers: { authorization: 'Bearer ' + token } }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'roamwise-payouts-' + run.month + '.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }).catch(function () { msg('Could not download the CSV.'); });
  };
  if (DEMO) { render(SAMPLE); return; }
  try { firebase.auth().onAuthStateChanged(function (u) { if (u) u.getIdToken().then(function (t) { token = t; load(); }); }); } catch (e) { msg('Sign-in is not available right now.'); }
})();
