# Creator growth and content operations

Phase 1: first 100 distinct verified creator accounts; not 100 contact records or follower counts. Strategic target: 1,000+ only after a documented scale-readiness review. Ordinary free applications remain open; eligible applicants beyond the initial activation capacity remain in review/waitlist per the private approval workflow, not auto-awarded rewards.
No new security authority, payout, membership, or credit is granted by the public launch kit. It links to the existing application, Studio, matching and Creator Circle. The `inviteChannel` field is a self-reported, allowlisted acquisition hint; retain the existing CRM source and consent checks. It must never drive rewards or count as proof.

## Funnel
Report weekly cumulative and cohort counts with actual observation date and denominators:
- Consent applications: unique normalized email + deduped profile; separate test and duplicate records; channel self-reported.
- Email-confirmed identities: unique existing creatorAccounts uids matched to applications.
- Verified creator: approved ownership evidence and human review, using the private verification workflow when available (#1191); email alone is not ownership. Before that workflow is deployed, mark the count unavailable, not zero.
- Activated creator: approved referral activation and admin ledger, not applicant claims.
- First content: distinct activated creators with a submitted public URL; accepted content only from admin reviews.
- Active 30-day creators: distinct activated creators with accepted content or verified attributable completed sales within the window.
- Circle: city seats accepted, eligible monthly deliverables, verified qualifying shop orders, issued shop-only credits, expiry.
- Business: completed stay introductions, fulfilled shop sales, creator retention, optional Pro eligibility and purchases (distinct from trust and Featuring). No public customer data or guessed follower counts.

Weekly review: consent → identity → ownership → activation → accepted first post. Keep stage conversion and median days to review; use lower conversions to prioritize friction fixes. Public metrics (followers, likes, comments, frequency) require a public official profile, timestamp and sample size, otherwise unknown. Never penalize creators with unavailable metrics automatically. No payout or ranking based on claimed numbers.

## Pilot and capacity
Hypothetical planning only: 100 consented, distinct applications/week × 50% verified/activated = 50/week, so the initial pilot would take two weeks from zero, or four weeks at 25%; these are not forecasts. After the initial 100, report scale-readiness instead of expanding activation automatically. Review capacity must match volume; stop increasing acquisition if pending verified identity/content queue exceeds reviewer capacity. Initially prioritize Uttarakhand, Himachal and Goa, then expand by measured conversion, not unsolicited bulk messaging. Share application through opt-in communities, creator bio/story links, property welcome materials and voluntary peer referrals without cash rewards. Compare fixed acquisition channels after minimum cohort size; no individual applicant tracking in invite URLs.

### Phase 1 exit review (proposed targets, not live policy)
- Verified profile completeness: ≥90% of 100 activated accounts with matched verified email, ownership proof and usable public profile; no unresolved duplicate or fraudulent identities. Count missing evidence explicitly.
- Content operations: median review ≤2 business days and ≥90% reviewed within 5 business days, measured from submission to actual human review across all eligible queued work; report pending backlog and sample sizes.
- Match quality: seek ≥30% mutually accepted creator–property invitations out of eligible introductions with both parties able to respond; count nonresponse separately and report numbers plus geography. No match counted on recommendation alone.
- Unit economics: report actual fulfilled booking/shop contribution (net revenue less creator credit/commission liability, discounts, fulfilment, provider fees, refunds and operating review time), customer/partner conversions and outstanding liabilities. Aim for nonnegative contribution over a complete 30-day cohort before expanding. No claim from clicks or gross sales alone; mark gaps unavailable; flag small samples.
- Review capacity, safety, opt-outs and fraud: resolve high-risk exceptions, preserve human decision gates, show no outstanding unfunded payout obligation or unapproved incentives.
- Founder review of a full 30-day cohort and clear evidence across the metrics is required before raising the initial activation cap toward 1,000. Targets can be reviewed, not quietly relaxed. Free applications can continue; no added payout, pricing or entitlement rules here.

Content checklist: person owns or has permission to use footage and music; public link available; content relevant to travel; collaboration clearly disclosed; @roamwise_ai mention relevant; no fake reviews/invented claims; correct price/availability if mentioned; content quality and rights approved by a reviewer. Missing evidence remains in review. Creator retains rights, separate Circle repost consent follows existing terms; obtain permission for other uses. Studio Content Vault remains the submission record; admin ledger remains the review record. No new collection, automated approval, payment call or scraping integration.

## Deployment
Independent from drafts #1190 and #1191. Review those alongside this launch kit before merging; no production deployment in this change. Manually test public application, channel invite, copy fallback, same-email verification, review queue and access boundaries in staging with test identities. Do not submit real applications in production just to test.
