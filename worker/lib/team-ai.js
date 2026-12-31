/* RoamWise Work AI (founder, 29 Dec 2026): the team runs itself, on RoamWise's own Workers AI model.
 *
 *   screen()      a transparent 0-100 fit score for an application against the founder's own hiring rules
 *                 (Kumaon, tourism / hospitality / sales / accounts / admin interest, willing to travel, a
 *                 specific application), with its reasons. Information only: it never rejects anyone.
 *   aiScreen()    two-sentence AI summary and one interview question for the founder (fails closed: rules only).
 *   planTasks()   the 2-week sales onboarding plan (docs: RoamWise sales playbook) as dated tasks.
 *   coach()       roleplay: the AI plays a homestay owner or a company HR head, raises real objections, and
 *                 scores the call out of 10 when asked.
 *   logFeedback() an instant reply to a daily log: what went well, one thing to try, tomorrow's focus.
 * Every AI call has a daily cap (KV) and a time limit; over the cap or on any error the feature simply says so.
 * Nothing here changes pay, status or entitlement. */

const MODEL = (env) => env.TEAM_AI_MODEL || env.ONBOARD_AI_MODEL || env.WORKERS_AI_MODEL || '@cf/google/gemma-4-26b-a4b-it';
const CAPS = { screen: 60, coach: 300, log: 150 };
export const teamAiOn = (env) => !!(env && env.AI && typeof env.AI.run === 'function' && env.TEAM_AI !== 'false');

const KUMAON = ['almora', 'nainital', 'bageshwar', 'pithoragarh', 'champawat', 'udham singh nagar', 'haldwani', 'rudrapur', 'kashipur', 'bhimtal', 'ranikhet',
  'lohaghat', 'dharchula', 'munsiyari', 'kausani', 'kathgodam', 'lalkuan', 'khatima', 'tanakpur', 'dwarahat', 'pantnagar', 'mukteshwar', 'berinag', 'didihat', 'jageshwar', 'kumaon', 'kumaun', 'bhowali', 'sitarganj', 'jaspur', 'gangolihat'];
const INTEREST = ['tourism', 'travel', 'hospitality', 'hotel', 'homestay', 'sales', 'selling', 'marketing', 'accounting', 'accounts', 'tally', 'admin', 'administration', 'trek', 'guide', 'customer'];
const TRAVEL = ['travel', 'field', 'visit', 'on ground', 'on-ground', 'go to', 'relocate', 'tour'];

export function screen(m, { minNote = 60 } = {}) {
  const text = [m.college, m.note, m.role_title].map((x) => String(x || '')).join(' ').toLowerCase();
  const reasons = [], has = (list) => list.filter((w) => text.includes(w));
  let score = 0;
  const complete = !!(String(m.phone || '').replace(/\D/g, '').length >= 10 && m.college && String(m.note || '').length >= minNote);
  if (complete) { score += 20; reasons.push('Complete application'); } else reasons.push('Missing phone, college or a few lines about themselves');
  const k = has(KUMAON); if (k.length) { score += 25; reasons.push('From Kumaon (' + k[0] + ')'); } else reasons.push('No Kumaon place mentioned');
  const i = [...new Set(has(INTEREST))]; if (i.length) { score += Math.min(25, 10 + 5 * i.length); reasons.push('Interested in ' + i.slice(0, 3).join(', ')); } else reasons.push('No tourism, sales or accounts interest stated');
  if (has(TRAVEL).length) { score += 15; reasons.push('Willing to travel'); }
  const specific = String(m.note || '').length >= 200 || /\d/.test(String(m.note || ''));
  if (specific) { score += 15; reasons.push('Specific about what they have done'); }
  return { score: Math.min(100, score), band: score >= 70 ? 'strong' : score >= 45 ? 'possible' : 'weak', reasons };
}

const DAY = 86400000;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const PLAN = [
  [1, 'Learn RoamWise: the app, the village atlas and featured villages', 'Explain RoamWise in 30 seconds to the AI coach.'],
  [2, 'Learn both call scripts and listen to 2 recorded calls', 'Say the property and corporate scripts aloud without reading.'],
  [3, 'Practise diagnosing: open questions, listening, reflecting', '3 roleplays with the AI coach scored 6/10 or more.'],
  [4, 'Practise every objection in the playbook', 'Answer each objection in a roleplay.'],
  [5, 'First 5 real property calls, with a buddy listening', 'Log the 5 calls.'],
  [6, 'Review one good call and one hard call', 'Write down two things to improve.'],
  [8, '10 property calls', '2 owners send photos and rates.'],
  [9, 'Research 20 companies in Delhi NCR and Chandigarh', '20 leads with a named HR or admin contact.'],
  [10, 'First 5 corporate calls', 'Book 1 follow-up meeting.'],
  [11, 'Follow up on WhatsApp and email', 'Every open lead has a next step and a date.'],
  [12, 'Set up listings for owners who sent photos', 'Send 2 listings to owners for approval.'],
  [13, 'Review week 2 with Mohit (20 minutes)', 'Agree targets for weeks 3 and 4.'],
];
export const planTasks = (start) => PLAN.map(([d, title, detail]) => ({ title: 'Day ' + d + ': ' + title, detail, due: addDays(start, d - 1) }));

