/* Mandir Vision director: decides HOW a scene looks — time of day, utsav (festival) decor, weather —
   and turns that into lighting/grade numbers for the renderer. Pure and deterministic (same inputs →
   same look), so it is unit-tested; no network, no model download, works on every phone.
   Auto mode follows the device clock; people can override by tap or voice ("subah", "diwali", "barf"). */
(function (root) {
  'use strict';
  var TOD = ['dawn', 'day', 'dusk', 'night'], UTSAV = ['none', 'diwali', 'navratri', 'shivratri'], WEATHER = ['clear', 'snow', 'mist'];
  // sky: [zenith, horizon], sun: [colour, intensity, elevation°], amb: [sky, ground, intensity]
  var LOOK = {
    dawn: { sky: [0x2b3a67, 0xf2a37a], sun: [0xffc58f, 1.6, 8], amb: [0xffd9c2, 0x2a2030, 0.45], plate: 0xf3c9b0, exposure: 1.0, bloom: 0.55, stars: 0 },
    day: { sky: [0x3d7fd0, 0xcfe4f7], sun: [0xfff3df, 2.6, 55], amb: [0xfff4e2, 0x3a3428, 0.75], plate: 0xffffff, exposure: 1.05, bloom: 0.35, stars: 0 },
    dusk: { sky: [0x3a2350, 0xff8a3d], sun: [0xff9a4d, 1.4, 4], amb: [0xffb98a, 0x241820, 0.42], plate: 0xf0a878, exposure: 1.0, bloom: 0.7, stars: 0.2 },
    night: { sky: [0x05070f, 0x1a2236], sun: [0x8fa6d8, 0.25, 40], amb: [0x5a6a9a, 0x0c0a10, 0.18], plate: 0x4a5878, exposure: 0.95, bloom: 0.95, stars: 1 }
  };
  function hex(n) { return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function todFor(date) { var h = date.getHours() + date.getMinutes() / 60; return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16.5 ? 'day' : h >= 16.5 && h < 19.5 ? 'dusk' : 'night'; }
  function weatherFor(style, date) {
    var m = date.getMonth(); // Dec–Feb: snow in the high Himalaya, mist on Kumaon hills in the monsoon
    if (style === 'himalayan' && (m === 11 || m <= 1)) return 'snow';
    if (style === 'hill' && m >= 6 && m <= 8) return 'mist';
    return 'clear';
  }
  /* direct({style, deity, date, tod, utsav, weather, enclosed}) → full look spec */
  function direct(o) {
    var opt = o || {}, date = opt.date instanceof Date ? opt.date : new Date();
    var tod = TOD.indexOf(opt.tod) >= 0 ? opt.tod : todFor(date);
    var utsav = UTSAV.indexOf(opt.utsav) >= 0 ? opt.utsav : 'none';
    var weather = WEATHER.indexOf(opt.weather) >= 0 ? opt.weather : weatherFor(opt.style, date);
    var L = LOOK[tod], indoor = opt.style === 'cave' || opt.style === 'dravida' || opt.style === 'home';
    var spec = {
      tod: tod, utsav: utsav, weather: weather, sky: L.sky.slice(), sun: { color: L.sun[0], intensity: indoor ? L.sun[1] * 0.35 : L.sun[1], elevation: L.sun[2] },
      ambient: { sky: L.amb[0], ground: L.amb[1], intensity: L.amb[2] * (indoor ? 0.75 : 1) }, plateTint: L.plate, exposure: L.exposure,
      bloom: L.bloom + (utsav === 'diwali' ? 0.25 : 0), stars: indoor ? 0 : L.stars,
      fog: { color: L.sky[1], near: weather === 'mist' ? 3 : 8, far: weather === 'mist' ? 14 : 26 },
      diyaBoost: tod === 'night' || tod === 'dusk' ? 1.3 : tod === 'dawn' ? 1.1 : 0.85,
      decor: { diyaRow: utsav === 'diwali' ? 24 : 0, toran: utsav === 'navratri' || utsav === 'diwali', bilva: utsav === 'shivratri', rangoli: utsav === 'diwali' || utsav === 'navratri' },
      snow: weather === 'snow' && !indoor, grain: 0.035, vignette: tod === 'night' ? 0.55 : 0.4, rays: indoor || tod !== 'day' ? 0.5 : 0.25
    };
    if (utsav === 'shivratri' && tod !== 'night') spec.note = 'Shivratri is traditionally kept through the night.';
    return spec;
  }
  /* Map voice/text to director changes: {tod|utsav|weather} or null. */
  var WORDS = [
    ['tod', 'dawn', /\b(dawn|morning|subah|sunrise|prabhat)\b|सुबह|प्रभात|भोर/i], ['tod', 'day', /\b(day|noon|din|dopahar)\b|दिन|दोपहर/i],
    ['tod', 'dusk', /\b(dusk|evening|shaam|sandhya|sunset)\b|शाम|संध्या/i], ['tod', 'night', /\b(night|raat)\b|रात/i],
    ['utsav', 'diwali', /\b(diwali|deepawali|deepavali)\b|दिवाली|दीपावली/i], ['utsav', 'navratri', /\b(navratri|navaratri)\b|नवरात्रि|नवरात्र/i],
    ['utsav', 'shivratri', /\b(shivratri|mahashivratri)\b|शिवरात्रि/i], ['weather', 'snow', /\b(snow|barf|baraf)\b|बर्फ़|बर्फ/i],
    ['weather', 'mist', /\b(mist|fog|kohra)\b|कोहरा|धुंध/i], ['weather', 'clear', /\b(clear|saaf)\b|साफ़ मौसम/i]
  ];
  function parse(text) {
    var s = String(text || '').slice(0, 200);
    for (var i = 0; i < WORDS.length; i += 1) if (WORDS[i][2].test(s)) { var out = {}; out[WORDS[i][0]] = WORDS[i][1]; return out; }
    return null;
  }
  var api = { TOD: TOD, UTSAV: UTSAV, WEATHER: WEATHER, LOOK: LOOK, direct: direct, parse: parse, todFor: todFor, weatherFor: weatherFor, hex: hex };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.director = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
