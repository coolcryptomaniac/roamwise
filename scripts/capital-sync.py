#!/usr/bin/env python3
"""Read the newest HDFC InstaAlert in the RoamWise mailbox and print the available balance as JSON (10 Dec 2026).

Read-only: IMAP over TLS, the mailbox is opened read-only (EXAMINE) so nothing is marked read or changed.
Env: MAIL_USERNAME, MAIL_APP_PASSWORD (the Google account the Actions already mail from).
Prints {"balance": 12345, "at": "...Z", "source": "hdfc-email", "msgDate": "..."} or exits 3 when no alert is found.
The parsing mirrors worker/lib/capital-guard.js parseBankAlert (tests/capital-guard.test.mjs checks both)."""
import email, html, imaplib, json, math, os, re, sys
from email.utils import parsedate_to_datetime
from datetime import date, timedelta, timezone

BAL = re.compile(r'(?:avl\.?|available|avail\.?|a/c)\s*(?:bal(?:ance)?|bal\.)\b[^₹]{0,60}?(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)', re.I)
BAL2 = re.compile(r'(?:balance)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)', re.I)

def parse(text):
    t = re.sub(r'\s+', ' ', text or '')
    m = BAL.search(t) or BAL2.search(t)
    return int(math.floor(float(m.group(1).replace(',', '')) + 0.5)) if m else None

def body_text(msg):
    parts = []
    for p in (msg.walk() if msg.is_multipart() else [msg]):
        ct = p.get_content_type()
        if ct not in ('text/plain', 'text/html'):
            continue
        try:
            s = p.get_payload(decode=True).decode(p.get_content_charset() or 'utf-8', 'replace')
        except Exception:
            continue
        if ct == 'text/html':
            s = html.unescape(re.sub(r'<[^>]+>', ' ', s))
        parts.append(s)
    return ' '.join(parts)

def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--parse':  # test hook: parse stdin
        print(json.dumps({'balance': parse(sys.stdin.read())})); return
    user, pw = os.environ.get('MAIL_USERNAME'), os.environ.get('MAIL_APP_PASSWORD')
    if not user or not pw:
        print('MAIL_USERNAME / MAIL_APP_PASSWORD missing', file=sys.stderr); sys.exit(2)
    M = imaplib.IMAP4_SSL('imap.gmail.com', 993)
    M.login(user, pw)
    M.select('"[Gmail]/All Mail"', readonly=True)
    typ, data = M.search(None, '(SINCE "%s")' % (date.today() - timedelta(days=10)).strftime('%d-%b-%Y'), '(OR FROM "hdfcbank" SUBJECT "HDFC Bank")')
    ids = (data[0] or b'').split()
    best = None
    for i in reversed(ids[-40:]):
        typ, d = M.fetch(i, '(RFC822)')
        msg = email.message_from_bytes(d[0][1])
        bal = parse(body_text(msg))
        if bal is None:
            continue
        try:
            at = parsedate_to_datetime(msg['Date']).astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
        except Exception:
            continue
        if best is None or at > best['at']:
            best = {'balance': bal, 'at': at, 'source': 'hdfc-email'}
    M.logout()
    if not best:
        print('no HDFC balance alert in the last 10 days', file=sys.stderr); sys.exit(3)
    print(json.dumps(best))

if __name__ == '__main__':
    main()
