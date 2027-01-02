/* /lauhmukut/screen/ : one licence, one computer, one time window. The browser makes a signing key that it can use but never hand out
 * (kept in IndexedDB, not extractable), so a copied code or link plays nothing on another computer. Rules: worker/lib/screening-rules.js. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev', $ = function (id) { return document.getElementById(id); };
  var keys = null, code = '', info = null, skew = 0, hls = null, sid = '', timers = [], idle = 0, tries = 0, cut = false, speed = 0, lock = null, film = $('film'), hall = $('hall');
  var b64 = function (buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var when = function (iso) { return new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  var clock = function (s) { s = Math.floor(s || 0); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; };
  function say(t) { $('msg').textContent = t || ''; }
  function tell(t) { $('hallMsg').textContent = t || ''; $('hallMsg').hidden = !t; }

  /* ---- this computer's own key ---- */
  function store(mode, fn) {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('rw-screen', 1); r.onupgradeneeded = function () { r.result.createObjectStore('k'); }; r.onerror = function () { no(r.error); };
      r.onsuccess = function () { var t = r.result.transaction('k', mode), q = fn(t.objectStore('k')); t.oncomplete = function () { r.result.close(); ok(q.result); }; t.onerror = function () { no(t.error); }; };
    });
  }
  function myKeys() {
    if (keys) return Promise.resolve(keys);
    return store('readonly', function (s) { return s.get('me'); }).then(function (k) {
      if (k) return k;
      return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']).then(function (n) { return store('readwrite', function (s) { return s.put(n, 'me'); }).then(function () { return n; }); });
    }).then(function (k) { keys = k; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); return k; });
  }
  function sign(text) { var ts = Date.now() + skew; return crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(text + '|' + ts)).then(function (s) { return { ts: ts, sig: b64(s) }; }); }

  function ask() {
    return myKeys().then(function (k) { return Promise.all([crypto.subtle.exportKey('jwk', k.publicKey), sign('open|' + code)]); }).then(function (a) {
      return fetch(API + '/cinema/screen/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code, key: { kty: a[0].kty, crv: a[0].crv, x: a[0].x, y: a[0].y }, ts: a[1].ts, sig: a[1].sig }) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || 'Please try again.'); skew = j.serverNow - Date.now(); return j; }); });
  }
  var mode = function () { var n = Date.now() + skew; return n < Date.parse(info.from) - 900000 ? 'test' : n > Date.parse(info.to) + 1800000 ? 'over' : 'show'; };
  function desk() {
    var m = mode(), c = $('checks'), add = function (good, t) { var li = document.createElement('li'); li.textContent = (good ? '✓ ' : '✕ ') + t; if (!good) li.className = 'no'; c.append(li); };
    $('codeForm').hidden = true; $('ready').hidden = false; $('venue').textContent = info.venue + ', ' + info.city; $('slot').textContent = when(info.from) + ' to ' + when(info.to);
    $('state').textContent = m === 'show' ? 'The doors are open. Press Start when the audience is ready.' : m === 'over' ? 'The time for this show has ended.' : 'Check mode: the first five minutes play now. The full film opens at ' + when(new Date(Date.parse(info.from) - 900000)) + '.';
    $('start').textContent = m === 'show' ? 'Start the film' : 'Check the picture'; $('start').disabled = m === 'over';
    c.replaceChildren(); add(true, 'This computer holds the licence'); add(!!(window.Hls && window.Hls.isSupported()) || !!info.drm, 'This browser can play the film');
    add(screen.width * (window.devicePixelRatio || 1) >= 1900, 'Picture: ' + Math.round(screen.width * (window.devicePixelRatio || 1)) + ' × ' + Math.round(screen.height * (window.devicePixelRatio || 1)) + (screen.width * (window.devicePixelRatio || 1) >= 1900 ? '' : '. Full HD, 1920 × 1080, looks better'));
    if (speed) add(speed >= 10, 'Internet, measured while playing: about ' + speed + ' Mbps' + (speed >= 10 ? '' : '. Use a faster line for the full picture'));
    var at = 0; try { at = Number(localStorage.getItem('rwScreenPos.' + code)) || 0; } catch (e) { /* not kept */ }
    $('fromRow').hidden = m !== 'show' || at < 60 || !!info.drm; $('fromT').textContent = clock(at); $('from').checked = at >= 60; $('from').value = at;
  }
  $('codeForm').onsubmit = function (e) {
    e.preventDefault(); code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!code) return say('Type your screening code.');
    if (!window.indexedDB || !window.crypto || !crypto.subtle) return say('This browser cannot hold a licence. Please use a current Chrome, Edge or Safari.');
    $('go').disabled = true; say('Checking…');
    ask().then(function (j) { info = j; say(''); desk(); }, function (x) { say(x.name === 'InvalidStateError' || x.name === 'SecurityError' ? 'Please use a normal window, not a private one.' : x.message === 'Failed to fetch' ? 'No connection. Check the internet and try again.' : x.message); }).then(function () { $('go').disabled = false; });
  };
  $('tone').onclick = function () {
    var A = window.AudioContext || window.webkitAudioContext, a = new A();
    [-1, 1].forEach(function (side, i) { var o = a.createOscillator(), g = a.createGain(), p = a.createStereoPanner(), t = a.currentTime + i * 1.2; o.frequency.value = i ? 554 : 440; p.pan.value = side; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25, t + .05); g.gain.linearRampToValueAtTime(0, t + .9); o.connect(g).connect(p).connect(a.destination); o.start(t); o.stop(t + 1); });
    $('state').textContent = 'You should hear the left speaker, then the right.';
  };

  /* ---- the show ---- */
  function keep() { if (navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () {}); }
  function wake() { hall.classList.add('awake'); clearTimeout(idle); idle = setTimeout(function () { hall.classList.remove('awake'); }, 2500); }
  function place() { var m = $('mark'), x = 3 + Math.random() * 60, y = 4 + Math.random() * 88; m.style.left = x + '%'; m.style.top = y + '%'; }
  function save() { if (info && mode() === 'show' && film.currentTime > 5) try { localStorage.setItem('rwScreenPos.' + code, Math.floor(film.currentTime)); } catch (e) { /* not kept */ } }
  function end(t) {
    save(); timers.forEach(clearInterval); timers = []; if (hls) { if (film.currentTime > 5) speed = Math.round(hls.bandwidthEstimate / 1e6); hls.destroy(); hls = null; } film.removeAttribute('src'); film.load(); $('drmBox').replaceChildren(); hall.hidden = true; if (lock) lock.release();
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {}); desk(); if (t) $('state').textContent = t;
  }
  function play(j, at) {
    info = j; sid = j.sid; var H = window.Hls, mine;
    if (j.drm) { var f = document.createElement('iframe'); f.allow = 'encrypted-media; autoplay; fullscreen'; f.src = 'https://player.vdocipher.com/v2/?otp=' + encodeURIComponent(j.drm.otp) + '&playbackInfo=' + encodeURIComponent(j.drm.playbackInfo) + '&autoplay=true'; f.referrerPolicy = 'origin'; $('drmBox').replaceChildren(f); $('mark').textContent = ''; tell(''); return; }
    $('mark').textContent = j.mark; place();
    mine = hls = new H({ enableWorker: true, startPosition: at, maxBufferLength: 360, maxMaxBufferLength: 420, maxBufferSize: 350 * 1000 * 1000, backBufferLength: 30, startLevel: -1,
      xhrSetup: function (xhr, url) {
        var m = /\/cinema\/key\/([a-z0-9-]+)\/(\d+p)\/(\d+)$/.exec(url); if (!m) return undefined;
        return sign('key|' + code + '|' + sid + '|' + m[2] + '|' + m[3]).then(function (s) { xhr.open('GET', API + '/cinema/screen/key/' + m[1] + '/' + m[2] + '/' + m[3] + '?code=' + code + '&sid=' + sid + '&ts=' + s.ts + '&sig=' + s.sig, true); });
      } });
    hls.on(H.Events.MANIFEST_PARSED, function () { film.play().catch(function () { tell('Press space to start.'); }); });
    hls.on(H.Events.FRAG_BUFFERED, function () { tries = 0; });
    hls.on(H.Events.ERROR, function (_e, d) {
      if (mine !== hls) return; var c = d.response && d.response.code;
      if (d.details === H.ErrorDetails.KEY_LOAD_ERROR && c === 409) return end('The show was opened again in another window. Use that one.');
      if (d.details === H.ErrorDetails.KEY_LOAD_ERROR && c === 403) { if (film.currentTime < film.duration - 30 && film.buffered.length && film.buffered.end(film.buffered.length - 1) - film.currentTime > 4) { mine.stopLoad(); cut = true; return; } return end(mode() === 'test' ? 'Check finished. Picture and sound work.' : 'The licence has ended.'); }
      if (!d.fatal) return;
      if (d.type === H.ErrorTypes.MEDIA_ERROR && tries < 4) { tries++; return mine.recoverMediaError(); }
      /* The line dropped, or the link grew old: come back by ourselves, at the same place. */
      if (tries++ > 40) return end('The connection did not come back. Check the internet, then press Start and carry on from the same place.');
      var pos = film.currentTime || at; tell('Reconnecting…'); mine.destroy(); if (mine === hls) hls = null;
      setTimeout(function () { if (hall.hidden) return; ask().then(function (n) { play(n, pos); }, function () { mine = null; retry(pos); }); }, 1500);
    });
    hls.loadSource(j.src); hls.attachMedia(film);
  }
  function retry(pos) { if (tries++ > 40) return end('The connection did not come back. Check the internet, then press Start and carry on from the same place.'); setTimeout(function () { if (!hall.hidden) ask().then(function (n) { play(n, pos); }, function () { retry(pos); }); }, 4000); }
  $('start').onclick = function () {
    var at = !$('fromRow').hidden && $('from').checked ? Number($('from').value) : 0; tries = 0; cut = false; hall.hidden = false; tell('Loading…'); wake(); keep();
    if (hall.requestFullscreen) hall.requestFullscreen().catch(function () {}); else if (hall.webkitRequestFullscreen) hall.webkitRequestFullscreen();
    ask().then(function (j) { play(j, at); timers = [setInterval(place, 90000), setInterval(save, 5000), setInterval(function () { if (!j.drm && !hls && tries === 0) return; var c = getComputedStyle($('mark')); if (!j.drm && (c.display === 'none' || c.visibility !== 'visible' || Number(c.opacity) < .1 || !$('mark').isConnected)) end('The show stopped because the page was changed. Reload it.'); }, 5000)]; }, function (x) { end(x.message); });
  };
  film.onplaying = function () { tell(''); }; film.onwaiting = function () { if (cut) end(mode() === 'test' ? 'Check finished. Picture and sound work.' : 'The licence for this show has ended or was stopped.'); else tell('Loading…'); };
  film.onended = function () { try { localStorage.removeItem('rwScreenPos.' + code); } catch (e) { /* nothing kept */ } end('The film has ended. Thank you for showing it.'); };
  $('leave').onclick = function () { end(); };
  ['mousemove', 'touchstart'].forEach(function (e) { hall.addEventListener(e, wake, { passive: true }); }); hall.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !hall.hidden) keep(); });
  document.addEventListener('keydown', function (e) {
    if (hall.hidden || (info && info.drm)) return;
    if (e.key === ' ') { e.preventDefault(); if (film.paused) film.play(); else film.pause(); } else if (e.key === 'ArrowRight') film.currentTime += 10; else if (e.key === 'ArrowLeft') film.currentTime -= 10;
    else if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else if (hall.requestFullscreen) hall.requestFullscreen(); }
  });
})();
