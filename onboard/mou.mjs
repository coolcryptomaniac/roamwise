/* ============================================================================
   onboard/mou.mjs — the self-signed partner MOU, as structured text.
   ============================================================================
   The SAME function builds the MOU in the browser (what the person reads and
   signs) and in the Worker (what is hashed, stored in R2 and emailed). The
   Worker recomputes it from the validated record and the server clock, so the
   stored copy is exactly what the person saw, with RoamWise's seal, the
   founder's name and the date filled in automatically.

   An electronic record accepted by a click and a typed name is valid under the
   Information Technology Act 2000 (s.10A). This MOU is a non-exclusive
   memorandum of collaboration; it creates no employment, agency or partnership.
   ========================================================================= */
import { ROLES, mouVersion, EARNINGS_CAP_INR, REFUND_WINDOW_DAYS } from './roles.mjs';
import { regionOf, COUNTRY_NAMES } from '../compliance/countries.mjs';

export const ROAMWISE = Object.freeze({
  name: 'RoamWise Technologies',
  signatory: 'Mohit Pandey',
  designation: 'Founder',
  place: 'Almora, Uttarakhand, India',
  email: 'founder@roamwise.co.in',
  support: 'support@roamwise.co.in',
  site: 'https://roamwise.co.in',
});

const rs = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

/* Role-specific obligations. Kept short and plain; each line is one promise. */
const ROLE_TERMS = {
  artisan: [
    'You sell your own goods directly to buyers. RoamWise lists them and introduces buyers and creators; the sale, price, delivery and after-sale service are between you and the buyer. RoamWise does not handle sale money unless a separate written arrangement says so.',
    'You confirm the goods are made by you, your family, your group or local makers you named, that you have the right to show the photos, and that descriptions (material, origin, "handmade") are true. Do not describe a machine-made or imported item as handmade or local.',
    'You follow the law that applies to your goods (for example FSSAI for packaged food, and GI or craft-mark rules if you use those names). RoamWise may remove a listing that misleads buyers.',
  ],
  service: [
    'You provide your service yourself or through people you are responsible for. RoamWise lists your service and introduces enquiries; the booking, price and service are between you and the customer.',
    'You confirm you hold any licence, permit or insurance your service needs and that gear you rent out is safe and in working order. RoamWise may remove a listing after a safety or honesty complaint.',
  ],
  creator: [
    'RoamWise introduces you to properties and partners whose terms fit yours. Every brief (dates, deliverables, what you receive) is shown to you and needs your approval before any work starts. You may decline any brief.',
    'Joining does not promise you paid work, a fee, a commission or a job. Any money is agreed per brief, in writing, before work starts.',
    'You will clearly disclose every collaboration (for example #collab, #ad or "hosted by") as the ASCI guidelines require, and will not buy followers, likes or views or misstate your reach.',
    'You keep the copyright in your content. You give RoamWise and the host of that brief a non-exclusive, royalty-free licence to share the content you publish for the brief, with credit, on their own channels. Paid ads using your content need your separate written consent.',
    'Your phone number is never shown publicly. It is shared only with a partner after both of you accept a match.',
  ],
  artist: [
    'You confirm you created, or hold the rights to, every work you list, and that the photos are yours or used with permission.',
    'Buyers contact you directly. You set your own prices; RoamWise does not take a cut of direct sales unless a written order says so.',
    'You keep the copyright. You allow RoamWise to show your works, name and bio on RoamWise pages and social channels to promote you, with credit. Merchandise using your art needs a separate written agreement.',
    'Paid tiers, if you choose one, are delivered within ' + REFUND_WINDOW_DAYS + ' days or refunded in full.',
  ],
  guide: [
    'You hold every licence, registration and permission the state or forest department requires for the routes you guide, and will carry them on every trip.',
    'You will brief guests on safety, carry a first-aid kit on treks, turn back in unsafe weather and never take a group beyond your stated experience.',
    'The price agreed through RoamWise is the price the guest pays. You will not ask guests for extra cash outside the booking.',
    'The Verified badge appears only after RoamWise has checked your documents and you have completed one good RoamWise trip. Until then you are listed as "New".',
  ],
  transport: [
    'Every vehicle you use for RoamWise guests carries a valid RC, insurance, pollution certificate and, for paid passenger trips, a commercial permit. Every driver holds a valid licence.',
    'No driving under the influence of alcohol or drugs, no overloading, and safe speeds on mountain roads. You will tell RoamWise at once about any accident or breakdown with guests.',
    'You will charge the fare agreed through RoamWise. Tolls, parking and state entry taxes are passed on at actual cost only if agreed in the booking.',
    'A private (white-plate) vehicle can be listed only for self-drive rental where the law allows it, never for paid passenger transport.',
  ],
  food: [
    'You hold a valid FSSAI licence or registration and follow its hygiene rules. The Verified badge needs the FSSAI certificate on file.',
    'Your menu, prices and veg / non-veg labelling shown on RoamWise are accurate. You will tell guests about common allergens when asked.',
    'Creator food collaborations happen only on terms you accept for each brief.',
  ],
  operator: [
    'You hold every registration and adventure-activity licence your state requires, use certified equipment and trained staff, and follow your stated cancellation policy.',
    'Packages are published by name, nights and inclusions; prices are confirmed on enquiry. You will not quote a RoamWise guest a higher price than your own public price for the same trip.',
    'You are responsible for guest safety on your trips and will keep the insurance you declared.',
  ],
  wellness: [
    'Your stated certifications are true. You do not give medical diagnoses or promise cures, and will ask guests about health conditions before physical practice.',
    'Retreats and sessions sold through RoamWise follow the price and cancellation terms agreed for each booking.',
  ],
  organiser: [
    'You will use RoamWise group tools for lawful trips you actually run, and collect money from members only for the trip they joined.',
    'Commission or subscription terms are shown before you start a trip and apply only to bookings made through RoamWise.',
  ],
  brand: [
    'Joining is free. RoamWise sends proposals; nothing is charged until you accept a written quote. Creator work under a campaign is always disclosed as advertising.',
  ],
  campus: [
    'You represent RoamWise only for the activities shown in your dashboard, never make promises on RoamWise\'s behalf, and follow your college\'s rules.',
    'Referral rewards follow the published programme. Self-referrals, fake accounts and duplicate sign-ups void the reward.',
  ],
};

