/* /lauhmukut/ : the released songs (songs.json) and photos/videos with a review. Server text is set with textContent only.
 * Photos are redrawn in the browser before they leave the phone: smaller, and without the place and time stored inside the file. */
(function () {
  'use strict';
  var MAX_PHOTOS = 3, MAX_VIDEO = 80 * 1048576, FILE_RE = /^[0-9a-f]{24}\/[pv]-[0-9a-f]{24}\.\w{3,4}$/;
  function start(o) {
    var $ = o.$, el = o.el, files = [];
    /* ---- songs ---- */
    function play(t) {
      var f = document.createElement('iframe'), box = $('songPlayer');
      f.title = 'Play ' + t.name + ' on Spotify'; f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen'; f.loading = 'lazy';
      f.src = 'https://open.spotify.com/embed/track/' + t.spotify; f.height = 152;
      box.replaceChildren(f); box.hidden = false; box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    fetch('songs.json').then(function (r) { return r.json(); }).then(function (d) {
      d.tracks.forEach(function (t) {
        var li = el('li'), b = el('button', 'cover'), im = el('img'), row = el('p', 'links'); b.type = 'button'; b.setAttribute('aria-label', 'Play ' + t.name);
        im.src = 'https://i.scdn.co/image/ab67616d00001e02' + t.cover; im.alt = ''; im.loading = 'lazy'; im.width = im.height = 300; im.onerror = function () { im.remove(); };
        b.append(im, el('span', 'pl', '▶')); b.onclick = function () { play(t); };
        [['Spotify', t.spotify && 'https://open.spotify.com/track/' + t.spotify], ['YouTube', t.youtube && 'https://music.youtube.com/watch?v=' + t.youtube]].forEach(function (x) { if (!x[1]) return; var a = el('a', '', x[0]); a.href = x[1]; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', t.name + ' on ' + x[0]); row.append(a); });
        li.append(b, el('p', 'nm', t.name), row); $('songs').append(li);
      });
    }).catch(function () { $('songs').append(el('li', 'muted', 'The songs could not load. Use the buttons below.')); });

    /* ---- review attachments ---- */
    var isVideo = function (f) { return /^video\//.test(f.type); };
    function draw() {
      $('revThumbs').replaceChildren();
      files.forEach(function (f, i) {
        var box = el('div', 'thumb'), url = URL.createObjectURL(f), m = el(isVideo(f) ? 'video' : 'img'); m.src = url; if (isVideo(f)) { m.muted = true; m.preload = 'metadata'; } else m.alt = '';
        var x = el('button', '', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + f.name); x.onclick = function () { files.splice(i, 1); draw(); };
        box.append(m, x); $('revThumbs').append(box);
      });
      $('revOkRow').hidden = !files.length;
    }
    $('revFiles').onchange = function () {
      var note = '';
      Array.prototype.forEach.call(this.files, function (f) {
        if (isVideo(f)) { if (f.size > MAX_VIDEO) note = 'That video is over 80 MB. Trim it to about 30 to 60 seconds.'; else if (files.some(isVideo)) note = 'One video only.'; else files.push(f); }
        else if (/^image\/(jpeg|png|webp)$/.test(f.type)) { if (files.filter(function (x) { return !isVideo(x); }).length >= MAX_PHOTOS) note = 'Up to 3 photos.'; else files.push(f); }
        else note = 'Use JPG, PNG or WebP photos, or an MP4, MOV or WebM video.';
      });
      this.value = ''; $('revMsg').textContent = note; draw();
    };
    function shrink(f) {
      return new Promise(function (ok, no) {
        var im = new Image(), u = URL.createObjectURL(f);
        im.onerror = function () { no(new Error('bad image')); };
        im.onload = function () {
          var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
          c.toBlob(function (b) { if (b) ok(b); else no(new Error('bad image')); }, 'image/jpeg', 0.86);
        };
        im.src = u;
      });
    }
    function send(token, blob, type, tell) {
      return token().then(function (t) {
        return new Promise(function (ok, no) {
          var x = new XMLHttpRequest(); x.open('PUT', o.api + '/cinema/review/media'); x.setRequestHeader('authorization', 'Bearer ' + t); x.setRequestHeader('content-type', type);
          x.upload.onprogress = function (e) { if (e.lengthComputable) tell(Math.round(e.loaded / e.total * 100)); };
          x.onload = function () { var b = {}; try { b = JSON.parse(x.responseText); } catch (_) { /* not JSON */ } if (x.status === 200 && b.key) ok(b.key); else no({ shown: b.message || 'The upload did not finish. Please try again.' }); };
          x.onerror = function () { no({ shown: 'The upload did not finish. Check your connection and try again.' }); };
          x.send(blob);
        });
      });
    }
    return {
      /* Uploads what was picked, one after another, and resolves to the keys for the review. */
      upload: function (token, say) {
        if (files.length && !$('revOk').checked) return Promise.reject({ shown: 'Please tick the box under your photos or video first.' });
        return files.reduce(function (p, f, i) {
          return p.then(function (keys) {
            var tell = function (n) { say('Uploading ' + (i + 1) + ' of ' + files.length + ': ' + n + '%'); }; tell(0);
            return (isVideo(f) ? Promise.resolve(f) : shrink(f).catch(function () { throw { shown: 'We could not read ' + f.name + '. Try another photo.' }; }))
              .then(function (b) { return send(token, b, isVideo(f) ? f.type : 'image/jpeg', tell); }).then(function (k) { return keys.concat(k); });
          });
        }, Promise.resolve([]));
      },
      clear: function () { files = []; $('revOk').checked = false; draw(); }
    };
  }
  /* Approved photos and videos under a published review. */
  function showMedia(box, r, api) {
    var list = (r.media || []).filter(function (k) { return FILE_RE.test(k); }); if (!list.length) return;
    var row = document.createElement('div'); row.className = 'rev-media';
    list.forEach(function (k) {
      var url = api + '/cinema/review/media/' + k, v = /\/v-/.test(k), m = document.createElement(v ? 'video' : 'img');
      m.src = url; if (v) { m.controls = true; m.preload = 'metadata'; m.playsInline = true; m.setAttribute('aria-label', 'Video from ' + r.name); } else { m.loading = 'lazy'; m.alt = 'Photo from ' + r.name; }
      row.append(m);
    });
    box.append(row);
  }
  window.RWCinemaExtras = { start: start, showMedia: showMedia };
})();
