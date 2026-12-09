# Security policy

RoamWise (roamwise.co.in, the RoamWise Pro Android app and the `roamwise-api` Worker) takes the safety of
travellers, partners and their money seriously.

## Reporting a vulnerability

Email **support@roamwise.co.in** with the subject "Security report". Please include the page or endpoint,
the steps to reproduce, and the impact. Do not include real people's personal data in the report.

- We reply within 3 working days and keep you updated until it is fixed.
- Please give us reasonable time to fix the issue before telling anyone else.
- Do not access, change or delete other people's data, do not disrupt the service, and do not run
  automated scans that send large volumes of traffic. Testing on your own account is fine.
- We do not take legal action against good-faith research that follows these rules.

`/.well-known/security.txt` carries the same contact (RFC 9116).

## What protects the service

- Payments: server-side pricing only, signed Cashfree webhooks, amount and order checks, idempotent wallet ledger
  (see `PAYMENT-SECURITY-COMPLIANCE.md`).
- Access: Firebase Auth with verified emails; Firestore rules deny by default; admin endpoints check `admins/{uid}`.
- Secrets live in Cloudflare Worker secrets and GitHub Actions secrets, never in this repository. `SECRETS-RECOVERY.md` lists each one and how to recreate it
  (GitGuardian scans every push).
- Automated checks: `npm test`, `npm run check`, CodeQL (weekly and on push), Dependabot, weekly health check,
  weekly encrypted backup.

## Upkeep calendar (keeps the service safe for the long run)

| When | What | Who |
|---|---|---|
| Weekly (automatic) | Tests, CodeQL, Dependabot, GitGuardian, health check, encrypted backup | CI |
| Monthly | Review Dependabot PRs and CodeQL alerts; check the backup artifact exists | Founder or AI session |
| Every 6 months | Rotate Worker secrets (Cashfree, wallet link secret, Gmail relay, service account key) and the backup passphrase; remove admins and staff who left | Founder |
| Yearly | Renew `/.well-known/security.txt` Expires (a test fails 60 days before); renew the domain (keep auto-renew on); review Firestore rules and admin list; test a restore from backup (`tools/backup/RESTORE.md`) | Founder |
| Before each major release | Bump Firebase JS SDK, Worker `compatibility_date`, Capacitor/Android target SDK to the current supported versions | Release session |

Email authentication for `roamwise.co.in` (DNS at the registrar): one SPF record
`v=spf1 include:_spf.google.com include:_spf.firebasemail.com include:spf.brevo.com ~all`, DKIM for Google
Workspace and Brevo, and DMARC moving from `p=none` to `p=quarantine` once reports are clean.
