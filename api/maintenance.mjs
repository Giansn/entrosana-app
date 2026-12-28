// maintenance.mjs — Aufbewahrungsfristen. Reine Funktionen über der Datenbank,
// damit der Test sie auf :memory: mit gestellter Uhr trifft.
//
// Regeln (docs/contributions.md, Personendaten):
//   received älter als 7 Tage: nie bestätigt, weg — samt Trail und Vorschlag.
//   Akteure der Art email, die ihre Adresse nie bestätigt haben (actors.confirmed leer, und keine Bestätigung in
//   der Kette), ohne Beitrag, Rolle und Marke, älter als 7 Tage: weg. Ein bestätigtes Konto geht hier nie; dafür
//   gibt es die ruhenden Konten unten.
//   Bestätigungsverweise: verbraucht oder abgelaufen seit 7 Tagen: weg.
//   Zugangsmarken: abgelaufen seit 7 Tagen: weg.
//   Anfragen (requests): älter als 180 Tage: weg.
//   Entschiedene Bewerbungen: 24 Monate nach dem Entscheid: weg.
// Die Kette bleibt; sie trägt keine Adressen.
import { append } from "./audit.mjs";
import { readPortfolio } from "./portfolio.mjs";
import { holdOf, holdView } from "./hold.mjs";
import { exportTexts } from "./profile-texts.mjs";

export const DAYS = 7;
export const PURGE_STEP = 200;   // so viele Platzhalter löscht das Aufräumen in einer Transaktion (siehe unten)

