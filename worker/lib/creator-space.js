/* Creator Space (founder, 29 Dec 2026): each Creator Circle ambassador runs their own page, so the founder
 * does not have to chase anyone.
 *
 *   GET  /shop/creators/space?c=<id>&t=<token>   the creator's own page (signed link, 180 days)
 *   POST /shop/creators/space                    act=post (add a reel/story link), act=profile, act=leave
 *   POST /shop/creators/space-link {email}       emails a fresh link to an active creator with that email
 *
 * What a creator can do here: see their code, link, orders and unpaid commission; add the links of the reels and
 * stories they posted this month (the desk shows them to the founder, who still credits by hand); copy a ready
 * share kit; ask for reel ideas for their city (/creator/brief); update handle and bio; leave the Circle.
 * Nothing here credits RoamWise Cash, grants Pro or changes a code's discount: crediting stays on the desk. */
import { json } from './http.js';
import { signLink, verifyLink, normEmail, validEmail } from './wallet-core.js';
import { alertFounder } from './qikink-wallet-alert.js';
import { overLimit, clientIp } from './rate-limit.js';
import { setCodeOff } from './shop-discount.js';
import { sendMail } from './mailer.js';
import { readStore, writeStore, esc, clean, monthOf, inr, page, TERMS, unpaidCommission } from './shop-creators.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const SITE = 'https://roamwise.co.in';
export const IG = 'roamwise_ai';
const POST_HOSTS = /^https:\/\/(www\.)?(instagram\.com|youtube\.com|youtu\.be|facebook\.com|x\.com|twitter\.com|threads\.net)\//i;
const MAX_POSTS = 30;

export const spaceLink = async (env, id, nowMs) => API + '/shop/creators/space?c=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-space', id, nowMs + 180 * 86400000));

