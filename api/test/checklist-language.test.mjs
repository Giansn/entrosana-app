// checklist-language.test.mjs — was die Plattform in eine Checkliste schrieb, steht in der Sprache der Seite (2026-12-28), auch wenn schon jemand mit ihr arbeitet (2026-12-29).
// Anlass: Die drei vorgeschlagenen Checklisten legt der erste Besuch an, und das Brett behielt ihren Text. Wer die Plattform zuerst auf Englisch sah und dann
// DE drückte, hatte auf einer deutschen Seite drei englische Checklisten, Titel, Schritte und Anleitungen; umgekehrt blieben sie deutsch. Gefunden beim Üben des
// Rückwegs. Regel (app.js, turn): Eine unberührte ist als Ganzes die von heute. Hat jemand abgehakt, verschoben, umgeschrieben, etwas dazugelegt oder weggenommen, geht es Text
// um Text: was noch Zeichen für Zeichen von uns ist, wechselt, alles andere bleibt, wie die Person es hinterliess. Gespeichert sind dafür zwei Angaben im Eintrag der Checkliste, beide
// aus unseren eigenen Texten gerechnet: sum und ours. Hier laufen i18n.js, seeds.js und app.js selbst, mit dem deutschen Wörterbuch, das ausgeliefert wird, und einer erfundenen dritten Sprache.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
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
const spots = (id) => [["title", SEEDS[id].title], ...SEEDS[id].steps.flatMap((s, i) => ["t", "n", "i"].map((f) => ["steps." + i + "." + f, s[f] || ""]))];
const want = (id, l) => spots(id).map(([at, en]) => !en || l === "en" ? en : l === "de" ? german(id, at, en) : "es: " + en);
// Die dritte Sprache: jeder Text der Checklisten mit «es: » davor. three: die Seite kennt sie.
const ES = Object.fromEntries(Object.keys(SEEDS).flatMap((id) => spots(id).filter((r) => r[1]).map(([at, en]) => ["seed." + id.replace("/", ".") + "." + at, { text: "es: " + en, src: hashOf(en) }])));
// Eine Seite dieses Browsers in der Sprache, die er sich gemerkt hat. book: das gemerkte Wörterbuch; ohne es bleibt die Seite englisch, wie bei langsamem Netz. held: eines von früher. today: was heute gilt. seeds: andere Checklisten.
async function visit(browser, lang, { book = true, today = DE, hosts = ["oversight", "projects", "state-resume", "resume"], globals = {}, more = [], add = null, held = null, seeds = null, three = false, ...rest } = {}) {
  browser.storage["entrosana-app:lang"] = lang; if (book) browser.storage[BOOK] = JSON.stringify(held ? { v: "v0", d: held } : { v: "v1", d: today }); else delete browser.storage[BOOK]; if (three) browser.storage[BOOK.replace(/de$/, "es")] = JSON.stringify({ v: "v1", d: ES });
  let p = null; const own = { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: (ev) => { if (p) p.fireWindow(ev.type); } };   // was die Seite sich selbst meldet («entrosana:i18n»)
  p = await page({ script: ["assets/i18n.js", "assets/rail-projects.js", seeds ? { name: "seeds.js", text: "window.__seeds = " + JSON.stringify(seeds) + ";" } : "assets/seeds.js", "assets/app.js", ...more], hosts, browser, globals: { ...own, ...globals }, ...rest,
    prepare: (body, make) => { body.parentNode.setAttribute("data-i18n-on", three ? "en,de,es" : "en,de"); body.parentNode.setAttribute("data-i18n-v", "v1"); if (add) add(body, make); } });
  assert.deepEqual(p.errors, []); return p;
}
const board = (browser) => JSON.parse(browser.storage[BOARD]);
// Dasselbe auf dem Brett (/project). ticks: die Knöpfe zum Abhaken; shown: was in den Titelfeldern der Karten steht.
const open = (b, lang, search, rest = {}) => visit(b, lang, { more: ["assets/project.js"], hosts: ["projects", "main"], path: "/project", search, clock: true,
  globals: { getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class {}, confirm: () => true, scrollY: 0, scrollTo() {} }, ...rest });
const ticks = (p) => p.all((n) => n.tag === "button" && /(^| )check( |$)/.test(n.className)), shown = (p) => p.all((n) => n.tag === "textarea" && /task__content/.test(n.className)).map((n) => n.value);
const steps = (id, l) => want(id, l).filter((_, i) => i % 3 === 1);
// Eine Checkliste ohne unsere zwei Angaben: alles, was der Person gehört, und unsere Texte.
const plain = (p) => JSON.parse(JSON.stringify(p, (k, v) => (k === "sum" || k === "ours" ? undefined : v))), FIELDS = ["content", "description", "instructions"];
// Wie sie auf einer Seite in der Sprache l dastehen muss: jeder Text, der noch wörtlich einer von first ist (so, wie die Plattform sie hineinschrieb), übersetzt, alles andere Zeichen für Zeichen gleich.
const should = (p, first, id, l) => { const q = plain(p), to = want(id, l), maps = FIELDS.map((f, k) => new Map(first.tasks.map((x, i) => [x[f], to[1 + 3 * i + k]]).filter((r) => r[0])));
  if (q.name === first.name) q.name = to[0]; for (const x of q.tasks) FIELDS.forEach((f, k) => { if (maps[k].has(x[f])) x[f] = maps[k].get(x[f]); }); return q; };
// Woher eine Checkliste kommt: von heute; von der Fassung vor dem 2026-12-29 (sum, aber kein ours); von der vor dem 2026-12-28 (keines von beiden).
const AGES = { "von heute": () => {}, "von gestern": (p) => { delete p.ours; }, "von vorher": (p) => { delete p.ours; delete p.sum; } };

