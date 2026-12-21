# Restoring a RoamWise backup

Backups are made every Sunday by **Actions → Weekly encrypted backup** and kept 90 days.

1. Open the latest successful run, download the artifact `roamwise-backup-YYYY-MM-DD`, and unzip it.
2. Decrypt (needs the `BACKUP_PASSPHRASE` you saved offline):
   ```
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in roamwise-backup-YYYY-MM-DD.tgz.enc -out rw.tgz
   tar -xzf rw.tgz
   ```
3. You get `rw-backup/`:
   - `firestore-<collection>.ndjson`: one Firestore REST document per line (`name`, `fields`).
   - `kv-durable.ndjson`: `{key, value}` per line for every KV record that does not expire (wallets, orders, credit, group pots).
   - `MANIFEST.json`: date and document counts.
4. To put data back, ask Claude/ChatGPT to write a one-off restore for the specific collection or keys. Never restore everything blindly over live data.

**Keep the passphrase somewhere safe outside GitHub** (password manager or paper). Without it the backups cannot be opened, by anyone.

## Where the encrypted backups are

- GitHub: Actions → "Weekly encrypted backup" → the run → Artifacts (kept 90 days).
- Cloudflare R2: private bucket `roamwise-records`, folder `backups/` (kept until you delete them). Download one with
  `npx wrangler@4 r2 object get roamwise-records/backups/roamwise-backup-YYYY-MM-DD.tgz.enc --file backup.enc --remote`.
- Decrypt either copy with: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup.enc -out backup.tgz -pass pass:'<BACKUP_PASSPHRASE>'`.
- The D1 database is inside the archive as `d1-roamwise-db.sql`; restore it with `npx wrangler@4 d1 execute roamwise-db --remote --file d1-roamwise-db.sql`.

## How you know the backups are good

- Every weekly run ends with **Prove the backup opens again**: it decrypts the file it just made (into a pipe, nothing
  readable is written) and checks the expected files are inside. A red run means that week's file cannot be trusted.
  Check one by hand with `BACKUP_PASSPHRASE='...' node tools/backup/verify.mjs backup.enc`.
- Autopilot lists `backups/` in the records bucket every day and tells the founder when there is no backup, when the
  newest is more than 9 days old, or when it is under half the size of the one before (`worker/lib/backup-watch.mjs`).

## How backups stay small

Backups are built to run for decades without filling anything up.

| What | How big | How it stays small |
|---|---|---|
| Database backup (Firestore, KV, D1) | Under 1 MB a week in December 2026 | Fixed number of copies in the records bucket: every week for 13 weeks, then the first of each month for two years, then the first of each year for good. GitHub's copy expires by itself after 90 days |
| Site code | About 0.5 GB with history | A git mirror on a second host: git sends only new commits, never the whole site again |
| Uploaded files and record files | Grows slowly | Copied to Google Drive only when new or changed, encrypted, inside a 2 GB budget and 500 MB a week |

- Old database backups are removed by Autopilot (`retentionPlan` in `worker/lib/backup-watch.mjs`), a few per run, only
  while the newest backup is healthy. Set the Worker variable `BACKUP_PRUNE` to `false` to stop all removal.
- Every Monday Autopilot adds up what the two buckets hold and gives an early notice at 15% of the free 10 GB.
- All packing, encrypting and copying runs on GitHub's runners. The Worker only lists names and sizes.

## The two second homes (both stay off until their secrets exist)

**Site code mirror.** Create a *private* project on a second git host, make an access token that can write to it, and
save the full address with the token as the repository secret `MIRROR_GIT_URL`
(form: `https://<user>:<token>@<host>/<user>/<project>.git`). Restore: clone the mirror and push it to a new GitHub repository.

**Google Drive for uploaded and record files.** Save these repository secrets:

- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: Cloudflare → R2 → API tokens → a **read-only** token for `roamwise-media` and `roamwise-records`.
- `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`: Google Cloud console → APIs & Services → enable the Drive API → OAuth client.
  Publish the consent screen to "In production"; a client left in "Testing" stops working after 7 days.
- `GDRIVE_REFRESH_TOKEN`: one sign-in with that client for the scope `drive.file` (the job can then see only the files it creates).

Files land in the Drive folder `RoamWise-second-home`, encrypted with `BACKUP_PASSPHRASE`. Restore with rclone: make a
`drive` remote with the same client, a `crypt` remote over `RoamWise-second-home` with the passphrase and file-name
encryption off, then `rclone copy vault:uploads ./restored`.

Neither job has run yet. Watch the first run of each in Actions → Weekly encrypted backup.
