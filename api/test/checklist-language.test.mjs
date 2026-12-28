// checklist-language.test.mjs — eine Checkliste, an der noch niemand etwas getan hat, steht in der Sprache der Seite (2026-12-28).
// Anlass: Die drei vorgeschlagenen Checklisten legt der erste Besuch an, und das Brett behielt ihren Text. Wer die Plattform zuerst auf Englisch sah und dann
// DE drückte, hatte auf einer deutschen Seite drei englische Checklisten, Titel, Schritte und Anleitungen; umgekehrt blieben sie deutsch. Gefunden beim Üben des
// Rückwegs. Regel (app.js, turn): Nur eine unberührte wechselt. Wer abgehakt, verschoben, umgeschrieben, etwas dazugelegt oder weggenommen hat, behält alles, wie
// es ist. Gespeichert wird dafür nur ein Kürzel ihrer Texte (sum), im Eintrag der Checkliste. Hier laufen i18n.js, seeds.js und app.js selbst, mit dem deutschen Wörterbuch, das ausgeliefert wird.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page, sameBrowser, sealing } from "./page-stand-in.mjs";
import { hashOf, readGlobal } from "../../tools/i18n-extract.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), DE = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "de.json"), "utf8"));
const SEEDS = readGlobal(join(ROOT, "assets", "seeds.js"), "__seeds"), BOARD = "entrosana-todo-demo:v3", HUB = "entrosana-app:v1", BOOK = "entrosana-app:i18n:de", THREE = ["hub/004", "hub/005", "hub/006"];
const sha = (text) => createHash("sha256").update(text).digest("hex");
const german = (id, at, english) => { const v = DE["seed." + id.replace("/", ".") + "." + at]; assert.equal(v.src, hashOf(english), id + " " + at + ": die Übersetzung gehört zu diesem Englisch"); return v.text; };
// Was auf dem Brett steht: der Name, dann je Karte Titel, Erklärung und Anleitung.
const texts = (p) => [p.name, ...p.tasks.flatMap((x) => [x.content, x.description, x.instructions])];
const want = (id, l) => [["title", SEEDS[id].title], ...SEEDS[id].steps.flatMap((s, i) => ["t", "n", "i"].map((f) => ["steps." + i + "." + f, s[f] || ""]))].map(([at, en]) => l === "de" && en ? german(id, at, en) : en);
// Eine Seite dieses Browsers in der Sprache, die er sich gemerkt hat. book: das gemerkte Wörterbuch; ohne es bleibt die Seite englisch, wie bei langsamem Netz.
async function visit(browser, lang, { book = true, hosts = ["oversight", "projects", "state-resume", "resume"], globals = {}, more = [], add = null, ...rest } = {}) {
  browser.storage["entrosana-app:lang"] = lang; if (book) browser.storage[BOOK] = JSON.stringify({ v: "v1", d: DE }); else delete browser.storage[BOOK];
  let p = null; const own = { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: (ev) => { if (p) p.fireWindow(ev.type); } };   // was die Seite sich selbst meldet («entrosana:i18n»)
  p = await page({ script: ["assets/i18n.js", "assets/rail-projects.js", "assets/seeds.js", "assets/app.js", ...more], hosts, browser, globals: { ...own, ...globals }, ...rest,
    prepare: (body, make) => { body.parentNode.setAttribute("data-i18n-on", "en,de"); body.parentNode.setAttribute("data-i18n-v", "v1"); if (add) add(body, make); } });
  assert.deepEqual(p.errors, []); return p;
}
const board = (browser) => JSON.parse(browser.storage[BOARD]);
// Dasselbe auf dem Brett (/project). ticks: die Knöpfe zum Abhaken; shown: was in den Titelfeldern der Karten steht.
const open = (b, lang, search, rest = {}) => visit(b, lang, { more: ["assets/project.js"], hosts: ["projects", "main"], path: "/project", search, clock: true,
  globals: { getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class {}, confirm: () => true, scrollY: 0, scrollTo() {} }, ...rest });
const ticks = (p) => p.all((n) => n.tag === "button" && /(^| )check( |$)/.test(n.className)), shown = (p) => p.all((n) => n.tag === "textarea" && /task__content/.test(n.className)).map((n) => n.value);
const steps = (id, l) => want(id, l).filter((_, i) => i % 3 === 1);

