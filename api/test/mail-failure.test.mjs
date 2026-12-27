// mail-failure.test.mjs — ein gescheiterter Brief hinterlässt nur seine Art (2026-12-27, dritte Runde, E4; Befund R2-4
// der zweiten unabhängigen Prüfung).
// Bis dahin schrieb tools/mail-send.py den Wortlaut des Mailservers auf stderr, und der Dienst schrieb ihn, um
// Adressen bereinigt, in die Kette. Die Maske erkennt «name@rechner». Python gibt einen abgewiesenen Empfänger mit
// Buchstaben ausserhalb von ASCII aber als Bytes mit «\x..» aus: der Rückstrich beendet für die Maske das Wort, und
// die Stücke davor und dahinter blieben stehen («jos\xc3\xa9.garc\xc3\<address>\xc3\xbcro.example», «anna.m»).
// Jetzt nennt das Skript bei einem Fehler nur dessen Klasse und die Zahl des Mailservers («SMTPRecipientsRefused 550»),
// und der Dienst nimmt nur genau diese Form in die Kette und in sein Protokoll; alles andere wird «send failure».
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { quiet, ended } from "./api-stand-in.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", "..");
const py = spawnSync("python3", ["--version"]);
const skip = py.status !== 0 && "python3 fehlt";
const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

// tools/mail-send.py, unverändert gestartet, aber mit einem Mailserver, der keine Verbindung öffnet und so antwortet,
// wie die Datei MODE es sagt (die Fälle der Prüfung): der Empfänger wird abgewiesen, die Daten, der Absender, eine
// Antwort mit dem Namen in Anführungszeichen, oder der Server kann keine Adressen ausserhalb von ASCII.
const REFUSER = `import json, os, runpy, smtplib, sys
MODE = open(os.environ["MODE"], encoding="utf-8").read().strip() if os.path.exists(os.environ.get("MODE", "")) else ""
class Refuser(smtplib.SMTP):
    def __init__(self, *a, **k):
        self.helo_resp = self.ehlo_resp = b"test"; self.does_esmtp = True
        self.esmtp_features = {"8bitmime": ""} if MODE == "noutf8" else {"smtputf8": "", "8bitmime": ""}
        self.command_encoding = "ascii"
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo_or_helo_if_needed(self): pass
    def starttls(self, *a, **k): return (220, b"ok")
    def login(self, *a, **k): return (235, b"ok")
    def sendmail(self, from_addr, to_addrs, msg, mail_options=(), rcpt_options=()):
        to = to_addrs[0]
        if MODE == "rcpt": raise smtplib.SMTPRecipientsRefused({to: (550, ("5.1.1 <%s>: Recipient address rejected: User unknown in virtual mailbox table" % to).encode("utf-8"))})
        if MODE == "data": raise smtplib.SMTPDataError(554, ("5.7.1 Message for %s rejected; see https://mail.invalid/help?rcpt=%s and write to postmaster@mail.invalid" % (to, to.replace("@", "%40"))).encode("utf-8"))
        if MODE == "sender": raise smtplib.SMTPSenderRefused(550, b"5.7.1 Sender address rejected: not owned by user", from_addr)
        if MODE == "quoted": raise smtplib.SMTPResponseException(550, 'mailbox "%s" <%s> unavailable (was: %s)' % (to.split("@")[0], to, to.replace("@", " at ")))
        if MODE == "crash": raise RuntimeError("unexpected: could not deliver to %s" % to)
        with open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f: f.write(json.dumps({"to": to_addrs}) + "\\n")
        return {}
smtplib.SMTP = Refuser
runpy.run_path(os.environ["REAL_MAIL"], run_name="__main__")
`;
// Die Adressen der Prüfung: zwei mit Buchstaben ausserhalb von ASCII, eine mit Apostroph, eine sehr lange.
const PEOPLE = ["anna.meier@example.org", "anna.müller@example.org", "o'brien@example.org", "josé.garcía@büro.example", "x".repeat(50) + "@" + "d".repeat(150) + ".example"];
// Je Fall ein anderes Postfach derselben Leute (die Stundengrenze zählt je Postfach): «rcpt.anna.meier@…».
const people = (m) => PEOPLE.map(p => m + "." + p);
const NEEDLES = ["anna", "meier", "ller", "brien", "jos", "garc", "example.org", "ro.example", "xxxxxxxx", "dddddddd", "\\x", "postmaster", "virtual mailbox"];
const EXPECTED = { rcpt: "SMTPRecipientsRefused 550", data: "SMTPDataError 554", sender: "SMTPSenderRefused 550", quoted: "SMTPResponseException 550", crash: "RuntimeError" };

