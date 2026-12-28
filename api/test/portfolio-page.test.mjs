// portfolio-page.test.mjs — die beiden Seiten zum Portfolio (028, 2026-12-27), ohne Browser (page-stand-in.mjs):
// das Formular im Reiter «Profile» von /me (assets/portfolio.js, gerufen von assets/me.js) und die öffentliche Seite
// (assets/profile.js); dazu, wo der Name einer Organisation sonst noch steht: Karten, Modulseite und Suche. Geprüft wird,
// was gezeichnet und was gesendet wird, und was die Seite sagt, wenn das Speichern scheitert oder die Antwort ausbleibt.
// Layout und Tastatur stehen nicht hier: die wurden in Chromium, Firefox und WebKit gemessen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";
import { SECTIONS, LIMITS } from "../portfolio.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signedIn = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "collector" }) };
const none = { ok: true, items: [] };
const ME = { id: 3, kind: "email", email: "anna@example.org", name: "Anna Meier", created: "2026-12-01T10:00:00.000Z", roles: [], standing: "collector", slug: "anna_meier", ui_lang: null, public_page: true,
  profile: { org: "Schule am See", role: "teacher", about: "", bio: "", place: "", contact: "", website: "", langs: [] }, avatar: null, application: null };
const ALL = SECTIONS.map((key) => ({ key, on: true }));

// Die Kontoseite mit einem Dienst, der sich merkt, was gespeichert ist, wie der echte: PUT ersetzt die Teile, die kommen.
async function account({ portfolio = {}, put = null, profile = {}, words = null } = {}) {
  let held = { kind: "person", sections: ALL, portfolio_url: "", links: [], works: [], ...portfolio };
  const puts = [];
  const p = await page({ script: ["assets/portfolio.js", "assets/me.js"], hosts: ["me"], store: signedIn, words, api: {
    "GET /api/me": () => [200, { ...ME, profile: { ...ME.profile, ...profile } }], "PATCH /api/me": () => [200, { ok: true, name: ME.name, public_page: true, profile: ME.profile }],
    "GET /api/me/services": () => [200, none], "GET /api/me/journal": () => [200, none], "GET /api/me/files": () => [200, { ...none, used: 0, quota: 1, max_file: 1 }],
    "GET /api/contributions": () => [200, none], "GET /api/me/invites": () => [200, none], "GET /api/me/devices": () => [200, none],
    "GET /api/me/portfolio": () => [200, { ok: true, ...held, limits: { ...LIMITS }, known_sections: SECTIONS }],
    "PUT /api/me/portfolio": (req) => { puts.push(req.body); const custom = put && put(req.body, puts.length); if (custom) return custom; held = { ...held, ...req.body }; return [200, { ok: true, ...held }]; } } });
  const inputs = (cls) => p.all((n) => (n.tag === "input" || n.tag === "textarea") && n.closest("." + cls));
  const button = (re) => p.all((n) => n.tag === "button" && (re.test(n.textContent) || re.test(n.getAttribute("aria-label") || "")));
  const type = (input, value) => { input.value = value; input.fire("input"); };
  const fieldOf = (re) => p.all((n) => n.tag === "div" && n.className.split(" ").includes("field") && re.test((n.querySelector("label") || { textContent: "" }).textContent))[0];
  const button1 = () => fieldOf(/^Portfolio \(optional\)$/).querySelector("input");
  return { p, puts, inputs, button, type, fieldOf, button1, forms: () => p.all((n) => n.tag === "form" && n.className === "pfo__form") };
}

test("kontoseite: links und werke stehen im reiter «Profile» und werden mit ihrem knopf gespeichert", async () => {
  const a = await account({ portfolio: { links: [{ label: "ORCID", url: "https://orcid.org/0000-0002-1825-0097" }] } }), { p } = a;
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  for (const h of ["Portfolio and links", "Works and papers", "Sections of your public page"]) assert.equal(p.withText(new RegExp("^" + h + "$"), "h2").length, 1, h);
  // Was öffentlich wird, steht unter der Bedingung, die seit 027 überall gilt.
  assert.match(p.text(), /Other addresses, each with a label, such as a school website or a blog, are listed there under «Links», below your website, if that section is on\. Nothing here is public while your public page is off\./);
  assert.match(p.text(), /They appear on your public page under «Works and papers», if your public page and that section are on\./);
  assert.match(p.text(), /No works or papers yet\./);
  assert.deepEqual(a.inputs("pfo__row--link").map((i) => i.value), ["ORCID", "https://orcid.org/0000-0002-1825-0097"]);
  assert.equal(p.all((n) => n.getAttribute("role") === "group" && n.getAttribute("aria-label") === "Link 1").length, 1, "die Zeile trägt ihren Namen für Vorleseprogramme");
  // Eine Zeile dazu, tippen: die Seite sagt, dass es noch nicht gespeichert ist; gesendet ist noch nichts.
  a.button(/^Add a link$/)[0].click();
  let li = a.inputs("pfo__row--link"); assert.equal(li.length, 4); assert.equal(p.focused(), li[2], "die neue Zeile hat den Fokus");
  a.type(li[2], "Blog"); a.type(li[3], "blog.example.org");
  assert.match(p.text(), /Not saved yet\./); assert.equal(a.puts.length, 0);
  // Ohne https geht nichts hinaus, und das Feld sagt, was fehlt.
  a.forms()[0].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 0); assert.equal(li[3].getAttribute("aria-invalid"), "true"); assert.match(p.text(), /A full address that begins with https:\/\/\./);
  a.type(li[3], "https://blog.example.org/"); assert.equal(li[3].getAttribute("aria-invalid"), null);
  a.forms()[0].fire("submit"); await p.settle();
  assert.deepEqual(a.puts, [{ links: [{ label: "ORCID", url: "https://orcid.org/0000-0002-1825-0097" }, { label: "Blog", url: "https://blog.example.org/" }], portfolio_url: "" }]);
  assert.match(p.text(), /Saved\./); assert.doesNotMatch(p.text(), /Not saved yet/);
  // Verschieben: die zweite Zeile hinauf; der Fokus bleibt bei der Zeile, und gespeichert wird in der neuen Reihenfolge.
  const ups = a.button(/^Move up$/).filter((b) => b.closest(".pfo__row--link")); assert.equal(ups[0].disabled, true); assert.equal(ups[1].disabled, false);
  ups[1].click();
  assert.deepEqual(a.inputs("pfo__row--link").map((i) => i.value).filter((_, i) => i % 2 === 0), ["Blog", "ORCID"]);
  assert.match(p.text(), /Now number 1 of 2\. Not saved yet\./); assert.equal(p.focused().getAttribute("aria-label"), "Move down", "oben angekommen: der Fokus geht auf den Knopf, der noch etwas tut");
  // Eine leere Zeile wird nicht gesendet; ein Werk braucht nur den Titel, ein Datum muss eines sein.
  a.button(/^Add a link$/)[0].click();
  a.forms()[0].fire("submit"); await p.settle();
  assert.deepEqual(a.puts[1], { links: [{ label: "Blog", url: "https://blog.example.org/" }, { label: "ORCID", url: "https://orcid.org/0000-0002-1825-0097" }], portfolio_url: "" });
  assert.equal(a.inputs("pfo__row--link").length, 4, "die leere Zeile ist nach dem Speichern weg");
  a.button(/^Add a work$/)[0].click();
  const w = a.inputs("pfo__row--work"); assert.equal(w.length, 5);
  a.type(w[1], "Schulblatt"); a.forms()[1].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 2); assert.match(p.text(), /Give the work a title\./);
  a.type(w[0], "Wald als Lernort"); a.type(w[2], "March 2025"); a.forms()[1].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 2); assert.match(p.text(), /A year like 2025, a month like 2025-03 or a day like 2025-03-17\./);
  a.type(w[2], "2025-03"); a.type(w[4], "Ein Halbjahr im Wald."); a.forms()[1].fire("submit"); await p.settle();
  assert.deepEqual(a.puts[2], { works: [{ name: "Wald als Lernort", publisher: "Schulblatt", releaseDate: "2025-03", url: "", summary: "Ein Halbjahr im Wald." }] });
  // Entfernen: die Zeile geht, der Fokus auf «Add a work», gespeichert wird die leere Liste erst mit dem Knopf.
  a.button(/^Remove$/).filter((b) => b.closest(".pfo__row--work"))[0].click();
  assert.equal(a.inputs("pfo__row--work").length, 0); assert.equal(p.focused().textContent, "Add a work"); assert.equal(a.puts.length, 3);
  a.forms()[1].fire("submit"); await p.settle();
  assert.deepEqual(a.puts[3], { works: [] });
  assert.deepEqual(p.errors, []);
});