test("zuerst englisch, dann DE: titel, schritte, erklärungen und anleitungen sind deutsch, auch in der leiste; mit EN ist alles wieder, wie es war", async () => {
  const b = sameBrowser(); await visit(b, "en"); const first = board(b); for (const id of THREE) assert.deepEqual(texts(first.projects[id]), want(id, "en"), id);
  const keys = Object.keys(b.storage).sort(), fields = Object.keys(first.projects["hub/004"]).sort();
  const p = await visit(b, "de"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  for (const id of THREE) assert.ok(p.withText(new RegExp("^" + want(id, "de")[0] + "$"), "span").length, "in der Leiste: " + id);
  // Auch die Karten des Arbeitsplatzes sind schon beim ersten Zeichnen deutsch: «7 Schritte · zuerst: …».
  for (const id of THREE) { assert.ok(p.text().includes(want(id, "de")[1]), "auf der Karte: " + id); for (const en of [SEEDS[id].title, SEEDS[id].steps[0].t]) assert.ok(!p.text().includes(en), "auf der Seite steht noch: " + en); }
  // Keine neuen Einträge im Browser, dieselben Felder, und ausser den Texten und ihrem Kürzel (sum) ist nichts anders.
  assert.deepEqual(Object.keys(b.storage).sort(), [...new Set([...keys, "entrosana-app:lang", BOOK])].sort()); assert.deepEqual(Object.keys(board(b).projects["hub/004"]).sort(), fields);
  const bare = (s) => JSON.stringify(s, (k, v) => (["name", "content", "description", "instructions", "sum"].includes(k) ? undefined : v)); assert.equal(bare(board(b)), bare(first));
  await visit(b, "en"); assert.deepEqual(board(b), first);
});

test("zuerst deutsch, dann EN: aus dem gemerkten wörterbuch erkannt; auf einer seite ohne arbeitsplatz auch", async () => {
  const b = sameBrowser(); await visit(b, "de"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  const p = await visit(b, "en", { hosts: ["projects"] }); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id); assert.ok(p.withText(/^Work out a module$/, "span").length);
});

test("berührt bleibt berührt: häkchen, spalte, wortlaut, reihenfolge, neue und gelöschte karten, alles bleibt zeichen für zeichen", async () => {
  const DEEDS = { "abgehakt": (p) => { Object.assign(p.tasks[2], { checked: true, section_id: "done", completed_at: "2026-12-28T04:00:00.000Z" }); }, "verschoben": (p) => { p.tasks[0].section_id = "in_progress"; },
    "Schritt umgeschrieben": (p) => { p.tasks[1].content += " (Klasse 5b)"; }, "Erklärung umgeschrieben": (p) => { p.tasks[1].description = "Meine Notiz"; }, "Anleitung umgeschrieben": (p) => { p.tasks[1].instructions = "Zuerst Olga fragen"; },
    "Anleitung geleert": (p) => { p.tasks[1].instructions = ""; }, "Erklärung geleert": (p) => { p.tasks[1].description = ""; }, "Projekt umbenannt": (p) => { p.name = "Unser Modul"; }, "umgereiht": (p) => { [p.tasks[0].order, p.tasks[1].order] = [1, 0]; },
    "Karte dazu": (p) => { p.tasks.push({ ...p.tasks[0], id: "neu", content: "Turnhalle reservieren", order: 99 }); }, "Karte weg": (p) => { p.tasks.pop(); }, "Karte ersetzt": (p) => { p.tasks[3] = { ...p.tasks[3], id: "neu", content: "Eigene Karte" }; },
    "Marke": (p) => { p.tasks[0].labels = ["Mai"]; }, "Termin": (p) => { p.tasks[0].due = { date: "2027-01-10" }; }, "Dringlichkeit": (p) => { p.tasks[0].priority = 4; }, "Unterkarte": (p) => { p.tasks[1].parent_id = p.tasks[0].id; }, "ein Feld von morgen": (p) => { p.tasks[0].note = "wichtig"; } };
  for (const [from, to] of [["en", "de"], ["de", "en"]]) for (const what of Object.keys(DEEDS)) {
    const b = sameBrowser(); await visit(b, from); const s = board(b); DEEDS[what](s.projects["hub/005"]); const mine = JSON.stringify(s.projects["hub/005"]); b.storage[BOARD] = JSON.stringify(s);
    await visit(b, to); assert.equal(JSON.stringify(board(b).projects["hub/005"]), mine, `${from} → ${to}, ${what}`); assert.deepEqual(texts(board(b).projects["hub/004"]), want("hub/004", to), "die daneben wechselt: " + what);
  }
});

test("nur angeschaut ist unberührt: das brett legt felder ohne wert dazu, abgelegt und die ansicht zählen nicht", async () => {
  const b = sameBrowser(); await visit(b, "en"); const s = board(b), p = s.projects["hub/006"]; Object.assign(p, { view: "list", sort: "priority", is_archived: true, updated_at: "2027-01-01T00:00:00.000Z", sections: [{ id: "pending", name: "Pending" }] });
  for (const x of p.tasks) Object.assign(x, { added_at: "2026-12-28T04:00:00.000Z", labels: [], due: null, checked: false, note: "" }); b.storage[BOARD] = JSON.stringify(s); await visit(b, "de");
  const now = board(b).projects["hub/006"]; assert.deepEqual(texts(now), want("hub/006", "de")); assert.deepEqual([now.view, now.sort, now.is_archived, now.updated_at], ["list", "priority", true, "2027-01-01T00:00:00.000Z"]);
});

// Texte, die ein Brett von früher noch hält: [Checkliste, Stelle, Wortlaut], aus der Geschichte von assets/seeds.js, wo die Zahl der Schritte dieselbe war.
// Sie gelten Brettern ohne Kürzel (sum), also solchen, die seit der Fassung mit dem Kürzel niemand geöffnet hat. Wer heute einen Text ändert, muss hier nichts nachtragen.
const OLD = [
  ["hub/004","0.n","English is the source; German and Spanish are in preparation."],
  ["hub/004","1.i","The team sends it in reply to your request. Write only in the column of your language; the English and the keys stay as they are."],
  ["hub/004","1.n","One table: every text, where it appears, how long it may be."],
  ["hub/004","2.i","The worksheet carries the glossary with the German and Spanish choices. Decide the form of address once (formal or informal) and write it at the top of the sheet."],
  ["hub/004","2.n","Module, contributor, track, record trail: one word each, kept everywhere."],
  ["hub/004","3.n","What every visitor sees: menus, buttons, forms, and the mails the app sends."],
  ["hub/004","3.n","What every visitor sees: menus, buttons, forms, and the mails the Hub sends."],
  ["hub/004","4.i","Keep the headings, so the «On this page» line works. API calls and field names stay in English; only the prose changes."],
  ["hub/004","4.n","Getting started first, then How-to, then the rest."],
  ["hub/004","6.i","The team builds a test version with your language and sends you the link. The language goes live once you have checked it. Questions to info@entrosana.com."],
  ["hub/004","6.n","Reply to the same request with the filled worksheet."],
  ["hub/005","3.i","Say what learners do, for which age, how long it takes and what is needed. A teacher who has never met you should be able to run it from the summary."],
  ["hub/005","3.n","A title of 3 to 160 characters, a summary of up to 4000."],
  ["hub/005","3.t","Write the title and the summary"],
  ["hub/005","4.i","Files are linked, not uploaded. Under Keep files your account on the platform gives you a public link per file. Nothing personal about children, no faces of pupils."],
  ["hub/005","4.i","Files are linked, not uploaded. Under Keep files your account in the app gives you a public link per file. Nothing personal about children, no faces of pupils."],
  ["hub/005","4.i","Files are linked, not uploaded. Under Keep files your Hub account gives you a public link per file. Nothing personal about children, no faces of pupils."],
  ["hub/005","5.i","What they had to ask you is what the material is missing. Add it to the summary or the files."],
  ["hub/005","6.i","Everything you send is published under the AGPL-3.0, under your name; send only what you hold the rights to. The status page shows every decision with its reason."],
  ["hub/005","6.n","On entrosana.app/contribute/submit."],
  ["hub/005","7.n","Publishing needs contributor standing."],
  ["hub/006","5.n","On entrosana.app/request, or to info@entrosana.com."],
  ["modules/000","1.n","Age, size, and anything that changes how the day has to run."],
  ["modules/000","6.n","info@entrosana.com, or the form at entrosana.app/request. Say the age group, the dates, and what you want us to bring."],
  ["modules/000","6.n","info@entrosana.com, or the form on entrosana.com/request-access. Say the age group, the dates, and what you want us to bring."],
  ["modules/002","5.n","info@entrosana.com — say the age group and how long you have. It comes back as something you can repeat without us."],
  ["tools/000","6.n","Write to info@entrosana.com which steps are done and where you are stuck, or use the form at entrosana.app/request. A person decides what we answer. This checklist stays in your browser; we do not see it."],
  ["tools/000","6.n","Write to info@entrosana.com which steps are done and where you are stuck, or use the form at entrosana.app/request. A person answers. This checklist stays in your browser; we do not see it."],
  ["tools/000","6.n","Export the trail and mail it to info@entrosana.com, or use the form at entrosana.app/request. The answer comes from a person, not a queue."],
  ["tools/000","6.n","Export the trail and mail it to info@entrosana.com, or use the form on entrosana.com/request-access. The answer comes from a person, not a queue."],
  ["tools/000","6.t","Send the checklist to entrosana"],
  ["tools/002","3.n","Someone in your organisation who was not part of the decision — or entrosana at info@entrosana.com."],
];
test("ein brett von früher: ein alter englischer wortlaut der plattform ist nicht der einer person", async () => {
  const was = /var WAS = \(("[^;]+)\)\.split/.exec(readFileSync(join(ROOT, "assets", "app.js"), "utf8"))[1].match(/[0-9a-f]{8}/g);
  assert.deepEqual([...was].sort(), OLD.map((r) => hashOf(r[2])).sort(), "WAS und die Liste hier sind dasselbe"); assert.equal(new Set(was).size, 32);
  const at = (id, spot) => spot === "title" ? SEEDS[id].title : SEEDS[id].steps[spot[0]][spot[2]]; for (const [id, spot, text] of OLD) assert.notEqual(at(id, spot), text, id + " " + spot + " heisst heute wieder so");
  for (const [id, spot, text] of OLD) { const b = sameBrowser(); await visit(b, "en");
    const s = board(b), steps = SEEDS[id].steps, p = s.projects[id] = { id, name: SEEDS[id].title, seed: id, created_at: "2026-12-05T10:00:00.000Z", tasks: steps.map((x, i) => ({ id: "t" + i, content: x.t, description: x.n || "", instructions: x.i || "", priority: 1, section_id: "pending", order: i })) };
    if (spot === "title") p.name = text; else p.tasks[spot[0]][{ t: "content", n: "description", i: "instructions" }[spot[2]]] = text;
    b.storage[BOARD] = JSON.stringify(s); const before = b.storage[BOARD]; await visit(b, "en"); assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), "auf einer englischen Seite steht der heutige Wortlaut: " + id + " " + spot); b.storage[BOARD] = before;
    await visit(b, "de"); assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id + " " + spot); }
});

