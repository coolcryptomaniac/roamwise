/* Campus pass tools (31 Dec 2026): the NMIMS bearer-coupon design, for a small second batch. Pure helpers, no Firebase and
   no secrets. Token, commitment and QR code come from nmims/pass-issuer (loaded before this file). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../nmims/pass-issuer/pass-utils.js'));
  else root.RWCampusPass = factory(root.RWNMIMSPass);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';
  const CAMPAIGN = 'kgp2027', PREFIX = 'KGP27';
  const SPLIT = Object.freeze({ organiser: 10, student: 90 });
  const CAP = SPLIT.organiser + SPLIT.student;
  const EXPIRES = '2027-01-31T23:59:59+05:30', EXPIRES_TEXT = '31 Jan 2027';
  const TAGS = { organiser: 'ORG', student: 'STU' };
  const CODE_RE = /^KGP27-(STU|ORG)-(\d{4})-[0-9A-HJKMNP-TV-Z]{13}$/;
  const link = code => 'https://www.roamwise.co.in/?redeem=' + code;
  function coupon(role, serial, bytes) {
    if (!TAGS[role]) throw new Error('Select student or organiser.');
    if (!Number.isSafeInteger(serial) || serial < 1 || serial > SPLIT[role]) throw new Error('Serial number is out of range.');
    return PREFIX + '-' + TAGS[role] + '-' + String(serial).padStart(4, '0') + '-' + U.token(bytes);
  }
  function batch(randomBytes) {
    const list = [], seen = new Set();
    for (const role of Object.keys(SPLIT)) for (let serial = 1; serial <= SPLIT[role]; serial++) {
      const code = coupon(role, serial, randomBytes(8));
      if (seen.has(code)) throw new Error('Random code collision; run the generator again.');
      seen.add(code); list.push({ code, role, serial });
    }
    return list;
  }
  const toCsv = list => 'serial,type,code,redeem_link,valid_until,given_to,date_given\n' + list.map(c => [c.serial, c.role, c.code, link(c.code), '2027-01-31', '', ''].join(',')).join('\n') + '\n';
  function fromCsv(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    if (!/^serial,type,code/i.test(lines[0] || '')) throw new Error('This is not a pass CSV from this desk.');
    const list = lines.slice(1).map(l => {
      const code = (l.split(',')[2] || '').trim().replace(/^"|"$/g, ''), m = CODE_RE.exec(code);
      if (!m) throw new Error('Row with an invalid code: ' + l.slice(0, 40));
      return { code, role: m[1] === 'STU' ? 'student' : 'organiser', serial: Number(m[2]) };
    });
    if (!list.length || list.length > CAP) throw new Error('Unexpected number of passes in the CSV.');
    return list;
  }
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** Digital cards: one per screen on a phone, 4 per A4 page when printed. sample:true watermarks the card. */
  function cardsHtml(list, qrSvg, opts = {}) {
    const cards = list.map(c => '<article class="card">' + (opts.sample ? '<p class="sample">SAMPLE. Not a real pass.</p>' : '') +
      '<header><b>RoamWise</b><span>roamwise.co.in</span></header><h1>Founder Pro, free for life</h1>' +
      '<div class="qr">' + qrSvg(link(c.code)) + '</div><p class="code">' + esc(c.code) + '</p>' +
      '<a href="' + esc(link(c.code)) + '">Tap to redeem</a>' +
      '<p>Scan or tap, sign in with Google and redeem. Or enter the code in Settings, Redeem a partner code.</p>' +
      '<p class="shop">Student shop code <b>KGP27</b>: tee ₹799, mug ₹499 at roamwise.co.in/campus</p>' +
      '<footer>' + (c.role === 'organiser' ? 'Organiser' : 'Student') + ' pass ' + esc(c.serial) + ' of ' + SPLIT[c.role] + '. One person, one use, till ' + EXPIRES_TEXT + '.</footer></article>').join('');
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>RoamWise campus passes</title><style>' +
      '*{box-sizing:border-box}body{margin:0;padding:14px;background:#dfe1ea;font:15px/1.45 system-ui,Arial,sans-serif;color:#141a30}' +
      '.card{max-width:400px;margin:0 auto 18px;padding:20px;border-radius:18px;background:#080B18;color:#F2EEF7;text-align:center;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      'header{display:flex;justify-content:space-between;color:#E8BA6C}header b{font-size:18px}h1{font-size:23px;line-height:1.2;margin:16px 0}' +
      '.qr{background:#fff;border-radius:12px;padding:8px;width:236px;margin:0 auto}.qr svg{display:block;width:100%;height:auto}.code{font:700 14px ui-monospace,Menlo,monospace;word-break:break-all}' +
      '.card a{display:inline-block;background:#E8BA6C;color:#141a30;font-weight:800;border-radius:999px;padding:11px 22px;text-decoration:none}.card p{margin:12px 0}.shop{border-top:1px solid #2b3557;padding-top:12px}' +
      'footer{font-size:13px;color:#B4B1C4}.sample{background:#fff;color:#a51616;font-weight:800;border-radius:8px;padding:4px}' +
      '@page{size:A4;margin:8mm}@media print{body{padding:0;background:#fff;display:grid;grid-template-columns:1fr 1fr;gap:5mm}.card{margin:0;height:134mm;padding:14px;font-size:12px}.qr{width:44mm}.card h1{margin:9px 0;font-size:19px}.card p{margin:7px 0}}' +
      '</style></head><body>' + cards + '</body></html>';
  }
  return { CAMPAIGN, PREFIX, SPLIT, CAP, EXPIRES, CODE_RE, link, coupon, batch, toCsv, fromCsv, cardsHtml };
});
