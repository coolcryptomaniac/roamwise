/* worker/lib/model-register.mjs — the dated list of AI models RoamWise knows about (text, image, video, music).
 *
 * Why it exists: makers now release or retire a model almost every month. This file is the one place that says
 * which models are current, which are older, and which have been switched off, with the day it was last checked.
 * Autopilot reads it every day and asks for a re-check once the list is more than five weeks old, and at once if
 * the code still names a model that has been retired (handlers/autopilot.js). tests/model-register.test.mjs fails
 * when the code names a model this list does not know, so a new model cannot arrive unrecorded.
 *
 * How to update: open each maker's own model page (CHECK_AT), change the entries, set CHECKED to today.
 * Changing this file changes no behaviour and no cost: it routes nothing. The routing lives where IN_CODE says.
 *
 * status: current    the maker lists it as a current model
 *         superseded a newer model replaces it; it may still answer, so check its retirement date
 *         retired    the maker has switched it off or reroutes it
 *         unchecked  used or relevant, but not verified at the last check
 * api:    the model id the maker's API takes, or null when it was not confirmed (never guessed).
 * Pure: no network, no storage. */

export const CHECKED = '2026-12-18';
export const REVIEW_DAYS = 35;

export const CHECK_AT = Object.freeze({
  anthropic: 'Claude Platform docs: Models overview (docs.claude.com)',
  openai: 'OpenAI API docs: Models',
  google: 'Gemini API docs: Models and Release notes (ai.google.dev/gemini-api/docs/changelog)',
  cloudflare: 'Cloudflare Workers AI: model catalogue',
  groq: 'Groq console: supported models',
  media: 'each maker\'s own release notes (OpenAI, Google, Black Forest Labs, Runway, Kling, Suno)',
});

const m = (maker, kind, name, api, status, extra = {}) => Object.freeze({ maker, kind, name, api, status, ...extra });

export const MODELS = Object.freeze([
  /* ---- text and reasoning ---- */
  m('anthropic', 'text', 'Claude Fable 5.2', 'claude-fable-5-2', 'current', { tier: 'frontier' }),
  m('anthropic', 'text', 'Claude Opus 5.5', 'claude-opus-5-5', 'current', { tier: 'strong' }),
  m('anthropic', 'text', 'Claude Sonnet 5.5', 'claude-sonnet-5-5', 'current', { tier: 'default' }),
  m('anthropic', 'text', 'Claude Haiku 5.5', 'claude-haiku-5-5', 'current', { tier: 'fast' }),
  m('anthropic', 'text', 'Claude Sonnet 4.5', 'claude-sonnet-4-5', 'superseded', { by: 'claude-sonnet-5-5' }),

  m('openai', 'text', 'GPT-6.3 Astra', 'gpt-6.3-astra', 'current', { tier: 'frontier', since: '2026-12-11' }),
  m('openai', 'text', 'GPT-6.2 Sol', 'gpt-6.2-sol', 'current', { tier: 'default', since: '2026-11-17' }),
  m('openai', 'text', 'GPT-6.1 Terra', 'gpt-6.1-terra', 'current', { tier: 'value' }),
  m('openai', 'text', 'GPT-6 Luna', 'gpt-6-luna', 'current', { tier: 'fast' }),
  m('openai', 'text', 'GPT-6.1 Sol', 'gpt-6.1-sol', 'superseded', { by: 'gpt-6.2-sol' }),
  m('openai', 'text', 'GPT-6 Astra', 'gpt-6-astra', 'superseded', { by: 'gpt-6.3-astra' }),
  m('openai', 'text', 'GPT-4.1 mini', 'gpt-4.1-mini', 'superseded', { by: 'gpt-6-luna' }),
  m('openai', 'text', 'GPT-4o mini', 'gpt-4o-mini', 'superseded', { by: 'gpt-6-luna' }),

  m('google', 'text', 'Gemini 4 (Carbon, Neon, Hydrogen)', null, 'current', { tier: 'frontier', note: 'API ids not confirmed at this check' }),
  m('google', 'text', 'Gemini 3.8 Flash', 'gemini-3.8-flash', 'current', { tier: 'fast', since: '2026-09-02', note: 'introductory API price reported to end on 31 Dec 2026: re-check the price in January' }),
  m('google', 'text', 'Gemini 2.5 Pro', 'gemini-2.5-pro', 'retired', { by: 'gemini-3.8-flash', since: '2026-12-01' }),
  m('google', 'text', 'Gemini 2.5 Flash', 'gemini-2.5-flash', 'retired', { by: 'gemini-3.5-flash-lite', since: '2026-12-01' }),

  m('cloudflare', 'text', 'Workers AI open models on the free daily allowance (Gemma, Llama)', null, 'unchecked', { note: 'ids are in worker/handlers/ai.js' }),
  m('groq', 'text', 'Llama 3.3 70B on Groq', 'llama-3.3-70b-versatile', 'unchecked'),

  /* ---- images ---- */
  m('openai', 'image', 'GPT Image 2.6', null, 'current', { since: '2026-11-04' }),
  m('google', 'image', 'Nano Banana 2.1', null, 'current'),
  m('black-forest-labs', 'image', 'FLUX 3.1', null, 'current', { since: '2026-12-01' }),
  m('bytedance', 'image', 'Seedream 5.5', null, 'current'),

  /* ---- video ---- */
  m('google', 'video', 'Veo 3.1', null, 'current', { note: 'short clips with sound' }),
  m('kuaishou', 'video', 'Kling 3.0 and 4.0', null, 'current', { note: 'longer clips, value' }),
  m('runway', 'video', 'Runway Gen-4.5 and Aleph 2.0', null, 'current', { note: 'camera control; Aleph edits existing footage' }),
  m('bytedance', 'video', 'Seedance 2.5', null, 'current'),
  m('openai', 'video', 'Sora 2', null, 'retired', { since: '2026-09-24' }),

  /* ---- music ---- */
  m('suno', 'music', 'Suno v6.1', null, 'current', { since: '2026-12-14', note: 'paid plans' }),
  m('google', 'music', 'Lyria 3.5', null, 'current'),
  m('stability', 'music', 'Stable Audio 3.0', null, 'current', { note: 'open weights' }),
]);

