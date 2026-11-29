# Booking engine: confirm fast, refund rarely

## How the big platforms do it (researched 29 Nov 2026)
- **Airbnb and Agoda "request to book":** the host has **24 hours** to accept. The dates are blocked while the guest waits, and an unanswered request expires.
- **Instant-book listings and channel managers:** no wait. Availability syncs over two-way APIs in seconds.
- **iCal links:** refresh only every 1–12 hours. That gap is where double bookings happen.
- **Booking.com when a property can't honour a booking:** the guest must be moved to an equal-or-better stay at no extra cost.

## RoamWise
1. **Live calendar check at payment.** RoamWise fetches every iCal export at the moment of booking, not hours later. If all calendars show a room free and the owner chose Instant, the booking is confirmed on the spot.
2. **When a booking isn't instant** (`stay-rescue.js`, running on a 5-minute cron):

| Time after payment | What happens |
| --- | --- |
| 0 min | Host gets email and WhatsApp with one-tap **Confirm** / **Can't host** |
| 5 min | Reminder to the host |
| 10 min | Founder/ops gets a **call the host** alert (tel: link) and a confirm-on-their-behalf link |
| 20 min | Guest gets up to 3 **nearby stays that are free now and confirm instantly** (see price rules below), plus "keep waiting" (only if check-in is 24+ hours away) and "refund now". The host's Confirm link still works until the guest chooses. |
| 2 h, or 12 h before check-in | Nothing chosen and no host answer → full refund |

**Price rules for nearby stays** (same town, or within 30 km):

| New stay costs | Who pays the difference |
| --- | --- |
| Less or the same | Nobody; the difference goes back to the guest's wallet |
| Up to 10% more | RoamWise (convenience discount) |
| More than 10% more | The guest pays only the part above 10%, through Cashfree |

## Switches to turn on (Cloudflare Worker settings)
- `WHATSAPP_TEMPLATES_ENABLED=true`, after Meta approves these **Utility** templates (language `en`, with the link as the last variable):
  - `host_confirm_request`
  - `host_confirm_reminder`
  - `ops_call_host`
  - `guest_stay_options`

  Utility messages cost about ₹0.12 each in India, so roughly ₹0.35 per non-instant booking.
- `FOUNDER_WHATSAPP` — the number that receives "call the host" alerts.
- `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` (optional, free) add Cloudflare Turnstile on top of the built-in proof-of-work check.
- `PARTNER_DIRECT_BOOKING=true` makes approved self-onboarded properties bookable and offerable as alternatives. Turn it on once the CA confirms the GST treatment.

## Later (paid, when volume justifies it)
- An Indian channel manager (STAAH, eZee, AxisRooms) gives second-by-second availability through two-way APIs instead of iCal.
- Automated voice calls (Exotel, Twilio) cost about ₹1–2 per minute. Today the call is a one-tap human step.