test("zuerst englisch, dann DE: titel, schritte, erklärungen und anleitungen sind deutsch, auch in der leiste; mit EN ist alles wieder, wie es war", async () => {
  const b = sameBrowser(); await visit(b, "en"); const first = board(b); for (const id of THREE) { assert.deepEqual(texts(first.projects[id]), want(id, "en"), id); assert.deepEqual(first.projects[id].ours, Object.fromEntries(want(id, "en").filter(Boolean).map((x) => [hashOf(x), hashOf(x)])), "schon beim Anlegen steht da, welche Texte von uns sind: " + id); }
  const keys = Object.keys(b.storage).sort(), fields = Object.keys(first.projects["hub/004"]).sort();
  const p = await visit(b, "de"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  for (const id of THREE) assert.ok(p.withText(new RegExp("^" + want(id, "de")[0] + "$"), "span").length, "in der Leiste: " + id);
  // Auch die Karten des Arbeitsplatzes sind schon beim ersten Zeichnen deutsch: «7 Schritte · zuerst: …».
  for (const id of THREE) { assert.ok(p.text().includes(want(id, "de")[1]), "auf der Karte: " + id); for (const en of [SEEDS[id].title, SEEDS[id].steps[0].t]) assert.ok(!p.text().includes(en), "auf der Seite steht noch: " + en); }
  // Keine neuen Einträge im Browser, dieselben Felder, und ausser den Texten und den zwei Angaben dazu ist nichts anders.
  assert.deepEqual(Object.keys(b.storage).sort(), [...new Set([...keys, "entrosana-app:lang", BOOK])].sort()); assert.deepEqual(Object.keys(board(b).projects["hub/004"]).sort(), fields);
  const bare = (s) => JSON.stringify(s, (k, v) => (["name", "content", "description", "instructions", "sum", "ours"].includes(k) ? undefined : v)); assert.equal(bare(board(b)), bare(first));
  await visit(b, "en"); assert.deepEqual(board(b), first);
});

test("zuerst deutsch, dann EN: aus dem gemerkten wörterbuch erkannt; auf einer seite ohne arbeitsplatz auch", async () => {
  const b = sameBrowser(); await visit(b, "de"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  const p = await visit(b, "en", { hosts: ["projects"] }); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id); assert.ok(p.withText(/^Work out a module$/, "span").length);
});

test("in gebrauch: was noch von uns ist, steht in der sprache der seite, und alles andere bleibt zeichen für zeichen; durch drei sprachen und zurück", async () => {
  const OWN = { id: "neu", content: "Turnhalle reservieren", description: "", instructions: "", priority: 1, section_id: "pending", parent_id: null, order: 99, labels: [], due: null, checked: false, completed_at: null };
  const DEEDS = { "abgehakt": (p) => { Object.assign(p.tasks[2], { checked: true, section_id: "done", completed_at: "2026-12-28T04:00:00.000Z" }); }, "verschoben": (p) => { p.tasks[0].section_id = "in_progress"; },
    "Schritt umgeschrieben": (p) => { p.tasks[1].content += " (Klasse 5b)"; }, "Erklärung umgeschrieben": (p) => { p.tasks[1].description = "Meine Notiz"; }, "Anleitung umgeschrieben": (p) => { p.tasks[1].instructions = "Zuerst Olga fragen"; },
    "Anleitung geleert": (p) => { p.tasks[1].instructions = ""; }, "alle Anleitungen geleert": (p) => { p.tasks.forEach((x) => { x.instructions = ""; }); }, "Erklärung geleert": (p) => { p.tasks[1].description = ""; }, "Projekt umbenannt": (p) => { p.name = "Unser Modul"; }, "umgereiht": (p) => { [p.tasks[0].order, p.tasks[1].order] = [1, 0]; }, "umgereiht, auch im Speicher": (p) => { p.tasks.reverse(); p.tasks.forEach((x, i) => { x.order = i; }); },
    "Karte dazu": (p) => { p.tasks.push(OWN); }, "Karte dazu, zuvorderst": (p) => { p.tasks.unshift(OWN); }, "Karte weg": (p) => { p.tasks.pop(); }, "erste Karte weg": (p) => { p.tasks.shift(); }, "Karte ersetzt": (p) => { p.tasks[3] = { ...OWN, order: 3 }; },
    "Marke": (p) => { p.tasks[0].labels = ["Mai"]; }, "Termin": (p) => { p.tasks[0].due = { date: "2027-01-10" }; }, "Dringlichkeit": (p) => { p.tasks[0].priority = 4; }, "Unterkarte": (p) => { p.tasks[1].parent_id = p.tasks[0].id; }, "ein Feld von morgen": (p) => { p.tasks[0].note = "wichtig"; },
    "alles auf einmal": (p) => { p.name = "Unser Modul"; p.tasks.pop(); p.tasks.unshift(OWN); Object.assign(p.tasks[1], { checked: true, section_id: "done", completed_at: "2026-12-28T04:00:00.000Z", due: { date: "2027-01-10" }, priority: 3 }); p.tasks[2].content = "Mit der 5b beginnen"; p.tasks[3].instructions = "Zuerst Olga fragen"; p.tasks[4].description = ""; } };
  // Alle Fälle auf einem Brett, jeder eine eigene Checkliste zur selben Vorlage: so genügt je Sprache eine Seite.
  const id = "hub/005"; for (const from of ["en", "de"]) {
    const b = sameBrowser(); await visit(b, from, { three: true }); const s = board(b), first = structuredClone(s.projects[id]), mine = {};
    for (const [age, forget] of Object.entries(AGES)) for (const [what, deed] of Object.entries(DEEDS)) {
      if (age === "von vorher" && what === "alle Anleitungen geleert") continue;   // sieht aus wie eine aus der Zeit, als es noch keine gab, und die bekommt sie
      const key = `${from}, ${age}, ${what}`, p = structuredClone(first); p.id = key; deed(p); forget(p); s.projects[key] = p; mine[key] = plain(p); }
    b.storage[BOARD] = JSON.stringify(s); assert.ok(Object.keys(mine).length > 60);
    for (const l of [from === "en" ? "de" : "en", "es", from]) { await visit(b, l, { three: true, hosts: [] }); const now = board(b).projects; for (const id of THREE) assert.deepEqual(texts(now[id]), want(id, l), "die unberührten daneben wechseln: " + id);
      for (const key of Object.keys(mine)) assert.deepEqual(plain(now[key]), should(mine[key], first, id, l), key + " → " + l); }
    // Wieder in der ersten Sprache ist alles wie am Anfang, Zeichen für Zeichen; und ours nennt nur Texte von uns, keinen, den die Person schrieb.
    const all = new Set(["en", "de", "es"].flatMap((l) => want(id, l).map(hashOf))), src = new Set(want(id, "en").map(hashOf)), now = board(b).projects;
    for (const key of Object.keys(mine)) { assert.deepEqual(plain(now[key]), mine[key], key); for (const [h, e] of Object.entries(now[key].ours)) assert.ok(all.has(h) && src.has(e), key + ": ours"); }
  }
});

test("in gebrauch, auf dem brett: ein titel, der dort umgeschrieben wird, bleibt; die erklärung derselben karte und die anderen karten folgen der seite, und das häkchen steht am selben schritt", async () => {
  const b = sameBrowser(), id = "hub/006"; await visit(b, "en"); let p = await open(b, "en", "?p=hub%2F006"); const card = (q, i) => q.all((n) => n.tag === "textarea" && /task__content/.test(n.className))[i];
  ticks(p)[3].click(); await p.settle(); await p.advance(2000); const f = card(p, 0); f.focus(); f.value = "Mit wem wir reden"; f.fire("input"); f.blur(); await p.settle(); await p.advance(2000);
  const mine = plain(board(b).projects[id]); assert.equal(mine.tasks[0].content, "Mit wem wir reden"); assert.deepEqual(mine.tasks.map((x) => x.checked), [0, 0, 0, 1, 0, 0].map(Boolean));
  p = await open(b, "de", ""); const now = board(b).projects[id], de = want(id, "de"); de[1] = "Mit wem wir reden"; assert.deepEqual(texts(now), de); assert.deepEqual(now.tasks.map((x) => [x.id, x.checked, x.section_id, x.order]), mine.tasks.map((x) => [x.id, x.checked, x.section_id, x.order]));
  assert.ok(shown(p).includes("Mit wem wir reden")); assert.ok(p.text().includes(de[2]), "die Erklärung derselben Karte ist deutsch"); assert.ok(!p.text().includes(SEEDS[id].steps[0].n));
});

test("nur angeschaut ist unberührt: das brett legt felder ohne wert dazu, abgelegt und die ansicht zählen nicht", async () => {
  const b = sameBrowser(); await visit(b, "en"); const s = board(b), p = s.projects["hub/006"]; Object.assign(p, { view: "list", sort: "priority", is_archived: true, updated_at: "2027-01-01T00:00:00.000Z", sections: [{ id: "pending", name: "Pending" }] });
  for (const x of p.tasks) Object.assign(x, { added_at: "2026-12-28T04:00:00.000Z", labels: [], due: null, checked: false, note: "" }); b.storage[BOARD] = JSON.stringify(s); await visit(b, "de");
  const now = board(b).projects["hub/006"]; assert.deepEqual(texts(now), want("hub/006", "de")); assert.deepEqual([now.view, now.sort, now.is_archived, now.updated_at], ["list", "priority", true, "2027-01-01T00:00:00.000Z"]);
});

// Texte, die ein Brett von früher noch hält: [Checkliste, Stelle, Wortlaut], aus der Geschichte von assets/seeds.js, wo die Zahl der Schritte dieselbe war.
// Sie gelten Checklisten, an denen noch nicht steht, welche Texte von uns sind (ours, 2026-12-29). Ändert sich ein Text, der damals schon so dastand, kommt er mit seinem alten Wortlaut dazu.
const OLD = [
  ["hub/004","0.n","English is the source; German and Spanish are in preparation."],
  ["hub/004","0.n","English is the source; German is there already, Spanish is in preparation."],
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
  ["hub/006","5.i","Name, e-mail, organisation, the kind, and your text from the steps above. By phone: 077 529 73 01."],
  ["tools/000","6.n","Write to info@entrosana.com which steps are done and where you are stuck, or use the form at entrosana.app/request. A person decides what we answer. This checklist stays in your browser; we do not see it."],
  ["tools/000","6.n","Write to info@entrosana.com which steps are done and where you are stuck, or use the form at entrosana.app/request. A person answers. This checklist stays in your browser; we do not see it."],
  ["tools/000","6.n","Export the trail and mail it to info@entrosana.com, or use the form at entrosana.app/request. The answer comes from a person, not a queue."],
  ["tools/000","6.n","Export the trail and mail it to info@entrosana.com, or use the form on entrosana.com/request-access. The answer comes from a person, not a queue."],
  ["tools/000","6.t","Send the checklist to entrosana"],
  ["tools/002","3.n","Someone in your organisation who was not part of the decision — or entrosana at info@entrosana.com."],
];
// Was app.js von früher kennt: je Text das Kürzel des Englischen, zu dem er gehört. Hat das Team dieses Englisch seither neu gesagt, steht dort das vom 2026-12-29.
const pairs = (name) => new Map(new RegExp("var " + name + ' = pairs\\(("[^;]+)\\);').exec(readFileSync(join(ROOT, "assets", "app.js"), "utf8"))[1].match(/[0-9a-f]{16}/g).map((x) => [x.slice(0, 8), x.slice(8)]));
const EN_NOW = new Set(Object.keys(SEEDS).flatMap((id) => spots(id).map((r) => hashOf(r[1])))), enAt = (id, spot) => spot === "title" ? SEEDS[id].title : SEEDS[id].steps[spot[0]][spot[2]];
const belongs = (map, rows) => { assert.deepEqual([...map.keys()].sort(), rows.map((r) => hashOf(r[2])).sort(), "app.js und die Liste hier nennen dieselben Texte"); for (const [id, spot, text] of rows) { const src = map.get(hashOf(text)); assert.ok(src === hashOf(enAt(id, spot)) || !EN_NOW.has(src), id + " " + spot + ": gehört zu einem anderen Schritt"); } };
const put = (p, spot, text) => { if (spot === "title") p.name = text; else p.tasks[spot[0]][{ t: "content", n: "description", i: "instructions" }[spot[2]]] = text; };
test("ein brett von früher: ein alter englischer wortlaut der plattform ist nicht der einer person, auch wo schon jemand abgehakt hat", async () => {
  const was = pairs("WAS"); belongs(was, OLD); assert.equal(was.size, 34); for (const [id, spot, text] of OLD) assert.notEqual(enAt(id, spot), text, id + " " + spot + " heisst heute wieder so");
  // Jeder frühere Wortlaut in einer eigenen Checkliste, einmal unberührt, einmal mit einem Häkchen an seinem Schritt; alle auf einem Brett.
  const mine = {}; for (const [id, spot, text] of OLD.filter((r) => was.get(hashOf(r[2])) === hashOf(enAt(r[0], r[1])))) for (const done of [-1, spot === "title" ? 1 : Number(spot[0])]) {
    const p = { id: `${id} ${spot} ${done < 0 ? "unberührt" : "abgehakt"} ${text}`, name: SEEDS[id].title, seed: id, created_at: "2026-12-05T10:00:00.000Z", tasks: [...SEEDS[id].steps].map((x, i) => ({ id: "t" + i, content: x.t, description: x.n || "", instructions: x.i || "", priority: 1, section_id: "pending", order: i })) };
    put(p, spot, text); if (done >= 0) Object.assign(p.tasks[done], { checked: true, section_id: "done" }); mine[p.id] = { p, done }; }
  assert.ok(Object.keys(mine).length > 40); const raw = JSON.stringify({ projects: Object.fromEntries(Object.entries(mine).map(([k, x]) => [k, x.p])) });
  for (const l of ["en", "de"]) { const b = sameBrowser({ [BOARD]: raw, "entrosana-proposed:v2": "1" }); await visit(b, l); const now = board(b).projects;
    for (const [key, { p, done }] of Object.entries(mine)) { assert.deepEqual(texts(now[key]), want(p.seed, l), l + ": " + key); assert.deepEqual(now[key].tasks.map((x) => !!x.checked), p.tasks.map((_, i) => i === done)); assert.equal(!!now[key].sum, done < 0, key); } }
});

// Dasselbe auf Deutsch: die Texte, die am 2026-12-28 einen Tag lang mit «Sie» an diesen Stellen standen (SIE in app.js); seither sagt die Plattform «du». Zuvorderst die zwei,
// die sich änderten, als Spanisch dazukam.
const THEN = [
  ["hub/004","0.n","Die Vorlage ist Englisch; Deutsch gibt es schon, Spanisch ist in Vorbereitung."],
  ["hub/006","5.i","Name, E-Mail-Adresse, Organisation, worum es geht, und dein Text aus den Schritten oben. Telefonisch: 077 529 73 01."],
  ["hub/004","0.i","Senden Sie eine Anfrage auf entrosana.app/request, wählen Sie «Etwas anderes» und nennen Sie die Sprache. Wenn zwei Personen dieselben Seiten übersetzen, wird die Arbeit doppelt gemacht."],
  ["hub/004","1.i","Das Team schickt sie Ihnen als Antwort auf Ihre Anfrage. Schreiben Sie nur in die Spalte «translation»; alles andere bleibt, wie es ist."],
  ["hub/004","2.i","Zur Tabelle gehört das Glossar mit den deutschen und den spanischen Wörtern. Legen Sie die Anrede einmal fest (förmlich oder vertraut), und sagen Sie dem Team, welche Sie gewählt haben."],
  ["hub/004","3.i","Lassen Sie Platzhalter wie {name} und Auszeichnungen wie <b> genau so, wie sie sind. Ist ein Text länger als erlaubt, kürzen Sie den Inhalt, nicht die Wörter."],
  ["hub/004","4.i","Übersetzen Sie auch die Überschriften, aber lassen Sie jede an ihrem Platz: Aus ihnen entsteht die Zeile «Auf dieser Seite». API-Aufrufe und Feldnamen bleiben englisch."],
  ["hub/004","6.i","Das Team baut eine Testversion mit Ihrer Sprache und schickt Ihnen den Link. Live geht die Sprache, sobald Sie sie geprüft haben. Fragen über entrosana.app/request."],
  ["hub/004","6.n","Antworten Sie auf die Mail des Teams, mit der ausgefüllten Tabelle im Anhang."],
  ["hub/005","0.i","Schreiben Sie in ein paar Sätzen auf, was geschah, wer dabei war und was die Lernenden selbst gemacht haben. Ein Modul wächst aus der Praxis, nicht aus einem leeren Blatt."],
  ["hub/005","0.n","Etwas, das Sie mit einer Gruppe durchgeführt haben oder durchführen möchten."],
  ["hub/005","1.i","Öffnen Sie auf entrosana.app die Seite «Module». Gibt es dort ein ähnliches Modul, machen Sie mit, statt ein zweites zu beginnen: Senden Sie eine Anfrage, und wählen Sie «An einem Modul mitarbeiten»."],
  ["hub/005","1.n","Vielleicht gibt es schon ein Modul, das Ihrem nahe kommt."],
  ["hub/005","3.i","Beschreiben Sie, was die Lernenden tun, für welches Alter das Modul ist, wie lange es dauert und was es braucht. Eine Lehrperson, die Sie nie getroffen hat, sollte es anhand Ihres Textes durchführen können."],
  ["hub/005","4.i","Im Vorschlag verlinken Sie die Dateien, statt sie anzuhängen. Ablegen können Sie sie auf Ihrer Kontoseite unter «Dokumente»; was Sie dort öffentlich stellen, kann öffnen, wer den Link hat. Nichts Persönliches über Kinder, keine Gesichter von Schülerinnen und Schülern."],
  ["hub/005","5.i","Was die Person Sie fragen musste, fehlt im Material. Ergänzen Sie es im Text oder in den Dateien."],
  ["hub/005","6.i","Was veröffentlicht wird, steht unter der AGPL-3.0 und unter Ihrem Namen; senden Sie nur, woran Sie die Rechte haben. Auf der Statusseite sehen Sie, wie weit Ihr Vorschlag ist und wie der letzte Entscheid begründet wurde."],
  ["hub/005","7.i","Bewerben Sie sich auf Ihrer Kontoseite. Sobald das Modul veröffentlicht ist, bearbeiten Sie es selbst und können weitere Beitragende hinzufügen."],
  ["hub/005","7.n","Damit Ihr Modul veröffentlicht werden kann, brauchen Sie den Stand «Beitragende/r»."],
  ["hub/005","7.t","Als Beitragende/r bewerben"],
  ["hub/006","0.i","Schreiben Sie so, wie Sie einer Kollegin oder einem Kollegen aus einer anderen Schule schreiben würden. Keine Namen von Kindern."],
  ["hub/006","0.n","Wer Sie sind, wie viele Personen es betrifft und wie es heute läuft."],
  ["hub/006","1.n","Die Veränderung, die Sie nach drei Monaten bemerken würden."],
  ["hub/006","1.t","Sagen, was Sie erreichen möchten"],
  ["hub/006","2.i","Seien Sie konkret: Oft entscheidet das Hindernis, ob die Antwort ein Modul, ein Werkzeug oder eine Dienstleistung ist."],
  ["hub/006","3.i","Diese Möglichkeiten stehen im Anfrageformular. Wenn Sie nicht sicher sind, wählen Sie «Etwas anderes»; das Team ordnet die Anfrage ein."],
  ["hub/006","4.i","Zeigen Sie den Entwurf der Person, die zustimmen muss, bevor Sie ihn senden. Die Antwort geht an die E-Mail-Adresse, die Sie angeben."],
  ["hub/006","4.t","In Ihrer Organisation absprechen"],
  ["hub/006","5.i","Name, E-Mail-Adresse, Organisation, worum es geht, und Ihr Text aus den Schritten oben. Telefonisch: 077 529 73 01."],
  ["modules/000","0.n","Soziales, Natur oder Technik. Oder eine Mischung; sagen Sie dann, welche Teile."],
  ["modules/000","6.n","Über das Formular auf entrosana.app/request. Nennen Sie die Altersgruppe, die Termine und was wir mitbringen sollen."],
  ["modules/000","title","Modul für Ihre Gruppe planen"],
  ["modules/002","2.n","Welche Geräte im Zimmer benutzt werden dürfen und was mit den Daten darauf geschieht. Das klären Sie mit der Person, die für die IT zuständig ist, nicht in der Lektion."],
  ["modules/002","5.n","Über das Formular auf entrosana.app/request. Nennen Sie die Altersgruppe und wie viel Zeit Sie haben. Sie erhalten Material, mit dem Sie die Lektion auch ohne uns wiederholen können."],
  ["tools/000","0.n","In Ihren eigenen Worten, so, wie Sie es einer neuen Person im Team erklären würden."],
  ["tools/000","0.t","Den Ablauf beschreiben, den Sie abgeben möchten"],
  ["tools/000","5.n","Eine Person in Ihrer Organisation und eine Stellvertretung. Eine Routineaufgabe, für die niemand zuständig ist, landet wieder dort, wo sie herkam."],
  ["tools/000","6.n","Schreiben Sie uns über das Formular auf entrosana.app/request, welche Schritte erledigt sind und wo Sie nicht weiterkommen. Was wir antworten, entscheidet ein Mensch. Diese Checkliste bleibt in Ihrem Browser; wir sehen sie nicht."],
  ["tools/000","6.t","entrosana sagen, wo Sie stehen"],
  ["tools/001","5.n","Eine Anlaufstelle in Ihrer Organisation, direkt auf der Lohnabrechnung genannt."],
  ["tools/002","0.t","Festhalten, wozu Sie schon neigen"],
  ["tools/002","1.n","Bevor Sie die Antwort lesen."],
  ["tools/002","1.t","Aufschreiben, was Sie umstimmen würde"],
  ["tools/002","3.n","Eine Person aus Ihrer Organisation, die am Entscheid nicht beteiligt war, oder entrosana, über das Formular auf entrosana.app/request."],
  ["tools/002","5.n","Auch die Teile, denen Sie nicht gefolgt sind."],
];
// Und die neun, die bis zum 2026-12-30 einen Strichpunkt zwischen zwei Sätzen hatten; seither steht dort ein Komma oder ein Punkt.
const SEMI = [
  ["hub/004","0.n","Die Vorlage ist Englisch; Deutsch und Spanisch gibt es schon."],
  ["hub/004","1.i","Das Team schickt sie dir als Antwort auf deine Anfrage. Schreib nur in die Spalte «translation»; alles andere bleibt, wie es ist."],
  ["hub/005","2.n","Natur, Soziales oder Technik; «Anderes», wenn nichts davon passt."],
  ["hub/005","4.i","Im Vorschlag verlinkst du die Dateien, statt sie anzuhängen. Ablegen kannst du sie auf deiner Kontoseite unter «Dokumente»; was du dort öffentlich stellst, kann öffnen, wer den Link hat. Nichts Persönliches über Kinder, keine Gesichter von Lernenden."],
  ["hub/005","6.i","Was veröffentlicht wird, steht unter der AGPL-3.0 und unter deinem Namen; sende nur, woran du die Rechte hast. Auf der Statusseite siehst du, wie weit dein Vorschlag ist und wie der letzte Entscheid begründet wurde."],
  ["hub/005","6.n","Auf entrosana.app/contribute/submit; der Text gehört ins Feld «Vorschlag»."],
  ["hub/006","3.i","Diese Möglichkeiten stehen im Anfrageformular. Wenn du nicht sicher bist, wähle «Etwas anderes»; das Team ordnet die Anfrage ein."],
  ["modules/000","0.n","Soziales, Natur oder Technik. Oder eine Mischung; sag dann, welche Teile."],
  ["tools/000","6.n","Schreib uns über das Formular auf entrosana.app/request, welche Schritte erledigt sind und wo du nicht weiterkommst. Was wir antworten, entscheidet ein Mensch. Diese Checkliste bleibt in deinem Browser; wir sehen sie nicht."],
];
test("die checklisten von gestern, mit «Sie» und mit strichpunkten: was app.js davon kennt, steht hier im wortlaut, und keiner davon steht heute noch da", () => {
  const sie = pairs("SIE"), all = THEN.concat(SEMI); belongs(sie, all); assert.equal(sie.size, 54);
  for (const [id, spot, text] of all) assert.notEqual(DE[at(id, spot)].text, text, id + " " + spot + " heisst heute wieder so");
});
// Das Wörterbuch von gestern (von zwei Texten zur selben Stelle gilt der spätere in der Liste), und ein Brett, wie es die Fassung davor auf Deutsch anlegte: ohne Kürzel.
const at = (id, spot) => "seed." + id.replace("/", ".") + (spot === "title" ? ".title" : ".steps." + spot), bookOf = (rows) => ({ ...DE, ...Object.fromEntries(rows.map(([id, spot, text]) => [at(id, spot), { ...DE[at(id, spot)], text }])) }), YESTERDAY = bookOf(SEMI.concat(THEN));
const ALL = [...new Set([...THREE, ...THEN.map((r) => r[0])])], then = (id, book = YESTERDAY) => want(id, "de").map((text, i) => { const k = i ? Math.floor((i - 1) / 3) + "." + "tni"[(i - 1) % 3] : "title", v = book[at(id, k)]; return v ? v.text : text; });
const yesterday = (deed = () => {}, book = YESTERDAY) => { const b = sameBrowser({ "entrosana-proposed:v2": "1" }), projects = {};
  for (const id of ALL) { const t = then(id, book), p = projects[id] = { id, name: t[0], seed: id, created_at: "2026-12-28T07:00:00.000Z", tasks: SEEDS[id].steps.map((x, i) => ({ id: "t" + i, content: t[1 + 3 * i], description: t[2 + 3 * i], instructions: t[3 + 3 * i], priority: 1, section_id: "pending", parent_id: null, order: i, labels: [], due: null, checked: false, completed_at: null })) }; deed(p); }
  b.storage[BOARD] = JSON.stringify({ projects }); return b; };
// Die erste Seite nach der Umstellung. Kommt das heutige Wörterbuch gleich, gilt es schon auf ihr; bleibt es länger als eine Sekunde aus (slow), zeigt sie noch das von gestern, und das
// heutige ist für die nächste (i18n.js, 2026-12-30).
const firstPage = async (b, l, slow = false, held = YESTERDAY) => { let come = () => {}; const p = await visit(b, l, { hosts: ["projects"], held, api: { "GET /assets/i18n/de.json": () => (slow ? new Promise((ok) => { come = () => ok([200, DE]); }) : [200, DE]) }, clock: true }); await p.settle(); await p.advance(1100); come(); await p.settle(); await p.advance(900); if (l === "de") assert.deepEqual(JSON.parse(b.storage[BOOK]), { v: "v1", d: DE }); return p; };
test("eine unberührte checkliste von gestern: auf der ersten deutschen seite steht sie mit «du», bei langsamem netz noch wie gestern und erst auf der nächsten mit «du», und auf englischen seiten englisch", async () => {
  assert.equal(ALL.length, 8); assert.ok(ALL.every((id) => then(id).join() !== want(id, "de").join()), "in jeder ist etwas neu");
  let b = yesterday(); await firstPage(b, "de"); for (const id of ALL) { assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id + ", erste Seite"); assert.ok(board(b).projects[id].sum, id); }
  b = yesterday(); await firstPage(b, "de", true); for (const id of ALL) { assert.deepEqual(texts(board(b).projects[id]), then(id), id + ", erste Seite, langsam"); assert.ok(board(b).projects[id].sum, id); }
  await visit(b, "de"); for (const id of ALL) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id + ", nächste Seite"); await visit(b, "en"); for (const id of ALL) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id);
  b = yesterday(); await firstPage(b, "en"); for (const id of ALL) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id + ", erste Seite englisch");
  // War die erste Seite eine ohne Checklisten (/start, ein öffentliches Profil), ist das Wörterbuch von gestern schon weg, bevor jemand sie ansieht.
  for (const l of ["de", "en"]) { b = yesterday(); await visit(b, l); for (const id of ALL) { assert.deepEqual(texts(board(b).projects[id]), want(id, l), id + ", das Wörterbuch ist schon das heutige, " + l); assert.ok(board(b).projects[id].sum, id + ": als Ganzes unsere, sie folgt auch einem neuen Schritt"); } }
});
test("die zwei sätze, die sich mit spanisch änderten (stand der sprachen, telefonnummer): eine liste mit dem wortlaut davor folgt der seite, unberührt als ganzes, in gebrauch text um text", async () => {
  const rows = THEN.slice(0, 2), ids = rows.map((r) => r[0]); assert.deepEqual(rows.map((r) => /in Vorbereitung|: 077 /.test(r[2])), [true, true]);
  for (const l of ["de", "en"]) for (const used of [false, true]) { const b = yesterday((p) => { if (used) Object.assign(p.tasks[1], { checked: true, section_id: "done" }); }, bookOf(SEMI.concat(rows))); for (const [id, , text] of rows) assert.ok(texts(board(b).projects[id]).includes(text));
    await visit(b, l); for (const id of ids) { const p = board(b).projects[id]; assert.deepEqual(texts(p), want(id, l), `${id}, ${l}, ${used}`); assert.deepEqual([!!p.sum, p.tasks[1].checked], [!used, used], id); } }
});
test("eine checkliste von gestern in gebrauch: ein häkchen, der gelöschte letzte schritt, ein umgeschriebener, zwei vertauschte bleiben, und unsere texte stehen mit «du» da oder englisch", async () => {
  const SWAP = (p) => { const [a, c] = [0, 1].map((i) => p.tasks[i].content); p.tasks[0].content = c; p.tasks[1].content = a; }, NOTES = (p) => { const n = p.tasks.map((x, i) => i).filter((i) => THEN.some((r) => r[0] === p.seed && r[1] === i + ".i")).slice(0, 2); if (n.length < 2) return SWAP(p); const [a, c] = n.map((i) => p.tasks[i].instructions); p.tasks[n[0]].instructions = c; p.tasks[n[1]].instructions = a; };
  const DEEDS = { "zwei Titel vertauscht": SWAP, "zwei Anleitungen vertauscht, beide von gestern": NOTES, "ein Häkchen": (p) => Object.assign(p.tasks[1], { checked: true, section_id: "done", completed_at: "2026-12-28T08:00:00.000Z" }), "der letzte Schritt gelöscht": (p) => { p.tasks.pop(); }, "ein Schritt umgeschrieben": (p) => { p.tasks[0].content += " (Klasse 5b)"; }, "ein Schritt gelöscht, der heute anders heisst": (p) => { p.tasks.splice(0, 1); } };
  const first = board(yesterday()).projects; const slowly = (b, l) => firstPage(b, l, true); for (const early of [slowly, firstPage, visit]) for (const start of ["de", "en"]) {
    const b = yesterday(), mine = {}; for (const [what, deed] of Object.entries(DEEDS)) for (const id of ALL) { const p = structuredClone(first[id]); p.id = id + ", " + what; deed(p); mine[p.id] = p; } b.storage[BOARD] = JSON.stringify({ projects: mine });
    const all = (l) => { const now = board(b).projects; for (const [key, p] of Object.entries(mine)) assert.deepEqual(plain(now[key]), l ? should(p, first[p.seed], p.seed, l) : plain(p), `${key}, ${l || "erste Seite"}`); };
    await early(b, start); all(start === "de" && early === slowly ? null : start); for (const l of ["en", "de"]) { await visit(b, l); all(l); } }
  // Steht an der Checkliste, welche Texte von uns sind, zählt nur das: wer einen Schritt von Hand wieder mit «Sie» schreibt, behält ihn. Und ein Satz von gestern in einer
  // englischen Checkliste, an der es noch nicht steht, ist nicht von uns: alle Texte in einer Sprache.
  for (const from of ["de", "en"]) { const b = sameBrowser(); await visit(b, from); const s = board(b), mine = {}, was = structuredClone(s.projects);
    for (const [id, spot, text] of THEN.concat(SEMI).filter((r) => THREE.includes(r[0]) && r[1] !== "title")) { const p = structuredClone(was[id]); if (from === "en") AGES["von vorher"](p); put(p, spot, text); p.id = id + " " + spot; mine[p.id] = { p, text }; s.projects[p.id] = p; } b.storage[BOARD] = JSON.stringify(s);
    for (const l of ["de", "en"]) { await visit(b, l); const now = board(b).projects; for (const [key, { p, text }] of Object.entries(mine)) { assert.deepEqual(plain(now[key]), should(p, was[p.seed], p.seed, l), `${key}, ${from} → ${l}`); assert.ok(texts(now[key]).includes(text)); } } }
});

