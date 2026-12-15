// Cloudflare Pages Function: serves the RoamWise MCP connector at https://roamwise.tech/mcp
// by forwarding to the existing RoamWise Worker. Read-only; adds nothing new server-side.
const UPSTREAM = 'https://roamwise-api.founder-f53.workers.dev/mcp';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id',
};
export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}
export async function onRequestPost({ request }) {
  const fwd = new Headers();
  for (const h of ['content-type', 'accept', 'mcp-protocol-version', 'mcp-method', 'mcp-name', 'mcp-session-id']) {
    const v = request.headers.get(h); if (v) fwd.set(h, v);
  }
  const body = await request.text();
  if (body.length > 8192) return new Response('Request too large', { status: 413, headers: CORS });
  const r = await fetch(UPSTREAM, { method: 'POST', headers: fwd, body });
  const out = new Headers(r.headers);
  for (const [k, v] of Object.entries(CORS)) out.set(k, v);
  return new Response(r.body, { status: r.status, headers: out });
}
export async function onRequestGet() {
  return new Response(JSON.stringify({ name: 'RoamWise MCP connector', transport: 'streamable-http', usage: 'POST JSON-RPC 2.0 here, or add this URL as a custom connector in ChatGPT or Claude.' }), { headers: { 'Content-Type': 'application/json', ...CORS } });
}
