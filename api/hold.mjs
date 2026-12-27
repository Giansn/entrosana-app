// hold.mjs — das Team nimmt aus der Öffentlichkeit, was ein Konto öffentlich gestellt hat, und gibt es wieder frei (029,
// 2026-12-27). Ein Schalter mit einem Weg zurück, bedient auf der Maschine (admin.mjs: hold, lift); im Netz gibt es keinen
// Aufruf dafür, auch nicht für das Team.
//
// Was gilt, solange ein Konto zurückgehalten ist:
// - Für alle anderen gibt es nicht, was es öffentlich gestellt hat; jede Adresse antwortet wie eine, die es nie gab.
//   Geprüft wird dort, wo gelesen wird, an zwei Stellen für alles:
//     PAGE_OPEN (unten)  öffentliche Seite, ihr Name in /contributors/<name>, Portfolio, Journal, Suche, der Verweis hinter
//                        einem Namen am Modul (journal.mjs, portfolio.mjs, server.mjs) und das Bild (server.mjs)
//     holdOf             öffentliche Dateien: sie sind offen, ob die Seite an ist oder aus (server.mjs, /api/files/…)
// - Der Name an einem veröffentlichten Modul bleibt, ohne Verweis: er gehört zum Modul und seiner Lizenz.
// - Das Konto selbst liest, ändert, exportiert und löscht alles wie zuvor. Den Grund sieht es auf der Kontoseite, im Brief
//   und im Export.
// - Nichts an seinen Angaben ändert sich. Darum bringt lift genau das zurück, was da war, auch was inzwischen dazukam.
import { randomBytes } from "node:crypto";
import { append } from "./audit.mjs";
import { lines } from "./contributions.mjs";

export const REASON_MAX = 600;

// Die Bedingung «dieses Konto zeigt eine öffentliche Seite», für jede Abfrage mit dem Konto als a: eine bestätigte Adresse,
// ein Name, die Seite eingeschaltet (025, 027), und das Team hält sie nicht zurück (029). Sie steht nur hier: bis 029 stand
// sie an acht Stellen ausgeschrieben, und eine vergessene hätte die Seite dort weiter gezeigt.
export const PAGE_OPEN = "(a.kind = 'email' AND a.email IS NOT NULL AND a.confirmed IS NOT NULL AND a.public_page = 1 AND a.name IS NOT NULL AND NOT EXISTS (SELECT 1 FROM holds h WHERE h.actor_id = a.id))";

function err(status, message) { const e = new Error(message); e.status = status; return e; }

export const holdOf = (db, actorId) => db.prepare("SELECT since, reason, pic, mailed FROM holds WHERE actor_id = ?").get(Number(actorId)) || null;
// Was das Konto selbst und das Team davon sehen: seit wann und warum. pic bleibt hier.
export const holdView = (h) => (h ? { since: h.since, reason: h.reason } : null);

// Zurückhalten. Steht schon eine Zeile, ersetzt der neue Grund den alten, und since bleibt. Je Aufruf eine Zeile in der
// Kette: die Nummer des Kontos und die Art, ohne Grund und ohne Namen (die Kette vergisst nichts).
export function setHold(db, actorId, reason) {
  const text = lines(reason, REASON_MAX + 1);
  if (!text) throw err(400, "a reason is needed");
  if (text.length > REASON_MAX) throw err(400, `the reason has at most ${REASON_MAX} characters`);
  const before = holdOf(db, actorId);
  if (before) db.prepare("UPDATE holds SET reason = ?, mailed = NULL WHERE actor_id = ?").run(text, Number(actorId));
  else db.prepare("INSERT INTO holds(actor_id, since, reason, pic) VALUES (?,?,?,?)").run(Number(actorId), new Date().toISOString(), text, randomBytes(16).toString("hex"));
  append(db, { kind: "account.hold", actor_id: null, resource: "actor:" + Number(actorId), text: before ? "hold kept, reason replaced (owner on the machine)" : "taken out of public view (owner on the machine)" });
  return { ...holdOf(db, actorId), again: !!before };
}
// Freigeben. Der Grund ist danach nirgends mehr gespeichert. Die Zeile sagt nur, was geschah: ob danach etwas öffentlich ist,
// hängt daran, was das Konto eingestellt hat.
export function liftHold(db, actorId) {
  if (!db.prepare("DELETE FROM holds WHERE actor_id = ?").run(Number(actorId)).changes) return false;
  append(db, { kind: "account.lift", actor_id: null, resource: "actor:" + Number(actorId), text: "hold lifted (owner on the machine)" });
  return true;
}
export const holdMailed = (db, actorId) => { db.prepare("UPDATE holds SET mailed = ? WHERE actor_id = ?").run(new Date().toISOString(), Number(actorId)); };
// Löschung des Kontos (eraseActor in server.mjs): der Grund geht mit, und wer später dieselbe Nummer bekommt, beginnt frei.
export const eraseHold = (db, actorId) => { db.prepare("DELETE FROM holds WHERE actor_id = ?").run(Number(actorId)); };