const COMMON_TERMS = (role, r) => [
  { h: 'Purpose', p: ['RoamWise Technologies ("RoamWise") runs a travel planning app and partner network at roamwise.co.in. This memorandum records how you ("the Partner") and RoamWise will work together as a ' + ROLES[role].label.toLowerCase() + '. It is non-exclusive: you may work with anyone else, and so may RoamWise.'] },
  { h: 'What the Partner confirms', p: [
    'I am at least 18 years old. The details I gave in this form are true and I will keep them up to date from my RoamWise status page.',
    r.entity && r.entity !== 'Individual' ? 'I am authorised to sign for ' + (r.businessName || 'the business named above') + ' as ' + (r.signerRole || 'its authorised signatory') + '.' : 'I am signing for myself.',
    'I will follow the law that applies to my work, treat guests and partners with respect, and never discriminate on religion, caste, gender, region or disability.',
    'I am an independent partner, not an employee or agent of RoamWise: RoamWise agrees the outcome of each brief or booking, and I decide how I do the work.',
    'I am not on any UN, Indian, US, EU or UK sanctions list and do not act for anyone who is, and I am not ordinarily resident in a place RoamWise lists as blocked at roamwise.co.in/onboard/countries/.',
  ] },
  { h: 'Role-specific terms', p: ROLE_TERMS[role] || [] },
  { h: 'Money', p: [
    ROLES[role].earns ? 'Money RoamWise owes the Partner is paid to the UPI ID or bank account in the Partner\'s status page, after the guest service is delivered or the brief is approved. If those details change, RoamWise confirms the change before paying.' : 'The Partner does not receive payouts under this memorandum.',
    ROLES[role].capped ? 'To keep compliance simple, RoamWise pays any one person at most ' + rs(EARNINGS_CAP_INR) + ' in a calendar month under this programme for now; anything above waits for the next month. RoamWise will tell you before this cap changes.' : 'Payouts follow the rates agreed for each booking.',
    'Any plan fee is shown, with GST, before payment and paid only through RoamWise\'s payment gateway. A plan can be cancelled within ' + REFUND_WINDOW_DAYS + ' days of payment for a full automatic refund from the status page, provided its paid benefit has not yet been delivered. A paid benefit that is not delivered is always refunded in full. Refunds go back to the original payment method.',
    'The Partner is responsible for their own income tax and GST. RoamWise deducts tax at source where the law requires (for partners in India, section 393 of the Income-tax Act 2025; a PAN is needed to avoid the higher no-PAN rate) and issues a certificate.',
  ] },
  { h: 'Listing, data and privacy', p: [
    ROLES[role].publicListing ? 'RoamWise may show the Partner\'s name, business name, town, photos, links and public description on RoamWise pages, maps and in Ailon Tusk. Phone numbers, email, payout details and documents are never shown publicly.' : 'RoamWise does not publish the Partner\'s details without asking first.',
    'RoamWise uses the Partner\'s personal data only to run this partnership, as described in the privacy policy, under the Digital Personal Data Protection Act 2023. Documents are stored privately and seen only by the people who verify them. The Partner can ask for a copy, a correction or deletion at any time from the status page or by email.',
  ] },
  { h: 'Quality and trust', p: [
    'RoamWise may pause a listing at once if there is a credible safety complaint, a fake document, a fake review, a request for off-platform cash or misuse of guest data, and will tell the Partner why within 48 hours.',
    'Reviews shown on RoamWise come only from real guests or partners. Neither side will post or buy fake reviews.',
  ] },
  { h: 'Duration and ending', p: [
    'This memorandum starts on the date it is signed and continues until either side ends it. The Partner can end it any time from the status page; RoamWise will give 15 days\' notice by email except in the cases under "Quality and trust". Bookings already confirmed are honoured.',
    'RoamWise may update these terms with 15 days\' email notice; the Partner can accept the new version or end the memorandum without any charge.',
  ] },
  ...(r.countryCode && r.countryCode !== 'IN' ? [{ h: 'Partners outside India', p: [
    'The Partner is based in ' + (COUNTRY_NAMES[r.countryCode] || 'a country outside India') + ' and confirms they follow the laws, taxes, permits, licences and registration rules of that country and of any place they work, and are responsible for their own tax returns there.',
    'Payouts to a Partner outside India are sent by international bank transfer in Indian rupees; currency conversion and the Partner\'s own bank charges are borne by the Partner. RoamWise completes the Indian remittance paperwork itself.',
    regionOf(r.countryCode) === 'EU' || regionOf(r.countryCode) === 'UK' ? 'Privacy: personal data is handled to GDPR standards and processed in India with standard contractual safeguards; the Partner can download or erase it from the status page.' : 'Personal data is processed in India with the same safeguards as for Indian partners.',
  ] }] : []),
  { h: 'Liability and disputes', p: [
    'Each side is responsible for its own acts. Neither side is liable to the other for indirect or lost-profit losses. Nothing limits liability for fraud or for death or injury caused by negligence.',
    'Both sides will first try to settle any disagreement by talking in good faith within 30 days. Indian law applies and courts at Almora, Uttarakhand have jurisdiction, without taking away any mandatory protection the Partner has under the law of their own country.',
  ] },
];

