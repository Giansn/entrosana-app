// portfolio.mjs — das Portfolio der öffentlichen Seite (028, 2026-12-27): der Link zu einem Portfolio anderswo (ein
// grosser Knopf oben auf der Seite), beschriftete Links, Werke und Arbeiten, welche Abschnitte die Seite in welcher
// Reihenfolge zeigt, und ob sie eine Person oder eine Organisation vorstellt. Wunsch des Eigentümers («clear field for
// links, pdfs, works papers and informations», «visible and customizable», «the option to make a public organisation
// profile», «a portfolio button with a lot of presence if filled with link»). Reine Funktionen über der Datenbank, wie
// journal.mjs; Fehler tragen einen HTTP-Status.
//
// Was gilt:
// - Nichts hier ist für sich öffentlich. Es erscheint nur auf der öffentlichen Seite, und die ist aus, bis die Person
//   sie einschaltet (027). publicPortfolio() liefert nur, was ein eingeschalteter Abschnitt zeigt.
// - Ein Link ist eine https-Adresse und wird so gespeichert, wie ein Browser sie liest (URL.href: der Rechnername in
//   ASCII, der Pfad kodiert). So steht in einer gespeicherten Adresse nichts Unsichtbares, und was die Seite zeigt,
//   ist, wohin der Link führt. Der Dienst ruft keinen dieser Links je auf.
// - Beschriftungen, Titel, Verlag und Zusammenfassungen gehen durch line() und lines() (contributions.mjs): gespeichert
//   ist, was geprüft wurde, ohne unsichtbare und richtungsändernde Zeichen. Und sie enthalten nach der milden Regel für
//   Namen keine Web- und keine E-Mail-Adresse: dafür gibt es das Feld, das zeigt, wohin es führt. Eine Beschriftung
//   «https://bank.example» über einem Link an einen anderen Ort kann so nicht entstehen.
// - Eine Organisation ist hier eine Angabe zur Seite, kein eigenes Ding: kein gemeinsames Anmelden, keine Mitglieder
//   (actors.org_id bleibt unbenutzt), und niemand prüft die Angabe. Darum sagt die Seite das unter dem Namen
//   (assets/profile.js; Entscheid 2026-12-27: sonst könnte sich jemand als eine Schule ausgeben), und dieselbe Marke
//   steht in der Suche und bei den Namen an den Modulen (PAGE_KIND unten).
// - Die Kette bekommt je Speichern eine Zeile mit den Namen der Teile und ihrer Zahl, nie mit dem Inhalt.
import { append } from "./audit.mjs";
import { line, lines, plainLinkIn, looksLike } from "./contributions.mjs";
import { PAGE_OPEN } from "./hold.mjs";
import { domainToUnicode } from "node:url";

export const KINDS = ["person", "organisation"];
// Die Abschnitte der öffentlichen Seite in der üblichen Reihenfolge. «works» kam mit 028 dazu, zwischen den Links
// und den Beiträgen; die anderen fünf standen schon so da.
export const SECTIONS = ["about", "documents", "links", "works", "contributions", "journal"];
export const LIMITS = Object.freeze({ links: 12, works: 30, label: 60, url: 300, name: 160, publisher: 120, summary: 600 });

function err(status, message) { const e = new Error(message); e.status = status; return e; }
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => (typeof v === "string" ? v : v == null ? "" : typeof v === "number" ? String(v) : null);

