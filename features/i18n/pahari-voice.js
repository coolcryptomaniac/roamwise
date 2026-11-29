// @ts-nocheck
/* features/i18n/pahari-voice.js — RWPahariVoice: read Kumaoni (kfy) or Garhwali (gbm) aloud.
   Asks the Worker (/voice/pahari) for a cached Sarvam recording; if the Worker says {fallback:'device'}
   (no key, cap reached, text not in the phrasebook) the device's own Hindi voice reads it, which is free. */
(function(root){
  var WORKER = 'https://roamwise-api.founder-f53.workers.dev';
  var audio = null, nonce = 0;
  function base(){
    var c = root.RW_CONFIG || {}, u = String(c.workerUrl || WORKER);
    return /^https:\/\//.test(u) ? u.replace(/\/+$/, '') : WORKER;
  }
  function speakable(s){
    return String(s || '').normalize('NFC').replace(/([ा-ौंँ])्/g, '$1')
      .replace(/्(?=[\s।?!,.।]|$)/g, '').replace(/ऽ/g, '').replace(/\s+/g, ' ').trim();
  }
  function stop(){
    nonce++;
    if(audio){ try{ audio.pause(); audio.src = ''; }catch(e){} audio = null; }
    try{ if(root.speechSynthesis) root.speechSynthesis.cancel(); }catch(e){}
  }
  function device(text){
    return new Promise(function(done){
      try{
        if(!root.speechSynthesis || !root.SpeechSynthesisUtterance) return done('none');
        var u = new root.SpeechSynthesisUtterance(speakable(text));
        u.lang = 'hi-IN'; u.rate = 0.9;
        var vs = root.speechSynthesis.getVoices ? root.speechSynthesis.getVoices() : [];
        for(var i = 0; i < vs.length; i++) if(/^hi/i.test(vs[i].lang)){ u.voice = vs[i]; break; }
        u.onend = function(){ done('device'); }; u.onerror = function(){ done('none'); };
        root.speechSynthesis.speak(u);
      }catch(e){ done('none'); }
    });
  }
  /* Resolves 'sarvam', 'device' or 'none'. */
  function speak(text, lang){
    stop();
    var tag = nonce, say = String(text || '').trim();
    if(!say) return Promise.resolve('none');
    if(lang !== 'kfy' && lang !== 'gbm') return device(say);
    var url = base() + '/voice/pahari?lang=' + lang + '&text=' + encodeURIComponent(say);
    return root.fetch(url).then(function(r){
      var type = r.headers.get('Content-Type') || '';
      if(!r.ok || type.indexOf('audio/') !== 0) throw Error('fallback');
      return r.blob();
    }).then(function(blob){
      if(tag !== nonce) return 'sarvam';
      audio = new root.Audio(root.URL.createObjectURL(blob));
      return audio.play().then(function(){ return 'sarvam'; });
    }).catch(function(){ return tag === nonce ? device(say) : 'none'; });
  }
  root.RWPahariVoice = { speak: speak, stop: stop, speakable: speakable };
})(typeof window !== 'undefined' ? window : globalThis);
