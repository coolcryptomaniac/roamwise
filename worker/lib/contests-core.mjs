/* worker/lib/contests-core.mjs — monthly RoamWise contests: rules only (no I/O; unit-tested).

   Four contests run every calendar month (India time) and roll over by themselves:
     referral-race   most friends whose first paid stay or shop order became final through your referral link (from referrals.js)
     best-itinerary  best trip plan made with RoamWise, chosen by public votes
     village-story   best photo/reel/story of an Uttarakhand village, chosen by public votes
     creator-reel    best reel or video featuring a RoamWise stay, chosen by public votes

   Prizes are RoamWise coins only: credit for stays and the shop (wallet.js, valid COIN_VALID_DAYS), never cash,
   never transferable. Every prize is below Rs 10,000, one prize per person per contest, and the whole month
   stays inside CONTEST_MONTHLY_CAP. Winners are decided by counts and votes (skill / merit), never by chance. */

export const MAX_PRIZE = 9999;
/* Return on rewards: the month's prizes are paid from what the month earned. At most PRIZE_SHARE_DEFAULT of RoamWise's
   own margin on that month's bookings goes back as prizes, so every rupee of prizes follows at least five earned.
   Prizes are also coins, which cover at most 10% of a later paid booking (wallet-core COIN_CAP_PCT). */
export const PRIZE_SHARE_DEFAULT = 0.2;
export const PRIZE_SHARE_MAX = 0.3;
export const MIN_SCALED_PRIZE = 50;
export const CONTEST_CAP_DEFAULT = 20000;
export const MIN_VOTES_TO_WIN = 3;
export const VOTES_PER_CONTEST = 3;

const RW = ['roamwise.co.in', 'www.roamwise.co.in'];
const SOCIAL = ['instagram.com', 'www.instagram.com', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'facebook.com', 'www.facebook.com'];

export const CONTESTS = Object.freeze([
  { id: 'referral-race', kind: 'referral', title: 'Referral race', short: 'Bring friends who travel or shop',
    how: 'Share your invite link. Each friend whose first paid stay or shop order is complete counts. Most friends this month wins.',
    prizes: [3000, 1500, 750], minScore: 1 },
  { id: 'best-itinerary', kind: 'vote', title: 'Best itinerary challenge', short: 'Plan the trip everyone wants',
    how: 'Plan a trip with RoamWise, share it, and post the link here. The plan with the most votes this month wins.',
    hosts: RW, linkHint: 'Your shared RoamWise trip link (roamwise.co.in/…)', prizes: [2500, 1000, 500] },
  { id: 'village-story', kind: 'vote', title: 'Village story contest', short: 'Show us a Himalayan village',
    how: 'Post a photo, reel or story of an Uttarakhand village on Instagram, YouTube or Facebook and share the link. Most votes wins.',
    hosts: [...SOCIAL, ...RW], linkHint: 'Link to your post or reel', prizes: [2000, 1000, 500] },
  { id: 'creator-reel', kind: 'vote', title: 'Creator reel challenge', short: 'Film a RoamWise stay',
    how: 'Make a reel or video at any stay listed on RoamWise, tag @roamwise, and share the link. Most votes wins.',
    hosts: SOCIAL, linkHint: 'Link to your reel or video', prizes: [3000, 1500, 750] },
]);
export const contestById = (id) => CONTESTS.find((c) => c.id === id) || null;

/* Every prize must stay a coin prize below Rs 10,000, and a full month must fit the cap. */
export function checkPrizeRules(list = CONTESTS, cap = CONTEST_CAP_DEFAULT) {
  const problems = [];
  let total = 0;
  for (const c of list) for (const p of c.prizes) { if (!(Number.isInteger(p) && p > 0 && p <= MAX_PRIZE)) problems.push(c.id + ': prize ' + p); total += p; }
  if (total > cap) problems.push('month total ' + total + ' over cap ' + cap);
  return { ok: !problems.length, problems, total };
}

export function prizeShare(v) { const n = Number(v); return n > 0 ? Math.min(n, PRIZE_SHARE_MAX) : PRIZE_SHARE_DEFAULT; }
export const fullPrizeTotal = (list = CONTESTS) => list.reduce((t, c) => t + c.prizes.reduce((a, b) => a + b, 0), 0);
/* Pool for a month: the smaller of the cap and share × margin. */
export function prizePool(margin, cap, share = PRIZE_SHARE_DEFAULT) { return Math.max(0, Math.min(Number(cap) || 0, Math.floor((Number(margin) || 0) * share))); }
/* Every prize shrinks by the same factor when the pool is smaller than the full prize list (rounded down to Rs 10;
   anything under MIN_SCALED_PRIZE is not paid). Returns contests with the prizes that will actually be paid. */
export function scaledContests(pool, list = CONTESTS) {
  const f = Math.min(1, pool / (fullPrizeTotal(list) || 1));
  return list.map((c) => ({ ...c, prizes: c.prizes.map((p) => Math.floor(p * f / 10) * 10).filter((p) => p >= MIN_SCALED_PRIZE) }));
}