test("ohne wörterbuch, bei vollem speicher und bei unlesbarem bleibt alles, wie es ist, und die seite steht", async () => {
  const b = sameBrowser(); await visit(b, "de"); const before = b.storage[BOARD];
  await visit(b, "de", { book: false, globals: { fetch: () => new Promise(() => {}) } }); assert.equal(b.storage[BOARD], before, "deutsche Seite, das Wörterbuch kommt nicht"); await visit(b, "en", { book: false }); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), "englische Seite ohne gemerktes Deutsch: das Kürzel genügt");
  const bare = JSON.parse(before); for (const p of Object.values(bare.projects)) delete p.sum; b.storage[BOARD] = JSON.stringify(bare); await visit(b, "en", { book: false }); assert.equal(b.storage[BOARD], JSON.stringify(bare), "ohne Kürzel und ohne Wörterbuch bleibt sie, wie sie ist"); b.storage[BOARD] = before;
  const [id, spot, text] = OLD.find((r) => r[1] === "0.n"), old = sameBrowser(); await visit(old, "en"); const s = board(old); s.projects[id].tasks[spot[0]].description = text; old.storage[BOARD] = JSON.stringify(s); const raw0 = old.storage[BOARD];
  await visit(old, "de", { book: false, globals: { fetch: () => new Promise(() => {}) } }); assert.equal(old.storage[BOARD], raw0, "ohne Wörterbuch auch kein früherer Wortlaut");
  b.storage[BOOK] = "kein json"; const p = await page({ script: ["assets/i18n.js", "assets/rail-projects.js", "assets/seeds.js", "assets/app.js"], hosts: ["projects"], browser: b, globals: { CustomEvent: class {} } }); assert.deepEqual(p.errors, []); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), "ein unlesbares Wörterbuch hält nichts auf: " + id);
  const full = sameBrowser(); await visit(full, "en"); const was = full.storage[BOARD]; await visit(full, "de", { globals: { JSON: { parse: JSON.parse, stringify(x, ...r) { if (x && x.projects && x.projects["hub/004"]) throw new Error("QuotaExceededError"); return JSON.stringify(x, ...r); } } } }); assert.equal(full.storage[BOARD], was);
  const bad = sameBrowser({ [BOARD]: "{kaputt", "entrosana-proposed:v2": "1" }); await visit(bad, "de"); assert.equal(bad.storage[BOARD], "{kaputt");
  for (const x of [{ projects: { "hub/004": null } }, { projects: { "hub/004": { seed: "hub/004", tasks: "x" } } }, { projects: { a: { seed: "constructor", tasks: [] } } }, { projects: { "hub/004": { seed: "hub/004", name: "x", tasks: [null, null, null, null, null, null, null] } } }, []]) { const o = sameBrowser({ [BOARD]: JSON.stringify(x), "entrosana-proposed:v2": "1" }), raw = o.storage[BOARD]; await visit(o, "de", { hosts: [] }); assert.equal(o.storage[BOARD], raw); }
  // Eine kaputte Karte hält die anderen Checklisten nicht auf.
  const mixed = sameBrowser(); await visit(mixed, "en"); const m = board(mixed); m.projects["hub/004"].tasks[0] = null; mixed.storage[BOARD] = JSON.stringify(m);
  await visit(mixed, "de", { hosts: [] }); assert.deepEqual(texts(board(mixed).projects["hub/005"]), want("hub/005", "de")); assert.equal(board(mixed).projects["hub/004"].name, SEEDS["hub/004"].title);
});

test("die kopie, die «Open the checklist» anlegt, wechselt mit; mit einem häkchen nicht", async () => {
  for (const id of ["tools/000", "hub/004"]) {   // die zweite hat Anleitungen; ihre Kopie nicht
  const copy = (steps) => ({ id, seed: id, title: SEEDS[id].title, opened: "2026-12-28T03:00:00.000Z", view_style: "list", sort: "manual", show_completed: true, sections: [], steps });
  const step = (s, i) => ({ id: "t" + i, content: s.t, description: s.n || "", priority: 1, due: null, labels: [], parent_id: null, section_id: null, child_order: i, checked: false, added_at: "2026-12-28T03:00:00.000Z", completed_at: null, instructions: "", note: "" });
  const b = sameBrowser({ [HUB]: JSON.stringify({ created: "2026-12-28T03:00:00.000Z", projects: { [id]: copy(SEEDS[id].steps.map(step)) }, records: [] }) }); await visit(b, "de", { hosts: [] });
  const p = JSON.parse(b.storage[HUB]).projects[id]; assert.equal(p.title, german(id, "title", SEEDS[id].title)); assert.deepEqual(p.steps.map((s) => s.content), [...SEEDS[id].steps].map((s, i) => german(id, "steps." + i + ".t", s.t))); assert.ok(p.steps.every((s) => !s.instructions), "die Kopie hat keine Anleitungen");
  const steps = SEEDS[id].steps.map(step); steps[1].checked = true; const mine = JSON.stringify({ created: "x", projects: { [id]: copy(steps) }, records: [] }), c = sameBrowser({ [HUB]: mine }); await visit(c, "de", { hosts: [] }); assert.equal(c.storage[HUB], mine);
  }
});