test("die neun schritte, die bis zum 2026-12-30 einen strichpunkt hatten: jede checkliste mit dem wortlaut davor folgt, unberührt als ganzes, in gebrauch text um text, gleich aus welcher zeit sie ist", async () => {
  const ids = [...new Set(SEMI.map((r) => r[0]))]; assert.equal(ids.length, 5);
  // Mit beiden Angaben kommt sie von der Fassung davor; ohne ours aus den anderthalb Tagen mit «du», als zwei weitere Sätze noch anders lauteten.
  for (const [age, forget] of Object.entries(AGES)) for (const used of [false, true]) { const book = bookOf(age === "von heute" ? SEMI : SEMI.concat(THEN.slice(0, 2)));
    const start = async () => { const b = yesterday(() => {}, book); await visit(b, "de", { today: book, hosts: [] }); const s = board(b), first = structuredClone(s.projects); for (const id of ids) { const p = s.projects[id]; assert.deepEqual(texts(p), then(id, book), id); assert.ok(p.sum && p.ours, id);
      if (used) { Object.assign(p.tasks[2], { checked: true, section_id: "done", completed_at: "2026-12-30T08:00:00.000Z" }); p.tasks[1].instructions += "\nZuerst Olga fragen; sie weiss es."; } forget(p); } b.storage[BOARD] = JSON.stringify(s); return [b, first, s.projects]; };
    const all = (b, first, mine, l, what) => { for (const id of ids) { const p = board(b).projects[id]; assert.deepEqual(plain(p), l ? should(mine[id], first[id], id, l) : plain(mine[id]), `${id}, ${age}, ${used ? "in Gebrauch" : "unberührt"}, ${what}`); if (l && !used) assert.deepEqual([texts(p), !!p.sum], [want(id, l), true]); if (l && used) assert.ok(texts(p)[6].endsWith("fragen; sie weiss es."), "was jemand selbst schrieb, behält den Strichpunkt"); } };
    for (const l of ["de", "en"]) { let [b, first, mine] = await start(); await firstPage(b, l, false, book); all(b, first, mine, l, l + ", erste Seite"); [b, first, mine] = await start(); await visit(b, l); all(b, first, mine, l, l + ", das Wörterbuch ist schon das heutige"); await visit(b, "en"); all(b, first, mine, "en", l + ", dann englisch"); await visit(b, "de"); all(b, first, mine, "de", l + ", dann wieder deutsch"); }
    const [b, first, mine] = await start(); await firstPage(b, "de", true, book); all(b, first, mine, null, "erste Seite, langsam"); await visit(b, "de"); all(b, first, mine, "de", "nächste Seite"); }
});