/* Hindi summary for partners who read Hindi more easily. The English text above is the binding text. */
const HINDI = [
  'यह समझौता गैर-अनन्य (non-exclusive) है — आप किसी और के साथ भी काम कर सकते हैं।',
  'आपकी दी हुई जानकारी सही होनी चाहिए और आपकी उम्र 18 वर्ष या उससे अधिक होनी चाहिए।',
  'आपका फ़ोन नंबर, ईमेल, बैंक विवरण और दस्तावेज़ कभी सार्वजनिक नहीं किए जाएँगे।',
  'किसी भी प्लान का पैसा भुगतान के ' + REFUND_WINDOW_DAYS + ' दिन के अंदर, लाभ मिलने से पहले, स्टेटस पेज से पूरा वापस (refund) लिया जा सकता है।',
  'आप कभी भी स्टेटस पेज से यह साझेदारी समाप्त कर सकते हैं। बाध्यकारी (binding) पाठ अंग्रेज़ी वाला है।',
];

/* Build the full MOU. `meta` = { mouId, signedAtIso, signerName, planLabel, planInr } — all filled
   by the server on signing; the browser passes a preview meta (mouId 'PREVIEW'). */
export function buildMou(role, r, meta = {}) {
  const R = ROLES[role];
  if (!R || R.external) throw new Error('unknown_role');
  const schedule = [
    ['Partner', r.fullName || ''],
    ['Business', r.businessName || '—'],
    ['Joining as', R.label + ' · ' + (r.entity || 'Individual')],
    ['Based in', [r.town, r.state !== 'Outside India' ? r.state : '', r.pin, r.country].filter(Boolean).join(', ')],
    ['Email', r.email || ''],
    ['Plan', (meta.planLabel || 'Free') + (meta.planInr ? ' · ' + rs(meta.planInr) + ' incl. GST' : ' · free')],
    ['MOU version', mouVersion(role)],
    ['MOU number', meta.mouId || 'Assigned on signing'],
  ];
  return {
    title: 'RoamWise Partner Memorandum of Understanding — ' + R.label,
    version: mouVersion(role),
    parties: 'Between RoamWise Technologies, ' + ROAMWISE.place + ' (represented by ' + ROAMWISE.signatory + ', ' + ROAMWISE.designation + ') and the Partner named in the schedule.',
    schedule,
    sections: COMMON_TERMS(role, r),
    hindi: HINDI,
    signatures: {
      partner: { name: meta.signerName || '', capacity: r.entity && r.entity !== 'Individual' ? (r.signerRole || 'Authorised signatory') + ', ' + (r.businessName || '') : 'Self', at: meta.signedAtIso || '' },
      roamwise: { name: ROAMWISE.signatory, designation: ROAMWISE.designation, org: ROAMWISE.name, place: ROAMWISE.place, at: meta.signedAtIso || '', seal: true },
    },
  };
}

