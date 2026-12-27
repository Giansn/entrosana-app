#!/usr/bin/env python3
# entrosana mail sender for the Hub: reads JSON {to, subject, text[, reply_to]} on
# stdin and sends it FROM SMTP_USER TO the given address. Without reply_to the
# answer goes to the contributors' mailbox; the contact form of entrosana.com
# (POST /api/contact, 2026-11-16) passes the visitor's address instead. It took
# over from contact-send.py, the sender of the old site server on e14.
# Credentials: ~/.config/entrosana-smtp.env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS).
# exit codes: 0 sent · 2 unconfigured · 1 send failure or bad input
# On failure it prints ONE line on stderr and nothing else (third round, 2026-12-27, item E4): the class of the failure
# and, where the mail server named one, its code: «SMTPRecipientsRefused 550», «TimeoutError», «BadInput»,
# «Unconfigured». Nothing of the server's text and nothing of the recipient: the API writes this line into the
# permanent record, and a mail server likes to repeat the address in its answer, in spellings no mask recognises.
import json, os, re, smtplib, sys
from email.message import EmailMessage
from pathlib import Path

ENV = Path.home() / ".config" / "entrosana-smtp.env"
if not ENV.exists():
    print("Unconfigured", file=sys.stderr); sys.exit(2)   # ~/.config/entrosana-smtp.env fehlt
cfg = {}
for line in ENV.read_text().splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1); cfg[k.strip()] = v.strip()
user, pw = cfg.get("SMTP_USER"), cfg.get("SMTP_PASS")
if not user or not pw:
    print("Unconfigured", file=sys.stderr); sys.exit(2)   # SMTP_USER oder SMTP_PASS fehlt

# Dieselbe Regel wie EMAIL in api/contributions.mjs (2026-12-27, Audit Fund 5): ein Postfach, also kein Leerraum und
# keines der Zeichen , ; : < > " ( ) [ ] \ , aus denen smtplib mehrere Empfänger oder einen anderen läse.
# Zweite Runde (C3): auch kein «=?» (ein kodiertes Wort nach RFC 2047, das Python beim Lesen des Kopfes entschlüsselt)
# und keine Steuerzeichen. Und der Umschlag trägt unten genau diese eine geprüfte Adresse.
# Dritte Runde (E7): kein unsichtbares Zeichen und kein Richtungszeichen, nirgends (die Liste ist dieselbe wie INVISIBLE
# in api/contributions.mjs), und nach dem «@» nur Buchstaben, Ziffern, Bindestriche und Punkte.
# address rule: begin (api/test/address-rule.test.mjs wendet den Abschnitt bis zur Endmarke auf Listen von Adressen an)
import unicodedata
_INVISIBLE = "\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff"
_HIDDEN = re.compile("[" + _INVISIBLE + "]")   # gilt für die ganze Adresse: einige davon sind dem Unicode nach Buchstaben
_LOCAL = re.compile(r"[^@\s,;:<>\"()\[\]\\\x00-\x1f\x7f-\x9f]{1,64}")
_HOST = re.compile(r"(.{1,189})\.[A-Za-z]{2,}", re.S)


def is_address(a):
    """Ein Postfach, wie EMAIL in api/contributions.mjs es verlangt. fullmatch, weil «$» in Python auch vor einem
    abschliessenden Zeilenende passt."""
    if "=?" in a or _HIDDEN.search(a):
        return False
    local, at, host = a.partition("@")
    if not at or "@" in host or not _LOCAL.fullmatch(local) or not _HOST.fullmatch(host):
        return False
    return all(c in ".-" or unicodedata.category(c)[0] in "LN" for c in host)
# address rule: end


def failure(e):
    """Die eine Zeile zu einem Fehler: der Name seiner Klasse und, wo der Mailserver eine Zahl nannte, diese."""
    code = None
    if isinstance(e, smtplib.SMTPRecipientsRefused):
        codes = sorted({v[0] for v in e.recipients.values() if isinstance(v, tuple) and v and isinstance(v[0], int)})
        code = codes[0] if codes else None
    elif isinstance(e, smtplib.SMTPResponseException):
        code = e.smtp_code
    name = re.sub(r"[^A-Za-z0-9_]", "", type(e).__name__)[:60] or "Error"
    return name + (" %d" % code if isinstance(code, int) and 100 <= code <= 599 else "")


try:
    data = json.loads(sys.stdin.read(32768))
    to = str(data.get("to", ""))[:254]
    # Betreff ohne Steuerzeichen (zweite Runde, C10): EmailMessage nimmt keinen Kopf mit einem Zeichen, das Python als
    # Zeilenende liest (str.splitlines: auch U+001C bis U+001E, U+0085, U+2028 und U+2029).
    subject = re.sub(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]+", " ", str(data.get("subject", "")))[:200].strip()
    text = str(data.get("text", ""))[:8000]
    reply_to = str(data.get("reply_to") or "").strip()[:254]
    if not is_address(to) or not subject or not text or (reply_to and not is_address(reply_to)):
        print("BadInput", file=sys.stderr); sys.exit(1)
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
    print(failure(e), file=sys.stderr); sys.exit(1)