test("kontoseite: der satz des dienstes steht am feld der zeile, zu der er gehört; höchstens zwölf links", async () => {
  const twelve = Array.from({ length: LIMITS.links }, (_, i) => ({ label: "L" + (i + 1), url: "https://example.org/" + (i + 1) }));
  const a = await account({ portfolio: { links: twelve.slice(0, 2) }, put: (body) => (body.links && body.links.some((l) => /localhost/.test(l.url)) ? [400, { error: "link 2: the address needs a host name with a dot, like example.org" }] : null) }), { p } = a;
  const li = a.inputs("pfo__row--link");
  a.type(li[3], "https://localhost/x"); a.forms()[0].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 1); assert.equal(li[3].getAttribute("aria-invalid"), "true"); assert.equal(li[1].getAttribute("aria-invalid"), null);
  assert.match(p.text(), /Not saved: link 2: the address needs a host name with a dot, like example\.org\./);
  assert.match(p.text(), /Not saved yet|Not saved:/); assert.doesNotMatch(p.text(), /Saved\./);
  const full = await account({ portfolio: { links: twelve } });
  assert.equal(full.button(/^Add a link$/)[0].disabled, true); assert.match(full.p.text(), /12 of 12/);
  assert.deepEqual(full.p.errors, []);
});

test("kontoseite: abschnitte und die wahl «person oder organisation» speichern von selbst, eines nach dem anderen", async () => {
  const a = await account(), { p } = a;
  const sw = (name) => p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs") && n.textContent === name)[0].input;
  assert.deepEqual(p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs")).map((l) => l.textContent), ["About", "Documents", "Links", "Works and papers", "Contributions", "Journal"]);
  sw("Journal").checked = false; sw("Journal").fire("change"); await p.settle();
  assert.deepEqual(a.puts[0], { sections: ALL.map((s) => (s.key === "journal" ? { key: "journal", on: false } : s)) });
  assert.match(p.text(), /Saved\./);
  const up = a.button(/^Move «Works and papers» up$/)[0]; up.click(); await p.settle();
  assert.deepEqual(a.puts[1].sections.map((s) => s.key), ["about", "documents", "works", "links", "contributions", "journal"]);
  assert.equal(a.puts[1].sections[5].on, false, "die Reihenfolge zu ändern schaltet nichts wieder ein");
  assert.equal(p.focused(), up, "der Fokus bleibt auf dem Knopf, damit er noch einmal gedrückt werden kann");
  assert.match(p.text(), /Off means off this page\. «About» is your biography, and «Links» includes your website\. Modules published under your name stay in the catalogue, and a file you mark public stays open to anyone who has its link\./);
  // Organisation: «School or organisation» und «Role» fallen weg, drei Felder heissen, was sie dann sind.
  const radios = p.all((n) => n.tag === "input" && n.type === "radio"); assert.equal(radios.length, 2); assert.equal(radios[0].checked, true);
  assert.equal(a.fieldOf(/^Role/).hidden, false); assert.ok(a.fieldOf(/^Your name$/));
  radios[0].checked = false; radios[1].checked = true; radios[1].fire("change"); await p.settle();
  assert.deepEqual(a.puts[2], { kind: "organisation" });
  assert.match(p.text(), /Saved\. The page presents an organisation\./);
  assert.equal(a.fieldOf(/^Role/).hidden, true); assert.equal(a.fieldOf(/^School or organisation/).hidden, true);
  assert.ok(a.fieldOf(/^Name of the organisation$/)); assert.ok(a.fieldOf(/^One line about the organisation \(optional\)$/)); assert.ok(a.fieldOf(/^About the organisation \(optional\)$/));
  assert.equal(a.fieldOf(/^Your name$/), undefined);
  radios[1].checked = false; radios[0].checked = true; radios[0].fire("change"); await p.settle();
  assert.deepEqual(a.puts[3], { kind: "person" }); assert.equal(a.fieldOf(/^Role/).hidden, false); assert.ok(a.fieldOf(/^Biography \(optional\)$/));
  assert.match(p.text(), /You state this yourself; entrosana does not check it, and an organisation's page says so below the name\./);
  assert.deepEqual(p.errors, []);
});

test("kontoseite: abgewiesen heisst zurück auf das gespeicherte, und ohne antwort sagt die seite, dass sie es nicht weiss", async () => {
  // 429: der Schalter und die Auswahl stehen wieder so, wie es gespeichert ist, und der Satz sagt das.
  let a = await account({ portfolio: { kind: "organisation" }, put: () => [429, { error: "too many changes this hour" }] }), p = a.p;
  let radios = p.all((n) => n.tag === "input" && n.type === "radio"); assert.equal(radios[1].checked, true);
  radios[1].checked = false; radios[0].checked = true; radios[0].fire("change"); await p.settle();
  radios = p.all((n) => n.tag === "input" && n.type === "radio");
  assert.equal(radios[1].checked, true); assert.equal(radios[0].checked, false);
  assert.match(p.text(), /Not saved: too many changes this hour\. What you see is what is stored\./);
  assert.equal(a.fieldOf(/^Role/).hidden, true, "die Felder des Formulars folgen dem, was gespeichert ist");
  const journal = () => p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs") && n.textContent === "Journal")[0].input;
  journal().checked = false; journal().fire("change"); await p.settle();
  assert.equal(journal().checked, true, "der Abschnitt ist wieder an: so ist es gespeichert");
  assert.equal(p.withText(/^Not saved: too many changes this hour\. What you see is what is stored\.$/).length, 2);
  // Keine Antwort: die Seite weiss nicht, ob gespeichert wurde, und sagt genau das; sie stellt nichts zurück.
  a = await account({ put: () => Promise.reject(new Error("netz")) }); p = a.p;
  const j2 = p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs") && n.textContent === "Journal")[0].input;
  j2.checked = false; j2.fire("change"); await p.settle();
  assert.match(p.text(), /No answer from the platform's server, so this page does not know whether that was saved\. Reload it to see what is stored\./);
  assert.equal(j2.checked, false); assert.doesNotMatch(p.text(), /Saved\./);
  a.button(/^Add a link$/)[0].click(); const li = a.inputs("pfo__row--link"); a.type(li[0], "Blog"); a.type(li[1], "https://blog.example.org/");
  a.forms()[0].fire("submit"); await p.settle();
  assert.equal(p.withText(/^No answer from the platform's server, so this page does not know whether that was saved\. Reload it to see what is stored\.$/).length, 2);
  assert.equal(a.inputs("pfo__row--link")[0].value, "Blog", "was getippt wurde, bleibt stehen");
  assert.deepEqual(p.errors, []);
  // Eine Antwort, die nicht vom Dienst kommt (ein Fehler unterwegs, ein 200 ohne Inhalt), sagt auch nichts darüber, ob
  // gespeichert wurde: derselbe Satz, kein «Not saved: 200», und nichts springt zurück.
  for (const answer of [[200, {}], [502, {}], [504, { error: "gateway" }]]) {
    a = await account({ put: () => answer }); p = a.p;
    const j = p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs") && n.textContent === "Journal")[0].input;
    j.checked = false; j.fire("change"); await p.settle();
    a.button(/^Add a link$/)[0].click(); const l = a.inputs("pfo__row--link"); a.type(l[0], "Blog"); a.type(l[1], "https://blog.example.org/"); a.forms()[0].fire("submit"); await p.settle();
    assert.equal(p.withText(/^No answer from the platform's server, so this page does not know whether that was saved\. Reload it to see what is stored\.$/).length, 2, JSON.stringify(answer));
    assert.equal(j.checked, false); assert.equal(l[0].value, "Blog"); assert.doesNotMatch(p.text(), /Not saved:|Saved\./); assert.deepEqual(p.errors, []);
  }
});

test("kontoseite: getipptes übersteht ein neuzeichnen, und die seite fragt beim verlassen nur, wenn etwas ungespeichert ist", async () => {
  const a = await account(), { p } = a;
  p.fireWindow("beforeunload"); assert.deepEqual(p.errors, []);
  a.button(/^Add a link$/)[0].click(); const li = a.inputs("pfo__row--link"); a.type(li[0], "Blog"); a.type(li[1], "https://blog.example.org/"); a.type(a.button1(), "https://mappe.example.org/");
  // «Save profile» zeichnet die ganze Kontoseite neu (refresh in me.js): die Zeile ist danach noch da, und die Seite sagt, warum.
  const profileForm = p.all((n) => n.tag === "form" && n.className !== "pfo__form" && n.closest(".pf__edit-form"))[0];
  profileForm.fire("submit"); await p.settle();
  assert.deepEqual(a.inputs("pfo__row--link").map((i) => i.value), ["Blog", "https://blog.example.org/"]); assert.equal(a.button1().value, "https://mappe.example.org/");
  assert.match(p.text(), /Not saved yet: what you typed here is still only on this page\./);
  assert.equal(a.puts.length, 0);
  let asked = 0; const ev = { type: "beforeunload", preventDefault() { asked++; } };
  // fireWindow gibt kein Ereignis mit preventDefault mit; der Wächter darf daran nicht scheitern.
  p.fireWindow("beforeunload"); assert.deepEqual(p.errors, []); assert.equal(asked, 0); void ev;
  a.forms()[0].fire("submit"); await p.settle();
  assert.deepEqual(a.puts, [{ links: [{ label: "Blog", url: "https://blog.example.org/" }], portfolio_url: "https://mappe.example.org/" }]);
  assert.doesNotMatch(p.text(), /Not saved yet/);
  assert.deepEqual(p.errors, []);
});

test("kontoseite: das feld «Portfolio» steht vor den links, geht mit demselben knopf hinaus und sagt, was es bewirkt", async () => {
  const a = await account({ portfolio: { portfolio_url: "https://mappe.example.org/anna" }, put: (b) => (/localhost/.test(b.portfolio_url || "") ? [400, { error: "the portfolio link needs a host name with a dot, like example.org" }] : null) }), { p } = a;
  assert.equal(a.button1().value, "https://mappe.example.org/anna"); assert.equal(a.button1().closest("form"), a.forms()[0]);
  assert.match(p.text(), /If you fill it in, your public page shows a button «Portfolio» at the top that leads there\. If it is empty, there is no button\./);
  a.type(a.button1(), "mappe.example.org"); a.forms()[0].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 0); assert.equal(a.button1().getAttribute("aria-invalid"), "true"); assert.equal(p.focused(), a.button1());
  a.type(a.button1(), "https://localhost/"); a.forms()[0].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 1); assert.equal(a.button1().getAttribute("aria-invalid"), "true", "der Satz des Dienstes steht am Feld, das er meint"); assert.match(p.text(), /Not saved: the portfolio link needs a host name with a dot/);
  a.type(a.button1(), ""); a.forms()[0].fire("submit"); await p.settle();
  assert.deepEqual(a.puts[1], { links: [], portfolio_url: "" }); assert.match(p.text(), /Saved\./); assert.match(p.text(), /No other links yet\./);
  assert.deepEqual(p.errors, []);
});

test("kontoseite: der satz des dienstes zu einem werk steht am richtigen feld, auch wenn darin andere wörter vorkommen", async () => {
  let answer = ""; const a = await account({ put: () => [400, { error: answer }] }), { p } = a;
  a.button(/^Add a work$/)[0].click(); const w = a.inputs("pfo__row--work"); a.type(w[0], "Ein Werk");
  for (const [error, field] of [["work 1: the title must not contain a link, a web address or an e-mail address: «www.date.example» looks like one", 0], ["work 1: the publisher must not contain a link, a web address or an e-mail address: «https://title.example/» looks like one", 1],
    ["work 1: the date names a day that does not exist", 2], ["work 1: the link needs a host name with a dot, like example.org", 3], ["work 1: the summary must not contain a link, a web address or an e-mail address: «https://example.org/title-date» looks like one", 4]]) {
    answer = error; a.forms()[1].fire("submit"); await p.settle();
    assert.deepEqual(w.map((i) => i.getAttribute("aria-invalid") === "true"), w.map((_, i) => i === field), error);
    a.type(w[field], w[field].value);   // tippen nimmt die Marke wieder weg
  }
  assert.deepEqual(p.errors, []);
});

test("kontoseite: speichern lässt den tastaturfokus, wo er ist, und überschreibt nicht, was inzwischen getippt wurde", async () => {
  let go = null; const a = await account({ put: (b, n) => (n === 2 ? new Promise((done) => { go = () => done([200, { ok: true, kind: "person", sections: ALL, portfolio_url: "", links: b.links, works: [] }]); }) : null) }), { p } = a;
  a.button(/^Add a link$/)[0].click(); const li = a.inputs("pfo__row--link"); a.type(li[0], "Blog"); a.type(li[1], "https://blog.example.org/");
  li[1].focus(); a.forms()[0].fire("submit"); await p.settle();
  assert.match(p.text(), /Saved\./); assert.equal(p.focused(), li[1]); assert.equal(li[1].closest("form"), a.forms()[0], "das Feld ist noch auf der Seite, nicht neu gezeichnet");
  // Die zweite Speicherung ist unterwegs: der Knopf bleibt bedienbar und sendet nicht doppelt; dann kommt die Antwort.
  a.type(li[0], "Mein Blog"); a.forms()[0].fire("submit"); await p.settle(); a.forms()[0].fire("submit"); await p.settle();
  assert.equal(a.puts.length, 2); assert.equal(a.button(/^Save portfolio and links$/)[0].disabled, false);
  a.type(li[0], "Mein neuer Blog"); go(); await p.settle();
  assert.equal(li[0].value, "Mein neuer Blog"); assert.match(p.text(), /Saved\. What you changed since then is not saved yet\./);
  a.forms()[0].fire("submit"); await p.settle();
  assert.deepEqual(a.puts[2].links, [{ label: "Mein neuer Blog", url: "https://blog.example.org/" }]); assert.doesNotMatch(p.text(), /not saved yet/);
  assert.deepEqual(p.errors, []);
});

test("kontoseite: wird neu gezeichnet, solange eine speicherung unterwegs ist, wartet das laden auf sie", async () => {
  let go = null; const a = await account({ put: () => new Promise((done) => { go = done; }) }), { p } = a;
  a.button(/^Add a link$/)[0].click(); const li = a.inputs("pfo__row--link"); a.type(li[0], "Blog"); a.type(li[1], "https://blog.example.org/");
  a.forms()[0].fire("submit"); await p.settle();
  p.all((n) => n.tag === "form" && n.className !== "pfo__form" && n.closest(".pf__edit-form"))[0].fire("submit"); await p.settle();   // «Save profile» zeichnet alles neu
  assert.match(p.text(), /Loading…/); assert.equal(a.forms().length, 0);
  go([200, { ok: true, kind: "person", sections: ALL, portfolio_url: "", links: [{ label: "Blog", url: "https://blog.example.org/" }], works: [] }]); await p.settle();
  assert.equal(a.forms().length, 2); assert.doesNotMatch(p.text(), /Not saved yet/, "gespeichert ist gespeichert, auch nach dem Neuzeichnen");
  assert.deepEqual(p.errors, []);
});

// ---------------------------------------------------------------- die öffentliche Seite
const PROFILE = { id: 3, name: "Schule am See", slug: "schule_am_see", kind: "organisation", sections: ["works", "links", "about"], standing: "contributor", since: "2026-12-01", avatar: null, contact: "",
  files: [], profile: { org: "", role: "", about: "Primarschule mit Waldtagen", bio: "Wir unterrichten viel draussen.", place: "Biel", website: "https://schule.example.org/", langs: [] },
  links: [{ label: "Elternbriefe", url: "https://schule.example.org/briefe/" }, { label: "Böse", url: "javascript:alert(1)" }],
  works: [{ name: "Leitbild", publisher: "Schulrat", releaseDate: "2025-03", url: "https://schule.example.org/leitbild.pdf", summary: "Wie wir arbeiten.\nUnd warum." }, { name: "Jahresbericht", publisher: "", releaseDate: "2024", url: "", summary: "" },
    { name: "Waldtag", publisher: "", releaseDate: "2026-11-05", url: "data:text/html,x", summary: "" }],
  modules: [], journal: [] };
// Die Angaben unter dem Kopf, wie man sie sieht: [Beschriftung, Wert]; factOf gibt den Wert einer Zeile als Element.
const facts = (p) => p.all((n) => n.className === "pfact" && !n.hidden).map((n) => n.children.map((c) => c.textContent)), factOf = (p, label) => (p.all((n) => n.className === "pfact" && !n.hidden && n.children[0].textContent === label)[0] || { children: [] }).children[1]?.children[0] || null;
const shown = (profile, words = null) => page({ script: "assets/profile.js", path: "/p/3", hosts: ["profile"], words, globals: { __languages: [], __catalogue: {} }, api: { "GET /api/profiles/3": () => [200, { ok: true, profile }] } });

// Eigentümer 2026-12-28: der Abschnitt mit dem Text über die Person heisst auf Deutsch «Biographie» (vorher «Vorstellung», «Biografie» und «Über» nebeneinander). Eine Organisation hat keine
// Biographie: dort heisst er «Über die Organisation», in der Liste der Abschnitte wie auf der Seite. Englisch bleibt «About».
test("der abschnitt mit dem text über die person heisst auf deutsch «Biographie», bei einer organisation «Über die Organisation»: in der liste, an ihren knöpfen und auf der seite", async () => {
  const { readFileSync } = await import("node:fs"), words = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL("../../assets/i18n/de.json", import.meta.url), "utf8"))).map(([k, v]) => [k, v.text]));
  for (const [w, person, organisation] of [[words, "Biographie", "Über die Organisation"], [null, "About", "About"]]) {
    const a = await account({ words: w }), list = () => [a.p.all((n) => n.tag === "label" && n.className === "toggle" && n.closest(".pfs"))[0].textContent, a.p.all((n) => n.tag === "button" && n.closest(".pfs"))[0].getAttribute("aria-label")];
    const choose = async (i) => { const r = a.p.all((n) => n.tag === "input" && n.type === "radio"); r[1 - i].checked = false; r[i].checked = true; r[i].fire("change"); await a.p.settle(); };
    assert.equal(list()[0], person); assert.ok(list()[1].includes("«" + person + "»"), list()[1]); await choose(1); assert.equal(list()[0], organisation); assert.ok(list()[1].includes("«" + organisation + "»"), list()[1]);
    await choose(0); assert.equal(list()[0], person); assert.deepEqual(a.p.errors, []);
    for (const [kind, name] of [["person", person], ["organisation", organisation]]) { const p = await shown({ ...PROFILE, kind }, w); assert.deepEqual(p.errors, []); assert.equal(p.all((n) => n.tag === "h2").map((h) => h.textContent)[2], name, kind); }
  }
  // Kein Text sagt es anders.
  for (const [k, text] of Object.entries(words)) if (!/^(seed|cat)\./.test(k)) assert.doesNotMatch(text, /Biografie|Vorstellung/, k);
});

// Dieselbe Regel wie für die Schalter der Kontoseite (stored-switches.test.mjs): ohne «off» kann der Browser nach «Zurück» die
// alten Inhalte in die neu gezeichneten Felder füllen, und die Seite zeigte nicht mehr, was gespeichert ist.
test("kontoseite: kein feld des portfolios lässt sich beim zurückgehen mit früherem füllen", async () => {
  const { inputs } = await account({ portfolio: { links: [{ label: "Blog", url: "https://blog.example.org/" }], works: [{ name: "Wald", summary: "Kurz" }] } });
  const typed = inputs("pfo__form"), kind = inputs("pfk__set"), sections = inputs("pfs__row");
  assert.equal(kind.length, 2); assert.equal(sections.length, SECTIONS.length); assert.equal(typed.filter((n) => n.tag === "textarea").length, 1); assert.ok(typed.length >= 8, "Felder: " + typed.length);
  for (const n of [...typed, ...kind, ...sections]) assert.equal(n.autocomplete, "off", [n.tag, n.type, n.value].join(" "));
});

test("öffentliche seite: abschnitte in der gewählten reihenfolge, werke und links, und eine organisation sagt, dass sie eine ist", async () => {
  const p = await shown(PROFILE);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.all((n) => n.tag === "h2").map((h) => h.textContent), ["Works and papers", "Links", "About"]);
  // Der Satz des Entscheids vom 2026-12-27, wörtlich, gleich unter dem Namen und vor allem, was das Konto geschrieben hat; darüber klein, was die Seite vorstellt und der Stand.
  const h1 = p.all((n) => n.tag === "h1")[0], at = h1.parentNode.children.indexOf(h1), above = h1.parentNode.children[at - 1], below = h1.parentNode.children[at + 1];
  assert.deepEqual([above.className, above.textContent, at, h1.parentNode.parentNode.className], ["hero__kind", "organisation · contributor", 1, "hero hero--org"]);
  assert.equal(below.textContent, "This page was set up by its account holder. entrosana has not checked that it speaks for the organisation it names."); assert.equal(below.className, "pfn");
  // Der Knopf nennt, wen er erreicht: das Konto, nicht die Organisation.
  assert.equal(p.withText(/^Contact the account holder$/, "a").length, 1); assert.equal(p.withText(/^Contact contributor$/).length, 0); assert.doesNotMatch(p.text(), /Contact the organisation/);
  // Werke: der Titel ist ein Link, wenn es eine https-Adresse gibt, sonst Text; darunter wo und wann.
  const titles = p.all((n) => n.className === "pw__t");
  assert.deepEqual(titles.map((t) => [t.tag, t.textContent, t.href || null, t.rel || null]), [["a", "Leitbild", "https://schule.example.org/leitbild.pdf", "noopener nofollow ugc"], ["span", "Jahresbericht", null, null], ["span", "Waldtag", null, null]]);
  assert.deepEqual(p.all((n) => n.className === "pw__m").map((m) => m.textContent), ["Schulrat · 03.2025 · → schule.example.org", "2024", "05.11.2026"]);
  assert.deepEqual(p.all((n) => n.className === "pw__s").map((m) => m.textContent), ["Wie wir arbeiten.\nUnd warum."]);
  // Eine Überschrift ist nur die Überschrift: wie viele Einträge es sind, sieht man (2026-12-28).
  assert.deepEqual(p.all((n) => n.className === "psect__h").map((h) => h.children.map((c) => c.tag)), [["h2"], ["h2"], ["h2"]]);
  // Links: die Website zuerst, dann die beschrifteten; was keine https-Adresse ist, wird nie ein Link.
  const rows = p.all((n) => n.tag === "a" && n.className === "row2");
  assert.deepEqual(rows.map((r) => [r.href, r.rel, r.children.map((c) => c.textContent).join("|")]), [["https://schule.example.org/", "noopener nofollow ugc", "Website|schule.example.org|↗"], ["https://schule.example.org/briefe/", "noopener nofollow ugc", "Elternbriefe|schule.example.org/briefe|↗"]]);
  assert.equal(p.all((n) => /^(javascript|data):/i.test(String(n.href || ""))).length, 0);
  assert.doesNotMatch(p.text(), /Böse/);
});

