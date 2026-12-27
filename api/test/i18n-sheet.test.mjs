// i18n-sheet.test.mjs — Arbeitsblatt hin und zurück, Docs-Seiten hin und zurück (i18n, 2026-12-01).
// An einem gestellten Baum: export schreibt die Teile in der Reihenfolge aus PLAN 4.4, merge schreibt
// gültige Übersetzungen mit src ins richtige Wörterbuch, lässt ungültige weg, füllt gleiches Englisch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { exportSheets, mergeSheets, parseCsv, toCsv, COLS } from "../../tools/i18n-sheet.mjs";
import { exportDocs, mergeDocs, status, stamp } from "../../tools/i18n-docs.mjs";
import { hashOf } from "../../i18n-html.mjs";

function tree() {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-sheet-"));
  mkdirSync(join(dir, "assets", "i18n"), { recursive: true }); mkdirSync(join(dir, "api", "i18n"), { recursive: true });
  writeFileSync(join(dir, "a.html"), `<a class="rail__item" data-i18n="rail.tools">Tools</a><p data-i18n-rich="p.read">Read <a href="/g">this</a>, {n}.</p><b data-i18n="p.tools">Tools</b>`);
  writeFileSync(join(dir, "assets", "x.js"), `t("x.hello", "Hello {name}"); tn("x.files", n, "{count} file", "{count} files");`);
  writeFileSync(join(dir, "assets", "catalogue.js"), `window.__catalogue = { tools: { title: "Tools", list: [{ slug: "a", track: "x", title: "A tool" }] } };`);
  writeFileSync(join(dir, "api", "mails.mjs"), `export const MAIL_EN = { "mail.hi.subject": "Hi {name}", "mail.hi.body": "Line one\\nLine two" };`);
  return dir;
}

test("arbeitsblatt: export in teilen, merge mit prüfung, src und gleichem englisch", async () => {
  const dir = tree(), out = join(dir, "ws");
  try {
    const r = await exportSheets("de", out, dir);
    assert.deepEqual(r.files.map(([f, n]) => [f.slice(out.length + 1), n]), [["de.csv", 10], ["de-1-shell-mails.csv", 8], ["de-2-docs.csv", 0], ["de-3-content.csv", 2], ["de-4-server.csv", 0]]);
    const rows = parseCsv(readFileSync(join(out, "de.csv"), "utf8"));
    assert.deepEqual(rows[0], COLS);
    assert.deepEqual(rows.slice(1).map((x) => x[1]), ["shell", "shell", "shell", "shell", "shell", "shell", "mails", "mails", "content", "content"]);   // Reihenfolge der Teile
    const byKey = Object.fromEntries(rows.slice(1).map((x) => [x[0], x]));
    assert.equal(byKey["mail.hi.body"][3], "Line one\nLine two");               // Zeilenumbruch übersteht CSV
    assert.match(byKey["rail.tools"][7], /^\d+$/);                              // Leiste: knapp, mit max
    assert.match(byKey["rail.tools"][8], /same English as p\.tools/);   // die erste Zeile mit diesem Englisch
    assert.match(byKey["p.read"][8], /keep markers <0>/);
    // Ausfüllen: gültig, ungültig (Platzhalter), Mehrzahl, Mail, und eine Zeile leer, aber gleiches Englisch.
    const fill = { "rail.tools": "Werkzeuge", "p.read": "Lies <0>das</0>, {n}.", "x.hello": "Hallo {nom}", "x.files.one": "{count} Datei", "x.files.other": "{count} Dateien",
      "mail.hi.subject": "Hallo {name}", "mail.hi.body": "Zeile eins\nZeile zwei" };
    const filled = rows.map((x, i) => i === 0 ? x : (fill[x[0]] !== undefined ? Object.assign([...x], { 4: fill[x[0]] }) : x));
    writeFileSync(join(out, "de.csv"), toCsv(filled));
    const m = await mergeSheets("de", [join(out, "de.csv")], { fillSame: true }, dir);
    assert.deepEqual(m.report.invalid.map((x) => x.split(":")[0]), ["x.hello"]);
    assert.equal(m.report.filled, 2);                                              // p.tools und cat.tools.title wie rail.tools
    const ui = JSON.parse(readFileSync(join(dir, "assets", "i18n", "de.json"), "utf8")), mail = JSON.parse(readFileSync(join(dir, "api", "i18n", "de.json"), "utf8"));
    assert.deepEqual(ui["rail.tools"], { text: "Werkzeuge", src: hashOf("Tools") });
    assert.equal(ui["p.tools"].text, "Werkzeuge"); assert.equal(ui["x.hello"], undefined);
    assert.deepEqual(mail["mail.hi.body"], { text: "Zeile eins\nZeile zwei", src: hashOf("Line one\nLine two") });
    assert.equal(ui["mail.hi.body"], undefined);                                  // Mails nur im Wörterbuch des Dienstes
    assert.deepEqual(m.check.missing, ["cat.tools.a.title", "x.hello"]);
    // Das Englische ändert sich: dieselbe Übersetzung ist jetzt veraltet und kommt im nächsten Blatt mit status stale.
    writeFileSync(join(dir, "a.html"), readFileSync(join(dir, "a.html"), "utf8").replace(">Tools</a>", ">Tool box</a>").replace(">Tools</b>", ">Tool box</b>"));
    const again = parseCsv(readFileSync((await exportSheets("de", out, dir)).files[0][0], "utf8"));
    const row = again.find((x) => x[0] === "rail.tools");
    assert.equal(row[2], "stale"); assert.equal(row[4], "Werkzeuge");
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("docs-seiten: export als vorlage mit kürzel, merge nur übersetztes, docs-dev mit, status und stamp", () => {
  const dir = mkdtempSync(join(tmpdir(), "entrosana-docsheet-")), out = join(dir, "ws");
  try {
    for (const d of ["docs-site", "docs-dev"]) {
      mkdirSync(join(dir, d, "how-to"), { recursive: true });
      writeFileSync(join(dir, d, "pages.json"), JSON.stringify({ groups: [{ title: "How to", items: [{ key: "how-to/a", label: "A" }, { key: "how-to/b", label: "B" }] }] }));
      writeFileSync(join(dir, d, "how-to", "a.md"), "# A\n\nLede.\n\nBody.\n"); writeFileSync(join(dir, d, "how-to", "b.md"), "# B\n\nLede.\n");
    }
    const e = exportDocs("de", out, dir);
    assert.equal(e.rows.length, 4);
    const f = join(out, "docs-de", "docs-site", "how-to", "a.md");
    assert.match(readFileSync(f, "utf8"), /^<!-- i18n-src: [0-9a-f]{8} -->\n# A/);
    writeFileSync(f, readFileSync(f, "utf8").replace("# A", "# A auf Deutsch").replace("Body.", "Text."));
    const m = mergeDocs("de", out, {}, dir);
    assert.deepEqual(m.done.sort(), ["docs-dev/de/how-to/a.md", "docs-site/de/how-to/a.md"]);   // docs-dev gleich: mit
    assert.equal(m.skipped.filter((s) => /still English/.test(s)).length, 3);
    assert.deepEqual(status("de", dir).map((r) => r.status), ["ok", "missing", "ok", "missing"]);
    writeFileSync(join(dir, "docs-site", "how-to", "a.md"), "# A\n\nLede.\n\nBody, changed.\n");
    assert.equal(status("de", dir)[0].status, "stale");
    stamp("de", "docs-site/how-to/a", dir);
    assert.equal(status("de", dir)[0].status, "ok");
    assert.ok(existsSync(join(dir, "docs-dev", "de", "how-to", "a.md")));
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
