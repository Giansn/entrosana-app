// docs-scroll.test.mjs — was auf den Docs seitwärts rollt, erreicht man auch mit der Tastatur (vierte Runde nach der
// dritten Prüfung vom 2026-12-27, N5: «scrollable-region-focusable»).
// Ein Codeblock oder eine Tabelle, die breiter ist als die Spalte, rollt seitwärts. Mit der Maus geht das; mit der
// Tastatur nur, wenn der Block den Fokus nehmen kann. Beide kommen darum mit tabindex=0 aus docs-render.mjs. Auf einer
// Seite mit zehn Codeblöcken wären das zehn Halte mehr, auch dort, wo nichts rollt: assets/docs.js nimmt den Halt weg,
// wo der Inhalt in die Breite passt, und sieht wieder nach, wenn sich die Breite des Fensters ändert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "../../docs-render.mjs";
import { page } from "./page-stand-in.mjs";

test("docs: codeblöcke und tabellen kommen so vom server, dass die tastatur sie erreicht", () => {
  const out = render("# Titel\n\nEin Satz mit `code`.\n\n```bash\ncurl -X PUT https://entrosana.app/api/me/files -H \"Authorization: Bearer $T\"\n```\n\n```\nohne Sprache\n```\n\n| Feld | Bedeutung |\n|---|---|\n| `name` | ein Name |\n");
  const html = typeof out === "string" ? out : out.html;
  const pres = html.match(/<pre\b[^>]*>/g) || [], tables = html.match(/<div class="doc__scroll"[^>]*>/g) || [];
  assert.equal(pres.length, 2); assert.equal(tables.length, 1);
  for (const tag of [...pres, ...tables]) assert.match(tag, /\btabindex="0"/, "kein Halt für die Tastatur: " + tag);
  assert.match(pres[0], /data-lang="bash"/); assert.doesNotMatch(pres[1], /data-lang/);
  // Sonst bekommt nichts einen Halt: der Code in einer Zeile und der Absatz nicht.
  assert.equal((html.match(/tabindex=/g) || []).length, 3);
});

// Die Seite im Seitenersatz: drei Blöcke, einer davon breiter als sein Rahmen. scrollWidth und clientWidth sagt hier der Test.
async function docs(widths) {
  const blocks = [];
  const p = await page({ script: "assets/docs.js", prepare: (body, make) => {
    for (const [kind, inside, outside] of widths) {
      const n = kind === "pre" ? make("pre", { tabindex: "0" }) : make("div", { class: "doc__scroll", tabindex: "0" });
      n.scrollWidth = inside; n.clientWidth = outside;
      if (kind === "pre") { const w = make("div", { class: "code" }); w.appendChild(n); body.appendChild(w); } else body.appendChild(n);
      blocks.push(n);
    } } });
  assert.deepEqual(p.errors, []);
  return { p, blocks, stops: () => blocks.map((n) => n.getAttribute("tabindex")) };
}

// Die Suche im Handbuch (2026-12-29): auf Spanisch fand «modulo» die Seite «Proponer un módulo» nicht, und auf Deutsch «uber» nicht «Über …».
test("docs: die suche findet titel, überschriften und text auch ohne akzent, und der verweis führt zur überschrift", async () => {
  const PAGES = [{ path: "/es/how-to/propose-a-module", title: "Proponer un módulo", group: "Cómo hacerlo", heads: ["Después del envío"], text: "Le llega un correo." },
    { path: "/es/privacy/summary", title: "Privacidad", group: "Privacidad", heads: ["Qué guardamos"], text: "No hay ninguna contraseña en este año." }];
  let q, box; const p = await page({ script: "assets/docs.js", api: { "GET /es/docs-index.json": () => [200, PAGES] }, prepare: (body, make) => { q = make("input", { id: "doc-q", "data-index": "/es/docs-index.json" }); box = make("div", { id: "doc-r" }); body.appendChild(q); body.appendChild(box); } });
  const found = async (text) => { q.value = text; q.fire("input"); await p.settle(); return box.querySelectorAll("a").map((a) => a.href); }; assert.deepEqual(p.errors, []);
  for (const [text, want] of [["modulo", [PAGES[0].path]], ["MÓDULO", [PAGES[0].path]], ["despues del envio", [PAGES[0].path + "#despu-s-del-env-o"]], ["que guardamos", [PAGES[1].path + "#qu-guardamos"]], ["contrasena", [PAGES[1].path]], ["correo", [PAGES[0].path]], ["zebra", []]]) assert.deepEqual(await found(text), want, text);
  assert.equal(box.textContent, "Nothing found."); assert.deepEqual(p.errors, []);
});

test("docs: einen halt für die tastatur hat nur, was wirklich rollt; ändert sich die breite, wird neu nachgesehen", async () => {
  const { p, blocks, stops } = await docs([["pre", 900, 600], ["pre", 600, 600], ["table", 720, 300], ["table", 300, 300], ["pre", 601, 600]]);
  assert.deepEqual(stops(), ["0", null, "0", null, null], "wo nichts rollt, bleibt ein Halt stehen, oder wo etwas rollt, fehlt er");
  // Das Fenster wird schmaler: jetzt rollt auch der zweite Block; der erste passt nach dem Verbreitern wieder.
  blocks[1].clientWidth = 400; blocks[0].clientWidth = 900; p.fireWindow("resize");
  assert.deepEqual(stops(), [null, "0", "0", null, null]);
  blocks[1].clientWidth = 600; blocks[3].clientWidth = 200; p.fireWindow("resize");
  assert.deepEqual(stops(), [null, null, "0", "0", null]);
  assert.deepEqual(p.errors, []);
});