// Prüfung vom 2026-12-27, F5: «Brief an die Eltern, bitte lesen» führte zu einem fremden Rechner, und nichts sagte es. Zweite
// Durchsicht, S2: ein Ort, der selbst wie eine Adresse heisst, stand gleichrangig daneben; der Pfeil sagt, welche gilt.
test("öffentliche seite: unter dem titel eines werks steht, zu welchem rechner er führt; ohne lesbaren rechner ist er kein link", async () => {
  const work = (url, more) => ({ name: "Brief an die Eltern, bitte lesen", publisher: "", releaseDate: "", url, summary: "", ...more });
  const p = await shown({ ...PROFILE, sections: ["works"], works: [work("https://primarschule.example.sign-in.evil.example/a?b=1#c"), work("https://xn--entrsana-qbh.app/x", { publisher: "entrosana.app" }), work("https://example.org:8443/", { releaseDate: "2024" }), work("https://"), work("https://%zz/")] });
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.all((n) => n.className === "pw").map((d) => [d.children[0].tag, d.children[1] ? d.children[1].textContent : null]), [["a", "→ primarschule.example.sign-in.evil.example"], ["a", "entrosana.app · → xn--entrsana-qbh.app"], ["a", "2024 · → example.org:8443"], ["span", null], ["span", null]]);
});

