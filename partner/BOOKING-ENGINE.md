# Booking engine: confirm fast, refund rarely

## How the big platforms do it (researched 29 Nov 2026)
- **Airbnb and Agoda "request to book":** the host has **24 hours** to accept. The dates are blocked while the guest waits, and an unanswered request expires.
- **Instant-book listings and channel managers:** no wait. Availability syncs over two-way APIs in seconds.
- **iCal links:** refresh only every 1–12 hours. That gap is where double bookings happen.
- **Booking.com when a property can't honour a booking:** the guest must be moved to an equal-or-better stay at no extra cost.

## RoamWise
1. **Live calendar check at payment.** RoamWise fetches every iCal export at the moment of booking, not hours later. If all calendars show a room free and the owner chose Instant, the booking is confirmed on the spot.
2. **Three ways a property stays in sync** (asked on `/partner/join/`, changeable any time on `/partner/calendar/`):

| The property takes bookings… | How RoamWise knows what is free | Instant booking |
| --- | --- | --- |
| On Airbnb, Booking.com or other sites | Their iCal links, read live at search and at payment | Yes, when every link can be read |
| Through a channel manager (STAAH, eZee, AxisRooms, Stayflexi, RateGain…) | A fixed **RoamWise allotment** (rooms a night) the hotel keeps aside in its channel manager, minus RoamWise bookings and closed dates | Owner's choice; "Ask me first" is pre-selected |
| By phone, WhatsApp or a register (no software) | The **RoamWise calendar**: total rooms, minus RoamWise bookings and dates the owner closes on `/partner/calendar/` | Owner's choice |

   Dates the owner closes and every RoamWise booking go out in RoamWise's own iCal link, so a property that later joins Airbnb or Booking.com imports one link and stays in sync everywhere. Which channel managers our properties use is counted (`GET /admin/channel-managers`), so we ask the most-used one to connect RoamWise first.
3. **No two guests can pay for the last room.** When a guest opens checkout, the room is kept for them for 15 minutes (a "pending" hold). Other guests see it as taken; the same guest can retry. It turns into a firm hold when payment succeeds, or lapses on its own.
4. **When a booking isn't instant** (`stay-rescue.js`, running on a 5-minute cron):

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

## Going live with no founder step (`worker/handlers/partner-auto-approve.js`)
Every hour, each pending property is checked against what a person used to check by hand:

| Check | If it fails |
| --- | --- |
| Self-listed: MOU signed, email verified, phone, map link, not a duplicate | Owner finishes the form (duplicate → founder) |
| Payout account added | Owner adds it |
| Payout account in the owner's or property's name | Founder looks (third-party account risk) |
| Rooms in sync: calendar links, allotment or RoamWise calendar | Owner sets it up |
| Room price added, and within the usual range for that kind of stay | Owner adds it / founder looks if far outside |
| At least 4 photos | Owner uploads |
| No fair-dealing strikes | Founder looks |
| AI listing check (Workers AI, free allowance, max 20 a day, cached) | Founder looks; AI being down never blocks |

All pass → the property becomes bookable (same fields as the admin Approve button, `approvedBy: 'auto'`), the owner gets a "you are live" email, and its **first 3 bookings always ask the host to confirm within 20 minutes**. Owners see the same checklist on `/partner/calendar/` and get at most 3 reminders, 3 days apart. The founder gets one email only for the "looks" above. Guest money stays with RoamWise until check-in, so a property that cannot host costs the guest nothing.

## Switches to turn on (Cloudflare Worker settings)
- `PARTNER_AUTO_APPROVE=true` turns the automatic go-live on. Off, decisions are still worked out and shown (`GET /admin/auto-approve`), but nothing changes.
- `PARTNER_AI_CHECK=false` turns the AI listing check off (on by default).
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
- **Direct channel-manager connection.** Become a connected channel of the channel manager most of our properties use (see `/admin/channel-managers`): it then pushes availability and rates to RoamWise in seconds and receives RoamWise bookings, replacing the allotment. Each one has its own partner programme and API; start with one, then add the next.
- **Bed banks** (TBO, Hotelbeds) for instant supply in cities where we have few direct partners; separate commercial agreements.
- Automated voice calls (Exotel, Twilio) cost about ₹1–2 per minute. Today the call is a one-tap human step.