test("auf dem brett geöffnet ist noch nicht berührt: ein vorschlag und eine checkliste aus «Open the checklist» wechseln; nach einem häkchen auf dem brett bleibt sie", async () => {
  const b = sameBrowser(); await visit(b, "en"); for (const id of ["hub/004", "tools/000"]) await open(b, "en", "?p=" + encodeURIComponent(id));
  assert.equal(board(b).active, "tools/000"); assert.deepEqual(texts(board(b).projects["tools/000"]), want("tools/000", "en"));
  let p = await open(b, "de", ""); for (const id of ["hub/004", "tools/000"]) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  // Der Titel einer Karte ist ein Feld, die Erklärung Text.
  assert.ok(p.all((n) => n.value === want("tools/000", "de")[1]).length, "der Titel auf dem Brett"); assert.ok(p.text().includes(want("tools/000", "de")[2]), "die Erklärung"); assert.ok(!p.text().includes(SEEDS["tools/000"].steps[0].n));
  await open(b, "en", ""); for (const id of ["hub/004", "tools/000"]) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id);
  // Direkt auf Deutsch geöffnet, nachdem die Kopie auf Englisch entstand; und mit einem Häkchen, das auf dem Brett gesetzt wurde.
  p = await open(b, "en", ""); const tick = p.all((n) => n.tag === "button" && /check|tick|box/.test(n.className) && n.closest("[data-id]"))[0]; assert.ok(tick, "ein Knopf zum Abhaken"); tick.click(); await p.settle(); await p.advance(2000);
  assert.equal(board(b).projects["tools/000"].tasks.filter((x) => x.checked).length, 1); const mine = texts(board(b).projects["tools/000"]);
  await open(b, "de", ""); assert.deepEqual(texts(board(b).projects["tools/000"]), mine); assert.deepEqual(texts(board(b).projects["hub/004"]), want("hub/004", "de"));
});

// ---------------------------------------------------------------- Zweite Durchsicht am Stand 1e03fd3 (2026-12-28)
test("ein schritt, der umgeschrieben wörtlich wie unserer in der anderen sprache heisst, bleibt: alle texte in einer sprache, nicht jeder in irgendeiner", async () => {
  const id = "hub/006", put = (p, i, text) => { if (!i) p.name = text; else p.tasks[Math.floor((i - 1) / 3)][["content", "description", "instructions"][(i - 1) % 3]] = text; }; let tried = 0;
  for (const [from, to] of [["en", "de"], ["de", "en"]]) for (const i of want(id, "en").keys()) {
    const mineIn = want(id, to)[i]; if (mineIn === want(id, from)[i]) continue;   // gleich in beiden, etwa leer: nichts umgeschrieben
    const b = sameBrowser(); await visit(b, from); const s = board(b); put(s.projects[id], i, mineIn); const mine = JSON.stringify(s.projects[id]); b.storage[BOARD] = JSON.stringify(s); tried++;
    for (const l of [from, to, from]) { await visit(b, l, { hosts: [] }); assert.equal(JSON.stringify(board(b).projects[id]), mine, `${from}, umgeschrieben zu «${mineIn}», dann eine Seite auf ${l}`); }
    assert.deepEqual(texts(board(b).projects["hub/005"]), want("hub/005", from), "die daneben wechselt weiter");
  }
  assert.ok(tried > 20, "zu wenige Stellen, an denen sich die Sprachen unterscheiden: " + tried);
});

// Ein Wörterbuch, das erst kommt, wenn der Test es will; bis dahin wartet die Seite, nach einer Sekunde steht sie englisch da.
const late = () => { let come; const answer = new Promise((ok) => { come = () => ok([200, DE]); }); return { come, rest: { book: false, clock: true, api: { "GET /assets/i18n/de.json": () => answer } } }; };

test("record trail: was ein anderer reiter schreibt, solange das wörterbuch unterwegs ist, bleibt; vor und nach der wartezeit", async () => {
  const id = "tools/000", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), sealed = () => ({ crypto: sealing().crypto, TextEncoder });
  const step = (s, i) => ({ id: "t" + i, content: s.t, description: s.n || "", priority: 1, due: null, labels: [], parent_id: null, section_id: null, child_order: i, checked: false, added_at: "2026-12-28T03:00:00.000Z", completed_at: null, instructions: "", note: "" });
  for (const wait of [0, 1500]) {
    const b = sameBrowser({ "entrosana-app:token": JSON.stringify({ token: "t", expires: LATER, ui_lang: "de" }), "entrosana-proposed:v2": "1",
      [HUB]: JSON.stringify({ created: "2026-12-28T03:00:00.000Z", projects: { [id]: { id, seed: id, title: SEEDS[id].title, opened: "2026-12-28T03:00:00.000Z", view_style: "list", sort: "manual", show_completed: true, sections: [], steps: SEEDS[id].steps.map(step) } }, records: [] }) });
    const book = late(), p = await visit(b, "de", { ...book.rest, hosts: [], path: "/workspace", globals: sealed() }); await p.advance(wait);
    const two = await page({ script: ["assets/app.js"], path: "/tools", browser: b, globals: sealed() }); for (const line of ["eins", "zwei"]) await two.window.__hub.record("view", line);
    const before = JSON.parse(b.storage[HUB]).records; assert.deepEqual(before.map((r) => r.text).slice(-2), ["eins", "zwei"]); assert.ok(before.length >= 3);
    book.come(); await p.settle(); await p.settle(); const now = JSON.parse(b.storage[HUB]);
    assert.equal(now.projects[id].title, german(id, "title", SEEDS[id].title), "die Kopie ist umgestellt, also hat die Seite geschrieben");
    assert.deepEqual(now.records.slice(0, before.length), before, `Zeilen des anderen Reiters sind weg, Wörterbuch nach ${wait} ms`);
    // Nur die eigene Zeile dieser Seite kommt dazu, und die Kette hält.
    assert.equal(now.records.length, before.length + (wait ? 0 : 1)); let prev = ""; for (const r of now.records) { assert.equal(r.h, sha(prev + "|" + [r.t, r.kind, r.project || "", r.text].join("|"))); prev = r.h; }
  }
});

test("kommt das wörterbuch erst nach der wartezeit, folgen leiste und brett noch auf derselben seite, und ein häkchen danach gilt der deutschen checkliste", async () => {
  const b = sameBrowser(); await visit(b, "en"); let book = late(), p = await visit(b, "de", book.rest); await p.advance(1100);
  const named = (q, l) => THREE.every((id) => q.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, l)[0]).length === 1);
  assert.ok(named(p, "en"), "nach einer Sekunde steht die Leiste englisch da"); book.come(); await p.settle(); assert.ok(named(p, "de"), "die Leiste folgt"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  const c = sameBrowser(); await visit(c, "en"); await open(c, "en", "?p=hub%2F006"); book = late(); p = await open(c, "de", "", book.rest); await p.advance(1100); assert.deepEqual(shown(p), steps("hub/006", "en"));
  book.come(); await p.settle(); assert.deepEqual(shown(p), steps("hub/006", "de"), "das Brett folgt"); assert.ok(named(p, "de"));
  ticks(p)[0].click(); await p.settle(); await p.advance(2000); assert.deepEqual(texts(board(c).projects["hub/006"]), want("hub/006", "de")); assert.equal(board(c).projects["hub/006"].tasks.filter((x) => x.checked).length, 1);
});

