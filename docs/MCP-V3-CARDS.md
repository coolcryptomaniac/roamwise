# RoamWise MCP cards v3 — release notes (for the next ChatGPT/Claude submission)

**Resource:** `ui://roamwise-discovery/cards-v3.html` (code: `worker/lib/roamwise-mcp-ui.js`).
`cards-v2.html` is still served unchanged (`worker/lib/roamwise-mcp-ui-v2.js`) for any client approved against it.

## Why v2 cards felt static in ChatGPT
1. Card tools lacked `openai/widgetAccessible` / `_meta.ui.visibility:["model","app"]`, so "Check dates" and "Check total" could not call the server from inside the card.
2. The card only read `window.openai.toolOutput` once at load and never listened for `openai:set_globals`, so results that arrived later left it on "Loading".
3. Card actions only used MCP Apps `postMessage`; ChatGPT's own `window.openai` bridge (callTool, openExternal, sendFollowUpMessage) was unused.

## What v3 adds
- **Works in both hosts:** `window.openai` in ChatGPT, MCP Apps JSON-RPC (`ui/initialize`, `tool-input`, `tool-result`, `host-context-changed`, `ui/message`, `ui/update-model-context`, `ui/request-display-mode`, `size-changed`) in Claude and other MCP Apps hosts.
- **Brand look:** navy `#10162A`, crimson `#9B1B30`, gold `#D7A84E`, royal blue `#1E3A8A`; follows the host's light/dark theme.
- **Full view:** fullscreen grid on request; inline swipeable carousel otherwise; loading skeletons, empty and error states with retry.
- **Search inside the card:** re-runs `search_roamwise` (or `browse_roamwise_shop` for merch words) without a new chat turn; category filter chips; "Show more" pages the shop with `offset`.
- **Saved picks + compare:** ♥ up to 6 picks (kept with `setWidgetState` / model context); "Compare in chat" sends one follow-up so the assistant compares them.
- **Ask chips (works with other apps):** each card hands a ready question back to the assistant — plan a trip here, how to get there, add the route to my calendar, workation check, gift advice — so maps, trains, calendar or other connected apps can take over. Every hand-off starts from a user tap.
- **Quotes:** stay and shop quotes as before, plus "Discuss in chat" and the quote summary shared into model context.
- **Day-by-day routes** in a readable timeline; public share link.
- Tool status text (`openai/toolInvocation/invoking|invoked`), widget description, CSP mirrored as `openai/widgetCSP`.

## Unchanged safety rules
No payment, card, wallet, address or personal data in the card; links open only `roamwise.co.in` / the RoamWise API host; nothing is booked or charged; all tools stay read-only.

## Release-note text for the ChatGPT resubmission
> Cards are now interactive in ChatGPT: users can search, filter, save and compare RoamWise stays, routes, villages and merchandise, get server price previews for stays and delivery, read routes day by day, and send a follow-up question about any card. No tools were renamed or removed; all tools remain read-only and nothing is booked or paid inside the card.