// Jede Regel läuft in ihrer eigenen Transaktion (2026-12-27, Audit Fund 8). Vorher liefen alle in einer, und als
// verwaist galt jedes Konto ohne Beitrag, Rolle und gültige Marke: also jede Person, die sich 30 Tage nicht
// angemeldet hatte. Hing an ihr noch eine Zeile (eine eben abgelaufene Marke, ein Journaleintrag), scheiterte das
// Löschen am Fremdschlüssel und nahm alle anderen Regeln mit zurück: die Fristen von 7 und 180 Tagen galten dann
// nicht mehr. Hing nichts an ihr, wurde ihr Konto still gelöscht, lange vor den zugesagten 24 + 3 Monaten.
// Scheitert jetzt eine Regel, laufen die anderen; am Ende wirft purge() mit dem, was geräumt ist (e.out), und den
// Gründen (e.failed), damit der Aufrufer (admin.mjs purge, der Timer) den Fehler sieht.
export function purge(db, now = new Date()) {
  const cutoff = new Date(now.getTime() - DAYS * 86400e3).toISOString();
  const out = { contributions: 0, actors: 0, verifications: 0, tokens: 0, requests: 0, applications: 0, invites: 0 };
  const failed = [];
  // Eine Regel kann in mehreren Transaktionen laufen (die Platzhalter unten): was eine davon geräumt hat, zählt dazu.
  const rule = (name, fn) => {
    db.exec("BEGIN IMMEDIATE");
    try { const n = fn(); db.exec("COMMIT"); out[name] += n; } catch (e) { db.exec("ROLLBACK"); failed.push(`${name}: ${e.message}`); }
  };
  rule("contributions", () => db.prepare("DELETE FROM contributions WHERE status = 'received' AND created < ?").run(cutoff).changes);
  rule("verifications", () => db.prepare("DELETE FROM verifications WHERE (used IS NOT NULL AND used < ?) OR (used IS NULL AND expires < ?)").run(cutoff, cutoff).changes);
  rule("tokens", () => db.prepare("DELETE FROM actor_tokens WHERE expires < ?").run(cutoff).changes);
  rule("applications", () => db.prepare("DELETE FROM applications WHERE decided IS NOT NULL AND decided < ?").run(new Date(now.getTime() - 730 * 86400e3).toISOString()).changes);   // entschiedene Bewerbungen: 24 Monate
  rule("requests", () => db.prepare("DELETE FROM requests WHERE created < ?").run(new Date(now.getTime() - 180 * 86400e3).toISOString()).changes);   // Anfragen: 180 Tage
  rule("invites", () => db.prepare("DELETE FROM invites WHERE accepted IS NULL AND created < ?").run(new Date(now.getTime() - 180 * 86400e3).toISOString()).changes);   // Einladungen ohne Antwort: 180 Tage
  // Zuletzt die Platzhalter: nie bestätigt, und (nach der ersten Regel) ohne Vorschlag. Je Zeile einzeln, damit eine,
  // an der wider Erwarten noch etwas hängt, die anderen nicht aufhält; sie bleibt stehen und wird gemeldet.
  // «Nie bestätigt» heisst: confirmed ist leer UND die Kette kennt keine Bestätigung. Lief zwischendurch der ältere
  // Code (ein Schritt zurück nach 025), dann hat er Konten bestätigt, ohne confirmed zu setzen; die Kette weiss es
  // trotzdem (verify.ok, token.cli: dieselben Quellen wie in 025-confirmed.sql), und ein solches Konto geht hier nicht.
  // Wie dort zählen nur Zeilen, die nicht älter sind als das Konto (zweite Runde, B1): Nummern werden wiederverwendet.
  // In einem Durchgang über die Kette, und der ausserhalb der Schreibsperre (2026-12-27, vierte Runde, N3; Vorschlag
  // der dritten unabhängigen Prüfung, hier um zwei Dinge erweitert). Die eine Anweisung, die hier stand, fragte die
  // Kette für jeden Kandidaten einzeln (NOT EXISTS … FROM audit, kein Index passt), und das in ihrer Schreibtransaktion:
  // 1000 fällige Platzhalter bei 400 000 Zeilen hielten die Datenbank 29,9 Sekunden. Jeder Schreibzugriff des Dienstes
  // wartete in dieser Zeit fünf Sekunden und scheiterte dann, und ein Brief, der währenddessen zurückkam, beendete ihn.
  // Jetzt: erst die Kandidaten ohne die Kette; dann ein Durchgang über die Zeilen der zwei Arten, wie in
  // confirmFromChain(); beides nur lesend. Gesperrt wird erst zum Löschen, in Stücken von PURGE_STEP Zeilen, je in einer
  // eigenen Transaktion: zwischen zwei Stücken kommt jeder andere Schreibzugriff an die Reihe, wie viele Platzhalter es
  // auch sind (das Löschen einer Zeile durchsucht jede Tabelle, die auf Konten zeigt und dafür keinen Index hat).
  // Zwischen Lesen und Löschen kann sich etwas ändern: darum prüft das Löschen selbst noch einmal, was sich ohne die
  // Kette prüfen lässt (dieselbe Zeile, noch nicht bestätigt, kein Vorschlag, keine Rolle, keine Marke). Eine
  // Bestätigung, die in dieser Zeit geschieht, setzt confirmed (GET /api/verify, admin.mjs token).
  // Dieselbe Entscheidung wie vorher: die Ressource wird als ganzes Wort verglichen («actor:12», nicht «actor:012»),
  // die Zeit als Zeichenkette.
  const stuck = [];
  let due = [];
  try {
    const candidates = db.prepare(`SELECT id, created FROM actors a WHERE a.kind = 'email' AND a.confirmed IS NULL AND a.created < ?
      AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.actor_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.actor_id = a.id)
      AND NOT EXISTS (SELECT 1 FROM actor_tokens t WHERE t.actor_id = a.id)`).all(cutoff);
    if (candidates.length) {   // ohne Kandidaten wird die Kette gar nicht gelesen
      const since = new Map(candidates.map((a) => [a.id, a.created])), byResource = new Map(candidates.map((a) => ["actor:" + a.id, a.id])), confirmed = new Set();
      for (const x of db.prepare("SELECT kind, actor_id, resource, t FROM audit WHERE kind IN ('verify.ok', 'token.cli')").iterate()) {
        const id = x.kind === "verify.ok" ? x.actor_id : byResource.get(x.resource), created = since.get(id);
        if (created !== undefined && x.t >= created) confirmed.add(id);
      }
      due = candidates.filter((a) => !confirmed.has(a.id));
    }
  } catch (e) { failed.push(`actors: ${e.message}`); }
  for (let i = 0; i < due.length; i += PURGE_STEP) {
    rule("actors", () => {
      const gone = db.prepare(`DELETE FROM actors WHERE id = ? AND created = ? AND kind = 'email' AND confirmed IS NULL
        AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.actor_id = actors.id)
        AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.actor_id = actors.id)
        AND NOT EXISTS (SELECT 1 FROM actor_tokens t WHERE t.actor_id = actors.id)`);
      let n = 0;
      for (const a of due.slice(i, i + PURGE_STEP)) { try { n += Number(gone.run(a.id, a.created).changes); } catch (e) { stuck.push(`actor ${a.id}: ${e.message}`); } }
      return n;
    });
  }
  if (stuck.length) failed.push("actors: " + stuck.join(", "));
  if (Object.values(out).some(n => n > 0) || failed.length) {
    append(db, { kind: "purge", actor_id: null, resource: null,
      text: `retention ${DAYS}d: ${out.invites} unanswered invitation(s), ${out.contributions} unconfirmed contribution(s), ${out.actors} orphan actor(s), ${out.verifications} verification(s), ${out.tokens} token(s), ${out.requests} request(s), ${out.applications} decided application(s) removed`
        + (failed.length ? ` · failed: ${[...new Set(failed.map(f => f.split(":")[0]))].join(", ")}` : "") });
  }
  if (failed.length) throw Object.assign(new Error("purge: " + failed.join("; ")), { out, failed });
  return out;
}