// Dritte Durchsicht (2026-12-28): die Leiste wurde deutsch, die Karten daneben blieben bis zum nächsten Laden englisch.
test("kommt das wörterbuch erst nach der wartezeit, folgen auch arbeitsplatz, übersicht, checklisten zum öffnen und record trail; der fokus bleibt auf seinem knopf", async () => {
  const w = (key) => DE[key].text, html = readFileSync(join(ROOT, "index.html"), "utf8"), says = (p, id) => p.all((n) => n.getAttribute("id") === id)[0].textContent, go = (p, words) => p.all((n) => n.tag === "a" && words.includes(n.textContent));
  const add = (body, make) => { for (const id of ["greeting-resume", "lede-resume-one", "lede-resume-many", "lede-resume", "greeting-suggest", "lede-suggest"]) { const m = html.match(new RegExp('<(\\w+)[^>]*id="' + id + '"[^>]*>([^<]*)<')), key = (m[0].match(/data-i18n="([^"]+)"/) || [])[1], n = make(m[1], { id, ...(key ? { "data-i18n": key } : {}) }); n.textContent = m[2]; body.appendChild(n); } };
  const slow = async (b, rest) => { const book = late(), p = await visit(b, "de", { ...book.rest, ...rest }); await p.advance(1100); return [p, async () => { book.come(); await p.settle(); }]; };
  const three = sameBrowser(); await visit(three, "en"); let [p, come] = await slow(three, { add }); const OPEN = ["Open", w("app.workspace.open")];   // nur Vorschläge
  assert.equal(says(p, "greeting-resume"), "Projects you can join"); go(p, OPEN)[1].focus(); const was = p.focused(); await come();
  assert.equal(says(p, "greeting-resume"), w("page.workspace.projectsYouCanJoin")); assert.equal(says(p, "lede-resume"), w("page.workspace.threeThingsTheHub")); assert.deepEqual(go(p, OPEN).map((n) => n.textContent), THREE.map(() => OPEN[1]));
  assert.deepEqual(p.all((n) => n.tag === "p" && n.className === "h3").map((n) => n.textContent), THREE.map((id) => want(id, "de")[0])); assert.notEqual(p.focused(), was); assert.equal(p.focused(), go(p, OPEN)[1]);
  const one = sameBrowser(); await visit(one, "en"); const s = board(one); Object.assign(s.projects["hub/005"].tasks[0], { checked: true, section_id: "done" }); one.storage[BOARD] = JSON.stringify(s);   // ein angefangenes: die Überschrift ist die der Seite
  [p, come] = await slow(one, { add }); assert.deepEqual([says(p, "greeting-resume"), says(p, "lede-resume")], ["Continue and track your projects", "One project open"]); await come();
  assert.deepEqual([says(p, "greeting-resume"), says(p, "lede-resume")], [w("page.workspace.continueAndTrackYour"), w("page.workspace.oneProjectOpen")]); assert.equal(go(p, [w("app.workspace.openProject")]).length, 1); assert.equal(p.focused(), null, "der Fokus springt nirgends hin");
  const over = { more: ["assets/dialog.js", "assets/overview.js"], hosts: ["projects", "overview"], path: "/projects" }, GO = ["Open →", w("overview.open")];
  [p, come] = await slow(sameBrowser(), over); const seen = () => p.text() + p.all((n) => /^(overview|trail)$/.test(n.getAttribute("id"))).map((n) => n.innerHTML).join(); assert.match(seen(), /none yet/); assert.match(seen(), /No projects yet\./); await come();
  assert.doesNotMatch(seen(), /none yet|No projects yet|New project/); for (const k of ["rail.projectsNone", "overview.empty.title", "overview.empty.new"]) assert.ok(seen().includes(w(k)), k);
  [p, come] = await slow(three, over); go(p, GO)[2].focus(); await come(); assert.deepEqual(go(p, GO).map((n) => n.textContent), THREE.map(() => GO[1])); assert.equal(p.focused(), go(p, GO)[2]);
  [p, come] = await slow(three, { hosts: ["trail"], path: "/contribute", add: (body, make) => body.appendChild(make("div", { "data-seed-list": "tools" })) }); for (const x of [SEEDS["tools/000"].title, "Nothing recorded yet."]) assert.ok(seen().includes(x), x); await come();
  for (const x of [german("tools/000", "title", SEEDS["tools/000"].title), w("app.trail.emptyTitle")]) assert.ok(seen().includes(x), x); for (const x of [SEEDS["tools/000"].title, "Nothing recorded yet."]) assert.ok(!seen().includes(x), x);
});

test("zwei reiter in zwei sprachen: jeder zeigt unberührte checklisten in seiner, keiner schreibt den anderen um, und ein häkchen gilt dem, was dasteht", async () => {
  const b = sameBrowser(); await visit(b, "en"); const one = await open(b, "en", "?p=hub%2F006"), two = await open(b, "de", ""); await one.settle(); await two.settle();
  assert.deepEqual(shown(one), steps("hub/006", "en"), "der englische Reiter bleibt englisch"); assert.deepEqual(shown(two), steps("hub/006", "de"));
  const quiet = b.storage[BOARD]; for (let i = 0; i < 5; i++) { await one.settle(); await two.settle(); await one.advance(6000); await two.advance(6000); } assert.equal(b.storage[BOARD], quiet, "die Reiter schreiben einander um");
  ticks(one)[0].click(); await one.settle(); await one.advance(2000); await two.settle();
  assert.deepEqual(texts(board(b).projects["hub/006"]), want("hub/006", "en")); assert.equal(board(b).projects["hub/006"].tasks.filter((x) => x.checked).length, 1);
  assert.deepEqual(shown(two).sort(), steps("hub/006", "en").sort(), "berührt bleibt berührt, auch auf der deutschen Seite"); for (const id of ["hub/004", "hub/005"]) assert.ok(two.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, "de")[0]).length, "die unberührten daneben stehen dort deutsch: " + id);
});

test("zwei reiter in zwei sprachen: was der andere umschrieb, bevor dieser es hörte, bleibt neben dem häkchen von hier", async () => {
  const b = sameBrowser(); await visit(b, "en"); const one = await open(b, "en", "?p=hub%2F006"); await open(b, "de", ""); await one.settle();
  // Direkt in den Speicher, ohne Meldung: der englische Reiter weiss noch nichts davon.
  const s = board(b), p = s.projects["hub/006"]; assert.deepEqual(texts(p), want("hub/006", "de")); p.tasks[2].content = "Meine Karte"; b.storage[BOARD] = JSON.stringify(s);
  ticks(one)[0].click(); await one.settle(); await one.advance(2000); const now = board(b).projects["hub/006"], should = want("hub/006", "de"); should[1 + 3 * 2] = "Meine Karte";
  assert.deepEqual(texts(now), should, "die Sprache dieses Reiters gilt nicht als Änderung"); assert.deepEqual(now.tasks.map((x) => x.checked), now.tasks.map((_, i) => i === 0));
  // Hat der andere nur umgestellt und sonst nichts getan, gilt das Häkchen dem, was hier dasteht.
  const c = sameBrowser(); await visit(c, "en"); const q = await open(c, "en", "?p=hub%2F006"), g = sameBrowser({ ...c.storage }); await visit(g, "de"); c.storage[BOARD] = g.storage[BOARD]; assert.deepEqual(texts(board(c).projects["hub/006"]), want("hub/006", "de"));
  ticks(q)[0].click(); await q.settle(); await q.advance(2000); assert.deepEqual(shown(q).sort(), steps("hub/006", "en").sort()); assert.deepEqual(texts(board(c).projects["hub/006"]), want("hub/006", "en")); assert.equal(board(c).projects["hub/006"].tasks.filter((x) => x.checked).length, 1);
});

