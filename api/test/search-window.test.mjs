// Das Suchfenster ohne Treffer (2026-12-27, sechste Durchsicht). Der Satz «Nothing matches …» stand in der Liste der Treffer: eine Liste
// ohne einen einzigen Eintrag, die ein Screenreader als kaputt meldet und deren Satz niemand vorliest. Ausserdem nannte das Feld weiter
// den Treffer, den es nicht mehr gab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
async function open(catalogue = {}) {
  const p = await page({ script: "assets/search.js", clock: true, globals: { __catalogue: catalogue }, api: { "GET /api/search": () => [200, { people: [], journal: [], modules: [] }] } });
  assert.deepEqual(p.errors, []);
  const create = p.document.createElement; p.document.createElement = (tag) => { const n = create(tag); if (tag === "dialog") { n.open = false; n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; n.fire("close"); }; } return n; };
  p.window.__search.open(); await p.settle();
  const input = p.document.querySelector(".palette__in"), list = p.document.querySelector(".palette__list"), says = p.document.querySelector(".palette__none");
  const type = async (q) => { input.value = q; input.fire("input"); await p.advance(400); assert.deepEqual(p.errors, []); };
  return { p, input, list, says, type, rows: () => list.querySelectorAll("a") };
}

test("suche: ohne treffer ist die liste weg, der satz steht in einem bereich, der vorgelesen wird, und das feld nennt keinen treffer", async () => {
  const { input, list, says, type, rows } = await open();
  assert.ok(rows().length > 0); assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true"); assert.equal(input.getAttribute("aria-activedescendant"), rows()[0].id);
  assert.equal(says.getAttribute("role"), "status"); assert.equal(says.textContent, ""); assert.equal(says.closest(".palette__list"), null, "der Satz steht in der Liste der Treffer");
  await type("zzqqxx");
  assert.equal(rows().length, 0); assert.equal(list.hidden, true); assert.equal(input.getAttribute("aria-expanded"), "false"); assert.equal(input.hasAttribute("aria-activedescendant"), false);
  assert.match(says.textContent, /^Nothing matches «zzqqxx» yet\./);
  input.fire("keydown", { key: "Enter" }); input.fire("keydown", { key: "ArrowDown" });   // nichts zu öffnen, nichts zu markieren, und nichts wirft
  await type("tools"); assert.equal(says.textContent, ""); assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true"); assert.equal(input.getAttribute("aria-activedescendant"), rows()[0].id);
});

// Im Fenster steht «Esc closes». Mit Text im Feld leerte das erste Esc in Chromium und Firefox nur das Feld (so ist es bei type=search), und das
// Fenster blieb offen (2026-12-27, abends, K4).
const escape = (input, extra = {}) => { let taken = false; input.fire("keydown", { key: "Escape", preventDefault() { taken = true; }, ...extra }); return taken; };
test("suche: Esc schliesst beim ersten mal, mit text im feld und ohne", async () => {
  for (const text of ["", "tools"]) {
    const { p, input, type } = await open(), dlg = p.document.querySelector("dialog");
    assert.equal(dlg.open, true); assert.match(dlg.textContent, /Esc closes/); if (text) await type(text);
    const taken = escape(input);
    assert.equal(dlg.open, false, `mit «${text}» im Feld bleibt das Fenster offen`); assert.equal(taken, true, "der Browser leert sonst das Feld, statt zu schliessen");
  }
});

// Wer Zeichen mit einer Eingabehilfe zusammensetzt (Japanisch, Chinesisch), bricht mit Esc das Zusammensetzen ab, nicht die Suche.
test("suche: Esc beim zusammensetzen von zeichen schliesst das fenster nicht", async () => {
  const { p, input } = await open(), dlg = p.document.querySelector("dialog");
  assert.equal(escape(input, { isComposing: true }), false); assert.equal(dlg.open, true);
  escape(input); assert.equal(dlg.open, false);
});