test("ohne wörterbuch, bei vollem speicher und bei unlesbarem bleibt alles, wie es ist, und die seite steht", async () => {
  const b = sameBrowser(); await visit(b, "de"); const before = b.storage[BOARD];
  await visit(b, "de", { book: false, globals: { fetch: () => new Promise(() => {}) } }); assert.equal(b.storage[BOARD], before, "deutsche Seite, das Wörterbuch kommt nicht"); await visit(b, "en", { book: false }); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), "englische Seite ohne gemerktes Deutsch: das Kürzel genügt");
  // Eine deutsche Seite, deren Wörterbuch nicht kommt, rührt keine an, gleich aus welcher Zeit und ob jemand mit ihr arbeitet; auch nicht, wenn ein Text darin noch englisch ist.
  for (const used of [false, true]) for (const from of Object.values(AGES)) for (const mixed of [false, true]) { const s = JSON.parse(before); for (const p of Object.values(s.projects)) { if (used) Object.assign(p.tasks[1], { checked: true, section_id: "done" }); if (mixed) p.tasks[2].description = SEEDS[p.seed].steps[2].n; from(p); } b.storage[BOARD] = JSON.stringify(s);
    const p = await visit(b, "de", { book: false, clock: true, globals: { fetch: () => new Promise(() => {}) } }); await p.advance(3000); await p.settle(); assert.ok(p.withText(new RegExp("^" + want("hub/006", "de")[0] + "$"), "span").length, "die Seite hat ohne es weitergemacht, die Leiste ist gezeichnet"); assert.equal(b.storage[BOARD], JSON.stringify(s)); }
  // In Gebrauch ebenso: es steht da, welche Texte von uns sind. Und ohne beide Angaben und ohne Wörterbuch bleibt sie, wie sie ist, bis eines da ist.
  for (const used of [false, true]) for (const [age, from] of Object.entries(AGES)) { const s = JSON.parse(before), first = structuredClone(s.projects); for (const p of Object.values(s.projects)) { if (used) Object.assign(p.tasks[1], { checked: true, section_id: "done" }); from(p); } b.storage[BOARD] = JSON.stringify(s); await visit(b, "en", { book: false }); const known = age === "von heute" || (age === "von gestern" && !used);
    if (!known) assert.equal(b.storage[BOARD], JSON.stringify(s), age); else for (const id of THREE) assert.deepEqual(plain(board(b).projects[id]), should(s.projects[id], first[id], id, "en"), age);
    await visit(b, "de"); await visit(b, "en"); for (const id of THREE) { assert.deepEqual(plain(board(b).projects[id]), should(s.projects[id], first[id], id, "en"), age + ", mit Wörterbuch"); if (!used) assert.ok(board(b).projects[id].sum, age + ": wieder als Ganzes unsere"); } }
  b.storage[BOARD] = before;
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