test("zwei reiter in zwei sprachen: das wörterbuch, das erst der andere holt, kennt auch dieser", async () => {
  const b = sameBrowser(); await visit(b, "en", { book: false }); const s = board(b); s.projects["hub/004"].tasks[0].content = "Mein Schritt"; b.storage[BOARD] = JSON.stringify(s);   // eine umgeschriebene: an ihr sieht dieser Reiter gleich nach
  const p = await visit(b, "en", { book: false }); await visit(b, "de"); await p.settle(); for (const id of ["hub/005", "hub/006"]) { assert.deepEqual(texts(board(b).projects[id]), want(id, "de")); assert.ok(p.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, "en")[0]).length, "in der Leiste dieses Reiters: " + id); }
  // Der andere Reiter ist noch von der Fassung davor und schreibt ohne Kürzel: dann zählt nur der Wortlaut, und das Wörterbuch dazu muss neu gelesen sein.
  const c = sameBrowser(); await visit(c, "en", { book: false }); const mine = board(c); mine.projects["hub/004"].tasks[0].content = "Mein Schritt"; c.storage[BOARD] = JSON.stringify(mine); const here = await visit(c, "en", { book: false }), old = await visit(c, "de");
  const left = board(c); for (const x of Object.values(left.projects)) delete x.sum; old.window.localStorage.setItem(BOARD, JSON.stringify(left)); await here.settle(); for (const id of ["hub/005", "hub/006"]) assert.ok(here.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, "en")[0]).length, "ohne Kürzel: " + id);
});

test("wo nichts umzustellen ist, schreibt die seite die projekte nicht; die kopie einer geöffneten checkliste hat ihr kürzel gleich", async () => {
  const b = sameBrowser(); await visit(b, "de"); let v = b.storage[BOARD], writes = 0; Object.defineProperty(b.storage, BOARD, { configurable: true, enumerable: true, get: () => v, set: (x) => { v = x; writes++; } });
  await visit(b, "de"); assert.equal(writes, 0); await visit(b, "en"); assert.equal(writes, 1);
  const p = await visit(b, "de", { hosts: [], add: (body, make) => body.appendChild(make("div", { "data-seed-list": "tools" })) }), name = german("tools/000", "title", SEEDS["tools/000"].title);
  p.all((n) => n.tag === "button" && n.textContent.includes(name))[0].click(); await p.settle(); const copy = JSON.parse(b.storage[HUB]).projects["tools/000"]; assert.equal(copy.title, name); assert.match(copy.sum, /^[0-9a-f]{8}$/);
});

test("zwei reiter in zwei sprachen: leiste und übersicht bleiben in der sprache ihrer seite, wenn der andere speichert", async () => {
  const b = sameBrowser(); await visit(b, "en"); const p = await visit(b, "en", { more: ["assets/dialog.js", "assets/overview.js"], hosts: ["projects", "overview"], path: "/projects", clock: true });
  const has = (l) => THREE.map((id) => p.all((n) => n.textContent === want(id, l)[0] && n.children.length <= 1).length > 1);   // je Name einmal in der Leiste, einmal in der Übersicht
  assert.deepEqual(has("en"), [true, true, true]); await visit(b, "de"); await p.settle(); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"));
  assert.deepEqual(has("en"), [true, true, true], "englische Namen auf der englischen Seite"); for (const id of THREE) assert.ok(!p.text().includes(want(id, "de")[0]), "deutsch auf der englischen Seite: " + want(id, "de")[0]);
});

// ---------------------------------------------------------------- Dritte Durchsicht (2026-12-28): das Team ändert eine Checkliste, während Leute sie im Browser haben
// Eine erfundene Checkliste in mehreren Fassungen; keine der Plattform, denn deren Texte ändern sich ohne diesen Test. Je Schritt: Titel, Erklärung, Anleitung, englisch und deutsch.
const PICNIC = "tools/900", STEP = { place: [["Choose a place", "Shade helps.", "Look for a table."], ["Einen Ort wählen", "Schatten hilft.", "Suchen Sie einen Tisch."]], bread: [["Bring bread", "Enough for all.", "Ask who eats what."], ["Brot mitbringen", "Genug für alle.", "Fragen Sie, wer was isst."]],
  breadNew: [["Bring bread and cheese", "Enough for all.", "Ask who eats what."], ["Brot und Käse mitbringen", "Genug für alle.", "Fragen Sie, wer was isst."]], tidy: [["Tidy up", "Leave nothing behind.", ""], ["Aufräumen", "Lassen Sie nichts liegen.", ""]], song: [["Sing a song", "Any song.", ""], ["Ein Lied singen", "Irgendeines.", ""]],
  cheese: [["Bring cheese", "One kind is enough.", "Ask who eats what."], ["Käse mitbringen", "Eine Sorte genügt.", "Fragen Sie, wer was isst."]] };
