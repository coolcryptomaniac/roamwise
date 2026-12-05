/* worker/lib/smtp.js — send one email over SMTP with implicit TLS (port 465) from the Worker (5 Dec 2026).
 * Uses the same Google account + app password the GitHub Actions already send the daily update with
 * (repository secrets MAIL_USERNAME / MAIL_APP_PASSWORD, copied to the Worker as SMTP_USER / SMTP_PASS by
 * .github/workflows/deploy-worker.yml). Free, no new provider. Google's limit: ~2,000 mails a day on Workspace.
 * `connect` (cloudflare:sockets) is loaded only when a mail is sent, so Node tests never import it. Never throws. */

const b64 = (s) => { const bytes = new TextEncoder().encode(String(s)); let bin = ''; for (const x of bytes) bin += String.fromCharCode(x); return btoa(bin); };
const wrap = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const encWord = (s) => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + b64(s) + '?=';
const addr = (s) => String(s || '').replace(/[\r\n<>]/g, '').trim();

/* The RFC 5322 message: text (and html when given) as base64 UTF-8 parts. Exported for tests. */
export function buildMessage({ from, fromName, to, replyTo, subject, text, html, unsubUrl, date, id }) {
  const head = [
    'From: ' + encWord(fromName || 'RoamWise') + ' <' + addr(from) + '>', 'To: <' + addr(to) + '>',
    ...(replyTo ? ['Reply-To: <' + addr(replyTo) + '>'] : []), 'Subject: ' + encWord(String(subject || '').replace(/[\r\n]+/g, ' ')),
    'Date: ' + (date || new Date()).toUTCString().replace('GMT', '+0000'), 'Message-ID: <' + (id || Date.now().toString(36)) + '@roamwise.co.in>', 'MIME-Version: 1.0',
    ...(unsubUrl ? ['List-Unsubscribe: <' + unsubUrl.replace(/[\r\n>]/g, '') + '>', 'List-Unsubscribe-Post: List-Unsubscribe=One-Click'] : []),
  ];
  const part = (type, body) => 'Content-Type: ' + type + '; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + wrap(b64(body));
  if (!html) return head.join('\r\n') + '\r\n' + part('text/plain', text || '');
  const bnd = 'rw' + (id || Date.now().toString(36));
  return head.join('\r\n') + '\r\nContent-Type: multipart/alternative; boundary="' + bnd + '"\r\n\r\n--' + bnd + '\r\n' + part('text/plain', text || '') + '--' + bnd + '\r\n' + part('text/html', html) + '--' + bnd + '--\r\n';
}

export const smtpReady = (env) => !!(env && env.SMTP_USER && env.SMTP_PASS);

export async function sendSmtp(env, m, deps = {}) {
  if (!smtpReady(env)) return { ok: false, reason: 'not_configured' };
  let socket;
  try {
    const connect = deps.connect || (await import('cloudflare:sockets')).connect;
    socket = connect({ hostname: env.SMTP_HOST || 'smtp.gmail.com', port: Number(env.SMTP_PORT) || 465 }, { secureTransport: 'on', allowHalfOpen: false });
    const writer = socket.writable.getWriter(), reader = socket.readable.getReader(), dec = new TextDecoder();
    let buf = '';
    const reply = async () => { // one full (possibly multi-line) reply -> code
      for (;;) {
        const lines = buf.split('\r\n');
        for (let i = 0; i < lines.length - 1; i++) if (/^\d{3} /.test(lines[i])) { buf = lines.slice(i + 1).join('\r\n'); return Number(lines[i].slice(0, 3)); }
        const { value, done } = await reader.read();
        if (done) throw new Error('closed');
        buf += dec.decode(value, { stream: true });
      }
    };
    const say = async (line, want) => { await writer.write(new TextEncoder().encode(line + '\r\n')); const c = await reply(); if (c !== want) throw new Error('smtp ' + c + ' after ' + line.split(' ')[0]); };
    if ((await reply()) !== 220) throw new Error('greeting');
    await say('EHLO roamwise.co.in', 250);
    await say('AUTH LOGIN', 334); await say(b64(env.SMTP_USER), 334); await say(b64(env.SMTP_PASS), 235);
    await say('MAIL FROM:<' + addr(env.SMTP_USER) + '>', 250);
    await say('RCPT TO:<' + addr(m.to) + '>', 250);
    await say('DATA', 354);
    const msg = buildMessage({ from: env.SMTP_USER, fromName: env.SMTP_FROM_NAME || 'RoamWise', replyTo: 'support@roamwise.co.in', ...m, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8) });
    await say(msg.replace(/\r\n\./g, '\r\n..') + '\r\n.', 250);
    try { await writer.write(new TextEncoder().encode('QUIT\r\n')); } catch (_) { /* done anyway */ }
    return { ok: true, provider: 'smtp' };
  } catch (e) {
    return { ok: false, reason: /535|auth/i.test(String(e && e.message)) ? 'auth' : 'error', detail: String((e && e.message) || e).slice(0, 80) };
  } finally { try { socket && socket.close(); } catch (_) { /* closed */ } }
}
