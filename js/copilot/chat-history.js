// @ts-nocheck
/* ==================== COPILOT: KEEP THE VISIBLE CHAT ON THIS DEVICE ====================
   Issue (Febin, 4 Dec): "previous conversations are not retained after
   reopening the app". By design (js/copilot/core.js CLEAN-START POLICY) Tusk's
   AI memory starts fresh each session, so old context never leaks into a new
   question. That stays. What was missing is the TRANSCRIPT: closing the app
   wiped everything the user could see, so it felt like the chat was lost.

   This keeps the last 40 messages of the main Tusk chat (#heroLog) on this
   device only, for 14 days, and shows them again under an "Earlier chat"
   divider when the app reopens. Tusk still answers new questions fresh.
   - Nothing is sent to a server.
   - Voice-studio turns that the user did not keep are not saved.
   - "Clear" here, or Tusk's own clear (cpClearChat), wipes the saved copy,
     and signing out wipes it too.
   Loads after js/copilot/core.js. */
(function(){
  var W = window, D = document;
  var KEY = 'rw_chat_log', MAX = 40, PER = 8000, TTL = 14 * 864e5;
  var timer = null, restoring = false;

  function store(){ try{ return W.localStorage; }catch(e){ return null; } }
  function read(){
    var s = store(); if(!s) return null;
    try{
      var v = JSON.parse(s.getItem(KEY) || 'null');
      if(!v || !Array.isArray(v.items)) return null;
      if(Date.now() - (v.at || 0) > TTL){ s.removeItem(KEY); return null; }
      return v;
    }catch(e){ return null; }
  }
  function wipe(){ var s = store(); try{ if(s) s.removeItem(KEY); }catch(e){ /* storage best-effort */ } }

  function bubbles(log){
    return [].slice.call(log.children).filter(function(n){
      return n.id !== 'rwChatEarlier' && !n.hasAttribute('data-voice') && (n.textContent || '').trim() && (n.textContent || '').trim() !== '…';
    });
  }

  function save(){
    timer = null;
    var log = D.getElementById('heroLog'), s = store(); if(!log || !s || restoring) return;
    var items = bubbles(log).slice(-MAX).map(function(n){
      var c = n.cloneNode(true);
      c.classList && c.classList.remove('rw-fx', 'rw-fx-caret');
      var h = c.outerHTML;
      return h.length > PER ? null : h;
    }).filter(Boolean);
    try{
      if(!items.length){ s.removeItem(KEY); return; }
      s.setItem(KEY, JSON.stringify({ at: Date.now(), items: items }));
    }catch(e){ /* quota full: keep going without saving */ }
  }
  function later(){ if(timer) clearTimeout(timer); timer = setTimeout(save, 700); }

  function dayLabel(ts){
    try{ return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }catch(e){ return ''; }
  }

  function restore(){
    var log = D.getElementById('heroLog'); var v = read();
    if(!log || !v || !v.items.length || log.children.length) return;
    restoring = true;
    var div = D.createElement('div'); div.id = 'rwChatEarlier';
    div.style.cssText = 'display:flex;align-items:center;gap:8px;margin:2px 0 8px;font-size:11px;color:var(--t3)';
    div.innerHTML = '<span style="flex:1;height:1px;background:var(--b2,#2A2A36)"></span>'
      + '<span>Earlier chat · ' + dayLabel(v.at) + ' · saved on this device</span>'
      + '<button type="button" class="tact" style="font-size:10.5px;padding:3px 8px" onclick="rwChatHistoryClear()">Clear</button>'
      + '<span style="flex:1;height:1px;background:var(--b2,#2A2A36)"></span>';
    log.appendChild(div);
    var tpl = D.createElement('template');
    tpl.innerHTML = v.items.join('');
    log.appendChild(tpl.content);
    log.style.display = 'block';
    log.scrollTop = log.scrollHeight;
    restoring = false;
  }

  W.rwChatHistoryClear = function(){
    wipe();
    var log = D.getElementById('heroLog'); if(!log) return;
    log.innerHTML = ''; log.style.display = 'none';
    try{ showToast('Earlier chat cleared from this device'); }catch(e){ /* toast optional */ }
  };

  /* Tusk's own "clear chat" and signing out also clear the saved copy. */
  if(typeof W.cpClearChat === 'function' && !W.cpClearChat._rwHist){
    var clr = W.cpClearChat;
    W.cpClearChat = function(){ wipe(); var r = clr.apply(this, arguments); setTimeout(wipe, 800); return r; };
    W.cpClearChat._rwHist = true;
  }
  if(typeof W.wipeSession === 'function' && !W.wipeSession._rwHist){
    var ws = W.wipeSession;
    W.wipeSession = function(){ wipe(); return ws.apply(this, arguments); };
    W.wipeSession._rwHist = true;
  }

  function init(){
    restore();
    var log = D.getElementById('heroLog');
    if(log && W.MutationObserver) new MutationObserver(later).observe(log, { childList: true, subtree: true, characterData: true });
    W.addEventListener('pagehide', function(){ if(timer){ clearTimeout(timer); save(); } });
  }
  if(D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
