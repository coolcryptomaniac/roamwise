// @ts-nocheck
/* speak-pahari/speak.js — renders data/lexicon/phrasebook.json with a play button per phrase. */
(function(){
  var list = document.getElementById('spList'), book = null, lang = 'kfy';
  function el(tag, cls, text){ var e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; }
  function render(){
    list.textContent = '';
    ((book && book[lang]) || []).forEach(function(p){
      var li = el('li', 'sp-item'), btn = el('button', 'sp-play', '🔊');
      btn.setAttribute('aria-label', 'Play: ' + p.en);
      var txt = el('div', 'sp-text');
      txt.appendChild(el('b', 'sp-say', p.say));
      txt.appendChild(el('span', 'sp-hi', p.hi));
      txt.appendChild(el('span', 'sp-en', p.en));
      if(p.status === 'reviewed') txt.appendChild(el('i', 'sp-ok', '✓ checked by a native speaker'));
      btn.addEventListener('click', function(){
        btn.classList.add('is-on');
        window.RWPahariVoice.speak(p.say, lang).then(function(){ btn.classList.remove('is-on'); });
      });
      li.appendChild(btn); li.appendChild(txt); list.appendChild(li);
    });
  }
  document.querySelectorAll('.sp-tabs button').forEach(function(b){
    b.addEventListener('click', function(){
      lang = b.getAttribute('data-lang');
      document.querySelectorAll('.sp-tabs button').forEach(function(x){ x.setAttribute('aria-selected', String(x === b)); });
      if(window.RWPahariVoice) window.RWPahariVoice.stop();
      render();
    });
  });
  fetch('../data/lexicon/phrasebook.json').then(function(r){ return r.json(); }).then(function(j){ book = j; render(); })
    .catch(function(){ list.appendChild(el('li', 'sp-item', 'Could not load the phrases. Please try again.')); });
})();
