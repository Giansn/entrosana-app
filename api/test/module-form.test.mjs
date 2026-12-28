// module-form.test.mjs — das Formular «Published under your name» auf /me/modules (vierte Runde nach der dritten
// Prüfung vom 2026-12-27, N5: «label» und «select-name», von axe als kritisch gemeldet).
// Acht Felder und eine Auswahl hatten keine Beschriftung, die zu ihnen gehört: das Wort stand darüber, aber ohne
// Verbindung. Wer die Seite hört, hörte «Eingabefeld» und sonst nichts; ein Klick auf das Wort setzte den Zeiger nicht
// ins Feld. Jetzt nennt jede Beschriftung ihr Feld (for), jedes Feld seinen Hinweis (aria-describedby), und das Feld
// für die Adresse einer weiteren Person, das nur einen Platzhalter hatte, trägt dessen Worte als Namen.
// Das Skript der Seite läuft im Seitenersatz (page-stand-in.mjs) gegen vorbereitete Antworten des Dienstes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "./page-stand-in.mjs";

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const store = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3, standing: "contributor" }) };
const mod = (slug, title, contributors) => ({ slug, title, who: "social · 9 slides", lede: "A lead sentence.", about: "What it is.", note: "", state: "finished", meta: "", facts: [["Age", "12 to 16"]], gets: ["Slides"],
  track: "contributed", area: "social", url: "/modules/" + slug, by: "Anna Meier", points: 2, contributors });

async function form(items) {
  const posts = [];
  const p = await page({ script: "assets/module.js", hosts: ["mymods"], store, api: {
    "GET /api/me/modules": () => [200, { ok: true, items }],
    "POST /api/me/modules/water/contributors": (r) => { posts.push(r.body); return [200, { ok: true, item: mod("water", "Water", [{ id: 3, name: "Anna Meier" }, { id: 4, name: "Bruno" }]) }]; } } });
  assert.deepEqual(p.errors, []); assert.deepEqual(p.unanswered, []);
  const controls = () => p.all((n) => ["input", "select", "textarea"].includes(n.tag));
  // Der Name eines Feldes, wie ein Hilfsmittel ihn rechnet: die Beschriftung, die es nennt, sonst aria-label.
  const nameOf = (c) => { const l = p.all((n) => n.tag === "label" && c.id && n.htmlFor === c.id); return l.length === 1 ? l[0].textContent : c.getAttribute("aria-label"); };
  return { p, posts, controls, nameOf };
}

test("module: jedes feld des formulars hat einen namen, die auswahl auch; die beschriftung nennt ihr feld", async () => {
  const { p, controls, nameOf } = await form([mod("water", "Water", [{ id: 3, name: "Anna Meier" }])]);
  const all = controls();
  assert.deepEqual(all.map((c) => c.tag), ["input", "input", "textarea", "textarea", "textarea", "select", "input", "textarea", "textarea", "input"]);
  assert.deepEqual(all.map(nameOf), ["Title", "One line under the title", "Lead sentence", "What it is", "Closing note", "State", "Footer line", "Facts", "What you get", "e-mail of an approved contributor"],
    "ein Feld ohne Namen: " + all.filter((c) => !nameOf(c)).map((c) => c.tag + (c.maxLength ? "[maxlength=" + c.maxLength + "]" : "")).join(", "));
  // Die ids sind eindeutig, und jede Beschriftung der Karte nennt genau ein Feld.
  const ids = all.map((c) => c.id).filter(Boolean); assert.equal(new Set(ids).size, ids.length, "zwei Felder mit derselben id");
  for (const l of p.all((n) => n.tag === "label")) assert.equal(all.filter((c) => c.id === l.htmlFor).length, 1, `die Beschriftung «${l.textContent}» nennt kein Feld`);
  // Der Hinweis unter einem Feld gehört zu ihm.
  for (const c of all) { const d = c.getAttribute("aria-describedby"); if (!d) continue; const h = p.all((n) => n.id === d); assert.equal(h.length, 1, "aria-describedby nennt «" + d + "», das es nicht gibt"); assert.equal(h[0].parentNode, c.parentNode); assert.match(h[0].className, /\bhelp\b/); }
  assert.equal(p.all((n) => n.id === all[0].getAttribute("aria-describedby"))[0].textContent, "The address of the page stays as it is.");
  assert.equal(all[2].getAttribute("aria-describedby"), null, "ein Feld ohne Hinweis nennt einen");
  // Das Feld für die Adresse hatte nur einen Platzhalter: der verschwindet beim Tippen, der Name bleibt.
  assert.equal(all[9].type, "email"); assert.equal(all[9].placeholder, "e-mail of an approved contributor"); assert.equal(all[9].getAttribute("aria-label"), "e-mail of an approved contributor");
});