test("die kopie, die «Open the checklist» anlegt, wechselt mit, auch mit einem häkchen", async () => {
  for (const id of ["tools/000", "hub/004"]) {   // die zweite hat Anleitungen; ihre Kopie nicht
  const copy = (steps) => ({ id, seed: id, title: SEEDS[id].title, opened: "2026-12-28T03:00:00.000Z", view_style: "list", sort: "manual", show_completed: true, sections: [], steps });
  const step = (s, i) => ({ id: "t" + i, content: s.t, description: s.n || "", priority: 1, due: null, labels: [], parent_id: null, section_id: null, child_order: i, checked: false, added_at: "2026-12-28T03:00:00.000Z", completed_at: null, instructions: "", note: "" });
  const b = sameBrowser({ [HUB]: JSON.stringify({ created: "2026-12-28T03:00:00.000Z", projects: { [id]: copy(SEEDS[id].steps.map(step)) }, records: [] }) }); await visit(b, "de", { hosts: [] });
  const p = JSON.parse(b.storage[HUB]).projects[id]; assert.equal(p.title, german(id, "title", SEEDS[id].title)); assert.deepEqual(p.steps.map((s) => s.content), [...SEEDS[id].steps].map((s, i) => german(id, "steps." + i + ".t", s.t))); assert.ok(p.steps.every((s) => !s.instructions), "die Kopie hat keine Anleitungen");
  const steps = SEEDS[id].steps.map(step); steps[1].checked = true; const c = sameBrowser({ [HUB]: JSON.stringify({ created: "x", projects: { [id]: copy(steps) }, records: [] }) });
  for (const l of ["de", "en"]) { await visit(c, l, { hosts: [] }); const q = JSON.parse(c.storage[HUB]).projects[id]; assert.deepEqual([q.title, ...q.steps.flatMap((s) => [s.content, s.description, s.instructions])], want(id, l).map((x, i) => (i && i % 3 === 0 ? "" : x)), id + " " + l); assert.deepEqual(q.steps.map((s) => s.checked), q.steps.map((_, i) => i === 1)); }
  }
});

test("auf dem brett geöffnet ist noch nicht berührt: ein vorschlag und eine checkliste aus «Open the checklist» wechseln; nach einem häkchen auf dem brett auch, und es bleibt", async () => {
  const b = sameBrowser(); await visit(b, "en"); for (const id of ["hub/004", "tools/000"]) await open(b, "en", "?p=" + encodeURIComponent(id));
  assert.equal(board(b).active, "tools/000"); assert.deepEqual(texts(board(b).projects["tools/000"]), want("tools/000", "en"));
  let p = await open(b, "de", ""); for (const id of ["hub/004", "tools/000"]) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  // Der Titel einer Karte ist ein Feld, die Erklärung Text.
  assert.ok(p.all((n) => n.value === want("tools/000", "de")[1]).length, "der Titel auf dem Brett"); assert.ok(p.text().includes(want("tools/000", "de")[2]), "die Erklärung"); assert.ok(!p.text().includes(SEEDS["tools/000"].steps[0].n));
  await open(b, "en", ""); for (const id of ["hub/004", "tools/000"]) assert.deepEqual(texts(board(b).projects[id]), want(id, "en"), id);
  // Direkt auf Deutsch geöffnet, nachdem die Kopie auf Englisch entstand; und mit einem Häkchen, das auf dem Brett gesetzt wurde.
  p = await open(b, "en", ""); const tick = p.all((n) => n.tag === "button" && /check|tick|box/.test(n.className) && n.closest("[data-id]"))[0]; assert.ok(tick, "ein Knopf zum Abhaken"); tick.click(); await p.settle(); await p.advance(2000);
  const mine = board(b).projects["tools/000"].tasks.map((x) => [x.id, x.checked, x.section_id, x.completed_at]); assert.equal(mine.filter((x) => x[1]).length, 1);
  await open(b, "de", ""); for (const id of ["hub/004", "tools/000"]) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id); assert.deepEqual(board(b).projects["tools/000"].tasks.map((x) => [x.id, x.checked, x.section_id, x.completed_at]), mine);
});

// ---------------------------------------------------------------- Zweite Durchsicht am Stand 1e03fd3 (2026-12-28)
test("in jedem wörterbuch gehört eine übersetzung innerhalb einer checkliste zu einem einzigen englischen text: sonst stünde nach dem wechsel zurück der falsche da", () => {
  let seen = 0; for (const f of readdirSync(join(ROOT, "assets", "i18n")).filter((n) => /^[a-z]{2}\.json$/.test(n) && n !== "en.json")) { const D = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", f), "utf8"));
    for (const id of Object.keys(SEEDS)) { const of = new Map(); for (const [at, en] of spots(id)) { const v = D["seed." + id.replace("/", ".") + "." + at]; if (!en || !v) continue; const text = v.text || v; seen++; assert.ok(!of.has(text) || of.get(text) === en, `${f}, ${id}, ${at}: «${text}» steht für «${of.get(text)}» und für «${en}»`); of.set(text, en); } } }
  assert.ok(seen > 100, "keine Übersetzungen gefunden: " + seen);
});

test("ein schritt, der umgeschrieben wörtlich wie unserer in der anderen sprache heisst, bleibt, wie die person ihn schrieb; die anderen texte folgen der seite", async () => {
  const id = "hub/006", set = (p, i, text) => { if (!i) p.name = text; else p.tasks[Math.floor((i - 1) / 3)][FIELDS[(i - 1) % 3]] = text; }; let tried = 0;
  for (const [from, to] of [["en", "de"], ["de", "en"]]) { const b = sameBrowser(); await visit(b, from); const s = board(b), first = structuredClone(s.projects[id]), mine = {};
    for (const [age, forget] of Object.entries(AGES)) for (const i of want(id, "en").keys()) { const text = want(id, to)[i]; if (text === want(id, from)[i]) continue;   // gleich in beiden, etwa leer: nichts umgeschrieben
      const p = structuredClone(first); p.id = `${age}, ${from}, umgeschrieben zu «${text}»`; set(p, i, text); forget(p); s.projects[p.id] = p; mine[p.id] = [i, text]; tried++; }
    b.storage[BOARD] = JSON.stringify(s); for (const l of [from, to, from]) { await visit(b, l, { hosts: [] }); const now = board(b).projects; assert.deepEqual(texts(now[id]), want(id, l), "die daneben wechselt weiter");
      for (const [key, [i, text]] of Object.entries(mine)) { const both = want(id, l); both[i] = text; assert.deepEqual(texts(now[key]), both, key + ", dann eine Seite auf " + l); } } }
  assert.ok(tried > 60, "zu wenige Stellen, an denen sich die Sprachen unterscheiden: " + tried);
});

// Ein Wörterbuch, das erst kommt, wenn der Test es will; bis dahin wartet die Seite; was Skripte zeichnen, steht nach drei Sekunden englisch da.
const late = () => { let come; const answer = new Promise((ok) => { come = () => ok([200, DE]); }); return { come, rest: { book: false, clock: true, api: { "GET /assets/i18n/de.json": () => answer } } }; };

test("record trail: was ein anderer reiter schreibt, solange das wörterbuch unterwegs ist, bleibt; vor und nach der wartezeit", async () => {
  const id = "tools/000", LATER = new Date(Date.now() + 30 * 86400e3).toISOString(), sealed = () => ({ crypto: sealing().crypto, TextEncoder });
  const step = (s, i) => ({ id: "t" + i, content: s.t, description: s.n || "", priority: 1, due: null, labels: [], parent_id: null, section_id: null, child_order: i, checked: false, added_at: "2026-12-28T03:00:00.000Z", completed_at: null, instructions: "", note: "" });
  for (const wait of [0, 3500]) {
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
  const b = sameBrowser(); await visit(b, "en"); let book = late(), p = await visit(b, "de", book.rest); await p.advance(3100);
  const named = (q, l) => THREE.every((id) => q.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, l)[0]).length === 1);
  assert.ok(named(p, "en"), "nach drei Sekunden steht die Leiste englisch da"); book.come(); await p.settle(); assert.ok(named(p, "de"), "die Leiste folgt"); for (const id of THREE) assert.deepEqual(texts(board(b).projects[id]), want(id, "de"), id);
  const c = sameBrowser(); await visit(c, "en"); await open(c, "en", "?p=hub%2F006"); book = late(); p = await open(c, "de", "", book.rest); await p.advance(3100); assert.deepEqual(shown(p), steps("hub/006", "en"));
  book.come(); await p.settle(); assert.deepEqual(shown(p), steps("hub/006", "de"), "das Brett folgt"); assert.ok(named(p, "de"));
  ticks(p)[0].click(); await p.settle(); await p.advance(2000); assert.deepEqual(texts(board(c).projects["hub/006"]), want("hub/006", "de")); assert.equal(board(c).projects["hub/006"].tasks.filter((x) => x.checked).length, 1);
});

