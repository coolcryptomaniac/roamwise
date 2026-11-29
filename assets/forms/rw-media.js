/* assets/forms/rw-media.js — photo and video uploads for the /onboard/ forms (creators, artists, drivers, guides…).
   RWMedia.mount(el, { role, label, help, photos:{min,max}, videos:{max}, token: () => Promise<idToken> })
   RWMedia.keys() → uploaded keys, sent with the application (worker/handlers/partner-media.js, onboard target).
   Photos: JPG/PNG/WebP ≤ 5 MB, resized to 1920 px WebP before upload. Videos: MP4/MOV/WebM ≤ 200 MB in 10 MB parts.
   Files upload as soon as they are picked (the person is already signed in at step 1). */
(function (W) {
  'use strict';
  var API = ((W.RW_CONFIG && W.RW_CONFIG.workerUrl) || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var MB = 1048576, S = null;
  var CSS = '.rwm{border:1px solid rgba(232,186,108,.4);border-radius:16px;padding:13px;margin:12px 0;background:rgba(255,255,255,.02)}.rwm h4{margin:0 0 3px;font-size:14px}.rwm p{margin:0 0 9px;font-size:12.5px;opacity:.8}'
    + '.rwm .pk{display:grid;grid-template-columns:1fr 1fr;gap:9px}.rwm label.b{display:flex;flex-direction:column;align-items:center;gap:2px;padding:14px 8px;border:1.5px dashed rgba(232,186,108,.6);border-radius:14px;cursor:pointer;font-weight:700;font-size:13.5px;transition:transform .2s,background .2s}'
    + '.rwm label.b:hover{transform:translateY(-2px);background:rgba(232,186,108,.08)}.rwm label.b small{font-weight:500;opacity:.7}.rwm .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:7px;margin-top:10px}'
    + '.rwm figure{margin:0;position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:#000}.rwm figure img,.rwm figure video{width:100%;height:100%;object-fit:cover}.rwm figure i{position:absolute;left:4px;top:4px;font-style:normal;font-size:11px;font-weight:800;border-radius:99px;padding:1px 6px;background:#2f8f5b;color:#fff}'
    + '.rwm figure i.u{background:#b8862e}.rwm figure i.f{background:#b33b3b}.rwm figure button{position:absolute;right:3px;top:3px;width:22px;height:22px;border-radius:50%;border:0;background:#000b;color:#fff}.rwm .m{font-size:12px;color:#ffb4a4;margin-top:6px;min-height:1em}';
  function call(path, opts) {
    return S.token().then(function (t) { opts = opts || {}; opts.headers = Object.assign({ authorization: 'Bearer ' + t }, opts.headers || {}); return fetch(API + path, opts); })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function q(p) { return '/onboard/media' + p + (p.indexOf('?') < 0 ? '?' : '&') + 'role=' + encodeURIComponent(S.role); }
  function shrink(f) {
    if (!W.createImageBitmap) return Promise.resolve(f);
    return createImageBitmap(f).then(function (b) { var s = Math.min(1, 1920 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return new Promise(function (res) { c.toBlob(function (x) { res(x && x.size < f.size ? x : f); }, 'image/webp', 0.84); }); }).catch(function () { return f; });
  }
  function draw() {
    var g = S.el.querySelector('.g'); if (!g) return;
    g.innerHTML = S.items.map(function (x, i) {
      var tag = x.st === 'done' ? '<i>✓</i>' : x.st === 'fail' ? '<i class="f">!</i>' : '<i class="u">' + (x.pct || 0) + '%</i>';
      return '<figure>' + (x.kind === 'p' ? '<img alt="" src="' + x.url + '">' : '<video muted preload="metadata" src="' + x.url + '"></video>') + tag + (x.st !== 'up' ? '<button type="button" data-i="' + i + '" aria-label="Remove">×</button>' : '') + '</figure>';
    }).join('');
    g.querySelectorAll('button[data-i]').forEach(function (b) { b.onclick = function () { var x = S.items[+b.dataset.i]; S.items.splice(+b.dataset.i, 1); draw(); if (x.key) call(q('?key=' + encodeURIComponent(x.key)), { method: 'DELETE' }); }; });
    var p = S.items.filter(function (x) { return x.kind === 'p'; }).length, v = S.items.length - p;
    S.el.querySelector('.cp').textContent = p + ' / ' + S.cfg.photos.max; S.el.querySelector('.cv').textContent = v + ' / ' + S.cfg.videos.max;
  }
  function upPhoto(x) {
    return shrink(x.file).then(function (blob) { x.pct = 40; draw(); return call(q('/photo'), { method: 'PUT', headers: { 'content-type': blob.type || x.file.type }, body: blob }); })
      .then(function (j) { if (!j.ok) throw Error(j.message || 'Upload failed'); x.key = j.item.key; x.st = 'done'; x.pct = 100; draw(); });
  }
  function upVideo(x) {
    return call(q('/video/start'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size: x.file.size, type: x.file.type }) }).then(function (s) {
      if (!s.ok) throw Error(s.message || 'Upload failed');
      var parts = [], chain = Promise.resolve();
      for (var i = 0; i < s.parts; i++) (function (i) {
        chain = chain.then(function () {
          var tries = 0, blob = x.file.slice(i * s.partBytes, Math.min(x.file.size, (i + 1) * s.partBytes));
          var put = function () { return call(q('/video/part?u=' + encodeURIComponent(s.u) + '&n=' + (i + 1)), { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: blob }).then(function (j) { if (!j.ok) throw Error(j.message || 'part'); return j; }).catch(function (e) { if (++tries < 3) return put(); throw e; }); };
          return put().then(function (j) { parts.push({ n: i + 1, etag: j.etag }); x.pct = Math.round((i + 1) / s.parts * 100); draw(); });
        });
      })(i);
      return chain.then(function () { return call(q('/video/complete'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ u: s.u, parts: parts }) }); })
        .then(function (j) { if (!j.ok) throw Error(j.message || 'Upload failed'); x.key = j.item.key; x.st = 'done'; draw(); });
    });
  }
  var queue = Promise.resolve();
  function add(files, kind) {
    var msg = [], max = kind === 'p' ? S.cfg.photos.max : S.cfg.videos.max, cap = (kind === 'p' ? 5 : 200) * MB;
    Array.prototype.forEach.call(files || [], function (f) {
      var n = S.items.filter(function (x) { return x.kind === kind; }).length;
      if (n >= max) { msg.push('Up to ' + max + (kind === 'p' ? ' photos.' : ' videos.')); return; }
      if (kind === 'p' ? !/^image\/(jpeg|png|webp)$/.test(f.type) : !/^video\/(mp4|quicktime|webm)$/.test(f.type)) { msg.push(f.name + ': ' + (kind === 'p' ? 'use JPG, PNG or WebP.' : 'use MP4, MOV or WebM.')); return; }
      if (f.size > cap) { msg.push(f.name + ' is ' + (f.size / MB).toFixed(1) + ' MB; the limit is ' + cap / MB + ' MB.' + (kind === 'v' ? ' Share longer videos as a YouTube or Drive link in the form.' : '')); return; }
      var x = { kind: kind, file: f, url: URL.createObjectURL(f), st: 'up', pct: 0 };
      S.items.push(x);
      queue = queue.then(function () { return (kind === 'p' ? upPhoto(x) : upVideo(x)).catch(function (e) { x.st = 'fail'; draw(); S.el.querySelector('.m').textContent = e.message; }); });
    });
    S.el.querySelector('.m').textContent = msg.slice(0, 3).join(' ');
    draw();
  }
  W.RWMedia = {
    mount: function (el, cfg) {
      if (!el || !cfg) return;
      if (!document.getElementById('rwmCss')) { var st = document.createElement('style'); st.id = 'rwmCss'; st.textContent = CSS; document.head.appendChild(st); }
      S = { el: el, cfg: cfg, role: cfg.role, token: cfg.token, items: [] };
      el.innerHTML = '<div class="rwm"><h4>' + cfg.label.replace(/[<>]/g, '') + (cfg.photos.min ? ' <span class="req">*</span>' : '') + '</h4><p>' + (cfg.help || 'Optional, but profiles with real photos get matched first.') + ' Photos up to 5 MB each, videos up to 200 MB each.</p>'
        + '<div class="pk"><label class="b">📷 Add photos<small class="cp"></small><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>'
        + (cfg.videos.max ? '<label class="b">🎬 Add videos / reels<small class="cv"></small><input type="file" accept="video/mp4,video/quicktime,video/webm" multiple hidden></label>' : '<span class="cv" hidden></span>')
        + '</div><div class="g"></div><div class="m" role="alert"></div></div>';
      var ins = el.querySelectorAll('input[type=file]');
      ins[0].onchange = function () { add(ins[0].files, 'p'); ins[0].value = ''; };
      if (ins[1]) ins[1].onchange = function () { add(ins[1].files, 'v'); ins[1].value = ''; };
      draw();
    },
    keys: function () { return S ? S.items.filter(function (x) { return x.key; }).map(function (x) { return x.key; }) : []; },
    busy: function () { return !!S && S.items.some(function (x) { return x.st === 'up'; }); }
  };
})(window);
