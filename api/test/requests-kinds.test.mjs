// requests-kinds.test.mjs — Meldungen zu einem Modul und Angebote zur Mithilfe kommen an (Audit 2026-12-27,
// Fund 17; als Fund schon am 2026-12-01 notiert). Der Dienst nimmt die Arten report und contribute seit dem
// 2026-09-09 an, die CHECK-Regel der Tabelle requests (008) kannte sie nie: jede solche Anfrage endete mit 500,
// der Knopf «Report» auf einer Modulseite führte ins Leere. 024-requests-kinds.sql baut die Tabelle mit der
// ganzen Liste neu auf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { open, migrate } from "../db.mjs";
import { oldShape } from "./old-shape.mjs";

import { freePort } from "./api-stand-in.mjs";   // ein freier Port vom System, kein gewürfelter (vierte Runde)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
test("migration 024: die tabelle requests nimmt report und contribute, die alten zeilen bleiben, wie sie waren", () => {
  const db = oldShape(23);
  const ins = db.prepare("INSERT INTO requests(name,email,org,kind,text,created,mailed,handled) VALUES (?,?,?,?,?,?,?,?)");
  ins.run("Eva", "eva@example.org", "School A", "module", "We need a module on gardens.", "2026-11-01T10:00:00.000Z", "2026-11-01T10:00:01.000Z", null);
  ins.run("Hana", "hana@example.org", null, "other", "Just a question here.", "2026-11-02T10:00:00.000Z", null, "2026-11-03T08:00:00.000Z");
  assert.throws(() => ins.run("Finn", "finn@example.org", null, "report", "A link in it is broken.", "2026-11-04T10:00:00.000Z", null, null), /CHECK constraint failed/);   // der alte Stand
  const before = db.prepare("SELECT * FROM requests ORDER BY id").all().map(r => ({ ...r }));
  const cols = db.prepare("PRAGMA table_info(requests)").all().map(c => c.name);

  assert.ok(migrate(db).applied >= 1);
  assert.ok(db.prepare("SELECT 1 FROM migrations WHERE name = '024-requests-kinds.sql'").get());
  assert.deepEqual(db.prepare("SELECT * FROM requests ORDER BY id").all().map(r => ({ ...r })), before);
  assert.deepEqual(db.prepare("PRAGMA table_info(requests)").all().map(c => c.name), cols);          // dieselben Spalten in derselben Reihenfolge
  const id = ins.run("Finn", "finn@example.org", null, "report", "A link in it is broken.", "2026-11-04T10:00:00.000Z", null, null).lastInsertRowid;
  assert.equal(Number(id), 3);                                                                       // die Zählung geht weiter
  ins.run("Gil", "gil@example.org", null, "contribute", "I would like to help out.", "2026-11-05T10:00:00.000Z", null, null);
  assert.throws(() => ins.run("X", "x@example.org", null, "nonsense", "not a kind at all", "2026-11-06T10:00:00.000Z", null, null), /CHECK constraint failed/);
  assert.equal(migrate(db).applied, 0);                                                              // ein zweiter Lauf tut nichts
  db.close();
});

test("anfrage: eine meldung zu einem modul wird angenommen, gespeichert und geht an das beitragspostfach", async () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-requests-"));
  open(join(dir, "hub.sqlite")).db.close();
  const stub = join(dir, "mail-stub.py"), out = join(dir, "mails.jsonl");
  writeFileSync(stub, 'import os, sys\nwith open(os.environ["MAIL_OUT"], "a", encoding="utf-8") as f:\n    f.write(sys.stdin.read().replace("\\n", " ") + "\\n")\n');
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER], { stdio: "ignore", env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"),
    MAIL_SEND: stub, MAIL_OUT: out, INBOX: "inbox@example.org", INFO_INBOX: "info@example.org" } });
  let ip = 0;
  const post = (body) => fetch(base + "/api/requests", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${++ip}` }, body: JSON.stringify(body) });
  const mails = () => existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
  try {
    for (let i = 0; ; i++) { try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw new Error("server did not start"); await new Promise(r => setTimeout(r, 50)); } }
    let r = await post({ name: "Finn", email: "finn@example.org", kind: "report", module: "honest-records", text: "A link in it is broken." });
    assert.equal(r.status, 202); assert.deepEqual(await r.json(), { ok: true, id: 1 });
    r = await post({ name: "Gil", email: "gil@example.org", kind: "contribute", text: "I would like to help out." });
    assert.equal(r.status, 202);
    r = await post({ name: "Hana", email: "hana@example.org", kind: "nonsense", text: "Just a question here." });   // Unbekanntes bleibt «other»
    assert.equal(r.status, 202);
    for (let i = 0; i < 200 && mails().length < 6; i++) await new Promise(r => setTimeout(r, 25));
    const m = mails();
    const rep = m.find(x => x.to === "inbox@example.org" && /module report #1 from Finn/.test(x.subject));
    assert.ok(rep, "die Meldung ist nicht im Beitragspostfach"); assert.match(rep.text, /Module: https:\/\/entrosana\.app\/modules\/honest-records/);
    assert.ok(m.some(x => x.to === "inbox@example.org" && /offer to contribute #2 from Gil/.test(x.subject)));
    assert.ok(m.some(x => x.to === "info@example.org" && /other request #3 from Hana/.test(x.subject)));
    assert.equal(m.filter(x => /we received your request/.test(x.subject)).length, 3);
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); }
  const { db } = open(join(dir, "hub.sqlite"));
  assert.deepEqual(db.prepare("SELECT kind FROM requests ORDER BY id").all().map(r => r.kind), ["report", "contribute", "other"]);
  db.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
