// portfolio.test.mjs — das Portfolio der öffentlichen Seite (028, 2026-12-27): beschriftete Links, Werke und Arbeiten,
// Abschnitte zum Aus- und Umstellen, und die Wahl «Person oder Organisation». Geprüft wird die Regel in portfolio.mjs
// für sich (Datenbank im Speicher), die Migration gegen Zeilen im alten Stand, und der Weg über den echten Dienst:
// nur das eigene Konto, eine Zeile in der Kette ohne Inhalt, der Export enthält es, die Löschung nimmt es mit.
// Kein Netz ausser 127.0.0.1; der Dienst bekommt einen freien Port vom System und ein eigenes HOME (services-api.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { open, migrate } from "../db.mjs";
import { readPortfolio, savePortfolio, publicPortfolio, erasePortfolio, httpsLink, releaseDate, LIMITS, SECTIONS } from "../portfolio.mjs";
import { publicProfile, searchPublic, addEntry, updateEntry } from "../journal.mjs";
import { exportActor } from "../maintenance.mjs";
import { LIMITS as BUDGET } from "../limiter.mjs";
import { oldShape } from "./old-shape.mjs";
import { api } from "./services-api.mjs";

const NOW = new Date().toISOString();
const person = (db, email, name, more = {}) => Number(db.prepare("INSERT INTO actors(kind,email,name,created,confirmed,public_page,org,role,about,bio,place,website) VALUES ('email',?,?,?,?,?,?,?,?,?,?,?)")
  .run(email, name, NOW, NOW, more.page === undefined ? 1 : more.page, more.org || null, more.role || null, more.about || null, more.bio || null, more.place || null, more.website || null).lastInsertRowid);
const refused = (fn, re) => assert.throws(fn, (e) => { assert.equal(e.status, 400, e.message); assert.match(e.message, re); return true; });
const ALL = SECTIONS.map((key) => ({ key, on: true }));

