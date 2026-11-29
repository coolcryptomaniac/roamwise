/* me/me.js — "My RoamWise": one personal page for every kind of RoamWise person.
   Scale design (millions → billions of people, near-zero running cost):
   - the page is static and served from the CDN; nothing is rendered per user on a server;
   - a visit costs a handful of point reads keyed by the person's own uid (users/, staff/,
     partners/, admins/ — all self-readable under firestore.rules) plus one Worker call that
     reads meIndex/{uid} and only that person's onboarding records. No queries, no lists,
     no fan-out, so cost and speed stay flat however many people join.
   It links to each role's existing dedicated tool instead of copying it (no duplication). */
import { ROLES } from '../onboard/roles.mjs';
import { $, esc, api, onUser, googleSignIn, emailSignIn, resetPassword, signOut, initAuth, STAGE_TEXT } from '../onboard/client.js';

const tell = (t, bad) => { $('msg').className = 'ob-msg ' + (bad ? 'bad' : 'ok'); $('msg').textContent = t; };
const card = (c) => '<a class="me-card" href="' + esc(c.href) + '"><i aria-hidden="true">' + c.icon + '</i><b>' + esc(c.title) + '</b><small>' + esc(c.text) + '</small><em>' + esc(c.cta || 'Open') + ' →</em></a>';

async function selfDoc(path) {
  try { const d = await firebase.firestore().doc(path).get(); return d.exists ? d.data() : null; } catch (_) { return null; }
}

async function load(u) {
  tell('Loading your page…');
  const [user, staff, partner, admin, onb] = await Promise.all([
    selfDoc('users/' + u.uid), selfDoc('staff/' + u.uid), selfDoc('partners/' + u.uid), selfDoc('admins/' + u.uid), api('onboard/status'),
  ]);
  const roles = [];
  const apps = (onb.ok && onb.data.applications) || [];
  for (const a of apps) {
    const R = ROLES[a.role] || {};
    roles.push({ icon: R.icon || '✦', title: R.label || a.role, text: (STAGE_TEXT[a.stage] || a.stage) + (a.badge === 'verified' ? ' · Verified' : '') + ' · MOU ' + ((a.mou && a.mou.id) || ''), href: '/onboard/status/#' + a.role, cta: 'Manage' });
    if (a.role === 'creator') roles.push({ icon: '🤝', title: 'Creator matches', text: 'Briefs and properties that fit you.', href: '/creators/dashboard.html', cta: 'See matches' });
    if (a.role === 'artist') roles.push({ icon: '🖼️', title: 'Your gallery', text: 'Your artist page and buyer enquiries.', href: '/creators/gallery.html', cta: 'View gallery' });
  }
  if (partner) roles.push({ icon: '🏡', title: partner.name || partner.propertyName || 'Your stay', text: 'Listing, rooms, bookings, payouts and your MOU. Status: ' + (partner.status || '—'), href: '/partner/', cta: 'Open host portal' });
  if (staff && staff.role && staff.role !== 'none') roles.push({ icon: '🧑‍💼', title: 'Team desk', text: 'Your role: ' + staff.role + '. Tasks, targets, attendance, claims and HR documents.', href: '/staff/', cta: 'Open team desk' });
  if (admin) { roles.push({ icon: '🛡️', title: 'Founder console', text: 'Everything across RoamWise.', href: '/admin/', cta: 'Open' }); roles.push({ icon: '📋', title: 'Onboarding queue', text: 'Only the cases that need a person.', href: '/admin/onboarding/', cta: 'Open queue' }); }
  if (!roles.length) roles.push({ icon: '✨', title: 'Join RoamWise', text: 'Host, creator, artist, guide, driver, food, yoga, organiser, brand or campus — one form, a signed MOU, live in minutes.', href: '/onboard/', cta: 'Join' });
  else roles.push({ icon: '➕', title: 'Add another role', text: 'Same account, one more way to work with RoamWise.', href: '/onboard/', cta: 'Join in a new role' });

  const tier = user && (user.proTier || (user.pro ? 'Pro' : '')) ;
  const everyday = [
    { icon: '🧭', title: 'Plan a trip', text: 'Ailon Tusk plans with real Indian road times.', href: '/', cta: 'Plan' },
    { icon: '👛', title: 'Wallet', text: 'Credits, refunds and rewards.', href: '/wallet/', cta: 'Open wallet' },
    { icon: '👑', title: tier ? 'Membership: ' + tier : 'Membership', text: tier ? 'Your plan and AI allowance.' : 'Free plan. Compare Plus, Pro and Elite.', href: '/pricing.html', cta: tier ? 'Manage' : 'See plans' },
    { icon: '🛍️', title: 'Shop', text: 'Kumaon collection and travel essentials.', href: '/shop/', cta: 'Shop' },
  ];
  const account = [
    { icon: '🔒', title: 'Your data', text: 'Download or erase your data, change payout details and leave any programme.', href: apps.length ? '/onboard/status/' : 'mailto:support@roamwise.co.in?subject=My%20RoamWise%20data', cta: 'Manage' },
    { icon: '💬', title: 'Help', text: 'Answers in any language, then a person if needed.', href: apps.length ? '/onboard/status/#ask' : '/help/', cta: 'Get help' },
    { icon: '🌍', title: 'Where RoamWise works', text: 'The public country list and how partners abroad work with us.', href: '/onboard/countries/', cta: 'Read' },
  ];
  $('roles').innerHTML = roles.map(card).join(''); $('everyday').innerHTML = everyday.map(card).join(''); $('account').innerHTML = account.map(card).join('');
  $('hello').textContent = 'Namaste' + (u.displayName ? ', ' + u.displayName.split(' ')[0] : '') + ' 🙏';
  $('who').textContent = u.email || '';
  if (u.photoURL) { $('avatar').src = u.photoURL; $('avatar').hidden = false; }
  $('me').hidden = false; tell(onb.ok ? '' : 'Partner details could not load right now; everything else is shown.', !onb.ok);
}

function init() {
  try { initAuth(); } catch (e) { return tell(e.message, true); }
  const busy = async (fn) => { try { await fn(); } catch (err) { tell(err.message, true); } };
  $('googleBtn').onclick = () => busy(googleSignIn);
  $('loginBtn').onclick = () => busy(() => emailSignIn($('authEmail').value.trim(), $('authPass').value, false));
  $('createBtn').onclick = () => busy(() => emailSignIn($('authEmail').value.trim(), $('authPass').value, true));
  $('forgotBtn').onclick = () => busy(async () => { await resetPassword($('authEmail').value.trim()); tell('Reset link sent.'); });
  $('signOut').onclick = () => busy(signOut);
  onUser((u) => { $('signin').hidden = !!u; $('me').hidden = !u; if (u) load(u); else tell(''); });
}
init();
