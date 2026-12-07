/* Certificate page: shows a certificate only when the Worker's ledger and signature confirm it, then re-checks the
 * public proof in the browser (SHA-256 of the statement) so the reader does not have to take our word for it. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const sv = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
  const box = document.getElementById('cert'), c = new URLSearchParams(location.search).get('c') || '';
  document.getElementById('print').addEventListener('click', (e) => { e.preventDefault(); print(); });
  const bad = (t) => box.replaceChildren(el('p', 'eyebrow', 'Certificate of authenticity'), el('p', 'bad', t));

  function seal(year) {
    const s = sv('svg', { viewBox: '0 0 200 200', class: 'seal', role: 'img', 'aria-label': 'RoamWise Atelier seal' });
    const defs = sv('defs', {}); defs.append(sv('path', { id: 'ring', d: 'M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0' })); s.append(defs);
    for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24, r1 = 96, r2 = i % 2 ? 90 : 93; s.append(sv('line', { x1: 100 + r1 * Math.cos(a), y1: 100 + r1 * Math.sin(a), x2: 100 + r2 * Math.cos(a), y2: 100 + r2 * Math.sin(a), stroke: 'currentColor', 'stroke-width': 1 })); }
    s.append(sv('circle', { cx: 100, cy: 100, r: 88, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }), sv('circle', { cx: 100, cy: 100, r: 60, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.8 }));
    const t = sv('text', { 'font-size': 11.5, 'letter-spacing': 2.4, fill: 'currentColor', 'font-family': 'system-ui,sans-serif', 'font-weight': 600 });
    t.append(sv('textPath', { href: '#ring', startOffset: '0' }, 'ROAMWISE ATELIER · ALMORA · KUMAON HIMALAYA · ')); s.append(t);
    s.append(sv('path', { d: 'M62,118 L84,86 L96,102 L110,78 L138,118 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
    s.append(sv('path', { d: 'M104,87 L110,78 L116,87 L112,84 L110,88 L107,84 Z', fill: 'currentColor' }));
    s.append(sv('text', { x: 100, y: 138, 'text-anchor': 'middle', 'font-size': 11, 'letter-spacing': 3, fill: 'currentColor', 'font-family': 'Georgia,serif' }, 'EST. ' + year));
    return s;
  }
  async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

  if (!c) { bad('No certificate number was given.'); return; }
  fetch('https://roamwise-api.founder-f53.workers.dev/shop/atelier/verify?c=' + encodeURIComponent(c)).then((r) => r.json()).then(async (d) => {
    if (!d.genuine) { bad('This number is not in our record. It is not a RoamWise Atelier certificate.'); return; }
    const when = new Date(d.signedAt || d.issued + 'T00:00:00Z');
    const date = when.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
    const time = when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
    const sign = el('div', 'signrow'), left = el('div', 'signed');
    left.append(el('p', 'autograph', 'Mohit Pandey'), el('p', 'sig', 'MOHIT PANDEY · FOUNDER, ROAMWISE'), el('p', 'signedat', 'Digitally signed on ' + date + ' at ' + time));
    sign.append(left, seal(2026));
    const proof = el('details', 'proof'), sum = el('summary', '', 'Cryptographic proof');
    let ok = false; try { ok = !!d.sha256 && (await sha(d.statement)) === d.sha256; } catch (_) { /* old browser */ }
    proof.append(sum,
      el('p', ok && d.inChain ? 'okline' : 'bad', ok && d.inChain ? '✓ Checked in your browser just now: the fingerprint matches this certificate and is recorded in the public chain.' : 'The fingerprint could not be confirmed in this browser.'),
      el('p', 'plabel', 'Signed statement'), el('p', 'mono', d.statement || ''),
      el('p', 'plabel', 'SHA-256 fingerprint'), el('p', 'mono', d.sha256 || ''),
      ...(d.artwork ? [el('p', 'plabel', 'Fingerprint of the master painting'), el('p', 'mono', d.artwork)] : []),
      el('p', 'plabel', 'Previous certificate in the chain'), el('p', 'mono', d.previous || 'genesis'),
      el('p', 'pnote', 'Each certificate is sealed with the fingerprint of the one before it, so none can be added, changed or removed later without breaking the chain. This kind of hash-based proof is not known to be breakable by quantum computers. The full chain is public and contains no names. The master painting itself is held privately by RoamWise: its fingerprint is part of the signed statement above, so the original can always be told from any copy.'));
    box.replaceChildren(el('p', 'eyebrow', 'Certificate of authenticity'), el('h1', '', d.piece), el('p', 'sub', d.sub),
      el('p', 'num', d.number + ' / ' + d.edition), el('p', 'who', d.owner), el('p', '', (d.city ? d.city + ' · ' : '') + date),
      ...(d.earned ? [el('p', 'earned', 'Earned, not bought · ' + d.earned)] : []),
      el('p', '', (d.edition === 1 ? 'This is the only piece of this artwork that will ever be made.' : 'This piece is one of ' + d.edition + ' that will ever be made.') + ' No further pieces of this artwork will be issued by RoamWise.'),
      sign, el('p', 'code', d.certificate), proof);
  }).catch(() => bad('Could not check this certificate just now. Please try again.'));
})();
