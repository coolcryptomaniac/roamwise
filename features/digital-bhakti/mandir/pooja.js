/* Pooja on demand: composes a guided manas (mental) pooja for any deity, depth and japa count.
   Manas pooja — offering each upachara with the mind — is a long-standing devotional practice; the
   screen shows symbolic motion only. Order follows one common sequence; family and regional
   traditions differ. Guidance text is original RoamWise narration; mantras are short traditional ones.
   Every step carries an `action` the 3-D mandir performs (water, flowers, incense, diya, bell...). */
(function (root) {
  'use strict';
  var D = {
    hanuman: { mantra: 'ॐ हं हनुमते नमः', hi: 'श्री हनुमान जी', en: 'Shri Hanuman', vastra: 'सिंदूरी चोला', vastraEn: 'a sindoor-orange chola', bhog: 'गुड़-चना', bhogEn: 'jaggery and roasted gram' },
    shiva: { mantra: 'ॐ नमः शिवाय', hi: 'भगवान शिव', en: 'Lord Shiva', vastra: 'श्वेत वस्त्र', vastraEn: 'a white cloth', bhog: 'बेलपत्र और फल', bhogEn: 'bilva leaves and fruit' },
    rama: { mantra: 'श्री राम जय राम जय जय राम', hi: 'प्रभु श्री राम', en: 'Lord Rama', vastra: 'पीतांबर', vastraEn: 'yellow silk', bhog: 'खीर', bhogEn: 'kheer' },
    devi: { mantra: 'ॐ दुं दुर्गायै नमः', hi: 'माँ दुर्गा', en: 'Maa Durga', vastra: 'लाल चुनरी', vastraEn: 'a red chunari', bhog: 'हलवा-पूरी', bhogEn: 'halwa and puri' },
    vishnu: { mantra: 'ॐ नमो भगवते वासुदेवाय', hi: 'श्री हरि', en: 'Shri Hari (Vishnu)', vastra: 'पीतांबर', vastraEn: 'yellow pitambar silk', bhog: 'पंचामृत और तुलसी-दल', bhogEn: 'panchamrit with tulsi leaves' },
    ganesha: { mantra: 'ॐ गं गणपतये नमः', hi: 'श्री गणेश', en: 'Shri Ganesha', vastra: 'लाल वस्त्र', vastraEn: 'a red cloth', bhog: 'मोदक', bhogEn: 'modak' }
  };
  // [id, action, seconds, hindi template, english template]  {d}=deity name {v}=vastra {b}=bhog
  var SHODASHA = [
    ['dhyana', 'dhyana', 20, 'आँखें कोमलता से बंद करें। मन में {d} का शांत, करुणामय स्वरूप देखें।', 'Close your eyes gently. Picture the calm, compassionate form of {d}.'],
    ['avahana', 'glow', 12, 'प्रेम से {d} को अपने हृदय-मंदिर में पधारने का निमंत्रण दें।', 'With love, invite {d} into the temple of your heart.'],
    ['asana', 'flowers-small', 10, 'मन से फूलों का सुंदर आसन बिछाएँ।', 'In your mind, spread a seat of fresh flowers.'],
    ['padya', 'water', 10, 'चरण धोने के लिए स्वच्छ जल अर्पित करें।', 'Offer clean water to wash the feet.'],
    ['arghya', 'water', 10, 'दोनों हाथों से अर्घ्य का जल अर्पित करें।', 'Offer arghya water with both hands.'],
    ['achamana', 'water', 8, 'आचमन के लिए शीतल जल अर्पित करें।', 'Offer cool water for achamana.'],
    ['snana', 'abhishek', 16, 'भाव से स्नान कराएँ — जल की धारा धीरे-धीरे बह रही है।', 'Offer a bath in your heart — the stream of water flows slowly.'],
    ['vastra', 'cloth', 10, '{v} अर्पित करें।', 'Offer {v}.'],
    ['yajnopavita', 'thread', 8, 'पवित्र सूत्र अर्पित करें।', 'Offer the sacred thread.'],
    ['gandha', 'tilak', 10, 'चंदन और कुमकुम का तिलक लगाएँ।', 'Apply a tilak of sandal paste and kumkum.'],
    ['pushpa', 'flowers', 14, 'गेंदा, गुलाब और चमेली के फूल अर्पित करें।', 'Offer marigold, rose and jasmine.'],
    ['dhupa', 'incense', 14, 'धूप की सुगंध पूरे मंदिर में फैल रही है।', 'The fragrance of dhoop spreads through the shrine.'],
    ['dipa', 'diya', 14, 'घी का दीपक जलाएँ। उसकी लौ अपने मन में स्थिर करें।', 'Light a ghee lamp. Let its flame settle in your mind.'],
    ['naivedya', 'prasad', 12, '{b} का भोग अर्पित करें। फिर प्रसाद सबके साथ बाँटने का संकल्प लें।', 'Offer {b} as bhog, and resolve to share prasad with others.'],
    ['tambula', 'leaf', 8, 'पान और सुपारी अर्पित करें।', 'Offer betel leaf and nut.'],
    ['pradakshina', 'circle', 16, 'मन में तीन बार दक्षिणावर्त परिक्रमा करें।', 'In your mind, walk three times clockwise around the shrine.'],
    ['namaskara', 'bell', 10, 'सिर झुकाकर प्रणाम करें।', 'Bow your head in pranam.']
  ];
  var PANCHA = ['gandha', 'pushpa', 'dhupa', 'dipa', 'naivedya'];
  function fill(s, d, lang) { return s.replace('{d}', lang === 'hi' ? d.hi : d.en).replace('{v}', lang === 'hi' ? d.vastra : d.vastraEn).replace('{b}', lang === 'hi' ? d.bhog : d.bhogEn); }
  function clean(s, n) { return String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
  var TITLES = { dhyana: ['ध्यान', 'Dhyana'], avahana: ['आवाहन', 'Avahana'], asana: ['आसन', 'Asana'], padya: ['पाद्य', 'Padya'], arghya: ['अर्घ्य', 'Arghya'],
    achamana: ['आचमन', 'Achamana'], snana: ['स्नान', 'Snana'], vastra: ['वस्त्र', 'Vastra'], yajnopavita: ['यज्ञोपवीत', 'Yajnopavita'], gandha: ['गंध', 'Gandha'],
    pushpa: ['पुष्प', 'Pushpa'], dhupa: ['धूप', 'Dhupa'], dipa: ['दीप', 'Dipa'], naivedya: ['नैवेद्य', 'Naivedya'], tambula: ['तांबूल', 'Tambula'],
    pradakshina: ['प्रदक्षिणा', 'Pradakshina'], namaskara: ['नमस्कार', 'Namaskara'], sankalp: ['संकल्प', 'Sankalp'], japa: ['जप', 'Japa'], aarti: ['आरती', 'Aarti'], kshama: ['क्षमा प्रार्थना', 'Closing prayer'] };

  /* compose({deity, depth:'pancha'|'shodasha', lang:'hi'|'en', name, intent, japa}) → [{id,title,text,lang,action,seconds,style}] */
  function compose(o) {
    var opt = o || {}, lang = opt.lang === 'en' ? 'en' : 'hi', d = D[opt.deity] || D.hanuman, depth = opt.depth === 'shodasha' ? 'shodasha' : 'pancha';
    var japa = [11, 21, 54, 108].indexOf(Number(opt.japa)) >= 0 ? Number(opt.japa) : 11, name = clean(opt.name, 60), intent = clean(opt.intent, 120);
    var steps = [], who = (lang === 'hi' ? 'मैं' : 'I') + (name ? ', ' + name + ',' : '');
    function add(id, action, sec, text, style) { steps.push({ id: id, title: TITLES[id] ? TITLES[id][lang === 'hi' ? 0 : 1] : id, text: text, lang: lang, action: action, seconds: sec, style: style || 'narrate' }); }
    add('sankalp', 'shankh', 18, lang === 'hi'
      ? who + ' शांत मन से ' + d.hi + ' की मानस पूजा का संकल्प करता/करती हूँ' + (intent ? ' — ' + intent : '') + '। यह पूजा भाव से है; स्क्रीन केवल प्रतीक दिखाती है।'
      : who + ' resolve, with a quiet mind, to offer a manas pooja to ' + d.en + (intent ? ' — ' + intent : '') + '. The offering is made in the heart; the screen only shows symbols.');
    SHODASHA.filter(function (s) { return depth === 'shodasha' || PANCHA.indexOf(s[0]) >= 0; }).forEach(function (s) { add(s[0], s[1], s[2], fill(lang === 'hi' ? s[3] : s[4], d, lang)); });
    for (var i = 1; i <= japa; i += 1) steps.push({ id: 'japa', title: (lang === 'hi' ? 'जप ' : 'Japa ') + i + '/' + japa, text: d.mantra, lang: 'hi', action: i === japa ? 'bell' : 'bead', seconds: 4, style: 'mantra' });
    add('aarti', 'aarti', 40, lang === 'hi' ? 'अब आरती करें। थाली को घड़ी की दिशा में घुमाएँ — स्क्रीन पर उँगली से या फ़ोन घुमाकर।' : 'Now the aarti. Circle the thali clockwise — drag on screen or turn your phone.', 'aarti');
    add('kshama', 'flowers', 14, lang === 'hi' ? 'जाने-अनजाने में हुई भूलों के लिए क्षमा माँगें, और आज एक अच्छा काम करने का संकल्प लें।' : 'Ask forgiveness for any mistake, known or unknown, and resolve to do one kind act today.');
    return steps;
  }
  function duration(steps) { return steps.reduce(function (s, x) { return s + x.seconds; }, 0); }
  var api = { compose: compose, duration: duration, DEITIES: D, ORDER: SHODASHA.map(function (s) { return s[0]; }), PANCHA: PANCHA };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.pooja = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