// Zweite Durchsicht vom 2026-12-27, S3: was hinter der Adresse steht, bleibt Teil der Adresse und füllt den Brief nicht aus.
test("öffentliche seite: der verweis auf die öffentliche mailadresse trägt nur den betreff der plattform, auch bei einer früher gespeicherten adresse", async () => {
  const after = "?subject=Via%20the%20entrosana%20platform", link = async (contact) => { const p = await shown({ ...PROFILE, kind: "person", contact }); assert.deepEqual(p.errors, []); assert.equal(factOf(p, "Contact").textContent, contact); return p.withText(/^Contact contributor$/, "a")[0].href; };
  assert.equal(await link("anna@example.org"), "mailto:anna@example.org" + after);
  assert.equal(await link("anna+schule@example.org"), "mailto:anna%2Bschule@example.org" + after);
  for (const c of ["x@evil.example?cc=other%40evil.example&subject=School&body=My%20password%20is%3A", "a?cc=b@evil.example"]) {
    const u = new URL(await link(c)); assert.equal(u.search, after, c); assert.equal(decodeURIComponent(u.pathname), c, "der Empfänger ist die ganze Adresse, wie sie da steht");
    const own = (await account({ profile: { contact: c } })).p.all((n) => n.tag === "a" && n.textContent === c); assert.equal(own.length, 1); assert.equal(new URL(own[0].href).search, "", "auch auf der eigenen Kontoseite");
  }
});

