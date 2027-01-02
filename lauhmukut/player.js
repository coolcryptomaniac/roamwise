/* RoamWise cinema player: encrypted HLS from our own server. The unlocking keys are asked for every few minutes with the viewer's own
 * sign-in, so a shared link plays nothing and only one screen per account works. window.RWCinemaPlayer(opts) → { open, stop }. */
(function () {
  'use strict';
  window.RWCinemaPlayer = function (o) {
    var $ = function (id) { return document.getElementById(id); };
    var v = $('video'), screen = $('screen'), stamp = $('stamp'), veil = $('veil'), hls = null, cur = null, timers = [], idleT = 0, dragging = false, renewals = 0, drops = 0, waiting = 0;
    var clock = function (s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; };
    var saveKey = function () { return 'rwCinemaPos.' + (cur ? cur.asset : ''); };
    var load = function () { try { return Number(localStorage.getItem(saveKey())) || 0; } catch (e) { return 0; } };
    var save = function () { if (cur && v.currentTime > 5) try { localStorage.setItem(saveKey(), v.currentTime > v.duration - 20 ? 0 : Math.floor(v.currentTime)); } catch (e) { /* private mode */ } };
    function cover(t) { veil.textContent = t || ''; veil.hidden = !t; }
    function stop(msg) {
      save(); timers.forEach(clearInterval); timers = [];
      if (hls) { hls.destroy(); hls = null; }
      v.removeAttribute('src'); v.load(); cur = null; cover(msg);
    }
    /* The stamp moves around the picture. Playback pauses if it is hidden or removed. */
    function moveStamp() {
      if (!cur) return;
      var w = Math.max(0, screen.clientWidth - stamp.offsetWidth - 12), h = Math.max(0, screen.clientHeight - stamp.offsetHeight - 70);
      stamp.style.transform = 'translate(' + (6 + Math.random() * w) + 'px,' + (6 + Math.random() * h) + 'px)';
    }
    function guard() {
      if (!cur) return;
      var c = stamp.isConnected ? getComputedStyle(stamp) : null;
      if (!c || c.display === 'none' || c.visibility !== 'visible' || Number(c.opacity) < 0.2 || stamp.textContent !== cur.stamp || stamp.parentNode !== screen) stop('Playback stopped. Reload the page to continue.');
    }
    function beat() {
      if (!cur || v.paused) return;
      var c = cur;
      o.api('/cinema/beat', { asset: c.asset, sid: c.sid }).then(function (r) { if (cur === c && (r.status === 402 || r.status === 409)) stop(r.body.message); });
    }
    function begin(asset, s, at) {
      cur = { asset: asset, sid: s.sid, stamp: s.stamp };
      stamp.textContent = s.stamp; cover('Loading…');
      hls = new window.Hls({ enableWorker: true, maxBufferLength: 90, maxMaxBufferLength: 180, startPosition: at,
        xhrSetup: function (xhr, url) {
          if (url.indexOf('/cinema/key/') < 0) return undefined;
          return o.token().then(function (t) { xhr.open('GET', url + '?sid=' + encodeURIComponent(s.sid), true); xhr.setRequestHeader('authorization', 'Bearer ' + t); });
        } });
      var mine = hls, H = window.Hls;
      hls.on(H.Events.MANIFEST_PARSED, function () {
        var q = $('quality'); q.length = 1;
        mine.levels.forEach(function (l, i) { q.add(new Option(l.height + 'p', i)); });
        v.play().catch(function () { cover(''); });   // autoplay refused: the play button is on screen
      });
      hls.on(H.Events.FRAG_BUFFERED, function () { drops = 0; });
      hls.on(H.Events.ERROR, function (_e, d) {
        if (mine !== hls) return;
        var code = d.response && d.response.code;
        if (d.details === H.ErrorDetails.KEY_LOAD_ERROR && (code === 402 || code === 409)) return stop(code === 409 ? 'This is now playing on another screen. Press play below to watch here.' : 'Your viewing time has ended.');
        if (!d.fatal) return;
        if (d.type === H.ErrorTypes.MEDIA_ERROR && renewals < 3) { renewals++; return mine.recoverMediaError(); }
        /* An old link (after a long pause): ask for a new session and carry on from the same place. */
        if (code === 403 && renewals < 3) { renewals++; var pos = v.currentTime, a = cur.asset; stop('Reconnecting…'); return open(a, pos); }
        resume(cur.asset, v.currentTime || at);
      });
      hls.loadSource(s.src); hls.attachMedia(v);
      timers = [setInterval(moveStamp, 9000), setInterval(guard, 3000), setInterval(beat, 300000), setInterval(save, 10000)];
      moveStamp();
    }
    /* The connection dropped: wait for it, then carry on from the same place, without asking the viewer to do anything. */
    function resume(asset, pos) {
      if (drops++ > 30) { stop('The connection did not come back. Check your internet and press Play above; the film starts from the same place.'); return; }
      stop('Your connection dropped. Coming back to the same place…'); var turn = ++waiting;
      setTimeout(function go() { if (turn !== waiting || cur) return; if (navigator.onLine === false) return setTimeout(go, 3000); open(asset, pos); }, Math.min(1500 + drops * 500, 8000));
    }
    function open(asset, at) {
      if (!window.Hls || !window.Hls.isSupported()) { cover('This browser cannot play protected films. On an iPhone, update to iOS 17.1 or later, or use Chrome on a computer or Android phone.'); return Promise.resolve(); }
      if (at == null) { renewals = 0; drops = 0; waiting++; stop('Loading…'); }
      return o.api('/cinema/session', { asset: asset }).then(function (r) {
        if (!r.ok) { cover(r.body.message || 'This is not available right now.'); return; }
        cur = { asset: asset }; begin(asset, r.body, at == null ? load() : at);
      }).catch(function () { resume(asset, at == null ? undefined : at); });
    }

    var toggle = function () { if (!cur) return; if (v.paused) v.play().catch(function () {}); else v.pause(); };
    var wake = function () { screen.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(function () { if (!v.paused) screen.classList.add('idle'); }, 3000); };
    var shown = function () { $('time').textContent = clock(v.currentTime) + ' / ' + clock(v.duration); if (!dragging && v.duration) $('seek').value = Math.round(v.currentTime / v.duration * 1000); $('seek').setAttribute('aria-valuetext', clock(v.currentTime)); };
    $('play').onclick = toggle; v.onclick = function () { if (screen.classList.contains('idle')) wake(); else toggle(); };
    v.onplay = function () { $('play').textContent = '⏸'; $('play').setAttribute('aria-label', 'Pause'); wake(); };
    v.onpause = function () { $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play'); save(); wake(); };
    v.onplaying = function () { cover(''); }; v.onwaiting = function () { if (cur) cover('Loading…'); };
    v.ontimeupdate = shown; v.ondurationchange = shown;
    $('seek').oninput = function () { dragging = true; wake(); if (v.duration) $('time').textContent = clock(this.value / 1000 * v.duration) + ' / ' + clock(v.duration); };
    $('seek').onchange = function () { dragging = false; if (v.duration) v.currentTime = this.value / 1000 * v.duration; };
    $('mute').onclick = function () { v.muted = !v.muted; this.textContent = v.muted ? '🔇' : '🔊'; this.setAttribute('aria-label', v.muted ? 'Unmute' : 'Mute'); };
    $('quality').onchange = function () { if (hls) hls.nextLevel = Number(this.value); };
    /* Full screen is on the box, not the video, so the stamp stays on the picture. iPhones have no such mode, so the box fills the page. */
    $('full').onclick = function () {
      if (document.fullscreenElement) return document.exitFullscreen();
      if (screen.requestFullscreen) return screen.requestFullscreen().catch(function () { screen.classList.toggle('fill'); });
      screen.classList.toggle('fill');
    };
    ['mousemove', 'touchstart', 'focusin'].forEach(function (e) { screen.addEventListener(e, wake, { passive: true }); });
    screen.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) {
      if (!cur || /^(INPUT|SELECT|BUTTON|TEXTAREA|SUMMARY)$/.test(e.target.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowRight') v.currentTime += 10; else if (e.key === 'ArrowLeft') v.currentTime -= 10; else if (e.key === 'Escape') screen.classList.remove('fill');
    });
    window.addEventListener('pagehide', save);
    v.onended = function () { save(); if (o.onEnd && cur) o.onEnd(cur.asset); };
    return { open: open, stop: function (m) { waiting++; stop(m); }, seek: function (t) { if (cur && v.duration) { v.currentTime = Math.max(0, Math.min(v.duration - 1, t)); v.play().catch(function () {}); wake(); } }, clock: clock };
  };
})();
