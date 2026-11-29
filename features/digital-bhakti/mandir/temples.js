/* Immersive mandir registry. Each entry is DATA, so new temples need no engine change.
   Scenes are procedural evocations of an architectural style, not replicas, scans or interior footage,
   and imply no temple affiliation. Future-proofing hooks:
   - pano: path to a self-hosted equirectangular 360° photo (only with the temple trust's written permission)
     replaces the procedural walls; props, physics, sound and VR keep working on top of it.
   - model: path to a self-hosted .glb (photogrammetry made with permission); loaded instead of the procedural hall.
   Register more at runtime with RWMandir.temples.register({...}); entries are validated. */
(function (root) {
  'use strict';
  var SCHEMA = 1, STYLES = ['hill', 'himalayan', 'nagara', 'cave', 'dravida', 'home'], DEITIES = ['hanuman', 'shiva', 'rama', 'devi', 'ganesha', 'vishnu'];
  var list = [
    { id: 'kainchi', deity: 'hanuman', style: 'hill', page: '../kainchi/', tonic: 138.59,
      en: 'Hill shrine of Hanuman', hi: 'पहाड़ी हनुमान मंदिर',
      noteEn: 'Inspired by small Kumaon hill shrines among pine forest and a river bend — not a replica of Kainchi Dham.',
      noteHi: 'कुमाऊँ के चीड़-वन और नदी-मोड़ वाले छोटे पहाड़ी मंदिरों से प्रेरित — कैंची धाम की प्रतिकृति नहीं।',
      palette: { wall: 0xe9dcc7, trim: 0xc0392b, floor: 0x8d8379, roof: 0xd35400, sky: 0x1b2a3a, glow: 0xff8a2a } },
    { id: 'kedar', deity: 'shiva', style: 'himalayan', page: '../panch-kedar/', tonic: 130.81,
      en: 'Himalayan stone Shiva temple', hi: 'हिमालयी पाषाण शिव मंदिर',
      noteEn: 'Inspired by the grey-stone Kathyuri style of high Himalayan Shiva temples — not a replica of any temple.',
      noteHi: 'ऊँचे हिमालयी शिव मंदिरों की धूसर पत्थर कत्यूरी शैली से प्रेरित — किसी मंदिर की प्रतिकृति नहीं।',
      palette: { wall: 0x8a8d91, trim: 0x5d6166, floor: 0x55585c, roof: 0x6f7378, sky: 0x0e1622, glow: 0xffb347 } },
    { id: 'ayodhya', deity: 'rama', style: 'nagara', page: '../ayodhya/', tonic: 146.83,
      en: 'Nagara sandstone Ram mandir', hi: 'नागर शैली राम मंदिर',
      noteEn: 'Inspired by carved pink-sandstone Nagara architecture with a curved shikhara — not a replica of any temple.',
      noteHi: 'घुमावदार शिखर वाली नक्काशीदार गुलाबी बलुआ-पत्थर नागर शैली से प्रेरित — किसी मंदिर की प्रतिकृति नहीं।',
      palette: { wall: 0xe8b796, trim: 0xf5d27a, floor: 0xf2ece4, roof: 0xd99a74, sky: 0x241a2e, glow: 0xffd27a } },
    { id: 'vaishno', deity: 'devi', style: 'cave', page: '../vaishno-devi/', tonic: 155.56,
      en: 'Mountain cave of the Devi', hi: 'पर्वत गुफा देवी स्थान',
      noteEn: 'Inspired by natural rock-cave shrines of the Devi — not a replica of Vaishno Devi or any cave.',
      noteHi: 'देवी के प्राकृतिक चट्टानी गुफा-स्थानों से प्रेरित — वैष्णो देवी या किसी गुफा की प्रतिकृति नहीं।',
      palette: { wall: 0x5b4a3f, trim: 0xb3262e, floor: 0x4a3c33, roof: 0x3d3029, sky: 0x120c0a, glow: 0xff6f3c } },
    { id: 'rameswaram', deity: 'shiva', style: 'dravida', page: '../rameswaram-madurai/', tonic: 130.81,
      en: 'Dravida pillared Shiva hall', hi: 'द्रविड़ स्तंभ-मंडप शिव मंदिर',
      noteEn: 'Inspired by long pillared mandapas and gopuram towers of South Indian temples — not a replica of any temple.',
      noteHi: 'दक्षिण भारतीय मंदिरों के लंबे स्तंभ-मंडप और गोपुरम से प्रेरित — किसी मंदिर की प्रतिकृति नहीं।',
      palette: { wall: 0xc9a36b, trim: 0x8e2b2b, floor: 0x7d6a55, roof: 0xd9b26f, sky: 0x1a1410, glow: 0xffc061 } },
    { id: 'badri', deity: 'vishnu', style: 'himalayan', page: '../char-dham/', tonic: 146.83,
      en: 'Himalayan shrine of Shri Hari', hi: 'हिमालयी श्री हरि मंदिर',
      noteEn: 'Inspired by Himalayan stone shrines of Narayan — not a replica of Badrinath or any temple.',
      noteHi: 'नारायण के हिमालयी पाषाण मंदिरों से प्रेरित — बदरीनाथ या किसी मंदिर की प्रतिकृति नहीं।',
      palette: { wall: 0x8a8d91, trim: 0xc9962e, floor: 0x55585c, roof: 0xb0412e, sky: 0x0e1622, glow: 0xffd27a } },
    { id: 'tirumala', deity: 'vishnu', style: 'dravida', page: '../tirupati/', tonic: 155.56,
      en: 'Dravida hall of Shri Hari', hi: 'द्रविड़ मंडप श्री हरि',
      noteEn: 'Inspired by pillared South Indian Vaishnava mandapas — not a replica of Tirumala or any temple.',
      noteHi: 'दक्षिण भारतीय वैष्णव स्तंभ-मंडपों से प्रेरित — तिरुमला या किसी मंदिर की प्रतिकृति नहीं।',
      palette: { wall: 0xc9a36b, trim: 0x8e2b2b, floor: 0x7d6a55, roof: 0xd9b26f, sky: 0x1a1410, glow: 0xffd27a } },
    { id: 'home', deity: 'ganesha', style: 'home', page: '../pilgrimage/', tonic: 146.83,
      en: 'Home pooja corner', hi: 'घर का पूजा स्थान',
      noteEn: 'A simple wooden home altar for daily remembrance anywhere.', noteHi: 'कहीं भी दैनिक स्मरण के लिए सरल लकड़ी का घरेलू पूजा-स्थान।',
      palette: { wall: 0xf3e6d0, trim: 0x8b5a2b, floor: 0x9c7a54, roof: 0x6d4325, sky: 0x2a1f18, glow: 0xffc46b } }
  ];
  function hex(n) { return Number.isInteger(n) && n >= 0 && n <= 0xffffff; }
  function safePath(p) { return p == null || (typeof p === 'string' && /^(?:\.\.?\/)[\w\-./]+\.(?:webp|jpg|png|glb)$/.test(p) && p.indexOf('..', 3) < 0); }
  function validate(t) {
    if (!t || typeof t !== 'object') return 'not an object';
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(t.id || '')) return 'bad id';
    if (DEITIES.indexOf(t.deity) < 0) return 'unknown deity'; if (STYLES.indexOf(t.style) < 0) return 'unknown style';
    if (!t.en || !t.hi || !t.noteEn || !t.noteHi) return 'needs English and Hindi name and note';
    if (!t.palette || !['wall', 'trim', 'floor', 'roof', 'sky', 'glow'].every(function (k) { return hex(t.palette[k]); })) return 'bad palette';
    if (!safePath(t.pano) || !safePath(t.model)) return 'pano/model must be a self-hosted relative path';
    if (!(t.tonic > 60 && t.tonic < 400)) return 'tonic out of range';
    return '';
  }
  var api = {
    SCHEMA: SCHEMA, STYLES: STYLES, DEITIES: DEITIES, validate: validate,
    all: function () { return list.slice(); },
    get: function (id) { return list.find(function (t) { return t.id === id; }) || list[0]; },
    register: function (t) {
      var err = validate(t); if (err) throw new Error('Mandir ' + (t && t.id) + ': ' + err);
      list = list.filter(function (x) { return x.id !== t.id; }).concat([Object.freeze(Object.assign({}, t))]); return t.id;
    }
  };
  list.forEach(function (t) { var e = validate(t); if (e) throw new Error('Built-in mandir ' + t.id + ': ' + e); Object.freeze(t); });
  root.RWMandir = root.RWMandir || {}; root.RWMandir.temples = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