// Dritte Durchsicht (2026-12-28): die Leiste wurde deutsch, die Karten daneben blieben bis zum nächsten Laden englisch.
test("kommt das wörterbuch erst nach der wartezeit, folgen auch arbeitsplatz, übersicht, checklisten zum öffnen und record trail; der fokus bleibt auf seinem knopf", async () => {
  const w = (key) => DE[key].text, html = readFileSync(join(ROOT, "index.html"), "utf8"), says = (p, id) => p.all((n) => n.getAttribute("id") === id)[0].textContent, go = (p, words) => p.all((n) => n.tag === "a" && words.includes(n.textContent));
  const add = (body, make) => { for (const id of ["greeting-resume", "lede-resume-one", "lede-resume-many", "lede-resume", "greeting-suggest", "lede-suggest"]) { const m = html.match(new RegExp('<(\\w+)[^>]*id="' + id + '"[^>]*>([^<]*)<')), key = (m[0].match(/data-i18n="([^"]+)"/) || [])[1], n = make(m[1], { id, ...(key ? { "data-i18n": key } : {}) }); n.textContent = m[2]; body.appendChild(n); } };
  const slow = async (b, rest) => { const book = late(), p = await visit(b, "de", { ...book.rest, ...rest }); await p.advance(3100); return [p, async () => { book.come(); await p.settle(); }]; };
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

test("zwei reiter in zwei sprachen: jeder zeigt unsere texte in seiner, keiner schreibt den anderen um, und ein häkchen gilt in beiden demselben schritt", async () => {
  const b = sameBrowser(); await visit(b, "en"); const one = await open(b, "en", "?p=hub%2F006"), two = await open(b, "de", ""); await one.settle(); await two.settle();
  assert.deepEqual(shown(one), steps("hub/006", "en"), "der englische Reiter bleibt englisch"); assert.deepEqual(shown(two), steps("hub/006", "de"));
  const quiet = b.storage[BOARD]; for (let i = 0; i < 5; i++) { await one.settle(); await two.settle(); await one.advance(6000); await two.advance(6000); } assert.equal(b.storage[BOARD], quiet, "die Reiter schreiben einander um");
  ticks(one)[0].click(); await one.settle(); await one.advance(2000); await two.settle();
  assert.deepEqual(texts(board(b).projects["hub/006"]), want("hub/006", "en")); assert.equal(board(b).projects["hub/006"].tasks.filter((x) => x.checked).length, 1);
  const done = board(b).projects["hub/006"].tasks.findIndex((x) => x.checked); assert.deepEqual(shown(two).sort(), steps("hub/006", "de").sort(), "auch in Gebrauch steht sie auf der deutschen Seite deutsch");
  assert.deepEqual(shown(two).filter((_, i) => ticks(two)[i].getAttribute("aria-label") === DE["project.task.markNotDone"].text), [steps("hub/006", "de")[done]], "abgehakt ist dort derselbe Schritt");
  const still = b.storage[BOARD]; for (let i = 0; i < 5; i++) { await one.settle(); await two.settle(); await one.advance(6000); await two.advance(6000); } assert.equal(b.storage[BOARD], still, "auch danach schreiben die Reiter einander nicht um"); for (const id of ["hub/004", "hub/005"]) assert.ok(two.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, "de")[0]).length, "die unberührten daneben stehen dort deutsch: " + id);
});

test("zwei reiter in zwei sprachen: was der andere umschrieb, bevor dieser es hörte, bleibt neben dem häkchen von hier", async () => {
  const b = sameBrowser(); await visit(b, "en"); const one = await open(b, "en", "?p=hub%2F006"); await open(b, "de", ""); await one.settle();
  // Direkt in den Speicher, ohne Meldung: der englische Reiter weiss noch nichts davon.
  const s = board(b), p = s.projects["hub/006"]; assert.deepEqual(texts(p), want("hub/006", "de")); p.tasks[2].content = "Meine Karte"; b.storage[BOARD] = JSON.stringify(s);
  ticks(one)[0].click(); await one.settle(); await one.advance(2000); const now = board(b).projects["hub/006"], both = want("hub/006", "en"); both[1 + 3 * 2] = "Meine Karte";
  assert.deepEqual(texts(now), both, "das Umgeschriebene von dort und das Häkchen von hier, und unsere Texte in der Sprache dieses Reiters"); assert.deepEqual(now.tasks.map((x) => x.checked), now.tasks.map((_, i) => i === 0));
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
  p.all((n) => n.tag === "button" && n.textContent.includes(name))[0].click(); await p.settle(); const copy = JSON.parse(b.storage[HUB]).projects["tools/000"]; assert.equal(copy.title, name); assert.match(copy.sum, /^[0-9a-f]{8}$/); assert.equal(copy.ours[hashOf(name)], hashOf(SEEDS["tools/000"].title));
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
  breadAsk: [["Bring bread", "Enough for all.", "Ask who cannot eat what."], ["Brot mitbringen", "Genug für alle.", "Fragen Sie, wer was nicht isst."]],   // nur die Anleitung ist neu
  cheese: [["Bring cheese", "One kind is enough.", "Ask who eats what."], ["Käse mitbringen", "Eine Sorte genügt.", "Fragen Sie, wer was isst."]] };
const seed = (names) => ({ title: "Plan a picnic", section: "tools", steps: names.map((n) => ({ t: STEP[n][0][0], n: STEP[n][0][1], i: STEP[n][0][2] })) });
// Das Wörterbuch zu einer Fassung. old: Schritte, deren Übersetzung noch zum früheren Englisch gehört, { neuer Name: alter Name }.
const book = (names, old = {}, title = "Ein Picknick planen") => ({ ["seed.tools.900.title"]: { text: title, src: hashOf("Plan a picnic") }, ...Object.fromEntries(names.flatMap((n, i) => ["t", "n", "i"].flatMap((f, k) => { const x = STEP[old[n] || n]; return x[0][k] ? [["seed.tools.900.steps." + i + "." + f, { text: x[1][k], src: hashOf(x[0][k]) }]] : []; }))) });
// Eine Seite mit dieser Fassung statt der Checklisten der Plattform; auf Englisch kennt sie das Wörterbuch, das der Browser sich gemerkt hat.
// held: das Wörterbuch, das der Browser sich vor dieser Fassung gemerkt hat; D kommt erst nach einer Sekunde, also zeigt die Seite noch held, und D ist für die nächste (i18n.js).
const team = (names, old, title, held, D = book(names, old, title)) => async (b, l, kind = visit, ...rest) => {
  const text = "window.__seeds = " + JSON.stringify({ [PICNIC]: seed(names) }) + ";"; b.storage["entrosana-proposed:v2"] = "1"; b.storage["entrosana-app:lang"] = l; b.storage[BOOK] = JSON.stringify(held ? { v: "v0", d: held } : { v: "v1", d: D }); let p = null, come = () => {};
  p = await page({ api: { "GET /assets/i18n/de.json": () => new Promise((ok) => { come = () => ok([200, D]); }) }, script: ["assets/i18n.js", "assets/rail-projects.js", { name: "seeds.js", text }, "assets/app.js", ...(kind === visit ? [] : ["assets/project.js"])], browser: b, hosts: kind === visit ? ["projects"] : ["projects", "main"], path: kind === visit ? "/tools" : "/project", search: rest[0] || "", clock: true,
    globals: { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: (ev) => { if (p) p.fireWindow(ev.type); }, getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "0", paddingBottom: "0" }), Event: class {}, confirm: () => true, scrollY: 0, scrollTo() {} },
    prepare: (body) => { body.parentNode.setAttribute("data-i18n-on", "en,de"); body.parentNode.setAttribute("data-i18n-v", "v1"); } });
  assert.deepEqual(p.errors, []); await p.settle(); await p.advance(1100); come(); await p.settle(); await p.advance(900); assert.deepEqual(JSON.parse(b.storage[BOOK]), held && l === "en" ? { v: "v0", d: held } : { v: "v1", d: D }); return p;   // eine englische Seite holt keines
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
  // In Gebrauch auch, obwohl kein Wörterbuch dieses Browsers den früheren Wortlaut noch kennt.
  for (const l of ["de", "en"]) { const b = await begin("de"), s = board(b); Object.assign(s.projects[PICNIC].tasks[1], { checked: true, section_id: "done" }); b.storage[BOARD] = JSON.stringify(s); for (const n of [l, "en", "de"]) { await better(b, n); assert.deepEqual(texts(picnic(b)), n === "de" ? ["Picknick planen", ...says(ONE, "de").slice(1)] : says(ONE, "en"), n); assert.ok(picnic(b).tasks[1].checked); } }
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

test("das team ändert eine checkliste, mit der schon jemand arbeitet: keine karte kommt dazu oder fällt weg, ein abgehakter schritt heisst nie auf einmal anders, und was jemand schrieb, bleibt", async () => {
  // Abgehakt ist «Bring bread». Was die Fassungen aus ihm machen: noch da (FOUR), weg (LESS), der Titel neu gesagt (TWO), durch einen anderen ersetzt (CHEESE), die Anleitung neu gesagt (ASK).
  const FOUR = ["song", "place", "bread", "tidy"], LESS = ["place", "tidy"], CHEESE = ["place", "cheese", "tidy"], ASK = ["place", "breadAsk", "tidy"], at = (l) => (l === "de" ? 1 : 0), BREAD = (l) => STEP.bread[at(l)];
  const middle = { FOUR: (l) => BREAD(l), LESS: (l, was) => BREAD(was), TWO: (l, was) => [BREAD(was)[0], BREAD(l)[1], BREAD(l)[2]], CHEESE: (l, was) => [BREAD(was)[0], BREAD(was)[1], BREAD(l)[2]], ASK: (l) => STEP.breadAsk[at(l)] }, V = { FOUR, LESS, TWO, CHEESE, ASK };
  for (const first of ["en", "de"]) for (const [name, names] of Object.entries(V)) { const b = await begin(first), s = board(b), p = s.projects[PICNIC], own = { ...p.tasks[0], id: "neu", content: "Ball", description: "", instructions: "", order: 3 };
    Object.assign(p.tasks[1], { checked: true, section_id: "done", completed_at: "2026-12-29T10:00:00.000Z" }); p.tasks[2].description = "Meine Notiz"; p.tasks.push(own); b.storage[BOARD] = JSON.stringify(s); const bare = (q) => q.tasks.map(({ content, description, instructions, ...x }) => x), mine = bare(p), what = `${first}, ${name}`;
    const now = (l, card) => [at(l) ? "Ein Picknick planen" : "Plan a picnic", ...STEP.place[at(l)], ...card, STEP.tidy[at(l)][0], "Meine Notiz", "", "Ball", "", ""], go = team(names);
    for (const l of ["en", "de", "en"]) { await go(b, l); assert.deepEqual(texts(picnic(b)), now(l, middle[name](l, first)), what + " → " + l); assert.deepEqual(bare(picnic(b)), mine, what); }
    for (const l of ["de", "en"]) { await v1(b, l); assert.deepEqual(texts(picnic(b)), now(l, BREAD(l)), what + ", und das Team nimmt es zurück → " + l); assert.deepEqual(bare(picnic(b)), mine, what); } }
  // Dasselbe mit dem, was jemand sonst noch tut: sein Text bleibt, und die Karten bleiben dieselben.
  const DEEDS = { "Schritt": [(p) => { p.tasks[1].content = "Zopf mitbringen"; }, "Zopf mitbringen"], "Anleitung geleert": [(p) => { p.tasks[1].instructions = ""; }, ""], "Name": [(p) => { p.name = "Unser Ausflug"; }, "Unser Ausflug"], "Karte weg": [(p) => { p.tasks.pop(); }],
    "wie unserer in der anderen Sprache": [(p) => { p.tasks[2].content = STEP.tidy[p.name === "Plan a picnic" ? 1 : 0][0]; }, null] };
  for (const first of ["en", "de"]) for (const [what, [deed, text]] of Object.entries(DEEDS)) { const b = await begin(first), s = board(b); deed(s.projects[PICNIC]); b.storage[BOARD] = JSON.stringify(s); const ids = picnic(b).tasks.map((x) => x.id), mine = text === null ? STEP.tidy[first === "en" ? 1 : 0][0] : text;
    for (const go of [v1, v2, v2de, team(FOUR), team(LESS)]) for (const l of ["en", "de"]) { await go(b, l); const p = picnic(b), t = texts(p); assert.deepEqual(p.tasks.map((x) => x.id), ids, first + ", " + what); if (what !== "Karte weg") assert.ok(t.includes(mine), `${first}, ${what}: «${mine}» fehlt in ${t}`); assert.ok(!t.some((x) => STEP.song.flat().includes(x) && x), what); if (what === "Karte weg") assert.ok(!t.some((x) => x && STEP.tidy.flat().includes(x)), "der gelöschte Schritt ist wieder da"); if (what === "Anleitung geleert") assert.equal(p.tasks[1].instructions, ""); } }
});

test("in gebrauch, die ecken: eigener titel über unserer notiz, eine notiz, die das team streicht, zweimal dasselbe englisch, und ein häkchen, das jemand zurücknimmt", async () => {
  const change = async (deed, first = "en") => { const b = await begin(first), s = board(b); deed(s.projects[PICNIC]); b.storage[BOARD] = JSON.stringify(s); return b; }, bread = (b) => FIELDS.map((f) => picnic(b).tasks[1][f]);
  // Der Titel ist von der Person, die Notiz von uns, und das Team sagt sie nicht mehr: sie bleibt, statt die einer anderen Karte zu werden.
  let b = await change((p) => { p.tasks[1].content = "Zopf mitbringen"; }); for (const l of ["de", "en"]) { await team(["place", "cheese", "tidy"])(b, l); assert.deepEqual(bread(b), ["Zopf mitbringen", "Enough for all.", STEP.bread[l === "de" ? 1 : 0][2]]); }
  // Das Team streicht die Notiz eines Schritts, mit dem schon jemand arbeitet: dort bleibt sie stehen.
  STEP.breadBare = [["Bring bread", "", "Ask who eats what."], ["Brot mitbringen", "", "Fragen Sie, wer was isst."]];
  b = await change((p) => { p.tasks[1].priority = 4; }); for (const l of ["de", "en"]) { await team(["place", "breadBare", "tidy"])(b, l); assert.deepEqual(bread(b), [STEP.bread[l === "de" ? 1 : 0][0], "Enough for all.", STEP.bread[l === "de" ? 1 : 0][2]]); }
  // Zweimal dasselbe Englisch, zwei Übersetzungen: jede Karte hat die ihres Schritts.
  STEP.song2 = [["Sing a song", "Optional.", ""], ["Ein Lied singen", "Wer mag.", ""]]; STEP.game = [["Play a game", "Optional.", ""], ["Etwas spielen", "Freiwillig.", ""]]; const both = team(["place", "song2", "game"]), notes = () => picnic(b).tasks.map((x) => x.description);
  b = sameBrowser(); await both(b, "en", open, "?p=" + encodeURIComponent(PICNIC)); { const s = board(b); s.projects[PICNIC].tasks[0].priority = 4; b.storage[BOARD] = JSON.stringify(s); } await both(b, "de"); assert.deepEqual(notes(), ["Schatten hilft.", "Wer mag.", "Freiwillig."]); await both(b, "en"); assert.deepEqual(notes(), ["Shade helps.", "Optional.", "Optional."]);
  // Abgehakt, in der anderen Sprache wieder geöffnet: sie ist wieder unberührt und folgt dem Team auch mit einem neuen Schritt.
  b = await change((p) => { Object.assign(p.tasks[1], { checked: true, section_id: "done", completed_at: "2026-12-29T10:00:00.000Z" }); }); await v1(b, "de"); { const s = board(b); Object.assign(s.projects[PICNIC].tasks[1], { checked: false, section_id: "pending", completed_at: null }); b.storage[BOARD] = JSON.stringify(s); } const FOUR = ["place", "bread", "song", "tidy"]; await team(FOUR)(b, "de"); assert.deepEqual(texts(picnic(b)), says(FOUR, "de"));
  // Eine Seite einer früheren Fassung hat eine unberührte umgestellt und dabei nur sum nachgeführt; ein Text heisst in beiden Sprachen gleich. Danach hat jemand abgehakt.
  STEP.picnic = [["Picnic", "Enjoy it.", ""], ["Picnic", "Geniesst es.", ""]]; const last = team(["place", "picnic"]); b = sameBrowser(); await last(b, "de", open, "?p=" + encodeURIComponent(PICNIC)); const de = picnic(b); await last(b, "en"); { const s = board(b), p = s.projects[PICNIC]; p.ours = de.ours; Object.assign(p.tasks[0], { checked: true, section_id: "done" }); b.storage[BOARD] = JSON.stringify(s); }
  await last(b, "de"); assert.deepEqual(texts(picnic(b)), says(["place", "picnic"], "de")); await last(b, "en"); assert.deepEqual(texts(picnic(b)), says(["place", "picnic"], "en"));
  // Zwei Leerzeichen im Englischen: das Wörterbuch rechnet sein Kürzel ohne sie.
  STEP.wide = [["Bring  bread ", "Enough for all.", ""], ["Brot mitbringen", "Genug für alle.", ""]]; const D = book(["place", "wide"]); D["seed.tools.900.steps.1.t"].src = hashOf("Bring bread"); const wide = team(["place", "wide"], {}, undefined, null, D);
  for (const [age, forget] of Object.entries(AGES)) { b = sameBrowser(); await wide(b, "de", open, "?p=" + encodeURIComponent(PICNIC)); assert.equal(bread(b)[0], "Brot mitbringen"); { const s = board(b); s.projects[PICNIC].tasks[0].priority = 4; forget(s.projects[PICNIC]); b.storage[BOARD] = JSON.stringify(s); }
    for (const l of ["en", "de"]) { await wide(b, l); assert.equal(bread(b)[0], l === "de" ? "Brot mitbringen" : "Bring  bread ", age); } }
});

test("merkt sich der browser das wörterbuch nicht, etwa weil sein speicher voll ist, erkennt die deutsche seite unsere texte an ihren eigenen", async () => {
  for (const [age, forget] of Object.entries(AGES)) { const b = sameBrowser(); await visit(b, "de"); const s = board(b), first = structuredClone(s.projects); for (const p of Object.values(s.projects)) { if (p.id !== THREE[2]) p.tasks[0].content = "Mein Schritt"; forget(p); } b.storage[BOARD] = JSON.stringify(s);
    b.storage = new Proxy(b.storage, { set: (o, k, v) => { if (k !== BOOK) o[k] = v; return true; } });
    const p = await visit(b, "de", { book: false, clock: true, api: { "GET /assets/i18n/de.json": () => [200, DE] } }); await p.settle(); await p.advance(2000); assert.equal(b.storage[BOOK], undefined); for (const id of THREE) assert.ok(Object.keys(board(b).projects[id].ours).length > 10, age); assert.ok(board(b).projects[THREE[2]].sum, age + ": die unberührte ist als Ganzes unsere");
    await visit(b, "en", { book: false }); for (const id of THREE) assert.deepEqual(plain(board(b).projects[id]), should(s.projects[id], first[id], id, "en"), age); }
});

test("eine checkliste aus der fassung davor, ohne kürzel: am wortlaut erkannt, auch wenn ein schritt neu gesagt ist und die übersetzung aussteht; danach hat sie eines", async () => {
  const bare = (b) => { const s = board(b); for (const p of Object.values(s.projects)) AGES["von vorher"](p); b.storage[BOARD] = JSON.stringify(s); };
  for (const first of ["en", "de"]) for (const l of ["en", "de"]) {
    const b = await begin(first); bare(b); await v2(b, l); assert.deepEqual(texts(picnic(b)), says(TWO, l, ["breadNew"]), first + " → " + l); assert.ok(picnic(b).sum);
    // Die Fassung davor stellt die Karten selbst um und lässt das neue Englisch in der deutschen Liste stehen.
    const c = await begin("de"), s = board(c); s.projects[PICNIC].tasks[1].content = STEP.breadNew[0][0]; c.storage[BOARD] = JSON.stringify(s); if (first === "en") bare(c); await v2(c, l); assert.deepEqual(texts(picnic(c)), says(TWO, l, ["breadNew"]));
  }
  // Dieselbe in Gebrauch: der Schritt, der auf die Übersetzung wartete, folgt mit den anderen, sobald sie da ist; auch wenn die erste Seite danach eine englische war.
  for (const l of ["de", "en"]) { const b = await begin("de"), s = board(b), p = s.projects[PICNIC]; p.tasks[1].content = STEP.breadNew[0][0]; Object.assign(p.tasks[0], { checked: true, section_id: "done" }); b.storage[BOARD] = JSON.stringify(s); bare(b); await v2(b, l); assert.deepEqual(texts(picnic(b)), says(TWO, l, ["breadNew"]), l); await v2de(b, "de"); assert.deepEqual(texts(picnic(b)), says(TWO, "de"), l); await v2de(b, "en"); assert.deepEqual(texts(picnic(b)), says(TWO, "en"), l); }
  const b = await begin("de"); bare(b); await v1(b, "de"); assert.ok(picnic(b).sum, "schon das Ansehen gibt ihr eines"); await v2de(b, "en"); assert.deepEqual(texts(picnic(b)), says(TWO, "en"));
});

// ---------------------------------------------------------------- Leser zu Fassung 2a (2026-12-28), N1
// Dieselben Seiten, nachdem das Team aus jeder Checkliste den Schritt cut weggenommen hat; das Wörterbuch dazu, und das von vorher.
const without = (cut) => ({ seeds: Object.fromEntries(Object.entries(SEEDS).map(([id, s]) => [id, { ...s, steps: s.steps.filter((_, i) => i !== cut) }])),
  book: Object.fromEntries(Object.entries(DE).flatMap(([k, v]) => { const m = /^(seed\..+\.steps\.)(\d+)(\..+)$/.exec(k), i = m && Number(m[2]); return !m || i < cut ? [[k, v]] : i === cut ? [] : [[m[1] + (i - 1) + m[3], v]]; })) });
test("eine checkliste von vorher, aus der jemand den letzten schritt gelöscht hat: er kommt nicht zurück, wenn das team danach einen anderen wegnimmt, und jede karte bleibt derselbe schritt", async () => {
  const many = JSON.parse(/var MANY = (\{[^}]+\});/.exec(readFileSync(join(ROOT, "assets", "app.js"), "utf8"))[1]);
  assert.deepEqual(many, { "hub/004": 7, "hub/005": 8, "hub/006": 6, "tools/000": 7, "tools/001": 6, "tools/002": 6, "modules/000": 7, "modules/002": 6 }, "so viele Schritte hatten sie, bis es Kürzel gab; das bleibt so, auch wenn eine Checkliste heute mehr oder weniger hat");
  for (const cut of [0, 2]) { const N = without(cut); for (const id of ALL) assert.equal(N.seeds[id].steps.length, many[id] - 1, id);
    for (const from of ["de", "en"]) for (const held of [YESTERDAY, DE, N.book]) for (const l of ["de", "en"]) {
      const b = yesterday((p) => { if (from === "en") { const t = want(p.id, "en"); p.name = t[0]; p.tasks.forEach((x, i) => Object.assign(x, { content: t[1 + 3 * i], description: t[2 + 3 * i], instructions: t[3 + 3 * i] })); } p.tasks.pop(); }), mine = board(b).projects;
      for (const [n, D] of [[l, held], ["de", N.book], ["en", N.book]]) { await visit(b, n, { held: D, seeds: N.seeds, hosts: ["projects"] }); const now = board(b).projects;
        for (const id of ALL) { const what = `${id}, Schritt ${cut} weg, Liste ${from}, Seite ${n}`, all = want(id, n), was = texts(mine[id]); assert.deepEqual(now[id].tasks.map((x) => x.id), mine[id].tasks.map((x) => x.id), what); if (D !== N.book) continue;
          // Jede Karte ist derselbe Schritt wie vorher; die zum weggenommenen behält ihren Wortlaut.
          assert.deepEqual(texts(now[id]), was.map((x, i) => (i > 3 * cut && i <= 3 * cut + 3 ? x : x && all[i])), what); } }
    } }
  // Die Zahl von damals gilt nur für Listen von damals: wer heute eine öffnet, deren Vorlage weniger Schritte hat, bekommt eine unberührte, und die folgt dem Team weiter.
  const LATER = without(5), c = sameBrowser(); await open(c, "en", "?p=tools%2F000", { seeds: LATER.seeds }); assert.equal(board(c).projects["tools/000"].tasks.length, 6); assert.ok(board(c).projects["tools/000"].sum); await visit(c, "de"); assert.deepEqual(texts(board(c).projects["tools/000"]), want("tools/000", "de"), "der Schritt, den das Team dazulegt, kommt dazu");
});

// Die Zahl von damals zählt nur für Listen von damals. Eine spätere trägt ihr Kürzel; stimmt es nicht mehr, weil eine Seite einer früheren Fassung sie umgestellt hat, entscheidet der Wortlaut.
test("eine checkliste mit kürzel, deren vorlage weniger schritte hat als früher, folgt der sprache der seite, auch wenn ihr kürzel nicht mehr stimmt", async () => {
  for (const cut of [0, 5]) { const N = without(cut), b = sameBrowser(), go = (l) => visit(b, l, { held: N.book, seeds: N.seeds }), all = () => THREE.map((id) => board(b).projects[id]);
    await go("de"); const de = all(); await go("en"); const en = all(); for (const [i, id] of THREE.entries()) { assert.equal(en[i].tasks.length, SEEDS[id].steps.length - 1); assert.ok(en[i].sum && de[i].sum !== en[i].sum); }
    const s = board(b); THREE.forEach((id, i) => { s.projects[id] = { ...de[i], sum: en[i].sum }; }); b.storage[BOARD] = JSON.stringify(s); await go("en"); assert.deepEqual(all(), en, "Schritt " + cut); }
});

// ---------------------------------------------------------------- Eine Vorlage geht ganz (2026-12-30: die der Seite «Natur», die seither die allgemeine zeigt)
test("jede seite des katalogs, die eine checkliste nennt, nennt eine, die es gibt", () => {
  const CAT = readGlobal(join(ROOT, "assets", "catalogue.js"), "__catalogue"), named = Object.values(CAT).flatMap((s) => s.list || []).filter((e) => e.seed);
  assert.ok(named.length > 5); for (const e of named) assert.ok(SEEDS[e.seed] && SEEDS[e.seed].steps.length, `${e.slug}: ${e.seed}`);
});
test("nimmt das team eine vorlage weg, bleibt eine begonnene checkliste, wie sie dasteht, und lässt sich weiter brauchen; angeboten wird sie nirgends mehr", async () => {
  const id = "tools/000", search = "?p=" + encodeURIComponent(id), gone = { seeds: Object.fromEntries(Object.entries(SEEDS).filter(([k]) => k !== id)) }, named = (p, l) => p.all((n) => /navitem__t/.test(n.className) && n.textContent === want(id, l)[0]).length;
  for (const from of ["de", "en"]) for (const used of [false, true]) { const b = sameBrowser(), what = `begonnen auf ${from}, ${used ? "in Gebrauch" : "unberührt"}`; let p = await open(b, from, search); if (used) { ticks(p)[0].click(); await p.settle(); await p.advance(2000); }
    const mine = board(b).projects[id]; assert.deepEqual(texts(mine), want(id, from), what);
    for (const l of ["de", "en", "de"]) { p = await visit(b, l, gone); assert.deepEqual(board(b).projects[id], mine, what + ", dann eine Seite auf " + l); assert.equal(named(p, from), 1, what + ": in der Leiste"); }
    if (used) assert.ok(p.text().includes(mine.name) && p.text().includes(mine.tasks[1].content), "der Arbeitsplatz setzt sie fort");
    p = await open(b, "de", search, gone); assert.deepEqual(shown(p).sort(), steps(id, from).sort(), what + ": auf dem Brett"); const free = ticks(p).findIndex((n) => n.getAttribute("aria-label") !== DE["project.task.markNotDone"].text); ticks(p)[free].click(); await p.settle(); await p.advance(2000);
    assert.equal(board(b).projects[id].tasks.filter((x) => x.checked).length, used ? 2 : 1, what); assert.deepEqual(texts(board(b).projects[id]), want(id, from), what + ", nach einem Häkchen"); }
  const list = await visit(sameBrowser(), "de", { ...gone, hosts: [], add: (body, make) => body.appendChild(make("div", { "data-seed-list": "tools" })) }); assert.ok(list.text().includes(want("tools/001", "de")[0])); assert.ok(!list.text().includes(want(id, "de")[0]), "sie steht noch zur Auswahl");
  const none = sameBrowser(), p = await open(none, "de", search, gone); assert.ok(p.text().includes(DE["project.toast.notHere"].text), "eine alte Adresse ohne eine solche Checkliste"); assert.ok(!board(none).projects[id]);
});

// ---------------------------------------------------------------- Zehnter Leser (2026-12-28)
test("ein gelöschter letzter schritt kommt nicht zurück, wenn das team danach einen anderen wegnimmt", async () => {
  // Zwei Karten hier, zwei Schritte dort: am Kürzel ist zu sehen, dass jemand etwas geändert hat, und dann geht es Text um Text, nicht Stelle um Stelle.
  const LESS = ["place", "tidy"], ways = { "die Übersetzung steht noch beim weggenommenen": team(LESS, { tidy: "bread" }), "alles neu": team(LESS), "mit dem Wörterbuch von vorher": team(LESS, {}, undefined, book(ONE)) };
  for (const first of ["en", "de"]) for (const [what, go] of Object.entries(ways)) for (const l of ["en", "de"]) { const b = await begin(first), s = board(b); s.projects[PICNIC].tasks.pop(); b.storage[BOARD] = JSON.stringify(s); const mine = JSON.stringify(picnic(b));
    const there = (n) => [n === "de" ? "Ein Picknick planen" : "Plan a picnic", ...STEP.place[n === "de" ? 1 : 0], ...STEP.bread[first === "de" ? 1 : 0]];   // «Tidy up» kommt nicht wieder, und «Bring bread» gibt es in der Vorlage nicht mehr: es bleibt, wie es dasteht
    await go(b, l); if (l === "en" || !what.startsWith("mit dem")) assert.deepEqual(texts(picnic(b)), there(l), `${first} → ${l}, ${what}`); else assert.deepEqual(plain(picnic(b)), plain(JSON.parse(mine)), "auf dieser Seite wartet sie"); for (const n of ["en", "de"]) { await go(b, n); if (n === "en" || !what.startsWith("mit dem")) assert.deepEqual(texts(picnic(b)), there(n), `${first} → ${l}, ${what}, später ${n}`); } }
});

test("die erste deutsche seite nach einer änderung hat bei langsamem netz noch das wörterbuch von vorher: die unberührte checkliste wartet, statt halb englisch dazustehen, und die nächste seite stellt sie um", async () => {
  for (const fresh of ["breadNew", "cheese", "breadAsk"]) for (const first of ["en", "de"]) for (const bare of [false, true]) {
    const NEW = ["place", fresh, "tidy"], early = team(NEW, {}, undefined, book(ONE)), today = team(NEW), what = `${fresh}, ${first}, ${bare ? "ohne" : "mit"} Kürzel`;   // cheese: auch die Erklärung ist neu
    const start = async () => { const b = await begin(first), s = board(b); if (bare) AGES["von vorher"](s.projects[PICNIC]); b.storage[BOARD] = JSON.stringify(s); return b; };
    let b = await start(); await early(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, first), what + ": sie wartet"); assert.ok(picnic(b).sum, what + ": das Kürzel hat sie schon");
    await today(b, "de"); assert.deepEqual(texts(picnic(b)), says(NEW, "de"), what + ": die nächste Seite stellt sie um"); await today(b, "en"); assert.deepEqual(texts(picnic(b)), says(NEW, "en"), what);
    // In Gebrauch wartet sie auch.
    { const c = await start(), s = board(c); Object.assign(s.projects[PICNIC].tasks[0], { checked: true, section_id: "done" }); c.storage[BOARD] = JSON.stringify(s); await early(c, "de"); assert.deepEqual(texts(picnic(c)), says(ONE, first), what + ": in Gebrauch wartet sie auch"); await today(c, "de"); assert.deepEqual(texts(picnic(c)).slice(0, 4), ["Ein Picknick planen", ...STEP.place[1]], what + ": und folgt auf der nächsten"); }
    // Eine englische Seite braucht kein Wörterbuch und wartet nicht.
    b = await start(); await early(b, "en"); assert.deepEqual(texts(picnic(b)), says(NEW, "en"), what + ", auf einer englischen Seite");
    // Ein Häkchen auf der Seite, die wartet, gilt den Schritten, die dastehen, alle in einer Sprache; auf der nächsten folgt Text um Text, was es noch gibt.
    b = await start(); const p = await early(b, "de", open, "?p=" + encodeURIComponent(PICNIC)); assert.deepEqual(shown(p), ONE.map((n) => STEP[n][first === "de" ? 1 : 0][0]), what); ticks(p)[1].click(); await p.settle(); await p.advance(2000);
    const was = STEP.bread[first === "de" ? 1 : 0], de = STEP.bread[1], done = { breadNew: [was[0], de[1], de[2]], cheese: [was[0], was[1], de[2]], breadAsk: STEP.breadAsk[1] }[fresh];
    await today(b, "de"); assert.deepEqual(texts(picnic(b)), ["Ein Picknick planen", ...STEP.place[1], ...done, ...STEP.tidy[1]], what + ": in Gebrauch"); assert.deepEqual(picnic(b).tasks.map((x) => x.checked), [false, true, false], what);
  }
  // Fehlt im früheren Wörterbuch nur der Titel, wartet sie auch: sonst stünden deutsche Schritte unter einem englischen Titel.
  { const b = await begin("en"), noTitle = book(ONE); delete noTitle["seed.tools.900.title"]; await team(ONE, {}, undefined, noTitle)(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, "en"), "ohne den Titel wartet sie"); await v1(b, "de"); assert.deepEqual(texts(picnic(b)), says(ONE, "de")); }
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
  const late_ = late(), p = await open(b, "de", "?p=own", late_.rest); await p.advance(3100); const words = (t) => p.text().includes(t), [en, de] = [["Details", DE["project.task.details"].text], ["Pending", DE["project.lane.pending"].text]][1];
  assert.ok(words(en) && !words(de), "nach einer Sekunde steht das Brett englisch da: " + p.text().slice(0, 300)); const before = b.storage[BOARD]; late_.come(); await p.settle();
  assert.ok(words(de) && !words(en), "das Brett ist nicht neu gezeichnet: " + p.text().slice(0, 300)); assert.equal(b.storage[BOARD], before);
});

