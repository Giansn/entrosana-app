// mail-limits.test.mjs — Adressen und Stundengrenzen der Mails (Audit 2026-12-27, Fund 5).
//   1. Eine Adresse ist EIN Postfach: Zeichen, mit denen ein Mailprogramm aus einer Zeichenfolge mehrere Empfänger
//      oder einen anderen liest («a,opfer@x.ch», «a(x)@x.ch», «a:opfer@x.ch»), werden abgewiesen, im Dienst und in
//      tools/mail-send.py. Bei den Formularen zählt «box+zusatz@» als «box@»; bei der Anmeldung zählen die Adressen mit
//      «+zusatz» zusammen und «box@» für sich (sechste Prüfung, F1).
//   2. Anmeldelinks haben ihren eigenen Zähler: die Formulare ohne Konto können sie nicht mehr aufbrauchen, und
//      der Hinweis «neues Gerät» hängt an keiner Grenze mehr.
//   3. Seit der vierten Runde (N1c): ist ein Topf leer, wird die Anfrage, die ihren Brief braucht, mit 429 abgewiesen,
//      bevor etwas gespeichert ist (vorher: der Vorschlag blieb ohne Brief liegen, die Anmeldung antwortete 502).
// Echter server.mjs mit einem Platzhalter statt der Mail (api-stand-in.mjs); kleine Grenzen über MAIL_CAP und SIGNIN_CAP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EMAIL } from "../contributions.mjs";
import { up as standIn, plain } from "./api-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BAD = ["a,opfer@example.org", "a;opfer@example.org", "a:opfer@example.org", "a(x)@example.org", "(x)opfer@example.org", "\"a\"@example.org",
             "a<opfer@example.org", "a>b@example.org", "a\\@example.org", "a@[1.2.3.4].org", "a b@example.org", "a@exa mple.org", "a@b@example.org", "a@example"];
const GOOD = ["anna@example.org", "anna.muster+liste@example.org", "o'brien@example.org", "a_b-c@sub.example.ch"];

