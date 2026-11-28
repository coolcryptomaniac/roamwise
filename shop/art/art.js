/* Founder art inbox (/shop/art/). 1) Copy a Kumaoni prompt into ChatGPT, 2) save the image,
 * 3) upload it here. The art-inbox workflow makes the print file + mockup with the engine's QC, the
 * Worker cron puts it on sale, Cashfree takes payment and Qikink prints and ships. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var FB = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
  var TYPES = [['oversized-tee', 'Oversized T-shirt'], ['hoodie', 'Hoodie'], ['tote', 'Tote bag']];
  var user = null, pack = null, app = document.getElementById('app'), f = {};

  function h(tag, attrs) {
    var n = document.createElement(tag), a = attrs || {};
    Object.keys(a).forEach(function (k) {
      if (k === 'on') Object.keys(a.on).forEach(function (e) { n.addEventListener(e, a.on[e]); });
      else if (k === 'text') n.textContent = a[k]; else if (k === 'value') n.value = a[k]; else n.setAttribute(k, a[k]);
    });
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null && c !== false) n.append(c.nodeType ? c : String(c)); }
    return n;
  }
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.style.display = 'none'; }, 4000); }
  function fullPrompt(p) { return p.prompt + '. ' + pack.suffix; }
  async function call(method, path, body, ctype) {
    var token = await user.getIdToken(), headers = { Authorization: 'Bearer ' + token };
    if (ctype) headers['content-type'] = ctype;
    var r = await fetch(API + path, { method: method, headers: headers, body: body });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.message || (r.status === 403 ? 'This Google account is not a RoamWise founder account.' : 'Upload failed (' + r.status + ')'));
    return d;
  }

  function signIn() {
    app.replaceChildren(h('section', { class: 'card' }, h('h2', { text: 'Founders only' }), h('p', { class: 'muted', text: 'Sign in with the Google account listed as a RoamWise admin.' }),
      h('button', { class: 'gold', on: { click: function () {
        var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
        firebase.auth().signInWithPopup(p).catch(function (e) { if (e && /popup/.test(e.code || '')) firebase.auth().signInWithRedirect(p); else toast('Sign-in failed.'); });
      } } }, 'Continue with Google')));
  }

  function pick(p) {
    f.title.value = p.title; f.tagline.value = p.tagline; f.type.value = p.type; f.collection.value = p.collection || 'kumaon';
    toast('Form filled for "' + p.title + '". Now upload the image ChatGPT made.');
  }

  function promptsCard() {
    var day = Math.floor(Date.now() / 864e5), list = pack.prompts, today = [];
    ['cultural', 'modern'].forEach(function (line) { var l = list.filter(function (p) { return p.line === line; }); [0, 1].forEach(function (i) { if (l.length) today.push(l[(day * 2 + i) % l.length]); }); });
    var box = h('section', { class: 'card' }, h('h2', { text: "1 · Today's ChatGPT prompts (2 cultural + 2 modern)" }),
      h('p', { class: 'small', text: 'Copy one into ChatGPT, save the image, then fill the form with "Use this".' }));
    function card(p) {
      return h('div', { class: 'prompt' }, h('b', { text: p.title + ' · ' + (TYPES.filter(function (t) { return t[0] === p.type; })[0] || ['', p.type])[1] }),
        h('span', { class: 'small', text: p.prompt }),
        h('div', { class: 'row' },
          h('button', { on: { click: function () { navigator.clipboard.writeText(fullPrompt(p)).then(function () { toast('Prompt copied'); }, function () { toast('Copy failed; long-press to copy.'); }); } } }, 'Copy prompt'),
          h('button', { on: { click: function () { window.open('https://chatgpt.com/?q=' + encodeURIComponent(fullPrompt(p)), '_blank', 'noopener'); } } }, 'Open ChatGPT'),
          h('button', { class: 'gold', on: { click: function () { pick(p); f.file.scrollIntoView({ behavior: 'smooth' }); } } }, 'Use this')));
    }
    today.forEach(function (p) { box.append(card(p)); });
    [['cultural', 'Cultural · Kumaon'], ['modern', 'Modern · cosmopolitan & trending']].forEach(function (L) {
      var l = list.filter(function (p) { return p.line === L[0]; }), more = h('details', { style: 'margin-top:10px' }, h('summary', { class: 'muted', text: 'All ' + l.length + ' ' + L[1] + ' prompts' }));
      l.forEach(function (p) { more.append(card(p)); }); box.append(more);
    });
    return box;
  }

  function uploadCard() {
    f.file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    var prev = h('img', { id: 'prev', alt: '' });
    f.file.addEventListener('change', function () { var x = f.file.files[0]; if (x) { prev.src = URL.createObjectURL(x); prev.style.display = 'block'; } });
    f.title = h('input', { maxlength: '40', placeholder: 'e.g. Kafal Season' });
    f.tagline = h('input', { maxlength: '120', placeholder: 'One line for the product page' });
    f.type = h('select', {}); TYPES.forEach(function (t) { f.type.append(h('option', { value: t[0], text: t[1] })); });
    f.collection = h('select', {}); ['kumaon', 'modern', 'travel', 'trend', 'rave', 'songs', 'books'].forEach(function (c) { f.collection.append(h('option', { value: c, text: c })); });
    var go = h('button', { class: 'gold', style: 'margin-top:12px', on: { click: async function () {
      var x = f.file.files[0]; if (!x) return toast('Choose the image first.');
      go.disabled = true; go.textContent = 'Uploading…';
      try {
        var q = '?title=' + encodeURIComponent(f.title.value) + '&tagline=' + encodeURIComponent(f.tagline.value) + '&type=' + f.type.value + '&collection=' + f.collection.value + '&source=chatgpt';
        var d = await call('POST', '/shop/admin/art' + q, x, x.type || 'image/png');
        toast(d.message || 'Queued'); f.file.value = ''; prev.style.display = 'none'; f.title.value = ''; f.tagline.value = ''; list();
      } catch (e) { toast(e.message); } finally { go.disabled = false; go.textContent = 'Upload to the shop engine'; }
    } } }, 'Upload to the shop engine');
    return h('section', { class: 'card' }, h('h2', { text: '2 · Upload the image' }),
      h('label', {}, 'Image from ChatGPT (PNG/JPG, black background works best)', f.file), prev,
      h('label', {}, 'Title on the product', f.title), h('label', {}, 'Tagline', f.tagline),
      h('div', { class: 'row' }, h('label', {}, 'Product', f.type), h('label', {}, 'Collection', f.collection)), go,
      h('p', { class: 'small', text: 'Only upload art you made or own. No film, game, car or clothing brands, and no deity images on clothes.' }));
  }

  var listBox = h('section', { class: 'card' }, h('h2', { text: '3 · Status' }), h('p', { class: 'muted', text: 'Loading…' }));
  async function list() {
    try {
      var d = await call('GET', '/shop/admin/art');
      var rows = (d.items || []).map(function (i) {
        return h('div', { class: 'item' }, h('span', {}, i.title, h('div', { class: 'small', text: i.product_type + ' · ' + i.created_at.slice(0, 16) + (i.note ? ' · ' + i.note : '') })),
          h('span', { class: i.status, text: i.status === 'new' ? 'queued' : i.status === 'made' ? 'designed ✓' : 'rejected' }));
      });
      listBox.replaceChildren(h('h2', { text: '3 · Status' }), h('p', { class: 'small', text: 'Queued art is processed about every 2 hours. "Designed" means it passed print checks; it goes on sale at the next daily publish.' }));
      if (!rows.length) listBox.append(h('p', { class: 'muted', text: 'Nothing uploaded yet.' })); else rows.forEach(function (r) { listBox.append(r); });
    } catch (e) { listBox.replaceChildren(h('p', { class: 'muted', text: e.message })); }
  }

  async function start() {
    if (!pack) pack = await fetch('/shop/engine/chatgpt-prompts.json', { cache: 'no-cache' }).then(function (r) { return r.json(); });
    app.replaceChildren(promptsCard(), uploadCard(), listBox); list();
  }

  window.addEventListener('DOMContentLoaded', function () {
    if (!window.firebase) return app.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'muted', text: 'Sign-in could not load. Refresh and try again.' })));
    if (!firebase.apps.length) firebase.initializeApp(FB);
    var out = document.getElementById('out'); out.onclick = function () { firebase.auth().signOut(); };
    firebase.auth().onAuthStateChanged(function (u) { user = u; out.hidden = !u; if (u) start().catch(function () { toast('Could not load prompts.'); }); else signIn(); });
  });
})();
