# RoamWise connector: from read-only to "do everything" (plan, Dec 2026)

Goal: a traveller in ChatGPT or Claude can sign up, plan, request stays and buy merch with RoamWise, as smoothly as the Higgsfield connector works.

## How Higgsfield does it (the pattern to copy)
- **OAuth sign-in through the connector.** The first account tool opens Higgsfield's own login and sign-up page, and the assistant then acts on that account.
- **Account tools:** balance, projects, history.
- **Write tools** that create real things, each marked as not read-only.
- **Widgets** for rich results.
- **Purchases open checkout on Higgsfield's own site.** Nothing is paid in chat.

## Directory rules that limit what RoamWise may do
- **Anthropic:** connectors that transfer money aren't accepted. Every write tool needs a title and correct hints. Signed-in connectors must give reviewers test credentials for a fully populated account.
- **OpenAI:** commerce is limited to physical goods, with checkout on the merchant's own domain. No subscriptions or upgrade upsells, so Founder Pro is not sold in ChatGPT. "High-chargeback travel services" are a prohibited category, so stays stay as requests with external payment, never in-chat payment. Signed-in apps need a demo account, and new sign-ups or inaccessible 2FA during review are rejected.

## Phases
1. **Stay requests, no sign-in (this PR, ships dark).** `request_roamwise_stay` sends a request through the website's own `/stay/lead` pipeline, with consent, Indian mobile validation, a per-phone rate limit and 12-month retention. It is OFF until `MCP_ACTIONS=on`.
2. **Switch on after both reviews finish.** Before turning it on:
   - update privacy.html (the connector then receives a name and phone number for requests the guest asks it to send);
   - update the listing text (it is no longer fully read-only);
   - submit as an update in both portals.
3. **Sign in / register (OAuth 2.1 + PKCE, dynamic client registration).** Authorize page on roamwise.co.in reuses Firebase Google and email sign-in, so creating an account there is the "register" step. The Worker issues short-lived, scope-limited tokens bound to the Firebase uid. Needs separate review under AI-ROLES-AND-HANDOFF rule 7 (auth). Ship read scopes first:
   - `my_roamwise_trips`: saved itineraries;
   - `my_stay_requests`: request status;
   - `my_wallet_summary`: read-only Coins balance, no spending.
4. **Account actions:**
   - `save_trip_to_roamwise`;
   - `request_group_trip`: corporate or wedding lead through the existing lead handlers;
   - a merch checkout link prefilled on roamwise.co.in/shop.
   Still no in-chat payment, wallet spend or auto-debit.
5. **Review kit.** A fully populated demo account (trips, a request, Coins) without 2FA, a public help page about the connector, and starter prompts for each tool.
