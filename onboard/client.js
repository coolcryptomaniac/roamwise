/* onboard/client.js — shared browser helpers for the onboarding pages (ES module).
   Firebase Auth (Google or email + password, both free) proves who is signing; every
   decision is made by the Worker. Needs the firebase compat scripts + partner/config.js. */
export const API = 'https://roamwise-api.founder-f53.workers.dev';
export const $ = (id) => document.getElementById(id);
export const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const rs = (inr) => '₹' + Math.round(Number(inr) || 0).toLocaleString('en-IN');
export const STAGE_TEXT = {
  live: 'Live', live_unverified: 'Listed · checks pending', verify_email: 'Verify your email', needs_docs: 'Documents needed', review: 'Quick review', paused: 'Paused', rejected: 'Not accepted', withdrawn: 'Left', new: 'Saved',
};

let auth = null;
export function initAuth() {
  if (auth) return auth;
  const cfg = window.RW_PARTNER_CONFIG && window.RW_PARTNER_CONFIG.firebase;
  if (!window.firebase || !cfg) throw new Error('Sign-in could not load. Check your connection and refresh.');
  if (!firebase.apps.length) firebase.initializeApp(cfg);
  auth = firebase.auth();
  return auth;
}
export const currentUser = () => (auth ? auth.currentUser : null);
export function onUser(cb) { initAuth().onAuthStateChanged(cb); }

export async function googleSignIn() {
  const a = initAuth(), p = new firebase.auth.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { return (await a.signInWithPopup(p)).user; }
  catch (e) { if (/popup|operation-not-supported/i.test(String(e && e.code))) { await a.signInWithRedirect(p); return null; } throw friendly(e); }
}
export async function emailSignIn(email, password, create) {
  const a = initAuth();
  try {
    if (create) { const u = (await a.createUserWithEmailAndPassword(email, password)).user; try { await u.sendEmailVerification({ url: location.origin + '/onboard/status/' }); } catch (_) { /* resend from status */ } return u; }
    return (await a.signInWithEmailAndPassword(email, password)).user;
  } catch (e) { throw friendly(e); }
}
export async function resetPassword(email) { try { await initAuth().sendPasswordResetEmail(email); } catch (e) { throw friendly(e); } }
export async function resendVerification() { const u = currentUser(); if (u && !u.emailVerified) await u.sendEmailVerification({ url: location.origin + '/onboard/status/' }); }
export async function signOut() { await initAuth().signOut(); }

function friendly(e) {
  const c = String((e && e.code) || '');
  const m = { 'auth/email-already-in-use': 'This email already has an account — choose "Sign in" instead.', 'auth/wrong-password': 'Wrong password. Use "Forgot password" if needed.', 'auth/invalid-credential': 'Email or password is wrong.', 'auth/user-not-found': 'No account with this email — choose "Create account".', 'auth/weak-password': 'Use a password of at least 8 characters.', 'auth/invalid-email': 'Enter a valid email address.', 'auth/popup-closed-by-user': 'Sign-in window was closed. Please try again.', 'auth/network-request-failed': 'No internet connection. Please try again.', 'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.' }[c];
  return new Error(m || (e && e.message) || 'Sign-in failed. Please try again.');
}

/* Call the Worker with a fresh ID token. Returns { ok, status, data }. Never throws on HTTP errors. */
export async function api(path, { method = 'GET', body, form, fresh = false } = {}) {
  const u = currentUser(), headers = {};
  if (u) headers.authorization = 'Bearer ' + await u.getIdToken(fresh);
  let payload;
  if (form) payload = form; else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  try {
    const r = await fetch(API + '/' + path, { method, headers, body: payload });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
  } catch (_) { return { ok: false, status: 0, data: { message: 'No connection to RoamWise. Check your internet and try again — nothing was lost.' } }; }
}

export async function cashfreeCheckout(sessionId, environment) {
  await new Promise((res, rej) => { if (window.Cashfree) return res(); const s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = res; s.onerror = () => rej(new Error('Payment page could not load.')); document.head.appendChild(s); });
  const cf = window.Cashfree({ mode: environment === 'production' ? 'production' : 'sandbox' });
  return cf.checkout({ paymentSessionId: sessionId, redirectTarget: '_self' });
}
