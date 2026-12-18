// @ts-nocheck
/* ============================================================================
   js/admin/shop-sales-links.js
   ----------------------------------------------------------------------------
   Admin page card "Shop sales links": add, edit, switch off or remove a person
   whose link roamwise.co.in/shop/?via=<name> tags shop sales for a monthly
   commission report. The list lives in private R2 behind the Worker's
   admin-only /admin/shop/referrers, so emails and phones never reach GitHub,
   Firestore's public config or this repo. Uses the admin page's own $, esc,
   toast, openModal, closeModal and the signed-in Firebase user.
   ========================================================================= */
var RWShopLinks = (function(){
  var API = 'https://roamwise-api.founder-f53.workers.dev/admin/shop/referrers';
  var LIST = [];

  async function call(body){
    var user = firebase.auth().currentUser;
    if(!user) throw new Error('Sign in as admin first.');
    var r = await fetch(API, body ? { method:'POST', headers:{ authorization:'Bearer '+await user.getIdToken(), 'content-type':'application/json' }, body:JSON.stringify(body) }
                                 : { headers:{ authorization:'Bearer '+await user.getIdToken() } });
    var out = await r.json().catch(function(){ return {}; });
    if(!r.ok) throw new Error(out.message || out.error || 'The site could not be reached.');
    LIST = out.referrers || [];
    render();
    return out;
  }

  function render(){
    var box = $('shopLinksList'); if(!box) return;
    if(!LIST.length){ box.innerHTML = '<div class="empty">No shop sales links yet.</div>'; return; }
    box.innerHTML = '<table><tr><th>Name</th><th>Link</th><th>Rate</th><th>Monthly cap</th><th></th></tr>' + LIST.map(function(r){
      return '<tr' + (r.active ? '' : ' style="opacity:.55"') + '><td><b>' + esc(r.name) + '</b>' + (r.active ? '' : ' (off)') + '<br><small>' + esc((r.emails||[]).concat(r.phones||[]).join(', ')) + '</small></td>'
        + '<td><code>' + esc(r.link) + '</code></td><td>' + esc(r.ratePct) + '%</td><td>₹' + Number(r.capRupees).toLocaleString('en-IN') + '</td>'
        + '<td>' + (r.reportLink ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(r.reportLink) + '">Report</a> ' : '')
        + '<button class="btn" onclick="RWShopLinks.form(\'' + esc(r.slug) + '\')">Edit</button> <button class="btn" onclick="RWShopLinks.remove(\'' + esc(r.slug) + '\')">Remove</button></td></tr>';
    }).join('') + '</table>';
  }

  function field(id, label, value, hint){
    return '<label>' + label + '<input id="' + id + '" value="' + esc(value == null ? '' : value) + '"' + (hint ? ' placeholder="' + esc(hint) + '"' : '') + '></label>';
  }

  function form(slug){
    var r = LIST.find(function(x){ return x.slug === slug; }) || { ratePct:20, capRupees:20000, active:true };
    openModal('<div class="modalhead"><h2>' + (slug ? 'Edit shop sales link' : 'Add shop sales link') + '</h2><button class="btn" onclick="closeModal()">Close</button></div><div class="fields">'
      + field('slEslug', 'Link name (after ?via=)', r.slug, 'priyanshu')
      + field('slEname', 'Full name', r.name, 'Priyanshu Queera')
      + field('slEemails', 'Their emails, comma separated (their own orders never count)', (r.emails||[]).join(', '))
      + field('slEphones', 'Their mobile numbers, comma separated', (r.phones||[]).join(', '))
      + field('slErate', 'Commission %', r.ratePct)
      + field('slEcap', 'Monthly cap (₹)', r.capRupees)
      + '<label><input type="checkbox" id="slEactive"' + (r.active ? ' checked' : '') + '> Link is on</label>'
      + '</div><button class="btn primary" style="width:100%;margin-top:12px" onclick="RWShopLinks.save()">Save</button>');
  }

  var split = function(v){ return String(v||'').split(/[,\n]/).map(function(s){ return s.trim(); }).filter(Boolean); };

  async function save(){
    try{
      await call({ save:{ slug:$('slEslug').value.trim().toLowerCase(), name:$('slEname').value.trim(), emails:split($('slEemails').value), phones:split($('slEphones').value),
        ratePct:Number($('slErate').value), capRupees:Number($('slEcap').value), active:$('slEactive').checked } });
      closeModal(); toast('Shop sales link saved.');
    }catch(e){ toast(String(e.message||e), true); }
  }

  async function remove(slug){
    if(!confirm('Remove this shop sales link? Sales already recorded stay in the reports.')) return;
    try{ await call({ remove:slug }); toast('Removed.'); }catch(e){ toast(String(e.message||e), true); }
  }

  async function load(){
    try{ await call(); }catch(e){ var box=$('shopLinksList'); if(box) box.innerHTML='<div class="empty">' + esc(e.message||e) + '</div>'; }
  }

  return { load:load, form:form, save:save, remove:remove };
})();