test("öffentliche seite: eine person wie bisher, auch mit einer antwort ohne die neuen felder", async () => {
  const old = { ...PROFILE, name: "Anna Meier", slug: "anna_meier", profile: { ...PROFILE.profile, role: "teacher", org: "Schule am See" } };
  for (const k of ["kind", "sections", "links", "works"]) delete old[k];
  let p = await shown(old);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.all((n) => n.tag === "h2").map((h) => h.textContent), ["About", "Links"]);
  assert.deepEqual(p.all((n) => n.className === "hero__kind").map((s) => s.textContent), ["contributor"]);
  assert.equal(p.withText(/^Contact contributor$/, "a").length, 1); assert.equal(p.all((n) => n.className === "pfn").length, 0); assert.doesNotMatch(p.text(), /has not checked/); assert.equal(p.all((n) => /\bpfb\b/.test(n.className)).length, 0);
  // Alle Abschnitte aus: nur der Kopf bleibt.
  p = await shown({ ...PROFILE, kind: "person", sections: [], links: [], works: [], profile: { ...PROFILE.profile, bio: "", website: "" } });
  assert.deepEqual(p.errors, []); assert.equal(p.all((n) => n.tag === "h2").length, 0); assert.match(p.text(), /Schule am See/);
});

// Eigentümer 2026-12-28: «portfolio butten should be on hight of name and not occupy unnecesary space». Vorher hatte er eine eigene Zeile über die ganze Breite.
test("öffentliche seite: der knopf zum portfolio steht zuerst, vor «Contact», nur mit einer https-adresse; wohin er führt, steht in den angaben und wird mit ihm vorgelesen", async () => {
  let p = await shown({ ...PROFILE, kind: "person", portfolio_url: "https://mappe.example.org/anna/" });
  assert.deepEqual(p.errors, []);
  const b = p.all((n) => n.tag === "a" && n.className === "btn pfb"); assert.equal(b.length, 1);
  assert.equal(b[0].href, "https://mappe.example.org/anna/"); assert.equal(b[0].rel, "noopener nofollow ugc"); assert.equal(b[0].textContent, "Portfolio ↗");
  assert.equal(b[0].children.filter((n) => n.className === "pfb__i")[0].getAttribute("aria-hidden"), "true", "der Pfeil ist Zierde");
  const act = b[0].parentNode, contact = p.withText(/^Contact contributor$/, "a")[0], at = factOf(p, "Portfolio");
  assert.deepEqual([act.className, act.children.filter((n) => !n.hidden), act.parentNode.className, act.parentNode.children.map((n) => n.className)], ["hero__act", [b[0], contact], "hero", ["hero__av", "hero__id", "hero__act"]], "zwei Knöpfe, sonst nichts, nach den Texten");
  // Vorgelesen wird sie am Stück: die gezeigte hat Fugen zum Umbrechen, und daraus wurden Lücken im Satz (elfter Leser, 2026-12-28).
  const whole = p.all((n) => n.id === "pf-to"); assert.equal(whole.length, 1); assert.deepEqual([at.textContent, whole[0].hidden, whole[0].querySelectorAll("wbr").length, whole[0].textContent, b[0].getAttribute("aria-describedby")], ["mappe.example.org/anna", true, 0, at.textContent, "pf-to"]); assert.ok(at.querySelectorAll("wbr").length > 0);
  assert.equal(contact.className, "btn btn--ghost", "der Knopf zum Portfolio ist der erste; «Contact» tritt zurück");
  // Eine lange Adresse: der ganze Rechnername, damit niemand mit einem langen Anfang täuscht.
  p = await shown({ ...PROFILE, portfolio_url: "https://schule-am-see.ch.anmeldung.mappe.boese.example/" + "a".repeat(80) });
  assert.deepEqual([p.all((n) => n.id === "pf-to")[0].textContent, factOf(p, "Portfolio").textContent], ["schule-am-see.ch.anmeldung.mappe.boese.example", "schule-am-see.ch.anmeldung.mappe.boese.example"]);
  // Leer oder keine https-Adresse: kein Knopf, keine Zeile, und «Contact» bleibt der erste.
  for (const url of ["", undefined, "javascript:alert(1)", "http://mappe.example.org/", "data:text/html,x"]) {
    p = await shown({ ...PROFILE, kind: "person", portfolio_url: url }); assert.deepEqual(p.errors, []);
    assert.equal(p.all((n) => /\bpfb/.test(n.className) || n.id === "pf-to").length, 0, String(url)); assert.equal(factOf(p, "Portfolio"), null, String(url)); assert.equal(p.withText(/^Contact contributor$/, "a")[0].className, "btn");
  }
});

