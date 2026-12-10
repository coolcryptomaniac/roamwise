# RoamWise multi-platform MCP readiness

## Public discovery contract (keep frozen during review)

Endpoint: https://roamwise-api.founder-f53.workers.dev/mcp
Transport: stateless Streamable HTTP JSON-RPC; no public sign-in. Nine existing read-only tools, canonical listing links, JSON text plus structured data, optional MCP Apps carousel. Quotes are previews, not confirmed inventory, reservations or payments. Do not enable ACTION_TOOLS on the public review endpoint. Never share internal supplier rates, personal trip records or credentials.

## Platform onboarding and acceptance

| Platform | Integration route | Release gate |
| --- | --- | --- |
| ChatGPT | Existing developer submission; rescan changed schemas via dashboard and resubmit if required | Directory approval; keep the submitted snapshot stable |
| Claude | Settings > Connectors > add custom connector with endpoint above; public directory submission via developer portal | Confirm current review and any rescan; test actual Claude client |
| Gemini | SDK/agent MCP client (remote Streamable HTTP); bind discovered tools to Gemini using supported client SDK | Test actual SDK; do not imply consumer Gemini directory placement |
| Microsoft Copilot Studio | Add existing MCP server, Streamable HTTP | Test in a configured agent; public distribution separate |
| Other clients | MCP-compatible hosts, including IDEs and custom agents, with JSON text fallback | Verify handshake, tools, resource and invocation individually |
| Google AI Mode / Gemini commerce | Google Merchant Center and UCP onboarding; REST first, MCP transport if eligible | Eligible merchant/product categories and platform validation; separate travel rails |

References:
- https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- https://learn.microsoft.com/microsoft-copilot-studio/mcp-add-existing-server-to-agent
- https://developers.google.com/merchant/ucp/guides/overview
- https://developers.google.com/merchant/ucp/guides/overview/mcp-transport
- https://developers.google.com/merchant/ucp/guides/overview/merchant-center

## Test checklist

Run `node --test tests/roamwise-discovery-mcp.test.mjs` plus existing MCP exploration, action, commerce and UI tests. In each real host, negotiate an advertised protocol, list tools, query a known place, retrieve a listing, plan an itinerary, explore villages, browse products, test invalid arguments and missing listing IDs. Verify that non-UI clients can read the text fallback; UI clients must not initiate transactions. A server-side regression suite is not certification by any AI platform. Confirm Origin/Host validation, rate limits, request bounds, safe logs and no secrets before enabling authenticated features.

## Separate commerce surface (design only, disabled until approval)

Keep the existing endpoint stable; use a separate authenticated endpoint or API adapter for commerce. Single booking/order engine on existing infrastructure, not one backend per AI provider. Merchant of record remains RoamWise or the explicitly identified supplier according to the actual legal and commercial arrangement.

1. Availability: authoritative supplier inventory, dates, party size, cancellation terms and freshness.
2. Quote: server-derived INR totals and tax/fee breakdown, expiry, currency and stock state.
3. Hold: short expiry; atomic inventory reservation; authenticated customer and idempotency key.
4. Checkout: explicit user approval tied to exact quote, amount, merchant and cancellation terms; PSP-hosted payment or authorized platform token flow. Never accept raw card credentials in MCP.
5. Confirm: signed Cashfree webhook verification, server-side order amount/currency match, replay protection and deduplicated state transition. A browser redirect or assistant claim is not payment proof.
6. Status/cancellation/refunds: scoped OAuth, ownership checks, user consent, support handoff and auditable supplier settlement. Refund and cancellation rules must be explicit.

Platform adapters: ChatGPT Wallet/approved travel rails, Claude-supported commerce if offered, Google UCP/AP2 (start with eligible physical merchandise, travel only on supported travel rails), and generic secure website handoff. UCP merchant onboarding and Cashfree compatibility are not established. No automatic purchases, no live payment tools and no new paid service in this change.

## Partnership sequence

Prioritize AI distribution via OpenAI, Anthropic, Google and Microsoft. Prioritize supply integrations via existing contracted properties, then authorized hotel/experience/transport APIs (e.g. Booking.com, Expedia, Amadeus, Viator or equivalent), subject to commercial agreements and permissions. Use Qikink for existing print-on-demand fulfillment, Cashfree for existing merchant checkout, and seek compatibility before adding PSPs. Avoid scraping restricted inventory or representing a potential partner as contracted. Measure confirmed bookings, net margin, conversion, support load and cost per successful order rather than adding speculative integrations.