// Der Leser des Managers (2026-12-28): eine Checkliste mit «Sie» und ohne Kürzel; Reiter 1, englisch, liest sie, solange der Browser noch kein deutsches Wörterbuch hat. In Reiter 2
// tippt jemand Titel und Erklärung, und bevor Reiter 1 davon hört, wird dort etwas getan. Dann schrieb Reiter 1 unsere alten Texte über die getippten.
test("zwei reiter: kam das wörterbuch erst nach dem lesen, gilt der neue wortlaut unserer texte nicht als änderung von hier, und was im anderen reiter getippt ist, bleibt", async () => {
  for (const id of ALL) for (const l of ["en", "de"]) {
    const search = "?p=" + encodeURIComponent(id), b = yesterday(), one = await open(b, l, search, { book: false, ...(l === "de" ? { api: { "GET /assets/i18n/de.json": () => new Promise(() => {}) } } : {}) }); if (l === "de") await one.advance(3100);
    assert.deepEqual(texts(board(b).projects[id]), then(id), id + ": ohne Wörterbuch bleibt sie, wie sie ist"); assert.ok(ticks(one).length, "das Brett ist gezeichnet");
    const c = sameBrowser({ ...b.storage }); await open(c, "de", search); const s = board(c), x = s.projects[id].tasks[1]; x.content = "Mein eigener Titel"; x.description = "Meine eigene Erklärung"; const typed = want(id, l); typed.splice(4, 2, "Mein eigener Titel", "Meine eigene Erklärung");
    b.storage[BOARD] = JSON.stringify(s); b.storage[BOOK] = c.storage[BOOK];   // ohne «storage»: davon hat Reiter 1 noch nichts gehört
    ticks(one)[0].click(); await one.settle(); await one.advance(2000); const p = board(b).projects[id];
    assert.deepEqual(texts(p), typed, `${id}, Reiter 1 auf ${l}: das Getippte ist weg`); assert.equal(p.tasks.filter((t) => t.checked).length, 1, "das Häkchen von hier gilt auch");
  }
});