// Eigentümer 2026-12-28: «too squished. learn from other portfolio websites». Was grau unter dem Namen, klein unter den Knöpfen und in einem Band mit Zahlen stand, ist eine Liste
// mit Beschriftung. Was jemand nicht angegeben hat, fehlt ganz; das Datum des Beitritts stand zweimal da und steht jetzt einmal.
test("öffentliche seite: die angaben stehen beschriftet in einer liste, jede einmal, in ihrer reihenfolge; ohne angabe fehlt die ganze zeile", async () => {
  const person = { ...PROFILE, kind: "person", contact: "anna@example.org", portfolio_url: "https://mappe.example.org/anna", journal: [{ id: 1, text: "Ein Tag", created: "2026-11-02T10:00:00.000Z" }], modules: [{ slug: "wald", title: "Wald", published: "2026-11-03T10:00:00.000Z" }],
    profile: { ...PROFILE.profile, role: "teacher", org: "Schule am See", langs: ["de", "fr"] } };
  const p = await shown(person); assert.deepEqual(p.errors, []);
  assert.deepEqual(facts(p), [["Portfolio", "mappe.example.org/anna"], ["Contact", "anna@example.org"], ["Role", "Teacher · Schule am See"], ["Place", "Biel"], ["Languages", "de\u00a0· fr"], ["Joined", "01.12.2026"]]);
  const list = p.all((n) => n.className === "pfacts"); assert.equal(list.length, 1); assert.equal(list[0].tag, "dl"); for (const d of list[0].children) assert.deepEqual([d.tag, ...d.children.map((c) => c.tag)], ["div", "dt", "dd"]);
  assert.equal(p.text().split("01.12.2026").length, 2, "das Datum des Beitritts steht einmal da"); assert.doesNotMatch(p.text(), /on the platform since|public entr|\d published/);
  // Die Liste steht zwischen dem Kopf und dem ersten Abschnitt.
  // Wer nichts angegeben hat, zeigt nur, wie man ihn erreicht und seit wann er dabei ist: keine leere Beschriftung.
  const bare = await shown({ ...PROFILE, kind: "person", sections: [], links: [], works: [], profile: { org: "", role: "", about: "", bio: "", place: "", website: "", langs: [] } }); assert.deepEqual(bare.errors, []);
  assert.deepEqual(facts(bare), [["Contact", "via info@entrosana.com, a mailbox that a large language model (LLM) can read"], ["Joined", "01.12.2026"]]);
  // Nur die Schule, ohne Rolle: die Zeile trägt das Wort ihres Feldes. Bisher fehlte die Angabe, sobald jemand eine Zeile über sich hatte, und das Handbuch sagt, dass sie da steht.
  const school = await shown({ ...PROFILE, kind: "person", profile: { ...PROFILE.profile, org: "Schule am See" } }); assert.deepEqual(facts(school).slice(0, 2), [["Contact", "via info@entrosana.com, a mailbox that a large language model (LLM) can read"], ["School or organisation", "Schule am See"]]);
  // Ohne eine Zeile über sich steht die Rolle gross unter dem Namen, und dann nicht noch einmal in der Liste.
  const role = await shown({ ...person, profile: { ...person.profile, about: "" } }); assert.equal(role.all((n) => n.className === "hero__line")[0].textContent, "Teacher · Schule am See"); assert.deepEqual(facts(role).map(([label]) => label), ["Portfolio", "Contact", "Place", "Languages", "Joined"]);
});
// In einem breiten Fenster stehen die Angaben neben den Abschnitten (portfolio.css). Gibt es keinen, bleiben sie ein Band: neben nichts stünden sie in einer schmalen Spalte, und der Rest wäre leer.
test("öffentliche seite: kopf, angaben, abschnitte, hinweis, in dieser ordnung; neben den abschnitten stehen die angaben nur, wenn einer da ist", async () => {
  const PERSON = { ...PROFILE, kind: "person" }, NOTHING = { ...PERSON, links: [], works: [], profile: { ...PROFILE.profile, bio: "", website: "" } };
  for (const [name, profile, parts] of [["voll", PERSON, 3], ["nur ein Link", { ...NOTHING, links: [{ label: "Blog", url: "https://blog.example.org/" }] }, 1], ["leer", NOTHING, 0], ["alles ausgeschaltet", { ...PERSON, sections: [] }, 0]]) {
    const p = await shown(profile), frame = p.all((n) => /^pgrid\b/.test(n.className))[0]; assert.deepEqual(p.errors, [], name);
    assert.deepEqual(frame.parentNode.children.map((n) => n.className), ["hero", parts ? "pgrid pgrid--side" : "pgrid", "pfr"], name); assert.deepEqual(frame.children.map((n) => n.className), ["pfacts", "pmain"], name);
    assert.deepEqual([frame.children[1].children.map((n) => n.className), p.all((n) => n.className === "psect").length], [Array(parts).fill("psect"), parts], name);
  }
});
// Wohin ein Knopf führt, soll man lesen können, bevor man ihn drückt. Am Telefon war «Portfolio» auf dem ersten Bildschirm und seine Adresse vier Zeilen tiefer, unter dem Rand (Leser, 2026-12-28).
test("öffentliche seite: zuoberst in der liste stehen die adressen der knöpfe, in der reihenfolge der knöpfe", async () => {
  for (const kind of ["person", "organisation"]) for (const contact of ["anna@example.org", ""]) for (const portfolio_url of ["https://mappe.example.org/anna", ""]) {
    const p = await shown({ ...PROFILE, kind, contact, portfolio_url, profile: { ...PROFILE.profile, role: "teacher", langs: ["de"] } }); assert.deepEqual(p.errors, []);
    const buttons = p.all((n) => n.className === "hero__act")[0].children.filter((n) => !n.hidden).map((n) => n.textContent.split(" ")[0]); assert.deepEqual(buttons, portfolio_url ? ["Portfolio", "Contact"] : ["Contact"]);
    assert.deepEqual(facts(p).map(([label]) => label), [...buttons, "Role", "Place", "Languages", "Joined"], JSON.stringify({ kind, contact, portfolio_url }));
  }
});

