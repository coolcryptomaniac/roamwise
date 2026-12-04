/* worker/lib/availability.mjs — pure calendar logic for instant booking (no I/O; unit-tested)
   - parseIcs(text)          → [{ start, end }] busy ranges (YYYY-MM-DD, end exclusive) from an iCal feed
   - freeRooms(feeds, holds, checkin, checkout)
                             → { state: 'free'|'busy'|'unknown', free, night } — the fewest rooms free on any night
   - buildIcs(holds, name)   → RoamWise's own feed (bookings + dates the owner blocked), imported into every other site
   - holdCounts(hold)        → whether a RoamWise hold takes a room (paid, confirmed, blocked, or a checkout in progress)
   - circumvention(before, after, hold) → true when dates freed by a cancelled RoamWise booking get re-blocked
   Every other booking site (Airbnb, Booking.com, Agoda, Vrbo, Google Calendar, channel managers) exports iCal,
   so one format covers all of them. */

const DAY = 86400000;
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (d) => Date.parse(d + 'T00:00:00Z');

function icsDate(v) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(v || '').trim());
  return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
}

export function parseIcs(text) {
  const src = String(text || '');
  if (!/BEGIN:VCALENDAR/.test(src)) throw new Error('not_ical');
  const lines = src.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);   // unfold continuation lines
  const out = []; let ev = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT') {
      if (ev && ev.start && ev.status !== 'CANCELLED' && ev.transp !== 'TRANSPARENT') {
        let end = ev.end && ev.end > ev.start ? ev.end : ymd(ms(ev.start) + DAY);
        out.push({ start: ev.start, end });
      }
      ev = null; continue;
    }
    if (!ev) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const key = line.slice(0, i).split(';')[0].toUpperCase(), val = line.slice(i + 1);
    if (key === 'DTSTART') ev.start = icsDate(val);
    else if (key === 'DTEND') ev.end = icsDate(val);
    else if (key === 'STATUS') ev.status = val.trim().toUpperCase();
    else if (key === 'TRANSP') ev.transp = val.trim().toUpperCase();
  }
  return out.filter((e) => e.start && e.end);
}

export function nightsBetween(checkin, checkout) {
  const a = ms(checkin), b = ms(checkout), out = [];
  if (!(b > a)) return out;
  for (let t = a; t < b && out.length < 366; t += DAY) out.push(ymd(t));
  return out;
}

/* feeds: [{ units, ok, events:[{start,end}] }]; holds: [{ checkin, checkout, units, status }] (RoamWise's own). */
/* Which RoamWise holds take a room: paid ('held'), confirmed, owner-blocked dates, and a checkout in progress
   ('pending', 15 minutes) so two guests can never pay for the last room at the same time. */
export const PENDING_MINUTES = 15;
export function holdCounts(h, nowMs = Date.now()) {
  if (!h) return false;
  if (h.status === 'pending') return Date.parse(h.expires || 0) > nowMs;
  return ['held', 'confirmed', 'blocked'].includes(h.status);
}

export function freeRooms(feeds, holds, checkin, checkout, exceptId, nowMs = Date.now()) {
  const nights = nightsBetween(checkin, checkout);
  if (!nights.length) return { state: 'unknown', free: 0, reason: 'dates' };
  if (!feeds || !feeds.length) return { state: 'unknown', free: 0, reason: 'no_calendars' };
  if (feeds.some((f) => !f.ok)) return { state: 'unknown', free: 0, reason: 'calendar_unreachable' };
  let min = Infinity, worst = '';
  for (const n of nights) {
    let free = 0;
    for (const f of feeds) {
      const busy = f.events.filter((e) => e.start <= n && e.end > n).length;
      free += Math.max(0, (f.units || 1) - busy);
    }
    /* Holds already exported to the other sites appear in their feeds too, but only after those sites re-sync
       (often hours). Counting active holds here as well closes that window; double-counting can only make
       RoamWise more careful, never overbook. */
    free -= (holds || []).filter((h) => h.id !== exceptId && holdCounts(h, nowMs) && h.checkin <= n && h.checkout > n).reduce((t, h) => t + (h.units || 1), 0);
    if (free < min) { min = free; worst = n; }
  }
  return { state: min > 0 ? 'free' : 'busy', free: Math.max(0, min), night: worst };
}

export function buildIcs(holds, name, nowMs = Date.now()) {
  const stamp = new Date(nowMs).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const d = (s) => s.replace(/-/g, '');
  const esc = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, ' ');
  const ev = (holds || []).filter((h) => ['held', 'confirmed', 'blocked'].includes(h.status)).map((h) => [
    'BEGIN:VEVENT', 'UID:' + h.id + '@roamwise.co.in', 'DTSTAMP:' + stamp,
    'DTSTART;VALUE=DATE:' + d(h.checkin), 'DTEND;VALUE=DATE:' + d(h.checkout),
    'SUMMARY:' + esc((h.status === 'blocked' ? 'Not available' : 'Booked via RoamWise') + ((h.units || 1) > 1 ? ' (' + h.units + ' rooms)' : '')), 'END:VEVENT'].join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RoamWise//Stay calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc('RoamWise · ' + (name || 'stay')), ...ev, 'END:VCALENDAR', ''].join('\r\n');
}

/* A RoamWise booking was cancelled; `before` = rooms free on those nights right after the cancellation,
   `after` = rooms free now on the same nights. Fewer free rooms soon after a host-side cancellation means
   the dates were sold again elsewhere: the classic "cancel with us, book direct" move. */
export function circumvention(before, after) {
  return Number.isFinite(before) && Number.isFinite(after) && after < before;
}

export const DAY_MS = DAY;