// Alltagswörter (2026-12-28, B4): gesucht wurde nur in dem Stück der Beschreibung, das in der Zeile Platz hat, und nur nach genau dieser Buchstabenfolge.
test("suche: sie findet wörter am ende einer beschreibung, andere endungen, zusammengesetzte wörter und wörter ohne akzent, nach den genauen treffern", async () => {
  const long = "Eine Beschreibung, die länger ist als das Stück, das in der Liste der Treffer Platz hat, und erst ganz am Ende steht das Wort Stundenplan.";
  const { type, rows, says } = await open({ modules: { list: [{ slug: "a", title: "Zweitmeinung", lede: long }, { slug: "b", title: "Anmelden im Café", lede: "" }, { slug: "c", title: "Notizen", lede: "Wie eine Anmeldung läuft." }] } });
  const found = async (q) => { await type(q); return rows().map((r) => String(r.href)).filter((h) => /^\/modules\//.test(h)); };
  assert.ok(!long.slice(0, 110).includes("Stundenplan"));
  for (const [q, want] of [["stundenplan", ["/modules/a"]], ["zweite meinung", ["/modules/a"]], ["cafe", ["/modules/b"]], ["Meinung  zweite", ["/modules/a"]],
    ["anmeldung", ["/modules/c", "/modules/b"]],   // der genaue Treffer zuerst
    ["anmeldung zebra", []], ["notiz zebra", []], ["melder", ["/modules/b", "/modules/c"]], ["meld zoo", []], ["quarz", []]]) assert.deepEqual(await found(q), want, q);
  assert.match(says.textContent, /^Nothing matches «quarz» yet\./);
});

// Auf Spanisch steht in den meisten Titeln ein Akzent, und viele tippen ihn nicht (2026-12-29): gefunden wurde so ein Titel, aber hinter allem, worin das Wort nur vorkommt.
test("suche: wer ohne akzent tippt, sieht den titel mit akzent zuerst, und umgekehrt", async () => {
  const { type, rows } = await open({ modules: { list: [{ slug: "a", title: "Notas", lede: "Para los modulos y para la contraseña." }, { slug: "b", title: "Módulos de otoño", lede: "" }, { slug: "c", title: "El módulo", lede: "" }] } }), found = async (q) => { await type(q); return rows().map((r) => String(r.href)).filter((h) => /^\/modules\//.test(h)); };
  for (const [q, want] of [["modulos", ["/modules/b", "/modules/a", "/modules/c"]], ["Módulos", ["/modules/b", "/modules/a", "/modules/c"]], ["otono", ["/modules/b"]], ["contrasena", ["/modules/a"]], ["notás", ["/modules/a"]]]) assert.deepEqual(await found(q), want, q);
});

test("suche: jede gruppe von treffern sagt, was sie ist", async () => {
  const { list } = await open(); const groups = list.querySelectorAll(".palette__group");
  assert.ok(groups.length > 0); for (const g of groups) { assert.equal(g.getAttribute("role"), "group"); assert.equal(g.getAttribute("aria-label"), g.querySelector(".eyebrow").textContent); }
  assert.ok(list.getAttribute("aria-label"));
});

test("stil: eine verborgene trefferliste ist wirklich weg, und die gruppentitel der leiste sind nicht blass", () => {
  const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8");
  assert.match(css, /\.palette__list\[hidden\]\{ display:none \}/);   // display:grid gilt sonst auch für hidden
  for (const rule of css.match(/^\.rail__group\{[^}]*\}/gm)) assert.ok(!/opacity/.test(rule), rule);
});

test("verwaltung: jedes feld eines textes hängt an seiner beschriftung", () => {
  const ux = readFileSync(join(ROOT, "admin-modules-ux.py"), "utf8");
  for (const id of ["in-p-{i}", "in-c-{_esc(slug)}-{k}", "in-s-{ord_i}"]) { assert.equal(ux.split(`<label for="${id}">`).length, 2, id); assert.equal(ux.split(` id="${id}"`).length, 3, id + ": Zeile und Textfeld"); }
  const app = readFileSync(join(ROOT, "admin-app.py"), "utf8"), review = readFileSync(join(ROOT, "assets", "review.js"), "utf8");
  assert.ok(app.includes("<select id='next' aria-label=")); assert.match(review, /sel\.setAttribute\("aria-label"/);
});

// Punkt 9 der sechsten Durchsicht: die zehn Felder von «Gestaltung» hatten keinen Namen, nur eine Zeile daneben, und nach
// einem falschen Schlüssel stand der Fokus auf der Seite. Beide Skripte laufen hier wirklich, mit einem eigenen HOME.
test("verwaltung: die felder von «Gestaltung» haben einen namen, und die anmeldung sagt am feld, was nicht stimmt", { skip: spawnSync("python3", ["--version"]).status !== 0 && "python3 fehlt" }, () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-console-form-"));
  try {
    mkdirSync(join(home, "entrosana-app", "assets"), { recursive: true }); copyFileSync(join(ROOT, "assets", "app.css"), join(home, "entrosana-app", "assets", "app.css"));
    const r = spawnSync("python3", ["-c", `import importlib.util, json, sys
s = importlib.util.spec_from_file_location("u", sys.argv[1] + "/admin-modules-ux.py"); u = importlib.util.module_from_spec(s); s.loader.exec_module(u)
print(json.dumps({"design": u.aa.design_editor(), "wrong": u.login_html("wrong"), "plain": u.login_html("")}))`, ROOT], { encoding: "utf8", env: { ...process.env, HOME: home, PYTHONDONTWRITEBYTECODE: "1" } });
    assert.equal(r.status, 0, r.stderr); const { design, wrong, plain } = JSON.parse(r.stdout);
    const names = [...design.matchAll(/<input type='(?:color|number)'[^>]*>/g)].map(([x]) => /aria-label='([^']+)'/.exec(x)?.[1]);
    assert.deepEqual(names, ["Akzent, dunkel", "Grund, dunkel", "Schrift, dunkel", "Akzent, hell", "Grund, hell", "Schrift, hell", "Satzbreite", "Rand", "Rundung", "Schriftgrösse"]);
    assert.match(wrong, /<p role="status" id="hint"[^>]*>That key is not right\.<\/p>/); assert.match(wrong, /<input id="key"[^>]* autofocus aria-describedby="hint">/);
    assert.match(plain, /<input id="key"[^>]* autofocus>/); assert.doesNotMatch(plain, /__\w+__|id="hint"/);
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
