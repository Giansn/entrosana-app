// api-stand-in.mjs — den echten Dienst (api/server.mjs) für einen Test starten, mit eigener Datenbank und einem
// Mailbefehl, der die Briefe in eine Datei schreibt (2026-12-27, vierte Runde). Für Tests, die nicht auf eine feste
// Frist warten dürfen: ein Brief geht nach der Antwort hinaus, und wie lange das dauert, hängt an der Maschine (ein
// Kern, ein kalter Python-Start). waitFor() fragt darum in kurzen Abständen nach, bis das Erwartete da ist, mit einer
// grossen Frist als Schluss; nie eine feste kurze Pause. Der Ort ist frei gewählt (vom System), nie ein fester.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SERVER = join(HERE, "..", "server.mjs");
export const ADMIN = join(HERE, "..", "admin.mjs");
export const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Wartet, bis fn() etwas Wahres liefert, und gibt es zurück; nach ms Millisekunden ein Fehler, der sagt, worauf.
export async function waitFor(fn, what = "die Bedingung", ms = 30000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`nach ${ms} ms nicht eingetreten: ${what}`); await sleep(20); }
}
// Kein Brief dieses Tests ist mehr unterwegs: statt einer festen Pause nach einer Anfrage, deren Briefe erst nach der
// Antwort hinausgehen. needle: der Ordner des Tests; der Mailbefehl liegt darin, und sein Prozess trägt den Ordner in
// seiner Befehlszeile (gesucht in /proc). Der Dienst startet den Befehl, bevor er antwortet; ist kein solcher Prozess
// mehr da, hat der Dienst ihn abgeholt, und nach zwei weiteren Antworten hat er auch geschrieben, was er beim Ende
// eines Briefs schreibt. Ohne /proc bleibt eine Pause.
export async function quiet(base, needle, ms = 30000) {
  const running = () => {
    let pids; try { pids = readdirSync("/proc").filter((p) => /^\d+$/.test(p)); } catch { return null; }
    return pids.some((p) => { try { return readFileSync(`/proc/${p}/cmdline`, "utf8").includes(needle); } catch { return false; } });
  };
  if (running() === null) await sleep(500); else await waitFor(() => !running(), "kein Brief ist mehr unterwegs", ms);
  for (let i = 0; i < 2; i++) await fetch(base + "/api/healthz").then((r) => r.text(), () => {});
}
// Das Ende eines Prozesses abwarten, mit einer Frist: statt einer festen Pause nach kill().
export const ended = (child, ms = 5000) => new Promise((done) => {
  if (child.exitCode !== null || child.signalCode !== null) return done();
  const timer = setTimeout(done, ms); child.once("exit", () => { clearTimeout(timer); done(); });
});
// Den Ordner eines Tests wegräumen. Ein Mailprozess, der beim Ende des Dienstes noch schreibt, legt seine Datei während des Löschens wieder
// an. «maxRetries» hilft da nicht: Node wiederholt nur das rmdir und nimmt die neue Datei nicht mit (nachgestellt am 2026-12-27: 4 von 12
// Mal gescheitert, so keinmal). Darum von vorn, bis nichts mehr nachkommt, höchstens fünf Sekunden.
export const removeDir = (dir) => { for (let i = 0; ; i++) try { return rmSync(dir, { recursive: true, force: true }); } catch (e) { if (e.code !== "ENOTEMPTY" || i >= 100) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } };
// Der Mailbefehl der Tests. MAIL_OUT: dorthin eine Zeile JSON je Brief. MAIL_HOLD: solange es diese Datei gibt, wartet
// der Befehl (ein Brief, der unterwegs ist). MAIL_FAIL_ON: ein Brief, in dem dieses Wort vorkommt, scheitert, mit
// MAIL_FAIL_SAYS auf stderr.
const STUB = `import json, os, sys, time
d = sys.stdin.read()
hold, end = os.environ.get("MAIL_HOLD"), time.time() + 60
while hold and os.path.exists(hold) and time.time() < end: time.sleep(0.02)
if os.environ.get("MAIL_FAIL_ON") and os.environ["MAIL_FAIL_ON"] in d:
    sys.stderr.write(os.environ.get("MAIL_FAIL_SAYS", "SMTPDataError 554")); sys.exit(1)
with open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:
    f.write(json.dumps(json.loads(d)) + "\\n")
`;

// Eine Absage, wie ein Programm sie liest: ohne den Satz für Menschen daneben (say; api/messages.mjs, T9). So vergleicht ein Test weiterhin
// die ganze Antwort; ob der Satz dabei ist und stimmt, prüft messages.test.mjs.
export const plain = (j) => { if (!j || typeof j !== "object" || !("say" in j)) return j; const { say: _, ...rest } = j; return rest; };

// say steht neben j und zählt bei einem Vergleich nicht mit.
export const reply = async (r) => { const j = await r.json().catch(() => ({})); return Object.defineProperty({ s: r.status, j: plain(j) }, "say", { value: j && j.say }); };

// Ein eigener Katalog für jeden Test: ohne ihn schriebe ein Test, der ein Modul bearbeitet oder veröffentlicht, in die
// Datei des Repositorys (assets/catalogue.js). Ein Eintrag, wie publish.mjs ihn schreibt.
const CATALOGUE = `window.__catalogue = {\n "modules": {\n  "title": "Modules",\n  "list": [\n   {\n    "slug":"probe-modul",\n    "track":"contributed",\n    "title":"Probe",\n    "lede":"Ein Satz."\n   }\n  ]\n }\n};\n`;

