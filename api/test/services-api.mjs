// services-api.mjs — der echte Dienst (api/server.mjs) für die Tests der Dienstprüfungen (2026-12-27, dritte Runde):
// eine frische Datenbank mit Konten und Einträgen, ein freier Port vom System, und Aufrufe mit dem Zeichen eines
// Kontos. Bis dahin stand das in services-limits.test.mjs; jetzt teilen es sich die Dateien, die den Dienst brauchen.
// Kein Netz: der Dienst lauscht auf 127.0.0.1, MAIL_SEND ist /bin/true.
import { reply } from "./api-stand-in.mjs";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, openSync, closeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { open } from "../db.mjs";
import { issueToken } from "../auth.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
// Ein Port, auf dem gerade nichts lauscht (das System sucht ihn aus; die Probe ist wieder zu, bevor er benutzt wird).
export const freePort = () => new Promise((ok, bad) => { const s = createServer(); s.once("error", bad); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

// prepare({ account, service }) legt an, was der Test braucht, und gibt zurück, was er davon wiedersehen will.
//   account(email, role)                 ein bestätigtes Konto, mit Rolle («owner», «reviewer») oder ohne; { id, token }
//   service(konto, kind, target, more)   ein Eintrag direkt in der Tabelle. Ohne more ist er eben geprüft und einmal
//                                        am Tag fällig, die Prüfuhr lässt ihn also in Ruhe; more: { checked, interval,
//                                        name, state, status } (checked: null heisst sofort fällig)
// env: weitere Umgebungsvariablen für den Dienst (SVC_DNS, SVC_OUTBOUND, …).
// Zurück: was prepare lieferte, dazu call(konto, methode, pfad, rumpf) → { s, j } (konto null: ohne Zeichen),
// rows(sql, …) liest die Datenbank, log() das Anfrageprotokoll des Dienstes, said() was er auf stderr schrieb (ohne
// Nodes eigene Warnzeilen, etwa zu node:sqlite), started (wann er gestartet wurde, ms) und stop().
// database(db, angelegt): weitere Zeilen, bevor der Dienst startet (portfolio.test.mjs legt Beitragende eines Moduls an).
export async function api({ env = {}, prepare, database = null }) {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-svcapi-"));
  const { db } = open(join(dir, "hub.sqlite")); const now = new Date().toISOString();
  const account = (email, role) => { const id = Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed) VALUES ('email',?,?,?,?)").run(email, "N", now, now).lastInsertRowid); if (role) db.prepare("INSERT INTO roles(actor_id, role, granted) VALUES (?,?,?)").run(id, role, now); return { id, token: issueToken(db, id).token }; };
  const service = (a, kind, target, more = {}) => Number(db.prepare("INSERT INTO services(actor_id,name,kind,target,interval_min,created,updated,last_checked,last_state,last_status) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(a.id, more.name || "svc", kind, target, more.interval || 1440, now, now, more.checked === undefined ? now : more.checked, more.state || null, more.status || null).lastInsertRowid);
  const extra = prepare({ account, service }); if (database) database(db, extra); db.close();
  // Ein freier Port vom System, kein gewürfelter: auf einem gewürfelten kann schon etwas lauschen, und dann antwortet
  // dem Test ein fremder Dienst. Startet der eigene nicht, endet das hier mit einem Fehler und räumt auf.
  const port = await freePort(), base = `http://127.0.0.1:${port}`, errFile = join(dir, "stderr.txt"), fd = openSync(errFile, "w");
  const started = Date.now();
  const child = spawn(process.execPath, [SERVER], { stdio: ["ignore", "ignore", fd], env: { ...process.env, HOME: dir, PORT: String(port), DB_PATH: join(dir, "hub.sqlite"), LOG: join(dir, "api.log"), MAIL_SEND: "/bin/true", ...env } });
  closeSync(fd);
  const gone = (why) => { child.kill(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); return new Error(why); };
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw gone("server exited at start (" + child.exitCode + ")");
    try { await fetch(base + "/api/healthz"); break; } catch { if (i > 600) throw gone("server did not start"); await new Promise(r => setTimeout(r, 50)); }
  }
  const call = async (a, method, path, body) => { const r = await fetch(base + path, { method, headers: { ...(a ? { Authorization: "Bearer " + a.token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return reply(r); };
  const rows = (sql, ...args) => { const ro = new DatabaseSync(join(dir, "hub.sqlite"), { readOnly: true }); try { return ro.prepare(sql).all(...args); } finally { ro.close(); } };
  const read = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
  return { ...extra, base, started, call, rows, log: () => read(join(dir, "api.log")), said: () => read(errFile).split("\n").filter((line) => line && !/^\(node:\d+\) |^\(Use `node /.test(line)).join("\n"), alive: () => child.exitCode === null,
    stop: async () => { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } };
}