async function budget(env, deps, kind) {
  const kv = env.RW_KV; if (!kv) return false;
  const key = 'team:ai:' + new Date(deps.now ? deps.now() : Date.now()).toISOString().slice(0, 10) + ':' + kind;
  const used = Number((await kv.get(key)) || 0);
  if (used >= CAPS[kind]) return false;
  await kv.put(key, String(used + 1), { expirationTtl: 3 * DAY / 1000 });
  return true;
}
const outText = (r) => (r && (r.response || r.result || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content))) || '';
async function run(env, messages, maxTokens) {
  const r = await Promise.race([env.AI.run(MODEL(env), { messages, max_tokens: maxTokens }), new Promise((_, rej) => setTimeout(() => rej(new Error('ai_timeout')), 20000))]);
  return String(outText(r)).trim();
}
async function guarded(env, deps, kind, messages, maxTokens) {
  if (!teamAiOn(env)) return { ok: false, reason: 'off' };
  if (!(await budget(env, deps, kind))) return { ok: false, reason: 'cap' };
  try { const text = await (deps.runAi || run)(env, messages, maxTokens); return text ? { ok: true, text: text.slice(0, 1500) } : { ok: false, reason: 'empty' }; }
  catch (_) { return { ok: false, reason: 'error' }; }
}

export async function aiScreen(env, deps, m, rules) {
  return guarded(env, deps, 'screen', [
    { role: 'system', content: 'You help the founder of RoamWise, a Himalayan travel startup in Almora, read internship applications. He wants people from Kumaon who like tourism, hospitality, sales, accounts or admin, are willing to travel, deliver without excuses and are not chasing money or show. Write 2 short sentences on fit, then "Ask: " and one interview question. Never decide; never comment on looks, religion, caste, gender or family.' },
    { role: 'user', content: 'Name: ' + m.name + '\nTrack: ' + m.track + '\nCollege: ' + (m.college || '') + '\nAbout: ' + (m.note || '') + '\nRule score: ' + rules.score + '/100 (' + rules.reasons.join('; ') + ')' },
  ], 160);
}

const SCENES = {
  property: 'You are Pushpa ji, owner of a 4-room homestay near Kausani. You are polite but busy and doubtful: you already list on Booking.com, you worry about commission, and apps confuse you. Answer in short spoken Hindi-English mix. Raise one objection at a time. Agree to send photos only if the caller asks good questions about your empty months and makes it easy.',
  corporate: 'You are Rahul, HR manager at a 120-person software company in Gurugram. You are busy, you used a travel agent last year, and budget is tight. Answer briefly, like a real call. Raise one objection at a time. Agree to a 20-minute meeting only if the caller asks about last year\'s offsite and what went wrong.',
};
export async function coach(env, deps, { scene, history, msg, score }) {
  const sys = SCENES[scene] || SCENES.property;
  const past = (Array.isArray(history) ? history : []).slice(-12).map((h) => ({ role: h.role === 'ai' ? 'assistant' : 'user', content: String(h.text || '').slice(0, 600) }));
  if (score) {
    return guarded(env, deps, 'coach', [
      { role: 'system', content: 'You are a kind, honest sales coach at RoamWise. Score the trainee\'s call out of 10 against: open questions before pitching, listening and reflecting, handling objections calmly, a clear next step with a date. Reply as: "Score: N/10", then "Good:" one line, "Try:" one line.' },
      { role: 'user', content: 'Scenario: ' + scene + '\n' + past.map((p) => (p.role === 'user' ? 'Trainee: ' : 'Customer: ') + p.content).join('\n') },
    ], 160);
  }
  return guarded(env, deps, 'coach', [{ role: 'system', content: sys + ' Stay in character. Never say you are an AI. Reply in at most 2 sentences.' }, ...past, { role: 'user', content: String(msg || '').slice(0, 600) }], 120);
}

export async function logFeedback(env, deps, m, summary) {
  return guarded(env, deps, 'log', [
    { role: 'system', content: 'You are the daily manager for RoamWise interns (sales, accounts, admin, travel research). Read today\'s log and reply in 3 short lines: "Good:" what went well, "Try:" one specific thing to do better, "Tomorrow:" the single most useful next task. Be warm, direct and specific; no generic praise.' },
    { role: 'user', content: (m.track ? 'Track: ' + m.track + '\n' : '') + 'Log: ' + String(summary).slice(0, 1500) },
  ], 140);
}