// prepare(db, { account, now, dir }) richtet die Datenbank ein, bevor der Dienst startet; was es zurückgibt, hängt am Ergebnis.
// env: weitere Umgebungsvariablen für den Dienst (oder eine Funktion von dir, die sie liefert).
// port: woher der Port kommt (nur der Test dieses Helfers gibt etwas anderes an als das System).
export async function up({ prepare = () => ({}), env = {}, port: choose = freePort } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-api-"));
  // Nach dem Wegräumen liest niemand mehr (live() wirft): ein Warten, das noch läuft, endet damit, und nichts legt den
  // Ordner neu an (open() aus db.mjs täte es, mitsamt einer frischen Datenbank).
  let cleaned = false; const live = () => { if (cleaned) throw new Error("der Ordner dieses Tests ist schon weggeräumt"); };
  const clean = () => { cleaned = true; removeDir(dir); };
  let child = null;
  try {
    const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
    const account = (email, name, { role = null, confirmed = now, page = 0, created = now } = {}) => {
      const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page) VALUES ('email',?,?,?,?,?)").run(email, name, created, confirmed, page).lastInsertRowid);
      if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now);
      return { id, email, token: confirmed ? issueToken(db, id).token : null };
    };
    const extra = (await prepare(db, { account, now, dir })) || {}; db.close();
    const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl"), logFile = join(dir, "api.log");
    writeFileSync(stub, STUB); writeFileSync(join(dir, "catalogue.js"), CATALOGUE);
    // Der Port ist frei, wenn das System ihn nennt; bis der Dienst lauscht, kann ihn eine andere Verbindung der Maschine
    // bekommen haben (die Ports liegen im Bereich der ausgehenden). Dann endet der Dienst beim Start mit EADDRINUSE,
    // und es gibt einen neuen Versuch mit einem neuen Port. Antwortet statt des eigenen Dienstes ein fremder, merkt
    // es der Test nicht an der Antwort: darum zählt hier, ob der eigene Prozess lebt.
    let port, base, said, exit, exited;
    for (let attempt = 1; ; attempt++) {
      port = await choose(attempt); base = `http://127.0.0.1:${port}`;
      const started = child = spawn(process.execPath, [SERVER], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: logFile,
        MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org", INFO_INBOX: "info@example.org", PYTHONDONTWRITEBYTECODE: "1",
        CATALOGUE: join(dir, "catalogue.js"), CATALOGUE_BACKUPS: join(dir, "backups"), ...(typeof env === "function" ? env(dir) : env) } });
      said = ""; started.stdout.on("data", (d) => { said += d; }); started.stderr.on("data", (d) => { said += d; });
      exit = null; exited = new Promise((r) => started.once("exit", (code, signal) => { if (child === started) exit = { code, signal }; r({ code, signal }); }));
      const ready = await waitFor(async () => { if (exit) return "ended"; try { return (await fetch(base + "/api/healthz")).ok && "up"; } catch { return false; } }, "der Dienst lauscht");
      if (ready === "up") break;
      if (attempt >= 5 || !/EADDRINUSE/.test(said)) throw new Error(`der Dienst endete beim Start (${exit.code}): ${said.slice(-300)}`);
    }
    let ip = 0;
    // from: die Adresse, von der die Anfrage kommt (jede Anfrage von einer anderen, wenn nichts angegeben ist)
    const call = async (method, path, body, token, from) => {
      const h = { "CF-Connecting-IP": from || `203.${Math.floor(++ip / 62500) % 250}.${Math.floor(ip / 250) % 250}.${ip % 250 + 1}` }; if (body !== undefined) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token;
      const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      return reply(r);
    };
    // Ein Aufruf mit eigenem Rumpf und eigenen Köpfen (eine Datei hochladen).
    const raw = async (method, path, { headers = {}, body, token, from } = {}) => {
      const r = await fetch(base + path, { method, headers: { "CF-Connecting-IP": from || "203.249.249.249", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers }, body });
      return reply(r);
    };
    const catalogue = () => { live(); return readFileSync(join(dir, "catalogue.js"), "utf8"); };
    const mails = () => { live(); return existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []; };
    const log = () => { live(); return existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }) : []; };
    // Die Datenbank des Dienstes, von aussen: eine eigene Verbindung, die wartet, wenn der Dienst gerade schreibt.
    const read = (fn) => { live(); const db = new DatabaseSync(join(dir, "hub.sqlite")); try { db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;"); return fn(db); } finally { db.close(); } };
    const lines = () => read((db) => db.prepare("SELECT seq, kind, actor_id, resource, text FROM audit ORDER BY seq").all());
    // Der n-te Brief an diese Adresse (von hinten, -1 der jüngste), sobald es ihn gibt; die Zeile der Kette einer Art ebenso.
    const letter = (to, test = () => true, what = "ein Brief an " + to) => waitFor(() => mails().filter((m) => m.to === to && test(m)).at(-1), what);
    const line = (kind, test = () => true) => waitFor(() => lines().filter((l) => l.kind === kind && test(l)).at(-1), "eine Zeile «" + kind + "» in der Kette");
    const link = async (to) => /verify=([A-Za-z0-9_-]{20,})/.exec((await letter(to, (m) => /verify=/.test(m.text))).text)[1];
    const down = async () => { if (exit) return; child.kill(); await ended(child); };
    return { ...extra, dir, base, port, child, exited, alive: () => !exit, said: () => said, call, raw, catalogue, mails, log, lines, read, letter, line, link, quiet: () => quiet(base, dir), down, clean };
  } catch (e) { if (child) child.kill(); clean(); throw e; }
}
