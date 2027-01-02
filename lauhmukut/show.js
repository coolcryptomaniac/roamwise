/* /lauhmukut/ : trailers (our own YouTube videos), the silent trailer behind the title, the "who would you be" game, the pricing table and the calendar link.
 * No video loads until it is asked for, except the silent one, which is skipped on data saver and for people who ask for less motion. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, Y = 'https://www.youtube-nocookie.com';
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  var WIDE = [['AmTNx0tBJ90', 'Story trailer', '1:29'], ['BbNGLWA8djs', 'The Iron Crown', '1:07'], ['dtBzZGHzD74', 'Teaser', '1:02'], ['Flu6Fo2_IiA', 'Lauh Jaagar: music video', '3:35'], ['GchiH_YRvgo', 'One Man Army: how it was made', '1:57']];
  var TALL = [['vfeyEmTvx_M', 'Tara', 'She sells other people’s dreams'], ['mdGuSYxi_Pw', 'Ghughu', 'The owl on the roofs'], ['v9lwHKEcO4o', 'Vikramdev', 'The regent who will not bow'], ['HjuvvDEXxZs', 'Udayan', 'Heir to a throne he does not want'], ['63f1m_RIXbA', 'The greatest theft', ''], ['DPHDayNS2N4', 'What the fire remembers', ''], ['ZwTctTEN6DI', 'A kingdom forgets', ''], ['1E9jFcMJHyg', 'Monal, buransh, guldar', '']];

  /* ---- trailer window ---- */
  var tv = $('tv');
  function play(id, tall) {
    var f = el('iframe'); f.src = Y + '/embed/' + id + '?autoplay=1&rel=0&playsinline=1'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = 'Lauh-Mukut trailer';
    tv.classList.toggle('tall', !!tall); $('tvBox').replaceChildren(f); hero(false);
    if (tv.showModal) tv.showModal(); else window.open('https://www.youtube.com/watch?v=' + id, '_blank', 'noopener');
  }
  tv.addEventListener('close', function () { $('tvBox').replaceChildren(); hero(true); });
  tv.addEventListener('click', function (e) { if (e.target === tv) tv.close(); });
  $('tvClose').onclick = function () { tv.close(); };
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-yt]'); if (b) play(b.dataset.yt, b.dataset.tall); });
  function card(v, tall) {
    var b = el('button', 'tr'), im = el('img'), c = el('span', 'cap'); b.type = 'button'; b.dataset.yt = v[0]; if (tall) b.dataset.tall = '1'; b.setAttribute('aria-label', 'Play: ' + v[1]);
    im.src = 'https://i.ytimg.com/vi/' + v[0] + '/maxresdefault.jpg'; im.alt = ''; im.loading = 'lazy'; im.onerror = function () { im.onerror = null; im.src = 'https://i.ytimg.com/vi/' + v[0] + '/hqdefault.jpg'; };
    c.append(el('b', '', v[1])); if (v[2]) c.append(el('small', '', v[2])); b.append(im, el('span', 'pl', '▶'), c); return b;
  }
  WIDE.forEach(function (v) { $('trWide').append(card(v)); }); TALL.forEach(function (v) { $('trTall').append(card(v, true)); });

  /* ---- silent trailer behind the title: shown only once it is really moving, so YouTube's own title never covers the picture ---- */
  var calm = matchMedia('(prefers-reduced-motion:reduce)').matches || (navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || '')));
  var film = null, box = $('heroFilm'), shown = false;
  function cmd(f) { if (film && film.contentWindow) film.contentWindow.postMessage(JSON.stringify({ event: 'command', func: f, args: [] }), Y); }
  function hero(on) { if (film) cmd(on ? 'playVideo' : 'pauseVideo'); }
  function fit() { if (!film) return; var w = box.clientWidth, h = box.clientHeight, bw = Math.max(w, h * 16 / 9 / 0.74); film.style.width = Math.ceil(bw * 1.02) + 'px'; film.style.height = Math.ceil(bw * 1.02 * 9 / 16) + 'px'; }
  function startHero() {
    film = el('iframe'); film.tabIndex = -1; film.title = ''; film.allow = 'autoplay; encrypted-media';
    film.src = Y + '/embed/AmTNx0tBJ90?autoplay=1&mute=1&controls=0&loop=1&playlist=AmTNx0tBJ90&playsinline=1&rel=0&disablekb=1&iv_load_policy=3&enablejsapi=1&start=6&origin=' + encodeURIComponent(location.origin);
    /* YouTube answers only once its player is awake, so keep saying hello until it does. */
    var heard = false, hi = setInterval(function () { if (heard) return clearInterval(hi); film.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'heroFilm', channel: 'widget' }), Y); }, 500); setTimeout(function () { clearInterval(hi); }, 25000);
    box.append(film); fit(); addEventListener('resize', fit);
    addEventListener('message', function (e) {
      if (e.origin !== Y || e.source !== film.contentWindow) return; var d; try { d = JSON.parse(e.data); } catch (x) { return; } heard = true;
      var st = d.event === 'onStateChange' ? d.info : d.info && d.info.playerState; if (st === 1 && !shown) { shown = true; setTimeout(function () { box.classList.add('on'); }, 3600); }
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { hero(es[0].isIntersecting && !tv.open); }, { threshold: 0.1 }).observe(box);
  }
  if (!calm) { if (document.readyState === 'complete') setTimeout(startHero, 900); else addEventListener('load', function () { setTimeout(startHero, 900); }); }

  /* ---- who would you be? ---- */
  var ASK = [['It is midnight in Almora. You hear a hudka.', [['I follow the sound across the roofs', 'g'], ['I keep the beat going', 'k'], ['I go in and see what the dreamer sees', 't'], ['I make tea and wait for a story', 'a']]],
    ['Someone offers you a crown.', [['I laugh, then hide it well', 'u'], ['I take it. Someone must rule', 'v'], ['I steal it', 't'], ['I ask who made it', 'a']]],
    ['What would you never sell?', [['A friend', 'k'], ['A memory', 't'], ['My word', 'v'], ['My freedom', 'g'], ['My secret plan', 'u']]]];
  var WHO = { t: ['Tara', 'The dream thief', 'You walk into other people’s sleep and come back with gold.', 'c-tara', 'vfeyEmTvx_M'], k: ['Khim', 'Keeper of the beat', 'If you stop, everyone is lost. You do not stop.', 'c-khim'], g: ['Ghughu', 'The owl on the roofs', 'Nobody sees you. You see everybody.', 'c-ghughu', 'mdGuSYxi_Pw'], a: ['Gomti Aama', 'The one who remembers', 'You hold the song that leads everyone home.', 'c-aama'], u: ['Prince Udayan', 'The laughing heir', 'They think you are a fool. Let them.', 'c-udayan', 'HjuvvDEXxZs'], v: ['Vikramdev', 'The Regent', 'You would rather carry the iron than bow to it.', 'c-vikramdev', 'v9lwHKEcO4o'] };
  var got = {}, step = 0;
  function ask() {
    var q = ASK[step], b = $('quizBox'); b.replaceChildren(el('p', 'muted', 'Question ' + (step + 1) + ' of ' + ASK.length), el('p', 'qz', q[0]));
    var g = el('div', 'chips'); q[1].forEach(function (a) { var c = el('button', 'chip', a[0]); c.type = 'button'; c.onclick = function () { got[a[1]] = (got[a[1]] || 0) + 1; got.last = a[1]; step++; if (step < ASK.length) ask(); else tell(); }; g.append(c); }); b.append(g);
  }
  function tell() {
    var k = Object.keys(got).filter(function (x) { return x !== 'last'; }).sort(function (x, y) { return got[y] - got[x] || (y === got.last ? 1 : -1); })[0], w = WHO[k], b = $('quizBox'), im = el('img'), d = el('div'), row = el('div', 'chips');
    im.src = 'img/' + w[3] + '.webp'; im.alt = w[0]; d.append(el('p', 'muted', 'You are'), el('h3', '', w[0]), el('p', '', w[1] + '. ' + w[2]));
    var sh = el('button', 'btn', 'Share my result'); sh.type = 'button'; sh.onclick = function () { var t = 'I am ' + w[0] + ', ' + w[1].toLowerCase() + ', in Lauh-Mukut. Who are you? ' + location.origin + location.pathname + '#quiz'; if (navigator.share) navigator.share({ text: t }).catch(function () {}); else window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener'); };
    row.append(sh); if (w[4]) { var p = el('button', 'btn ghost', '▶ See ' + w[0].split(' ').pop()); p.type = 'button'; p.dataset.yt = w[4]; p.dataset.tall = '1'; row.append(p); }
    var re = el('button', 'link', 'Play again'); re.type = 'button'; re.onclick = function () { got = {}; step = 0; ask(); }; row.append(re); d.append(row); b.replaceChildren(im, d); b.classList.add('done');
  }
  ask();

  /* ---- pricing table and calendar, from the server's own prices ---- */
  function plan(cat, inr) {
    var day = function (iso) { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }); }, P = cat.premiereAt, end = cat.festEndsAt && Date.parse(cat.festEndsAt) > Date.parse(P) ? cat.festEndsAt : null;
    var head = function (id, a, b) { $(id).replaceChildren(el('span', '', a), el('small', '', b)); };
    head('plA', 'Pre-order', 'until ' + day(P) + ', ' + new Date(P).toLocaleTimeString('en-IN', { hour: 'numeric', timeZone: 'Asia/Kolkata' })); head('plB', 'Premiere', end ? day(P) + ' to ' + day(end) : 'from ' + day(P)); head('plC', 'Later', end ? 'from ' + day(Date.parse(end) + 1000) : '');
    var rows = [], name = { film: 'Film, 48 hours from your first Play', learn: 'Film + tutorial', creator: 'Film + tutorial + prompts' };
    cat.packs.forEach(function (p) { if (name[p.id]) rows.push([name[p.id], inr(p.prePaise), inr(p.festPaise), inr(p.laterPaise)]); });
    rows.push(['Film saving, against the later price', pct(cat.packs[0], 'prePaise'), pct(cat.packs[0], 'festPaise'), '—'], ['Watch from the first minute of the premiere', '✓', '✓ on the night', '—'], ['Premiere-night live chat', '✓', '✓ on the night', '—'], ['“First night” badge in the chat and on your review', '✓', '—', '—'], ['Full refund if the film is more than ' + cat.refundDays + ' days late', '✓', '—', '—']);
    function pct(p, k) { return Math.round((1 - p[k] / p.laterPaise) * 100) + '%'; }
    $('planRows').replaceChildren.apply($('planRows'), rows.map(function (r) { var tr = el('tr'); var h = el('th', '', r[0]); h.scope = 'row'; tr.append(h); [1, 2, 3].forEach(function (i) { var td = el('td', i === 1 ? 'hot' : '', r[i]); if (r[i] === '—') td.setAttribute('aria-label', 'not included'); tr.append(td); }); return tr; }));
    $('plan').hidden = false;
    var z = function (t) { return new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''); }, s = Date.parse(P);
    $('cal').href = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Lauh-Mukut premiere') + '&dates=' + z(s) + '/' + z(s + 2 * 3600000) + '&details=' + encodeURIComponent('Watch online: https://roamwise.co.in/lauhmukut/  Chat opens half an hour earlier.'); $('cal').target = '_blank'; $('cal').rel = 'noopener';
  }
  /* ---- live numbers: real counts from the server, which leaves small ones out ---- */
  var LIVE = 'https://roamwise-api.founder-f53.workers.dev/cinema/live', num = function (n) { return n.toLocaleString('en-IN'); };
  function live() {
    if (document.hidden) return;
    fetch(LIVE).then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
      var t = []; if (d.watching) t.push(num(d.watching) + ' watching now'); if (d.chatting) t.push(num(d.chatting) + ' in the chat'); if (d.first) t.push(num(d.first) + ' booked before the premiere'); if (d.tickets && d.tickets !== d.first) t.push(num(d.tickets) + ' tickets so far');
      $('live').textContent = t.join(' · '); $('live').hidden = !t.length;
    }).catch(function () {});
  }
  live(); setInterval(live, 45000 + Math.random() * 30000);
  /* People who scanned the code inside the film (/?via=film) see the thank-you first. */
  if (/[?&]via=film\b/.test(location.search)) { var fd = $('found'), nt = $('notice'); fd.classList.remove('rv'); $('foundT').textContent = 'You watched Lauh-Mukut. Thank you.'; nt.parentNode.insertBefore(fd, nt); }
  window.RWCinemaShow = { plan: plan };
})();