// Wer laut Kette bestätigt ist, bekommt confirmed nachgetragen (2026-12-27, zweite Runde, B4). Der Dienst ruft das bei
// jedem Start: läuft nach 025 eine Zeit lang wieder der ältere Code (ein Schritt zurück), bestätigt er Konten, ohne
// die Spalte zu füllen, und ihre Seite bliebe verborgen, bis sie sich wieder anmelden. Dieselben Quellen und dieselbe
// Bedingung wie in 025-confirmed.sql (nur Zeilen, die nicht älter sind als das Konto, B1); nur leere Felder, darum
// beliebig oft wiederholbar.
// In einem Durchgang (dritte Runde, E1; Vorschlag der zweiten unabhängigen Prüfung). Die eine Anweisung, die hier
// stand, las für jede nie bestätigte Zeile die ganze Kette zweimal (kein Index passt), und der Dienst lauscht erst
// danach: 54 Sekunden bei 1000 Platzhaltern und 400 000 Kettenzeilen. Jetzt: ohne solche Zeilen nichts; sonst ein
// Durchgang über die Kettenzeilen der zwei Arten, dann die älteste Sitzung, dann ein UPDATE je Zeile, die eine Zeit
// bekommt. Dieselbe Rangfolge wie vorher: «verify.ok», sonst die älteste Sitzung, sonst «token.cli».
export function confirmFromChain(db) {
  const open = db.prepare("SELECT id, created FROM actors WHERE kind = 'email' AND confirmed IS NULL").all();
  if (!open.length) return;
  const created = new Map(open.map((a) => [a.id, a.created])), ok = new Map(), cli = new Map();
  for (const x of db.prepare("SELECT kind, actor_id, resource, t FROM audit WHERE kind IN ('verify.ok', 'token.cli')").iterate()) {
    const id = x.kind === "verify.ok" ? x.actor_id : (/^actor:(\d+)$/.exec(x.resource || "") || [])[1];
    const n = id == null ? null : Number(id), since = created.get(n);
    if (since === undefined || !(x.t >= since)) continue;                 // nur Zeilen, die nicht älter sind als das Konto (B1)
    const m = x.kind === "verify.ok" ? ok : cli; if (!m.has(n) || x.t < m.get(n)) m.set(n, x.t);
  }
  const session = db.prepare("SELECT MIN(created) t FROM actor_tokens WHERE actor_id = ?"), set = db.prepare("UPDATE actors SET confirmed = ? WHERE id = ? AND confirmed IS NULL");
  for (const a of open) { const t = ok.get(a.id) ?? session.get(a.id).t ?? cli.get(a.id); if (t) set.run(t, a.id); }
}