const seed = (names) => ({ title: "Plan a picnic", section: "tools", steps: names.map((n) => ({ t: STEP[n][0][0], n: STEP[n][0][1], i: STEP[n][0][2] })) });
// Das Wörterbuch zu einer Fassung. old: Schritte, deren Übersetzung noch zum früheren Englisch gehört, { neuer Name: alter Name }.
const book = (names, old = {}, title = "Ein Picknick planen") => ({ ["seed.tools.900.title"]: { text: title, src: hashOf("Plan a picnic") }, ...Object.fromEntries(names.flatMap((n, i) => ["t", "n", "i"].flatMap((f, k) => { const x = STEP[old[n] || n]; return x[0][k] ? [["seed.tools.900.steps." + i + "." + f, { text: x[1][k], src: hashOf(x[0][k]) }]] : []; }))) });
// Eine Seite mit dieser Fassung statt der Checklisten der Plattform; auf Englisch kennt sie das Wörterbuch, das der Browser sich gemerkt hat.
// held: das Wörterbuch, das der Browser sich vor dieser Fassung gemerkt hat; die Seite zeigt es noch und holt D für die nächste (i18n.js).
const team = (names, old, title, held) => async (b, l, kind = visit, ...rest) => {
  const D = book(names, old, title), text = "window.__seeds = " + JSON.stringify({ [PICNIC]: seed(names) }) + ";"; b.storage["entrosana-proposed:v2"] = "1"; b.storage["entrosana-app:lang"] = l; b.storage[BOOK] = JSON.stringify(held ? { v: "v0", d: held } : { v: "v1", d: D }); let p = null;
  p = await page({ api: { "GET /assets/i18n/de.json": () => [200, D] }, script: ["assets/i18n.js", "assets/rail-projects.js", { name: "seeds.js", text }, "assets/app.js", ...(kind === visit ? [] : ["assets/project.js"])], browser: b, hosts: kind === visit ? ["projects"] : ["projects", "main"], path: kind === visit ? "/tools" : "/project", search: rest[0] || "", clock: true,
    globals: { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: (ev) => { if (p) p.fireWindow(ev.type); }, getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class {}, confirm: () => true, scrollY: 0, scrollTo() {} },
    prepare: (body) => { body.parentNode.setAttribute("data-i18n-on", "en,de"); body.parentNode.setAttribute("data-i18n-v", "v1"); } });
  assert.deepEqual(p.errors, []); await p.settle(); await p.advance(2000); assert.deepEqual(JSON.parse(b.storage[BOOK]), held && l === "en" ? { v: "v0", d: held } : { v: "v1", d: D }); return p;   // eine englische Seite holt keines
};
// mixed: Schritte, deren Titel neu ist und noch auf die Übersetzung wartet; er steht auch auf deutschen Seiten englisch da.
const says = (names, l, mixed = []) => [l === "de" ? "Ein Picknick planen" : "Plan a picnic", ...names.flatMap((n) => STEP[n][l === "de" ? 1 : 0].map((x, k) => (mixed.includes(n) && !k ? STEP[n][0][0] : x)))], picnic = (b) => board(b).projects[PICNIC];
const begin = async (l) => { const b = sameBrowser(); await team(["place", "bread", "tidy"])(b, l, open, "?p=" + encodeURIComponent(PICNIC)); assert.deepEqual(texts(picnic(b)), says(["place", "bread", "tidy"], l)); return b; };
const ONE = ["place", "bread", "tidy"], TWO = ["place", "breadNew", "tidy"], v1 = team(ONE), v2 = team(TWO, { breadNew: "bread" }), v2de = team(TWO);   // v2: der Schritt ist englisch neu gesagt, die Übersetzung noch die alte; v2de: auch sie ist neu

test("das team sagt einen schritt neu: eine unberührte checkliste folgt, in der sprache der seite, auch solange die übersetzung aussteht und nachdem sie da ist", async () => {
  for (const first of ["en", "de"]) for (const before of [["en"], ["de"], ["en", "de"], ["de", "en"]]) for (const after of [["en"], ["de"], ["de", "en"], ["en", "de"]]) {
    const b = await begin(first), way = [first, ...before].join(" ") + " | " + after.join(" "); for (const l of before) { await v1(b, l); assert.deepEqual(texts(picnic(b)), says(ONE, l), way); }
    for (const l of after) { await v2(b, l); assert.deepEqual(texts(picnic(b)), says(TWO, l, ["breadNew"]), way + ", ohne neue Übersetzung, " + l); }
    for (const l of [...after].reverse()) { await v2de(b, l); assert.deepEqual(texts(picnic(b)), says(TWO, l), way + ", mit neuer Übersetzung, " + l); }
  }
});

test("eine übersetzung wird verbessert, ohne dass sich das englische ändert: auch dann folgt die unberührte checkliste in beiden richtungen", async () => {
  const better = team(ONE, {}, "Picknick planen"); for (const l of ["de", "en"]) { const b = await begin("de"); await better(b, l); assert.deepEqual(texts(picnic(b)), l === "de" ? ["Picknick planen", ...says(ONE, "de").slice(1)] : says(ONE, "en")); await better(b, "en"); assert.deepEqual(texts(picnic(b)), says(ONE, "en")); }
});

test("das team legt einen schritt dazu oder nimmt einen weg: die unberührte checkliste hat ihn auch, und zwei reiter legen dieselbe karte an", async () => {
  const FOUR = ["place", "bread", "song", "tidy"], four = team(FOUR), LESS = ["place", "tidy"], less = team(LESS);
  for (const l of ["en", "de"]) { const b = await begin("de"), ids = picnic(b).tasks.map((x) => x.id); await four(b, l); assert.deepEqual(texts(picnic(b)), says(FOUR, l)); assert.deepEqual(picnic(b).tasks.map((x) => x.order), [0, 1, 2, 3]);
    assert.deepEqual(picnic(b).tasks.slice(0, 3).map((x) => x.id), ids); assert.equal(new Set(picnic(b).tasks.map((x) => x.id)).size, 4); assert.deepEqual(Object.keys(picnic(b).tasks[3]).sort(), Object.keys(picnic(b).tasks[0]).sort());
    await less(b, l); assert.deepEqual(texts(picnic(b)), says(LESS, l)); assert.deepEqual(picnic(b).tasks.map((x) => x.id), ids.slice(0, 2)); await v1(b, l); assert.deepEqual(texts(picnic(b)), says(ONE, l)); }
  { const b = await begin("en"), p = await four(b, "en"); await v1(b, "en"); const fresh = picnic(b); assert.equal(fresh.tasks.length, 3);
    p.window.__hub.inPageLanguage({ a: fresh }); assert.equal(fresh.tasks.length, 4); assert.notEqual(fresh.tasks[3].labels, fresh.tasks[0].labels, "die neue Karte teilt ihre Marken nicht mit der ersten"); }
  const b = await begin("en"), raw = b.storage[BOARD], one = await four(b, "en", open, "?p=" + encodeURIComponent(PICNIC)), mine = picnic(b).tasks.map((x) => x.id); b.storage[BOARD] = raw; await four(b, "de"); assert.deepEqual(picnic(b).tasks.map((x) => x.id), mine);
  ticks(one)[3].click(); await one.settle(); await one.advance(2000); assert.equal(picnic(b).tasks.length, 4, "keine Karte doppelt"); assert.deepEqual(picnic(b).tasks.filter((x) => x.checked).map((x) => x.id), [mine[3]]);
});

test("berührt bleibt berührt, auch wenn das team danach etwas ändert: häkchen, umgeschriebener schritt, eigener name, eigene karte, gelöschte karte", async () => {
  const DEEDS = { "Häkchen": (p) => Object.assign(p.tasks[0], { checked: true, section_id: "done" }), "Schritt": (p) => { p.tasks[1].content = "Zopf mitbringen"; }, "Anleitung geleert": (p) => { p.tasks[1].instructions = ""; }, "Name": (p) => { p.name = "Unser Ausflug"; },
    "Karte dazu": (p) => { p.tasks.push({ ...p.tasks[0], id: "neu", content: "Ball", order: 3 }); }, "Karte weg": (p) => { p.tasks.pop(); }, "wie unserer in der anderen Sprache": (p) => { p.tasks[2].content = STEP.tidy[p.name === "Plan a picnic" ? 1 : 0][0]; } };
  for (const first of ["en", "de"]) for (const what of Object.keys(DEEDS)) { const b = await begin(first), s = board(b); DEEDS[what](s.projects[PICNIC]); b.storage[BOARD] = JSON.stringify(s); const mine = JSON.stringify(picnic(b));
    for (const go of [v1, v2, v2de, team(["place", "bread", "song", "tidy"])]) for (const l of ["en", "de"]) { await go(b, l); assert.equal(JSON.stringify(picnic(b)), mine, first + ", " + what); } }
});

