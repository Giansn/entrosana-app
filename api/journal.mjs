// journal.mjs — Journaleinträge und das öffentliche Profil. Reine Funktionen
// über der Datenbank; Fehler tragen einen HTTP-Status (wie applications.mjs).
import { publicFiles } from "./files.mjs";
import { append } from "./audit.mjs";
import { rolesOf } from "./policy.mjs";
import { standingOf } from "./applications.mjs";
import { publicPortfolio, sectionOff, PAGE_KIND, shownLink } from "./portfolio.mjs";
import { PAGE_OPEN } from "./hold.mjs";
import { publicTexts, textIn } from "./profile-texts.mjs";
import { plain } from "./db.mjs";
export const MAX_TEXT = 2000;
function err(status, message) { const e = new Error(message); e.status = status; return e; }
export function listJournal(db, actorId, publicOnly = false) {
  return db.prepare(`SELECT id, text, public, created, updated FROM journal WHERE actor_id = ? ${publicOnly ? "AND public = 1" : ""} ORDER BY created DESC, id DESC`).all(actorId);
}
// Privat, solange der Eintrag nicht ausdrücklich öffentlich gesetzt wird (2026-12-27, Datenschutz als Voreinstellung):
// vorher machte die Schnittstelle alles öffentlich, was nicht ausdrücklich privat war, und das Formular kam angekreuzt.
// Bestehende Einträge behalten ihren Stand; die Spalte selbst hat aus 011-journal.sql noch DEFAULT 1, geschrieben wird
// aber nur hier, immer mit Wert.
// Ja oder nein in einer Anfrage: nur true und false. Sonst gälte jeder Text als ja, auch "false" (2026-12-27, Fund D1).
export function yesNo(v, name) { if (typeof v !== "boolean") throw err(400, name + " must be true or false"); return v ? 1 : 0; }
export function addEntry(db, actor, text, pub) {
  pub = pub === undefined ? 0 : yesNo(pub, "public");
  text = String(text || "").trim();
  if (!actor || !actor.id) throw err(401, "no actor");
  if (text.length < 1 || text.length > MAX_TEXT) throw err(400, `text must be 1 to ${MAX_TEXT} characters`);
  const now = new Date().toISOString();
  const id = db.prepare("INSERT INTO journal(actor_id, text, public, created) VALUES (?,?,?,?)").run(actor.id, text, pub ? 1 : 0, now).lastInsertRowid;
  append(db, { kind: "journal.add", actor_id: actor.id, resource: "journal:" + id, text: pub ? "entry added (public)" : "entry added (private)" });
  return db.prepare("SELECT id, text, public, created, updated FROM journal WHERE id = ?").get(id);
}
export function updateEntry(db, actor, id, patch) {
  const row = db.prepare("SELECT * FROM journal WHERE id = ? AND actor_id = ?").get(Number(id), actor.id);
  if (!row) throw err(404, "not found");
  const text = patch.text !== undefined ? String(patch.text).trim() : row.text;
  if (text.length < 1 || text.length > MAX_TEXT) throw err(400, `text must be 1 to ${MAX_TEXT} characters`);
  const pub = patch.public !== undefined ? yesNo(patch.public, "public") : row.public;
  db.prepare("UPDATE journal SET text = ?, public = ?, updated = ? WHERE id = ?").run(text, pub, new Date().toISOString(), row.id);
  append(db, { kind: "journal.edit", actor_id: actor.id, resource: "journal:" + row.id, text: "entry edited" + (pub !== row.public ? (pub ? ", now public" : ", now private") : "") });
  return db.prepare("SELECT id, text, public, created, updated FROM journal WHERE id = ?").get(row.id);
}
export function deleteEntry(db, actor, id) {
  const n = db.prepare("DELETE FROM journal WHERE id = ? AND actor_id = ?").run(Number(id), actor.id).changes;
  if (!n) throw err(404, "not found");
  append(db, { kind: "journal.delete", actor_id: actor.id, resource: "journal:" + Number(id), text: "entry deleted" });
  return n;
}
// Das öffentliche Profil: Name, Stand, Profilfelder, veröffentlichte Module, öffentliche Einträge. Ohne Adresse.
// Der Slug für /contributors/<name>: Umlaute nach ae/oe/ue, ß nach ss, dann
// alles ausser Buchstaben und Ziffern zu Bindestrichen. Nicht gespeichert,
// sondern aus dem Namen gerechnet; bei zwei gleichen Namen trägt der spätere
// die Nummer hinten. Ändert sich der Name, ändert sich die Adresse — /p/<id>
// bleibt darum als feste Adresse bestehen und leitet weiter.
// Wörter mit Unterstrich, gianluca_kuehne (Wunsch des Eigentümers, 2026-09-10);
// Adressen von früher mit Bindestrich finden weiterhin, siehe publicProfileBySlug.
export function slugify(name) {
  return String(name || "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80);
}
// Mitgezählt werden nur Konten, deren öffentliche Seite eingeschaltet ist (2026-12-27, zweite Runde, C7). Vorher
// zählte jedes bestätigte Konto mit Namen: ein zweites Konto desselben Namens bekam «name_<nummer>» und las daran ab,
// dass es ein erstes gibt, auch wenn dessen Seite aus ist. Der Preis: schaltet das frühere Konto seine Seite ein oder
// aus, wechselt die Adresse des späteren zwischen «name» und «name_<nummer>»; /p/<nummer> bleibt immer gleich.
export function slugOf(db, actor) {
  const base = slugify(actor.name); if (!base) return null;
  const earlier = db.prepare(`SELECT a.id, a.name FROM actors a WHERE ${PAGE_OPEN} AND a.id < ?`).all(actor.id)
    .some(a => slugify(a.name) === base);
  return earlier ? base + "_" + actor.id : base;
}
export function publicProfileBySlug(db, slug) {
  slug = String(slug || "").toLowerCase().replace(/-/g, "_");
  const rows = db.prepare(`SELECT a.id, a.name FROM actors a WHERE ${PAGE_OPEN}`).all();
  const hit = rows.find(a => slugOf(db, a) === slug);
  return hit ? publicProfile(db, hit.id) : null;
}
// Nur für ein Konto, das seine Adresse bestätigt hat (actors.confirmed, 2026-12-27, Audit Fund 1): vorher genügten
// Adresse und Name, und beides konnte ein Fremder mit einem Vorschlag ohne Konto setzen.
// Und nur, wenn die Person ihre Seite eingeschaltet hat (actors.public_page, 027, Fund 10): ein Name allein macht
// niemanden mehr öffentlich. Dasselbe gilt unten für die Suche nach Personen und in Journaleinträgen.
// Und nicht, solange das Team sie zurückhält (029). Alles zusammen ist eine Bedingung, PAGE_OPEN in hold.mjs.
export function publicProfile(db, id) {
  const a = db.prepare(`SELECT a.* FROM actors a WHERE a.id = ? AND ${PAGE_OPEN}`).get(Number(id));
  if (!a || !a.name) return null;
  const roles = rolesOf(db, a.id);
  const modules = db.prepare("SELECT title, slug, published FROM contributions WHERE actor_id = ? AND status = 'published' AND slug IS NOT NULL ORDER BY published DESC").all(a.id);
  // Das Portfolio (028, 2026-12-27): wen die Seite vorstellt, welche Abschnitte sie in welcher Reihenfolge zeigt, dazu
  // Links und Werke. Ein ausgeschalteter Abschnitt wird nicht geliefert, nicht bloss nicht gezeichnet; die Website
  // gehört zum Abschnitt «links», die Biographie zu «about». Für eine Organisation fallen Rolle und «Schule oder
  // Organisation» weg: beides beschreibt eine Person und bleibt gespeichert, falls die Seite wieder eine wird.
  const pf = publicPortfolio(db, a.id), on = (k) => pf.sections.includes(k), org = pf.kind === "organisation";
  return { id: a.id, name: a.name, slug: slugOf(db, a), kind: pf.kind, sections: pf.sections, standing: standingOf(roles), since: String(a.created).slice(0, 10), avatar: a.avatar ? (a.avatar_updated || "1") : null,
    contact: a.contact_email || "",
    files: on("documents") ? publicFiles(db, a.id) : [],
    profile: { org: org ? "" : a.org || "", role: org ? "" : a.role || "", about: a.about || "", bio: on("about") ? a.bio || "" : "", place: a.place || "", website: on("links") ? shownLink(a.website) : "", langs: a.langs ? String(a.langs).split(",").filter(Boolean) : [] },
    text_lang: a.text_lang || null, texts: publicTexts(db, a.id, on("about")),   // about, bio und place oben sind die Hauptfassung; ihre Sprache und die weiteren Fassungen (030)
    portfolio_url: pf.portfolio_url, links: pf.links, works: pf.works,
    modules: on("contributions") ? modules : [], journal: on("journal") ? listJournal(db, a.id, true).map(e => ({ id: e.id, text: e.text, created: e.created, updated: e.updated })) : [] };
}
// Suche über Öffentliches: Profile, öffentliche Journaleinträge, veröffentlichte Module. Kein Protokoll der Frage.
export function searchPublic(db, q, { lang = null, limit = 8 } = {}) {
  q = String(q || "").trim().slice(0, 80);
  if (q.length < 2) return { people: [], journal: [], modules: [] };
  const like = "%" + plain(q).replace(/[%_]/g, " ") + "%";   // beide Seiten durch plain(): Gross und klein und Akzente zählen nicht
  // Seit 028 kann eine Seite eine Organisation vorstellen: jeder Treffer sagt es (kind), auch ein Journaleintrag und, bei
  // eingeschalteter Seite, der Name an einem Modul. Rolle und «Schule oder Organisation» der Person dahinter zählen für
  // eine Organisation weder als Zeile noch beim Suchen. Ein Journaleintrag ist nur ein Treffer, solange die Seite ihren
  // Abschnitt «journal» zeigt: der Treffer führt dorthin.
  // Die eine Zeile zählt in jeder Sprache, in der es sie gibt (030). Der Ort einer Organisation, ihre Zeile im Treffer, folgt der
  // Sprache der Seite, die fragt (lang); line_lang sagt, welche es ist, damit eine Vorlesestimme ihn richtig liest.
  const people = db.prepare(`SELECT a.id, a.name, a.org, a.role, a.place, a.text_lang, ${PAGE_KIND} AS page_kind FROM actors a WHERE ${PAGE_OPEN} AND (plain(a.name) LIKE ? OR (plain(a.org) LIKE ? AND ${PAGE_KIND} = 'person') OR plain(a.about) LIKE ?
      OR EXISTS (SELECT 1 FROM actor_texts x WHERE x.actor_id = a.id AND plain(x.about) LIKE ?)) ORDER BY a.name LIMIT ?`).all(like, like, like, like, limit)
    .map(a => { const place = a.page_kind === "organisation" ? textIn(db, a, "place", lang) : null;
      return { id: a.id, name: a.name, kind: a.page_kind, line: place ? place.text : [a.role, a.org].filter(Boolean).join(" · "), ...(place && place.text && place.lang ? { line_lang: place.lang } : {}), href: "/p/" + a.id }; });
  const journal = db.prepare(`SELECT j.id, j.text, j.created, j.actor_id, a.name, ${PAGE_KIND} AS page_kind FROM journal j JOIN actors a ON a.id = j.actor_id WHERE j.public = 1 AND ${PAGE_OPEN} AND NOT ${sectionOff("journal")} AND plain(j.text) LIKE ? ORDER BY j.created DESC LIMIT ?`).all(like, limit)
    .map(j => ({ id: j.id, text: j.text.slice(0, 140), name: j.name, kind: j.page_kind, created: j.created, href: "/p/" + j.actor_id + "#j" + j.id }));
  const modules = db.prepare(`SELECT c.title, c.slug, a.name, ${PAGE_KIND} AS page_kind FROM contributions c JOIN actors a ON a.id = c.actor_id WHERE c.status = 'published' AND c.slug IS NOT NULL AND (plain(c.title) LIKE ? OR plain(c.summary) LIKE ?) ORDER BY c.published DESC LIMIT ?`).all(like, like, limit)
    .map(c => ({ title: c.title, name: c.name, ...(c.page_kind ? { kind: c.page_kind } : {}), href: "/modules/" + c.slug }));
  return { people, journal, modules };
}
