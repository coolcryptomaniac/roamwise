#!/usr/bin/env python3
"""Read the newest HDFC InstaAlert in the RoamWise mailbox and print the available balance as JSON (10 Dec 2026).

Read-only: IMAP over TLS, the mailbox is opened read-only (EXAMINE) so nothing is marked read or changed.
Env: BANK_MAIL_USERNAME + BANK_MAIL_APP_PASSWORD (the founder's Gmail where HDFC InstaAlerts arrive, 10 Dec 2026),
     falling back to MAIL_USERNAME + MAIL_APP_PASSWORD. HDFC_ACCOUNT_LAST4 (last 4 digits of the RoamWise current account)
     is required for a personal inbox: only alerts that name that account count, so personal accounts and cards never mix in.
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

def for_account(text, last4):
    if not last4:
        return True
    t = re.sub(r'\s+', ' ', text or '')
    if re.search(r'credit card', t, re.I):
        return False
    return re.search(r'(?:X|x|\*){2,}\s*' + re.escape(last4) + r'\b|ending\s*(?:with\s*)?' + re.escape(last4) + r'\b', t) is not None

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
        t = sys.stdin.read(); l4 = sys.argv[2] if len(sys.argv) > 2 else ''
        print(json.dumps({'balance': parse(t) if for_account(t, l4) else None})); return
    user, pw = os.environ.get('BANK_MAIL_USERNAME'), os.environ.get('BANK_MAIL_APP_PASSWORD')
    personal = bool(user and pw)
    if not personal:
        user, pw = os.environ.get('MAIL_USERNAME'), os.environ.get('MAIL_APP_PASSWORD')
    last4 = re.sub(r'\D', '', os.environ.get('HDFC_ACCOUNT_LAST4', ''))[-4:]
    if personal and len(last4) != 4:
        print('HDFC_ACCOUNT_LAST4 is needed when reading a personal inbox', file=sys.stderr); sys.exit(4)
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
        txt = body_text(msg)
        if not for_account(txt, last4):
            continue
        bal = parse(txt)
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
