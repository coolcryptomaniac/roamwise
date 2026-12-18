/* worker/lib/backup-watch.mjs — is the weekly encrypted backup really arriving?
 *
 * The weekly job (.github/workflows/weekly-backup.yml) copies each encrypted backup into the private records bucket
 * under backups/. In late 2026 that job failed three Sundays in a row and nobody was told. Autopilot now lists the
 * folder once a day and says so when there is no backup, when the newest one is late, or when it is suddenly far
 * smaller than the one before (an export that silently lost a collection).
 *
 * It reads object names and sizes only; it never opens a backup. Pure except listBackups, which takes the bucket. */

const NAME = /^backups\/roamwise-backup-(\d{4}-\d{2}-\d{2})\.tgz\.enc$/;
export const MAX_AGE_DAYS = 9;      // one runs every Sunday: a missed run plus two days of grace
export const SHRINK = 0.5;

export function backupWatch(objects, today) {
  const list = (objects || []).map((o) => { const hit = NAME.exec(String((o && o.key) || '')); return hit ? { day: hit[1], size: Number(o.size) || 0 } : null; })
    .filter(Boolean).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  if (!list.length) return { level: 'none', count: 0 };
  const last = list[list.length - 1], prev = list[list.length - 2] || null;
  const ageDays = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(last.day + 'T00:00:00Z')) / 86400000);
  let level = 'ok';
  if (ageDays > MAX_AGE_DAYS) level = 'old';
  else if (last.size <= 0 || (prev && prev.size > 0 && last.size < prev.size * SHRINK)) level = 'shrunk';
  return { level, count: list.length, newest: last.day, ageDays, size: last.size, prevSize: prev ? prev.size : null };
}

export async function listBackups(bucket, { pages = 10 } = {}) {
  const out = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    const r = await bucket.list({ prefix: 'backups/roamwise-backup-', cursor });
    for (const o of (r && r.objects) || []) out.push({ key: o.key, size: o.size });
    if (!r || !r.truncated || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}

export function backupSection(b) {
  if (!b || b.level === 'ok') return null;
  const where = 'Open Actions > Weekly encrypted backup in the repository';
  const items = b.level === 'none'
    ? ['No encrypted backup was found in the private records bucket. ' + where + ' and run it; if it fails, the message names the missing secret.']
    : b.level === 'old'
      ? ['The newest encrypted backup is from ' + b.newest + ' (' + b.ageDays + ' days ago). One should arrive every Sunday. ' + where + ' to see why it stopped.']
      : ['The newest backup (' + b.newest + ') is less than half the size of the one before. ' + where + ' and read that run before trusting it.'];
  return { title: 'Backups', sig: b.level + ':' + (b.newest || ''), urgent: true, daily: b.level !== 'shrunk', items };
}
