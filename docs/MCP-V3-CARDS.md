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

## Change log

### 2026-12-21 (scheduled research run)
**Changed**
- **Tool titles in annotations.** Every tool now repeats its `title` inside `annotations` as well as at the top level. Anthropic's connector pre-submission checklist asks for "a `title` and the applicable hint" on every tool ([review criteria](https://claude.com/docs/connectors/building/review-criteria)). This only adds a field: no tool was renamed and no input changed.
- **Accessibility.**
  - Results are announced through a dedicated `role="status"` region ("4 RoamWise results shown."). The card rail is no longer a live region, because a live rail read every card aloud.
  - Each card is named for screen readers ("Big Bro Hotel, Handpicked stay"). Decorative glyphs (emoji placeholders, ⌖) are `aria-hidden`.
  - Errors use `role="alert"`.
  - Opening a quote or route sheet moves focus to its heading. Close or Escape returns focus to the button that opened it.
  - Light-theme muted text changed from `#6B6F7B` to `#5E6270`. The old colour gave 4.46:1 on the cream background, just under WCAG AA; the new one gives 5.4:1.
- **Offline handling.** When the device goes offline, a gold-edged banner says that cards already shown still work but search, Show more and quotes need a connection. A failed call while offline says so instead of showing a generic error. Coming back online never retries by itself; the user taps Try again.

**Checked, no change needed**
- OpenAI [plugin/Apps SDK changelog](https://developers.openai.com/plugins/changelog), 2026-11-30, "generated widget origins": the card makes no network calls of its own (`connectDomains: []`), so no allowlist needs the new origin. Images still load from `resourceDomains`.
- 2026-07-21: `openai/visibility` is deprecated. v3 already uses only `_meta.ui.visibility`.
- [ext-apps](https://github.com/modelcontextprotocol/ext-apps): spec 2026-01-26 is still the stable version, and the 2.x SDK keeps the same wire protocol, so the card needs no change.

**For submission:** Claude's portal has an optional "Allowed link URIs" field for `ui/open-link`. Listing `https://www.roamwise.co.in` and `https://roamwise.co.in` there lets card links open without a confirmation prompt ([submission](https://claude.com/docs/connectors/building/submission)).

Verified: MCP tests 55/55 pass. Full suite: no new failures against main (38 failures already exist on main). The esbuild bundle builds. Playwright renders were checked in a fake MCP Apps host and a fake ChatGPT host (late `openai:set_globals`), in light and dark, plus offline.