// Ein Link: «https://…», ein Rechnername mit einem Punkt, keine Zugangsdaten. Leer bleibt leer. Abgewiesen wird, was
// Leerraum oder Steuerzeichen enthält: der Parser nähme Zeilenumbrüche und Tabulatoren stillschweigend heraus, und
// gespeichert wäre dann nicht, was jemand geschickt hat.
// Die Länge zählt, wie man die Adresse liest: gespeichert steht ein «ж» als «%D0%B6» und «müller.example» als
// «xn--mller-kva.example», und so kommt sie beim nächsten Speichern zurück. Gezählt nach den gespeicherten Zeichen wäre sie
// beim zweiten Mal zu lang, und mit ihr ginge nichts mehr zu speichern (2026-12-27).
const readable = (u) => u.origin.replace(u.hostname, () => domainToUnicode(u.hostname)) + u.href.slice(u.origin.length).replace(/(?:%[0-9a-f]{2})+/gi, (run) => { try { return decodeURI(run); } catch { return run; } });
// Ein Verweis aus einem Brief der Plattform meldet an, wer ihn öffnet: hinter dem grossen Knopf einer öffentlichen Seite
// führte er Fremde in das Konto dessen, der ihn eingetragen hat (Prüfung vom 2026-12-27, F7). Wer über eine andere Adresse
// dorthin umleitet, kommt so noch durch; dafür muss die Anmeldeseite selbst fragen, bevor sie das Konto wechselt.
// Es zählen entrosana.app und, bei einer Kopie, deren eigener Rechner.
const OWN_HOSTS = ["entrosana.app", String(process.env.PUBLIC_ORIGIN || "").replace(/^https?:\/\//i, "").replace(/[:/?#].*$/, "").toLowerCase()].filter(Boolean);
const signsIn = (u) => u.searchParams.has("verify") && OWN_HOSTS.some((h) => ("." + u.hostname.replace(/\.$/, "")).endsWith("." + h));
export function httpsLink(v, what = "a link") {
  const raw = text(v); if (raw === null) throw err(400, `${what} must be text`);
  const s = raw.trim(); if (!s) return "";
  if (s.length > 4 * LIMITS.url) throw err(400, `${what} has at most ${LIMITS.url} characters`);
  if (/[\s\u0000-\u001f\u007f-\u009f]/u.test(s)) throw err(400, `${what} must not contain spaces or line breaks`);
  if (!/^https:\/\//i.test(s)) throw err(400, `${what} must begin with https://`);
  let u; try { u = new URL(s); } catch { throw err(400, `${what} must be a full address, like https://example.org/page`); }
  if (u.protocol !== "https:") throw err(400, `${what} must begin with https://`);
  if (u.username || u.password) throw err(400, `${what} must not carry a user name or a password`);
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+\.?$/.test(u.hostname)) throw err(400, `${what} needs a host name with a dot, like example.org`);
  if (signsIn(u)) throw err(400, `${what} must not be a sign-in or invitation link`);
  if (readable(u).length > LIMITS.url) throw err(400, `${what} has at most ${LIMITS.url} characters`);
  if (u.href.length > 4 * LIMITS.url) throw err(400, `${what} is too long once it is encoded`);
  return u.href;
}
// Eine Adresse, die vor dieser Regel gespeichert wurde (die Website im Profil), so wie die Regel sie heute speichern würde;
// leer, wenn sie sie abwiese.
export function shownLink(v) { try { return httpsLink(v); } catch { return ""; } }

// Ein Datum wie in JSON Resume: ein Jahr, Jahr und Monat, oder ein Tag. Geprüft wird, dass es den Tag gibt.
export function releaseDate(v, what = "the date") {
  const raw = text(v); if (raw === null) throw err(400, `${what} must be text`);
  const s = raw.trim(); if (!s) return "";
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(s);
  if (!m) throw err(400, `${what} is a year (2024), a month (2024-05) or a day (2024-05-17)`);
  const y = Number(m[1]), mo = m[2] ? Number(m[2]) : null, d = m[3] ? Number(m[3]) : null;
  if (y < 1000 || y > 2100) throw err(400, `${what} needs a year between 1000 and 2100`);
  if (mo !== null && (mo < 1 || mo > 12)) throw err(400, `${what} needs a month between 01 and 12`);
  if (d !== null && (d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate())) throw err(400, `${what} names a day that does not exist`);
  return s;
}

// Freier Text: gereinigt wie ein Name (line; für mehrere Zeilen lines), und nach der milden Regel ohne Adresse darin.
function words(v, max, what, clean = line) {
  const s = clean(v, max), link = plainLinkIn(s);
  if (link) throw err(400, `${what} must not contain a link, a web address or an e-mail address: ${looksLike(link)}`);
  return s;
}

function checkLinks(v) {
  if (!Array.isArray(v)) throw err(400, "links must be a list");
  if (v.length > LIMITS.links) throw err(400, `at most ${LIMITS.links} links`);
  return v.map((x, i) => {
    if (!plain(x)) throw err(400, `link ${i + 1} must be an object with label and url`);
    if (text(x.label) === null) throw err(400, `link ${i + 1}: the label must be text`);
    const label = words(x.label, LIMITS.label, `link ${i + 1}: the label`), url = httpsLink(x.url, `link ${i + 1}: the address`);
    if (!label) throw err(400, `link ${i + 1} needs a label`);
    if (!url) throw err(400, `link ${i + 1} needs an address`);
    return { label, url };
  });
}

function checkWorks(v) {
  if (!Array.isArray(v)) throw err(400, "works must be a list");
  if (v.length > LIMITS.works) throw err(400, `at most ${LIMITS.works} works`);
  return v.map((x, i) => {
    if (!plain(x)) throw err(400, `work ${i + 1} must be an object with a name`);
    for (const k of ["name", "publisher", "summary"]) if (text(x[k]) === null) throw err(400, `work ${i + 1}: ${k} must be text`);
    const w = `work ${i + 1}`, name = words(x.name, LIMITS.name, `${w}: the title`);
    if (!name) throw err(400, `${w} needs a title`);
    return { name, publisher: words(x.publisher, LIMITS.publisher, `${w}: the publisher`), releaseDate: releaseDate(x.releaseDate, `${w}: the date`),
      url: httpsLink(x.url, `${w}: the link`), summary: words(x.summary, LIMITS.summary, `${w}: the summary`, lines) };
  });
}

// Abschnitte: eine Liste von { key, on } in der gewünschten Reihenfolge. Jeder Schlüssel höchstens einmal; was fehlt,
// kommt eingeschaltet in der üblichen Reihenfolge dahinter, damit ein Abschnitt, den es später einmal neu gibt, bei
// niemandem verschwindet.
function checkSections(v) {
  if (!Array.isArray(v)) throw err(400, "sections must be a list");
  if (v.length > SECTIONS.length) throw err(400, `at most ${SECTIONS.length} sections`);
  const seen = new Set(), out = [];
  for (const x of v) {
    const key = plain(x) ? x.key : x, on = plain(x) && x.on !== undefined ? x.on : true;
    if (typeof key !== "string" || !SECTIONS.includes(key)) throw err(400, "sections: unknown section; known are " + SECTIONS.join(", "));
    if (typeof on !== "boolean") throw err(400, "sections: on must be true or false");
    if (seen.has(key)) throw err(400, `sections: ${key} is listed twice`);
    seen.add(key); out.push({ key, on });
  }
  for (const key of SECTIONS) if (!seen.has(key)) out.push({ key, on: true });
  return out;
}
// Gespeichert als «about,documents,-links,…»; die Vorgabe (alles an, übliche Reihenfolge) als NULL.
const storeSections = (list) => { const s = list.map(x => (x.on ? "" : "-") + x.key).join(","); return s === SECTIONS.join(",") ? null : s; };
function readSections(stored) {
  const seen = new Set(), out = [];
  for (const part of String(stored || "").split(",")) {
    const on = !part.startsWith("-"), key = on ? part : part.slice(1);
    if (SECTIONS.includes(key) && !seen.has(key)) { seen.add(key); out.push({ key, on }); }
  }
  for (const key of SECTIONS) if (!seen.has(key)) out.push({ key, on: true });
  return out;
}
// Die Bedingung «dieses Konto hat den Abschnitt ausgeschaltet» für eine Abfrage mit dem Konto als a (die Suche im
// Journal braucht sie: ein Eintrag, den die Seite nicht mehr zeigt, soll auch kein Treffer sein). key ist einer aus
// SECTIONS, nie ein Wert von aussen.
export function sectionOff(key) {
  if (!SECTIONS.includes(key)) throw new Error("unknown section");
  return `EXISTS (SELECT 1 FROM portfolio pf WHERE pf.actor_id = a.id AND (',' || IFNULL(pf.sections, '') || ',') LIKE '%,-${key},%')`;
}

// Was die öffentliche Seite eines Kontos vorstellt, für Abfragen mit dem Konto als a: «person» oder «organisation», und
// NULL, solange es keine öffentliche Seite gibt. So steht die Marke «organisation» in der Suche und an den Modulen genau
// dann, wenn die Seite sie trägt; ist die Seite aus, erfährt niemand, was sie vorstellen würde.
export const PAGE_KIND = `(CASE WHEN ${PAGE_OPEN} THEN IFNULL((SELECT pk.kind FROM portfolio pk WHERE pk.actor_id = a.id), 'person') END)`;

// Alles, was ein Konto hier hält: für das Formular, für den Export und als Antwort nach dem Speichern.
export function readPortfolio(db, actorId) {
  const row = db.prepare("SELECT kind, sections, url FROM portfolio WHERE actor_id = ?").get(actorId);
  const links = db.prepare("SELECT label, url FROM portfolio_links WHERE actor_id = ? ORDER BY pos, id").all(actorId).map(l => ({ label: l.label, url: l.url }));
  const works = db.prepare("SELECT name, publisher, released, url, summary FROM portfolio_works WHERE actor_id = ? ORDER BY pos, id").all(actorId)
    .map(w => ({ name: w.name, publisher: w.publisher || "", releaseDate: w.released || "", url: w.url || "", summary: w.summary || "" }));
  return { kind: row ? row.kind : "person", sections: readSections(row ? row.sections : null), portfolio_url: (row && row.url) || "", links, works };
}

// Was die öffentliche Seite zeigt: die Art, die eingeschalteten Abschnitte in ihrer Reihenfolge, und Links und Werke
// nur, wenn ihr Abschnitt an ist. Der Link zum Portfolio gehört zu keinem Abschnitt: er steht da, solange er ausgefüllt
// ist. Ob es die Seite überhaupt gibt, entscheidet publicProfile() (journal.mjs).
export function publicPortfolio(db, actorId) {
  const p = readPortfolio(db, actorId), shown = p.sections.filter(s => s.on).map(s => s.key);
  return { kind: p.kind, sections: shown, portfolio_url: p.portfolio_url, links: shown.includes("links") ? p.links : [], works: shown.includes("works") ? p.works : [] };
}

// Nimmt diese Änderung nur etwas weg (ein Abschnitt aus, ein Link oder ein Werk fort, der Knopf fort)? Mindestens ein Teil
// wird dann kleiner, und keiner grösser oder anders; auch die Reihenfolge bleibt. Jeder solche Aufruf braucht etwas, das
// ein gezählter Aufruf angelegt hat: darum hängt ihre Zahl am Topf des Kontos (spendUndo in server.mjs).
const keepsOrder = (less, more) => { let i = 0; for (const x of more) if (i < less.length && JSON.stringify(less[i]) === JSON.stringify(x)) i++; return i === less.length; };
function onlyLess(was, set) {
  let fewer = false;
  if (set.kind !== undefined && set.kind !== was.kind) return false;
  if (set.url !== undefined && set.url !== was.portfolio_url) { if (set.url) return false; fewer = true; }
  for (const k of ["links", "works"]) if (set[k] !== undefined) { if (!keepsOrder(set[k], was[k])) return false; if (set[k].length < was[k].length) fewer = true; }
  if (set.sections !== undefined) for (const [i, a] of was.sections.entries()) {
    const b = set.sections[i];
    if (a.key !== b.key || (b.on && !a.on)) return false;
    if (a.on && !b.on) fewer = true;
  }
  return fewer;
}

// Speichern: nur die Teile, die mitkommen (kind, sections, portfolio_url, links, works); eine Liste ersetzt die
// bisherige ganz, ein leerer Link zum Portfolio nimmt ihn weg.
// Erst wird alles geprüft, dann in einem Zug geschrieben: scheitert ein Teil, ändert sich keiner. before() läuft
// dazwischen, nach den Prüfungen und vor dem ersten Schreiben: dort steht die Stundengrenze des Aufrufers (server.mjs),
// damit eine abgewiesene Eingabe nicht zählt. Es bekommt gesagt, ob die Änderung nur etwas wegnimmt.
export function savePortfolio(db, actor, body, before = null) {
  if (!actor || !actor.id) throw err(401, "no actor");
  if (!plain(body)) throw err(400, "a JSON object is expected");
  const set = {}, said = [];
  if (body.kind !== undefined) { if (!KINDS.includes(body.kind)) throw err(400, "kind must be person or organisation"); set.kind = body.kind; said.push("kind " + body.kind); }
  if (body.sections !== undefined) { set.sections = checkSections(body.sections); said.push("sections"); }
  if (body.portfolio_url !== undefined) { set.url = httpsLink(body.portfolio_url, "the portfolio link"); said.push(set.url ? "portfolio link" : "portfolio link empty"); }
  if (body.links !== undefined) { set.links = checkLinks(body.links); said.push(`links (${set.links.length})`); }
  if (body.works !== undefined) { set.works = checkWorks(body.works); said.push(`works (${set.works.length})`); }
  if (!said.length) throw err(400, "nothing to change");
  if (before) before(onlyLess(readPortfolio(db, actor.id), set));
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (set.kind !== undefined || set.sections !== undefined || set.url !== undefined) {
      const row = db.prepare("SELECT kind, sections, url FROM portfolio WHERE actor_id = ?").get(actor.id) || { kind: "person", sections: null, url: null };
      const kind = set.kind !== undefined ? set.kind : row.kind, sections = set.sections !== undefined ? storeSections(set.sections) : row.sections, url = set.url !== undefined ? set.url || null : row.url;
      db.prepare("INSERT INTO portfolio(actor_id, kind, sections, url, updated) VALUES (?,?,?,?,?) ON CONFLICT(actor_id) DO UPDATE SET kind = excluded.kind, sections = excluded.sections, url = excluded.url, updated = excluded.updated")
        .run(actor.id, kind, sections, url, now);
    }
    if (set.links !== undefined) {
      db.prepare("DELETE FROM portfolio_links WHERE actor_id = ?").run(actor.id);
      const ins = db.prepare("INSERT INTO portfolio_links(actor_id, pos, label, url) VALUES (?,?,?,?)");
      set.links.forEach((l, i) => ins.run(actor.id, i, l.label, l.url));
    }
    if (set.works !== undefined) {
      db.prepare("DELETE FROM portfolio_works WHERE actor_id = ?").run(actor.id);
      const ins = db.prepare("INSERT INTO portfolio_works(actor_id, pos, name, publisher, released, url, summary) VALUES (?,?,?,?,?,?,?)");
      set.works.forEach((w, i) => ins.run(actor.id, i, w.name, w.publisher || null, w.releaseDate || null, w.url || null, w.summary || null));
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  append(db, { kind: "portfolio.update", actor_id: actor.id, resource: "actor:" + actor.id, text: "portfolio set: " + said.join(", ") });
  return readPortfolio(db, actor.id);
}

// Löschung des Kontos: alles hier geht mit. Läuft in der Transaktion von eraseActor (server.mjs), darum ohne eigene.
export function erasePortfolio(db, actorId) {
  for (const t of ["portfolio_links", "portfolio_works", "portfolio"]) db.prepare(`DELETE FROM ${t} WHERE actor_id = ?`).run(actorId);
}