// Ohne Netz blieb beim Hinzufügen «…» stehen, für immer, und beim Entfernen geschah nichts (zweite Durchsicht, 2026-12-27).
test("module: ohne netz sagt es die zeile neben dem knopf, beim speichern, hinzufügen und entfernen, und sie wird angesagt", async () => {
  const two = [{ id: 3, name: "Anna Meier" }, { id: 4, name: "Bruno" }], off = () => Promise.reject(new Error("offline")), at = "/api/me/modules/water";
  const p = await page({ script: "assets/module.js", hosts: ["mymods"], store, api: { "GET /api/me/modules": () => [200, { ok: true, items: [mod("water", "Water", two)] }], ["PATCH " + at]: off, ["POST " + at + "/contributors"]: off, ["DELETE " + at + "/contributors/3"]: off } });
  const lines = p.all((n) => n.getAttribute("role") === "status"), says = () => lines.map((n) => n.textContent), NO = "The platform's server is not reachable."; assert.deepEqual(says(), ["", ""]);
  p.withText(/^Save$/, "button")[0].click(); await p.settle(); assert.deepEqual(says(), [NO, ""]);
  p.withText(/^remove$/, "button")[0].click(); await p.settle(); assert.deepEqual(says(), [NO, NO]);
  p.withText(/^Add contributor$/, "button")[0].click(); assert.deepEqual(says(), [NO, "Address missing."]);
  p.all((n) => n.type === "email")[0].value = "cleo@example.org"; p.withText(/^Add contributor$/, "button")[0].click(); assert.equal(says()[1], "…"); await p.settle(); assert.deepEqual(says(), [NO, NO]);
  assert.deepEqual([p.errors, p.unanswered], [[], []]);
});

test("module: zwei module auf der seite und eine neu gezeichnete liste der beitragenden: keine id kommt zweimal vor", async () => {
  const { p, posts, controls, nameOf } = await form([mod("water", "Water", [{ id: 3, name: "Anna Meier" }]), mod("forest", "Forest", [{ id: 3, name: "Anna Meier" }])]);
  let all = controls(); assert.equal(all.length, 20);
  const unique = () => { const ids = p.all((n) => !!n.id).map((n) => n.id); return ids.length - new Set(ids).size; };
  assert.equal(unique(), 0, "eine id kommt auf der Seite zweimal vor"); for (const c of all) assert.ok(nameOf(c), "ein Feld ohne Namen im zweiten Modul");
  // Eine Person hinzufügen zeichnet die Liste der Beitragenden neu.
  all[9].value = "bruno@example.org"; p.withText(/^Add contributor$/, "button")[0].click(); await p.settle();
  assert.deepEqual(posts, [{ email: "bruno@example.org" }]); assert.match(p.text(), /Bruno/);
  all = controls(); assert.equal(all.length, 20); assert.equal(unique(), 0, "nach dem Neuzeichnen kommt eine id zweimal vor"); for (const c of all) assert.ok(nameOf(c), "nach dem Neuzeichnen ein Feld ohne Namen");
  assert.deepEqual(p.errors, []);
});
