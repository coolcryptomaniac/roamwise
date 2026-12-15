# RoamWise Planner (roamwise.tech)

Self-contained site for https://roamwise.tech, entered in the .tech No Excuses Fund.
It is a separate product from roamwise.co.in: its own page and text, canonical to roamwise.tech,
linking to roamwise.co.in for bookings. Nothing here is served by GitHub Pages.

- `site/` static files (planner, village atlas, llms.txt). `site/data/` is generated.
- `functions/mcp.js` Cloudflare Pages Function: serves the read-only MCP connector at /mcp by forwarding to the RoamWise Worker.
- Rebuild data from the repo: `node tech-site/build-data.mjs . tech-site/site`
- Deploys to the Cloudflare Pages project `roamwise-tech` from branch `roamwise-tech-site`
  (`.github/workflows/roamwise-tech-pages.yml`). Do not merge this folder into main: GitHub Pages would then
  serve a duplicate under roamwise.co.in/tech-site/.
