/* tools/editorial-engine/lib.mjs — shared helpers: config, model client, fetch, text checks. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ART = path.join(ROOT, 'content/editorial/articles');
export const UA = 'RoamWiseEditorialEngine/1.0 (https://roamwise.co.in; founder@roamwise.co.in)';
export const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8')); } catch (_) { return d; } };
export const writeJson = (p, v) => fs.writeFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), JSON.stringify(v, null, 2) + '\n');
export const config = () => readJson('content/editorial/engine.json', {});
export const articles = () => fs.readdirSync(ART).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(ART, f)));
export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '');
export const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
export const words = (h) => (strip(h).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const norm = (s) => strip(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
export function ngrams(text, n = 12) { const w = norm(text), out = new Set(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; }
export function similarity(a, b) { const A = new Set(norm(a).filter((x) => x.length > 3)), B = new Set(norm(b).filter((x) => x.length > 3)); if (!A.size || !B.size) return 0; let n = 0; A.forEach((x) => { if (B.has(x)) n++; }); return n / Math.min(A.size, B.size); }

export async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } }).catch(() => null);
    if (r && r.ok) return r.json();
    if (r && r.status !== 429 && r.status < 500) return null;
    await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
  }
  return null;
}

/* GitHub Models: free for the repository's GITHUB_TOKEN (workflow permission `models: read`), rate-limited per day.
   Swappable: pass { complete } in tests. Returns the assistant text. */
export function modelClient({ token = process.env.GITHUB_TOKEN, endpoint = process.env.MODELS_ENDPOINT || 'https://models.github.ai/inference/chat/completions' } = {}) {
  let calls = 0;
  return {
    get calls() { return calls; },
    async complete({ model, system, user, maxTokens = 2500, temperature = 0.3, json = false }) {
      if (!token) throw new Error('GITHUB_TOKEN with models:read is required');
      for (let i = 0; i < 4; i++) {
        calls++;
        const r = await fetch(endpoint, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(json ? { response_format: { type: 'json_object' } } : {}) }) });
        if (r.ok) { const d = await r.json(); return (d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || ''; }
        if (r.status === 429) { const wait = Number(r.headers.get('retry-after')) || 20 * (i + 1); if (wait > 120) throw new Error('model_quota'); await new Promise((res) => setTimeout(res, wait * 1000)); continue; }
        throw new Error('model_http_' + r.status + ' ' + (await r.text()).slice(0, 200));
      }
      throw new Error('model_quota');
    },
  };
}
export function parseJson(t) { const s = String(t || ''), i = s.indexOf('{'), j = s.lastIndexOf('}'); if (i < 0 || j <= i) return null; try { return JSON.parse(s.slice(i, j + 1)); } catch (_) { return null; } }