test("eine checkliste aus der fassung davor, ohne kürzel: am wortlaut erkannt, auch wenn ein schritt neu gesagt ist und die übersetzung aussteht; danach hat sie eines", async () => {
  const bare = (b) => { const s = board(b); for (const p of Object.values(s.projects)) delete p.sum; b.storage[BOARD] = JSON.stringify(s); };
  for (const first of ["en", "de"]) for (const l of ["en", "de"]) {
    const b = await begin(first); bare(b); await v2(b, l); assert.deepEqual(texts(picnic(b)), says(TWO, l, ["breadNew"]), first + " → " + l); assert.ok(picnic(b).sum);
    // Die Fassung davor stellt die Karten selbst um und lässt das neue Englisch in der deutschen Liste stehen.
    const c = await begin("de"), s = board(c); s.projects[PICNIC].tasks[1].content = STEP.breadNew[0][0]; c.storage[BOARD] = JSON.stringify(s); if (first === "en") bare(c); await v2(c, l); assert.deepEqual(texts(picnic(c)), says(TWO, l, ["breadNew"]));
  }
  const b = await begin("de"); bare(b); await v1(b, "de"); assert.ok(picnic(b).sum, "schon das Ansehen gibt ihr eines"); await v2de(b, "en"); assert.deepEqual(texts(picnic(b)), says(TWO, "en"));
});

// ---------------------------------------------------------------- Zehnter Leser (2026-12-28)
test("ein gelöschter letzter schritt kommt nicht zurück, wenn das team danach einen anderen wegnimmt", async () => {
  // Zwei Karten hier, zwei Schritte dort: am Kürzel ist zu sehen, dass jemand etwas geändert hat, und dann zählt nur der Wortlaut von heute, nicht der frühere an derselben Stelle.
  const LESS = ["place", "tidy"], ways = { "die Übersetzung steht noch beim weggenommenen": team(LESS, { tidy: "bread" }), "alles neu": team(LESS), "mit dem Wörterbuch von vorher": team(LESS, {}, undefined, book(ONE)) };
  for (const first of ["en", "de"]) for (const [what, go] of Object.entries(ways)) for (const l of ["en", "de"]) { const b = await begin(first), s = board(b); s.projects[PICNIC].tasks.pop(); b.storage[BOARD] = JSON.stringify(s); const mine = JSON.stringify(picnic(b));
    await go(b, l); assert.equal(JSON.stringify(picnic(b)), mine, `${first} → ${l}, ${what}`); await go(b, "en"); await go(b, "de"); assert.equal(JSON.stringify(picnic(b)), mine, `${first} → ${l}, ${what}, später`); }
});

test("die erste deutsche seite nach einer änderung hat noch das wörterbuch von vorher: die unberührte checkliste wartet, statt halb englisch dazustehen, und die nächste seite stellt sie um", async () => {
  for (const fresh of ["breadNew", "cheese"]) for (const first of ["en", "de"]) for (const bare of [false, true]) {
    const NEW = ["place", fresh, "tidy"], early = team(NEW, {}, undefined, book(ONE)), today = team(NEW), what = `${fresh}, ${first}, ${bare ? "ohne" : "mit"} Kürzel`;   // cheese: auch die Erklärung ist neu
    const start = async () => { const b = await begin(first), s = board(b); if (bare) delete s.projects[PICNIC].sum; b.storage[BOARD] = JSON.stringify(s); return b; };
    let b = await start(); await early(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, first), what + ": sie wartet"); assert.ok(picnic(b).sum, what + ": das Kürzel hat sie schon");
    await today(b, "de"); assert.deepEqual(texts(picnic(b)), says(NEW, "de"), what + ": die nächste Seite stellt sie um"); await today(b, "en"); assert.deepEqual(texts(picnic(b)), says(NEW, "en"), what);
    // Eine englische Seite braucht kein Wörterbuch und wartet nicht.
    b = await start(); await early(b, "en"); assert.deepEqual(texts(picnic(b)), says(NEW, "en"), what + ", auf einer englischen Seite");
    // Ein Häkchen auf der Seite, die wartet, gilt den Schritten, die dastehen: alle in einer Sprache.
    b = await start(); const p = await early(b, "de", open, "?p=" + encodeURIComponent(PICNIC)); assert.deepEqual(shown(p), ONE.map((n) => STEP[n][first === "de" ? 1 : 0][0]), what); ticks(p)[1].click(); await p.settle(); await p.advance(2000);
    await today(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, first), what + ": berührt"); assert.deepEqual(picnic(b).tasks.map((x) => x.checked), [false, true, false], what);
  }
  // Ist nur die Übersetzung besser geworden, fehlt der Vorlage nichts: die Liste wechselt gleich die Sprache, noch mit dem früheren Wortlaut, und die nächste Seite hat den neuen.
  for (const first of ["en", "de"]) { const b = await begin(first); await team(ONE, {}, "Picknick planen", book(ONE))(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, "de"), first); await team(ONE, {}, "Picknick planen")(b, "de"); assert.deepEqual(texts(picnic(b)), ["Picknick planen", ...says(ONE, "de").slice(1)], first); }
});

test("lädt das wörterbuch nicht, bleibt eine unberührte deutsche checkliste deutsch, auch wenn die seite nach einer sekunde englisch weitermacht", async () => {
  for (const fetch of [() => new Promise(() => {}), () => Promise.reject(new Error("offline"))]) for (const bare of [false, true]) {
    const b = sameBrowser(); await visit(b, "de"); const s = board(b); if (bare) for (const p of Object.values(s.projects)) delete p.sum; b.storage[BOARD] = JSON.stringify(s); const before = b.storage[BOARD];
    const p = await visit(b, "de", { book: false, clock: true, globals: { fetch } }); await p.advance(2500); await p.settle(); assert.deepEqual(p.errors, []); assert.equal(b.storage[BOARD], before);
    assert.ok(p.withText(new RegExp("^" + want("hub/006", "de")[0] + "$"), "span").length, "in der Leiste steht sie deutsch");
  }
});

test("kommt das wörterbuch erst nach der wartezeit, zeichnet das brett neu, auch wo keine checkliste umzustellen ist", async () => {
  const b = sameBrowser(); await visit(b, "en"); const s = board(b), mine = { ...s.projects["hub/006"], id: "own", seed: null, name: "Schulfest" }; delete mine.sum; s.projects = { own: mine }; s.active = "own"; b.storage[BOARD] = JSON.stringify(s);
  const late_ = late(), p = await open(b, "de", "?p=own", late_.rest); await p.advance(1100); const words = (t) => p.text().includes(t), [en, de] = [["Details", DE["project.task.details"].text], ["Pending", DE["project.lane.pending"].text]][1];
  assert.ok(words(en) && !words(de), "nach einer Sekunde steht das Brett englisch da: " + p.text().slice(0, 300)); const before = b.storage[BOARD]; late_.come(); await p.settle();
  assert.ok(words(de) && !words(en), "das Brett ist nicht neu gezeichnet: " + p.text().slice(0, 300)); assert.equal(b.storage[BOARD], before);
});
