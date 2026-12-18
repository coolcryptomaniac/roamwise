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

/* ---------- keeping backups small ----------
 * Three rules keep backups from growing without limit:
 *   1. a fixed number of copies: every weekly backup for 13 weeks, then the first of each month for two years,
 *      then the first of each year for good (retentionPlan);
 *   2. a storage budget: speak up when stored files pass 15% of the free allowance, long before it is full (storageNote);
 *   3. second homes copy only what is new (the weekly workflow), so nothing is uploaded twice.
 * The Worker only lists names and sizes. It never downloads, packs or encrypts anything. */

export const KEEP = Object.freeze({ weeklyDays: 91, monthlyDays: 730, newest: 4, maxDropPerRun: 8 });

export function retentionPlan(objects, today, keep = KEEP) {
  const list = (objects || []).map((o) => { const hit = NAME.exec(String((o && o.key) || '')); return hit ? { key: o.key, day: hit[1] } : null; })
    .filter(Boolean).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const age = (d) => Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 86400000);
  const firstOfMonth = new Set(), firstOfYear = new Set(), seenM = new Set(), seenY = new Set();
  for (const b of list) {   // oldest first, so the first one seen in a month or a year is the one kept
    const mm = b.day.slice(0, 7), yy = b.day.slice(0, 4);
    if (!seenM.has(mm)) { seenM.add(mm); firstOfMonth.add(b.key); }
    if (!seenY.has(yy)) { seenY.add(yy); firstOfYear.add(b.key); }
  }
  const newest = new Set(list.slice(-keep.newest).map((b) => b.key));
  const out = { keep: [], drop: [] };
  for (const b of list) {
    const a = age(b.day);
    const kept = newest.has(b.key) || a <= keep.weeklyDays || (firstOfMonth.has(b.key) && a <= keep.monthlyDays) || firstOfYear.has(b.key);
    (kept ? out.keep : out.drop).push(b.key);
  }
  out.drop = out.drop.slice(0, keep.maxDropPerRun);   // a wrong clock or a bug can never empty the folder in one run
  return out;
}

/* Sum what a bucket holds. Reads names and sizes only, a few pages at most. */
export async function bucketUse(bucket, { pages = 5 } = {}) {
  let bytes = 0, objects = 0, cursor, partial = false;
  for (let i = 0; i < pages; i++) {
    const r = await bucket.list({ cursor, limit: 1000 });
    for (const o of (r && r.objects) || []) { bytes += Number(o.size) || 0; objects++; }
    if (!r || !r.truncated || !r.cursor) return { bytes, objects, partial: false };
    cursor = r.cursor; partial = true;
  }
  return { bytes, objects, partial };
}

export const FREE_BYTES = 10 * 1024 * 1024 * 1024;   // Cloudflare R2 free allowance: 10 GB across all buckets
export const BUDGET_SHARE = 0.15;                     // the founder's rule: automated use stays near 15% of a free allowance
const mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');

export function storageNote(use) {
  if (!use) return null;
  const total = Object.values(use).reduce((s, u) => s + ((u && u.bytes) || 0), 0), share = total / FREE_BYTES;
  if (share < BUDGET_SHARE) return null;
  const parts = Object.entries(use).map(([k, u]) => k + ' ' + mb(u.bytes) + (u.partial ? ' or more' : ''));
  const urgent = share >= 0.7;
  return { title: 'Storage', sig: String(Math.floor(share * 10)), urgent, items: ['Stored files now use ' + mb(total) + ' of the free 10 GB (' + parts.join(', ') + '). ' + (urgent ? 'Past 10 GB storage is charged: clear old files or decide what to move.' : 'Nothing is charged yet. This is the early notice at 15%, so there is time to decide what to keep.')] };
}
