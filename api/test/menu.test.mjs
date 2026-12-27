// menu.test.mjs — jede Seite trägt dieselbe Leiste wie modules.html, und das Werkzeug, das sie verteilt, fasst sonst nichts an
// (2026-12-27). Vorher stand die Leiste in sechzehn Dateien und dazu veraltet in tools/build.py.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pages, withMenu, SOURCE } from "../../tools/menu.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), read = (f) => readFileSync(join(ROOT, f), "utf8");

test("leiste: jede seite trägt die leiste von modules.html (sonst: node tools/menu.mjs)", () => {
  const all = pages(ROOT);
  assert.ok(all.length >= 16, "Seiten mit der Leiste: " + all.length);
  assert.deepEqual(all.filter((p) => !p.same).map((p) => p.file), []);
});

test("leiste: ein neuer eintrag kommt an, der aktive eintrag, das «+» und der rest der seite bleiben", () => {
  const link = '<a class="rail__item" href="/neu" data-i18n="rail.neu">Preis: $& $1</a>', source = read(SOURCE).replace('    <a class="rail__item" href="/contribute"', () => `    ${link}\n    <a class="rail__item" href="/contribute"`);
  const active = (s) => [...s.matchAll(/<a class="rail__item is-active" href="([^"]+)" aria-current="page"/g)].map((m) => m[1]);
  const outside = (s) => s.replace(/[ \t]*<aside class="rail seam">[\s\S]*?<\/aside>/, "");
  for (const { file } of pages(ROOT)) {
    const before = read(file), after = withMenu(before, source);
    assert.equal(after.split(link).length - 1, 1, file + ": der neue Eintrag");
    assert.deepEqual(active(after), active(before), file + ": der aktive Eintrag");
    assert.equal(/id="btn-add-project"/.test(after), file === "project.html", file + ": das «+»");
    assert.equal((after.match(/rail__plus/g) || []).length, 1, file);
    assert.equal(outside(after), outside(before), file + ": ausserhalb der Leiste");
    assert.equal(withMenu(after, source), after, file + ": ein zweiter Lauf ändert nichts mehr");
  }
});

test("leiste: fällt der eintrag weg, der auf einer seite aktiv ist, hält das werkzeug an, statt die marke zu verlieren", () => {
  const source = read(SOURCE).replace('href="/tools"', 'href="/werkzeuge"');
  assert.throws(() => withMenu(read("tools.html"), source), /\/tools steht nicht mehr in der Leiste/);
});

test("leiste: der aufruf schreibt nur, was abweicht, mit --check gar nichts, und geht auch über eine symbolische verknüpfung", () => {
  const dir = mkdtempSync(join(tmpdir(), "leiste-")), real = join(dir, "echt"), link = join(dir, "link");
  try {
    mkdirSync(join(real, "tools"), { recursive: true }); cpSync(join(ROOT, "tools", "menu.mjs"), join(real, "tools", "menu.mjs")); symlinkSync(real, link);
    const old = read("tools.html").replace(" Running Services ", " Alter Name "); assert.notEqual(old, read("tools.html"));
    writeFileSync(join(real, SOURCE), read(SOURCE)); writeFileSync(join(real, "me.html"), read("me.html")); writeFileSync(join(real, "tools.html"), old); writeFileSync(join(real, "start.html"), "<p>ohne Leiste</p>");
    const run = (...args) => { const r = spawnSync(process.execPath, [join(link, "tools", "menu.mjs"), ...args], { encoding: "utf8" }); return [r.status, r.stdout.trim().split("\n")]; };
    assert.deepEqual(run("--check"), [1, ["tools.html: weicht ab", "3 Seiten mit der Leiste, 1 weichen ab"]]);
    assert.equal(readFileSync(join(real, "tools.html"), "utf8"), old, "--check hat geschrieben");
    assert.deepEqual(run(), [0, ["tools.html: Leiste ersetzt", "3 Seiten mit der Leiste, 1 ersetzt"]]);
    assert.equal(readFileSync(join(real, "tools.html"), "utf8"), read("tools.html"), "die Seite ist nicht wieder wie die übrigen");
    assert.deepEqual(run("--check"), [0, ["3 Seiten mit der Leiste, 0 weichen ab"]]);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