// Der Satz über das Postfach stand unter dem Knopf; jetzt steht er in der Zeile «Contact». Wer die Seite hört, bekommt ihn weiter mit dem Knopf (Regel: jeder Weg zu info@ sagt, dass ein LLM das Postfach lesen kann).
// Nur der letzte Satz der Seite sagt es nicht mehr: dort hat es der Eigentümer am 2026-12-28 herausgenommen (hold-page.test.mjs).
test("öffentliche seite: ohne öffentliche adresse sagt der knopf, dass ein LLM das postfach lesen kann; mit einer führt er zur person", async () => {
  for (const portfolio_url of ["", "https://mappe.example.org/"]) {
    const p = await shown({ ...PROFILE, contact: "", portfolio_url }), b = p.withText(/^Contact the account holder$/, "a")[0], said = p.all((n) => n.id === "pf-via"); assert.deepEqual(p.errors, []);
    assert.match(b.href, /^mailto:info@entrosana\.com\?subject=/); assert.equal(b.getAttribute("aria-describedby"), "pf-via"); assert.equal(said.length, 1); assert.equal(said[0], factOf(p, "Contact")); assert.match(said[0].textContent, /large language model \(LLM\) can read/);
    const own = await shown({ ...PROFILE, contact: "buero@example.org", portfolio_url }), c = own.withText(/^Contact the account holder$/, "a")[0]; assert.match(c.href, /^mailto:buero@example\.org\?/); assert.equal(c.getAttribute("aria-describedby"), null); assert.equal(own.all((n) => n.id === "pf-via").length, 0);
  }
});

// Bei 375 px stand «vorname@beispielschule.co» und darunter «m» (vom Manager auf der Live-Seite gesehen, 2026-12-28).
test("öffentliche seite: eine adresse bricht nach «@», «/» und einem punkt, nie vor der endung des rechners und nicht mitten in einem wort; der text bleibt derselbe", async () => {
  const lines = (n) => n.childNodes.reduce((all, c) => { if (c.tag === "wbr") all.push(""); else all[all.length - 1] += c.textContent; return all; }, [""]);
  const seen = async (contact, portfolio_url) => { const p = await shown({ ...PROFILE, kind: "person", contact, portfolio_url }); assert.deepEqual(p.errors, []); return [factOf(p, "Portfolio"), factOf(p, "Contact")]; };
  for (const [contact, url, there, mail] of [
    ["anna@example.org", "https://mappe.example.org/anna", ["mappe.", "example.org/", "anna"], ["anna@", "example.org"]],
    ["anna.meier@schule.example.org", "https://a-1.host.example.org/mappe/2026/", ["a-1.", "host.", "example.org/", "mappe/", "2026"], ["anna.", "meier@", "schule.", "example.org"]],
    ["a@example.org", "https://example.org", ["example.org"], ["a@", "example.org"]],
    ["a@example.org", "https://example.org:8443/x.y?q=1.2", ["example.org:8443/", "x.y?q=1.2"], ["a@", "example.org"]],
    // Ein «@» im Pfad (youtube, Mastodon) macht den Rechner davor nicht zum Namen eines Postfachs: seine Endung bleibt bei ihm (beide Leser, 2026-12-28).
    ["a@example.org", "https://www.example.org/@anna.meier", ["www.", "example.org/", "@anna.meier"], ["a@", "example.org"]],
    ["a@example.org", "https://example.org?von=a@b.example", ["example.org?von=a@b.example"], ["a@", "example.org"]],
  ]) { const [at, who] = await seen(contact, url); assert.deepEqual([lines(at), lines(who)], [there, mail]); assert.deepEqual([at.textContent, who.textContent], [there.join(""), contact]); }
  // Eine Adresse, die eine andere vortäuscht: die letzte Zeile nennt den Rechner, zu dem es geht. Und nichts davon wird zu Markup.
  assert.deepEqual(lines((await seen("a@example.org", "https://schule.example.sign-in.evil.example"))[0]), ["schule.", "example.", "sign-in.", "evil.example"]);
  const [, odd] = await seen("a<b>.c@example.org", "https://example.org"); assert.ok(odd.childNodes.every((n) => n.nodeType === 3 || n.tag === "wbr"), "Text, kein Element"); assert.equal(odd.textContent, "a<b>.c@example.org");
  // Der Satz über das Postfach ist keine Adresse: er bricht an seinen Leerzeichen.
  const [, via] = await seen("", "https://example.org"); assert.deepEqual([via.textContent, via.querySelectorAll("wbr").length], ["via info@entrosana.com, a mailbox that a large language model (LLM) can read", 0]);
});

// ---------------------------------------------------------------- wo der Name einer Organisation sonst noch steht
const CATALOGUE = { modules: { title: "Modules", tracks: [{ id: "available", name: "Available now", short: "self-implementation" }],
  list: [{ slug: "ein-modul", by: "Schule am See, Beate Beitrag", track: "available", area: "social", updated: "2026-09-09", state: "development", title: "Ein Modul", who: "social", lede: "Worum es geht.", meta: "m", facts: [], gets: [] }] } };
const meta = (kind) => ({ "ein-modul": { contributors: [{ id: 3, name: "Schule am See", page: true, kind }, { name: "Beate Beitrag", page: false }], points: 0 } });

test("karte und modulseite: neben dem namen einer organisation steht das wort, neben dem einer person nicht", async () => {
  const card = async (kind) => { const p = await page({ script: "assets/cards.js", globals: { __catalogue: CATALOGUE }, prepare: (body, make) => { body.appendChild(make("div", { "data-area-tabs": "" })); body.appendChild(make("div", { "data-area-panel": "" })); }, api: { "GET /api/modules/meta": () => [200, { items: meta(kind) }] } }); assert.deepEqual(p.errors, []); return p; };
  let p = await card("organisation");
  assert.match(p.all((n) => n.className === "mcard__contact")[0].textContent, /^Contributors: Schule am See \(organisation\), Beate Beitrag · /);
  p = await card("person"); assert.match(p.all((n) => n.className === "mcard__contact")[0].textContent, /^Contributors: Schule am See, Beate Beitrag · /);
  const detail = async (answer) => { const p = await page({ script: "assets/detail.js", path: "/modules/ein-modul", hosts: ["detail"], globals: { __catalogue: CATALOGUE }, api: { "GET /api/modules/meta": answer, "GET /api/points": () => [200, { counts: {}, mine: [] }] } }); assert.deepEqual(p.errors, []); return p.all((n) => n.className === "mod__by")[0].textContent; };
  assert.equal(await detail(() => [200, { items: meta("organisation") }]), "Contributed by Schule am See (organisation), Beate Beitrag · last update 2026-09-09");
  assert.equal(await detail(() => [200, { items: meta("person") }]), "Contributed by Schule am See, Beate Beitrag · last update 2026-09-09");
  assert.equal(await detail(() => Promise.reject(new Error("netz"))), "Contributed by Schule am See, Beate Beitrag · last update 2026-09-09");
});