/* Canonical plain text — what gets SHA-256 hashed as evidence. Deterministic, no HTML. */
export function mouPlainText(doc) {
  const out = [doc.title, doc.version, '', doc.parties, ''];
  doc.schedule.forEach(([k, v]) => out.push(k + ': ' + v));
  doc.sections.forEach((s, i) => { out.push('', (i + 1) + '. ' + s.h); s.p.forEach((p, j) => out.push((i + 1) + '.' + (j + 1) + ' ' + p)); });
  out.push('', 'हिन्दी सारांश:'); doc.hindi.forEach((h) => out.push('- ' + h));
  const s = doc.signatures;
  out.push('', 'Signed by the Partner: ' + s.partner.name + ' (' + s.partner.capacity + ') at ' + s.partner.at);
  out.push('Signed for RoamWise Technologies: ' + s.roamwise.name + ', ' + s.roamwise.designation + ', ' + s.roamwise.place + ' at ' + s.roamwise.at + ' [RoamWise seal]');
  return out.join('\n');
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const istText = (iso) => { const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST'; };

/* The seal (same design as partner/mou/stamp.svg), inline so emailed / downloaded copies are self-contained. */
export const SEAL_SVG = '<svg viewBox="0 0 600 600" width="120" height="120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="RoamWise Technologies seal"><g fill="none" stroke="#1d3a8f" opacity="0.92"><circle cx="300" cy="300" r="284" stroke-width="12"/><circle cx="300" cy="300" r="262" stroke-width="4"/><circle cx="300" cy="300" r="168" stroke-width="4"/></g><defs><path id="rwt" d="M 78 300 A 222 222 0 0 1 522 300"/><path id="rwb" d="M 72 300 A 228 228 0 0 0 528 300"/></defs><g fill="#1d3a8f" opacity="0.92" font-family="Arial,Helvetica,sans-serif"><text font-weight="700" font-size="40" letter-spacing="3"><textPath href="#rwt" startOffset="50%" text-anchor="middle">ROAMWISE TECHNOLOGIES</textPath></text><text font-weight="700" font-size="34" letter-spacing="6"><textPath href="#rwb" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">ALMORA · UTTARAKHAND</textPath></text><text x="68" y="312" font-size="34" font-weight="700">★</text><text x="502" y="312" font-size="34" font-weight="700">★</text><text x="300" y="282" text-anchor="middle" font-weight="700" font-size="44">AUTHORISED</text><text x="300" y="336" text-anchor="middle" font-weight="700" font-size="44">SIGNATORY</text></g></svg>';

/* Self-contained, printable HTML (email body, R2 copy, "Download MOU"). `hash` printed in the footer. */
export function mouHtml(doc, { hash = '', logoUrl = 'https://roamwise.co.in/icons/icon-192.png' } = {}) {
  const s = doc.signatures;
  const rows = doc.schedule.map(([k, v]) => '<tr><th>' + esc(k) + '</th><td>' + esc(v) + '</td></tr>').join('');
  const secs = doc.sections.map((x, i) => '<h3>' + (i + 1) + '. ' + esc(x.h) + '</h3>' + x.p.map((p, j) => '<p><b>' + (i + 1) + '.' + (j + 1) + '</b> ' + esc(p) + '</p>').join('')).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(doc.title) + '</title>' +
    '<style>body{margin:0;background:#f6f1e7;color:#1b1722;font:15px/1.55 Georgia,serif}.pg{max-width:760px;margin:0 auto;background:#fff;padding:34px 38px;border-top:8px solid #E8BA6C}' +
    '.hd{display:flex;align-items:center;gap:12px;border-bottom:1px solid #e6dcc8;padding-bottom:14px}.hd img{width:44px;height:44px;border-radius:10px}.hd b{font:800 22px Arial,sans-serif}.hd b span{color:#b07a1e}' +
    'h1{font-size:21px;margin:18px 0 4px}h3{font:700 15px Arial,sans-serif;margin:18px 0 6px;color:#5a3d0a}table{border-collapse:collapse;width:100%;margin:12px 0;font:14px Arial,sans-serif}th,td{border:1px solid #e6dcc8;padding:6px 9px;text-align:left;vertical-align:top}th{width:32%;background:#fbf6ec}' +
    '.hi{background:#fbf6ec;border-left:4px solid #E8BA6C;padding:8px 14px;font-family:Arial,sans-serif;font-size:14px}.sig{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:22px}.sig div{border:1px solid #e6dcc8;border-radius:10px;padding:12px;font-family:Arial,sans-serif;font-size:13px;position:relative;min-height:150px}' +
    '.sig .nm{font:italic 26px "Brush Script MT","Segoe Script",cursive;color:#1d3a8f;margin:6px 0}.sig svg{position:absolute;right:8px;bottom:8px;opacity:.9}.ft{margin-top:20px;font:12px Arial,sans-serif;color:#6b6257;word-break:break-all}@media print{body{background:#fff}.pg{border:0}}</style></head><body><div class="pg">' +
    '<div class="hd"><img src="' + esc(logoUrl) + '" alt="RoamWise"><b>Roam<span>Wise</span></b></div><h1>' + esc(doc.title) + '</h1><p>' + esc(doc.parties) + '</p><table>' + rows + '</table>' + secs +
    '<h3>हिन्दी सारांश</h3><div class="hi">' + doc.hindi.map((h) => '<p>• ' + esc(h) + '</p>').join('') + '</div>' +
    '<div class="sig"><div><b>Signed by the Partner</b><div class="nm">' + esc(s.partner.name || '—') + '</div>' + esc(s.partner.capacity) + '<br>' + esc(istText(s.partner.at)) + '<br>Electronically signed by typed name and acceptance.</div>' +
    '<div><b>For RoamWise Technologies</b><div class="nm">' + esc(s.roamwise.name) + '</div>' + esc(s.roamwise.designation) + ', ' + esc(s.roamwise.place) + '<br>' + esc(istText(s.roamwise.at)) + SEAL_SVG + '</div></div>' +
    '<p class="ft">Executed electronically under the Information Technology Act 2000. MOU ' + esc(doc.schedule[7][1]) + ' · ' + esc(doc.version) + (hash ? ' · SHA-256 ' + esc(hash) : '') + ' · Verify or download again at roamwise.co.in/onboard/status/</p></div></body></html>';
}