async function up(env = {}) {
  const s = await standIn({ env });
  let ip = 0;
  // Jede Anfrage aus einem anderen Netz, damit nur die Grenze greift, um die es geht.
  const post = (path, body, headers = {}) => fetch(s.base + path, { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${++ip}`, ...headers }, body: JSON.stringify(body) });
  return { base: s.base, post, mails: s.mails, letter: s.letter, lines: s.lines, down: async () => { await s.down(); s.clean(); } };
}
const signIn = (s, email) => s.post("/api/verify/request", { email, purpose: "login", age_ok: true });
const propose = (s, email) => s.post("/api/contributions", { email, name: "Anna", title: "A module", area: "social", summary: "What it does.", age_ok: true });

test("adresse: ein postfach, keine zeichen, aus denen ein mailprogramm einen anderen empfänger liest", () => {
  for (const a of BAD) assert.equal(EMAIL.test(a), false, a);
  for (const a of GOOD) assert.equal(EMAIL.test(a), true, a);
});

test("adresse: die formulare ohne konto weisen solche adressen ab, und nichts geht hinaus", async () => {
  const s = await up();
  try {
    for (const a of ["a,opfer@example.org", "a(x)@example.org", "a:opfer@example.org", "\"a\"@example.org"]) {
      assert.equal((await signIn(s, a)).status, 400, "verify " + a);
      assert.equal((await propose(s, a)).status, 400, "contributions " + a);
      assert.equal((await s.post("/api/requests", { name: "Anna", email: a, kind: "module", text: "We need a module." })).status, 400, "requests " + a);
      assert.equal((await s.post("/api/contact", { name: "Anna", email: a, interest: "x" })).status, 400, "contact " + a);
    }
    assert.equal(s.mails().length, 0);
  } finally { await s.down(); }
});

test("adresse: «box+zusatz@» teilen sich drei anmeldelinks, und «box@» hat seine eigenen", async () => {
  const s = await up();
  try {
    for (let i = 1; i <= 3; i++) assert.equal((await signIn(s, `box+${i}@example.org`)).status, 202, "anfrage " + i);
    assert.equal((await signIn(s, "box+6@example.org")).status, 429);
    // Drei fremde Anfragen mit «+zusatz» sperren die Person nicht aus: an ihre eigene Adresse kam noch kein Link.
    for (let i = 1; i <= 3; i++) assert.equal((await signIn(s, "box@example.org")).status, 202, "eigene anfrage " + i);
    const r = await signIn(s, "box@example.org"); assert.equal(r.status, 429); assert.equal((await r.json()).reason, "address");
    assert.equal((await signIn(s, "andere@example.org")).status, 202);            // ein anderes Postfach ist nicht betroffen
    assert.deepEqual(s.mails().map((m) => m.to).sort(), ["andere@example.org", "box+1@example.org", "box+2@example.org", "box+3@example.org", "box@example.org", "box@example.org", "box@example.org"]);
    // Die Formulare zählen weiter je Postfach, mit und ohne «+zusatz» zusammen.
    for (let i = 1; i <= 5; i++) assert.equal((await propose(s, i % 2 ? `kasten+${i}@example.org` : "kasten@example.org")).status, 202, "vorschlag " + i);
    assert.equal((await propose(s, "kasten@example.org")).status, 429);
  } finally { await s.down(); }
});

// Sechste Prüfung, F3: nach drei Briefen, die der Mailserver nicht nahm, hiess es «three sign-in links went to this address; open the
// newest one», und nach drei Anmeldungen an drei Geräten ebenso. Es zählt nur, was noch als guter Link im Postfach liegt.
test("anmeldelinks: was nicht hinausging und was schon benutzt ist, zählt nicht", async () => {
  const s = await up({ MAIL_FAIL_ON: "kaputt@example.org" });
  try {
    for (let i = 1; i <= 5; i++) assert.equal((await signIn(s, "kaputt@example.org")).status, 502, "gescheitert " + i);
    for (let i = 1; i <= 5; i++) {
      assert.equal((await signIn(s, "vera@example.org")).status, 202, "gerät " + i);
      // Der letzte Brief mit einem Verweis: der Hinweis auf das Gerät davor kann nach ihm eintreffen (2026-12-27, 2 von 14 Läufen).
      const token = /verify=([A-Za-z0-9_-]{20,})/.exec(s.mails().filter((m) => /verify=/.test(m.text)).at(-1).text)[1];
      assert.equal((await fetch(s.base + "/api/verify?token=" + token)).status, 200);
      assert.equal((await fetch(s.base + "/api/verify?token=" + token)).status, 410);   // ein zweites Öffnen gibt nichts zurück
    }
    for (let i = 1; i <= 3; i++) assert.equal((await signIn(s, "vera@example.org")).status, 202, "ungeöffnet " + i);
    assert.equal((await signIn(s, "vera@example.org")).status, 429);
  } finally { await s.down(); }
});

// Nachprüfung, S3: fällt die Mail kurz aus, brauchten die vergeblichen Versuche die sechzig Briefe der Stunde auf, und danach kam bis zu
// einer Stunde lang niemand mehr hinein.
test("anmeldelinks: vergebliche briefe brauchen die sechzig der stunde nicht auf", async () => {
  const s = await up({ MAIL_FAIL_ON: "kaputt@example.org" });
  try {
    for (let i = 1; i <= 65; i++) assert.equal((await signIn(s, "kaputt@example.org")).status, 502, "gescheitert " + i);
    assert.equal((await signIn(s, "vera@example.org")).status, 202);
  } finally { await s.down(); }
});

const py = spawnSync("python3", ["--version"]);
test("mail-send.py: dieselbe regel für empfänger und antwort-an, ohne verbindung nach draussen", { skip: py.status !== 0 && "python3 fehlt" }, () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-mailsend-"));
  try {
    mkdirSync(join(home, ".config"), { recursive: true });
    // Ein Ort, an dem niemand lauscht: was die Prüfung besteht, scheitert erst beim Verbinden. Seit der dritten Runde (E4)
    // nennt das Skript dann nur die Klasse des Fehlers, und «BadInput», wo es selbst abweist.
    writeFileSync(join(home, ".config", "entrosana-smtp.env"), "SMTP_HOST=127.0.0.1\nSMTP_PORT=9\nSMTP_USER=noreply@example.org\nSMTP_PASS=x\n");
    const send = (data) => spawnSync("python3", [join(ROOT, "tools", "mail-send.py")], { input: JSON.stringify(data), env: { ...process.env, HOME: home }, encoding: "utf8" });
    for (const a of BAD) {
      const r = send({ to: a, subject: "s", text: "t" });
      assert.equal(r.status, 1, a); assert.equal(r.stderr, "BadInput\n", JSON.stringify(a) + " → " + r.stderr.trim());
      const q = send({ to: "anna@example.org", subject: "s", text: "t", reply_to: a });
      assert.equal(q.status, 1, a); assert.equal(q.stderr, "BadInput\n", "reply_to " + JSON.stringify(a) + " → " + q.stderr.trim());
    }
    // «$» passte in Python auch vor einem Zeilenende am Schluss: der Empfänger wird nicht gekürzt, also zählt es hier.
    assert.equal(send({ to: "anna@example.org\n", subject: "s", text: "t" }).stderr, "BadInput\n");
    for (const a of GOOD) assert.match(send({ to: a, subject: "s", text: "t", reply_to: a }).stderr, /^(ConnectionRefusedError|TimeoutError|OSError)\n$/, a);
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Zweite Runde (C3): «=?utf-8?q?victim?=@example.org» bestand beide Regeln; Python las den Empfänger aus dem Kopf
// «To», entschlüsselte ihn dabei und stellte an victim@example.org zu, an der Stundengrenze je Adresse vorbei. Jetzt
// ist «=?» in einer Adresse nicht mehr erlaubt, ebenso wenig Steuer- und unsichtbare Zeichen, und der Umschlag trägt
// genau die geprüfte Adresse (send_message(m, to_addrs=[to])), nicht, was sich aus dem Kopf lesen lässt.
const ALIAS = ["=?utf-8?q?victim?=@example.org", "=?UTF-8?B?dmljdGlt?=@example.org", "a=?b@example.org", "victim\u200b@example.org", "a\u202egro.elpmaxe@b.example.org", "a\ufeffb@example.org",
  "a\u0000b@example.org", "a\u001bb@example.org", "a\u007fb@example.org", "a\u0085b@example.org", "a\u2060b@example.org"];
test("adresse: kein «=?» und keine unsichtbaren zeichen, im dienst wie in mail-send.py", { skip: py.status !== 0 && "python3 fehlt" }, () => {
  for (const a of ALIAS) assert.equal(EMAIL.test(a), false, JSON.stringify(a));
  for (const a of [...GOOD, "a!#$%&*/=^`{|}~b@example.org", "o'brien@example.org", "anna_meier@mail.schule.sg.ch"]) assert.equal(EMAIL.test(a), true, a);
  assert.equal(EMAIL.test("a!#$%&*/=?^`{|}~b@example.org"), false);   // der Preis: die erlaubte, aber kaum je benutzte Folge «=?» geht nicht mehr
  // tools/mail-send.py, unverändert gestartet, aber smtplib.SMTP durch einen Schreiber ersetzt, der keine Verbindung
  // öffnet: er hält fest, was das Skript dem Mailserver übergäbe (Umschlag und Brief).
  const home = mkdtempSync(join(tmpdir(), "entrosana-envelope-")), out = join(home, "sent.jsonl"), wrap = join(home, "capture.py");
  try {
    mkdirSync(join(home, ".config"), { recursive: true });
    writeFileSync(join(home, ".config", "entrosana-smtp.env"), "SMTP_HOST=127.0.0.1\nSMTP_PORT=9\nSMTP_USER=noreply@example.org\nSMTP_PASS=x\n");
    writeFileSync(wrap, `import json, os, runpy, smtplib
class Recorder(smtplib.SMTP):
    def __init__(self, *a, **k):
        self.helo_resp = self.ehlo_resp = b"test"; self.does_esmtp = True
        self.esmtp_features = {"smtputf8": "", "8bitmime": ""}; self.command_encoding = "ascii"
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo_or_helo_if_needed(self): pass
    def starttls(self, *a, **k): return (220, b"ok")
    def login(self, *a, **k): return (235, b"ok")
    def sendmail(self, from_addr, to_addrs, msg, mail_options=(), rcpt_options=()):
        with open(os.environ["SENT"], "a", encoding="utf-8") as f:
            f.write(json.dumps({"to": to_addrs}) + "\\n")
        return {}
smtplib.SMTP = Recorder
runpy.run_path(os.environ["REAL"], run_name="__main__")
`);
    const send = (to, subject = "s") => spawnSync("python3", [wrap], { input: JSON.stringify({ to, subject, text: "t" }), env: { ...process.env, HOME: home, SENT: out, REAL: join(ROOT, "tools", "mail-send.py"), PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf8" });
    const sent = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l).to) : [];
    for (const a of ALIAS) { const r = send(a); assert.equal(r.status, 1, JSON.stringify(a)); assert.equal(r.stderr, "BadInput\n", JSON.stringify(a) + " → " + r.stderr.trim()); }
    assert.deepEqual(sent(), [], "an eine verkleidete Adresse wurde zugestellt");
    for (const a of ["anna@example.org", "Anna.Meier@Example.ORG", "anna+schule@example.org", "o'brien@example.org"]) assert.equal(send(a).stdout.trim(), "sent", a);
    assert.deepEqual(sent(), [["anna@example.org"], ["Anna.Meier@Example.ORG"], ["anna+schule@example.org"], ["o'brien@example.org"]]);   // genau die geprüfte Adresse, eine je Brief
    assert.match(readFileSync(join(ROOT, "tools", "mail-send.py"), "utf8"), /send_message\(m, to_addrs=\[to\]\)/);
    // Zweite Runde (C10): ein Steuerzeichen im Betreff hielt den Brief auf («Header values may not contain linefeed»).
    // Python liest auch U+2028 und U+2029 als Zeilenende (str.splitlines), nicht nur die Steuerzeichen.
    for (const subject of ["Request from Mal\u001clory", "Title with\ra return", "NEL\u0085here", "NUL\u0000here", "LS\u2028here", "PS\u2029here", "VT\u000bhere"]) { const r = send("team@example.org", subject); assert.equal(r.stdout.trim(), "sent", JSON.stringify(subject) + " → " + r.stderr.trim()); }
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("grenzen: die formulare ohne konto brauchen die anmeldelinks nicht auf", async () => {
  const s = await up({ MAIL_CAP: "3", SIGNIN_CAP: "2" });
  try {
    for (let i = 1; i <= 3; i++) assert.equal((await (await propose(s, `p${i}@example.org`)).json()).mail, true, "vorschlag " + i);
    const p4 = await propose(s, "p4@example.org");                                      // die gemeinsame Grenze ist erreicht
    assert.equal(p4.status, 429); assert.deepEqual(plain(await p4.json()), { error: "too many proposals this hour; try again later" });
    assert.equal((await signIn(s, "anna@example.org")).status, 202);                    // die Anmeldung geht trotzdem
    assert.equal((await signIn(s, "bea@example.org")).status, 202);
    const r = await signIn(s, "cleo@example.org");                                      // ihre eigene Grenze gilt
    assert.equal(r.status, 429); assert.deepEqual(plain(await r.json()), { error: "too many sign-in requests this hour; try again later" });
    assert.deepEqual(s.mails().map(m => m.subject.replace("entrosana platform: ", "")),
      ["confirm your contribution", "confirm your contribution", "confirm your contribution", "your sign-in link", "your sign-in link"]);
    // Jede Art schreibt ihre Zeile einmal, wie oft auch noch angeklopft wird; und abgewiesen heisst: nichts ist entstanden.
    for (let i = 5; i <= 9; i++) { assert.equal((await propose(s, `p${i}@example.org`)).status, 429); assert.equal((await signIn(s, `d${i}@example.org`)).status, 429); }
    assert.deepEqual(s.lines().filter(l => l.kind === "mail.capped").map(l => l.text), ["global mail cap 3/h reached, verification not sent", "sign-in mail cap 2/h reached, verification not sent"]);
    assert.equal(s.lines().filter(l => l.kind === "contribution.received").length, 3);
  } finally { await s.down(); }
});

test("grenzen: sind die anmeldelinks aufgebraucht, gehen die anderen mails weiter", async () => {
  const s = await up({ MAIL_CAP: "3", SIGNIN_CAP: "1" });
  try {
    assert.equal((await signIn(s, "anna@example.org")).status, 202);
    assert.equal((await signIn(s, "bea@example.org")).status, 429);
    assert.equal((await (await propose(s, "p1@example.org")).json()).mail, true);
  } finally { await s.down(); }
});

test("grenzen: der hinweis «neues gerät» kommt auch, wenn die gemeinsame grenze erreicht ist", async () => {
  const s = await up({ MAIL_CAP: "1", SIGNIN_CAP: "5" });
  try {
    const link = async () => { assert.equal((await signIn(s, "anna@example.org")).status, 202); return /verify=([A-Za-z0-9_-]{20,})/.exec(s.mails().at(-1).text)[1]; };
    assert.equal((await fetch(s.base + "/api/verify?token=" + await link())).status, 200);   // erstes Mal: das Konto entsteht
    assert.equal((await (await propose(s, "p1@example.org")).json()).mail, true);
    assert.equal((await propose(s, "p2@example.org")).status, 429);                          // gemeinsame Grenze erreicht
    assert.equal((await fetch(s.base + "/api/verify?token=" + await link())).status, 200);   // zweites Gerät am bestehenden Konto
    await s.letter("anna@example.org", m => /new device signed in/.test(m.subject));         // wartet auf den Brief, mit Frist
    assert.equal(s.mails().filter(m => m.to === "anna@example.org" && /new device signed in/.test(m.subject)).length, 1);
  } finally { await s.down(); }
});
