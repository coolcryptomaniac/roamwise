# Compliance register (`compliance/`)

Laws as code, so RoamWise can grow country by country without guessing.

- `registry.mjs`: 22 rules (RBI payment aggregators and PPIs, FEMA, Income-tax Act 2025 s.393 TDS, GST, DPDP, IT Act e-contracts, consumer e-commerce rules, ASCI, sector licences, EU GDPR / DAC7 / consumer law / DSA, UK GDPR / platform reporting / consumer law, US FTC / IRS / COPPA, sanctions, PCI). Each has the official source, `reviewedOn`, `reviewDays`, status (`in_force`, `phased` or `draft`), and the numbers the engine uses (`facts`).
- `countries.mjs`: the country list in the join form, sanctions (`block` or `restricted`), and regions (IN, EU/EEA, UK, US, OTHER).
- `engine.mjs`: `checkPartner`, `checkMoney`, `tdsFor`, `refundWindowDays`. Onboarding and payments call these functions, so a rule change is a one-line edit.

## Model (founder decision 29 Nov 2026, GitLab-style)
- **One public blocked list** (`countries.mjs` → `/onboard/countries/`): Iran, North Korea, Cuba, Syria, Russia, Belarus, Myanmar, Afghanistan, Sudan, Somalia, Libya, Yemen, Venezuela, Pakistan (Indian trade prohibition), and the Crimea/Donetsk/Luhansk regions. Software refuses them with a polite reason, the way GitLab's hiring software rejects locations it cannot work in.
- **Everyone else joins as an independent partner.** Partners outside India tick a box confirming they follow their own country's laws, taxes, permits and licences and are not on a sanctions list. EU, EEA and UK partners also see a short GDPR privacy note. No foreign tax IDs are collected.
- **Indian duties that fall on RoamWise stay automatic:** PAN and TDS for Indian earners (Income-tax Act 2025 s.393), and the bank remittance paperwork when RoamWise pays someone abroad. Partners abroad are listed on the admin page under "pay by international bank transfer".
- **EU DAC7, EU DSA, UK platform reporting and US W-9** have status `watch`. They are recorded with a "revisit when…" note but not enforced in code.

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
