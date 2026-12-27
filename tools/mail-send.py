#!/usr/bin/env python3
# entrosana mail sender for the Hub: reads JSON {to, subject, text[, reply_to]} on
# stdin and sends it FROM SMTP_USER TO the given address. Without reply_to the
# answer goes to the contributors' mailbox; the contact form of entrosana.com
# (POST /api/contact, 2026-11-16) passes the visitor's address instead. It took
# over from contact-send.py, the sender of the old site server on e14.
# Credentials: ~/.config/entrosana-smtp.env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS).
# exit codes: 0 sent · 2 unconfigured · 1 send failure or bad input
import json, os, re, smtplib, sys
from email.message import EmailMessage
from pathlib import Path

ENV = Path.home() / ".config" / "entrosana-smtp.env"
if not ENV.exists():
    print("unconfigured: missing ~/.config/entrosana-smtp.env", file=sys.stderr); sys.exit(2)
cfg = {}
for line in ENV.read_text().splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1); cfg[k.strip()] = v.strip()
user, pw = cfg.get("SMTP_USER"), cfg.get("SMTP_PASS")
if not user or not pw:
    print("unconfigured: SMTP_USER/SMTP_PASS missing", file=sys.stderr); sys.exit(2)

# Dieselbe Regel wie EMAIL in api/contributions.mjs (2026-12-27, Audit Fund 5): ein Postfach, also kein Leerraum und
# keines der Zeichen , ; : < > " ( ) [ ] \ , aus denen smtplib mehrere Empfänger oder einen anderen läse. fullmatch,
# weil «$» in Python auch vor einem abschliessenden Zeilenende passt.
# Zweite Runde (C3): auch kein «=?» (ein kodiertes Wort nach RFC 2047, das Python beim Lesen des Kopfes entschlüsselt)
# und keine Steuer- oder unsichtbaren Zeichen. Und der Umschlag trägt unten genau diese eine geprüfte Adresse.
_NO = r"@\s,;:<>\"()\[\]\\\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff"
ADDR = re.compile(r"(?!.*=\?)[^" + _NO + r"]{1,64}@[^" + _NO + r"]{1,189}\.[A-Za-z]{2,}")
try:
    data = json.loads(sys.stdin.read(32768))
    to = str(data.get("to", ""))[:254]
    # Betreff ohne Steuerzeichen (zweite Runde, C10): EmailMessage nimmt keinen Kopf mit einem Zeichen, das Python als
    # Zeilenende liest (str.splitlines: auch U+001C bis U+001E, U+0085, U+2028 und U+2029).
    subject = re.sub(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]+", " ", str(data.get("subject", "")))[:200].strip()
    text = str(data.get("text", ""))[:8000]
    reply_to = str(data.get("reply_to") or "").strip()[:254]
    if not ADDR.fullmatch(to) or not subject or not text or (reply_to and not ADDR.fullmatch(reply_to)):
        print("bad input", file=sys.stderr); sys.exit(1)
    m = EmailMessage()
    m["From"] = user
    m["To"] = to
    m["Subject"] = subject
    m["Reply-To"] = reply_to or cfg.get("MAIL_REPLY_TO", "sygnif@entrosana.com")   # sonst das Beitragspostfach, sortiert von SYGNIF
    m["Auto-Submitted"] = "auto-generated"
    m.set_content(text)
    with smtplib.SMTP(cfg.get("SMTP_HOST", "smtp.protonmail.ch"), int(cfg.get("SMTP_PORT", "587")), timeout=20) as s:
        # to_addrs: der Empfänger ist die geprüfte Adresse, nicht, was smtplib aus dem Kopf «To» liest (dort wird entschlüsselt und geteilt).
        s.starttls(); s.login(user, pw); s.send_message(m, to_addrs=[to])
    print("sent")
except Exception as e:
    print(f"send failure: {e}", file=sys.stderr); sys.exit(1)
