/* Immersive mandir page controller (classic script). Wires the #mandir section: temple picker,
   on-demand 3-D/VR engine (dynamic import), synthesised sound, Panditji voice + voice commands,
   pooja and katha sequences. Access reads the existing RWBhaktiAccess / Pro helpers; it never grants. */
(function (root) {
  'use strict';
  var M = root.RWMandir, doc = root.document, $ = function (id) { return doc.getElementById(id); };
  var ENGINE = new URL('engine.mjs', (doc.currentScript && doc.currentScript.src) || new URL('../features/digital-bhakti/mandir/ui.js', doc.baseURI)).href;
  if (!M || !$('mandir')) return;
  var audio = new M.Audio(), voice = new M.voice.Voice(), engine = null, loading = null, temple = M.temples.get(new URLSearchParams(root.location.search).get('mandir'));
  var run = { gen: 0, steps: [], i: 0, active: false, skip: null }, opts = { voice: false, muted: false }, look = {};
  var params = new URLSearchParams(root.location.search), wantDeity = params.get('deity'), forTemple = null;
  function lang() { return doc.documentElement.lang === 'hi' ? 'hi' : 'en'; }
  function t(k, v) { return M.t(k, lang(), v); }
  function el(tag, text, cls) { var e = doc.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function say(text) { $('mandir-caption').textContent = text; }
  function level(n) {
    var A = root.RWBhaktiAccess, UI = root.RWKainchiUI;
    return !!((A && A.allowed(n)) || (UI && UI.isBhaktiPro && UI.isBhaktiPro() && n <= 2));
  }
  function signedIn() { return !!(root.RWBhaktiAccess && root.RWBhaktiAccess.user); }

  /* ---------- copy + controls ---------- */
  function paint() {
    doc.querySelectorAll('#mandir [data-m]').forEach(function (n) { n.textContent = t(n.dataset.m); });
    doc.querySelectorAll('#mandir option[data-m-opt]').forEach(function (o) { o.textContent = t(o.dataset.mOpt); });
    $('mandir-note').textContent = (lang() === 'hi' ? temple.noteHi : temple.noteEn);
    $('mandir-visit').href = temple.page;
    $('mandir-aarti').textContent = t(engine && run.aarti ? 'aarti_stop' : 'aarti');
    var box = $('mandir-temples'); box.textContent = '';
    M.temples.all().forEach(function (x) {
      var b = el('button', lang() === 'hi' ? x.hi : x.en, x.id === temple.id ? '' : 'quiet'); b.type = 'button'; b.dataset.temple = x.id;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(x.id === temple.id)); b.addEventListener('click', function () { choose(x.id); }); box.appendChild(b);
    });
    var lib = $('mandir-katha'), keep = lib.value; lib.textContent = '';
    M.katha.byDeity(temple.deity).forEach(function (k) { var o = el('option', (lang() === 'hi' ? k.hi : k.en) + ' · ' + k.source); o.value = k.id; lib.appendChild(o); });
    if (keep && M.katha.get(keep)) lib.value = keep;
    var ai = $('mandir-ai-topic'); if (!ai.options.length) M.katha.AI_TOPICS.forEach(function (x) { var o = el('option', x); o.value = x; ai.appendChild(o); });
    $('mandir-deity').value = M.pooja.DEITIES[wantDeity] ? wantDeity : temple.deity; minutes(); yatra();
  }
  /* Arriving from a planner/Tusk offer (?for=kedarnath): name the yatra and point to the temple's official site. */
  function yatra() {
    var box = $('mandir-yatra'), y = forTemple; box.textContent = ''; box.hidden = !y; if (!y) return;
    box.appendChild(el('strong', t('yatra', { place: lang() === 'hi' ? y.hi : y.en }) + ' '));
    if (y.official) { box.appendChild(doc.createTextNode(t('yatra_official') + ' ')); var a = el('a', y.official.name + ' ↗'); a.href = y.official.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; box.appendChild(a); }
  }
  function minutes() {
    var steps = poojaSteps(); $('mandir-minutes').textContent = t('minutes', { n: Math.max(1, Math.round(M.pooja.duration(steps) / 60)) });
  }
  function choose(id) {
    var next = M.temples.get(id); if (next.id === temple.id && engine) return; temple = next; stopRun();
    try { var u = new URL(root.location.href); u.searchParams.set('mandir', temple.id); root.history.replaceState(null, '', u); } catch (e) { /* file:// */ }
    paint(); if (engine) { engine.dispose(); engine = null; open(); }
  }

  /* ---------- 3-D engine (lazy) ---------- */
  function hooks() {
    return {
      label: lang() === 'hi' ? temple.hi : temple.en,
      wake: function () { audio.start(); },
      onStrike: function (s, at) { audio.bell(s, at); },
      onBeat: function () { audio.manjira(); }, onTurn: function () { audio.bell(0.5); },
      onOffer: function () { audio.bell(0.25); }, shankh: function () { audio.shankh(3.5); },
      listen: function (p, f, u) { audio.listen(p, f, u); },
      onXR: function (on) { $('mandir-stage').classList.toggle('in-xr', on); },
      onCredit: function (text, page) { var a = $('mandir-credit'); a.textContent = t('credit') + ' ' + text; a.href = page; a.hidden = false; }
    };
  }
  function open() {
    if (engine) return Promise.resolve(engine); if (loading) return loading; audio.start(); say(t('loading')); $('mandir-stage').classList.add('is-loading');
    loading = import(ENGINE).then(function (mod) {
      return mod.mount($('mandir-view'), temple, hooks(), look).then(function (e) { engine = e; return mod; });
    }).then(function (mod) {
      $('mandir-stage').classList.add('is-live'); say(t('ready')); lookNote();
      root.setTimeout(function () { if (!run.active && $('mandir-caption').textContent === t('ready')) say(''); }, 8000);
      return mod.xrSupported();
    }).then(function (xr) { $('mandir-vr').hidden = false; $('mandir-vr').dataset.supported = String(!!xr); }).catch(function (e) {
      say(t('no3d')); $('mandir-stage').classList.add('no-3d'); if (root.console) root.console.warn('mandir', e && e.message);
    }).then(function () { loading = null; $('mandir-stage').classList.remove('is-loading'); });
    return loading;
  }
  function setLook(o) {
    Object.keys(o).forEach(function (k) { if (o[k] === 'auto') delete look[k]; else look[k] = o[k]; var s = $('mandir-' + k); if (s) s.value = o[k]; });
    open().then(function () { if (engine) { engine.setLook(look); lookNote(); } });
  }
  function lookNote() { var s = engine && engine.look; if (s) $('mandir-look').textContent = t('tod_' + s.tod) + ' · ' + t('utsav_' + s.utsav) + ' · ' + t('weather_' + s.weather) + (s.note ? ' — ' + s.note : ''); }
  function act(a) { if (engine) engine.act(a); if (a === 'shankh' && !engine) audio.shankh(3); if (a === 'bell' && !engine) audio.bell(0.8); }

  /* ---------- sequence runner (pooja / katha) ---------- */
  function poojaSteps() {
    return M.pooja.compose({ deity: $('mandir-deity').value, depth: $('mandir-depth').value, japa: $('mandir-japa').value,
      name: $('mandir-name').value, intent: $('mandir-intent').value, lang: lang() });
  }
  function list(steps) {
    var ol = $('mandir-script'); ol.textContent = '';
    steps.forEach(function (s, i) { var li = el('li'); li.appendChild(el('strong', s.title + ' ')); li.appendChild(el('span', s.text)); if (s.ai) li.appendChild(el('em', ' · ' + t('ai_label'))); li.dataset.i = i; ol.appendChild(li); });
  }
  function wait(ms, gen) { return new Promise(function (r) { var id = root.setTimeout(r, ms); run.skip = function () { root.clearTimeout(id); r(); }; if (gen !== run.gen) r(); }); }
  async function play(steps) {
    stopRun(); var gen = ++run.gen; run.steps = steps; run.active = true; list(steps); audio.start(); if (!engine) open();
    $('mandir-stop').disabled = false; $('mandir-next').disabled = false; if (engine) engine.act('reset');
    for (run.i = 0; run.i < steps.length; run.i += 1) {
      if (gen !== run.gen) return; var s = steps[run.i];
      doc.querySelectorAll('#mandir-script li').forEach(function (li) { li.classList.toggle('now', Number(li.dataset.i) === run.i); });
      $('mandir-step').textContent = t('step', { i: run.i + 1, n: steps.length }); say(s.title + ' — ' + s.text); act(s.action);
      if (s.action === 'aarti') { run.aarti = true; audio.droneOn(temple.tonic); }
      var started = Date.now();
      if (opts.voice && !opts.muted) await voice.say(s.text, { lang: s.lang, style: s.style });
      var left = s.seconds * 1000 * (opts.voice ? 0.35 : 1) - (Date.now() - started); if (left > 0) await wait(left, gen);
      if (s.action === 'aarti' && engine) engine.act('stop');
    }
    if (gen === run.gen) { say(t('done')); act('bell'); finish(); }
  }
  function finish() { run.active = false; run.aarti = false; $('mandir-stop').disabled = true; $('mandir-next').disabled = true; $('mandir-step').textContent = ''; paint(); }
  function stopRun() { run.gen += 1; voice.cancel(); if (run.skip) run.skip(); if (engine && run.aarti) engine.act('stop'); finish(); }
  function next() { voice.cancel(); if (run.skip) run.skip(); }

  /* ---------- voice commands ---------- */
  function command(c) {
    if (c.deity) { var match = M.temples.all().find(function (x) { return x.deity === c.deity; }); if (match && match.id !== temple.id) choose(match.id); }
    switch (c.action) {
      case 'stop': stopRun(); act('stop'); audio.droneOff(); break;
      case 'bell': case 'shankh': case 'flowers': act(c.action); break;
      case 'aarti': toggleAarti(true); break;
      case 'katha': playKatha(); break;
      case 'pooja': play(poojaSteps()); break;
      case 'drone': audio.drone ? audio.droneOff() : audio.droneOn(temple.tonic); break;
      case 'vr': $('mandir-vr').click(); break;
      case 'next': next(); break;
      case 'temple': open(); break;
      case 'look': setLook(c.look); break;
    }
  }
  function toggleListen() {
    var b = $('mandir-listen');
    if (voice.listener) { voice.unlisten(); b.setAttribute('aria-pressed', 'false'); $('mandir-listen-state').textContent = t('listen_off'); return; }
    var ok = voice.listen(lang(), command, function (state) {
      b.setAttribute('aria-pressed', String(state === 'on')); $('mandir-listen-state').textContent = t(state === 'on' ? 'listen_on' : state === 'denied' ? 'listen_denied' : 'listen_off');
    });
    if (!ok) $('mandir-listen-state').textContent = t('listen_off');
  }
  function toggleAarti(force) {
    open().then(function () {
      run.aarti = force === true ? true : !run.aarti; if (engine) engine.act(run.aarti ? 'aarti' : 'stop');
      if (run.aarti) audio.droneOn(temple.tonic); else audio.droneOff(); paint();
    });
  }
  function playKatha() {
    var k = M.katha.get($('mandir-katha').value) || M.katha.byDeity(temple.deity)[0], steps = M.katha.steps(k, lang());
    if (!level(4)) { steps = steps.slice(0, 1); say(t('katha_preview')); }
    play(steps);
  }
  function composeKatha() {
    var status = $('mandir-ai-status');
    if (!signedIn() || !level(4)) { status.textContent = t('ai_lock'); return; }
    status.textContent = t('composing'); $('mandir-ai-go').disabled = true;
    M.katha.compose($('mandir-ai-topic').value, lang()).then(function (steps) { status.textContent = t('ai_label'); play(steps); })
      .catch(function (e) { status.textContent = e && e.message ? e.message : t('ai_lock'); })
      .then(function () { $('mandir-ai-go').disabled = false; });
  }

  /* ---------- wiring ---------- */
  function on(id, fn) { $(id).addEventListener('click', fn); }
  on('mandir-enter', function () { open(); });
  ['bell', 'shankh', 'flowers'].forEach(function (a) { on('mandir-' + a, function () { audio.start(); open().then(function () { act(a); }); }); });
  on('mandir-aarti', function () { toggleAarti(); });
  on('mandir-drone', function () { audio.start(); var p = audio.drone; p ? audio.droneOff() : audio.droneOn(temple.tonic); $('mandir-drone').setAttribute('aria-pressed', String(!p)); });
  on('mandir-listen', toggleListen);
  on('mandir-gyro', function () { open().then(function () { if (!engine) return; engine.setGyro(!engine.gyro).then(function (g) { $('mandir-gyro').setAttribute('aria-pressed', String(g)); }); }); });
  on('mandir-cardboard', function () { open().then(function () { if (engine) engine.setStereo(!engine.stereo).then(function (s) { $('mandir-cardboard').setAttribute('aria-pressed', String(s)); }); }); });
  on('mandir-vr', function () {
    open().then(function () { if (!engine) return; if ($('mandir-vr').dataset.supported !== 'true') { say(t('vr_none')); return; }
      engine.enterVR().catch(function () { say(t('vr_none')); }); });
  });
  on('mandir-start', function () {
    if ($('mandir-depth').value === 'shodasha' && !level(2)) { say(t('shodasha_lock')); $('mandir-depth').value = 'pancha'; minutes(); return; }
    play(poojaSteps());
  });
  on('mandir-stop', function () { stopRun(); audio.droneOff(); });
  on('mandir-next', next); on('mandir-katha-go', playKatha); on('mandir-ai-go', composeKatha);
  $('mandir-voice').addEventListener('change', function (e) { opts.voice = e.target.checked; if (!opts.voice) voice.cancel(); });
  $('mandir-online').addEventListener('change', function (e) { voice.allowOnline = e.target.checked; });
  $('mandir-mute').addEventListener('change', function (e) { opts.muted = e.target.checked; audio.mute(opts.muted); if (opts.muted) voice.cancel(); });
  ['mandir-deity', 'mandir-depth', 'mandir-japa'].forEach(function (id) { $(id).addEventListener('change', minutes); });
  ['tod', 'utsav', 'weather'].forEach(function (k) { $('mandir-' + k).addEventListener('change', function (e) { var o = {}; o[k] = e.target.value; setLook(o); }); });
  opts.voice = $('mandir-voice').checked; voice.allowOnline = $('mandir-online').checked; opts.muted = $('mandir-mute').checked; // ticked before scripts loaded
  $('mandir-listen').hidden = !voice.canListen(); $('mandir-voice').disabled = !voice.canSpeak();
  new root.MutationObserver(function () { stopRun(); voice.unlisten(); paint(); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['lang'] });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) { voice.stopAll(); stopRun(); audio.droneOff(); } });
  root.addEventListener('pagehide', function () { voice.stopAll(); stopRun(); audio.stop(); if (engine) { engine.dispose(); engine = null; } });
  paint();
  if (params.get('for') && root.RWSacredOffer) root.RWSacredOffer.load().then(function () { forTemple = root.RWSacredOffer.find(params.get('for')); yatra(); }, function () { /* offline: no note */ });
  M.ui = { open: open, play: play, stop: stopRun, command: command, get engine() { return engine; }, get temple() { return temple; }, poojaSteps: poojaSteps };
})(window);