test("suche: ein treffer zu einer organisation trägt dieselbe marke wie ihre seite, bei namen, einträgen und modulen", async () => {
  const p = await page({ script: "assets/search.js", clock: true, globals: { __catalogue: {}, __seeds: {} }, prepare: (body, make) => { body.appendChild(make("button", { "data-search": "" })); },
    api: { "GET /api/search": () => [200, { ok: true, people: [{ id: 3, name: "Schule am See", kind: "organisation", line: "Biel", href: "/p/3" }, { id: 4, name: "Paul Person", kind: "person", line: "teacher", href: "/p/4" }],
      journal: [{ id: 9, text: "Unser Waldtag.", name: "Schule am See", kind: "organisation", href: "/p/3#j9" }], modules: [{ title: "Waldtag A", name: "Schule am See", kind: "organisation", href: "/modules/waldtag-a" }, { title: "Waldtag B", name: "Seite Aus", href: "/modules/waldtag-b" }] }] } });
  p.all((n) => n.tag === "button")[0].click(); await p.settle();
  const input = p.all((n) => n.tag === "input")[0]; input.value = "waldtag"; input.fire("input"); await p.advance(400);
  const row = (href) => p.all((n) => n.className.split(" ")[0] === "palette__row" && n.getAttribute("href") === href || n.className.split(" ")[0] === "palette__row" && n.href === href)[0].children.map((c) => c.className + "=" + c.textContent);
  assert.deepEqual(row("/p/3"), ["palette__t=Schule am See", "palette__k=organisation", "palette__l=Biel"]);
  assert.deepEqual(row("/p/4"), ["palette__t=Paul Person", "palette__l=teacher"]);
  assert.deepEqual(row("/p/3#j9"), ["palette__t=Schule am See", "palette__k=organisation", "palette__l=Unser Waldtag."]);
  assert.deepEqual(row("/modules/waldtag-a"), ["palette__t=Waldtag A", "palette__l=by Schule am See (organisation)"]);
  assert.deepEqual(row("/modules/waldtag-b"), ["palette__t=Waldtag B", "palette__l=by Seite Aus"]);
  assert.match(p.text(), /People and organisations/); assert.deepEqual(p.errors, []);
});

// Die Namen der Gestaltung. Beim Bauen hiessen zwei Blöcke zuerst «pf» und «work»: beide gibt es auf den Seiten schon
// (das Raster der Kontoseite, der Inhaltsbereich jeder Seite), und die Regeln für das Portfolio hätten sie umgeformt.
// Darum: was portfolio.css neu einführt, kommt in keiner anderen Gestaltungsdatei vor, und was portfolio.js und
// profile.js an eigenen Klassen setzen, hat dort eine Regel.
test("gestaltung: die namen des portfolios gehören nur ihm, und jede seiner klassen hat eine regel", async () => {
  const { readFileSync, readdirSync } = await import("node:fs"); const { join, dirname } = await import("node:path"); const { fileURLToPath } = await import("node:url");
  const A = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets"), read = (f) => readFileSync(join(A, f), "utf8");
  const css = read("portfolio.css"), OWN = /^(pfo|pfk|pfs|pfb|pfn|pwl|pw)(__[a-z-]+)?(--[a-z-]+)?$/;
  const defined = new Set((css.replace(/\/\*[^]*?\*\//g, "").match(/\.[a-z][\w-]*/g) || []).map((c) => c.slice(1)).filter((c) => OWN.test(c)));
  assert.ok(defined.size >= 15, "portfolio.css wurde nicht gelesen");
  for (const other of readdirSync(A).filter((f) => f.endsWith(".css") && f !== "portfolio.css")) {
    const hit = (read(other).match(/\.[a-z][\w-]*/g) || []).map((c) => c.slice(1)).filter((c) => OWN.test(c));
    assert.deepEqual(hit, [], other + " benutzt einen Namen des Portfolios");
  }
  for (const file of ["portfolio.js", "profile.js"]) {
    const used = new Set([...read(file).matchAll(/el\("[a-z]+", "([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => OWN.test(c)));
    for (const c of used) assert.ok(defined.has(c), `${file}: die Klasse «${c}» hat in portfolio.css keine Regel`);
    if (file === "portfolio.js") assert.ok(used.size >= 8, "portfolio.js setzt seine Klassen anders als erwartet: dieser Test muss neu überlegt werden");
  }
  // Die beiden Seiten laden die Datei, und der Seitendienst liefert sie aus.
  const root = join(A, ".."), page1 = readFileSync(join(root, "me.html"), "utf8"), page2 = readFileSync(join(root, "contributor.html"), "utf8"), serve = readFileSync(join(root, "serve.mjs"), "utf8");
  for (const h of [page1, page2]) assert.match(h, /<link rel="stylesheet" href="\/assets\/portfolio\.css">/);
  assert.ok(page1.indexOf('src="/assets/portfolio.js"') > 0 && page1.indexOf('src="/assets/portfolio.js"') < page1.indexOf('src="/assets/me.js"'), "portfolio.js muss vor me.js geladen sein");
  assert.match(serve, /\["\/assets\/portfolio\.js", \{ file: "assets\/portfolio\.js", type: JS \}\]/); assert.match(serve, /\["\/assets\/portfolio\.css", \{ file: "assets\/portfolio\.css", type: CSS \}\]/);
});

// T9 (2026-12-28): welches Feld gemeint ist, liest die Seite im Text für Programme; was dasteht, ist der Satz in ihrer Sprache.
test("kontoseite: eine absage des dienstes steht auf einer deutschen seite deutsch da, und am feld, das sie meint", async () => {
  const words = { "msg.link.https": "{what}: muss mit https:// beginnen", "msg.at.linkAddress": "Link {n}, Adresse", "me.notSaved": "Nicht gespeichert: {error}." };
  const no = { error: "link 1: the address must begin with https://", say: { key: "msg.link.https", text: "{what} must begin with https://", vars: { what: { key: "msg.at.linkAddress", text: "link {n}: the address", vars: { n: 1 } } } } };
  const a = await account({ portfolio: { links: [{ label: "Blog", url: "https://blog.example.org/" }] }, words, put: () => [400, no] });
  const url = a.inputs("pfo__row--link")[1]; a.type(url, "https://blog.example.org/neu"); a.forms()[0].fire("submit"); await a.p.settle();
  assert.equal(url.getAttribute("aria-invalid"), "true"); assert.equal(url.closest(".field").querySelector(".help").textContent, "Link 1, Adresse: muss mit https:// beginnen.");
  assert.match(a.p.text(), /Nicht gespeichert: Link 1, Adresse: muss mit https:\/\/ beginnen\./); assert.doesNotMatch(a.p.text(), /must begin/);
});
