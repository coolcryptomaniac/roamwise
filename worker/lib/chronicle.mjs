/* RoamWise chronicle: the company's long memory (founder ask, 18 Dec 2026: built to last 50 years).
 *
 * People and AI models change; a company that forgets why it decided things repeats its mistakes. Two plain records:
 *   decisions   one-line notes the founder (or a steward) records as they happen: what was decided and why
 *   year letter each April, the financial year just ended in one page: money, best and worst months, what was
 *               decided, what was reviewed, what comes next. Kept for good in R2 as plain JSON and text.
 * Pure: no storage or network here (handlers/autopilot.js stores and mails). Dates are India time, money is rupees. */

export const fyLabel = (fyStart) => 'FY' + fyStart + '-' + String(fyStart + 1).slice(2);
export function fyMonths(fyStart) {
  return Array.from({ length: 12 }, (_, i) => { const m = ((3 + i) % 12) + 1; return (m >= 4 ? fyStart : fyStart + 1) + '-' + String(m).padStart(2, '0'); });
}

/* A decision note: one or two plain sentences. Strips markup and control characters; never holds secrets (the admin
 * page says so) and is never mailed outside the company. */
export function cleanDecision(text) {
  return String(text == null ? '' : text).replace(/[<>\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
}
export const MAX_DECISIONS = 300;   // per financial year
export function addDecision(list, text, atIso, by = 'founder') {
  const t = cleanDecision(text);
  if (t.length < 8) return { ok: false, error: 'too_short', list: list || [] };
  const next = [...(list || []), { at: atIso, by: by === 'steward' ? 'steward' : 'founder', text: t }];
  return { ok: true, list: next.slice(-MAX_DECISIONS) };
}

/* pnls: closed monthly P&Ls (any order, any months; only this FY's are used). decisions: this FY's notes.
 * reviewed: { registerId: 'YYYY-MM-DD' }. people: { joined, alumni } counts for the year, if known. */
export function yearInReview({ fyStart, pnls = [], decisions = [], reviewed = {}, people = null } = {}) {
  const months = fyMonths(fyStart), mine = (pnls || []).filter((p) => p && months.includes(p.month)).sort((a, b) => a.month.localeCompare(b.month));
  const sum = (k) => mine.reduce((a, p) => a + (Number(p[k]) || 0), 0);
  const byStream = {};
  for (const p of mine) for (const [k, v] of Object.entries(p.byStream || {})) byStream[k] = (byStream[k] || 0) + (Number(v) || 0);
  const ranked = mine.slice().sort((a, b) => (Number(b.revenue) || 0) - (Number(a.revenue) || 0));
  const from = fyStart + '-04-01', to = (fyStart + 1) + '-03-31';
  return {
    fy: fyLabel(fyStart), fyStart, monthsClosed: mine.length, missingMonths: months.filter((m) => !mine.some((p) => p.month === m)),
    revenue: sum('revenue'), costOfSales: sum('costOfSales'), grossProfit: sum('grossProfit'), operating: sum('operating'), netProfit: sum('netProfit'), gstCollected: sum('gstCollected'),
    byStream, best: ranked[0] ? { month: ranked[0].month, revenue: Number(ranked[0].revenue) || 0 } : null,
    worst: ranked.length > 1 ? { month: ranked[ranked.length - 1].month, revenue: Number(ranked[ranked.length - 1].revenue) || 0 } : null,
    profitableMonths: mine.filter((p) => Number(p.netProfit) > 0).length,
    decisions: (decisions || []).slice(-MAX_DECISIONS),
    reviewedThisYear: Object.entries(reviewed || {}).filter(([, d]) => d >= from && d <= to).map(([id]) => id).sort(),
    people,
  };
}

export function yearLetter(r, { eventsNext = [], milestonesNext = [] } = {}) {
  const rs = (n) => (n < 0 ? '-Rs ' : 'Rs ') + Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-IN');
  const L = ['RoamWise year in review: ' + r.fy, '',
    'MONEY (' + r.monthsClosed + ' of 12 months closed)',
    'Revenue (after GST): ' + rs(r.revenue),
    ...Object.entries(r.byStream).sort((a, b) => b[1] - a[1]).map(([k, v]) => '  ' + k.replace(/_/g, ' ') + ': ' + rs(v)),
    'Gross profit: ' + rs(r.grossProfit), 'Running costs: ' + rs(r.operating),
    'NET ' + (r.netProfit >= 0 ? 'PROFIT' : 'LOSS') + ': ' + rs(r.netProfit) + ' (' + r.profitableMonths + ' profitable month(s))'];
  if (r.best) L.push('Best month: ' + r.best.month + ' (' + rs(r.best.revenue) + ')' + (r.worst ? '; quietest: ' + r.worst.month + ' (' + rs(r.worst.revenue) + ')' : ''));
  if (r.missingMonths.length) L.push('Months with no closed books: ' + r.missingMonths.join(', ') + '.');
  if (r.people) L.push('', 'PEOPLE', 'Joined: ' + (r.people.joined || 0) + '; completed and now alumni: ' + (r.people.alumni || 0) + '.');
  L.push('', 'DECISIONS RECORDED (' + r.decisions.length + ')', ...(r.decisions.length ? r.decisions.map((d) => '- ' + String(d.at).slice(0, 10) + ': ' + d.text) : ['- None recorded. Record decisions in Admin > Autopilot so the next year, and the next person, knows why.']));
  L.push('', 'LONG-VIEW REVIEWS DONE (' + r.reviewedThisYear.length + ')', r.reviewedThisYear.length ? r.reviewedThisYear.join(', ') : 'None marked reviewed.');
  if (eventsNext.length || milestonesNext.length) L.push('', 'COMING UP', ...eventsNext.map((e) => '- ' + e.start + ': ' + e.title), ...milestonesNext.map((m) => '- ' + m.on + ': ' + m.title));
  L.push('', 'This letter is kept for good in the company records (chronicle/' + r.fy + ').');
  return L.join('\n');
}
