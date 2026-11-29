/* Join page: renders plans from artists-data.json and prepares an application message (email / copy). No data leaves the browser until the artist sends it. */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var MAIL = 'founder@roamwise.co.in', planBox = document.getElementById('planBox'), planNote = document.getElementById('planNote');
  function card(p, k, hot) {
    return '<article class="plan' + (hot ? ' hot' : '') + '"><h3>' + esc(p.name) + '</h3><div class="pr">' + (p.price ? '&#8377;' + esc(p.price) + ' <small>one-time' + (p.days ? ' · ' + esc(p.days) + ' days' : '') + '</small>' : (k === 'thankyou' ? 'Optional <small>any amount, any time</small>' : 'Free')) + '</div><ul>' + (p.features || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul></article>';
  }
  function plans(d) {
    var P = d.plans || {}, o = d.launchOffer || {}, ob = document.getElementById('offerBox'), sl = document.getElementById('spotsLeft');
    if (ob && o.active) ob.textContent = o.text;
    var used = d.artists.filter(function (a) { return a.plan === 'founding'; }).length;
    if (sl && o.limit) sl.textContent = used + ' of ' + o.limit + ' founding spots taken. Natasha and Jagriti are invited artists with the same features.';
    planBox.innerHTML = ['founding', 'thankyou'].filter(function (k) { return P[k]; }).map(function (k) { return card(P[k], k, k === 'founding'); }).join('');
    var later = document.getElementById('planLater'); if (later) later.innerHTML = ['free', 'autopilot', 'spotlight', 'premium'].filter(function (k) { return P[k]; }).map(function (k) { return card(P[k], k, k === 'premium'); }).join('');
    planNote.textContent = 'Later prices are planned and may change. They are one-time, never auto-renewed, and we confirm the amount and any tax on WhatsApp before you pay.';
  }
  fetch('/creators/artists-data.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(plans).catch(function () { planBox.innerHTML = '<p class="sa-note">Plans could not load. Free listing is always available: apply below.</p>'; });

  var form = document.getElementById('joinForm'), msg = document.getElementById('formMsg'), out = document.getElementById('outBox'), txt = document.getElementById('outText');
  function build(f) {
    var themes = f.themes.split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 6);
    var app = { name: f.name.trim(), studio: f.studio.trim(), state: f.state.trim(), themes: themes, instagram: f.instagram.trim() || undefined, whatsapp: f.whatsapp.replace(/\D/g, '') || undefined, bio: f.bio.trim() || undefined, consent: true };
    app.artworkDetails = f.artworkDetails.trim() || undefined; app.portfolio = f.portfolio.trim() || undefined; app.photoFiles = window.RWArtistPhotos.names();
    var lines = ['Hello RoamWise, I would like to join the artists gallery.', '', 'Name: ' + app.name, 'Studio: ' + app.studio, 'Location: ' + app.state, 'Themes: ' + themes.join(', '), 'Plan: Founding artist (free)'];
    if (app.instagram) lines.push('Instagram: ' + app.instagram); if (app.whatsapp) lines.push('WhatsApp for buyers: ' + app.whatsapp); if (app.bio) lines.push('Bio: ' + app.bio);
    if (app.portfolio) lines.push('Portfolio: ' + app.portfolio); if (app.artworkDetails) lines.push('Artwork details: ' + app.artworkDetails); if (app.photoFiles.length) lines.push('Photos to attach: ' + app.photoFiles.join(', '));
    lines.push('', 'I confirm I made these paintings (or have the right to show them) and agree to display.', '', 'DATA: ' + JSON.stringify(app));
    return { text: lines.join('\n'), app: app };
  }
  /* Self-onboarding into RoamWise Match: the application is also saved as an inbound creator record (same
     Firestore rule as /creators/match.html: consent true, stage new, tier applied; only admins can read it back),
     so the artist appears in properties' Match decks automatically. Public cards show first name, themes,
     state and the public link only; WhatsApp is never shown before a mutual yes. Once per artist per browser. */
  function fsVal(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal) } };
    if (typeof v === 'object') { var m = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) m[k] = fsVal(v[k]); }); return { mapValue: { fields: m } }; }
    return { stringValue: String(v) };
  }
  function joinMatch(app) {
    try {
      var key = 'rw_artist_match_' + (app.name + '|' + app.state).toLowerCase().replace(/[^a-z0-9|]/g, '').slice(0, 60);
      if (localStorage.getItem(key)) return;
      var link = app.instagram || app.portfolio || '';
      var rec = { seg: 'creator', source: 'creators page (inbound)', stage: 'new', tier: 'applied', refSales: 0, refRevenue: 0, code: '', consent: true, src: 'artist-join', kind: 'artist',
        name: app.name.slice(0, 120), email: '', phone: (app.whatsapp || '').slice(0, 24), handle: link, niche: app.themes.join(', ').slice(0, 300),
        note: ('Artist application (' + app.studio + ', ' + app.state + '). ' + (app.bio || '')).slice(0, 1200), createdAt: new Date().toISOString(),
        matchProfile: { role: 'creator', niches: app.themes.slice(0, 6), platforms: app.instagram ? ['instagram'] : [], dealModes: ['barter', 'paid'], services: ['Original paintings', 'Live painting workshop', 'Commissions'],
          destinations: [], profileUrl: link, location: { town: '', state: app.state }, note: (app.bio || ('Artist at ' + app.studio)).slice(0, 300) } };
      var fields = fsVal(rec).mapValue.fields;
      fetch('https://firestore.googleapis.com/v1/projects/roamwisepro/databases/(default)/documents/crm?key=AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields: fields }) })
        .then(function (r) { if (r.ok) { localStorage.setItem(key, '1'); msg.textContent = 'You are also live on RoamWise Match: stays looking for artists can now find you.'; } })
        .catch(function () { /* the email route still works */ });
    } catch (e) { /* never block the application */ }
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault(); var fd = new FormData(form), f = {}; fd.forEach(function (v, k) { f[k] = v; }); f.spot = fd.get('spot') === 'on'; f.consent = fd.get('consent') === 'on';
    f.name = f.name || ''; f.studio = f.studio || ''; f.state = f.state || ''; f.themes = f.themes || ''; f.instagram = f.instagram || ''; f.whatsapp = f.whatsapp || ''; f.bio = f.bio || ''; f.artworkDetails = f.artworkDetails || ''; f.portfolio = f.portfolio || '';
    var err = '';
    if (!f.name.trim() || !f.studio.trim() || !f.state.trim()) err = 'Please fill your name, studio and location.';
    else if (!f.themes.split(',').some(function (s) { return s.trim(); })) err = 'Add at least one theme.';
    else if (f.instagram && f.instagram.indexOf('https://') !== 0) err = 'Instagram link must start with https://';
    else if (f.whatsapp && !/^\d{10,15}$/.test(f.whatsapp.replace(/\D/g, ''))) err = 'WhatsApp must be 10 to 15 digits with country code, e.g. 919876543210.';
    else if (f.portfolio && !/^https:\/\//i.test(f.portfolio)) err = 'Portfolio link must start with https://';
    else if (window.RWArtistPhotos.error()) err = window.RWArtistPhotos.error();
    else if (window.RWArtistPhotos.names().length && !f.artworkDetails.trim()) err = 'Add title, size, medium and price details for your selected photos.';
    else if (!f.consent) err = 'Please tick the confirmation so we can display your work.';
    if (err) { msg.textContent = err; out.hidden = true; return; }
    msg.textContent = ''; var b = build(f); window.RWArtistPhotos.prepare(b.text, b.app.name); txt.textContent = b.text; out.hidden = false;
    joinMatch(b.app);
    document.getElementById('sendMail').href = 'mailto:' + MAIL + '?subject=' + encodeURIComponent('Artist application: ' + b.app.name) + '&body=' + encodeURIComponent(b.text);
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  form.addEventListener('input', function () { out.hidden = true; window.RWArtistPhotos.invalidate(); });
  document.getElementById('copyBtn').addEventListener('click', function () {
    var t = txt.textContent, done = function () { msg.textContent = 'Copied. Paste it into an email to founder@roamwise.co.in.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { msg.textContent = 'Select the text above and copy it.'; }); else msg.textContent = 'Select the text above and copy it.';
  });
})();