/* India-time calendar month, e.g. '2026-12'. */
export function period(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(new Date(ms)); }
export function previousPeriod(p) { const [y, m] = p.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); }
export function periodEndsAt(p) { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - 5.5 * 3600000).toISOString(); }

/* Shown publicly: first name and initial only. */
export function publicName(name, email) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length) return (parts[0].slice(0, 20) + (parts[1] ? ' ' + parts[1][0].toUpperCase() + '.' : '')).replace(/[<>&"]/g, '');
  const local = String(email || '').split('@')[0].replace(/[^a-zA-Z]/g, '');
  return local ? local[0].toUpperCase() + local.slice(1, 3) + '…' : 'Traveller';
}

/* Entry check: real link on the contest's allowed sites, clean short text, nothing that moves people off-platform. */
export function checkEntry(c, b) {
  if (!c || c.kind !== 'vote') return { error: 'This contest does not take entries; it counts referrals by itself.' };
  const title = String(b.title || '').replace(/\s+/g, ' ').trim(), caption = String(b.caption || '').replace(/\s+/g, ' ').trim();
  let url;
  try { url = new URL(String(b.link || '').trim()); } catch (_) { return { error: 'Paste the full link, starting with https://' }; }
  if (url.protocol !== 'https:' || !c.hosts.includes(url.hostname.toLowerCase())) return { error: 'For this contest the link must be on ' + [...new Set(c.hosts.map((h) => h.replace(/^(www|m)\./, '')))].join(', ') + '.' };
  if (title.length < 4 || title.length > 80) return { error: 'Give your entry a title of 4 to 80 characters.' };
  if (caption.length > 300) return { error: 'Keep the description under 300 characters.' };
  const text = title + ' ' + caption;
  if (/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/.test(text) || /[\w.+-]+@[\w-]+\.\w+/.test(text) || /https?:\/\/|www\./i.test(text)) return { error: 'Please leave phone numbers, emails and links out of the title and description.' };
  return { entry: { title: title.replace(/[<>]/g, ''), caption: caption.replace(/[<>]/g, ''), link: url.href.slice(0, 400) } };
}

/* Vote check: verified voters, not your own entry, one vote per entry, a few votes per contest each month. */
export function checkVote({ voterUid, entry, myVotes }) {
  if (!entry || entry.status !== 'live') return { error: 'This entry is not open for votes.' };
  if (entry.uid === voterUid) return { error: 'You cannot vote for your own entry.' };
  const mine = myVotes || [];
  if (mine.includes(entry.id)) return { error: 'You already voted for this entry.' };
  if (mine.length >= VOTES_PER_CONTEST) return { error: 'You have used your ' + VOTES_PER_CONTEST + ' votes for this contest this month.' };
  return { ok: true };
}

/* Winners: highest score first, ties go to the earlier entry; vote contests need MIN_VOTES_TO_WIN;
   one prize per person; stops when the month's budget is used up. */
export function pickWinners(c, rows, budgetLeft) {
  const min = c.kind === 'vote' ? MIN_VOTES_TO_WIN : (c.minScore || 1);
  const sorted = rows.filter((r) => r.score >= min && r.email).sort((a, b) => b.score - a.score || String(a.at).localeCompare(String(b.at)));
  const out = [], seen = new Set();
  let left = budgetLeft;
  for (const r of sorted) {
    if (out.length >= c.prizes.length) break;
    if (seen.has(r.uid || r.email)) continue;
    const coins = Math.min(c.prizes[out.length], MAX_PRIZE);
    if (coins > left) break;
    seen.add(r.uid || r.email); left -= coins;
    out.push({ rank: out.length + 1, uid: r.uid || null, email: r.email, name: r.name, entryId: r.entryId || null, title: r.title || null, score: r.score, coins });
  }
  return out;
}

/* Referral race score per referrer for a month, from refclaim records the referral job marked 'rewarded'. */
export function referralScores(claims, p) {
  const m = new Map();
  for (const c of claims || []) {
    if (!c || c.status !== 'rewarded' || !c.referrer || !c.decidedAt || period(Date.parse(c.decidedAt)) !== p) continue;
    const e = String(c.referrer).toLowerCase();
    const r = m.get(e) || { email: e, name: '', score: 0, at: c.decidedAt };
    r.score += 1; if (c.decidedAt < r.at) r.at = c.decidedAt;
    m.set(e, r);
  }
  return [...m.values()];
}

/* AI moderation prompt for vote entries (Workers AI free allowance; cached; never blocks when unavailable). */
export function aiEntryPrompt(c, e) {
  return [
    { role: 'system', content: 'You moderate entries to a travel contest in India. Reply with JSON only: {"ok":true} or {"ok":false,"reason":"<short reason>"}. Reject ONLY clear problems: hateful, sexual or violent content, spam or advertising unrelated to travel, or text that asks people to pay or contact someone off the platform. Short or simple travel entries are fine.' },
    { role: 'user', content: JSON.stringify({ contest: c.title, title: e.title, description: e.caption, link: e.link }) },
  ];
}
