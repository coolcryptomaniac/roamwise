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
