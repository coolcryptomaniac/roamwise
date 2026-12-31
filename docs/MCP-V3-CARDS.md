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
- **Saved picks + compare:** ♥ up to 6 picks (kept with `setWidgetState` / model context); "Compare here" shows them side by side in an accessible table inside the card; "Compare in chat" sends one follow-up so the assistant compares them.
- **Hindi labels:** buttons, filters, badges, headings and notices switch to Hindi when the host locale is `hi-*` or the user types in Devanagari; tap-started follow-ups then ask for a Hindi reply. Listing content stays as the server sends it.
- **Fits phones and safe areas:** honours `safeAreaInsets` (MCP Apps) and `window.openai.safeArea` (ChatGPT) so nothing sits under the composer or nav bar; carousel cards rest inside the safe area; every control is at least 44px tall on touch screens; `color-scheme` is declared so the frame never flashes an opaque backdrop.
- **Light on the host:** size updates are sent at most once per frame and only when the height changes; images reserve their space, decode asynchronously and load lazily after the first two.
- **Ask chips (works with other apps):** each card hands a ready question back to the assistant — plan a trip here, how to get there, add the route to my calendar, workation check, gift advice — so maps, trains, calendar or other connected apps can take over. Every hand-off starts from a user tap.
- **Quotes:** stay and shop quotes as before, plus "Discuss in chat" and the quote summary shared into model context.
- **Village cards (merged from main):** elevation badge, a fact grid (road time from the traveller's city, road or town distance, railhead, month temperature and rain), photo/map labels, featured and purpose tags, the data disclaimer, "Showing X of N" and the fallback note. The facts are a labelled list for screen readers.
- **Getting there:** village cards have a "How do I get there?" ask chip that hands the railhead, airport and town distances to the assistant, so a maps, train or flight app can take over.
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

### 2026-12-24 (scheduled research run)
**Research — nothing new that RoamWise must change.** No new entries since the last run in the OpenAI [plugin/Apps SDK changelog](https://developers.openai.com/plugins/changelog) (newest is still 2026-11-30, generated widget origins), Anthropic's [pre-submission checklist](https://claude.com/docs/connectors/building/review-criteria), or [ext-apps](https://github.com/modelcontextprotocol/ext-apps) (spec 2026-01-26 is still stable; a draft is in progress).

**Changed**
- **Hindi labels.** The MCP Apps spec gives the card the user's language in `hostContext.locale` (BCP 47) ([spec 2026-01-26](https://raw.githubusercontent.com/modelcontextprotocol/ext-apps/main/specification/2026-01-26/apps.mdx)), and ChatGPT exposes it as `window.openai.locale` ([Apps SDK reference](https://developers.openai.com/apps-sdk/reference)). When either is `hi-*`, or the search text or tool input is in Devanagari, the card's own labels (buttons, filter chips, badges, headings, offline notice, footer) switch to Hindi and `<html lang>` becomes `hi` so screen readers use a Hindi voice. Listing names and descriptions are left as the server sends them. Follow-ups the user taps still send the same English question, with "(Please reply in Hindi.)" added.
- **Compare saved picks inside the card.** With two or more ♥ picks, a "Compare here" button opens a table (name, type, place, price, Open). It has a caption and row/column headers for screen readers, and the scrollable wrapper is keyboard-focusable. Open links still pass the RoamWise host allow-list. "Compare in chat" is unchanged.
- **Fewer reflows.** `size-changed` was sent on every layout change (often several per render); it is now sent at most once per animation frame and only when the height actually changes. Cards are inserted with one DOM swap. Images have fixed width/height, `decoding="async"`, and load lazily after the first two (the first gets `fetchpriority="high"`).

No tool, input or `_meta` changed; the frozen v2 widget is untouched.

Verified: MCP tests 58/58 pass (3 new). Full suite: no new failures against main (38 failures already exist on main). The esbuild bundle builds. Playwright renders were checked in a fake MCP Apps host (English light, `hi-IN` dark, compare table) and a fake ChatGPT host (late `openai:set_globals`, light, and dark with Devanagari input), with no page errors.

### 2026-12-28 (scheduled research run)
**Research.** OpenAI [plugin/Apps SDK changelog](https://developers.openai.com/plugins/changelog): no entry newer than 2026-11-30 (generated widget origins; checked live today). [ext-apps](https://github.com/modelcontextprotocol/ext-apps): spec 2026-01-26 still stable, no deprecations. Anthropic's [pre-submission checklist](https://claude.com/docs/connectors/building/review-criteria) is unchanged. New reading this run: Claude's MCP Apps [design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines), [theme blending](https://claude.com/docs/connectors/building/mcp-apps/transparent-theming) and [instance supersession](https://claude.com/docs/connectors/building/mcp-apps/instance-supersession) pages. The changes below follow from them.

**Changed**
- **Safe areas.** The design guidelines ask apps to read `hostContext.safeAreaInsets` and pad the root, and to use them as `scroll-padding` on carousels, because on mobile (and under the web composer) anything outside the safe area cannot be tapped. The card now applies those insets on `ui/initialize` and on `host-context-changed`, and the same from ChatGPT's `window.openai.safeArea` (also when it arrives late through `openai:set_globals`). Values are clamped to 0-200px.
- **44px touch targets.** The guidelines set a 44 x 44pt minimum tap target. On touch screens (`pointer: coarse`) every button, the search box, quote fields, ask chips (were 30px), the tray buttons (34px) and the save heart (36px) are now at least 44px. Desktop sizes are unchanged.
- **`color-scheme` declared.** Browsers paint an opaque white or black backdrop behind an iframe whose `color-scheme` differs from the host's ([theme blending](https://claude.com/docs/connectors/building/mcp-apps/transparent-theming)). The card now has `<meta name="color-scheme" content="light dark">` and sets the root `color-scheme` to the host theme.

No tool, input or `_meta` changed; the frozen v2 widget is untouched.

**For Mohit to decide (not done):** Claude's guidelines suggest that when a tool is called several times in one chat, older cards should grey themselves out ("supersession") so only the newest one updates the assistant. Doing that needs a small server change (an order key in each tool result). It is optional, not a review rule.

Verified: MCP tests 59/59 pass (1 new). Full suite: 2605 pass, 0 fail on both this branch and main. The esbuild bundle builds. Playwright renders checked on a 390px touch viewport in a fake MCP Apps host (with safe-area insets) and a fake ChatGPT host (late `openai:set_globals` with `safeArea`), light and dark, with no page errors.

### 2026-12-31 (scheduled research run)
**Synced with main.** main had its own v3 card work (#1164 host handshake and village redesign, #1165 ChatGPT compatibility, #1166 village images, #1169 Mappls road times, #1176 v2 kept for the published ChatGPT plugin). The merge keeps this branch's v3 card and adds main's village details to it (elevation badge, fact grid, photo/map labels, featured and purpose tags, fallback note, "Showing X of N", disclaimer), answers unknown host requests with "Method not found", and passes the Mappls env to the explore tools. `roamwise-mcp-ui-v2.js` now matches main exactly, the copy the published plugin (v1.1.1) uses, so this branch no longer changes v2. The Mappls credit is shown as text, not a link, because card links stay on RoamWise hosts.

**Research: nothing new that RoamWise must change.** The OpenAI [plugin/Apps SDK changelog](https://developers.openai.com/plugins/changelog) has no entry after 2026-11-30. [ext-apps](https://github.com/modelcontextprotocol/ext-apps) still marks spec 2026-01-26 as stable, with no deprecations. Anthropic's [pre-submission checklist](https://claude.com/docs/connectors/building/review-criteria) is unchanged.

**Changed**
- **Screen readers on village cards.** The fact grid is a labelled list, and each item is read label first ("by road from Delhi: 11h 40m"). The elevation badge is read as "Elevation 2,298 m", and the ▲ and ★ glyphs are hidden.
- **"How do I get there?" on village cards.** The tap sends one question that includes the card's railhead, airport and town distances, so the assistant or a connected maps, train or flight app can plan the route. Like every other hand-off, it starts only from a tap.
- **Filter taps tell the model what is shown.** Tapping a filter chip (Villages, Stays…) updates the model context with the visible titles (up to 8, no personal data). This uses `ui/update-model-context`, or `setWidgetState` in ChatGPT. It never sends a message or calls a tool.
- Hindi labels added for all of the above.

No tool, input or `_meta` changed.

Verified: MCP tests 64/64 pass (2 new). Full suite: the same 39 failures exist on main, so this branch adds none. The esbuild bundle builds. Playwright renders were checked in a fake MCP Apps host (handshake, unknown-request reply, filter, then chip) and a fake ChatGPT host (late `openai:set_globals`), light and dark, with no page errors.