// Alles, was der Hub über einen Akteur hält, als eine Antwort.
// In Stücken, mit begrenztem Speicher (2026-12-27, vierte Runde, N2; Befund der dritten unabhängigen Prüfung). Bis
// dahin holte der Export jede Zeile der Kette zum Konto auf einmal in den Speicher und sortierte danach aus, was vor
// dessen Zeit lag (E8), dann wurde alles als ein Stück JSON gesetzt: ein Konto mit 400 000 eigenen Zeilen brachte den
// Dienst von 70 auf 574 MB, und für 1,7 Sekunden antwortete er niemandem.
// exportPieces() liefert denselben Text Stück um Stück (wer ihn ganz liest, liest dasselbe JSON, Zeichen für Zeichen;
// die Schlüssel in derselben Folge). Jedes Stück kostet höchstens eine kurze Abfrage:
//   · die Kette in Abschnitten von EXPORT_SPAN Zeilennummern, mit der Bedingung von E8 in der Abfrage: eine Zeile zum
//     Konto zählt ab dessen Entstehen, eine zu einem Vorschlag des Kontos ab dessen Entstehen. Kein Index der Kette
//     passt zur Frage; in Abschnitten gelesen, hält auch ein Konto mit wenigen Zeilen in einer langen Kette den Dienst
//     nie länger an als für einen Abschnitt. Bis zur letzten Nummer beim Beginn: die Kette wächst nur hinten.
//   · Anfragen ebenso (kein Index auf der Adresse); Vorschläge, Journal und Einladungen in Seiten von EXPORT_PAGE Zeilen
//     nach ihrer Nummer; was klein bleibt (Bewerbungen, Dienste, Dateien, Punkte, Module, Sitzungen), auf einmal.
// Zwischen zwei Stücken ist keine Abfrage offen: der Dienst (server.mjs, sendPieces) schreibt das Stück hinaus und
// lässt andere Anfragen an die Reihe. Nichts wird gekürzt: der Export ist das Recht der Person auf das Ganze.
// Ein Stück ist höchstens EXPORT_PIECE Zeichen und eine Zeile lang, was immer eine Seite hält: kleine Stücke räumt die
// Speicherverwaltung von Node sofort wieder ab (gemessen an 1,2 Millionen Zeilen: der Dienst blieb unter 135 MB; mit
// Stücken von einer Viertelmillion Zeichen stieg er auf 185).
export const EXPORT_PAGE = 200, EXPORT_SPAN = 1000, EXPORT_PIECE = 32768;
export function* exportPieces(db, actor, { now = new Date(), page = EXPORT_PAGE, span = EXPORT_SPAN, piece = EXPORT_PIECE } = {}) {
  // 2026-10-31 (Gap 1.6): Profilfelder aus der Zeile, nicht aus dem mitgegebenen Objekt; dazu Bild, Dateien, Punkte, Module.
  // about, bio und place sind die Hauptfassung, text_lang ihre Sprache (null: nie gesagt), texts jede weitere Fassung (030).
  const row = db.prepare("SELECT * FROM actors WHERE id = ?").get(actor.id) || actor;
  const langs = String(row.langs || "").split(",").filter(Boolean);   // gespeichert als «de,fr»
  const avatar = row.avatar ? { type: row.avatar_type, updated: row.avatar_updated, base64: Buffer.from(row.avatar).toString("base64") } : null;
  yield `{"exported":${JSON.stringify(now.toISOString())},"actor":` + JSON.stringify({ id: actor.id, kind: row.kind, email: row.email, name: row.name, created: row.created, confirmed: row.confirmed || null, public_page: !!row.public_page, org: row.org || null, role: row.role || null, about: row.about || null, bio: row.bio || null, place: row.place || null, text_lang: row.text_lang || null, texts: exportTexts(db, actor.id), contact_email: row.contact_email || null, website: row.website || null, langs, ui_lang: row.ui_lang || null, roles: [...(actor.roles || [])], avatar });
  // Eine Liste: ihr Name, dann Seite um Seite, jede Seite in Stücken. Nach jeder Seite ein Stück, auch ein leeres: so
  // kommt der Dienst zum Atmen, auch wenn Abschnitt um Abschnitt nichts für dieses Konto enthält.
  function* list(name, pages, shape = (r) => r) {
    yield `,${JSON.stringify(name)}:[`;
    let first = true;
    for (const rows of pages) {
      let out = "";
      for (const r of rows) { out += (first ? "" : ",") + JSON.stringify(shape(r)); first = false; if (out.length >= piece) { yield out; out = ""; } }
      yield out;
    }
    yield "]";
  }
  // Jede Abfrage wird einmal vorbereitet und je Seite neu gestellt; zwischen zwei Seiten ist sie zurückgesetzt, nicht offen.
  const all = function* (sql, ...args) { yield db.prepare(sql).all(...args); };
  // sql endet auf «AND id > ? ORDER BY id LIMIT ?»: jede Seite beginnt hinter der letzten Nummer der vorigen.
  const paged = function* (sql, ...args) { const st = db.prepare(sql); for (let last = 0; ;) { const rows = st.all(...args, last, page); yield rows; if (rows.length < page) return; last = rows[rows.length - 1].id; } };
  // sql enthält «> ? AND … <= ?» für die Nummer: Abschnitt um Abschnitt bis max.
  const spanned = function* (sql, max, ...args) { const st = db.prepare(sql); for (let from = 0; from < max; from += span) yield st.all(from, Math.min(from + span, max), ...args); };
  const top = (table, column) => db.prepare(`SELECT COALESCE(MAX(${column}), 0) n FROM ${table}`).get().n;
  yield* list("contributions", paged("SELECT * FROM contributions WHERE actor_id = ? AND id > ? ORDER BY id LIMIT ?", actor.id),
    (c) => ({ ...c, files: JSON.parse(c.files_json || "[]"), records: JSON.parse(c.trail_json || "[]"), files_json: undefined, trail_json: undefined }));
  yield* list("applications", all("SELECT id, text, created, decided, outcome, reason FROM applications WHERE actor_id = ? ORDER BY id", actor.id));
  yield* list("requests", actor.email ? spanned("SELECT id, name, org, kind, text, created FROM requests WHERE id > ? AND id <= ? AND email = ? ORDER BY id", top("requests", "id"), actor.email) : []);
  yield* list("journal", paged("SELECT id, text, public, created, updated FROM journal WHERE actor_id = ? AND id > ? ORDER BY id LIMIT ?", actor.id));
  yield* list("invites", paged("SELECT id, email, message, created, accepted FROM invites WHERE inviter_id = ? AND id > ? ORDER BY id LIMIT ?", actor.id));
  yield* list("services", all("SELECT id, name, what, grp, place, kind, target, interval_min, created, last_state, last_status, last_checked, last_beat FROM services WHERE actor_id = ? ORDER BY id", actor.id));
  yield* list("files", all("SELECT id, name, label, type, size, sha256, public, created FROM files WHERE actor_id = ? ORDER BY id", actor.id),
    (f) => ({ ...f, public: !!f.public, download: `/api/files/${actor.id}/${f.id}/${encodeURIComponent(f.name)}` }));
  yield* list("points", all("SELECT slug, created FROM points WHERE actor_id = ? ORDER BY created", actor.id));
  yield* list("modules", all("SELECT slug, added FROM module_contributors WHERE actor_id = ? ORDER BY added", actor.id));
  // Nur Zeilen aus der eigenen Zeit (2026-12-27, dritte Runde, E8): Nummern werden wieder vergeben, die Kette vergisst
  // nichts. Ohne die Bedingung enthielt der Export eines Kontos mit wiederverwendeter Nummer die Zeilen des früheren
  // Kontos, und zu einem Vorschlag mit wiederverwendeter Nummer die des früheren Vorschlags. Eine Zeile zum Konto zählt
  // ab dessen Entstehen, eine zu einem Vorschlag ab dessen Entstehen (dieselbe Bedingung wie in 025 und im Aufräumen).
  // Seit der vierten Runde steht sie in der Abfrage: der Vorschlag wird über seine Nummer aus der Ressource gefunden
  // (ein Griff je Zeile, wie viele Vorschläge das Konto auch hat) und muss dem Konto gehören.
  yield* list("audit", spanned(`SELECT seq, t, kind, actor_id, resource, text FROM audit x WHERE seq > ? AND seq <= ?
    AND ((resource = ? AND t >= ?) OR (substr(resource, 1, 13) = 'contribution:' AND EXISTS (SELECT 1 FROM contributions c
      WHERE c.id = CAST(substr(x.resource, 14) AS INTEGER) AND c.actor_id = ? AND x.resource = 'contribution:' || c.id AND x.t >= c.created)))
    ORDER BY seq`, top("audit", "seq"), "actor:" + actor.id, row.created, actor.id));
  yield* list("tokens", all("SELECT created, expires, last_used FROM actor_tokens WHERE actor_id = ?", actor.id));
  // Links, Werke, Abschnitte und Art der öffentlichen Seite (028): höchstens 12 Links und 30 Werke, darum ein Stück.
  yield `,"portfolio":${JSON.stringify(readPortfolio(db, actor.id))}`;
  // Hält das Team zurück, was öffentlich ist: seit wann und warum (029); sonst null.
  yield `,"hold":${JSON.stringify(holdView(holdOf(db, actor.id)))}`;
  yield "}";
}
// Der ganze Export als ein Objekt: für Tests und für alles, was klein ist. Der Dienst schickt die Stücke.
export function exportActor(db, actor, options) { return JSON.parse([...exportPieces(db, actor, options)].join("")); }