function lab() {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-mailfail-"));
  mkdirSync(join(dir, ".config"), { recursive: true });
  writeFileSync(join(dir, ".config", "entrosana-smtp.env"), "SMTP_HOST=127.0.0.1\nSMTP_PORT=9\nSMTP_USER=noreply@example.org\nSMTP_PASS=x\n");
  writeFileSync(join(dir, "refuser.py"), REFUSER);
  const env = { ...process.env, HOME: dir, MODE: join(dir, "mode"), MAIL_OUT: join(dir, "sent.jsonl"), REAL_MAIL: join(ROOT, "tools", "mail-send.py"), PYTHONDONTWRITEBYTECODE: "1" };
  return { dir, env, mode: (m) => writeFileSync(join(dir, "mode"), m) };
}

test("mail-send.py: bei einem fehler eine zeile mit klasse und zahl, nichts vom wortlaut des servers und nichts vom empfänger", { skip }, () => {
  const { dir, env, mode } = lab();
  try {
    const send = (to, script = join(dir, "refuser.py")) => spawnSync("python3", [script], { input: JSON.stringify({ to, subject: "s", text: "t" }), env, encoding: "utf8" });
    for (const [m, want] of Object.entries(EXPECTED)) {
      mode(m);
      for (const to of PEOPLE) { const r = send(to); assert.equal(r.status, 1, m + " " + to); assert.equal(r.stderr, want + "\n", m + " " + to); assert.equal(r.stdout, ""); }
    }
    mode("noutf8");
    for (const to of PEOPLE) { const r = send(to); assert.equal(r.stderr, /[^\x00-\x7f]/.test(to) ? "SMTPNotSupportedError\n" : "", to); }
    mode("");
    assert.equal(send(PEOPLE[1]).stdout.trim(), "sent");
    // Ohne den gestellten Server: an dem Ort lauscht niemand; und was das Skript selbst abweist.
    const real = join(ROOT, "tools", "mail-send.py");
    assert.match(send("anna.meier@example.org", real).stderr, /^(ConnectionRefusedError|TimeoutError|OSError)\n$/);
    assert.equal(send("keine adresse", real).stderr, "BadInput\n");
    rmSync(join(dir, ".config", "entrosana-smtp.env"));
    const u = send("anna.meier@example.org", real); assert.equal(u.status, 2); assert.equal(u.stderr, "Unconfigured\n");
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("kette und protokoll: ein gescheiterter brief hinterlässt seine art, nichts von der adresse", { skip }, async () => {
  const { dir, env, mode } = lab();
  { const { db } = open(join(dir, "hub.sqlite")); db.close(); }
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(HERE, "..", "server.mjs")], { stdio: ["ignore", "pipe", "pipe"],
    env: { ...env, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: join(dir, "refuser.py"), SIGNIN_CAP: "1000" } });
  let said = ""; child.stdout.on("data", (d) => { said += d; }); child.stderr.on("data", (d) => { said += d; });
  let ip = 0;
  const ask = async (email) => (await fetch(base + "/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${++ip}` }, body: JSON.stringify({ email, purpose: "login", age_ok: true }) })).status;
  const want = [];
  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error("server exited at start (" + child.exitCode + ")");
      try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); }
    }
    for (const [m, kind] of Object.entries(EXPECTED)) {
      mode(m);
      for (const email of people(m)) { assert.equal(await ask(email), 502, m + " " + email); want.push("verification mail failed: " + kind); }
    }
    mode("noutf8");
    for (const email of people("noutf8")) { const ascii = !/[^\x00-\x7f]/.test(email); assert.equal(await ask(email), ascii ? 202 : 502, email); want.push(ascii ? "verification mail sent (login)" : "verification mail failed: SMTPNotSupportedError"); }
    await quiet(base, dir);   // kein Brief ist mehr unterwegs (vorher eine feste Pause von 200 ms)
  } finally { child.kill(); await ended(child); }
  try {
    const { db } = open(join(dir, "hub.sqlite"));
    const lines = db.prepare("SELECT kind, resource, text FROM audit ORDER BY seq").all(); db.close();
    assert.deepEqual(lines.filter(l => l.kind === "verify.request").map(l => l.text), want);
    const log = readFileSync(join(dir, "api.log"), "utf8");
    const everything = { "die Kette": lines.map(l => `${l.kind} ${l.resource} ${l.text}`).join("\n"), "das Protokoll des Dienstes": log, "die Ausgabe des Dienstes": said };
    for (const [where, text] of Object.entries(everything)) for (const n of NEEDLES) assert.ok(!text.includes(n), `${where} enthält «${n}»: ${(text.split("\n").find(l => l.includes(n)) || "").slice(0, 200)}`);
    // Das Protokoll nennt jeden gescheiterten Brief mit derselben Angabe wie die Kette, ohne Empfänger.
    const failures = log.split("\n").filter(Boolean).map(l => JSON.parse(l)).filter(l => l.ev === "mail.failed");
    assert.deepEqual(failures.map(l => l.err), want.filter(w => /failed/.test(w)).map(w => w.replace("verification mail failed: ", "")));
    for (const f of failures) assert.deepEqual(Object.keys(f).sort(), ["code", "err", "ev", "t"]);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("dienst: was vom mailskript nicht genau die form «Klasse Zahl» hat, wird «send failure»", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-mailfail-"));
  { const { db } = open(join(dir, "hub.sqlite")); db.close(); }
  // Ein Mailbefehl, der schreibt, was in SAYS steht, und scheitert.
  writeFileSync(join(dir, "says.py"), 'import os, sys\nsys.stdin.read()\nsys.stderr.write(open(os.environ["SAYS"], encoding="utf-8").read())\nsys.exit(1)\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(HERE, "..", "server.mjs")], { stdio: "ignore",
    env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: join(dir, "says.py"), SAYS: join(dir, "says.txt"), SIGNIN_CAP: "1000" } });
  const cases = [
    ["SMTPRecipientsRefused 550", "SMTPRecipientsRefused 550"], ["SMTPDataError 554\n", "SMTPDataError 554"], ["TimeoutError", "TimeoutError"], ["Unconfigured", "Unconfigured"],
    ["SMTPRecipientsRefused 550 <victim@example.org>", "send failure"], ["send failure: {'victim@example.org': (550, b'5.1.1 no')}", "send failure"],
    ["SMTPRecipientsRefused 550\nvictim@example.org", "send failure"], ["victim 550", "send failure"], ["Traceback (most recent call last):\n  File \"x.py\"\nKeyError: 'victim'", "send failure"],
    ["SMTPDataError 5540", "send failure"], ["SMTPDataError  554", "send failure"], ["x".repeat(80), "send failure"], ["", "1"], ["victim@example.org", "send failure"], ["550", "send failure"],
  ];
  let ip = 0; const got = [];
  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error("server exited at start (" + child.exitCode + ")");
      try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); }
    }
    for (const [says] of cases) {
      writeFileSync(join(dir, "says.txt"), says);
      const r = await fetch(base + "/api/verify/request", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${++ip}` }, body: JSON.stringify({ email: `p${ip}@example.org`, purpose: "login", age_ok: true }) });
      assert.equal(r.status, 502);
    }
  } finally { child.kill(); await ended(child); }
  try {
    const { db } = open(join(dir, "hub.sqlite"));
    got.push(...db.prepare("SELECT text FROM audit WHERE kind = 'verify.request' ORDER BY seq").all().map(l => l.text.replace("verification mail failed: ", ""))); db.close();
    assert.deepEqual(got, cases.map(c => c[1]));
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
