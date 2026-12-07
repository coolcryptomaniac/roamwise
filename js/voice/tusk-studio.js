// @ts-nocheck
/* Ailon Tusk voice studio: opt-in turn-taking, not a claim of full-duplex audio.
   No microphone is opened on page load. Stop always cancels the loop. */
(function(root){
  var state={active:false,turns:0,limit:8,phase:'idle',answerPending:false,style:'friendly',session:0,interim:''};
  var panel=null,stage=null,body=null,subtitle=null,reply=null,cards=null,details=null,conversation=null;
  function escape(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function ensure(){
    if(typeof document==='undefined') return false;
    if(panel && panel.isConnected) return true;
    panel=document.createElement('section');
    panel.className='rw-orb-shell';panel.id='rwTuskStudio';panel.hidden=true;
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Ailon Tusk voice conversation');
    panel.innerHTML='<div class="rw-orb-layout"><header class="rw-orb-head"><strong>☁️ ✦ Ailon Tusk</strong><span>RoamWise · Shinobi voice</span><button type="button" class="rw-orb-close" aria-label="Close voice conversation">✕</button></header><div class="rw-orb-stage" data-phase="idle"><div class="rw-orb-glow"><div class="rw-orb-stars" aria-hidden="true"></div><div class="rw-orb-route" aria-hidden="true"></div><div class="rw-orb-core" aria-hidden="true"><span class="rw-orb-emblem" aria-hidden="true">☁</span><span class="rw-orb-brand">RW</span><span class="rw-orb-mountain" aria-hidden="true">⌁ ⛰ ⌁</span></div><div class="rw-orb-ring" aria-hidden="true"></div><div class="rw-orb-nodes" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><p class="rw-orb-phase" role="status" aria-live="polite">Ready to listen</p></div><p class="rw-orb-transcript"></p><section class="rw-orb-conversation" aria-label="Voice conversation" role="log" aria-live="polite" aria-relevant="additions"></section><div class="rw-orb-reply" aria-label="Tusk answer"></div><details class="rw-orb-full-answer" open><summary>📖 Your answer</summary><div class="rw-orb-full-content"></div></details><section class="rw-orb-cards" aria-label="Travel results"></section><div class="rw-orb-controls rw-orb-primary"><button type="button" data-action="listen">🎙️ Speak</button><button type="button" data-action="realtime" hidden>⚡ Realtime beta</button><button type="button" data-action="interrupt">⏹ Stop</button><button type="button" data-action="to-chat">💬 Open in chat</button></div><details class="rw-orb-more"><summary>⚙ Voice options</summary><div class="rw-orb-controls"><button type="button" data-action="read">🔊 Read again</button><button type="button" data-action="language">🌐 Voice language</button><button type="button" data-action="style">🎭 Friendly voice</button><button type="button" data-action="actor" aria-label="Select installed Indian voice actor">🎧 Voice actor</button><button type="button" data-action="provider">⚙️ Voice provider</button></div></details><section class="rw-orb-picker" hidden aria-label="Voice preferences"><header><strong class="rw-orb-picker-title">Voice options</strong><button type="button" data-action="dismiss-picker" aria-label="Close voice options">✕</button></header><p class="rw-orb-picker-note"></p><div class="rw-orb-picker-options" role="group" aria-label="Available choices"></div></section><p class="rw-orb-hint">Talk in Hindi, English or Hinglish. Responses depend on available device voices. Stop at any time. No always-on microphone.</p></div>';
    document.body.appendChild(panel);
    stage=panel.querySelector('.rw-orb-stage');body=panel.querySelector('.rw-orb-transcript');subtitle=panel.querySelector('.rw-orb-phase');reply=panel.querySelector('.rw-orb-reply');details=panel.querySelector('.rw-orb-full-content');cards=panel.querySelector('.rw-orb-cards');conversation=panel.querySelector('.rw-orb-conversation');
    panel.querySelector('.rw-orb-close').onclick=function(){stop(false);};
    var toChat=panel.querySelector('[data-action="to-chat"]');if(toChat)toChat.onclick=function(){stop(true);};
    var realtimeButton=panel.querySelector('[data-action="realtime"]');
    if(realtimeButton){realtimeButton.hidden=!realtimeAvailable();realtimeButton.onclick=function(){
      if(state.realtime){realtimeStop();setPhase('ready','Realtime stopped · tap Speak for standard voice');return;}
      if(typeof rwVoiceStop==='function')rwVoiceStop();
      if(typeof tuskStopSpeech==='function')tuskStopSpeech();
      realtimeStart().then(function(ok){if(ok)realtimeButton.textContent='⏹ End realtime';});
    };}
    panel.querySelector('[data-action="dismiss-picker"]').onclick=closeVoicePicker;
    panel.addEventListener('keydown',function(e){if(e.key==='Escape')stop();});
    panel.querySelector('[data-action="interrupt"]').onclick=stop;
    panel.querySelector('[data-action="listen"]').onclick=function(){listen(true);};
    panel.querySelector('[data-action="read"]').onclick=function(){if(root.rwTuskReplaySpeech)root.rwTuskReplaySpeech();};
    panel.querySelector('[data-action="language"]').onclick=function(){openVoicePicker('language');};
    panel.querySelector('[data-action="actor"]').onclick=function(){openVoicePicker('actor');};
    panel.querySelector('[data-action="provider"]').onclick=function(){stop();if(root.openSettings)root.openSettings();};
    panel.querySelector('[data-action="style"]').onclick=function(){
      var modes=['friendly','guide','kumaoni-style'],i=modes.indexOf(state.style);
      state.style=modes[(i+1)%modes.length];
      this.textContent=state.style==='guide'?'📚 Educational voice':state.style==='kumaoni-style'?'🏔️ Kumaoni-style':'🎭 Friendly voice';
      if(typeof root.showToast==='function')root.showToast('Voice style: '+state.style+' · regional style, not a native accent voice');
    };
    return true;
  }

  /* Real in-studio selectors: Android sometimes fills getVoices() only
     after voiceschanged. A toast behind this dialog is not actionable UI. */
  var pickerMode='',voicesListening=false;
  function closeVoicePicker(){
    pickerMode='';
    if(!panel)return;
    var box=panel.querySelector('.rw-orb-picker');
    if(box)box.hidden=true;
  }
  function setVoiceSelection(value){
    if(typeof root.localStorage==='undefined')return;
    try{root.localStorage.setItem('rw_tusk_voice_lang',value);}catch(e){}
  }
  function renderVoicePicker(){
    if(!panel || !pickerMode)return;
    var box=panel.querySelector('.rw-orb-picker'),title=box.querySelector('.rw-orb-picker-title'),
      note=box.querySelector('.rw-orb-picker-note'),area=box.querySelector('.rw-orb-picker-options');
    if(!area)return;
    area.replaceChildren();
    function item(label,detail,selected,fn){
      var b=document.createElement('button');
      b.type='button';b.className='rw-orb-picker-option';
      b.setAttribute('aria-pressed',String(!!selected));
      var strong=document.createElement('strong');strong.textContent=label;
      var small=document.createElement('small');small.textContent=detail;
      b.appendChild(strong);b.appendChild(small);
      b.onclick=fn;area.appendChild(b);
    }
    if(pickerMode==='language'){
      title.textContent='🌐 Voice language';
      note.textContent='Select speech language. Hinglish works using Hindi/Indian English voices. Kumaoni-style is a conversation style, not a native neural voice.';
      var pref=typeof root.rwTuskVoicePreference==='function'?root.rwTuskVoicePreference():'auto';
      [['auto','Automatic','Detect Hindi script or follow site language'],
       ['hi-IN','Hindi · हिन्दी','Prefer an installed Hindi India voice'],
       ['en-IN','English / Hinglish','Prefer an installed Indian English voice'],
       ['kumaoni','Kumaoni · कुमाऊँनी','Regional phrasing with available Hindi voice; not native Kumaoni synthesis']]
       .forEach(function(choice){
          item(choice[1],choice[2],pref===choice[0],function(){
            setVoiceSelection(choice[0]);
            if(typeof root.showToast==='function')root.showToast('Voice language: '+choice[1]);
            refreshVoiceControlLabels();closeVoicePicker();
          });
       });
    }else{
      title.textContent='🎧 Voice actor';
      note.textContent='Only voices actually installed in this browser. Android can load them after a short delay. Native app voices may differ.';
      var list=typeof root.rwTuskInstalledVoices==='function'?root.rwTuskInstalledVoices():[];
      var selected=typeof root.rwTuskSelectedVoice==='function'?root.rwTuskSelectedVoice():'';
      item('System default','Let the device pick the voice',!selected,function(){
        try{root.localStorage.setItem('rw_tusk_voice_actor','');}catch(e){}
        refreshVoiceControlLabels();closeVoicePicker();
      });
      list.forEach(function(v){
        item(String(v.name||v.lang),String(v.lang||'')+(v.localService?' · on-device':''),selected===v.voiceURI,function(){
          try{root.localStorage.setItem('rw_tusk_voice_actor',v.voiceURI||'');}catch(e){}
          refreshVoiceControlLabels();closeVoicePicker();
        });
      });
      if(!list.length){
        var empty=document.createElement('p');empty.className='rw-orb-no-voices';
        empty.textContent='No Indian Hindi/English voices reported yet. Using the device default; install or enable voices in device Text-to-speech settings.';
        area.appendChild(empty);
      }
      if(!voicesListening && root.speechSynthesis && typeof root.speechSynthesis.addEventListener==='function'){
        voicesListening=true;
        root.speechSynthesis.addEventListener('voiceschanged',function(){if(pickerMode==='actor')renderVoicePicker();});
      }
    }
  }
  function openVoicePicker(mode){
    if(!ensure())return false;
    pickerMode=mode==='actor'?'actor':'language';
    var box=panel.querySelector('.rw-orb-picker');box.hidden=false;
    renderVoicePicker();
    if(typeof box.scrollIntoView==='function')box.scrollIntoView({block:'nearest',behavior:'instant'});
    var first=box.querySelector('.rw-orb-picker-options button');
    if(first&&first.focus)first.focus();
    return true;
  }
  function refreshVoiceControlLabels(){
    if(!panel)return;
    var lang=typeof root.rwTuskVoicePreference==='function'?root.rwTuskVoicePreference():'auto';
    if(lang==='kumaoni')state.style='kumaoni-style';
    var speech=panel.querySelector('[data-action="language"]');
    if(speech)speech.textContent='🌐 '+(lang==='hi-IN'?'Hindi':lang==='en-IN'?'English / Hinglish':lang==='kumaoni'?'Kumaoni style':'Auto language');
    var actor=panel.querySelector('[data-action="actor"]');
    if(actor){
      var selected=typeof root.rwTuskSelectedVoice==='function'?root.rwTuskSelectedVoice():'';
      var voices=typeof root.rwTuskInstalledVoices==='function'?root.rwTuskInstalledVoices():[];
      var match=voices.filter(function(v){return v.voiceURI===selected;})[0];
      actor.textContent='🎧 '+(match?String(match.name||'Voice actor').slice(0,21):'System voice');
    }
  }
  function setPhase(phase,message){
    state.phase=phase;
    if(!ensure())return;
    stage.dataset.phase=phase;subtitle.textContent=message||phase;
  }
  function addTurn(who,message){
    if(!conversation)return;
    var turn=document.createElement('article');turn.className='rw-orb-turn rw-orb-turn-'+who;
    var name=document.createElement('strong');name.textContent=who==='user'?'You · आप':'✦ Ailon Tusk';
    var content=document.createElement('p');content.textContent=String(message||'').slice(0,1200);
    turn.appendChild(name);turn.appendChild(content);conversation.appendChild(turn);
    while(conversation.children && conversation.children.length>12)conversation.removeChild(conversation.firstChild);
    if(typeof turn.scrollIntoView==='function')turn.scrollIntoView({block:'nearest'});
  }
  function listen(manual){
    if(!state.active && !manual)return;
    if(state.realtime)return;
    if(typeof _rwVoiceActive!=='undefined' && _rwVoiceActive)return;
    if(!ensure())return;
    state.active=true;state.answerPending=false;state.interim='';
    var target='heroInput';
    if(typeof rwVoiceInputSupported==='function' && !rwVoiceInputSupported()){setPhase('error',root.RW_VOICE_UNSUPPORTED||'Voice input unavailable — type instead');return;}
    setPhase('listening','Listening · बोलिए');
    if(typeof rwVoiceStart==='function') rwVoiceStart(target);
    else setPhase('error','Voice input unavailable — type instead');
  }
  function start(){
    if(!ensure())return false;
    panel.hidden=false;if(panel.classList)panel.classList.remove('rw-orb-has-answer');state.active=true;state.turns=0;state.answerPending=false;state.session++;
    body.textContent='';reply.textContent='';if(details)details.textContent='';if(cards)cards.replaceChildren();if(conversation)conversation.replaceChildren();
    closeVoicePicker();refreshVoiceControlLabels();listen(true);panel.querySelector('[data-action="interrupt"]').focus();
    return true;
  }
  /* Voice is its own conversation. Its turns are tagged in heroLog (js/copilot/core.js cpBubble) and, on
     close, removed again — unless the user chose "Continue in chat", which keeps them for text follow-up. */
  function isActive(){return !!state.active;}
  function stop(keepInChat){
    if(root.RWVoiceStayBooking)root.RWVoiceStayBooking.reset();
    closeVoicePicker();state.active=false;state.answerPending=false;state.session++;
    realtimeStop();
    if(typeof rwVoiceStop==='function')rwVoiceStop();
    if(typeof tuskStopSpeech==='function')tuskStopSpeech();
    if(panel)panel.hidden=true;
    // Never re-submit a transcript. Keep the voice turns in the text chat only when asked to.
    var log=typeof document.getElementById==='function'?document.getElementById('heroLog'):null;
    if(log&&typeof log.querySelectorAll==='function'){
      if(keepInChat===true){log.querySelectorAll('[data-voice]').forEach(function(n){n.removeAttribute('data-voice');});if(log.children.length){log.style.display='block';log.scrollTop=log.scrollHeight;}}
      else{log.querySelectorAll('[data-voice]').forEach(function(n){n.remove();});if(!log.children.length)log.style.display='none';}
    }
    state.phase='idle';
  }
  function partialTranscript(t){
    if(!state.active || state.phase!=='listening')return false;
    state.interim=String(t||'').slice(0,260);
    if(body)body.textContent='You · listening: '+state.interim;
    return true;
  }
  function transcript(t){
    if(!state.active)return;
    state.interim='';
    state.turns++;state.answerPending=true;
    if(body)body.textContent='You: '+String(t||'').slice(0,240);
    addTurn('user',t);
    setPhase('thinking','Finding your answer…');
  }
  /* Safe, responsive, structured results; every value is textContent.
     Cards are navigation prompts, not live prices/road-open claims. */
  function resultModel(raw,intents){
    var query=String(raw||'').toLowerCase();
    var name=String(intents&&intents.dest||'').trim().slice(0,90);
    if(!name)return null;
    var type=/\b(landslide|road|blocked|traffic|safety|route|rasta|raasta)\b|सड़क|रास्ता/.test(query)?'road':
      /\b(hotel|homestay|stay|room|booking|book)\b|होटल|कमरा/.test(query)?'stay':
      /\b(weather|rain|snow|mausam|barish)\b|मौसम|बारिश/.test(query)?'weather':
      /\b(food|cafe|eat|khana|khaana)\b|खाना|भोजन/.test(query)?'food':'trip';
    var labels={road:['Route & road safety','Review dated official advisories'],
      stay:['Explore verified stays','Check availability before booking'],
      weather:['Weather & conditions','Check the forecast for your dates'],
      food:['Local food','Discover authentic regional dishes'],
      trip:['Discover '+name,'Create a day-wise travel plan']};
    return {name:name,type:type,title:labels[type][0],hint:labels[type][1]};
  }
  function renderResults(raw,intents){
    if(!cards)return null;
    cards.replaceChildren();
    var data=resultModel(raw,intents);
    if(!data)return null;
    var card=document.createElement('article');card.className='rw-orb-card';
    var badge=document.createElement('div');badge.className='rw-orb-badge';badge.textContent='✦ '+({road:'Route safety',stay:'Places to stay',weather:'Weather',food:'Local flavours',trip:'Destination guide'}[data.type]);
    var pictogram=document.createElement('div');pictogram.className='rw-orb-card-icon';
    pictogram.setAttribute('aria-hidden','true');pictogram.textContent=({road:'🛣️',stay:'🏡',weather:'🌤️',food:'🍲',trip:'🏔️'}[data.type]);
    var heading=document.createElement('h3');heading.textContent=data.name;
    var summary=document.createElement('p');summary.textContent=data.hint;
    var buttons=document.createElement('div');buttons.className='rw-orb-card-actions';
    function action(label,fn){
      var b=document.createElement('button');b.type='button';b.textContent=label;
      b.addEventListener('click',fn);buttons.appendChild(b);
    }
    action('🗺️ Plan trip',function(){
      stop();if(typeof cpGoPlan==='function')cpGoPlan(data.name,0);
    });
    action(data.type==='road'?'⚠️ Check road alerts':data.type==='stay'?'🏡 Find stays':'💬 Ask follow-up',function(){
      stop();
      if(typeof cpFollow==='function'){
        var prompts={road:'Check dated official road and safety advisories for ',
          stay:'Find verified stays and confirm live availability in ',
          weather:'Show the dated weather forecast for ',
          food:'Recommend local food in ',trip:'Tell me more about visiting '};
        cpFollow(prompts[data.type]+data.name);
      }
    });
    card.appendChild(pictogram);card.appendChild(badge);card.appendChild(heading);card.appendChild(summary);card.appendChild(buttons);
    if(intents && Number(intents.days)>0 && Number(intents.days)<=60){
      var length=document.createElement('div');length.className='rw-orb-card-duration';
      length.textContent='🗓️ '+Math.round(Number(intents.days))+' day trip · dates and prices need confirmation';card.appendChild(length);
    }
    cards.appendChild(card);return data;
  }
  function renderProviderFallback(query,intents){
    if(!cards)return;
    cards.replaceChildren();
    var card=document.createElement('article');card.className='rw-orb-fallback';
    var heading=document.createElement('h3');heading.textContent='⚡ AI is busy · Tusk still has tools';card.appendChild(heading);
    var note=document.createElement('p');
    note.textContent='Your request was not completed by the AI provider. You can retry, use the built-in trip planner, or ask by text. No live availability or route conditions are implied.';
    card.appendChild(note);
    var actions=document.createElement('div');actions.className='rw-orb-card-actions';
    function button(label,fn){var b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);actions.appendChild(b);}
    button('↻ Retry answer',function(){stop();if(typeof cpFollow==='function')cpFollow(String(query||'').slice(0,250));});
    if(intents&&intents.dest)button('🗺️ Built-in trip planner',function(){stop();if(typeof cpGoPlan==='function')cpGoPlan(intents.dest,Number(intents.days)||0);});
    button('⌨️ Ask by text',function(){stop();if(typeof root.openCopilot==='function')root.openCopilot();});
    card.appendChild(actions);cards.appendChild(card);
  }
  /* Expressive spoken introductions only. The factual answer remains intact.
     Kumaoni-inspired phrases are language style, not cloned regional audio. */
  /* What Tusk says out loud: a short, natural summary of the answer (title + the first few points),
     never the first 650 characters cut mid-sentence. Symbols, links and emoji are dropped so the voice
     sounds like a person; the full answer stays on screen. */
  function speakable(t){
    return String(t||'').replace(/https?:\/\/\S+/g,'').replace(/₹\s?([\d,]+)/g,'$1 rupees')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}✦·•|*#_>~`]/gu,' ')
      .replace(/\s*\([^)]{0,80}\)/g,'').replace(/\s+/g,' ').trim();
  }
  function sentences(t,max){
    var out=[],len=0;
    (String(t).match(/[^.!?।]+[.!?।]?/g)||[]).some(function(x){x=x.trim();if(!x)return false;if(len+x.length>max&&out.length)return true;out.push(x);len+=x.length;return len>=max;});
    return out.join(' ');
  }
  function spokenSummary(div,usable,raw){
    var hindi=/[ऀ-ॿ]/.test(String(raw||''))||(typeof root.rwSpeechOutputLang==='function'&&root.rwSpeechOutputLang(String(raw||''))==='hi-IN');
    var head=div.querySelector&&div.querySelector('h1,h2,h3,h4');
    var title=head?speakable(head.textContent):'';
    var points=[];
    if(div.querySelectorAll)Array.prototype.some.call(div.querySelectorAll('li'),function(li){var t=speakable(li.textContent);if(t.length>8)points.push(sentences(t,140));return points.length>=3;});
    var lead=speakable(div.querySelector&&div.querySelector('p')?div.querySelector('p').textContent:usable);
    var body;
    if(points.length>=2){
      body=(title?title+'. ':'')+(hindi?'मुख्य बातें: ':'Here are the highlights. ')+points.map(function(p,i){return (hindi?'':['First, ','Then, ','And '][i]||'')+p.replace(/[.!?]?$/,'.');}).join(' ');
    }else body=sentences(lead||speakable(usable),360);
    body=sentences(body,480);
    var close=hindi?' पूरा प्लान स्क्रीन पर है। कुछ बदलना हो तो बोलिए।':' The full plan is on your screen. Tell me if you want to change anything.';
    return body+close;
  }
  function spokenStyle(text,query){
    var say=String(text||''),q=String(query||'').toLowerCase();
    var hindi=/[\u0900-\u097f]/.test(say)||
      (typeof root.rwSpeechOutputLang==='function' && root.rwSpeechOutputLang(say)==='hi-IN');
    var route=/\b(road|route|traffic|blocked|landslide|rasta|raasta)\b|सड़क|रास्ता/.test(q);
    var educational=/\b(history|culture|why|how|explain|facts|learn|temple)\b|इतिहास|संस्कृति|मंदिर/.test(q);
    if(state.style==='guide'){
      return say; // Guide mode stays factual without prefixed chatter.
    }
    if(state.style==='kumaoni-style'){
      return (hindi?'भुला, सुनो ज़रा। ':'Bhula, suno zara. ')+say;
    }
    if(route)return (hindi?'रास्ते की बात है, ध्यान से सुनिए। ':'Quick road note first. ')+say;
    if(educational)return say;
    return say;
  }
  /* Keep the answer's own structure (headings, lists, tables, links) instead of flattening it to one block
     of text. Only safe tags survive; attributes are dropped except https/relative links. */
  var SAFE_TAGS={H1:'h3',H2:'h3',H3:'h4',H4:'h4',P:'p',UL:'ul',OL:'ol',LI:'li',STRONG:'strong',B:'strong',EM:'em',I:'em',BR:'br',TABLE:'table',THEAD:'thead',TBODY:'tbody',TR:'tr',TD:'td',TH:'th',A:'a',BLOCKQUOTE:'blockquote',SMALL:'small'};
  function cleanInto(src,dest){
    Array.prototype.forEach.call(src.childNodes,function(n){
      if(n.nodeType===3){if(n.textContent)dest.appendChild(document.createTextNode(n.textContent));return;}
      if(n.nodeType!==1)return;
      var tag=SAFE_TAGS[n.tagName];
      if(!tag){cleanInto(n,dest);return;}
      var out=document.createElement(tag);
      if(tag==='a'){var h=n.getAttribute('href')||'';if(/^(https:\/\/|\/|#)/.test(h)){out.setAttribute('href',h);if(/^https:/.test(h)){out.target='_blank';out.rel='noopener noreferrer';}}}
      cleanInto(n,out);
      if(tag==='br'||out.textContent.trim())dest.appendChild(out);
    });
  }
  function formatted(div){
    try{return formattedInto(div);}catch(e){return false;} /* plain-text fallback below */
  }
  function formattedInto(div){
    if(!details||!div||!div.childNodes||typeof div.querySelector!=='function'||!div.querySelector('p,ul,ol,li,h1,h2,h3,h4,table,br,strong'))return false;
    details.replaceChildren();
    var art=document.createElement('article');art.className='rw-orb-answer-tile rw-orb-rich';
    cleanInto(div,art);
    if(!art.textContent.trim())return false;
    details.appendChild(art);
    var full=details.closest&&details.closest('details');if(full)full.open=true;
    return true;
  }
  function answer(html,raw,intents){
    if(!state.active || !state.answerPending)return false;
    state.answerPending=false;
    if(!ensure())return false;
    var div=document.createElement('div');div.innerHTML=String(html||'');
    div.querySelectorAll('script,style,button,nav,.rw-connected,.rw-rail,.rw-tusk-commerce').forEach(function(n){n.remove();});
    // Preserve all answer text in the Studio. The voice reads a shorter excerpt,
    // but users must not have to close the Studio to see the full itinerary.
    var complete=String(div.textContent||'').replace(/\s+/g,' ').trim().slice(0,20000);
    // Preserve a valid built-in/cached answer even when a provider warning is appended.
    var diagnostic=/⚡ AI engines unreachable right now/i.test(complete);
    var usable=diagnostic?complete.split(/⚡ AI engines unreachable right now/i)[0].trim():complete;
    var speech=intents&&intents._voiceStay?String(intents._voiceStaySpeech||usable):spokenSummary(div,usable,raw);
    if(panel&&panel.classList)panel.classList.add('rw-orb-has-answer');
    if(!complete){setPhase('ready','Answer is on screen · tap Speak to continue');return false;}
    if(details && formatted(div)){ /* structured answer rendered below; skip the plain-text tiles */ }
    else if(details){
      details.replaceChildren();
      // Prefer readable topic paragraphs over one tile per sentence. The old
      // algorithm generated "Detail 22" and split budgets mid-number on mobile.
      var meaningful=usable.replace(/\s+/g,' ').trim();
      var chunks=meaningful.match(/.{1,650}(?:\s|$)/g)||[meaningful];
      var first=document.createElement('article');first.className='rw-orb-answer-tile';
      var firstHeading=document.createElement('strong');firstHeading.textContent='✦ Travel overview';
      var firstText=document.createElement('p');firstText.textContent=chunks[0]||meaningful;
      first.appendChild(firstHeading);first.appendChild(firstText);details.appendChild(first);
      if(chunks.length>1){
        var full=document.createElement('details');full.className='rw-orb-long-answer';
        var summary=document.createElement('summary');summary.textContent='Read complete answer';
        var text=document.createElement('p');text.textContent=chunks.slice(1).join(' ');
        full.appendChild(summary);full.appendChild(text);details.appendChild(full);
      }
    }
    reply.textContent='';
    var providerBusy=(diagnostic && usable.length<20) || (!diagnostic && /(?:AI engines unreachable|Too many requests|rate limit|service unavailable|managed.AI allowance is used|HTTP 429|AI provider unavailable)/i.test(complete));
    // The modal owns the visible answer in voice mode. Never overlay a giant
    // failure headline across the orb or duplicate it as spoken travel advice.
    if(providerBusy){
      reply.textContent='The hosted AI is temporarily unavailable. Try again or use the built-in planner.';
      if(details){details.replaceChildren();var info=document.createElement('p');info.textContent='The AI service could not finish this request. No booking, live price or availability was confirmed.';details.appendChild(info);}
    }
    addTurn('assistant',providerBusy?'AI provider unavailable. Use the built-in planner or try again.':speech);
    if(providerBusy){
      renderProviderFallback(raw,intents);
    }else{
      if(intents&&intents._voiceStay){
        cards.replaceChildren();var booking=document.createElement('div');booking.innerHTML=String(html||'');
        booking.querySelectorAll('[data-rw-voice-stay],.rw-voice-stay a').forEach(function(action){cards.appendChild(action.cloneNode(true));});
      }else renderResults(raw,intents);
      try{if(root.RWConnectedDiscovery&&cards)root.RWConnectedDiscovery.renderInto(cards,raw,intents);}catch(e){}
      try{if(root.RWTuskCommerce&&cards)root.RWTuskCommerce.renderInto(cards,raw,intents);}catch(e){}
    }
    if(!(intents&&intents._voiceStay)&&/\b(pay|payment|refund|checkout|otp|password|emergency|sos)\b/i.test(String(raw||''))){
      setPhase('ready','Important details are on screen. Tap Speak for another question.');
      return false;
    }
    // Never narrate a provider failure as though it were a successful itinerary.
    if(providerBusy){
      setPhase('ready','AI provider unavailable · review the message or retry later');
      return false;
    }
    setPhase('speaking','Tusk is speaking · interrupt any time');
    if(root.rwVoiceEnabled && !root.rwVoiceEnabled()){
      setPhase('ready','Voice is muted in Settings. The answer is above.');
      return false;
    }
    if(typeof tuskSpeak==='function'){
      tuskSpeak(intents&&intents._voiceStay?speech:spokenStyle(speech,raw));
      // Native TTS completion semantics differ; users can continue via Speak.
      if(root.Capacitor || (root.RW && root.RW.speak && !root.speechSynthesis))setPhase('ready','Listen to the reply, then tap Speak for the next turn.');
    }else setPhase('ready','Read your answer above, then tap Speak.');
    return true;
  }
  function speechStarted(){if(state.active)setPhase('speaking','Speaking · सुनिए · tap Stop to interrupt');}
  /* Opt-in realtime pilot: use native WebRTC only with an explicitly configured
     short-lived session endpoint. No secret or provider API key in the browser.
     Existing browser speech recognition remains the default fallback. */
  function realtimeAvailable(){
    return !!(root && root.isSecureContext && root.RW_CONFIG &&
      /^https:\/\//.test(String(root.RW_CONFIG.realtimeVoiceSessionUrl||'')) &&
      root.navigator && root.navigator.mediaDevices && root.navigator.mediaDevices.getUserMedia &&
      root.RTCPeerConnection);
  }
  function realtimeStart(){
    if(!state.active || !realtimeAvailable())return Promise.resolve(false);
    if(state.realtime)return Promise.resolve(true);
    var url=String(root.RW_CONFIG.realtimeVoiceSessionUrl);
    var token=state.session;
    var pc=null,stream=null;
    setPhase('thinking','Connecting realtime voice…');
    return root.navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      .then(function(mic){
        stream=mic;
        if(!state.active||state.session!==token)throw Error('Session ended');
        pc=new root.RTCPeerConnection();
        mic.getTracks().forEach(function(track){pc.addTrack(track,mic);});
        var speaker=document.createElement('audio');speaker.autoplay=true;speaker.setAttribute('playsinline','');
        pc.ontrack=function(event){speaker.srcObject=event.streams[0];};
        var events=pc.createDataChannel('oai-events');
        events.onmessage=function(event){
          if(!state.active||state.session!==token)return;
          var msg;try{msg=JSON.parse(event.data);}catch(e){return;}
          if(msg.type==='input_audio_buffer.speech_started')setPhase('listening','Listening · बोलिए');
          if(msg.type==='response.audio.delta'||msg.type==='response.output_audio.delta')setPhase('speaking','Tusk is speaking · interrupt any time');
          if(msg.type==='conversation.item.input_audio_transcription.completed' && msg.transcript)addTurn('user',msg.transcript);
          if((msg.type==='response.audio_transcript.done'||msg.type==='response.output_audio_transcript.done') && msg.transcript)addTurn('assistant',msg.transcript);
          if(msg.type==='error')setPhase('error','Realtime provider error · switch to standard voice');
        };
        return pc.createOffer().then(function(offer){
          return pc.setLocalDescription(offer).then(function(){
            return root.fetch(url,{method:'POST',headers:{'Content-Type':'application/sdp'},body:offer.sdp,cache:'no-store'});
          });
        }).then(function(response){
          if(!response.ok)throw Error('Realtime session '+response.status);
          return response.text();
        }).then(function(answer){
          if(!state.active||state.session!==token)throw Error('Session ended');
          return pc.setRemoteDescription({type:'answer',sdp:answer});
        }).then(function(){
          state.realtime={pc:pc,stream:stream,speaker:speaker,events:events};
          setPhase('listening','Realtime voice connected · बोलिए');
          return true;
        });
      }).catch(function(){
        if(pc)try{pc.close();}catch(e){}
        if(stream)stream.getTracks().forEach(function(track){track.stop();});
        if(state.active&&state.session===token)setPhase('ready','Realtime unavailable · use standard Speak');
        return false;
      });
  }
  function realtimeStop(){
    var live=state.realtime;state.realtime=null;
    if(!live)return;
    if(panel){var b=panel.querySelector('[data-action="realtime"]');if(b)b.textContent='⚡ Realtime beta';}
    try{live.pc.close();}catch(e){}
    try{live.stream.getTracks().forEach(function(track){track.stop();});}catch(e){}
    try{live.speaker.pause();live.speaker.srcObject=null;}catch(e){}
  }
  function speechEnd(){
    if(state.realtime)return;
    if(!state.active || state.phase!=='speaking')return;
    if(state.turns>=state.limit){setPhase('ready','Conversation paused after 8 turns. Tap Speak to continue.');return;}
    // A new capture only follows an explicit opt-in start; permission/browser
    // restrictions can still require another tap.
    setPhase('ready','Your turn · बोलिए · tap Speak if microphone needs permission');
    var session=state.session;
    if(typeof setTimeout==='function')setTimeout(function(){
      if(state.active && session===state.session && state.phase==='ready')listen(false);
    },180);
  }
  function listenFailure(message){if(state.active && state.phase==='listening')setPhase('error',message||'Voice input unavailable — type instead');}
  function speechFailure(){if(state.active)setPhase('ready','Voice unavailable. Read above, then tap Speak.');}
  var api={start:start,stop:stop,isActive:isActive,realtimeAvailable:realtimeAvailable,realtimeStart:realtimeStart,realtimeStop:realtimeStop,listen:listen,transcript:transcript,partialTranscript:partialTranscript,answer:answer,resultModel:resultModel,renderProviderFallback:renderProviderFallback,spokenStyle:spokenStyle,openVoicePicker:openVoicePicker,renderVoicePicker:renderVoicePicker,speechStarted:speechStarted,speechEnd:speechEnd,speechFailure:speechFailure,listenFailure:listenFailure,state:state};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.RWTuskVoiceStudio=api;
})(typeof window!=='undefined'?window:null);
