#!/usr/bin/env python3
"""Read the newest HDFC InstaAlert in the RoamWise mailbox and print the available balance as JSON (10 Dec 2026).

Read-only: IMAP over TLS, the mailbox is opened read-only (EXAMINE) so nothing is marked read or changed.
Env: BANK_MAIL_USERNAME + BANK_MAIL_APP_PASSWORD (the founder's Gmail where HDFC InstaAlerts arrive, 10 Dec 2026),
     falling back to MAIL_USERNAME + MAIL_APP_PASSWORD. HDFC_ACCOUNT_LAST4 (last 4 digits of the RoamWise current account)
     is required for a personal inbox: only alerts that name that account count, so personal accounts and cards never mix in.
Prints {"balance": 12345, "at": "...Z", "source": "hdfc-email", "msgDate": "..."} or exits 3 when no alert is found.
The parsing mirrors worker/lib/capital-guard.js parseBankAlert (tests/capital-guard.test.mjs checks both)."""
import email, hashlib, html, imaplib, json, math, os, re, sys
from email.utils import parsedate_to_datetime
from datetime import date, timedelta, timezone

BAL = re.compile(r'(?:avl\.?|available|avail\.?|a/c)\s*(?:bal(?:ance)?|bal\.)\b[^₹]{0,60}?(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)', re.I)
BAL2 = re.compile(r'(?:balance)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)', re.I)

def parse(text):
    t = re.sub(r'\s+', ' ', text or '')
    m = BAL.search(t) or BAL2.search(t)
    return int(math.floor(float(m.group(1).replace(',', '')) + 0.5)) if m else None

TXN = re.compile(r'(?:Rs\.?|INR|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:has been|is|was)?\s*(debited|credited)', re.I)
TXN2 = re.compile(r'(debited|credited)\s*(?:with|by|for)?\s*(?:Rs\.?|INR|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)', re.I)
LOW = re.compile(r'balance[^.]{0,80}?(?:below|less than|fallen|dropped)', re.I)

def rup(x):
    return int(math.floor(float(x.replace(',', '')) + 0.5))

def classify(text):
    """-> {'kind': 'balance'|'txn'|'low', ...} or None. A mail with an available balance is a balance anchor."""
    t = re.sub(r'\s+', ' ', text or '')
    b = parse(t)
    if b is not None:
        return {'kind': 'low' if LOW.search(t) else 'balance', 'balance': b}
    m = TXN.search(t)
    if m:
        amt, d = rup(m.group(1)), m.group(2).lower()
    else:
        m = TXN2.search(t)
        if not m:
            return {'kind': 'low'} if LOW.search(t) else None
        d, amt = m.group(1).lower(), rup(m.group(2))
    return {'kind': 'txn', 'amount': amt if d == 'credited' else -amt}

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
        c = classify(t) if for_account(t, l4) else None
        print(json.dumps({'balance': c.get('balance') if c and c['kind'] != 'txn' else None, 'event': c})); return
    user, pw = os.environ.get('BANK_MAIL_USERNAME'), os.environ.get('BANK_MAIL_APP_PASSWORD')
    personal = bool(user and pw)
    if not personal:
        user, pw = os.environ.get('MAIL_USERNAME'), os.environ.get('MAIL_APP_PASSWORD')
    last4 = re.sub(r'\D', '', os.environ.get('HDFC_ACCOUNT_LAST4', ''))[-4:]
    if personal and len(last4) != 4:
        print('HDFC_ACCOUNT_LAST4 is needed when reading a personal inbox', file=sys.stderr); sys.exit(4)
    if not user or not pw:
        print('MAIL_USERNAME / MAIL_APP_PASSWORD missing', file=sys.stderr); sys.exit(2)
    M = imaplib.IMAP4_SSL('imap.gmail.com', 993, timeout=60)
    M.login(user, pw)
    M.select('"[Gmail]/All Mail"', readonly=True)
    # Gmail's own search (X-GM-RAW): only InstaAlerts, only this account, last 16 days -> a few dozen mails at most.
    q = 'from:(alerts@hdfcbank.bank.in OR alerts@hdfcbank.net OR alerts@hdfcbank.com) newer_than:16d' + (' "' + last4 + '"' if last4 else '')
    typ, data = M.uid('SEARCH', 'X-GM-RAW', '"' + q.replace('"', '\\"') + '"')
    ids = (data[0] or b'').split()[-200:]
    print('alerts found: %d' % len(ids), file=sys.stderr)
    msgs = []
    for k in range(0, len(ids), 50):
        typ, d = M.uid('FETCH', b','.join(ids[k:k + 50]), '(BODY.PEEK[])')
        msgs += [email.message_from_bytes(x[1]) for x in d if isinstance(x, tuple)]
    events, seen = [], set()
    for n, msg in enumerate(msgs):
        mid = (msg['Message-ID'] or '').strip() or str(n)
        if mid in seen:
            continue
        seen.add(mid)
        txt = body_text(msg)
        if not for_account(txt, last4):
            continue
        c = classify(txt)
        if not c:
            continue
        try:
            at = parsedate_to_datetime(msg['Date']).astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
        except Exception:
            continue
        c.update({'at': at, 'id': hashlib.sha256(mid.encode()).hexdigest()[:16]})
        events.append(c)
    M.logout()
    events.sort(key=lambda e: e['at'])
    print('for this account: %d balance, %d low-balance, %d transaction alerts' % tuple(sum(1 for e in events if e['kind'] == k) for k in ('balance', 'low', 'txn')), file=sys.stderr)
    if not events:
        print('no HDFC alerts for this account in the last 16 days', file=sys.stderr); sys.exit(3)
    anchors = [e for e in events if e['kind'] in ('balance', 'low') and 'balance' in e]
    out = {'source': 'hdfc-email', 'events': events[-200:]}
    if anchors:
        out.update({'balance': anchors[-1]['balance'], 'at': anchors[-1]['at']})
    print(json.dumps(out))

if __name__ == '__main__':
    main()
