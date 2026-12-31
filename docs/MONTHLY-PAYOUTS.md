# Monthly payouts to creators, artists and partners

Status: built, **switched off**. Nothing is created or paid until the switch in Admin > Ledger > Monthly payouts is on.
Code: `worker/lib/payrun-core.js` (rules), `worker/handlers/payrun.js` (endpoints and the hourly step).

## How it works
1. A person with earnings adds PAN and a bank account or UPI ID once, on the wallet page. A change is unverified until the founder confirms it by phone.
2. On the pay day (default the 5th, IST) one line is made per person: earnings older than the hold period, less TDS.
3. **Up to Rs 50,000 per person per month goes out by itself** through Cashfree Payouts (Standard Transfer V2). Anything above that, anything past Rs 2,00,000 in total for the month, and any payout whose bank details changed waits for one click in admin. Both limits are editable there.
4. Each transfer has a fixed id per person per month, so a retry can never pay twice. Status is read back from Cashfree every hour; a failed or reversed transfer returns to "needs your OK" and the earnings stay owed.
5. The person gets a statement email (gross, TDS, net, bank reference). The founder gets a reminder to deposit the month's TDS, and a CSV for the CA.

## Why Rs 50,000
No law caps an automatic payout. The limits that exist are on the rails: UPI Rs 1 lakh per transfer (some banks lower), IMPS Rs 2 lakh per transfer on Cashfree, NEFT above that. Rs 50,000 sits under all of them and is also the yearly point where tax starts on professional fees, so every larger payment is seen by a person.

## Tax deducted at source (FY 2026-27, Income-tax Act, 2025, section 393(1))
| Kind of payment | Old section | Deduct | Once the year's total passes |
|---|---|---|---|
| Fees for professional services | 194J | 10% | Rs 50,000 |
| Commission or brokerage | 194H | 2% | Rs 20,000 |
| Sales through an e-commerce operator | 194-O | 0.1% | Rs 5,00,000 (individuals) |

The defaults treat creators and artists as professional fees and deduct nothing for properties. **Which head each role falls under is for the CA to confirm** before the switch goes on; the rates are editable in admin. A payout is never sent without a PAN.

## To turn on automatic transfers
1. In the Cashfree dashboard, activate **Payouts** and complete its KYC.
2. Payouts > Developers > Two-Factor Authentication > choose **Public Key** and generate one (Cloudflare Workers have no fixed IP, so IP whitelisting cannot be used).
3. Add Worker secrets: `CF_PAYOUT_CLIENT_ID`, `CF_PAYOUT_CLIENT_SECRET`, `CF_PAYOUT_PUBLIC_KEY`, and set `PAYOUTS_AUTO=true`. Use `CF_PAYOUT_ENV=sandbox` first.
4. Keep the Payouts balance funded; transfers draw from it.
5. Keep the provider's maker-checker and existing authorization controls in place. Reconcile any provider-side approval queue against the run and confirm transfer status; do not weaken safeguards simply to make automation faster.
6. Turn the switch on in Admin > Ledger > Monthly payouts.

Until steps 1 to 4 are done, automatic mode simply emails the founder the list to pay by hand and asks for each bank reference.

## Review-first reconciliation

In Admin > Ledger > Monthly payouts, use **Preview** with the switch off. The review separates rule-eligible net, net needing approval and held gross. The provider-configured flag only checks presence of connection settings; it does not verify the provider, funds, KYC or CA classification. Preview uses the saved rules, not unsaved form edits. A preview is never a payout, approval, CSV export or new run; a flag warns if this month's run already exists.

RoamWise Cash/shop credits are separate from bank-payable earnings. Do not convert promotional or Creator Circle shop credit into cash payouts, and do not enter a manual payment reference unless an actual transfer has been independently confirmed. Before activating transfers: reconcile paid orders, refunds and attribution; obtain CA review for tax classification, verify changed beneficiary details and bank/UPI; confirm KYC and provider setup, review maker-checker safeguards, and perform an authorized sandbox test. No incentive, subscription or featured placement promises are implied by a payout preview.