test("migration 028: bestehende konten bleiben, wie sie sind; die tabellen entstehen und halten sich an die regel", () => {
  const db = oldShape(27);
  const anna = person(db, "anna@example.org", "Anna Meier", { bio: "seit langem dabei", website: "https://example.org/" });
  const vorher = db.prepare("SELECT * FROM actors WHERE id = ?").get(anna);
  assert.ok(migrate(db).applied >= 1);
  assert.deepEqual(db.prepare(`SELECT ${Object.keys(vorher).join(", ")} FROM actors WHERE id = ?`).get(anna), vorher, "028 darf keine Zeile eines Kontos ändern");   // die Spalten von damals
  // Ohne eine Zeile hier ist alles wie zuvor: eine Person, alle Abschnitte in der üblichen Reihenfolge, nichts Neues.
  assert.deepEqual(readPortfolio(db, anna), { kind: "person", sections: ALL, portfolio_url: "", links: [], works: [] });
  const p = publicProfile(db, anna);
  assert.equal(p.kind, "person"); assert.deepEqual(p.sections, SECTIONS); assert.deepEqual(p.links, []); assert.deepEqual(p.works, []); assert.equal(p.portfolio_url, "");
  assert.equal(p.profile.bio, "seit langem dabei"); assert.equal(p.profile.website, "https://example.org/");
  assert.throws(() => db.prepare("INSERT INTO portfolio(actor_id, kind, updated) VALUES (?, 'company', ?)").run(anna, NOW), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO portfolio_links(actor_id, pos, label, url) VALUES (99999, 0, 'x', 'https://example.org/')").run(), /FOREIGN KEY constraint failed/);
  // Geht die Zeile eines Kontos je ganz (das nächtliche Aufräumen entfernt, was nie ein Konto wurde), geht alles hier mit.
  const weg = person(db, "weg@example.org", "Wer Weg");
  savePortfolio(db, { id: weg }, { kind: "organisation", links: [{ label: "Seite", url: "https://example.org/" }], works: [{ name: "Ein Werk" }] });
  db.prepare("DELETE FROM actors WHERE id = ?").run(weg);
  for (const t of ["portfolio", "portfolio_links", "portfolio_works"]) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE actor_id = ?`).get(weg).n, 0, t);
  db.close();
});

test("speichern: links, werke, abschnitte und art; eine liste ersetzt die bisherige, ein fehlender teil bleibt", () => {
  const { db } = open(":memory:"); const a = person(db, "anna@example.org", "Anna Meier"), actor = { id: a };
  const links = [{ label: "ORCID", url: "https://orcid.org/0000-0002-1825-0097" }, { label: "Schulblog", url: "https://blog.example.org/klasse-5" }];
  const works = [
    { name: "Wald als Lernort", publisher: "Schulblatt Kanton Bern", releaseDate: "2025-03", url: "https://example.org/wald.pdf", summary: "Ein Halbjahr im Wald.\nMit Arbeitsblättern." },
    { name: "Masterarbeit", publisher: "", releaseDate: "2019", url: "", summary: "" },
    { name: "Vortrag am Elternabend", releaseDate: "2026-11-05" },
  ];
  const saved = savePortfolio(db, actor, { links, works });
  assert.deepEqual(saved.links, links);
  assert.deepEqual(saved.works, [works[0], works[1], { name: "Vortrag am Elternabend", publisher: "", releaseDate: "2026-11-05", url: "", summary: "" }]);
  assert.equal(saved.kind, "person"); assert.deepEqual(saved.sections, ALL);
  assert.deepEqual(readPortfolio(db, a), saved);
  // Eine Liste ersetzt die bisherige ganz, in der Reihenfolge, in der sie kommt; was nicht mitkommt, bleibt.
  assert.deepEqual(savePortfolio(db, actor, { links: [links[1], links[0]] }).links, [links[1], links[0]]);
  assert.equal(readPortfolio(db, a).works.length, 3);
  assert.deepEqual(savePortfolio(db, actor, { links: [] }).links, []);
  assert.equal(savePortfolio(db, actor, { kind: "organisation" }).works.length, 3);
  assert.equal(readPortfolio(db, a).kind, "organisation");
  // Abschnitte: die Reihenfolge und was aus ist; was in der Liste fehlt, kommt eingeschaltet dahinter.
  const s = savePortfolio(db, actor, { sections: [{ key: "works", on: true }, { key: "journal", on: false }, "about"] }).sections;
  assert.deepEqual(s, [{ key: "works", on: true }, { key: "journal", on: false }, { key: "about", on: true }, { key: "documents", on: true }, { key: "links", on: true }, { key: "contributions", on: true }]);
  assert.equal(readPortfolio(db, a).kind, "organisation", "die Abschnitte zu speichern darf die Art nicht zurücksetzen");
  assert.equal(db.prepare("SELECT sections FROM portfolio WHERE actor_id = ?").get(a).sections, "works,-journal,about,documents,links,contributions");
  savePortfolio(db, actor, { sections: ALL });
  assert.equal(db.prepare("SELECT sections FROM portfolio WHERE actor_id = ?").get(a).sections, null, "die Vorgabe steht als NULL da");
  // Die Kette: je Speichern eine Zeile, mit den Namen der Teile und ihrer Zahl, nie mit dem Inhalt.
  const chain = db.prepare("SELECT text FROM audit WHERE kind = 'portfolio.update' ORDER BY seq").all().map(l => l.text);
  assert.equal(chain.length, 6);
  assert.equal(chain[0], "portfolio set: links (2), works (3)"); assert.equal(chain[3], "portfolio set: kind organisation"); assert.equal(chain[4], "portfolio set: sections");
  assert.doesNotMatch(chain.join("\n"), /orcid|example|Wald|Masterarbeit|ORCID/i);
  db.close();
});

test("abgewiesen: was kein https-link, kein datum, kein bekannter abschnitt ist; und dann ändert sich nichts", () => {
  const { db } = open(":memory:"); const a = person(db, "anna@example.org", "Anna Meier"), actor = { id: a };
  const good = { links: [{ label: "Seite", url: "https://example.org/" }], works: [{ name: "Ein Werk" }] };
  savePortfolio(db, actor, good); const before = JSON.stringify(readPortfolio(db, a));
  const link = (url, label = "Seite") => () => savePortfolio(db, actor, { links: [{ label, url }] });
  refused(link("http://example.org/"), /link 1: the address must begin with https:\/\//);
  refused(link("example.org"), /must begin with https:\/\//);
  refused(link("javascript:alert(1)"), /must begin with https:\/\//);
  refused(link("data:text/html,x"), /must begin with https:\/\//);
  refused(link("https://anna:geheim@example.org/"), /must not carry a user name or a password/);
  refused(link("https://example.org@evil.example/"), /must not carry a user name or a password/);
  refused(link("https://localhost/"), /needs a host name with a dot/);
  refused(link("https://[::1]/"), /needs a host name with a dot/);
  refused(link("https://exa mple.org/"), /must not contain spaces or line breaks/);
  refused(link("https://example.org/a\nb"), /must not contain spaces or line breaks/);
  refused(link("https://example.org/" + "a".repeat(LIMITS.url)), /has at most 300 characters/);
  refused(link("https://"), /must be a full address/);
  // Ein Verweis aus einem Brief der Plattform (Prüfung vom 2026-12-27, F7): er meldete an, wer ihn öffnet. In jeder
  // Schreibweise, die ein Browser gleich liest, und an jeder der drei Stellen, an denen eine Adresse stehen kann.
  const no = /must not be a sign-in or invitation link/;
  for (const url of ["https://entrosana.app/me?verify=abc", "https://www.entrosana.app/me?verify=abc", "https://ENTROSANA.app./contribute/status?a=1&verify=x", "https://entrosana.app/me?%76erify=x", "https://entrosana.app:443/me?verify"]) {
    refused(link(url), no); refused(() => savePortfolio(db, actor, { portfolio_url: url }), no); refused(() => savePortfolio(db, actor, { works: [{ name: "Ein Werk", url }] }), no); }
  // Eine Seite der Plattform ist ein Link wie jeder andere, und dasselbe Wort anderswo auch.
  for (const url of ["https://entrosana.app/p/3", "https://entrosana.app/modules/wald?lang=de", "https://example.org/?verify=1", "https://notentrosana.app/?verify=1"]) assert.equal(httpsLink(url), url);
  refused(link(""), /link 1 needs an address/);
  refused(link("https://example.org/", "   "), /link 1 needs a label/);
  refused(link("https://example.org/", { a: 1 }), /link 1: the label must be text/);
  refused(link(["https://example.org/"]), /link 1: the address must be text/);
  refused(() => savePortfolio(db, actor, { links: "https://example.org/" }), /links must be a list/);
  refused(() => savePortfolio(db, actor, { links: ["https://example.org/"] }), /link 1 must be an object/);
  refused(() => savePortfolio(db, actor, { links: Array.from({ length: LIMITS.links + 1 }, (_, i) => ({ label: "L" + i, url: "https://example.org/" + i })) }), /at most 12 links/);
  const work = (w) => () => savePortfolio(db, actor, { works: [w] });
  refused(work({ name: "" }), /work 1 needs a title/);
  refused(work({ publisher: "Verlag" }), /work 1 needs a title/);
  refused(work({ name: "W", releaseDate: "May 2024" }), /^work 1: the date is a year \(2024\), a month \(2024-05\) or a day \(2024-05-17\)$/);
  refused(work({ name: "W", releaseDate: "2024-13" }), /^work 1: the date needs a month between 01 and 12$/);
  refused(work({ name: "W", releaseDate: "2023-02-29" }), /^work 1: the date names a day that does not exist$/);
  refused(work({ name: "W", releaseDate: "0999" }), /^work 1: the date needs a year between 1000 and 2100$/);
  // Der Link zum Portfolio: dieselbe Regel wie für jeden Link, mit seinem eigenen Namen im Satz.
  refused(() => savePortfolio(db, actor, { portfolio_url: "http://example.org/" }), /^the portfolio link must begin with https:\/\/$/);
  refused(() => savePortfolio(db, actor, { portfolio_url: "javascript:alert(1)" }), /^the portfolio link must begin with https:\/\/$/);
  refused(() => savePortfolio(db, actor, { portfolio_url: ["https://example.org/"] }), /^the portfolio link must be text$/);
  // Eine Adresse in einem Text wird abgewiesen, nach der milden Regel für Namen: dafür gibt es das Feld, das zeigt, wohin es führt.
  refused(link("https://example.org/", "https://bank.example/login"), /^link 1: the label must not contain a link, a web address or an e-mail address: «https:\/\/bank\.example\/login» looks like one$/);
  refused(link("https://example.org/", "Mail an anna@example.org"), /^link 1: the label must not contain/);
  refused(work({ name: "Mehr unter www.example.org" }), /^work 1: the title must not contain/);
  refused(work({ name: "W", publisher: "https://verlag.example/" }), /^work 1: the publisher must not contain/);
  refused(work({ name: "W", summary: "Erste Zeile.\nMehr: https://example.org/mehr" }), /^work 1: the summary must not contain/);
  refused(work({ name: "W", url: "ftp://example.org/x" }), /work 1: the link must begin with https:\/\//);
  refused(work({ name: "W", summary: { x: 1 } }), /work 1: summary must be text/);
  refused(work("W"), /work 1 must be an object/);
  refused(() => savePortfolio(db, actor, { works: Array.from({ length: LIMITS.works + 1 }, (_, i) => ({ name: "W" + i })) }), /at most 30 works/);
  refused(() => savePortfolio(db, actor, { sections: ["about", "prizes"] }), /unknown section; known are about, documents, links, works, contributions, journal/);
  refused(() => savePortfolio(db, actor, { sections: ["about", { key: "about", on: false }] }), /about is listed twice/);
  refused(() => savePortfolio(db, actor, { sections: [{ key: "about", on: "no" }] }), /on must be true or false/);
  refused(() => savePortfolio(db, actor, { sections: "about" }), /sections must be a list/);
  refused(() => savePortfolio(db, actor, { kind: "company" }), /kind must be person or organisation/);
  refused(() => savePortfolio(db, actor, {}), /nothing to change/);
  refused(() => savePortfolio(db, actor, { something: 1 }), /nothing to change/);
  refused(() => savePortfolio(db, actor, []), /a JSON object is expected/);
  // Ein Teil stimmt, einer nicht: keiner wird geschrieben, auch der gute nicht.
  refused(() => savePortfolio(db, actor, { kind: "organisation", links: [{ label: "Neu", url: "https://neu.example.org/" }], works: [{ name: "" }] }), /needs a title/);
  assert.equal(JSON.stringify(readPortfolio(db, a)), before);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE kind = 'portfolio.update'").get().n, 1, "eine abgewiesene Änderung schreibt keine Zeile");
  assert.throws(() => savePortfolio(db, null, good), (e) => e.status === 401);
  // Die beiden Regeln für sich: was durchgeht, kommt so heraus, wie ein Browser es liest.
  assert.equal(httpsLink("  https://Example.ORG/Pfad?x=1#teil  "), "https://example.org/Pfad?x=1#teil");
  assert.equal(httpsLink("HTTPS://example.org"), "https://example.org/");
  assert.equal(httpsLink(""), ""); assert.equal(httpsLink(null), "");
  for (const d of ["2024", "2024-05", "2024-05-17", "2024-02-29", ""]) assert.equal(releaseDate(d), d);
  assert.equal(releaseDate(2024), "2024");
  // Titel, wie Leute sie schreiben, gehen durch: ein Punkt ohne Leerschlag, eine Nummer, ein DOI.
  const real = ["Prof.Dr. Meier und St.Gallen", "Node.js im Unterricht", "Schulblatt Nr. 3/2025", "doi:10.1000/182", "Mathematik 5./6. Klasse", "Und/oder: Lernen"];
  assert.deepEqual(savePortfolio(db, actor, { works: real.map((name) => ({ name, publisher: name, summary: name + "\n" + name })) }).works.map((w) => [w.name, w.publisher, w.summary]), real.map((n) => [n, n, n + "\n" + n]));
  db.close();
});

test("gespeichert ist, was geprüft wurde: nichts unsichtbares, und ein link so, wie der browser ihn liest", () => {
  const { db } = open(":memory:"); const a = person(db, "anna@example.org", "Anna Meier"), actor = { id: a };
  const saved = savePortfolio(db, actor, {
    links: [{ label: "  Mein\u200b Blog\u202e  \n", url: "https://bücher.example.org/über uns".replace(" ", "%20") }, { label: "x".repeat(200), url: "https://example.org/a\u200bb" }],
    works: [{ name: "Ein\u2066 Titel\u2069\tmit  Leerraum", publisher: "Ver\u200blag", summary: "erste Zeile\r\n\r\n\r\n\r\nzweite\u202e Zeile   \n" + "s".repeat(1000) }],
  });
  assert.equal(saved.links[0].label, "Mein Blog");
  assert.equal(saved.links[0].url, "https://xn--bcher-kva.example.org/%C3%BCber%20uns");
  assert.equal(saved.links[1].label.length, LIMITS.label);
  assert.equal(saved.links[1].url, "https://example.org/a%E2%80%8Bb");
  assert.equal(saved.works[0].name, "Ein Titel mit Leerraum"); assert.equal(saved.works[0].publisher, "Verlag");
  assert.ok(saved.works[0].summary.startsWith("erste Zeile\n\nzweite Zeile\n")); assert.equal(saved.works[0].summary.length, LIMITS.summary);
  assert.equal(savePortfolio(db, actor, { portfolio_url: "https://Bücher.example.org/Mappe\u200b" }).portfolio_url, "https://xn--bcher-kva.example.org/Mappe%E2%80%8B");
  // In keiner gespeicherten Zeile steht ein unsichtbares oder richtungsänderndes Zeichen, und kein Link trägt eines.
  const all = JSON.stringify([db.prepare("SELECT * FROM portfolio_links").all(), db.prepare("SELECT * FROM portfolio_works").all(), db.prepare("SELECT * FROM portfolio").all()]);
  assert.doesNotMatch(all, /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u);
  for (const l of saved.links) assert.match(l.url, /^[\x21-\x7e]+$/);
  db.close();
});

// Gefunden am 2026-12-27: gespeichert steht jeder fremde Buchstabe als «%D0%B6». Zählte die Regel diese Zeichen, wäre
// dieselbe Adresse beim nächsten Speichern zu lang, und mit ihr die ganze Liste nicht mehr zu speichern.
test("was gespeichert ist, lässt sich unverändert wieder speichern, in jeder schrift", () => {
  const { db } = open(":memory:"); const a = person(db, "anna@example.org", "Anna Meier"), actor = { id: a };
  const long = ["https://ru.example.org/wiki/" + "ж".repeat(190), "https://ar.example.org/wiki/" + "ب".repeat(150), "https://müller.example/" + "a".repeat(LIMITS.url - 23), "https://example.org/100%/" + "ü".repeat(100), "https://example.org/?q=" + "語".repeat(120)];
  for (const url of long) { const once = httpsLink(url); assert.equal(httpsLink(once), once, url.slice(0, 40)); }
  let was = savePortfolio(db, actor, { portfolio_url: long[0], links: long.map((url, i) => ({ label: "L" + i, url })), works: long.map((url, i) => ({ name: "W" + i, url })) });
  for (let i = 0; i < 2; i++) { const again = savePortfolio(db, actor, { portfolio_url: was.portfolio_url, links: was.links, works: was.works }); assert.deepEqual([again.portfolio_url, again.links, again.works], [was.portfolio_url, was.links, was.works]); was = again; }
  // Die Grenze gilt weiter, und zwar für das, was man liest: genau 300 gehen, 301 nicht. Und was ein Browser daraus macht,
  // hat seine eigene.
  const read = (n) => "https://ru.example.org/" + "ж".repeat(150) + "a".repeat(n - 173); assert.equal(read(LIMITS.url).length, LIMITS.url);
  assert.ok(httpsLink(httpsLink(read(LIMITS.url)))); refused(() => savePortfolio(db, actor, { portfolio_url: read(LIMITS.url + 1) }), /has at most 300 characters/);
  refused(() => httpsLink("https://ru.example.org/" + "ж".repeat(LIMITS.url - 23)), /is too long once it is encoded/);
  refused(() => httpsLink("https://example.org/" + "a".repeat(5 * LIMITS.url)), /has at most 300 characters/);
  db.close();
});

test("öffentlich: nur mit eingeschalteter seite, nur eingeschaltete abschnitte; eine organisation ohne rolle der person", () => {
  const { db } = open(":memory:");
  const a = person(db, "anna@example.org", "Anna Meier", { org: "Schule am See", role: "teacher", about: "Lehrerin der 5. Klasse", bio: "Ich unterrichte gern draussen.", place: "Biel", website: "https://anna.example.org/" });
  const actor = { id: a, kind: "email" };
  const links = [{ label: "ORCID", url: "https://orcid.org/0000-0002-1825-0097" }], works = [{ name: "Wald als Lernort", publisher: "Schulblatt", releaseDate: "2025", url: "", summary: "" }];
  savePortfolio(db, actor, { links, works });
  addEntry(db, actor, "Heute zum ersten Mal mit der Klasse im Wald gewesen.", true);
  let p = publicProfile(db, a);
  assert.deepEqual(p.links, links); assert.deepEqual(p.works, works); assert.equal(p.kind, "person"); assert.deepEqual(p.sections, SECTIONS);
  assert.equal(p.profile.role, "teacher"); assert.equal(p.profile.org, "Schule am See"); assert.equal(p.journal.length, 1);
  assert.equal(searchPublic(db, "ersten Mal").journal.length, 1);
  assert.deepEqual(searchPublic(db, "am See").people.map(x => [x.kind, x.line]), [["person", "teacher · Schule am See"]]);
  // Ein ausgeschalteter Abschnitt wird nicht geliefert: Links samt Website, Werke, Biographie, Journal.
  savePortfolio(db, actor, { sections: [{ key: "journal", on: false }, { key: "works", on: false }, { key: "links", on: false }, { key: "about", on: false }, "contributions", "documents"] });
  p = publicProfile(db, a);
  assert.deepEqual(p.sections, ["contributions", "documents"]);
  assert.deepEqual([p.links, p.works, p.journal, p.files], [[], [], [], []]);
  assert.equal(p.profile.website, ""); assert.equal(p.profile.bio, "");
  assert.equal(p.profile.about, "Lehrerin der 5. Klasse", "die eine Zeile steht im Kopf und gehört zu keinem Abschnitt");
  assert.equal(searchPublic(db, "ersten Mal").journal.length, 0, "ein Eintrag, den die Seite nicht mehr zeigt, ist kein Treffer");
  assert.deepEqual(publicPortfolio(db, a), { kind: "person", sections: ["contributions", "documents"], portfolio_url: "", links: [], works: [] });
  assert.equal(readPortfolio(db, a).links.length, 1, "ausgeschaltet heisst nicht gelöscht");
  savePortfolio(db, actor, { sections: SECTIONS });
  assert.equal(searchPublic(db, "ersten Mal").journal.length, 1); assert.equal(publicProfile(db, a).profile.website, "https://anna.example.org/");
  // Eine Organisation: die Seite sagt es, und Rolle und «Schule oder Organisation» der Person erscheinen nirgends.
  savePortfolio(db, actor, { kind: "organisation" });
  p = publicProfile(db, a);
  assert.equal(p.kind, "organisation"); assert.equal(p.profile.role, ""); assert.equal(p.profile.org, ""); assert.equal(p.profile.place, "Biel"); assert.deepEqual(p.links, links);
  assert.deepEqual(searchPublic(db, "Anna").people.map(x => [x.kind, x.line, x.href]), [["organisation", "Biel", "/p/" + a]]);
  assert.equal(searchPublic(db, "am See").people.length, 0, "die Schule der Person dahinter ist kein Suchwort mehr");
  assert.equal(db.prepare("SELECT role FROM actors WHERE id = ?").get(a).role, "teacher", "gespeichert bleibt es, falls die Seite wieder eine Person vorstellt");
  // Ohne eingeschaltete Seite ist nichts davon öffentlich, wie viel auch ausgefüllt ist.
  db.prepare("UPDATE actors SET public_page = 0 WHERE id = ?").run(a);
  assert.equal(publicProfile(db, a), null); assert.equal(searchPublic(db, "Anna").people.length, 0); assert.equal(searchPublic(db, "ersten Mal").journal.length, 0);
  // Export und Löschung.
  assert.deepEqual(exportActor(db, { id: a, email: "anna@example.org" }).portfolio, readPortfolio(db, a));
  erasePortfolio(db, a);
  assert.deepEqual(readPortfolio(db, a), { kind: "person", sections: ALL, portfolio_url: "", links: [], works: [] });
  db.close();
});

test("der link zum portfolio: steht da, solange er ausgefüllt ist, und gehört zu keinem abschnitt", () => {
  const { db } = open(":memory:"); const a = person(db, "anna@example.org", "Anna Meier"), actor = { id: a, kind: "email" };
  assert.equal(savePortfolio(db, actor, { portfolio_url: " https://mappe.example.org/anna " }).portfolio_url, "https://mappe.example.org/anna");
  assert.equal(publicProfile(db, a).portfolio_url, "https://mappe.example.org/anna");
  // Was sonst gespeichert wird, lässt ihn stehen, und er lässt stehen, was sonst gespeichert ist.
  savePortfolio(db, actor, { kind: "organisation" }); savePortfolio(db, actor, { sections: SECTIONS.map((key) => ({ key, on: false })) });
  assert.deepEqual(publicPortfolio(db, a), { kind: "organisation", sections: [], portfolio_url: "https://mappe.example.org/anna", links: [], works: [] });
  assert.equal(publicProfile(db, a).portfolio_url, "https://mappe.example.org/anna", "alle Abschnitte aus: der Knopf bleibt, er ist kein Abschnitt");
  savePortfolio(db, actor, { portfolio_url: "https://andere.example.org/" });
  const now = readPortfolio(db, a); assert.equal(now.kind, "organisation"); assert.equal(now.sections.every((s) => !s.on), true); assert.equal(now.portfolio_url, "https://andere.example.org/");
  assert.equal(exportActor(db, { id: a, email: "anna@example.org" }).portfolio.portfolio_url, "https://andere.example.org/");
  // Leer nimmt ihn weg; die Seite aus: niemand bekommt ihn.
  assert.equal(savePortfolio(db, actor, { portfolio_url: "" }).portfolio_url, ""); assert.equal(publicProfile(db, a).portfolio_url, "");
  assert.equal(db.prepare("SELECT url FROM portfolio WHERE actor_id = ?").get(a).url, null);
  savePortfolio(db, actor, { portfolio_url: "https://mappe.example.org/anna" }); db.prepare("UPDATE actors SET public_page = 0 WHERE id = ?").run(a); assert.equal(publicProfile(db, a), null);
  assert.deepEqual(db.prepare("SELECT text FROM audit WHERE kind = 'portfolio.update' ORDER BY seq").all().map((l) => l.text).filter((t) => /link/.test(t)), ["portfolio set: portfolio link", "portfolio set: portfolio link", "portfolio set: portfolio link empty", "portfolio set: portfolio link"]);
  db.close();
});

// Entscheid 2026-12-27: niemand prüft die Angabe «organisation», darum steht dieselbe Marke wie auf der Seite auch in der
// Suche und bei den Namen an den Modulen. Und nur dann, wenn die Seite an ist: sonst sagt sie niemandem etwas.
test("die marke «organisation»: in jedem treffer der suche und am modul, und nur bei eingeschalteter seite", () => {
  const { db } = open(":memory:");
  const o = person(db, "schule@example.org", "Schule am See", { place: "Biel" }), p = person(db, "paul@example.org", "Paul Person");
  savePortfolio(db, { id: o }, { kind: "organisation" });
  const e = addEntry(db, { id: o, kind: "email" }, "Unser Waldtag im Mai.", true); addEntry(db, { id: p, kind: "email" }, "Mein Waldtag im Juni.", true);
  const module = (who, slug, title) => db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,files_json,created,published,slug) VALUES ('module','published',?,?,'social','Ein Waldtag für alle.','[]',?,?,?)").run(who, title, NOW, NOW, slug);
  module(o, "waldtag-a", "Waldtag A"); module(p, "waldtag-b", "Waldtag B");
  let r = searchPublic(db, "Waldtag");
  assert.deepEqual(r.journal.map((x) => [x.name, x.kind]).sort(), [["Paul Person", "person"], ["Schule am See", "organisation"]]);
  assert.deepEqual(r.modules.map((x) => [x.title, x.name, x.kind]).sort(), [["Waldtag A", "Schule am See", "organisation"], ["Waldtag B", "Paul Person", "person"]]);
  assert.deepEqual(searchPublic(db, "Schule").people.map((x) => x.kind), ["organisation"]);
  updateEntry(db, { id: o }, e.id, { public: false });
  db.prepare("UPDATE actors SET public_page = 0 WHERE id = ?").run(o);
  r = searchPublic(db, "Waldtag");
  assert.deepEqual(r.modules.filter((x) => x.title === "Waldtag A").map((x) => [x.name, "kind" in x]), [["Schule am See", false]], "Seite aus: der Name am Modul bleibt, was die Seite vorstellen würde, sagt der Dienst nicht");
  db.close();
});

test("über den dienst: nur angemeldet und nur das eigene; kette ohne inhalt; export enthält es; die löschung nimmt es mit", async () => {
  const s = await api({ prepare: ({ account }) => ({ anna: account("anna@example.org"), ben: account("ben@example.org"), viel: account("viel@example.org") }), database: (db, { anna, ben }) => { for (const a of [anna, ben]) db.prepare("INSERT INTO module_contributors(slug, actor_id, added) VALUES ('ein-modul', ?, ?)").run(a.id, NOW); } });
  try {
    const { anna, ben, viel, call, rows } = s;
    assert.equal((await call(null, "GET", "/api/me/portfolio")).s, 401);
    assert.equal((await call(null, "PUT", "/api/me/portfolio", { kind: "organisation" })).s, 401);
    let r = await call(anna, "GET", "/api/me/portfolio");
    assert.equal(r.s, 200); assert.equal(r.j.kind, "person"); assert.deepEqual(r.j.links, []); assert.deepEqual(r.j.works, []);
    assert.deepEqual(r.j.limits, { ...LIMITS }); assert.deepEqual(r.j.known_sections, SECTIONS);
    const body = { kind: "organisation", portfolio_url: "https://mappe.example.org/", links: [{ label: "Schulwebsite", url: "https://schule.example.org/" }], works: [{ name: "Leitbild", releaseDate: "2024", summary: "Wie wir arbeiten." }], sections: ["works", "links"] };
    r = await call(anna, "PUT", "/api/me/portfolio", body);
    assert.equal(r.s, 200); assert.equal(r.j.ok, true); assert.equal(r.j.kind, "organisation"); assert.equal(r.j.links[0].label, "Schulwebsite"); assert.equal(r.j.works[0].name, "Leitbild");
    assert.deepEqual(r.j.sections.slice(0, 2), [{ key: "works", on: true }, { key: "links", on: true }]);
    r = await call(anna, "PUT", "/api/me/portfolio", { links: [{ label: "x", url: "http://example.org/" }] });
    assert.equal(r.s, 400); assert.match(r.j.error, /link 1: the address must begin with https:\/\//);
    assert.equal((await call(anna, "PUT", "/api/me/portfolio", { nothing: true })).s, 400);
    // Ein anderes Konto sieht und ändert nur das eigene.
    assert.deepEqual((await call(ben, "GET", "/api/me/portfolio")).j.links, []);
    await call(ben, "PUT", "/api/me/portfolio", { links: [{ label: "Ben", url: "https://ben.example.org/" }] });
    assert.equal((await call(anna, "GET", "/api/me/portfolio")).j.links[0].label, "Schulwebsite");
    // Öffentlich erst mit Namen und eingeschalteter Seite; dann mit Art, Links und Werken.
    assert.equal((await call(null, "GET", "/api/profiles/" + anna.id)).s, 404);
    assert.equal((await call(anna, "PATCH", "/api/me", { name: "Schule am See", public_page: true, role: "teacher", org: "Kollegium" })).s, 200);
    r = await call(null, "GET", "/api/profiles/" + anna.id);
    assert.equal(r.s, 200); const p = r.j.profile;
    assert.equal(p.kind, "organisation"); assert.equal(p.portfolio_url, "https://mappe.example.org/"); assert.equal(p.links[0].url, "https://schule.example.org/"); assert.equal(p.works[0].releaseDate, "2024");
    assert.deepEqual(p.sections.slice(0, 2), ["works", "links"]); assert.equal(p.profile.role, ""); assert.equal(p.profile.org, "");
    assert.equal(JSON.stringify(p).includes("anna@example.org"), false, "die Anmeldeadresse steht nie im öffentlichen Profil");
    // Am Modul: die Marke mit der Seite, und zu Ben (ohne Seite) weder Nummer noch Art.
    assert.deepEqual((await call(null, "GET", "/api/modules/meta")).j.items["ein-modul"].contributors, [{ id: anna.id, name: "Schule am See", page: true, kind: "organisation" }, { name: "N", page: false }]);
    r = await call(null, "GET", "/api/search?q=Schule");
    assert.deepEqual(r.j.people.map(x => [x.name, x.kind]), [["Schule am See", "organisation"]]);
    // Die Kette: eine Zeile je Speichern, ohne Inhalt. Der Export enthält alles.
    const chain = rows("SELECT text FROM audit WHERE kind = 'portfolio.update' AND actor_id = ? ORDER BY seq", anna.id).map(l => l.text);
    assert.deepEqual(chain, ["portfolio set: kind organisation, sections, portfolio link, links (1), works (1)"]);
    r = await call(anna, "GET", "/api/me/export");
    assert.equal(r.s, 200); assert.equal(r.j.portfolio.kind, "organisation"); assert.equal(r.j.portfolio.links[0].url, "https://schule.example.org/"); assert.equal(r.j.portfolio.works[0].summary, "Wie wir arbeiten.");
    // Jedes Speichern kommt aus dem Topf des Kontos; was abgewiesen wird, zählt nicht.
    const put = async (body) => (await call(viel, "PUT", "/api/me/portfolio", body)).s, L = (n) => ({ label: "Link " + n, url: `https://example.org/${n}` }), W = (n) => ({ name: "Werk " + n });
    const without = (...off) => ALL.map(s => ({ ...s, on: !off.includes(s.key) }));
    assert.equal(await put({ portfolio_url: "https://mappe.example.org/", links: [L(1), L(2), L(3)], works: [W(1), W(2)] }), 200);
    for (let i = 0; i < 5; i++) assert.equal(await put({ portfolio_url: "http://example.org/" }), 400);
    for (let i = 1; i < BUDGET.account; i++) assert.equal(await put({ kind: i % 2 ? "organisation" : "person" }), 200, "Speichern " + i);
    assert.equal(await put({ kind: "person" }), 429, "der Topf ist leer");
    // Leer, und trotzdem lässt sich alles zurücknehmen: ein Abschnitt aus, ein Link oder Werk fort, der Knopf fort. Was
    // etwas hinzufügt, ändert, umstellt, einschaltet oder gar nichts ändert, wartet auf die nächste Stunde.
    for (const less of [{ links: [L(1), L(3)] }, { works: [W(2)] }, { portfolio_url: "" }, { sections: without("journal") }, { sections: without("journal", "works"), links: [L(3)] }, { links: [], works: [] }]) assert.equal(await put(less), 200, JSON.stringify(less).slice(0, 80));
    for (const more of [{ links: [L(1)] }, { works: [W(1)] }, { portfolio_url: "https://mappe.example.org/" }, { sections: without("journal") }, { sections: without("journal", "works") }, { sections: [...without("journal", "works", "about")].reverse() }, { kind: "person", sections: without("journal", "works", "about") }, { links: [] }]) assert.equal(await put(more), 429, JSON.stringify(more).slice(0, 80));
    assert.deepEqual((await call(viel, "GET", "/api/me/portfolio")).j.sections.filter(s => !s.on).map(s => s.key), ["works", "journal"]);
    assert.equal(rows("SELECT COUNT(*) n FROM audit WHERE kind = 'portfolio.update' AND actor_id = ?", viel.id)[0].n, BUDGET.account + 6);
    // Die Löschung des Kontos nimmt alles mit; das öffentliche Profil ist weg.
    assert.equal((await call(anna, "DELETE", "/api/me", { account: "anna@example.org", keep: [] })).s, 200);
    for (const t of ["portfolio", "portfolio_links", "portfolio_works"]) assert.equal(rows(`SELECT COUNT(*) n FROM ${t} WHERE actor_id = ?`, anna.id)[0].n, 0, t);
    assert.equal(rows("SELECT COUNT(*) n FROM portfolio_links WHERE actor_id = ?", ben.id)[0].n, 1, "die Zeilen eines anderen Kontos bleiben");
    assert.equal((await call(null, "GET", "/api/profiles/" + anna.id)).s, 404);
  } finally { await s.stop(); }
});
