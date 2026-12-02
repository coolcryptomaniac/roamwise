/* Mandir voice engine: Panditji speaks (device text-to-speech) and listens (optional voice commands).
   - Speech uses the device's own voices by default, the same consent rule as the Kainchi player:
     online provider voices are used only after the person ticks "allow online voice".
   - Long lines are split at danda/punctuation so browsers that stop after ~15 s keep speaking.
   - Voice commands are off until tapped; the browser may send audio to its own speech service, which
     the UI says before starting. Nothing is recorded or sent to RoamWise.
   - parse() is pure and works on Hindi, Hinglish and English, so it is unit-tested in Node. */
(function (root) {
  'use strict';
  var STYLE = { narrate: { rate: 0.95, pitch: 1 }, katha: { rate: 0.9, pitch: 0.98 }, mantra: { rate: 0.78, pitch: 0.9 }, aarti: { rate: 0.85, pitch: 1.04 } };
  var COMMANDS = [
    ['stop', /\b(stop|ruko|bas|pause|band karo)\b|रुको|रुकिए|बंद|बस करो|ठहरो/i],
    ['bell', /\b(bell|ghanti|ghanta)\b|घंटी|घंटा|घण्टा/i],
    ['shankh', /\b(shankh|conch|shank)\b|शंख/i],
    ['flowers', /\b(flower|flowers|phool|pushp|petal)\w*|फूल|पुष्प|पुष्पांजलि/i],
    ['aarti', /\b(aarti|arti|aarathi)\b|आरती/i],
    ['katha', /\b(katha|story|kahani)\b|कथा|कहानी/i],
    ['pooja', /\b(pooja|puja|worship)\b|पूजा|पूजन/i],
    ['drone', /\b(music|tanpura|drone|sangeet)\b|संगीत|तानपुरा/i],
    ['vr', /\b(vr|virtual|headset|immersive)\b|वीआर/i],
    ['next', /\b(next|aage|agla)\b|आगे|अगला/i],
    ['temple', /\b(temple|mandir|dham)\b|मंदिर|धाम/i]
  ];
  var DEITY = [['hanuman', /hanuman|bajrang|maruti|हनुमान|बजरंग|मारुति/i], ['shiva', /shiv|mahadev|bhole|शिव|महादेव|भोले/i],
    ['rama', /\bram\b|rama|raghu|राम|रघु/i], ['ganesha', /ganesh|ganpati|vinayak|गणेश|गणपति|विनायक/i], ['vishnu', /vishnu|narayan|\bhari\b|krishna|venkatesh|jagannath|विष्णु|नारायण|हरि|कृष्ण|वेंकटेश|जगन्नाथ/i], ['devi', /devi|durga|mata|maa\b|देवी|दुर्गा|माता|माँ/i]];

  function parse(text) {
    var s = String(text || '').slice(0, 200), i;
    for (i = 0; i < COMMANDS.length; i += 1) if (COMMANDS[i][1].test(s)) {
      var out = { action: COMMANDS[i][0] };
      DEITY.forEach(function (d) { if (!out.deity && d[1].test(s)) out.deity = d[0]; });
      return out;
    }
    return null;
  }
  function chunks(text, max) {
    var m = max || 180, parts = String(text || '').replace(/\s+/g, ' ').replace(/([।॥.!?;:,])(\s*)/g, function (m, p, w, o, t) { return w === '' && o + m.length === t.length ? p : p + '\u0000'; }).split('\u0000') /* no regex lookbehind: SyntaxError on iOS < 16.4 */, out = [], cur = '';
    parts.forEach(function (p) {
      while (p.length > m) { var cut = p.lastIndexOf(' ', m); if (cut < 40) cut = m; out.push((cur + ' ' + p.slice(0, cut)).trim()); cur = ''; p = p.slice(cut).trim(); }
      if ((cur + ' ' + p).trim().length > m) { if (cur) out.push(cur.trim()); cur = p; } else cur = (cur + ' ' + p).trim();
    });
    if (cur.trim()) out.push(cur.trim());
    return out.filter(Boolean);
  }

  function Voice() { this.queue = []; this.speaking = false; this.gen = 0; this.allowOnline = false; this.onWord = null; this.onLine = null; this.listener = null; }
  Voice.prototype.canSpeak = function () { return !!(root.speechSynthesis && root.SpeechSynthesisUtterance); };
  Voice.prototype.pick = function (lang) {
    var list = root.RWKainchiUI && root.RWKainchiUI.ritualVoices ? root.RWKainchiUI.ritualVoices(lang, this.allowOnline) : [];
    if (!list.length && this.canSpeak()) list = root.speechSynthesis.getVoices().filter(function (v) { return (this.allowOnline || v.localService) && String(v.lang).indexOf(lang.split('-')[0]) === 0; }, this);
    return list[0] || null;
  };
  /* say(text, {lang, style}) → Promise resolved when finished or cancelled. */
  Voice.prototype.say = function (text, opts) {
    var self = this, o = opts || {}, lang = o.lang === 'en' ? 'en-IN' : 'hi-IN', st = STYLE[o.style] || STYLE.narrate, gen = this.gen;
    if (!this.canSpeak()) return Promise.resolve(false);
    var voice = this.pick(lang);
    return chunks(text).reduce(function (p, piece) {
      return p.then(function (ok) {
        if (!ok || gen !== self.gen) return false;
        return new Promise(function (resolve) {
          var u = new root.SpeechSynthesisUtterance(piece), done = false, guard;
          u.lang = voice ? voice.lang : lang; if (voice) u.voice = voice; u.rate = st.rate; u.pitch = st.pitch; u.volume = 1;
          function end(v) { if (done) return; done = true; root.clearTimeout(guard); self.speaking = false; resolve(v); }
          u.onstart = function () { self.speaking = true; if (self.onLine) self.onLine(piece); };
          u.onboundary = function (e) { if (self.onWord && e.name !== 'sentence') self.onWord(piece.substr(e.charIndex, e.charLength || 4)); };
          u.onend = function () { end(gen === self.gen); }; u.onerror = function () { end(false); };
          guard = root.setTimeout(function () { end(gen === self.gen); }, 2500 + piece.length * 160); // some engines never fire onend
          root.speechSynthesis.speak(u);
        });
      });
    }, Promise.resolve(true));
  };
  Voice.prototype.cancel = function () { this.gen += 1; this.speaking = false; if (this.canSpeak()) root.speechSynthesis.cancel(); };

  /* Voice commands. onCommand({action, deity}) */
  Voice.prototype.canListen = function () { return !!(root.SpeechRecognition || root.webkitSpeechRecognition); };
  Voice.prototype.listen = function (lang, onCommand, onState) {
    var R = root.SpeechRecognition || root.webkitSpeechRecognition, self = this; if (!R) return false;
    this.unlisten(); var rec = new R(), alive = true;
    rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN'; rec.continuous = true; rec.interimResults = false; rec.maxAlternatives = 3;
    if ('processLocally' in rec) { try { rec.processLocally = true; } catch (e) { /* not on this device */ } }
    rec.onresult = function (e) {
      for (var i = e.resultIndex; i < e.results.length; i += 1) {
        if (!e.results[i].isFinal) continue;
        for (var a = 0; a < e.results[i].length; a += 1) {
          var said = e.results[i][a].transcript, c = parse(said), D = root.RWMandir && root.RWMandir.director;
          if (!c && D) { var l = D.parse(said); if (l) c = { action: 'look', look: l }; }
          if (c) { onCommand(c, said); break; }
        }
      }
    };
    rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { alive = false; onState && onState('denied'); } };
    rec.onend = function () { if (alive && self.listener === handle) { try { rec.start(); } catch (e) { onState && onState('off'); } } else onState && onState('off'); };
    var handle = { stop: function () { alive = false; try { rec.stop(); } catch (e) { /* already stopped */ } } };
    this.listener = handle; try { rec.start(); onState && onState('on'); } catch (e) { onState && onState('off'); return false; }
    return true;
  };
  Voice.prototype.unlisten = function () { if (this.listener) { var l = this.listener; this.listener = null; l.stop(); } };
  Voice.prototype.stopAll = function () { this.cancel(); this.unlisten(); };

  var api = { Voice: Voice, parse: parse, chunks: chunks, STYLE: STYLE };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.voice = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
