/* /lauhmukut/ premiere-night chat. People with a ticket get a signed seat from the server; names come from the server, never from this page.
 * Text is always set with textContent. If the line drops it tries again, waiting longer each time and never all at once. */
(function () {
  'use strict';
  window.RWCinemaChat = function (o) {
    var $ = function (id) { return document.getElementById(id); }, el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
    var ws = null, me = '', host = false, tries = 0, want = false, slow = 3000, MAX = 150, seen = {};
    var WHY = { slow: 'One moment between messages, please.', repeat: 'You just said that.', link: 'Links, emails and phone numbers are not allowed here.', words: 'Please keep it kind.', muted: 'You cannot post in this chat.', empty: '' };
    function info(t) { $('chatInfo').textContent = t || ''; }
    function line(m) {
      if (seen[m.id]) return; seen[m.id] = 1;
      var log = $('chatLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 80, li = el('li', m.host ? 'host' : m.by === me ? 'me' : ''); li.dataset.id = m.id; li.dataset.by = m.by;
      li.append(el('b', '', m.name)); if (m.host) li.append(el('i', 'bd', 'Host')); else if (m.badge === 'first') li.append(el('i', 'bd', 'First night')); li.append(el('span', '', m.text));
      if (host && !m.host) { [['Remove', 'del', 'id', m.id], ['Mute', 'mute', 'who', m.by]].forEach(function (x) { var b = el('button', 'link', x[0]); b.type = 'button'; b.onclick = function () { var q = { t: x[1] }; q[x[2]] = x[3]; send(q); }; li.append(b); }); }
      log.append(li); while (log.children.length > MAX) { delete seen[log.firstChild.dataset.id]; log.firstChild.remove(); }
      if (near) log.scrollTop = log.scrollHeight;
    }
    function fly(r) {
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
      Object.keys(r || {}).forEach(function (e) { for (var i = 0; i < Math.min(6, r[e]); i++) { var s = el('span', '', e); s.style.left = 5 + Math.random() * 88 + '%'; s.style.animationDelay = Math.random() * .6 + 's'; $('chatFly').append(s); setTimeout(function (n) { n.remove(); }, 3200, s); } });
    }
    function count(n) { $('chatN').textContent = n ? n.toLocaleString('en-IN') + (n === 1 ? ' person here' : ' people here') : ''; }
    function send(x) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(x)); }
    function open() {
      want = true; $('chatJoin').hidden = true; info('Joining…');
      o.api('/cinema/chat/ticket', {}).then(function (r) {
        if (!r.ok) { want = false; info(r.body.message || 'The chat is not available right now.'); $('chatJoin').hidden = r.status === 402; return; }
        ws = new WebSocket(o.base.replace(/^http/, 'ws') + '/cinema/chat?seat=' + encodeURIComponent(r.body.seat));
        ws.onmessage = function (e) {
          var d = JSON.parse(e.data);
          if (d.t === 'hello') { tries = 0; me = d.me; host = d.host; slow = d.slow; (d.log || []).forEach(line); count(d.n); info('Be kind, and no spoilers for people who started late.'); $('chatForm').hidden = false; $('chatReact').hidden = false; }
          else if (d.t === 'batch') { (d.m || []).forEach(line); fly(d.r); count(d.n); }
          else if (d.t === 'del') { var x = $('chatLog').querySelector('[data-id="' + String(d.id).replace(/[^a-z0-9]/g, '') + '"]'); if (x) x.remove(); }
          else if (d.t === 'slow') slow = d.s;
          else if (d.t === 'no') info(WHY[d.why] || '');
        };
        ws.onclose = function (e) {
          ws = null; $('chatForm').hidden = true; $('chatReact').hidden = true; if (!want) return;
          if (e.code === 4001) { want = false; info('The chat is open on another screen of yours.'); $('chatJoin').hidden = false; return; }
          if (++tries > 8) { want = false; info('The chat is not reachable. The film is not affected.'); $('chatJoin').hidden = false; return; }
          info('Reconnecting…'); setTimeout(open, Math.min(60000, 1000 * Math.pow(2, tries)) * (.5 + Math.random()));
        };
      }).catch(function () { info('The chat could not open. Please try again.'); $('chatJoin').hidden = false; want = false; });
    }
    ['🔥', '👏', '❤️', '🦉', '😮', '😢'].forEach(function (e) { var b = el('button', '', e); b.type = 'button'; b.setAttribute('aria-label', 'React ' + e); b.onclick = function () { send({ t: 'react', e: e }); }; $('chatReact').append(b); });
    $('chatJoin').onclick = open;
    $('chatForm').onsubmit = function (e) { e.preventDefault(); var t = $('chatText').value.trim(); if (!t) return; send({ t: 'say', text: t }); $('chatText').value = ''; info(''); };
    return {
      /* Called whenever the ticket list or the catalogue changes. */
      show: function (ticket, cat) {
        $('chat').hidden = !ticket && !(cat && cat.chat); if ($('chat').hidden || ws || want) return;
        if (cat && cat.chat) { info(ticket ? 'The chat is open. Come in.' : 'The premiere chat is open for people with a ticket.'); $('chatJoin').hidden = !ticket; }
        else if (cat) { info('Your seat is saved. The chat opens ' + o.when(cat.chatFrom) + '.'); $('chatJoin').hidden = true; }
      },
      leave: function () { want = false; if (ws) ws.close(1000); $('chatLog').replaceChildren(); seen = {}; }
    };
  };
})();
