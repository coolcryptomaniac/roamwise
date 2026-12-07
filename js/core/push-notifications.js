// @ts-nocheck
/* ============================================================================
   js/core/push-notifications.js — unified push-notification opt-in +
   registration, for both web (PWA/browser, via Firebase Cloud Messaging) and
   Android (via Capacitor's push-notifications plugin, also FCM under the
   hood — one backend, two client surfaces).
   ============================================================================
   Relocated + rewritten from js/boot/init.js's rwInitPush()/rwSaveDeviceToken()/
   rwInitWebPush() (see the marker comments left there and in app.js). Two
   real behavior changes on top of the straight relocation, both asked for
   explicitly (see PUSH-NOTIFICATIONS-SETUP.md):

   1. PER-USER OPT-IN, not just the existing deployment-wide
      RW_CONFIG.features.webPush kill switch. The old code called
      Notification permission / FCM getToken() unconditionally on every boot
      once an admin turned the feature on for the whole site — every visitor
      got the browser's native permission prompt with no in-app choice and no
      way to say "not now" without it asking again next session. This module
      gates ALL registration behind an explicit, per-browser localStorage
      opt-in (rw_push_optin) that a Settings toggle controls — the same
      "off by default, one checkbox, respects a no" pattern already
      established by platform-v5/learning-consent.js for AI-learning consent.
      Once the browser itself reports permission as 'denied', this module
      flips the toggle off and stops trying — it never re-prompts a user who
      already said no, on this device or the next visit.

   2. ONE unified `pushTokens` map field on the user's own Firestore doc
      (users/{uid}.pushTokens.{deviceId} = {token, platform, updatedAt}),
      tagged by platform ('web' | 'android'), replacing the old code's two
      separate top-level fields (`pushToken` for native, `webPushToken` for
      web) — so an admin/backend sending a push doesn't need two different
      code paths to reach the same account on different devices, and a user
      signed in on both web and Android keeps both registrations
      simultaneously instead of one clobbering the other. No firestore.rules
      change is needed for this: `pushTokens` isn't in users/{uid}'s
      pro-field write blocklist, so it rides the existing generic
      isSelf(uid) self-write rule (see firestore.rules). The admin-only send
      endpoint (worker/handlers/push.js) reads this same map with a
      service-account-authenticated Firestore REST call, which bypasses
      firestore.rules entirely (same trust model as the Admin SDK), so no
      client-facing read rule is needed either.

   Loaded deferred, after js/boot/auth-init.js (needs `user`/`db`/`firebase`)
   and before js/boot/init.js (whose central boot handler calls rwPushInit()
   — see index.html for the exact script order). */

