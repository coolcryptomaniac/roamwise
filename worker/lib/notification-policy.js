/* Notification delivery policy shared by the authenticated Worker sender.
   Booking/account/safety updates are useful once a user enables push.
   Travel discovery and offers require separate, affirmative opt-in.
   No invented discounts, no broadcast, and no admin digests for travellers.
   shop: new and featured RoamWise merch with its real catalogue price. Opt-in, like travel and offers. */
/* partner: work updates for hosts, operators and creators (a guest booked you, a new property match).
   Only ever sent to the partner's own account, so it is on by default like bookings. */
export const NOTIFICATION_CATEGORIES = Object.freeze(['booking','account','safety','partner','travel','offers','shop','operations']);
export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  booking: true, account: true, safety: true, partner: true, travel: false, offers: false, shop: false
});
export function notificationCategory(value) {
  if (value == null || value === '') return null; // backwards-compatible legacy admin sender
  return typeof value === 'string' && NOTIFICATION_CATEGORIES.includes(value) ? value : undefined;
}
export function preferenceAllows(category, prefs) {
  if (category == null) return true; // legacy sends only: new senders should always label their category
  if (category === 'operations') return false; // staff digests use the dedicated admin-only path
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_NOTIFICATION_PREFS, category)) return false;
  const stored = prefs && typeof prefs === 'object' ? prefs : {};
  const allowed = stored[category];
  return typeof allowed === 'boolean' ? allowed : DEFAULT_NOTIFICATION_PREFS[category];
}
export function throttleSeconds(category) {
  if (category === 'offers') return 7 * 86400;
  if (category === 'travel') return 2 * 86400;
  if (category === 'shop') return 3 * 86400;
  return 0;
}
