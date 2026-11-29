/* Katha on demand.
   1. Library: short ORIGINAL RoamWise retellings (our own words) of well-known stories, Hindi + English.
      Retellings, not scripture quotations; listeners are pointed to the source text for study.
   2. AI-composed: for a signed-in RoamWise account, the existing metered /ai Worker route retells a story
      chosen from a fixed list (no free-text prompt, so the route cannot be used for anything else).
      Output is plain text, length-capped, labelled "AI-composed — may contain errors" and never stored. */
(function (root) {
  'use strict';
  var LIB = [
    { id: 'leap', deity: 'hanuman', source: 'Ramayana · Sundara Kanda', hi: 'समुद्र लाँघने की कथा', en: 'The leap across the ocean',
      partsHi: ['सीता माता की खोज में वानर-सेना समुद्र के किनारे रुक गई। सामने अथाह जल था, और सबके मन में एक ही प्रश्न — पार कौन जाएगा?',
        'हनुमान जी चुप बैठे थे। तब जाम्बवान जी ने उन्हें याद दिलाया कि उनके भीतर पवन जैसी शक्ति है, जिसे वे भूल गए थे।',
        'याद आते ही हनुमान जी ने राम-नाम लिया, पर्वत पर पाँव जमाए और आकाश में छलाँग लगा दी। रास्ते की हर बाधा को उन्होंने बुद्धि और विनम्रता से पार किया।',
        'चिंतन: कई बार हमारी शक्ति खोई नहीं होती, बस भूल जाती है। आज किसी अपने को उसकी ताक़त याद दिलाइए।'],
      partsEn: ['Searching for Sita, the vanara army halted at the shore. Before them lay endless water, and one question: who could cross?',
        'Hanuman sat quietly. Then Jambavan reminded him that he carried a strength like the wind — a strength he had forgotten.',
        'Remembering, Hanuman took Rama’s name, planted his feet on the mountain and leapt into the sky, meeting every obstacle on the way with wit and humility.',
        'Reflection: often our strength is not lost, only forgotten. Today, remind someone you love of theirs.'] },
    { id: 'sanjeevani', deity: 'hanuman', source: 'Ramayana · Yuddha Kanda', hi: 'संजीवनी पर्वत की कथा', en: 'The mountain of healing herbs',
      partsHi: ['युद्ध में लक्ष्मण जी मूर्छित हो गए। वैद्य सुषेण ने कहा कि सूर्योदय से पहले हिमालय की संजीवनी बूटी चाहिए।',
        'हनुमान जी रात में ही उड़ चले। पर्वत पर पहुँचकर वे बूटी पहचान न सके — इतनी सारी जड़ी-बूटियाँ एक जैसी चमक रही थीं।',
        'समय कम था, इसलिए उन्होंने पूरा पर्वत ही उठा लिया और भोर से पहले लौट आए। लक्ष्मण जी फिर से उठ खड़े हुए।',
        'चिंतन: जब उत्तर साफ़ न दिखे, तब भी सेवा रुकनी नहीं चाहिए। जो कर सकते हैं, पूरा मन लगाकर करें।'],
      partsEn: ['In battle Lakshmana fell unconscious. The healer Sushena said only the sanjeevani herb of the Himalaya, brought before sunrise, could help.',
        'Hanuman flew through the night. On the mountain he could not tell which herb it was — so many glowed alike.',
        'With little time left he lifted the whole mountain and returned before dawn. Lakshmana rose again.',
        'Reflection: when the answer is unclear, service need not stop. Do what you can, with your whole heart.'] },
    { id: 'shabari', deity: 'rama', source: 'Ramayana · Aranya Kanda', hi: 'शबरी के बेर', en: 'Shabari’s berries',
      partsHi: ['वन में शबरी नाम की एक वृद्ध भक्त वर्षों से श्री राम की प्रतीक्षा कर रही थीं। हर दिन वे रास्ता बुहारतीं और फूल बिछातीं।',
        'एक दिन राम और लक्ष्मण सचमुच उनकी कुटिया पर आ पहुँचे। शबरी ने प्रेम से बेर चुने — हर बेर चखकर देखा कि मीठा है या नहीं।',
        'श्री राम ने वे चखे हुए बेर बड़े आनंद से खाए। उनके लिए विधि से बड़ा भाव था, और भेंट से बड़ा प्रेम।',
        'चिंतन: ईश्वर तक पहुँचने के लिए बड़ा आडंबर नहीं, सच्चा मन चाहिए। आज किसी को प्रेम से कुछ छोटा-सा दें।'],
      partsEn: ['In the forest an elderly devotee named Shabari waited for Rama for years, sweeping the path and scattering flowers every day.',
        'One day Rama and Lakshmana truly arrived at her hut. Shabari picked berries with love, tasting each to be sure it was sweet.',
        'Rama ate the tasted berries with delight. For him feeling mattered more than form, and love more than the gift.',
        'Reflection: reaching the divine needs a sincere heart, not display. Give someone something small, with love, today.'] },
    { id: 'neelkanth', deity: 'shiva', source: 'Puranas · Samudra Manthan', hi: 'नीलकंठ की कथा', en: 'The blue-throated Lord',
      partsHi: ['देवताओं और असुरों ने अमृत के लिए समुद्र-मंथन किया। पर अमृत से पहले भयानक विष निकला, जिससे सारी सृष्टि जलने लगी।',
        'सब भगवान शिव की शरण में गए। शिव जी ने बिना संकोच वह विष अपनी हथेली में लिया और पी लिया।',
        'माता पार्वती ने उनका कंठ थाम लिया, ताकि विष भीतर न उतरे। विष कंठ में ही रुक गया और कंठ नीला हो गया — तभी से वे नीलकंठ कहलाए।',
        'चिंतन: दूसरों की रक्षा के लिए कभी-कभी कड़वाहट को भीतर फैलने दिए बिना संभालना पड़ता है।'],
      partsEn: ['Gods and asuras churned the ocean for amrit. But before the nectar came a terrible poison that began to burn all creation.',
        'Everyone turned to Shiva. Without hesitation he gathered the poison in his palm and drank it.',
        'Parvati held his throat so it would go no further. The poison stayed there and turned his throat blue — so he is called Neelkanth.',
        'Reflection: protecting others sometimes means holding bitterness without letting it spread within us.'] },
    { id: 'parikrama', deity: 'ganesha', source: 'Puranic tradition', hi: 'माता-पिता की परिक्रमा', en: 'Circling the parents',
      partsHi: ['एक दिन शिव-पार्वती ने कहा: जो पूरे संसार की परिक्रमा करके पहले लौटेगा, उसे विशेष फल मिलेगा। कार्तिकेय तुरंत मोर पर उड़ चले।',
        'गणेश जी का वाहन छोटा-सा मूषक था। उन्होंने कुछ क्षण सोचा, फिर माता-पिता के चारों ओर श्रद्धा से तीन परिक्रमा कर दी।',
        'उन्होंने कहा — मेरे लिए आप ही संपूर्ण संसार हैं। माता-पिता प्रसन्न हुए और गणेश जी की बुद्धि की प्रशंसा की।',
        'चिंतन: बुद्धि का अर्थ है यह पहचानना कि सचमुच क्या महत्वपूर्ण है। आज अपने बड़ों के साथ कुछ समय बिताइए।'],
      partsEn: ['One day Shiva and Parvati said: whoever circles the whole world and returns first will receive a special fruit. Kartikeya flew off at once on his peacock.',
        'Ganesha’s mount was a small mouse. He thought for a moment, then walked three reverent circles around his parents.',
        '"For me, you are the whole world," he said. His parents were delighted and praised his wisdom.',
        'Reflection: wisdom is seeing what truly matters. Spend some time with your elders today.'] },
    { id: 'durga', deity: 'devi', source: 'Devi Mahatmya', hi: 'देवी के प्राकट्य की कथा', en: 'The rising of the Devi',
      partsHi: ['महिषासुर के अत्याचार से तीनों लोक त्रस्त थे। कोई भी देवता अकेले उसे रोक नहीं पा रहा था।',
        'तब सभी देवताओं का तेज एक जगह मिला, और उस प्रकाश से माँ दुर्गा प्रकट हुईं। हर देवता ने उन्हें अपना अस्त्र भेंट किया।',
        'माँ ने सिंह पर सवार होकर नौ दिन युद्ध किया और दसवें दिन महिषासुर को परास्त किया। धर्म की फिर से स्थापना हुई।',
        'चिंतन: जब सब अपनी अच्छाई एक साथ जोड़ते हैं, तब सबसे बड़ा अंधकार भी हार जाता है।'],
      partsEn: ['The three worlds suffered under Mahishasura. No single god could stop him.',
        'Then the radiance of all the gods joined together, and from that light Maa Durga arose. Each god offered her a weapon.',
        'Riding her lion she fought for nine days and on the tenth defeated Mahishasura. Dharma was restored.',
        'Reflection: when we join our goodness together, even the deepest darkness gives way.'] }
  ];
  // Fixed AI topic list: stories only, no free-text prompts.
  var AI_TOPICS = ['Hanuman meets Rama at Rishyamukha', 'Hanuman and the Ramcharitmanas tradition of Tulsidas', 'Hanuman in Ashoka Vatika',
    'Shiva and Markandeya', 'Shiva as Ardhanarishvara', 'Ganga descends on Shiva’s locks', 'Rama and the boat of Kevat',
    'Rama, Bharata and the padukas', 'Ganesha writes the Mahabharata', 'Ganesha and the moon', 'Durga and the nine forms of Navratri',
    'Savitri and Satyavan', 'Dhruva and the pole star', 'Prahlada and Narasimha', 'Sudama and Krishna'];
  function clean(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/[*#_`>|]/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim(); }
  function steps(k, lang) {
    var parts = lang === 'en' ? k.partsEn : k.partsHi, title = lang === 'en' ? k.en : k.hi;
    return parts.map(function (t, i) { return { id: 'katha', title: title + ' · ' + (i + 1) + '/' + parts.length, text: t, lang: lang, action: i === parts.length - 1 ? 'flowers' : 'glow', seconds: 12, style: 'katha' }; });
  }
  function prompt(topic, lang) {
    return 'Retell the traditional Hindu devotional story "' + topic + '" for calm listening' + (lang === 'hi' ? ' in simple Hindi (Devanagari script)' : ' in simple English') +
      '. Write exactly 5 short sections of at most 55 words each, separated by a blank line. Retell in your own words; do not quote scripture at length or invent verses. ' +
      'Be respectful to all traditions. Make no promise of blessings, cures, wealth or results for the listener. The last section starts with "' + (lang === 'hi' ? 'चिंतन:' : 'Reflection:') +
      '" and gives one kind everyday action. Plain text only.';
  }
  function parseAI(text, topic, lang) {
    var parts = clean(text).slice(0, 3600).split(/\n\s*\n/).map(function (p) { return p.replace(/\s+/g, ' ').trim(); }).filter(function (p) { return p.length > 15; }).slice(0, 8);
    if (parts.length < 2) throw new Error(lang === 'hi' ? 'कथा पूरी नहीं मिली। फिर से कोशिश करें।' : 'The katha came back incomplete. Please retry.');
    return parts.map(function (t, i) { return { id: 'katha-ai', title: topic + ' · ' + (i + 1) + '/' + parts.length, text: t, lang: lang, action: i === parts.length - 1 ? 'flowers' : 'glow', seconds: 14, style: 'katha', ai: true }; });
  }
  /* Calls the existing metered Worker route via RWBhaktiAccess.request (signed-in users only). */
  function compose(topic, lang, request) {
    if (AI_TOPICS.indexOf(topic) < 0) return Promise.reject(new Error('Choose a story from the list.'));
    var req = request || (root.RWBhaktiAccess && root.RWBhaktiAccess.request);
    if (!req) return Promise.reject(new Error('Sign in to RoamWise to compose a new katha.'));
    return req('ai', { method: 'POST', body: JSON.stringify({ prompt: prompt(topic, lang), locale: lang === 'hi' ? 'hi-IN' : 'en-IN' }) }).then(function (d) {
      if (!d || typeof d.text !== 'string') throw new Error('No katha came back. Please retry.');
      return parseAI(d.text, topic, lang);
    });
  }
  var api = { LIB: LIB, AI_TOPICS: AI_TOPICS, steps: steps, prompt: prompt, parseAI: parseAI, compose: compose,
    byDeity: function (deity) { return LIB.filter(function (k) { return k.deity === deity; }).concat(LIB.filter(function (k) { return k.deity !== deity; })); },
    get: function (id) { return LIB.find(function (k) { return k.id === id; }) || null; } };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.katha = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