var RW_PUSH_OPTIN_KEY = 'rw_push_optin';   /* '1' | '0' | '' (never asked) */
var RW_PUSH_DEVICE_KEY = 'rw_push_device_id';
/* Saved on the signed-in user's Firestore profile; marketing never opts in by default. */
var RW_PUSH_CATEGORY_DEFAULTS = { booking:true, account:true, safety:true, partner:true, travel:false, offers:false, shop:false };
var RW_PUSH_CATEGORY_LABELS = {
  booking:['Bookings & trip reminders','Requests, confirmations, check-in and payments'],
  account:['Account & membership','Security, Pro benefits and important account changes'],
  safety:['Journey safety','Relevant road, weather and access alerts'],
  partner:['Partner & creator work','Hosts and operators: a guest booked you. Creators: a property matched you'],
  travel:['Travel ideas','Curated places, useful guides and trip inspiration'],
  offers:['Offers & new perks','Occasional verified deals and membership benefits'],
  shop:['New in the shop','New RoamWise merch and featured picks, with real prices']
};
var rwPushCategoryPrefs = Object.assign({}, RW_PUSH_CATEGORY_DEFAULTS);
function rwPushSyncCategoryUi(){
  Object.keys(RW_PUSH_CATEGORY_DEFAULTS).forEach(function(key){
    var el = document.getElementById('rwPushCategory_'+key);
    if(el) el.checked = rwPushCategoryPrefs[key] === true;
  });
}
function rwPushLoadCategories(){
  if(typeof user === 'undefined' || !user || typeof db === 'undefined' || !db) return;
  var profile = db.collection('users').doc(user.uid);
  if(!profile || typeof profile.get !== 'function') return;
  profile.get().then(function(doc){
    if(typeof user === 'undefined' || !user || user.uid !== doc.id) return;
    var stored = (doc.exists && doc.data() && doc.data().notificationPrefs) || {};
    rwPushCategoryPrefs = Object.assign({}, RW_PUSH_CATEGORY_DEFAULTS);
    Object.keys(RW_PUSH_CATEGORY_DEFAULTS).forEach(function(key){
      if(typeof stored[key] === 'boolean') rwPushCategoryPrefs[key] = stored[key];
    });
    rwPushSyncCategoryUi();
  }).catch(function(){ /* use conservative defaults; never opt in to marketing */ });
}
function rwPushSetCategory(key, enabled){
  if(!Object.prototype.hasOwnProperty.call(RW_PUSH_CATEGORY_DEFAULTS,key)) return;
  rwPushCategoryPrefs[key] = !!enabled;
  rwPushSyncCategoryUi();
  if(typeof user === 'undefined' || !user || typeof db === 'undefined' || !db) return;
  var delta = { notificationPrefs:{} };
  delta.notificationPrefs[key] = !!enabled;
  db.collection('users').doc(user.uid).set(delta,{merge:true}).catch(function(){
    rwPushCategoryPrefs[key] = RW_PUSH_CATEGORY_DEFAULTS[key];
    rwPushSyncCategoryUi();
    try{ showToast('Could not save notification settings. Please try again.'); }catch(e){}
  });
}
function rwPushOpenTarget(event){
  try{
    var payload = event && event.notification || event || {};
    var d = payload.data || {};
    var raw = String(d.rw_url || d.url || '');
    if(!raw){ tabGo('home'); return; }
    var u = new URL(raw, 'https://www.roamwise.co.in');
    if(!['roamwise.co.in','www.roamwise.co.in'].includes(u.hostname) || u.protocol !== 'https:' || u.username || u.password || u.port) return;
    // Browser/Capacitor use the same local route. Admin is not bundled into APK.
    if(u.pathname.startsWith('/admin/')) window.open(u.href,'_blank','noopener');
    else window.location.assign(u.pathname + u.search + u.hash);
  }catch(e){ try{ tabGo('home'); }catch(_){} }
}

/* Stable per-browser-install id, generated once and reused across sessions/
   token refreshes, so re-registering (e.g. after an FCM token rotates)
   updates the SAME map key instead of piling up stale entries. */
function rwPushDeviceId(){
  var id = lsGet(RW_PUSH_DEVICE_KEY);
  if(!id){
    id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    lsSet(RW_PUSH_DEVICE_KEY, id);
  }
  return id;
}

function rwPushOptedIn(){ return lsGet(RW_PUSH_OPTIN_KEY) === '1'; }

/** True once this browser/platform combination could realistically register. */
function rwPushSupported(){
  if(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications) return true;
  var C = window.RW_CONFIG || {};
  return !!(C.features && C.features.webPush && C.vapidKey
    && 'serviceWorker' in navigator && typeof Notification !== 'undefined');
}

/* Persisted against the user's OWN Firestore doc — see the header comment
   above for the unified-schema rationale. Best-effort: a failed write here
   must never block or error the rest of the app. */
