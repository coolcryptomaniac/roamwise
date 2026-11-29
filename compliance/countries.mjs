/* ============================================================================
   compliance/countries.mjs — what changes by country, as data
   ============================================================================
   sanctions: 'block'      no sign-up, no payments, no payouts
              'restricted' may join and be listed; money held for a person to check
   region:    IN · EU (EEA) · UK · US · OTHER — picks the law set in engine.mjs
   Regions inside a country that are comprehensively sanctioned (Crimea, Donetsk,
   Luhansk) are caught by the town check in engine.mjs.
   ========================================================================= */
const EEA = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO'];
const EU_MEMBERS = EEA.filter((c) => !['IS', 'LI', 'NO'].includes(c));   // DAC7 is EU-only; GDPR covers the EEA

export const COUNTRY_NAMES = {
  IN: 'India', NP: 'Nepal', BT: 'Bhutan', BD: 'Bangladesh', LK: 'Sri Lanka', MV: 'Maldives', PK: 'Pakistan', AF: 'Afghanistan',
  AE: 'United Arab Emirates', SA: 'Saudi Arabia', QA: 'Qatar', OM: 'Oman', KW: 'Kuwait', BH: 'Bahrain', IL: 'Israel', TR: 'Türkiye', EG: 'Egypt', JO: 'Jordan',
  SG: 'Singapore', MY: 'Malaysia', TH: 'Thailand', ID: 'Indonesia', VN: 'Vietnam', PH: 'Philippines', KH: 'Cambodia', LA: 'Laos', MM: 'Myanmar',
  JP: 'Japan', KR: 'South Korea', CN: 'China', HK: 'Hong Kong', TW: 'Taiwan', MN: 'Mongolia', KZ: 'Kazakhstan', UZ: 'Uzbekistan',
  AU: 'Australia', NZ: 'New Zealand', FJ: 'Fiji',
  US: 'United States', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', CL: 'Chile', CO: 'Colombia', PE: 'Peru', VE: 'Venezuela', NI: 'Nicaragua',
  GB: 'United Kingdom', CH: 'Switzerland', RU: 'Russia', BY: 'Belarus', UA: 'Ukraine', GE: 'Georgia', AM: 'Armenia', RS: 'Serbia',
  AT: 'Austria', BE: 'Belgium', BG: 'Bulgaria', HR: 'Croatia', CY: 'Cyprus', CZ: 'Czechia', DK: 'Denmark', EE: 'Estonia', FI: 'Finland', FR: 'France', DE: 'Germany', GR: 'Greece', HU: 'Hungary', IE: 'Ireland', IT: 'Italy', LV: 'Latvia', LT: 'Lithuania', LU: 'Luxembourg', MT: 'Malta', NL: 'Netherlands', PL: 'Poland', PT: 'Portugal', RO: 'Romania', SK: 'Slovakia', SI: 'Slovenia', ES: 'Spain', SE: 'Sweden', IS: 'Iceland', LI: 'Liechtenstein', NO: 'Norway',
  ZA: 'South Africa', KE: 'Kenya', TZ: 'Tanzania', NG: 'Nigeria', MA: 'Morocco', MU: 'Mauritius', SC: 'Seychelles', SD: 'Sudan', SO: 'Somalia', LY: 'Libya', YE: 'Yemen',
  IR: 'Iran', KP: 'North Korea', CU: 'Cuba', SY: 'Syria', IQ: 'Iraq', LB: 'Lebanon',
  ZZ: 'Other country',
};

/* Founder decision 29 Nov 2026 (GitLab-style "where we can work" list): only TWO tiers.
   Blocked = genuinely banned or so heavily sanctioned / scrutinised that banks, card networks or
   Indian law make dealings a real legal risk. Everyone else may join and follows their own
   country's laws (self-certified). Reasons are shown publicly on /onboard/countries/. Review every 90 days.
   Syria removed 29 Nov 2026: India applies UN sanctions only and has no country ban on Syria; the UN
   delisted its leaders (Res. 2799, Nov 2025) and the US ended comprehensive sanctions (Aug 2026).
   Targeted listings remain and are covered by the partner's sanctions self-certification. */
export const BLOCKED = {
  IR: 'UN, US, EU and UK sanctions; FATF call-for-action list',
  KP: 'UN, US, EU and UK sanctions; FATF call-for-action list',
  CU: 'US embargo applied by banks and card networks',
  RU: 'Extensive US, EU and UK sanctions; international cards and SWIFT largely unavailable',
  BY: 'Extensive US, EU and UK sanctions',
  MM: 'Sanctions and FATF call-for-action list',
  AF: 'UN sanctions regime; banks cannot process payments reliably',
  SD: 'Sanctions and conflict; banks cannot process payments reliably',
  SO: 'UN sanctions regime; banks cannot process payments reliably',
  LY: 'UN sanctions regime; banks cannot process payments reliably',
  YE: 'UN sanctions regime; banks cannot process payments reliably',
  VE: 'Extensive US sanctions screened by banks',
  PK: 'Indian trade restrictions (DGFT Notification 06/2025-26, 2 May 2025) and payment scrutiny',
};
/* Kept for older callers: every entry is a block. */
export const SANCTIONS = Object.fromEntries(Object.keys(BLOCKED).map((c) => [c, 'block']));
export const BLOCKED_REGIONS = /\b(crimea|krym|sevastopol|donetsk|luhansk|lugansk)\b/i;

export function regionOf(cc) {
  if (cc === 'IN') return 'IN';
  if (cc === 'GB') return 'UK';
  if (cc === 'US') return 'US';
  if (EEA.includes(cc)) return 'EU';
  return 'OTHER';
}
export const isEuMember = (cc) => EU_MEMBERS.includes(cc);
export const COUNTRY_CODES = Object.keys(COUNTRY_NAMES);
export const nameToCode = (name) => COUNTRY_CODES.find((c) => COUNTRY_NAMES[c] === name) || '';
/* Dropdown order: India first, then alphabetical, "Other" last. */
export const COUNTRY_OPTIONS = ['India', ...COUNTRY_CODES.filter((c) => c !== 'IN' && c !== 'ZZ').map((c) => COUNTRY_NAMES[c]).sort(), 'Other country'];
