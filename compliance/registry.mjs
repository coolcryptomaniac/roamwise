/* ============================================================================
   compliance/registry.mjs — every law RoamWise's code depends on, as checkable data
   ============================================================================
   One entry per rule: what the law says (plain English), how RoamWise complies,
   the official source, when a person last checked it, and how often it must be
   re-checked. `npm run compliance:check` fails when an entry is overdue, when a
   draft may have become final, or when code constants drift from the facts here.

   This is decision support, not legal advice. Numbers marked `facts` are read by
   compliance/engine.mjs, so the engine and this register can never disagree.
   Status: in_force · phased (parts not yet in force) · draft (watch, do not rely on) ·
           watch (applies abroad; not enforced in code by founder decision) · practice (how global
           remote companies such as GitLab and big marketplaces handle it; not a statute).
   Last full review: 29 Nov 2026 (sources checked that day).
   ========================================================================= */
export const REVIEWED = '2026-11-29';

export const LAWS = [
  /* ---------------- India: payments (RBI / FEMA) ---------------- */
  { id: 'in.rbi.pa', j: 'IN', area: 'payments', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 90,
    title: 'RBI Master Direction on Regulation of Payment Aggregators, 2025 (PA-O, PA-P, PA-CB)',
    rule: 'Only RBI-authorised payment aggregators may collect and settle merchant payments; merchants are KYC-onboarded by the PA. Cross-border collection must go through a PA-CB for current-account transactions permitted under FEMA.',
    roamwise: 'All money is collected through Cashfree (authorised PA); RoamWise never holds a pooled account for others and never touches card data. International cards only if Cashfree enables PA-CB for the account.',
    source: 'https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896', code: ['worker/lib/cashfree-pg.js'] },
  { id: 'in.rbi.ppi', j: 'IN', area: 'payments', status: 'draft', reviewedOn: '2026-12-31', reviewDays: 30,
    title: 'RBI Master Direction on Prepaid Payment Instruments (current 2021) and Draft PPI Directions, 2026',
    rule: 'Closed-system PPIs (usable only for the issuer\'s own goods/services) need no RBI licence today. The April 2026 draft restricts marketplaces from issuing them and requires leftover balances to go back to the source or a verified bank account.',
    roamwise: 'Wallet credit is closed-system, never withdrawable as cash, and refunds go back to the original payment method (refund-policy.html). Do not let partners spend RoamWise credit on third-party sellers until the final 2026 Direction is read.',
    source: 'https://rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=62602', watch: '31 Dec 2026: RBI master-directions index still lists the 2021 PPI directions (updated 30 Sep 2026); the April 2026 text remains labelled draft with an unspecified effective date. No final replacement identified in the official index. Retain existing restrictions; obtain qualified regulatory review before widening wallet use.' },
  { id: 'in.fema.current', j: 'IN', area: 'payments', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 180,
    title: 'FEMA 1999 current-account transactions; outward remittance for services; Form 15CA/15CB',
    rule: 'Paying a foreign creator or partner for services is a permitted current-account transaction but must go through an Authorised Dealer bank, usually with Form 15CA (and 15CB from a CA above the limit) and tax withheld under section 393(2) of the Income-tax Act 2025 / the tax treaty.',
    roamwise: 'Payouts abroad are queued automatically with the remittance pack prepared (amount, partner, purpose, withholding note); the founder approves the bank transfer in one tap. Domestic UPI/bank payouts run automatically.',
    source: 'https://www.rbi.org.in/Scripts/Fema.aspx' },
  /* ---------------- India: tax ---------------- */
  { id: 'in.ita2025.tds', j: 'IN', area: 'tax', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 180,
    title: 'Income-tax Act 2025 (in force 1 April 2026): TDS on residents, section 393(1) (old 194-O, 194R, 194J)',
    rule: 'All 194-series TDS moved into section 393; old section numbers make filings defective from 1 April 2026. E-commerce operator 0.1% (old 194-O, ₹5 lakh threshold for individuals/HUF); benefits or perquisites such as barter stays kept by a creator 10% above ₹20,000 a year (old 194R); professional fees 10% above ₹50,000 a year (old 194J). No PAN → higher rate (20%).',
    roamwise: 'compliance/engine.mjs flags when a partner nears each threshold and asks for PAN; the monthly CA pack quotes section 393 numbers.',
    source: 'https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/tax-payments-faq',
    facts: { ecoRatePct: 0.1, ecoThresholdINR: 500000, benefitRatePct: 10, benefitThresholdINR: 20000, feesRatePct: 10, feesThresholdINR: 50000, noPanRatePct: 20 } },
  { id: 'in.gst.platform', j: 'IN', area: 'tax', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 180,
    title: 'CGST/IGST: listing and promotion services; e-commerce operator rules (s.9(5), s.52)',
    rule: 'Platform listing/promotion fees are taxable at 18%. Registration is compulsory above ₹20 lakh service turnover, but e-commerce operator rules can apply earlier for accommodation bookings. Exports of services can be zero-rated only if all export conditions are met.',
    roamwise: 'Plan payments record 18% inclusive GST for the invoice sweep; booking-side GST is handled by features/finance-tax/compliance-engine.js. Until GST registration, receipts must not claim to be tax invoices.',
    source: 'https://cbic-gst.gov.in/hindi/sectoral-faq.html', facts: { platformGstPct: 18, serviceThresholdINR: 2000000 } },
  /* ---------------- India: data, contracts, consumers, advertising ---------------- */
  { id: 'in.dpdp', j: 'IN', area: 'data', status: 'phased', reviewedOn: REVIEWED, reviewDays: 60,
    title: 'Digital Personal Data Protection Act 2023 and DPDP Rules 2025',
    rule: 'Board provisions in force 13/14 Nov 2025; consent-manager rule from 14 Nov 2026; most obligations (notice, consent, security, breach reporting, erasure, verifiable parental consent for anyone under 18) from 14 May 2027.',
    roamwise: 'Partners must be 18+; explicit privacy consent and separate marketing consent are recorded; erasure is self-serve from the status page; documents are private in R2.',
    source: 'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf',
    milestones: [{ on: '2026-11-14', what: 'Consent Manager framework (Rule 4) operational' }, { on: '2027-05-14', what: 'Core DPDP obligations (Rules 3, 5–16, 22, 23) in force — notices, breach reporting, erasure timelines' }],
    facts: { adultAge: 18 } },
  { id: 'in.itact.econtract', j: 'IN', area: 'contracts', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Information Technology Act 2000 s.10A (electronic contracts) and state stamp acts',
    rule: 'Contracts formed electronically are enforceable. Stamp duty on agreements is a state matter; an unstamped MOU is still a contract but may need duty paid before a court admits it.',
    roamwise: 'MOUs are signed by click + typed name, hashed and stored with evidence. Before suing on an MOU, pay the state e-stamp duty (see claude/roamwise-e-stamp.md).',
    source: 'https://www.indiacode.nic.in/' },
  { id: 'in.consumer.ecom', j: 'IN', area: 'consumer', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 180,
    title: 'Consumer Protection (E-Commerce) Rules 2020 and CCPA dark-pattern guidelines 2023',
    rule: 'Show seller details, total price and refund terms up front; appoint a grievance officer who acknowledges complaints in 48 hours and resolves in one month; no fake reviews, drip pricing, false urgency or forced consent.',
    roamwise: 'Prices come from the server, refund terms are linked before payment, marketing consent is a separate optional tick, reviews only from real users.',
    source: 'https://consumeraffairs.nic.in/' },
  { id: 'in.asci.influencer', j: 'IN', area: 'ads', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'ASCI Guidelines for Influencer Advertising in Digital Media; CCPA endorsement guidelines 2022',
    rule: 'Any material connection (payment, free stay, discount) must be disclosed prominently with a label such as #ad or #collab.',
    roamwise: 'Creator MOU requires disclosure on every collaboration.', source: 'https://www.ascionline.in/' },
  { id: 'in.sector.local', j: 'IN', area: 'sector', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Motor Vehicles Act 1988 (commercial permits), FSS Act 2006 (FSSAI licence), state adventure-tourism and homestay rules',
    rule: 'Paid passenger transport needs a commercial (yellow-plate) permit; food businesses need FSSAI registration/licence; adventure activities and homestays follow state rules (e.g. Uttarakhand).',
    roamwise: 'Regulated roles are listed as "New" and get the Verified badge only after documents are checked; private cars for paid trips go to review.',
    source: 'https://foscos.fssai.gov.in/' },
  /* ---------------- European Union ---------------- */
  { id: 'eu.gdpr', j: 'EU', area: 'data', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'General Data Protection Regulation (EU) 2016/679',
    rule: 'Applies to RoamWise when it offers services to people in the EU. Needs a lawful basis, clear notice, rights to access/erasure, an EU representative (Art. 27) unless processing is occasional, and safeguards (e.g. Standard Contractual Clauses) for transfers to India.',
    roamwise: 'EU/EEA partners see a short GDPR privacy notice; download/erasure is self-serve. Appoint an Art. 27 representative before actively marketing in the EU.',
    source: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', facts: { digitalConsentAge: 16 } },
  { id: 'eu.dac7', j: 'EU', area: 'tax', status: 'watch', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'DAC7 — Council Directive (EU) 2021/514, platform operator reporting',
    rule: 'A non-EU platform that facilitates services by EU-resident sellers, or rentals of property in the EU, must register in one member state, collect each seller\'s tax ID, date of birth and address, and report yearly by 31 January. Sellers who do not provide data after two reminders must be blocked or have payouts withheld.',
    roamwise: 'Not enforced in code (founder decision 29 Nov 2026: partners outside India follow their own laws, GitLab-style). The duty sits on the platform: revisit once EU partners receive regular cash payouts or EU properties take paid bookings.',
    source: 'https://eur-lex.europa.eu/eli/dir/2021/514/oj' },
  { id: 'eu.consumer', j: 'EU', area: 'consumer', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Consumer Rights Directive 2011/83/EU and Unfair Commercial Practices Directive',
    rule: 'Consumers buying services at a distance get a 14-day right of withdrawal (with limits once the service has fully started); hidden advertising is an unfair practice.',
    roamwise: 'Refund window for EU/UK consumers is 14 days instead of 7.', source: 'https://eur-lex.europa.eu/eli/dir/2011/83/oj', facts: { withdrawalDays: 14 } },
  { id: 'eu.dsa', j: 'EU', area: 'consumer', status: 'watch', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Digital Services Act (EU) 2022/2065 — trader traceability for marketplaces (Art. 30)',
    rule: 'Marketplaces letting EU consumers contract with traders must collect and check trader identity, contact, registration and self-certification before listing them.',
    roamwise: 'Not enforced in code (founder decision 29 Nov 2026: partners outside India follow their own laws, GitLab-style). Revisit before EU consumers book EU businesses through RoamWise at scale.', source: 'https://eur-lex.europa.eu/eli/reg/2022/2065/oj' },
  /* ---------------- United Kingdom ---------------- */
  { id: 'uk.gdpr', j: 'UK', area: 'data', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'UK GDPR and Data Protection Act 2018 (as amended by the Data (Use and Access) Act 2025)',
    rule: 'Similar to EU GDPR; UK representative needed for non-UK controllers targeting the UK; age of digital consent 13.',
    roamwise: 'UK partners get the same privacy notice and erasure tools.', source: 'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/', facts: { digitalConsentAge: 13 } },
  { id: 'uk.drr', j: 'UK', area: 'tax', status: 'watch', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'UK Reporting Rules for Digital Platforms (OECD model) 2023',
    rule: 'Platforms with UK-resident sellers or UK property rentals must collect seller tax data and report to HMRC annually.',
    roamwise: 'Not enforced in code (founder decision 29 Nov 2026: partners outside India follow their own laws, GitLab-style). Revisit once UK partners receive regular cash payouts.', source: 'https://www.gov.uk/guidance/reporting-rules-for-digital-platforms' },
  { id: 'uk.consumer', j: 'UK', area: 'consumer', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Consumer Contracts Regulations 2013; DMCC Act 2024 (fake reviews, drip pricing)',
    rule: '14-day cancellation for distance service contracts; banned fake reviews and hidden fees.', roamwise: '14-day refund window for UK consumers.',
    source: 'https://www.legislation.gov.uk/uksi/2013/3134/contents', facts: { withdrawalDays: 14 } },
  /* ---------------- United States ---------------- */
  { id: 'us.ftc.endorse', j: 'US', area: 'ads', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'FTC Endorsement Guides (16 CFR Part 255) and Rule on Consumer Reviews and Testimonials (16 CFR Part 465)',
    rule: 'Disclose material connections clearly; no fake or bought reviews, no suppressing negative reviews.',
    roamwise: 'Creator MOU disclosure clause; reviews only from real guests.', source: 'https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255' },
  { id: 'us.irs.info', j: 'US', area: 'tax', status: 'watch', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'IRS Forms W-9 / W-8BEN and information returns',
    rule: 'Collect a W-9 from US persons (or W-8BEN/W-8BEN-E from others) before paying for US-source work; withholding may apply without them.',
    roamwise: 'Not enforced in code (founder decision 29 Nov 2026: partners outside India follow their own laws, GitLab-style). Revisit if RoamWise opens a US entity or pays US partners regularly.', source: 'https://www.irs.gov/forms-pubs/about-form-w-9' },
  { id: 'us.coppa', j: 'US', area: 'data', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'COPPA (children under 13) and state privacy laws (e.g. CCPA/CPRA)',
    rule: 'No collection from children under 13 without verified parental consent; state laws add notice/opt-out rights above size thresholds.',
    roamwise: 'Partners must be 18+.', source: 'https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa' },
  /* ---------------- Global ---------------- */
  { id: 'global.local-law', j: 'GLOBAL', area: 'contracts', status: 'practice', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'Independent-partner model with local-law self-certification (GitLab and global marketplace practice)',
    rule: 'Global remote companies publish one source-of-truth list of countries they cannot work with and let software reject those automatically; everyone else works as an independent contractor/partner who is responsible for their own local taxes, permits and law. The company defines outcomes, not working methods.',
    roamwise: 'Partners outside India tick a self-certification (own laws, taxes, licences; not on a sanctions list); the MOU says they are independent; /onboard/countries/ is the public list.',
    source: 'https://handbook.gitlab.com/handbook/people-group/employment-solutions/' },
  { id: 'global.sanctions', j: 'GLOBAL', area: 'sanctions', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 90,
    title: 'UN Security Council sanctions (binding in India) and OFAC/EU/UK programmes followed by banks, card networks and Cashfree',
    rule: 'No dealings with comprehensively sanctioned places (Iran, North Korea, Cuba, Crimea/Donetsk/Luhansk). Banks and card networks also refuse or heavily scrutinise Russia, Belarus, Venezuela, Myanmar and conflict states. Indian law prohibits trade with Pakistan (DGFT Notification 06/2025-26). Syria is open since 29 Nov 2026: India has no country ban, the UN delisted its leaders (Res. 2799) and the US ended comprehensive sanctions in Aug 2026; only targeted listings remain.',
    roamwise: 'One public blocked list (compliance/countries.mjs, shown at /onboard/countries/). Software refuses those sign-ups and money movements automatically; everyone else self-certifies they are not on a sanctions list.', source: 'https://ofac.treasury.gov/sanctions-programs-and-country-information' },
  { id: 'global.pci', j: 'GLOBAL', area: 'payments', status: 'in_force', reviewedOn: REVIEWED, reviewDays: 365,
    title: 'PCI DSS and RBI card tokenisation rules',
    rule: 'Merchants must not store card numbers, CVV or card data unless certified; in India only card networks/issuers may store card data (tokenisation).',
    roamwise: 'Card details are only entered on Cashfree\'s page; tools/compliance-check.mjs fails if code starts storing card fields.', source: 'https://www.rbi.org.in/Scripts/NotificationUser.aspx' },
];

export const lawById = (id) => LAWS.find((l) => l.id === id);
export const fact = (id, key) => { const l = lawById(id); if (!l || !l.facts || !(key in l.facts)) throw new Error('missing fact ' + id + '.' + key); return l.facts[key]; };
