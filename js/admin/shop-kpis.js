// @ts-nocheck
/* Shop money in the admin KPIs: revenue, GST set aside, gateway fees, product cost and profit for every paid
   merchandise order, from GET /admin/shop/kpis (worker/lib/shop-kpi.js does the maths server-side, using the
   real Qikink bill when tracking has it and the cost model otherwise, labelled as an estimate).
   Read-only: this never changes an order, a price or a payout. */
var RWShopKpis = (function(){
  var API = 'https://roamwise-api.founder-f53.workers.dev/admin/shop/kpis';
  var data = null, error = '', loading = false, loadedAt = 0;
  var esc = function(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var inr = function(n){ return (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-IN'); };
  var pct = function(v){ return v == null ? '—' : v + '%'; };
  var when = function(iso){ try{ return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }catch(e){ return ''; } };
  var SRC = { qikink: 'Qikink bill', model: 'estimate', unknown: 'cost missing' };

  function admin(){ return typeof CURRENT_ADMIN !== 'undefined' && CURRENT_ADMIN && CURRENT_ADMIN.getIdToken; }

  /* onDone() re-renders the pages that show shop numbers. Cached for 5 minutes. */
  function load(onDone, force){
    if(loading || !admin()) return;
    if(!force && loadedAt && Date.now() - loadedAt < 5 * 60e3) return;
    loading = true;
    CURRENT_ADMIN.getIdToken().then(function(t){
      return fetch(API, { headers: { Authorization: 'Bearer ' + t }, cache: 'no-store' });
    }).then(function(r){
      return r.json().then(function(j){ if(!r.ok || !j.ok) throw new Error(j.message || 'Shop numbers are not available yet.'); return j.shop; });
    }).then(function(shop){ data = shop; error = ''; })
      .catch(function(e){ error = e.message || 'Shop numbers are not available yet.'; })
      
      .then(function(){ loading = false; loadedAt = Date.now(); if(typeof onDone === 'function') onDone(); });
  }

  function revenue(){ return data ? data.total.revenue : 0; }
  function profit(){ return data ? data.total.profit : 0; }

  function cards(t, label){
    return '<div class="card kpi"><b>' + inr(t.revenue) + '</b><span>' + label + ' shop revenue · ' + t.orders + ' order' + (t.orders === 1 ? '' : 's') + ', ' + t.units + ' item' + (t.units === 1 ? '' : 's') + '</span></div>'
      + '<div class="card kpi"><b>' + inr(t.cost) + '</b><span>' + label + ' product cost (print, courier)' + (t.estimated ? ' · part estimate' : '') + '</span></div>'
      + '<div class="card kpi"><b>' + inr(t.gst + t.fee) + '</b><span>' + label + ' GST set aside ' + inr(t.gst) + ' + gateway fees ' + inr(t.fee) + '</span></div>'
      + '<div class="card kpi ' + (t.profit < 0 ? 'warn' : '') + '"><b>' + inr(t.profit) + '</b><span>' + label + ' shop profit · ' + pct(t.marginPct) + ' margin</span></div>';
  }

  function html(){
    if(!data){
      return '<div class="card" style="margin-top:14px"><h2>Shop</h2><p class="meta">' + esc(error || (loading ? 'Loading shop orders…' : 'Shop numbers load after admin sign-in.')) + '</p></div>';
    }
    var rows = (data.orders || []).map(function(o){
      return '<div class="row"><div class="grow"><strong>' + esc(o.items.map(function(i){ return i.qty + ' × ' + i.name; }).join(', ') || o.id) + '</strong>'
        + '<div class="meta">' + esc(o.id) + ' · ' + esc(when(o.at)) + ' · ' + esc(o.fulfilment || o.status) + '</div>'
        + '<div class="meta">Paid ' + inr(o.revenue) + ' · GST ' + inr(o.gst) + ' · fee ' + inr(o.fee) + ' · cost ' + inr(o.cost) + ' (' + esc(SRC[o.costSource] || o.costSource) + ')</div></div>'
        + '<div style="text-align:right"><b style="color:' + (o.profit < 0 ? '#E05B5B' : '#4ADE80') + '">' + inr(o.profit) + '</b><div class="meta">' + pct(o.marginPct) + '</div></div></div>';
    }).join('');
    return '<div class="card" style="margin-top:14px"><h2>Shop · merchandise</h2>'
      + '<p class="meta">Live paid orders only (test and refunded orders excluded). Profit = paid − GST set aside − gateway fee − product cost. '
      + 'Cost is the real Qikink bill once tracking has it, otherwise the cost model (marked “estimate”).'
      + (data.refunded ? ' Refunded: ' + data.refunded + '.' : '') + (data.unpaid ? ' Checkouts not paid: ' + data.unpaid + '.' : '') + '</p>'
      + '<div class="grid kpis">' + cards(data.thisMonth, 'This month') + '</div>'
      + '<div class="grid kpis" style="margin-top:10px">' + cards(data.total, 'All-time') + '</div>'
      + '<h2 style="margin-top:16px">Every paid order</h2><div class="list">' + (rows || '<div class="empty">No paid shop orders yet.</div>') + '</div></div>';
  }

  return { load: load, html: html, revenue: revenue, profit: profit, data: function(){ return data; } };
})();
