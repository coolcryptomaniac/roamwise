/* /media-shop/reel/ — reel maker. Everything runs in the browser: the user's photos and clips are drawn on a 720×1280
 * canvas with RoamWise framing, a title, gentle zooms and an end card, scored with a RoamWise track, and recorded with
 * MediaRecorder (MP4 where the browser can, else WebM). Nothing is uploaded; no server cost.
 * Tracks: the audio of our own ad reels (already public on the site). Add more in TRACKS (any same-site audio or video). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TRACKS = [
    { id: 'opening', title: 'RoamWise opening theme', src: '/media-shop/ads/track-opening.mp3' },
    { id: 'rave', title: 'Rave to Hell', src: '/media-shop/ads/track-rave.mp3' },
    { id: 'ambient', title: 'RoamWise ambient theme', src: '/media-shop/ads/track-ambient.mp3' },
  ];
  var LOOKS = {
    night: { a: '#d9a85f', b: '#100b0d', ink: '#fff4e0' },
    rose: { a: '#da666b', b: '#1b0f12', ink: '#fff0f0' },
    teal: { a: '#59c3c3', b: '#0b1416', ink: '#eaffff' },
  };
  var W = 720, H = 1280, FPS = 30, MAX = 12;
  var cv = $('stage'), g = cv.getContext('2d'), items = [], busy = false, logo = new Image();
  logo.src = '/icons/icon-192.png';
  $('track').innerHTML = TRACKS.map(function (t) { return '<option value="' + t.id + '">' + t.title + '</option>'; }).join('');

  function say(t, bad) { $('msg').textContent = t; $('msg').className = 'msg' + (bad ? ' bad' : ''); }

  /* ---------- picking files ---------- */
  $('files').onchange = function () {
    var list = Array.prototype.slice.call(this.files || [], 0, MAX);
    items.forEach(function (it) { URL.revokeObjectURL(it.url); });
    items = list.filter(function (f) { return /^(image|video)\//.test(f.type) && f.size < 300 * 1024 * 1024; }).map(function (f) { return { type: f.type.indexOf('video') === 0 ? 'video' : 'image', url: URL.createObjectURL(f), name: f.name }; });
    $('thumbs').innerHTML = items.map(function (it) { return it.type === 'image' ? '<li><img alt="" src="' + it.url + '"></li>' : '<li class="vid"><video muted playsinline src="' + it.url + '"></video></li>'; }).join('');
    $('make').disabled = !items.length;
    say(items.length ? items.length + ' item' + (items.length === 1 ? '' : 's') + ' ready.' : 'Choose at least one photo or clip.');
    $('dl').hidden = true;
    if (items.length) preview();
  };

  function loadMedia(it) {
    return new Promise(function (res) {
      if (it.type === 'image') { var im = new Image(); im.onload = function () { it.el = im; res(it); }; im.onerror = function () { res(null); }; im.src = it.url; return; }
      var v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = it.url;
      v.onloadeddata = function () { it.el = v; res(it); }; v.onerror = function () { res(null); };
    });
  }

  /* ---------- drawing ---------- */
  function cover(el, t, zoom) {
    var sw = el.videoWidth || el.naturalWidth, sh = el.videoHeight || el.naturalHeight;
    if (!sw || !sh) return;
    var s = Math.max(W / sw, H / sh) * zoom, dw = sw * s, dh = sh * s;
    var dx = (W - dw) / 2 + Math.sin(t * 0.7) * 18, dy = (H - dh) / 2 + Math.cos(t * 0.5) * 22;
    g.drawImage(el, dx, dy, dw, dh);
  }
  function frame(look, t, title, progress) {
    var L = LOOKS[look] || LOOKS.night;
    var grd = g.createLinearGradient(0, H * 0.62, 0, H);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.72)');
    g.fillStyle = grd; g.fillRect(0, H * 0.62, W, H * 0.38);
    g.strokeStyle = L.a; g.lineWidth = 6; g.globalAlpha = 0.9; g.strokeRect(22, 22, W - 44, H - 44); g.globalAlpha = 1;
    g.fillStyle = L.a; g.fillRect(22, H - 30, (W - 44) * progress, 8);
    if (logo.complete && logo.naturalWidth) g.drawImage(logo, W - 112, 46, 64, 64);
    g.font = '700 26px "DM Sans", system-ui, sans-serif'; g.fillStyle = L.ink; g.textAlign = 'right'; g.fillText('RoamWise', W - 124, 88);
    if (title) {
      g.textAlign = 'left'; g.fillStyle = L.ink; g.font = '800 54px "DM Sans", system-ui, sans-serif';
      wrap(title, 52, H - 170, W - 104, 62);
      g.fillStyle = L.a; g.font = '700 24px "DM Sans", system-ui, sans-serif'; g.fillText('roamwise.co.in', 52, H - 70);
    }
  }
  function wrap(text, x, y, maxW, lh) {
    var words = String(text).split(/\s+/), line = '', lines = [];
    words.forEach(function (w) { var test = line ? line + ' ' + w : w; if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; });
    lines.push(line); lines = lines.slice(-2);
    lines.forEach(function (l, i) { g.fillText(l, x, y - (lines.length - 1 - i) * lh); });
  }
  function endCard(look, track, k) {
    var L = LOOKS[look] || LOOKS.night;
    g.fillStyle = L.b; g.globalAlpha = Math.min(1, k * 2); g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    if (logo.complete && logo.naturalWidth) g.drawImage(logo, W / 2 - 80, H / 2 - 230, 160, 160);
    g.textAlign = 'center'; g.fillStyle = L.ink; g.font = '800 58px "DM Sans", system-ui, sans-serif'; g.fillText('RoamWise', W / 2, H / 2 - 20);
    g.fillStyle = L.a; g.font = '600 28px "DM Sans", system-ui, sans-serif'; g.fillText('Plan · book · roam', W / 2, H / 2 + 30);
    g.fillStyle = L.ink; g.font = '500 24px "DM Sans", system-ui, sans-serif'; g.fillText('Music: ' + track.title + ' by Mohit Pandey', W / 2, H / 2 + 120);
    g.fillText('Made with roamwise.co.in/media-shop/reel', W / 2, H / 2 + 160);
  }

  /* Plan: equal slots for each item; the last 2 seconds are the end card. */
  function draw(t, total, look, title, track, loaded) {
    var body = total - 2, n = loaded.length, slot = body / n;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (t >= body) { endCard(look, track, (t - body) / 2); return; }
    var i = Math.min(n - 1, Math.floor(t / slot)), it = loaded[i], local = t - i * slot;
    if (it.type === 'video' && it.el.paused) { try { it.el.currentTime = 0; it.el.play(); } catch (e) { /* draws the first frame */ } }
    loaded.forEach(function (o, j) { if (j !== i && o.type === 'video' && !o.el.paused) o.el.pause(); });
    cover(it.el, t, 1.04 + (local / slot) * 0.08);
    if (local < 0.35 && i > 0) { g.fillStyle = 'rgba(0,0,0,' + (1 - local / 0.35) + ')'; g.fillRect(0, 0, W, H); }
    frame(look, t, title, t / body);
  }

  function preview() {
    Promise.all(items.map(loadMedia)).then(function (l) {
      l = l.filter(Boolean); if (!l.length) return;
      var tr = TRACKS.find(function (x) { return x.id === $('track').value; }) || TRACKS[0];
      draw(0.6, Number($('len').value), $('look').value, $('title').value.trim(), tr, l);
    });
  }
  ['track', 'len', 'look', 'title'].forEach(function (id) { $(id).addEventListener('change', function () { if (items.length) preview(); }); });

  function pickType() {
    var c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < c.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c[i])) return c[i];
    return '';
  }

  /* ---------- recording ---------- */
  $('make').onclick = function () {
    if (busy || !items.length) return;
    if (!window.MediaRecorder || !cv.captureStream) return say('This browser cannot record video. Try Chrome on Android or the latest Safari.', true);
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return say('This browser cannot mix audio. Try Chrome.', true);
    busy = true; $('make').disabled = true; $('dl').hidden = true; say('Getting your files and the music ready…');
    var total = Number($('len').value) || 15, look = $('look').value, title = $('title').value.trim();
    var track = TRACKS.find(function (x) { return x.id === $('track').value; }) || TRACKS[0];
    var ac = new AC();
    Promise.all([Promise.all(items.map(loadMedia)), fetch(track.src).then(function (r) { if (!r.ok) throw new Error('music'); return r.arrayBuffer(); }).then(function (b) { return new Promise(function (res, rej) { ac.decodeAudioData(b, res, rej); }); })])
      .then(function (got) {
        var loaded = got[0].filter(Boolean), buf = got[1];
        if (!loaded.length) throw new Error('files');
        var dest = ac.createMediaStreamDestination(), src = ac.createBufferSource(), gain = ac.createGain();
        src.buffer = buf; src.loop = true; src.connect(gain); gain.connect(dest);
        var stream = cv.captureStream(FPS); dest.stream.getAudioTracks().forEach(function (tk) { stream.addTrack(tk); });
        var type = pickType(), rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 4500000 } : undefined), chunks = [];
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          var mime = rec.mimeType || type || 'video/webm', blob = new Blob(chunks, { type: mime.split(';')[0] });
          var ext = /mp4/.test(mime) ? 'mp4' : 'webm', a = $('dl');
          if (a.href) URL.revokeObjectURL(a.href);
          a.href = URL.createObjectURL(blob); a.download = 'roamwise-reel.' + ext; a.hidden = false;
          say('Done! ' + Math.round(blob.size / 1024 / 1024 * 10) / 10 + ' MB ' + ext.toUpperCase() + '.' + (ext === 'webm' ? ' Instagram may ask to convert it; YouTube and WhatsApp take it as is.' : ''));
          loaded.forEach(function (o) { if (o.type === 'video') o.el.pause(); });
          try { ac.close(); } catch (e) { /* fine */ }
          busy = false; $('make').disabled = false;
        };
        var t0 = ac.currentTime + 0.15;
        gain.gain.setValueAtTime(0, t0); gain.gain.linearRampToValueAtTime(1, t0 + 0.6);
        gain.gain.setValueAtTime(1, t0 + total - 1.2); gain.gain.linearRampToValueAtTime(0, t0 + total);
        src.start(t0, Math.min(2, Math.max(0, buf.duration - total - 0.5)));
        rec.start(500);
        say('Recording your reel… keep this screen open (' + total + ' s).');
        (function tick() {
          var t = ac.currentTime - t0;
          if (t >= total) { try { src.stop(); } catch (e) { /* stopped */ } rec.stop(); return; }
          draw(Math.max(0, t), total, look, title, track, loaded);
          requestAnimationFrame(tick);
        })();
      })
      .catch(function (e) {
        busy = false; $('make').disabled = false; try { ac.close(); } catch (_) { /* fine */ }
        say(e && e.message === 'music' ? 'Could not load the music. Check your connection and try again.' : 'Could not open those files. Try different photos or shorter clips.', true);
      });
  };
})();
