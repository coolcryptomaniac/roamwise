#!/usr/bin/env bash
# tools/backup/offsite.sh — a second home for RoamWise's files, outside Cloudflare (run by weekly-backup.yml).
#
# Copies uploaded files (the media bucket) and record files (the records bucket) to a Google Drive folder.
# Built so it can run for decades without growing out of control:
#   - only what is new or changed is copied; nothing is uploaded twice;
#   - files are encrypted before they leave the runner (same passphrase as the weekly backup), so the Drive folder
#     holds nothing readable, by a person or by an assistant;
#   - a size budget: once the folder passes OFFSITE_BUDGET_BYTES the copy stops and says so, instead of filling Drive;
#   - a limit per run (OFFSITE_MAX_PER_RUN): a sudden flood of files is spread over several weeks;
#   - nothing is ever deleted from the copy, so a mistake at the source cannot erase it.
# Re-creatable caches and the weekly backup files themselves are left out.
#
# Needs: R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, CLOUDFLARE_ACCOUNT_ID, GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET,
#        GDRIVE_REFRESH_TOKEN, BACKUP_PASSPHRASE. Prints counts and sizes only.
set -euo pipefail

: "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}" "${CLOUDFLARE_ACCOUNT_ID:?}"
: "${GDRIVE_CLIENT_ID:?}" "${GDRIVE_CLIENT_SECRET:?}" "${GDRIVE_REFRESH_TOKEN:?}" "${BACKUP_PASSPHRASE:?}"

BUDGET_BYTES="${OFFSITE_BUDGET_BYTES:-2147483648}"   # 2 GB: about 15% of Google's free 15 GB
MAX_PER_RUN="${OFFSITE_MAX_PER_RUN:-500M}"
FOLDER="${OFFSITE_FOLDER:-RoamWise-second-home}"

export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_R2_ENDPOINT="https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com"

export RCLONE_CONFIG_GDRIVE_TYPE=drive
export RCLONE_CONFIG_GDRIVE_SCOPE=drive.file          # this job can see only the files it created, nothing else in Drive
export RCLONE_CONFIG_GDRIVE_CLIENT_ID="$GDRIVE_CLIENT_ID"
export RCLONE_CONFIG_GDRIVE_CLIENT_SECRET="$GDRIVE_CLIENT_SECRET"
export RCLONE_CONFIG_GDRIVE_TOKEN="{\"access_token\":\"\",\"token_type\":\"Bearer\",\"refresh_token\":\"${GDRIVE_REFRESH_TOKEN}\",\"expiry\":\"2000-01-01T00:00:00Z\"}"

export RCLONE_CONFIG_VAULT_TYPE=crypt
export RCLONE_CONFIG_VAULT_REMOTE="gdrive:${FOLDER}"
export RCLONE_CONFIG_VAULT_FILENAME_ENCRYPTION=off
export RCLONE_CONFIG_VAULT_DIRECTORY_NAME_ENCRYPTION=false
RCLONE_CONFIG_VAULT_PASSWORD="$(printf '%s' "$BACKUP_PASSPHRASE" | rclone obscure -)"
export RCLONE_CONFIG_VAULT_PASSWORD

used="$(rclone size "gdrive:${FOLDER}" --json 2>/dev/null | sed -n 's/.*"bytes":\([0-9][0-9]*\).*/\1/p' || true)"
used="${used:-0}"
echo "Second home holds $((used / 1048576)) MB of a $((BUDGET_BYTES / 1048576)) MB budget."
if [ "$used" -ge "$BUDGET_BYTES" ]; then
  echo "::warning::The second home is at its size budget ($((BUDGET_BYTES / 1048576)) MB), so nothing was copied this week. Decide what to clear or raise OFFSITE_BUDGET_BYTES."
  exit 0
fi

copy() {   # copy <source> <folder> [extra rclone flags]
  local src="$1" dst="$2" rc=0
  shift 2
  rclone copy "$src" "vault:${dst}" --max-transfer "$MAX_PER_RUN" --cutoff-mode soft --transfers 2 --checkers 4 \
    --stats-one-line --stats 30s --log-level NOTICE "$@" || rc=$?
  if [ "$rc" -eq 8 ]; then echo "::notice::${dst}: reached this week's limit (${MAX_PER_RUN}); the rest follows next week."; return 0; fi
  return "$rc"
}

# Uploaded files: designs and inbox art. The 'sarvam-editorial' folder is a cache that can be made again.
copy "r2:roamwise-media" uploads --exclude "sarvam-editorial/**"
# Record files: small JSON. The weekly backups already have their own copies, and big files do not belong here.
copy "r2:roamwise-records" records --exclude "backups/**" --max-size 5M

after="$(rclone size "gdrive:${FOLDER}" --json 2>/dev/null | sed -n 's/.*"bytes":\([0-9][0-9]*\).*/\1/p' || true)"
echo "Done. Second home now holds $(( ${after:-0} / 1048576 )) MB."
