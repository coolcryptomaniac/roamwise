# Compliance register (`compliance/`)

Laws as code, so RoamWise can grow country by country without guessing.

- `registry.mjs`: 22 rules (RBI payment aggregators and PPIs, FEMA, Income-tax Act 2025 s.393 TDS, GST, DPDP, IT Act e-contracts, consumer e-commerce rules, ASCI, sector licences, EU GDPR / DAC7 / consumer law / DSA, UK GDPR / platform reporting / consumer law, US FTC / IRS / COPPA, sanctions, PCI). Each has the official source, `reviewedOn`, `reviewDays`, status (`in_force`, `phased` or `draft`), and the numbers the engine uses (`facts`).
- `countries.mjs`: the country list in the join form, sanctions (`block` or `restricted`), and regions (IN, EU/EEA, UK, US, OTHER).
- `engine.mjs`: `checkPartner`, `checkMoney`, `tdsFor`, `refundWindowDays`. Onboarding and payments call these functions, so a rule change is a one-line edit.

## What it enforces today
| Situation | Automatic result |
|---|---|
| Iran, North Korea, Cuba, Syria, or Crimea / Donetsk / Luhansk | Sign-up refused, no money in or out |
| Russia, Belarus, Venezuela, Myanmar and other restricted countries | May join and be listed; payments and payouts are held for a person |
| Partner outside India | Payout details go to a held store the payout engine never reads; sent by bank transfer after Form 15CA/15CB and withholding |
| EU partner | GDPR notice; tax ID and date of birth are required before payout (DAC7) |
| UK partner | UK GDPR notice; tax reference and date of birth (platform reporting) |
| US partner | W-9 taxpayer ID before payout |
| Indian earner near a TDS threshold (₹20k barter / ₹50k fees / ₹5L e-commerce) | PAN requested; s.393 rate computed, higher rate without PAN |
| EU / UK consumer | 14-day refund window instead of 7 |
| Anyone under 18 | Cannot join (DPDP parental consent; COPPA) |

## Keeping it current
- `npm run compliance:check`: fails if any review is overdue, if code drifts from the register (refund days, GST rate, sanctions list, 18+ rule, server-side prices), if code starts handling card data, or if onboarding text cites pre-2026 TDS section numbers.
- `npm run law:watch`: scans RBI, PIB, the EU tax directorate (TAXUD) and OFAC feeds for new payment, data, tax, consumer and sanctions items.
- `.github/workflows/compliance-watch.yml`: runs both every Monday and opens an issue only when a person has to act. It also runs on PRs that touch these files.

To update a rule, read the official source, edit the entry (rule, facts, reviewedOn), run the check, and commit.

Before any of this goes live outside India, ask a CA or lawyer to confirm what the check marks as FAIL or WARN. This is decision support, not legal advice. Business-level steps the code cannot take for you:
- register for DAC7 in one EU state before the first EU seller is paid
- appoint a GDPR Art. 27 representative before marketing in the EU
- use the GST and TAN registrations
- get Cashfree to enable cross-border (PA-CB) for international cards
