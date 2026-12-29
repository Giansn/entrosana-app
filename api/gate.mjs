// gate.mjs — der Rückweg durch das Tor: ein veröffentlichtes Modul zurücknehmen (2026-12-27, Textprüfung T6).
//
// Ein Weg für beide, die es können: die Prüfseite und die Konsole (PATCH /api/contributions/<id> in server.mjs) und der Befehl
// auf der Maschine (admin.mjs unpublish). Bis dahin tat jeder etwas anderes. Im Netz gingen Beitragende und Punkte mit, aber
// niemand schrieb der Person. Auf der Maschine fragte niemand nach dem Grund, die Statusseite zeigte weiter den der
// Veröffentlichung, und Beitragende und Punkte blieben stehen, für das nächste Modul, das denselben Kurznamen bekam.
//
// Den Brief mit dem Grund (mails.mjs, takenBack) schickt, wer aufruft: der Dienst nach der Antwort, der Befehl sofort.
import { append } from "./audit.mjs";
import { lines, LIMITS } from "./contributions.mjs";
import { readCatalogue, removeEntry } from "./publish.mjs";

function err(status, message) { const e = new Error(message); e.status = status; return e; }

// actorId: wer es im Netz tut; ohne ihn war es der Eigentümer auf der Maschine. Die Kette nennt den Beitrag, nie den Grund.
export function takeBack(db, c, reason, actorId = null) {
  const text = lines(reason, LIMITS.reason + 1), via = actorId ? "" : " via cli (owner on the machine)";
  if (text.length < 3) throw err(400, "reason required");
  if (text.length > LIMITS.reason) throw err(400, `the reason has at most ${LIMITS.reason} characters`);
  if (c.status !== "published") throw err(409, `not published (${c.status})`);
  // Ein Original des Katalogs (Spur nicht «contributed») wird nie über diesen Weg entfernt.
  const entry = ((readCatalogue().modules || {}).list || []).find((x) => x.slug === c.slug);
  if (entry && entry.track !== "contributed") throw err(409, "original catalogue entry: it is edited in the catalogue, not taken back here");
  // Hat die Person ihr Konto gelöscht und das Modul unter ihrem Namen stehen lassen, geht jetzt auch der Vorschlag, und mit dem
  // letzten ihr Name: sie blieben sonst für immer, und niemand dürfte sie löschen (docs, privacy/retention).
  const who = db.prepare("SELECT id, kind, email FROM actors WHERE id = ?").get(c.actor_id), erased = !!who && who.kind === "email" && who.email === null;
  // Erst die Sperre der Datenbank, dann die Datei, dann die Zeilen. Ist die Datenbank belegt, geschieht nichts. Lässt sich die Datei
  // nicht ändern, steht das Modul noch im Katalog: dann bleibt alles, wie es war, und niemand bekommt einen Brief.
  let gone = { removed: false };
  db.exec("BEGIN IMMEDIATE");
  try {
    if (entry) gone = removeEntry("modules", c.slug);
    if (entry && !gone.removed) throw new Error("entry not found in the file");
  } catch (e) {
    db.exec("ROLLBACK");
    append(db, { kind: "unpublish.failed", actor_id: actorId, resource: "contribution:" + c.id, text: String(e.message).slice(0, 200) + via });
    throw err(500, "the catalogue file could not be changed; the module is still published");
  }
  try {
    db.prepare("DELETE FROM module_contributors WHERE slug = ?").run(c.slug);
    db.prepare("DELETE FROM points WHERE slug = ?").run(c.slug);
    if (erased) {
      db.prepare("DELETE FROM contributions WHERE id = ?").run(c.id);
      db.prepare("UPDATE actors SET name = '(erased)' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM contributions WHERE actor_id = ?)").run(who.id, who.id);
    } else db.prepare("UPDATE contributions SET status = 'admitted', published = NULL, published_by = NULL, slug = NULL, reason = ? WHERE id = ?").run(text, c.id);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  append(db, { kind: "unpublish", actor_id: actorId, resource: "contribution:" + c.id, text: `taken back from the catalogue${via}` + (erased ? "; proposal deleted, its account was erased before" : " (reason on the contribution)") });
  return { removed: gone.removed, reason: text, erased };
}
