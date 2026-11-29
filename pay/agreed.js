/* pay/agreed.js — pay an agreed amount through Cashfree (worker/handlers/direct-pay.js: /pay/agreed, /pay/status). */
(function(){
  var API='https://roamwise-api.founder-f53.workers.dev',$=function(i){return document.getElementById(i)},out=$('copyStatus');
  function say(t,bad){out.textContent=t;out.style.color=bad?'#ffb4a4':''}
  var back=(location.search.match(/[?&]order=(agr_[A-Z0-9]{16})/)||[])[1];
  if(back){say('Confirming your payment…');fetch(API+'/pay/status?order='+back).then(function(r){return r.json()}).then(function(j){say(j.status==='paid'?'Payment received. A receipt and GST invoice are on their way to your email. Thank you!':j.status==='refunded'?'This payment was refunded.':'Payment not completed yet. If money left your account it is confirmed automatically, or refunded.',j.status!=='paid')}).catch(function(){say('Could not check the payment right now. Your receipt email has the status.',true)})}
  $('agForm').addEventListener('submit',function(e){e.preventDefault();var b=$('agPay');b.disabled=true;say('Opening secure payment…');
    fetch(API+'/pay/agreed',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({amount:+$('agAmount').value,purpose:$('agPurpose').value,name:$('agName').value,email:$('agEmail').value,phone:$('agPhone').value})})
    .then(function(r){return r.json()}).then(function(j){if(!j.payment_session_id)throw Error(j.message||'Payment could not start. Nothing was charged.');
      return new Promise(function(res,rej){if(window.Cashfree)return res();var s=document.createElement('script');s.src='https://sdk.cashfree.com/js/v3/cashfree.js';s.onload=res;s.onerror=function(){rej(Error('Payment page could not load.'))};document.head.appendChild(s)}).then(function(){return window.Cashfree({mode:j.environment}).checkout({paymentSessionId:j.payment_session_id,redirectTarget:'_self'})})})
    .catch(function(err){b.disabled=false;say(err.message,true)})});
})();
