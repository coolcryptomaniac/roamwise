# Succession: keeping RoamWise alive for decades

This file is the founder's standing instruction for what happens if he can no longer run RoamWise. It assumes RoamWise Pvt Ltd exists. It names no people: stewards are configured privately in Admin > Autopilot, and their names live in the will and the company's records, never in this public repository. It is not legal advice. A lawyer and the CA turn the legal parts into binding documents.

## 1. Legal: the company outlives the founder

- **Directors.** Keep at least two directors at all times, one of them a trusted person outside the founder's household. If one director dies, the other can still call a board meeting, operate the bank account through the board, and appoint more directors.
- **Shares.**
  - Register a nominee for the founder's shares with the company (Companies Act nomination).
  - The will names who inherits them; the company then records the transmission of shares to the legal heirs.
  - The articles of association should say how a director is appointed when only heirs remain.
- **Mission lock (optional, decided by the founder).**
  - Put the controlling shares in a private trust. Income goes to the family, and named stewards vote the shares under a written charter (the mission, money and data rules below).
  - Alternatively, issue a small class of "golden" shares with a veto only on selling or abandoning the mission.
  - Either way, the heirs keep the economic benefit, while the company can't be stripped or sold off cheaply.
- **Will.** Write it under the Indian Succession Act, with two witnesses, and register it. It names an executor, the heirs of the shares, the IP (brand, code, music, content) and the founder's personal accounts. Review it every 3 years and after any big life change.
- **Insurance.** Term life insurance for the family. Key-person insurance owned by the company, so it has cash to pay an operator during the handover.
- **Bank.** Keep the company account in the company's name with board-approved signatories, at least two people for large payments. Keep personal and company money separate.

## 2. Technical: nothing belongs to one person

- **Owned by the company.** Every account (domain, Google Workspace, GitHub organisation, Cloudflare, Firebase, payment gateway, bank, app stores) belongs to the company, with at least two admins: the founder and a steward or director.
- **Personal accounts.**
  - Google Inactive Account Manager points to the executor.
  - GitHub's account successor setting names the successor.
  - The password manager has emergency access for the executor.
- **Sealed recovery envelope.**
  - SECRETS-RECOVERY.md says how to regain every account. Print it and seal it with the executor or the lawyer.
  - The backup passphrase lives only in the envelope.
- **Domain.** Prepaid several years ahead, with auto-renew on a company card.
- **Weekly encrypted backups.** These already run (tools/backup/RESTORE.md). The yearly succession drill includes a steward restoring one.

## 3. The running system: what happens by itself

Continuity mode is in Admin > Autopilot and the logic is in `worker/lib/continuity.mjs`.

1. Every founder visit to Admin > Autopilot is a check-in.
2. After the set quiet days, the founder gets reminders with a one-tap check-in link.
3. After the grace days, **safe mode** starts:
   - Existing bookings and refunds continue.
   - Creator and partner auto-payouts wait for approval (payout hold).
   - The stewards receive the handover pack, which says what to do in the first 7, 30 and 90 days.
   - The daily summary goes to them too.
4. One founder check-in reverses everything.

The AI staff (Admin > Autopilot) keep daily work going under the same limits as before. Nothing they do needs the founder personally, but anything that needed the founder now needs a director.

### Company memory and the watchdog

- **Decision log and year letter.** Anyone running RoamWise records each important decision in one line (what and why) in Admin > Autopilot. Every April the year's money, decisions and reviews become a letter stored for good in the company records (`chronicle/`). A successor reads these first.
- **Long-range deadlines and hazards.** `worker/lib/horizon.mjs` lists dated deadlines years ahead (data-protection law, encryption changes in 2030 and 2035, the 2038 clock rollover) and the hill hazard calendar. Autopilot announces each one when it is time to prepare.
- **Who watches the watcher.** A daily GitHub job (`autopilot-watch.yml`) asks the Worker when Autopilot last ran and fails, which emails the repository owner, if it has been silent for 48 hours. GitHub pauses scheduled jobs in a repository with no activity for 60 days; the yearly succession drill includes checking that this job is still enabled.

## 4. How it keeps growing without the founder

- The board, advised by the stewards, chooses one of three paths: run it with a hired operator (salary plus profit share, no control), merge with a mission-aligned company, or sell. Selling needs the mission lock's consent, if one was set up.
- The long-view register and Autopilot keep the company current: yearly law and budget reviews, quarterly AI and connector reviews, and seasonal planning.
- Grants, partners and village programmes continue under the company's name. The founder's music and books keep earning for the heirs through the IP clauses in the will.

## 5. Fixed rules no successor may change without the board and the mission holders

- Guest and partner money is never the company's to spend. Refunds go back to the source.
- Collect the least data, never sell it, and delete it on request.
- The money stays in Uttarakhand's villages: partners are paid fairly, and pay is never hidden.
- Honest prices with no hidden fees, and safety before sales.
