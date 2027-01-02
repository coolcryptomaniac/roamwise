/* Emails to people who bought Lauh-Mukut: a thank-you straight after paying, and premiere reminders. Words and timing only; sending is in handlers/cinema.js.
 * These are service emails about a ticket the person bought. Nothing promotional goes in them. */
export const PAGE = 'https://roamwise.co.in/lauhmukut/';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const whenIst = (ms) => new Date(ms).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
const first = (n) => String(n || '').trim().split(/\s+/)[0].slice(0, 30) || 'there';
const calendar = (ms) => { const z = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''); return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Lauh-Mukut premiere') + '&dates=' + z(ms) + '/' + z(ms + 7200000) + '&details=' + encodeURIComponent('Sign in and watch: ' + PAGE); };
/* Which reminder is due now: the day before, a few hours before, or "it is open". Null when none is. */
export function phase(opensMs, nowMs, open) {
  const left = opensMs - nowMs;
  if (left > 30 * 3600000) return null;
  if (left > 4 * 3600000) return 'day';
  if (left > 0) return 'soon';
  return open && left > -3 * 3600000 ? 'now' : null;
}
/* Order field `remind` holds the next reminder. Someone who books late skips what has already passed. */
export const STAGES = { day: ['day'], soon: ['day', 'soon'], now: ['day', 'soon', 'now'] };
export const nextStage = { day: 'soon', soon: 'now', now: 'done' };
function build(subject, name, lines, button) {
  const p = lines.filter(Boolean), sign = ['Mohit Pandey', 'Almora, Uttarakhand'], help = 'Any trouble? Write to films@roamwise.co.in from this email address.';
  return { subject, text: ['Dear ' + name + ',', ...p, button[0] + ': ' + button[1], help, sign.join('\n')].join('\n\n'),
    html: '<p>Dear ' + esc(name) + ',</p>' + p.map((x) => '<p>' + esc(x) + '</p>').join('') + '<p><a href="' + esc(button[1]) + '" style="display:inline-block;background:#e2703a;color:#1a0a04;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:10px">' + esc(button[0]) + '</a></p><p>' + esc(help) + '</p><p>' + sign.map(esc).join('<br>') + '</p>' };
}
export function mailFor(kind, o, opensMs) {
  const n = first(o.name), at = whenIst(opensMs), signIn = 'Sign in with this email address, ' + o.email + '. Your ticket is under "Yours to watch".';
  const paid = 'Order ' + o.orderId + ', ' + o.label + '. Paid: Rs ' + (o.totalPaise / 100) + '. This is a receipt, not a GST invoice; no GST was charged.', rule = 'Start any day within 30 days. Your 48 hours begin when you first press Play.';
  if (kind === 'thanks' && o.gift) return build('Your Lauh-Mukut gift code', n, ['Thank you for giving the film to someone.', 'Gift code: ' + o.giftCode, 'Send them this link. It works once, for one person, within 180 days: ' + PAGE + '#code=' + o.giftCode, 'They sign in, add the ticket and press Play on any day within 30 days.', paid], ['Open the gift', PAGE + '#code=' + o.giftCode]);
  if (kind === 'thanks' && o.preorder && !o.passCode) return build('Thank you. Your Lauh-Mukut ticket is booked', n, [
    'Thank you for booking Lauh-Mukut before it is out. This film was made by one person in Almora, and people like you are the reason the next one can be made.',
    'It opens on ' + at + '. You can watch any day in the 30 days after that. Your 48 hours start only when you press Play.', 'The premiere chat opens half an hour earlier, and your name will carry the "First night" badge.', signIn,
    'We will remind you the day before and again on the day. To save the date in your calendar: ' + calendar(opensMs), paid], ['See your ticket', PAGE]);
  if (kind === 'thanks' && o.passCode) return build('Your Lauh-Mukut ticket is added', n, ['Your code worked and the ticket is on your account now.', signIn, rule, 'Order ' + o.orderId + ', ' + o.label + '.'], ['Watch', PAGE]);
  if (kind === 'thanks') return build('Thank you. Your Lauh-Mukut ticket is ready', n, ['Thank you for supporting a film made by one person in Almora.', signIn, rule, paid], ['Watch now', PAGE]);
  if (kind === 'refund') return build('Your Lauh-Mukut refund is on its way', n, ['We have sent back Rs ' + (o.totalPaise / 100) + ' for order ' + o.orderId + '. It returns to the UPI account or card you paid with. UPI can take up to 5 working days and cards up to 7.', 'The ticket is closed now. You are welcome back any time.'], ['Open the page', PAGE]);
  if (kind === 'day') return build('Lauh-Mukut opens tomorrow', n, ['The premiere is on ' + at + '.', signIn, 'Please sign in once before then, on the phone, laptop or TV you will watch on, so that nothing holds you up on the night. An iPhone needs iOS 17.1 or later.', 'The chat opens half an hour before the film.'], ['Sign in and check', PAGE]);
  if (kind === 'soon') return build('Tonight: the Lauh-Mukut premiere', n, ['The film opens today, ' + at + '. The chat opens half an hour earlier.', signIn, 'Turn the lights down and the sound up. If you are watching with family, connect to the big screen a few minutes early.'], ['Open the page', PAGE]);
  return build('Lauh-Mukut is open. Press play', n, ['The premiere has started and your film is waiting.', signIn, 'Watch tonight or any day in the next 30 days. Your 48 hours begin when you press Play. When you finish, a short review, good or bad, helps others decide.'], ['Watch now', PAGE]);
}