// Ruhende Konten (2026-09-10): letzte Regung = jüngste Marke (last_used oder created), die jüngste Anmeldung laut Kette
// (seit der dritten Runde, siehe lastActivity) oder das Konto selbst.
// Nach NOTICE_MS ohne Regung geht ein Hinweis, nach weiteren GRACE_MS ohne Regung wird gelöscht.
// Team-Konten (owner, reviewer) und Dienstkonten sind ausgenommen. mailFn(actor) und eraseFn(actor)
// kommen vom Dienst; hier wird nur entschieden und gebucht.
export const DORMANT_NOTICE_MS = 730 * 86400e3, DORMANT_GRACE_MS = 92 * 86400e3;
// Seit der dritten Runde (2026-12-27, E5) zählt auch die jüngste Anmeldung aus der Kette: die «verify.ok»-Zeile des
// Kontos, die nicht älter ist als das Konto (eine ältere gehört einem früheren Konto mit derselben Nummer). Vorher
// vergass das Konto seine letzte Anmeldung, sobald das Aufräumen ihre Sitzung wegnahm (sieben Tage nach deren Ablauf):
// ein Konto, das älter ist als zwei Jahre, bekam den Hinweis dann immer wieder und wurde etwa vier Monate nach seiner
// letzten Anmeldung gelöscht.
// signIns: die Anmeldungen aller Konten aus einem Durchgang über die Kette (lastSignIns). Kein Index der Kette passt
// zu dieser Frage; je Konto einzeln gefragt, läse ein Durchgang die ganze Kette einmal je Konto.
export function lastSignIns(db) {
  const created = new Map(db.prepare("SELECT id, created FROM actors WHERE kind = 'email'").all().map((a) => [a.id, a.created]));
  const last = new Map();
  for (const x of db.prepare("SELECT actor_id, t FROM audit WHERE kind = 'verify.ok' AND actor_id IS NOT NULL").iterate()) {
    const since = created.get(x.actor_id);
    if (since === undefined || !(x.t >= since)) continue;
    if (!last.has(x.actor_id) || x.t > last.get(x.actor_id)) last.set(x.actor_id, x.t);
  }
  return last;
}
export function lastActivity(db, actorId, signIns = null) {
  const r = db.prepare("SELECT MAX(COALESCE(last_used, created)) t FROM actor_tokens WHERE actor_id = ?").get(actorId);
  const a = db.prepare("SELECT created FROM actors WHERE id = ?").get(actorId);
  const ok = signIns ? signIns.get(actorId)
    : a && a.created ? db.prepare("SELECT MAX(t) t FROM audit WHERE kind = 'verify.ok' AND actor_id = ? AND t >= ?").get(actorId, a.created).t : null;
  return Math.max(r && r.t ? Date.parse(r.t) : 0, a && a.created ? Date.parse(a.created) : 0, ok ? Date.parse(ok) : 0);
}
// Erst der Brief, dann der Vermerk (2026-12-27, zweite Runde, Nachtrag zu C8). Vorher wurde das Konto vermerkt und
// «notice sent» in die Kette geschrieben, bevor der Brief hinausging, und sein Ausgang nicht angesehen. War die
// Stundengrenze der Briefe erreicht (der Dienst reicht dann { ok: false } herein) oder scheiterte der Versand, lief
// die Frist trotzdem: 92 Tage später wurde das Konto gelöscht, ohne dass die Person je einen Hinweis bekommen hatte.
// Jetzt beginnt die Frist erst mit einem Brief, der hinausgegangen ist. Scheitert er, bleibt das Konto ohne Vermerk
// und ohne Zeile (out.unsent zählt es), und der nächste Durchgang versucht es wieder. Darum ist die Funktion
// asynchron: Zurücknehmen und Löschen geschehen wie bisher im ersten Durchlauf, die Hinweise danach, einer nach dem
// anderen. Meldet sich die Person an, während ihr Brief unterwegs ist, bekommt ihr Konto keinen Vermerk.
export async function dormantSweep(db, now = new Date(), mailFn = () => Promise.resolve({ ok: true }), eraseFn = () => ({})) {
  const out = { noticed: 0, erased: 0, cleared: 0 };
  const rows = db.prepare(`SELECT a.* FROM actors a WHERE a.kind = 'email' AND a.email IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.actor_id = a.id AND r.role IN ('owner', 'reviewer'))`).all();
  const due = [], signIns = lastSignIns(db);
  for (const a of rows) {
    const idle = now.getTime() - lastActivity(db, a.id, signIns);
    if (a.dormant_notice && idle < DORMANT_NOTICE_MS) {   // hat sich nach dem Hinweis gemeldet
      db.prepare("UPDATE actors SET dormant_notice = NULL WHERE id = ?").run(a.id); out.cleared++; continue;
    }
    if (!a.dormant_notice && idle >= DORMANT_NOTICE_MS) { due.push(a); continue; }
    if (a.dormant_notice && now.getTime() - Date.parse(a.dormant_notice) >= DORMANT_GRACE_MS && idle >= DORMANT_NOTICE_MS) {
      eraseFn(a); append(db, { kind: "dormant.erase", actor_id: a.id, resource: "actor:" + a.id, text: "no sign-in for 27 months; erased like a self-erasure" }); out.erased++;
    }
  }
  for (const a of due) {
    let r = null; try { r = await mailFn(a); } catch { r = null; }
    if (!r || !r.ok) { out.unsent = (out.unsent || 0) + 1; continue; }
    const still = db.prepare("SELECT dormant_notice FROM actors WHERE id = ? AND email IS NOT NULL").get(a.id);
    // Eine Anmeldung, während der Brief unterwegs war, hinterlässt eine Sitzung: die sieht lastActivity() auch mit der Liste von vorhin.
    if (!still || still.dormant_notice || now.getTime() - lastActivity(db, a.id, signIns) < DORMANT_NOTICE_MS) continue;
    db.prepare("UPDATE actors SET dormant_notice = ? WHERE id = ?").run(now.toISOString(), a.id);
    append(db, { kind: "dormant.notice", actor_id: a.id, resource: "actor:" + a.id, text: "no sign-in for 24 months; notice sent, 3 months to sign in" });
    out.noticed++;
  }
  return out;
}

