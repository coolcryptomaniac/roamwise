/* assets/forms/rw-contribute.js — optional voluntary contribution on every RoamWise join form.
   RWContribute.mount(el, { from: 'property' })  renders the choice (₹0 by default)
   RWContribute.amount()                          → chosen rupees (0 = none)
   RWContribute.pay({ name, email, phone })       → Cashfree checkout (worker/handlers/direct-pay.js /contribute)
   Honest wording on purpose: RoamWise is a business, so this is a voluntary payment to RoamWise, not a donation
   to a charity, not tax-deductible, and it changes nothing about plan, ranking or approval. */
(function (W) {
  'use strict';
  var API = ((W.RW_CONFIG && W.RW_CONFIG.workerUrl) || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var state = { amt: 0, from: '', el: null };
  var CSS = '.rwc{border:1px dashed rgba(232,186,108,.55);border-radius:16px;padding:13px 14px;margin:14px 0;background:rgba(232,186,108,.06)}.rwc h4{margin:0 0 4px;font-size:14px;color:#E8BA6C;letter-spacing:.02em}.rwc p{margin:0 0 9px;font-size:12.5px;opacity:.85;line-height:1.45}'
    + '.rwc .chips{display:flex;flex-wrap:wrap;gap:7px}.rwc .chips button{font:inherit;font-size:13px;font-weight:700;border-radius:99px;padding:7px 13px;border:1px solid rgba(232,186,108,.55);background:transparent;color:inherit;cursor:pointer;transition:transform .15s,background .15s}'
    + '.rwc .chips button:hover{transform:translateY(-1px)}.rwc .chips button[aria-pressed=true]{background:linear-gradient(120deg,#E8BA6C,#C8913E);color:#1d1208;border-color:transparent}'
    + '.rwc input[type=number]{width:120px;font:inherit;color:inherit;background:rgba(0,0,0,.25);border:1px solid rgba(232,186,108,.45);border-radius:10px;padding:7px 9px}.rwc label.ok{display:flex;gap:8px;align-items:flex-start;font-size:12px;margin-top:9px}.rwc label.ok input{margin-top:2px;accent-color:#E8BA6C}';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  W.RWContribute = {
    mount: function (el, opts) {
      if (!el) return; state.el = el; state.from = (opts && opts.from) || '';
      if (!document.getElementById('rwcCss')) { var s = document.createElement('style'); s.id = 'rwcCss'; s.textContent = CSS; document.head.appendChild(s); }
      el.innerHTML = '<div class="rwc"><h4>🤍 Add a voluntary contribution (optional)</h4>'
        + '<p>RoamWise is free to join. If you would like to, you can chip in to help keep the website running and support our community work in the hills. It is a voluntary payment to RoamWise (a business, not a charity), not tax-deductible, and it does not change your plan, ranking or approval. You can add it on top of a paid plan too.</p>'
        + '<div class="chips" role="group" aria-label="Contribution">' + [0, 51, 101, 251, 501].map(function (a) { return '<button type="button" data-amt="' + a + '" aria-pressed="' + (a === 0) + '">' + (a ? '₹' + a : 'No, thanks') + '</button>'; }).join('')
        + '<input type="number" min="10" max="100000" step="1" inputmode="numeric" placeholder="Other ₹" aria-label="Other amount"></div>'
        + '<label class="ok" hidden><input type="checkbox"> I understand this is voluntary, gives me no extra benefit and is paid separately through Cashfree after I save.</label></div>';
      var chips = el.querySelectorAll('[data-amt]'), other = el.querySelector('input[type=number]'), ok = el.querySelector('label.ok');
      function set(a) { state.amt = a; chips.forEach(function (c) { c.setAttribute('aria-pressed', String(+c.dataset.amt === a && !(other.value && a === +other.value && +c.dataset.amt !== a))); }); ok.hidden = !a; if (!a) ok.querySelector('input').checked = false; }
      chips.forEach(function (c) { c.onclick = function () { other.value = ''; set(+c.dataset.amt); }; });
      other.oninput = function () { var v = Math.round(+other.value || 0); chips.forEach(function (c) { c.setAttribute('aria-pressed', 'false'); }); state.amt = v >= 10 && v <= 100000 ? v : 0; ok.hidden = !state.amt; };
    },
    amount: function () { return state.amt; },
    /* '' when fine, else a message to show (amount chosen but not acknowledged). */
    problem: function () { if (!state.amt || !state.el) return ''; var c = state.el.querySelector('label.ok input'); return c && c.checked ? '' : 'Tick the box under your voluntary contribution, or choose "No, thanks".'; },
    button: function (who) {
      if (!state.amt) return '';
      W.rwContributePay = function (btn) { btn.disabled = true; btn.textContent = 'Opening secure payment…'; W.RWContribute.pay(who).catch(function (e) { btn.disabled = false; btn.textContent = 'Try again'; alert(e.message); }); };
      return '<button type="button" class="btn rwc-pay" onclick="rwContributePay(this)">Add my ₹' + esc(state.amt) + ' contribution with Cashfree</button>';
    },
    pay: function (who) {
      who = who || {};
      return fetch(API + '/contribute', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ amount: state.amt, name: who.name, email: who.email, phone: who.phone, from: state.from, voluntary: true, back: location.pathname }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.payment_session_id) throw Error(j.message || 'Payment could not start. Nothing was charged.');
          return new Promise(function (res, rej) { if (W.Cashfree) return res(); var s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = res; s.onerror = function () { rej(Error('Payment page could not load.')); }; document.head.appendChild(s); })
            .then(function () { return W.Cashfree({ mode: j.environment }).checkout({ paymentSessionId: j.payment_session_id, redirectTarget: '_self' }); });
        });
    },
    /* Back from Cashfree (?contribution=con_…): a short thank-you line. */
    returned: function (el) {
      var id = (location.search.match(/[?&]contribution=(con_[A-Z0-9]{16})/) || [])[1]; if (!id || !el) return;
      fetch(API + '/contribute/status?order=' + id).then(function (r) { return r.json(); }).then(function (j) {
        el.insertAdjacentHTML('afterbegin', '<p class="rwc" style="border-style:solid">' + (j.status === 'paid' ? '🤍 Thank you! Your voluntary contribution was received. A receipt is on its way.' : 'Your contribution payment is not complete yet. If money left your account it is confirmed automatically, or refunded.') + '</p>');
      }).catch(function () {});
    }
  };
})(window);