/* Every hosted Claude, GPT and Gemini id the code names today, and where. The test keeps this list true. */
export const IN_CODE = Object.freeze({
  'claude-haiku-5-5': 'worker/wrangler.toml (CLAUDE_MODEL), worker/handlers/ai.js',
  'claude-sonnet-5-5': 'worker/lib/multimodel-autopilot.js',
  'claude-sonnet-4-5': 'tools/advisory-scout/scout.mjs, tools/roadmap-agent/generate-report.js',
  'gemini-3.8-flash': 'worker/lib/multimodel-autopilot.js, js/itinerary/camera-itinerary.js',
  'gpt-6.3-astra': 'worker/lib/ai-autopilot-policy.js',
  'gpt-6.2-sol': 'worker/lib/ai-autopilot-policy.js, worker/lib/multimodel-autopilot.js',
  'gpt-6.1-terra': 'worker/lib/ai-autopilot-policy.js',
  'gpt-6-luna': 'worker/lib/ai-autopilot-policy.js, worker/lib/multimodel-autopilot.js',
  'gpt-4.1-mini': 'worker/lib/ai-credit-policy.js',
  'gpt-4o-mini': 'tools/advisory-scout/scout.mjs',
});

/* Older models the code keeps on purpose. Moving any of these changes what a run costs or what a customer is
 * charged, so each is the founder's decision and not a silent swap. */
export const KEPT_OLD = Object.freeze({
  'claude-sonnet-4-5': 'default of two scheduled tools that run on a paid key: switching changes the cost of every run',
  'gpt-4o-mini': 'fallback of the advisory scout: same reason',
  'gpt-4.1-mini': 'named in the paid AI rate card, which is switched off and re-priced only by the founder',
});

/* 'anthropic/claude-sonnet-5.5' and 'claude-sonnet-5-5' are the same model: gateways write the version with a dot. */
export const normId = (id) => String(id || '').trim().toLowerCase().replace(/^[a-z0-9-]+\//, '').replace(/[.-]+$/, '')
  .replace(/^(claude-[a-z]+-\d+)\.(\d+)/, '$1-$2');

export function lookup(id) {
  const k = normId(id);
  return (k && MODELS.find((x) => x.api === k)) || null;
}

/* Which of these ids are not current models. Unknown ids are reported too: the list must learn them. */
export function codeDrift(ids = Object.keys(IN_CODE)) {
  const out = [];
  for (const id of [...new Set([...ids].map(normId))].filter(Boolean).sort()) {
    const hit = lookup(id);
    if (hit && hit.status === 'current') continue;
    out.push({ id, status: hit ? hit.status : 'unknown', by: (hit && hit.by) || null, kept: KEPT_OLD[id] || null });
  }
  return out;
}

export function registerReview(today, { checked = CHECKED, every = REVIEW_DAYS, ids = Object.keys(IN_CODE) } = {}) {
  const days = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(checked + 'T00:00:00Z')) / 86400000);
  const drift = codeDrift(ids);
  return {
    checked, days, due: days > every,
    older: drift.filter((d) => d.status === 'superseded'),
    retired: drift.filter((d) => d.status === 'retired' || d.status === 'unknown'),
    unchecked: MODELS.filter((x) => x.status === 'unchecked').map((x) => x.name),
  };
}

/* The digest lines, or null when there is nothing to say. A retired model in the code is said at once. */
export function reviewSection(review) {
  if (!review || (!review.due && !review.retired.length)) return null;
  const items = [];
  if (review.retired.length) items.push('The code names a model that is switched off or not on the list: ' + review.retired.map((d) => d.id + (d.by ? ' (use ' + d.by + ')' : '')).join(', ') + '. Answers from that path may be failing: fix this first.');
  if (review.due) items.push('The list of current Claude, ChatGPT, Gemini and media models was last checked on ' + review.checked + ' (' + review.days + ' days ago). Ask Claude or ChatGPT to check each maker\'s own model page and update worker/lib/model-register.mjs.');
  if (review.due && review.older.length) items.push('Older models still named in the code: ' + review.older.map((d) => d.id + (d.by ? ' (newer: ' + d.by + ')' : '')).join(', ') + '. Each is kept on purpose; decide when you look at AI costs.');
  if (review.due && review.unchecked.length) items.push('Not verified last time: ' + review.unchecked.join('; ') + '.');
  return { title: 'AI model list: monthly check', sig: review.checked + ':' + review.retired.map((d) => d.id).join(','), urgent: review.retired.length > 0, daily: review.retired.length > 0, items };
}
