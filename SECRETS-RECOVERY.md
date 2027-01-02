# Secrets recovery guide

Every secret RoamWise uses, where it lives, and how to get it back if it is lost.
**This file lists names only. Never put a secret value in this repository: it is public.**

Secrets live in three places, and **none of them can be read back once saved**: you can only replace them.
- **Cloudflare Worker secrets**: Cloudflare dashboard → Workers & Pages → `roamwise-api` → Settings → Variables and Secrets, or `wrangler secret put NAME` from `worker/`.
- **GitHub Actions secrets**: repo → Settings → Secrets and variables → Actions (this repo, and `Roamwiseapkaabbuild` for the Android build).
- **Google Apps Script properties**: only for the Gmail relay.

So the real backup is **your password manager** (Bitwarden's free plan is enough). Keep a folder "RoamWise secrets" holding every value in sections A and B below, plus the 2FA recovery codes of the accounts in section D. Print the section A values on paper as well, and keep the paper at home.

`tests/secrets-inventory.test.mjs` fails if code starts using a secret that is not listed here, so this guide stays complete.

## A. Cannot be recreated: lose these and something is lost for good

| Secret | Where | If lost |
|---|---|---|
| `BACKUP_PASSPHRASE` | GitHub Actions (this repo) | Every backup made with it stays encrypted forever. Set a new one at once so new backups work, but old backups are gone. **Keep it on paper too.** |
| `KEYSTORE_B64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` | GitHub Actions (`Roamwiseapkaabbuild`) | This is the Android upload key. With Play App Signing (Play Console → Test and release → App integrity), Google can reset it: request an upload key reset there, then make a new keystore and set these three secrets. Without Play App Signing, the app could never be updated again. Keep the `rw.keystore` file and its password in the password manager **and** on an offline USB drive. |

## B. Can be recreated, but old links or records stop working

| Secret | Where | What a new value breaks | How to recreate |
|---|---|---|---|
| `WALLET_LINK_SECRET` | Worker | Partner MOU signing links, wallet and Qikink retry links already emailed | Any long random string (`openssl rand -hex 32`). Resend open MOU links afterwards. |
| `MUSIC_LINK_SECRET` | Worker | Streaming and download links already issued | Random string |
| `EMAIL_UNSUB_SECRET` | Worker | Unsubscribe links in emails already sent | Random string |
| `BOT_HASH_SALT` | Worker | Links between existing chat-bot users and their saved records | Random string |
| `AMOR_RATES_KEY` | Worker (created by `deploy-worker.yml`) | The sealed Amor rate book cannot be opened | Let the workflow create a new key pair, then re-seal from the Drive rate book: `node tools/amor-rates-seal.mjs` |
| `GMAIL_RELAY_SECRET` | Worker + Apps Script property | Worker emails until both sides match | Random string; set the same value in the Apps Script project |
| `TELEGRAM_WEBHOOK_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Worker | Bot webhooks until re-registered | Random string, then register the webhook again |
| `TUSK_REPORT_TOKEN`, `LEADS_TOKEN`, `AGENTMAIL_ADMIN_TOKEN`, `REFRESH_TOKEN`, `CRM_INGEST_TOKEN` | Worker and/or Actions | Whatever calls the protected endpoint until updated | Random string; update both sides |

## C. Re-issue from the provider (log in, create a new key, paste it in, revoke the old one)

| Secret(s) | Provider page |
|---|---|
| `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` | Cashfree Payments → Developers → API keys |
| `CF_PAYOUT_CLIENT_ID`, `CF_PAYOUT_CLIENT_SECRET`, `CF_PAYOUT_PUBLIC_KEY` | Cashfree Payouts → Developers |
| `QIKINK_CLIENT_ID`, `QIKINK_CLIENT_SECRET`, `QIKINK_LIVE_CLIENT_SECRET`, `QIKINK_SANDBOX_CLIENT_SECRET` | Qikink dashboard → API |
| `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `ROAMWISE_SHEETS_SERVICE_ACCOUNT_JSON` | Google Cloud console (project `roamwisepro`) → IAM → Service accounts → Keys → Add key (JSON); delete the old key |
| `GOOGLE_SERVICES_JSON_B64` (Android build) | Firebase console → Project settings → Android app → download `google-services.json`, then base64 it |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`, `CF_AI_TOKEN` | Cloudflare → My Profile → API Tokens (the account ID is on the dashboard sidebar) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (weekly second-home copy only) | Cloudflare → R2 → API tokens → a new read-only token for `roamwise-media` and `roamwise-records` |
| `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN` (weekly second-home copy only) | Google Cloud console → APIs & Services → Credentials, then one new sign-in for the refresh token (steps in `tools/backup/RESTORE.md`). Losing them loses no data: make new ones |
| `MIRROR_GIT_URL` (site code mirror) | The second git host → the mirror project → a new access token; the secret is the project address with the token in it |
| `TURNSTILE_SECRET`, `TURNSTILE_SITE_KEY`, `CAPTCHA_SECRET` | Cloudflare → Turnstile |
| `BREVO_API_KEY` | Brevo → SMTP & API |
| `RESEND_API_KEY` | Resend → API Keys |
| `MAIL_USERNAME`, `MAIL_APP_PASSWORD`, `SMTP_PASS`, `TO_EMAIL`, `ALERT_TEAM_EMAILS` | Google account → Security → App passwords (addresses are just your own emails) |
| `BANK_MAIL_USERNAME`, `BANK_MAIL_APP_PASSWORD`, `HDFC_ACCOUNT_LAST4` | Capital sync (capital-sync.yml) reads HDFC InstaAlerts from the founder's personal Gmail, read-only. Google account → Security → App passwords; last 4 = the RoamWise HDFC current account. Revoke the app password to stop it at once |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API keys |
| `OPENAI_API_KEY`, `OPENAI_APPS_CHALLENGE_TOKEN` | platform.openai.com → API keys; the Apps challenge token comes from the OpenAI apps submission page |
| `GROQ_API_KEY` | console.groq.com → API keys |
| `SARVAM_API_KEY`, `SARVAM_TTS_KEY`, `SARVAM_STARTUP_KEY` | Sarvam AI dashboard |
| `BRAVE_SEARCH_API_KEY` | Brave Search API dashboard |
| `FIRECRAWL_API_KEY` | firecrawl.dev → API keys |
| `TOMTOM_KEY` | TomTom developer portal |
| `VDOCIPHER_API_SECRET` | VdoCipher dashboard > Config > API Keys. Optional: hardware DRM for big-screen film shows, not bought yet (see `lauhmukut/LAUNCH.md`) |
| `TICKETMASTER_KEY` | Ticketmaster developer portal |
| `MAPILLARY_TOKEN` | Optional. Free client token from mapillary.com/dashboard/developers (register an app). Enables street-level village photos in the Village atlas workflow. |
| `MAPPLS_API_KEY` | Mappls World console (developers.mappls.world/console) → project Roamwise → Keys and usage → Secret key (msk_). Worker secret (road times, creator briefs) and GitHub secret. Free plan: 60/min, 50,000/month. |
| `YT_API_KEY` | Google Cloud console → APIs & Services → Credentials |
| `TELEGRAM_BOT_TOKEN` | Telegram @BotFather → /token |
| `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `IG_GRAPH_TOKEN` | Meta for Developers → your app → WhatsApp / Instagram Graph |
| `AGENTMAIL_API_KEY` | AgentMail dashboard |
| `GITHUB_TOKEN` | Created by GitHub Actions automatically; nothing to keep |

## D. The accounts that control everything: protect these above all

Losing one of these is worse than losing any single key. For each one: turn on 2-step verification, save the recovery codes in the password manager **and** on paper, and add a recovery phone and email you will still have in 10 years.

1. **Google account founder@roamwise.co.in**: Gmail, Firebase and Google Cloud (`roamwisepro`), Play Console, Drive (rate book, legal vault).
2. **GitHub `coolcryptomaniac`**: both repos and all Actions secrets.
3. **Cloudflare**: the Worker, KV, R2 media and Turnstile.
4. **Domain registrar (GoDaddy) for roamwise.co.in**: DNS and email authentication. Keep auto-renew on.
5. **Cashfree** and **Qikink**: money in and orders out.

Keep the Play Console developer account and the Google Workspace admin under the same protected Google account, or a second admin you trust.

## E. If a secret leaks (rather than being lost)

Replace it at the provider first (section C), then update the Worker or Actions secret, then revoke the old key.
For section B secrets, change the value and resend any links people still need. Check `/admin` audit logs and the provider's
recent activity for misuse. GitGuardian alerts on any secret pushed to this repo; if that happens, rotate the key
straight away, even if the commit is deleted.
