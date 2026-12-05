/* ============================================================================
   RoamWise runtime config — THE SWITCH.
   Loaded BEFORE app.js. Change one value here to move between backends.
   Nothing else in the app needs to change, and you can flip back instantly.
   ========================================================================= */
window.RW_CONFIG = {
  /* firebase = current production; worker = API/AI/payment worker; auto = worker
     when configured, otherwise the existing Firebase/device path. */
  backend: 'firebase',
  workerUrl: '',
  /* Enable only after the included-AI Worker and authenticated smoke checks pass. */
  basicAI: { enabled: false, url: 'https://roamwise-api.founder-f53.workers.dev/ai/basic' },
  /* Separate regulated-money control plane for creator campaigns. Leave blank
     until provider underwriting, KYC and protected-hold terms are approved. */
  creatorProtectionUrl: '',
  /* Serverless founder control plane for partners, automation, support and
     global compliance. Leave blank until its Worker and D1 database exist. */
  globalOpsUrl: '',
  features: {
    beacon: true,
    realms: true,
    passport: true,
    contest: true,
    webPush: true,   /* inert until vapidKey below is set (Firebase console -> Cloud Messaging -> Web Push certificates) */
    atlasIntroV5: true,
    cinematicMapV51: true,
    privateLearningConsent: true,
    performanceV5: true,
    audioTheme: true
  },
  intro: {
    /* Canonical opening film. Tap/escape remains available to skip. */
    cinematicDurationMs: 6800
  },
  maps: {
    renderer: 'maplibre',
    /* OpenFreeMap is the zero-key default renderer. It is a public service, not
       an SLA. Set styleUrl to your own PMTiles/MapLibre style later for full
       infrastructure independence without changing itinerary code. */
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    maplibreJs: 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js',
    maplibreCss: 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css',
    pmtilesUrl: '',
    /* Optional Mapbox Outdoors basemap for itinerary + Journey Trace. Use a PUBLIC
       token restricted to roamwise.co.in / your app origins; never put a secret token here. */
    mapboxPublicToken: '',
    mapboxStyle: 'mapbox/outdoors-v12'
  },
  vapidKey: 'BM03l5593z_bDX5QdPDk3P8GGKhy38a3O6Qwc96mtGpzUpN4ViYzpXeNHfI7CieRkakqt5WieghuW8DiZ3EC2H0',   /* public Web Push (VAPID) key, safe to ship; private half stays in Firebase */
  appCheck: {
    /* Firebase Console -> App Check -> Web -> reCAPTCHA Enterprise site key.
       Keep blank until configured, then monitor valid-token metrics before
       enforcing App Check for Authentication and Firestore. */
    webRecaptchaEnterpriseSiteKey: ''
  }
};

window.rwApi = function(path){
  var c = window.RW_CONFIG || {};
  if ((c.backend === 'worker' || c.backend === 'auto') && c.workerUrl) {
    return c.workerUrl.replace(/\/+$/,'') + '/' + String(path||'').replace(/^\/+/,'');
  }
  return null;
};

/* Canonical startup hand-off.
   app.css now suppresses the old splash at FIRST PAINT. This block also removes
   the dead #intro node synchronously before app.js gets a chance to run its old
   timer, then places the cinematic violet/pink preboot veil until V6 mounts. */
(function(){
  /* The cinematic opening plays once per device, not once per browser session.
     rw_opening is written by platform-v5/atlas-shinobi.js the moment the film
     mounts (and by the older opener), so anyone who has seen it, including
     people who saw it before this change, goes straight to the app. Only a first
     visit or cleared site data plays it again. rw_intro (per session) is still
     honoured so a reload inside one session never replays it. */
  var seen = false;
  try { seen = localStorage.getItem('rw_opening') === '1'; } catch (_) {}
  if (!seen) { try { seen = sessionStorage.getItem('rw_intro') === '1'; } catch (_) {} }
  /* The film and its sound are 3.3 MB. On anything slower than a fast link they would
     compete with the scripts the app needs to start, so skip them this time. Nothing is
     written to localStorage, so the film still plays on a later visit over a fast link. */
  if (!seen && window.__RW_NET && window.__RW_NET.tier !== 'fast') seen = true;
  window.__RW_INTRO_SHOULD_SHOW = !seen;

  if (!seen) {
    try { sessionStorage.setItem('rw_intro','1'); } catch (_) {}
  }

  if (seen) document.documentElement.classList.add('rw-opening-skip');

  var legacy = document.getElementById('intro');
  if (legacy) legacy.remove();

  var boot = document.createElement('style');
  boot.id = 'rw-opening-boot-style';
  boot.textContent = '#intro,.intro{display:none!important;visibility:hidden!important;opacity:0!important}'+
    'html:not(.rw-opening-skip):not(.rw-opening-mounted) body:before{content:"";position:fixed;inset:0;z-index:2147482999;background:linear-gradient(180deg,transparent 0 67%,rgba(8,2,14,.76) 83%,#08020e 100%),#16051e url("assets/roamwise-opening-first.webp") center/cover no-repeat;pointer-events:none;animation:rwBootVeilGone .35s linear 5s forwards}'+
    '@keyframes rwBootVeilGone{to{opacity:0;visibility:hidden}}';
  document.head.appendChild(boot);
  /* Failsafe, so a startup problem can never leave this dark cover over the app: the CSS animation above
     fades it out after 5 seconds even if no script runs, and this timer drops it from the layout entirely. */
  setTimeout(function(){ try { document.documentElement.classList.add('rw-opening-mounted'); } catch (_) {} }, 6000);
})();

/* Platform modules stay individually switchable. The opening runtime is loaded
   FIRST, high-priority and ordered, so the approved cinematic screen mounts as
   soon as its tiny JS arrives instead of waiting behind unrelated modules. */
(function(){
  var f=(window.RW_CONFIG&&window.RW_CONFIG.features)||{};
  var build='rw-v129-local-maps';

  function load(src, opening){
    if(document.querySelector('script[data-rw-v5="'+src+'"]')) return;
    var s=document.createElement('script');
    s.src=src+(src.indexOf('?')===-1?'?':'&')+'v='+build;
    s.dataset.rwV5=src;
    if(opening){
      s.async=false;
      if('fetchPriority' in s) s.fetchPriority='high';
    } else {
      s.async=true;
    }
    document.head.appendChild(s);
  }

  /* Audio must register before the opener. Dynamic scripts marked async=false
     execute in insertion order, giving the intro one authoritative sound gate. */
  if(f.audioTheme) load('js/audio/focus.js', true);
  if(f.audioTheme) load('platform-v5/audio-only.js', true);
  if(f.audioTheme) load('js/audio/cues.js', true);
  if(f.atlasIntroV5) load('platform-v5/atlas-shinobi.js', true);
  if(f.performanceV5) load('platform-v5/performance.js', false);
  if(f.privateLearningConsent) load('platform-v5/learning-consent.js', false);
  if(f.cinematicMapV51) load('platform-v5/cinematic-map-v51.js', false);
})();
