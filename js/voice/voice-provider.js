// @ts-nocheck
/* User-funded voice: default browser voices cost RoamWise no model inference.
   Sarvam BYOK remains explicit opt-in and requires configured HTTPS Worker.
   The BYOK key is held only in this page's JS memory; never persisted/logged. */
(function(root){
  var provider='device',model='bulbul:v4-flash',key='',audio=null,nonce=0;
  try{if(root.localStorage&&['sarvam','startup'].includes(localStorage.getItem('rw_tusk_voice_provider')))provider=localStorage.getItem('rw_tusk_voice_provider');}catch(e){}
  function endpoint(){
    var config=root.RW_CONFIG||{},base=String(config.workerUrl||'');
    if(!/^https:\/\//.test(base))return '';
    return base.replace(/\/+$/,'')+'/voice/sarvam/byok';
  }
  async function startupCall(op,body){
    var u=root.firebase&&root.firebase.auth&&root.firebase.auth().currentUser;
    var base=String((root.RW_CONFIG||{}).workerUrl||'');
    if(!u||u.isAnonymous||!/^https:\/\//.test(base))throw Error('Sign in for startup voice');
    var ctl=new AbortController(),timer=setTimeout(function(){ctl.abort();},25000);
    try{
      var token=await u.getIdToken();
      var options={method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:ctl.signal};
      if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
      var r=await root.fetch(base.replace(/\/+$/,'')+'/voice/sarvam/startup/'+op,options);
      var d=await r.json();
      if(!r.ok||root.firebase.auth().currentUser?.uid!==u.uid)throw Error(d.error||'Startup voice unavailable');
      return d;
    }finally{clearTimeout(timer);}
  }
  function selected(){return provider;}
  function setProvider(value){
    provider=['sarvam','startup'].includes(value)?value:'device';
    try{localStorage.setItem('rw_tusk_voice_provider',provider);}catch(e){}
    return provider;
  }
  function setModel(value){model=value==='bulbul:v3'?'bulbul:v3':'bulbul:v4-flash';return model;}
  function setKey(value){key=String(value||'').trim().slice(0,512);return !!key;}
  function clearKey(){key='';stop();}
  function hasKey(){return !!key;}
  function stop(){
    nonce++;
    if(audio){try{audio.pause();audio.src='';}catch(e){}audio=null;}
  }
  function speak(text,language){
    if(provider==='device')return Promise.resolve(false);
    if(provider==='sarvam'&&(!key||!endpoint())){
      if(typeof root.showToast==='function')root.showToast(key?
        'Sarvam BYOK needs the configured HTTPS Cloudflare voice gateway. Using device voice.':
        'Add your Sarvam API key in Voice Provider Settings. Using device voice.');
      return Promise.resolve(false);
    }
    var say=String(text||'').slice(0,650),tag=++nonce;
    var voiceLang=language==='hi-IN'?'hi-IN':'en-IN';
    var call=provider==='startup'?startupCall('tts',{text:say,language_code:voiceLang}):
      root.fetch(endpoint(),{method:'POST',headers:{'Content-Type':'application/json'},
      cache:'no-store',body:JSON.stringify({key:key,text:say,language_code:voiceLang,model:model})})
      .then(function(response){if(!response.ok)throw Error('Sarvam '+response.status);return response.json();});
    return call
      .then(function(result){
        if(tag!==nonce)return true;
        var data=String(result&&result.audio||'');
        if(!data||data.length>3500000||!/^[A-Za-z0-9+/=]+$/.test(data))throw Error('Invalid audio');
        audio=new Audio('data:audio/mpeg;base64,'+data);
        audio.onended=function(){if(tag!==nonce)return;audio=null;
          if(root.RWTuskVoiceStudio)root.RWTuskVoiceStudio.speechEnd();};
        return audio.play().then(function(){return true;});
      }).catch(function(){
        if(tag!==nonce)return true;
        if(typeof root.showToast==='function')root.showToast('Sarvam voice unavailable — using device voice');
        return false;
      });
  }
  function mount(){
    if(typeof document==='undefined')return;
    var host=document.querySelector('#settingsOverlay .modal-body');
    if(!host||document.getElementById('rwVoiceProviderSettings'))return;
    var block=document.createElement('section');block.id='rwVoiceProviderSettings';
    block.className='rw-voice-provider-panel';
    var title=document.createElement('h3');title.textContent='🎙️ Ailon Tusk · Voice provider';block.appendChild(title);
    var note=document.createElement('p');note.textContent='Free default: your device voice. Optional Sarvam BYOK is charged by Sarvam to your own account. Startup voice is optional: short microphone clips and answer text are sent to Sarvam. Verified sign-in and shared grant availability required; device voice remains free. No unlimited cloud voice is promised.';block.appendChild(note);
    var label=document.createElement('label');label.textContent='Voice mode ';
    var select=document.createElement('select');select.id='rwVoiceProviderPick';
    [['device','Free device voice'],['sarvam','Sarvam Bulbul · BYOK'],['startup','Sarvam startup voice · limited pilot']].forEach(function(x){
      var option=document.createElement('option');option.value=x[0];option.textContent=x[1];select.appendChild(option);});
    select.value=provider;select.onchange=function(){setProvider(select.value);};
    label.appendChild(select);block.appendChild(label);
    var modelLabel=document.createElement('label');modelLabel.textContent=' Sarvam model ';
    var modelSelect=document.createElement('select');modelSelect.id='rwVoiceModelPick';
    [['bulbul:v4-flash','Bulbul v4 Flash · latest, lower cost'],['bulbul:v3','Bulbul v3 · stable']].forEach(function(x){
      var opt=document.createElement('option');opt.value=x[0];opt.textContent=x[1];modelSelect.appendChild(opt);});
    modelSelect.value=model;modelSelect.onchange=function(){setModel(modelSelect.value);};modelLabel.appendChild(modelSelect);block.appendChild(modelLabel);
    var keyLabel=document.createElement('label');keyLabel.textContent=' API key (this tab only) ';
    var keyInput=document.createElement('input');keyInput.type='password';keyInput.autocomplete='off';keyInput.placeholder='Paste Sarvam API key';keyInput.id='rwVoiceKeyInput';keyLabel.appendChild(keyInput);block.appendChild(keyLabel);
    var save=document.createElement('button');save.type='button';save.textContent='Use key for this tab';
    save.onclick=function(){setKey(keyInput.value);keyInput.value='';status.textContent=hasKey()?'Key in memory until tab closes':'Enter a key';};
    block.appendChild(save);
    var clear=document.createElement('button');clear.type='button';clear.textContent='Clear voice key';
    clear.onclick=function(){clearKey();status.textContent='Key cleared';};block.appendChild(clear);
    var status=document.createElement('p');status.setAttribute('role','status');status.textContent=hasKey()?'Key in memory until tab closes':'No Sarvam voice key entered';block.appendChild(status);
    var steps=document.createElement('p');steps.textContent='Setup: 1. Open the Sarvam dashboard and sign in. 2. Create an API key and review credits/rates. 3. Select Sarvam above. 4. Paste key and tap Use key. 5. Start Voice Mode. A RoamWise HTTPS Cloudflare voice gateway must also be configured; otherwise device voice remains active.';block.appendChild(steps);
    var link=document.createElement('a');link.href='https://dashboard.sarvam.ai';link.rel='noopener noreferrer';link.target='_blank';link.textContent='Open Sarvam dashboard ↗';block.appendChild(link);
    var adminButton=document.createElement('button');adminButton.type='button';adminButton.textContent='Admin: startup grant / editorial tools';
    var adminPanel=document.createElement('div');adminPanel.hidden=true;
    adminButton.onclick=async function(){
      try{
        var d=await startupCall('status');adminPanel.hidden=false;
        adminPanel.textContent='Grant '+(d.active?'active':'inactive or paused')+' · reserved ₹'+(d.totalPaise/100).toFixed(2)+' · today ₹'+(d.dayPaise/100).toFixed(2)+' · month ₹'+(d.monthPaise/100).toFixed(2);
        var source=document.createElement('select'),target=document.createElement('select');
        ['en-IN','hi-IN','kn-IN','ta-IN','te-IN','bn-IN','mr-IN','ml-IN','gu-IN','pa-IN','od-IN'].forEach(function(l){[source,target].forEach(function(s){var o=document.createElement('option');o.value=l;o.textContent=l;s.appendChild(o);});});target.value='hi-IN';
        var input=document.createElement('textarea');input.maxLength=2000;input.placeholder='Reviewed public guide text — no personal information';
        var check=document.createElement('input');check.type='checkbox';var label=document.createElement('label');label.appendChild(check);label.append(' I confirm this is non-personal editorial content with appropriate rights.');
        var result=document.createElement('div');result.setAttribute('role','status');
        var buttons=[];
        ['translate','audio'].forEach(function(op){var button=document.createElement('button');button.type='button';button.textContent=op==='audio'?'Generate reusable audio':'Translate for review';buttons.push(button);button.onclick=async function(){
          if(!check.checked){result.textContent='Confirm editorial rights first.';return;}
          buttons.forEach(function(x){x.disabled=true;});result.textContent='Processing…';
          try{var out=await startupCall(op,{text:input.value,language_code:target.value,source_language_code:source.value,editorial:true});
            result.textContent=out.cached?'Reused cached asset. ':'Generated; review before publication. ';
            if(out.text){var pre=document.createElement('pre');pre.textContent=out.text;result.appendChild(pre);}
            if(out.audio){var player=document.createElement('audio');player.controls=true;player.src='data:audio/mpeg;base64,'+out.audio;result.appendChild(player);var a=document.createElement('a');a.href=player.src;a.download='roamwise-guide.mp3';a.textContent='Save audio';result.appendChild(a);}
          }catch(e){result.textContent='Unavailable: '+e.message;}finally{buttons.forEach(function(x){x.disabled=false;});}
        };adminPanel.appendChild(button);});
        adminPanel.append(source,target,input,label,result);
      }catch(e){adminPanel.hidden=false;adminPanel.textContent='Admin access or grant ledger unavailable.';}
    };block.append(adminButton,adminPanel);
    var warn=document.createElement('p');warn.textContent='Security: BYOK requests pass through the configured RoamWise Worker to Sarvam. Key stays out of localStorage and is not saved by the gateway. Never share your key in a public chat.';block.appendChild(warn);
    host.insertBefore(block,host.firstChild);
  }
  root.RWTuskVoiceProvider={selected:selected,setProvider:setProvider,setModel:setModel,
    setKey:setKey,clearKey:clearKey,hasKey:hasKey,speak:speak,stop:stop,mount:mount,endpoint:endpoint,startupCall:startupCall};
})(typeof window!=='undefined'?window:null);