function rwPushSaveToken(token, platform){
  if(!token || !user || typeof db === 'undefined' || !db) return;
  var key = rwPushDeviceId();
  var patch = { pushTokens: {} };
  patch.pushTokens[key] = {
    token: token,
    platform: platform,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  db.collection('users').doc(user.uid).set(patch, {merge:true}).catch(function(){ /* best-effort, ignore */ });
}

function rwPushClearToken(){
  if(!user || typeof db === 'undefined' || !db) return;
  var key = rwPushDeviceId();
  var patch = { pushTokens: {} };
  patch.pushTokens[key] = firebase.firestore.FieldValue.delete();
  db.collection('users').doc(user.uid).set(patch, {merge:true}).catch(function(){ /* best-effort, ignore */ });
}

/* Android channels let users quiet travel inspiration without silencing
   bookings, account messages or relevant safety warnings. */
function rwPushNativeChannels(PN){
  if(!PN || !PN.createChannel) return Promise.resolve();
  var channels = [
    {id:'rw_booking',name:'Bookings & trips',description:'Bookings, payments and check-in reminders',importance:3},
    {id:'rw_account',name:'Account',description:'Security and membership updates',importance:3},
    {id:'rw_safety',name:'Travel safety',description:'Relevant safety and route alerts',importance:4},
    {id:'rw_partner',name:'Partner & creator work',description:'New bookings for your property or trek, and creator matches',importance:3},
    {id:'rw_travel',name:'Travel inspiration',description:'Opt-in guides and destination ideas',importance:2},
    {id:'rw_offers',name:'Offers & benefits',description:'Opt-in offers and verified perks',importance:1},
    {id:'rw_shop',name:'RoamWise shop',description:'Opt-in new merch and featured picks',importance:1},
    {id:'rw_operations',name:'RoamWise team',description:'Staff-only operational digests',importance:2}
  ];
  return Promise.all(channels.map(function(c){ return PN.createChannel(c).catch(function(){}); }));
}

/* -------------------------- ANDROID (Capacitor) -------------------------- */
var rwPushNativeBusy=false,rwPushNativeListeners=false;
function rwPushRegisterNative(){
  if(!(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications)) return;
  if(!rwPushOptedIn()) return;
  var PN = Capacitor.Plugins.PushNotifications;
  if(rwPushNativeBusy)return;
  rwPushNativeBusy=true;
  try{
    PN.checkPermissions().then(function(p){
      if(p.receive === 'granted') return true;
      if(p.receive === 'denied') return false;
      return PN.requestPermissions().then(function(r){ return r.receive === 'granted'; });
    }).then(function(ok){
      if(!ok){
        /* respect a no — flip the toggle back off so we never nag again */
        lsSet(RW_PUSH_OPTIN_KEY, '0');
        rwPushSyncToggleUi();
        return;
      }
      if(!rwPushOptedIn())return;
      if(!rwPushNativeListeners){rwPushNativeListeners=true;
      PN.addListener('registration', function(tok){
        if(!rwPushOptedIn())return;
        try{ rwPushSaveToken(tok.value, 'android'); }catch(e){ /* best-effort, ignore */ }
      });
      PN.addListener('registrationError', function(){ /* silent — push is a bonus, never blocks the app */ });
      PN.addListener('pushNotificationReceived', function(n){
        try{ if(window.RWPopup) window.RWPopup.fromPush(n); else showToast('📣 '+(n.title||'RoamWise')+(n.body?': '+n.body:'')); }catch(e){ /* pop-up is a nice-to-have, ignore */ }
      });
      PN.addListener('pushNotificationActionPerformed', rwPushOpenTarget);
      }
      return rwPushNativeChannels(PN).then(function(){ if(rwPushOptedIn())return PN.register(); }).catch(function(){ /* app remains usable without push */ });
    }).catch(function(){}).finally(function(){rwPushNativeBusy=false;});
  }catch(e){ rwPushNativeBusy=false; }
}

/* ----------------------------- WEB (FCM) ---------------------------------- */
function rwPushRegisterWeb(){
  try{
    var C = window.RW_CONFIG || {};
    if(!C.features || !C.features.webPush || !C.vapidKey) return;   /* deployment-wide kill switch */
    if(window.Capacitor) return;                                    /* native app handles its own */
    if(!rwPushOptedIn()) return;                                     /* per-user opt-in */
    if(typeof Notification !== 'undefined' && Notification.permission === 'denied'){
      lsSet(RW_PUSH_OPTIN_KEY, '0'); rwPushSyncToggleUi();
      return;
    }
    if(!('serviceWorker' in navigator) || !window.firebase || !firebase.messaging) return;
    navigator.serviceWorker.register('/firebase-messaging-sw.js').then(function(reg){
      var m = firebase.messaging();
      /* Foreground web pushes show as the in-app pop-up (features/notify/popup.js) on whatever screen is open. */
      try{ if(m.onMessage) m.onMessage(function(p){ try{ if(window.RWPopup) window.RWPopup.fromPush(p); }catch(e){ /* optional */ } }); }catch(e){ /* older SDK */ }
      return m.requestPermission ? m.requestPermission().then(function(){ return m.getToken({vapidKey:C.vapidKey, serviceWorkerRegistration:reg}); })
                                 : m.getToken({vapidKey:C.vapidKey, serviceWorkerRegistration:reg});
    }).then(function(tok){
      if(tok && rwPushOptedIn()) rwPushSaveToken(tok, 'web');
      else if(typeof Notification !== 'undefined' && Notification.permission === 'denied'){
        lsSet(RW_PUSH_OPTIN_KEY, '0'); rwPushSyncToggleUi();
      }
    }).catch(function(){
      if(typeof Notification !== 'undefined' && Notification.permission === 'denied'){
        lsSet(RW_PUSH_OPTIN_KEY, '0'); rwPushSyncToggleUi();
      }
    });
  }catch(e){ /* best-effort Firestore write, ignore */ }
}

function rwPushRegister(){
  if(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications) rwPushRegisterNative();
  else rwPushRegisterWeb();
}

/* ------------------------------ OPT-IN TOGGLE ------------------------------ */
function rwPushSetOptIn(on){
  lsSet(RW_PUSH_OPTIN_KEY, on ? '1' : '0');
  if(on){
    rwPushRegister();
    try{ showToast('🔔 Push notifications on'); }catch(e){ /* toast is a nice-to-have, ignore */ }
  } else {
    rwPushClearToken();
    try{var pn=window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications;if(pn&&pn.removeAllDeliveredNotifications)pn.removeAllDeliveredNotifications().catch(function(){});if(pn&&pn.unregister)pn.unregister().catch(function(){});}catch(e){}
    try{ showToast('Push notifications off'); }catch(e){ /* toast is a nice-to-have, ignore */ }
  }
  rwPushSyncToggleUi();
}

/* Mounted the same way platform-v5/learning-consent.js mounts its
   AI-learning-consent checkbox: a plain .key-section appended into the
   existing Settings modal body. #settingsOverlay is static markup in
   index.html (not built at runtime), and this file loads deferred (after
   the DOM has fully parsed), so — unlike learning-consent.js, which loads
   async and has to poll — a single mount call here is enough. */
function rwPushMountToggle(){
  var modal = document.querySelector('#settingsOverlay .modal-body');
  if(!modal || document.getElementById('rwPushConsent')) return;
  var supported = rwPushSupported();
  var box = document.createElement('div');
  box.id = 'rwPushConsent';
  box.className = 'key-section';
  box.innerHTML = '<div class="key-sec-title">Push notifications <small style="font-size:10px;font-weight:400;color:var(--t3);text-transform:none;letter-spacing:0">— your choice</small></div>'
    + '<label style="display:flex;gap:10px;align-items:flex-start;padding:12px;border:1px solid var(--b2);border-radius:12px;background:var(--bg3);cursor:pointer">'
    + '<input id="rwPushToggle" type="checkbox" style="margin-top:3px;width:18px;height:18px;accent-color:var(--gold)"' + (supported ? '' : ' disabled') + '>'
    + '<span><b style="display:block;font-size:12.5px">Trip reminders &amp; alerts</b>'
    + '<small style="display:block;color:var(--t2);line-height:1.55;margin-top:3px">Enable timely booking and journey alerts. Without permission, updates remain available in the app. Optional travel ideas, offers and shop updates have their own switches.</small></span></label>'
    + (supported ? '' : '<div style="font-size:10px;color:var(--t3);margin-top:6px">Not supported in this browser/app right now.</div>');
  box.innerHTML += '<details style="margin-top:12px;border:1px solid var(--b2);border-radius:12px;padding:10px 12px"><summary style="cursor:pointer;font-weight:650;font-size:12.5px">Choose notification topics</summary>'
    + '<div style="display:grid;gap:7px">' + Object.keys(RW_PUSH_CATEGORY_DEFAULTS).map(function(key){
      var copy = RW_PUSH_CATEGORY_LABELS[key];
      return '<label style="display:flex;align-items:flex-start;gap:10px;padding:9px 10px;border:1px solid var(--b2);border-radius:11px">'
        + '<input type="checkbox" data-rw-push-cat="'+key+'" id="rwPushCategory_'+key+'" style="margin-top:3px;accent-color:var(--gold)">'
        + '<span><b style="display:block;font-size:12px">'+copy[0]+'</b><small style="display:block;color:var(--t2);margin-top:2px">'+copy[1]+'</small></span></label>';
    }).join('') + '</div>'
    + '<small style="display:block;color:var(--t3);margin-top:8px">Travel ideas, offers and shop picks are off until you switch them on. Booking and safety alerts are never advertisements.</small></details>';
  modal.appendChild(box);
  try{ if(window.RWNearMe) window.RWNearMe.mount(box); }catch(e){ /* optional: features/live/near-me.js */ }
  (box.querySelectorAll ? box.querySelectorAll('[data-rw-push-cat]') : []).forEach(function(el){
    el.addEventListener('change', function(){ rwPushSetCategory(el.getAttribute('data-rw-push-cat'), el.checked); });
  });
  rwPushSyncCategoryUi();
  var toggle = box.querySelector('#rwPushToggle');
  if(toggle) toggle.addEventListener('change', function(e){ rwPushSetOptIn(e.target.checked); });
  rwPushSyncToggleUi();
}
function rwPushSyncToggleUi(){
  var t = document.getElementById('rwPushToggle');
  if(t) t.checked = rwPushOptedIn();
}

/* Boot entry point, called from js/boot/init.js's central boot handler.

   New installs start undecided. Explain the benefit in Settings and request OS permission only after an affirmative choice. Returning opted-in users retain their choice. */
function rwPushWhenSignedIn(fn, delayMs){
  var tries = 0;
  (function wait(){
    if(typeof user !== 'undefined' && user){ setTimeout(fn, delayMs || 0); return; }
    if(++tries < 60){ var t = setTimeout(wait, 2000); if(t && typeof t.unref === 'function') t.unref(); }   /* unref: never keeps a Node test process alive */
  })();
}

function rwPushRegisterWhenReady(){
  var native = !!(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications);
  if(native){ rwPushWhenSignedIn(rwPushRegister, 5000); return; }
  var already = typeof Notification !== 'undefined' && Notification.permission === 'granted';
  if(already){ rwPushWhenSignedIn(rwPushRegister, 0); return; }
  var fired = false;
  function onGesture(){
    if(fired) return; fired = true;
    ['pointerdown','keydown','touchstart'].forEach(function(ev){ document.removeEventListener(ev, onGesture, true); });
    rwPushWhenSignedIn(rwPushRegister, 0);
  }
  ['pointerdown','keydown','touchstart'].forEach(function(ev){ document.addEventListener(ev, onGesture, true); });
}

function rwPushInit(){
  try{
    /* New installs must opt in from the contextual Settings control. Existing choices are preserved. */
    if(rwPushOptedIn()) rwPushRegisterWhenReady();
  }catch(e){ /* best-effort, ignore */ }
  try{ rwPushMountToggle(); }catch(e){ /* best-effort, ignore */ }
  try{ rwPushWhenSignedIn(rwPushLoadCategories, 0); }catch(e){ /* best-effort, ignore */ }
}