/* A link the creator pasted, or '' when it is not a post on a known social site. */
export function postUrl(v) {
  const s = String(v || '').trim().slice(0, 300);
  if (!POST_HOSTS.test(s) || /[\s<>"']/.test(s)) return '';
  try { const u = new URL(s); u.hash = ''; return u.toString(); } catch (_) { return ''; }
}
export const monthCounts = (m) => {
  const p = (m && m.posts) || [];
  return { reels: p.filter((x) => x.kind === 'reel').length, stories: p.filter((x) => x.kind === 'story').length };
};
export const shareCaption = (c) => 'Planning my next Himalayan trip with @' + IG + ' 🏔️ Use my code ' + c.code + ' for ' + Math.round(TERMS.followerPct * 100) + '% off: ' + SITE.replace('https://', '') + '/shop/?code=' + c.code + '\n#Collaboration #RoamWise #' + c.city.split(',')[0].replace(/[^A-Za-z]/g, '');

function view(c, t, month, note) {
  const m = c.months[month] || {}, n = monthCounts(m), sales = (c.sales || []).filter((s) => !s.own && !s.void);
  const hidden = '<input type="hidden" name="c" value="' + esc(c.id) + '"><input type="hidden" name="t" value="' + esc(t) + '">';
  const goal = (have, need) => (have >= need ? '✅ ' : '') + have + ' of ' + need;
  const posts = ((m.posts) || []).map((p) => '<li>' + (p.kind === 'reel' ? 'Reel' : 'Story') + ': <a href="' + esc(p.url) + '" rel="noopener">' + esc(p.url.replace(/^https:\/\/(www\.)?/, '').slice(0, 48)) + '</a></li>').join('');
  const history = Object.keys(c.months).sort().reverse().filter((k) => c.months[k].credited).map((k) => '<li>' + k + ': ' + inr(c.months[k].credited) + ' RoamWise Cash</li>').join('');
  const cap = shareCaption(c), link = SITE + '/shop/?code=' + c.code;
  return page('Your Creator Space', (note ? '<section><b>' + esc(note) + '</b></section>' : '')
    + '<p>' + esc(c.name) + ' · ambassador for <b>' + esc(c.city) + '</b></p>'
    + '<section><small>Your code</small><div style="font:900 28px system-ui;letter-spacing:.06em">' + esc(c.code) + '</div><small>Followers get ' + Math.round(TERMS.followerPct * 100) + '% off; you earn ' + Math.round(TERMS.commission * 100) + '% of their orders as RoamWise Cash.</small><br>'
    + '<button type="button" data-copy="' + esc(link) + '">Copy my link</button><button type="button" class="quiet" data-copy="' + esc(cap) + '">Copy a caption</button></section>'
    + '<section><b>This month (' + month + ')</b><br>Reels: ' + goal(n.reels, TERMS.minReels) + ' · Stories: ' + goal(n.stories, TERMS.minStories)
    + '<br><small>' + (m.base ? 'This month\'s ' + inr(m.base) + ' is credited. Thank you!' : 'Reach both goals and Mohit credits ' + inr(TERMS.base) + ' RoamWise Cash after checking the posts.') + '</small>'
    + (posts ? '<ul>' + posts + '</ul>' : '')
    + '<form method="post" action="/shop/creators/space">' + hidden + '<input type="hidden" name="act" value="post"><input name="url" type="url" required placeholder="Paste the reel or story link" style="width:100%"><br>'
    + '<label><input type="radio" name="kind" value="reel" checked style="width:auto"> Reel</label> <label><input type="radio" name="kind" value="story" style="width:auto"> Story</label><br><button type="submit">Add this post</button></form>'
    + '<small>Tag @' + IG + ', invite @' + IG + ' as a collaborator on reels, and add #Collaboration.</small></section>'
    + '<section><b>Orders on your code</b><br>' + sales.length + ' orders · ' + inr(sales.reduce((s, x) => s + x.rupees, 0)) + ' in all · commission waiting: ' + inr(unpaidCommission(c))
    + (history ? '<br><small>Credited so far:</small><ul>' + history + '</ul>' : '') + '<small>RoamWise Cash is for the RoamWise shop only and lapses ' + TERMS.creditDays + ' days after it is credited.</small></section>'
    + '<section><b>Reel ideas</b><br><small>Villages you can reach by road, with a hook, shots and a caption carrying your code.</small><br>'
    + '<label>Hours on the road <input id="hrs" inputmode="numeric" value="10"></label><button type="button" id="ideas">Get ideas</button><div id="out"></div></section>'
    + '<section><b>Your profile</b><form method="post" action="/shop/creators/space">' + hidden + '<input type="hidden" name="act" value="profile">'
    + '<label>Instagram<br><input name="handle" value="' + esc(c.handle) + '" style="width:100%"></label><br><label>About you<br><textarea name="about" maxlength="300" rows="3" style="width:100%;border-radius:10px;background:#1b1630;color:#fff;border:1px solid #444;padding:10px;font:inherit">' + esc(c.about || '') + '</textarea></label><br><button type="submit" class="quiet">Save</button></form></section>'
    + '<details><summary><small>Leave the Creator Circle</small></summary><form method="post" action="/shop/creators/space">' + hidden + '<input type="hidden" name="act" value="leave"><label><input type="checkbox" name="sure" required style="width:auto"> I want to leave. My code stops working and ' + esc(c.city) + ' opens for someone else.</label><br><button type="submit" class="quiet">Leave</button></form></details>'
    + '<script>document.querySelectorAll("[data-copy]").forEach(function(b){b.onclick=function(){navigator.clipboard&&navigator.clipboard.writeText(b.dataset.copy);b.textContent="Copied ✓"}});'
    + 'document.getElementById("ideas").onclick=function(){var o=document.getElementById("out");o.textContent="Finding villages…";fetch(' + JSON.stringify(API + '/creator/brief?city=' + encodeURIComponent(c.city.split(',')[0]) + '&code=' + encodeURIComponent(c.code) + '&hours=') + '+encodeURIComponent(document.getElementById("hrs").value||10)).then(function(r){return r.json()}).then(function(d){var b=d.briefs||[];if(!b.length){o.textContent=d.message||"No villages in that time. Try more hours.";return}o.innerHTML="";b.forEach(function(x){var p=document.createElement("pre");p.textContent=[x.village+(x.road?" · "+x.road:""),"Hook: "+x.hook,"Shots: "+(x.shots||[]).join(" / "),"Caption: "+x.caption].join("\\n");o.appendChild(p)});var cr=document.createElement("small");cr.innerHTML="Road times © <a href=\\"https://mappls.world\\">MAPPLS</a>";o.appendChild(cr)}).catch(function(){o.textContent="No connection. Try again."})};</script>');
}

export async function handleSpace(request, env, path, deps = {}) {
  const now = deps.now ? deps.now() : new Date(), nowMs = now.getTime(), u = new URL(request.url);

  if (path === 'shop/creators/space-link' && request.method === 'POST') {
    if (await (deps.overLimit || overLimit)('creator-space-link', clientIp(request), 5, 3600)) return json({ error: 'slow', message: 'Please try again in a little while.' }, 429);
    let b; try { b = await request.json(); } catch (_) { b = {}; }
    const email = normEmail(b && b.email);
    const reply = json({ ok: true, message: 'If that email belongs to a Creator Circle ambassador, a link to their Creator Space is on its way.' });
    if (!validEmail(email)) return reply;
    const d = await readStore(env), c = d && Object.values(d.creators).find((x) => x.status === 'active' && normEmail(x.email) === email);
    if (!c) return reply;
    const link = await spaceLink(env, c.id, nowMs);
    await (deps.sendMail || sendMail)(env, { to: c.email, subject: 'Your RoamWise Creator Space', text: 'Hi ' + c.name.split(' ')[0] + ',\n\nHere is your Creator Space: your code, your orders, your posts this month and reel ideas.\n' + link + '\n\nKeep this link private. It works for 180 days, and you can ask for a new one at ' + SITE + '/circle/ any time.\n\nMohit Pandey\nFounder, RoamWise',
      html: '<p>Hi ' + esc(c.name.split(' ')[0]) + ',</p><p>Here is your Creator Space: your code, your orders, your posts this month and reel ideas.</p><p><a href="' + esc(link) + '">Open my Creator Space</a></p><p>Keep this link private. It works for 180 days, and you can ask for a new one at ' + SITE + '/circle/ any time.</p><p>Mohit Pandey<br>Founder, RoamWise</p>' }).catch(() => null);
    return reply;
  }

  if (path !== 'shop/creators/space' || !(request.method === 'GET' || request.method === 'POST')) return json({ error: 'not_found' }, 404);
  let f = null;
  if (request.method === 'POST') { try { f = await request.formData(); } catch (_) { return page('Try again', '<p>Could not read the form.</p>', 400); } }
  const id = clean(f ? f.get('c') : u.searchParams.get('c'), 30).replace(/[^a-z0-9]/gi, ''), t = String((f ? f.get('t') : u.searchParams.get('t')) || '');
  if (!id || !(await verifyLink(env.WALLET_LINK_SECRET, 'creator-space', id, t, nowMs))) return page('Link not valid', '<p>This link has expired. Ask for a new one at <a class="btn" href="' + SITE + '/circle/#space">roamwise.co.in/circle</a></p>', 403);
  const d = await readStore(env);
  if (!d) return page('Try again', '<p>Your Creator Space is unavailable for a moment.</p>', 503);
  const c = d.creators[id];
  if (!c || c.status !== 'active') return page('Creator Space closed', '<p>This partnership has ended. Thank you for everything you made with RoamWise.</p>', 410);
  const month = monthOf(now);
  let note = '';
  if (f) {
    const act = String(f.get('act') || '');
    if (act === 'post') {
      const url = postUrl(f.get('url')), kind = f.get('kind') === 'story' ? 'story' : 'reel';
      const m = c.months[month] || (c.months[month] = {}), posts = m.posts || (m.posts = []);
      if (!url) note = 'Please paste the full link of the post (Instagram, YouTube, Facebook, X or Threads).';
      else if (posts.some((p) => p.url === url)) note = 'That post is already on your list.';
      else if (posts.length >= MAX_POSTS) note = 'That is plenty for this month. Thank you!';
      else { posts.push({ url, kind, at: now.toISOString() }); await writeStore(env, d); note = (kind === 'reel' ? 'Reel' : 'Story') + ' added. Mohit sees it on the desk.'; }
    } else if (act === 'profile') {
      const handle = clean(f.get('handle'), 60).replace(/^@+/, '').replace(/[^A-Za-z0-9._]/g, '');
      if (handle) c.handle = handle;
      c.about = clean(f.get('about'), 300);
      await writeStore(env, d); note = 'Saved.';
    } else if (act === 'leave' && f.get('sure')) {
      c.status = 'ended'; c.endedAt = now.toISOString(); c.endedBy = 'creator';
      await setCodeOff(env, c.code, true); await writeStore(env, d);
      try { await (deps.alertFounder || alertFounder)(env, { subject: 'Creator left: ' + c.name + ' (' + c.city + ')', short: c.name + ' left the Creator Circle. ' + c.city + ' is free again.', text: c.name + ' left the Creator Circle from their Creator Space. Their code ' + c.code + ' is off and ' + c.city + ' is open again.' }); } catch (_) { /* recorded */ }
      return page('You have left the Creator Circle', '<p>Your code ' + esc(c.code) + ' is off and ' + esc(c.city) + ' is open again. Thank you for everything you made with RoamWise. Any RoamWise Cash already credited stays in your wallet until it lapses.</p>');
    }
  }
  return view(c, t, month, note);
}
