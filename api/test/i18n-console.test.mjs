// i18n-console.test.mjs — die Schlüssel überleben die Konsole (i18n, 2026-12-01).
// Die Konsole :8396 (admin-app.py page_write, auch von admin-modules-ux.py :8397 benutzt) schreibt
// englischen Text direkt in die Seiten. Hier läuft ihr echter Code gegen eine Kopie einer Seite in
// einem eigenen HOME: ein Text wird umgeschrieben, einer vergrössert (Grössenhülle), einer geleert.
// Danach müssen alle data-i18n-Attribute noch stehen, das neue Englisch gesammelt werden (neues src,
// also «veraltet» für jede Übersetzung) und eine alte Übersetzung nicht mehr über dem neuen Text landen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { extract, apply, lookupOf, hashOf } from "../../i18n-html.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "contribute.html";
const py = spawnSync("python3", ["--version"]);

test("konsole: page_write lässt data-i18n stehen, neues Englisch wird veraltet gemeldet", { skip: py.status !== 0 && "python3 fehlt" }, () => {
  const home = mkdtempSync(join(tmpdir(), "i18n-console-"));
  try {
    mkdirSync(join(home, "entrosana-app"), { recursive: true });
    copyFileSync(join(ROOT, PAGE), join(home, "entrosana-app", PAGE));
    const before = readFileSync(join(home, "entrosana-app", PAGE), "utf8");
    const keysBefore = extract(before).map((e) => e.key);
    // Drei Textstellen unter Schlüsseln: eine umschreiben, eine auf «lg» setzen, eine leeren.
    const script = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("aa", ${JSON.stringify(join(ROOT, "admin-app.py"))})
aa = importlib.util.module_from_spec(spec); spec.loader.exec_module(aa)
src, st = aa.page_read(${JSON.stringify(PAGE)})
texts = [s["text"] for s in st]
def idx(t):
    return next(i for i, x in enumerate(texts) if x == t)
a = idx("Bring a module, tool, idea or a careful reading.")
b = idx("Propose a module")
c = idx("Good to know")
texts[a] = "Bring a module or an idea."
texts[c] = ""
aa.page_write(${JSON.stringify(PAGE)}, texts, {str(b): "lg"})
print(json.dumps([a, b, c]))
`;
    const r = spawnSync("python3", ["-c", script], { env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const after = readFileSync(join(home, "entrosana-app", PAGE), "utf8");
    assert.notEqual(after, before);
    // Jedes Attribut steht noch, in derselben Zahl.
    const attrs = (s) => (s.match(/data-i18n(-rich|-attr)?="[^"]*"/g) || []).join("\n");
    assert.equal(attrs(after), attrs(before));
    const got = Object.fromEntries(extract(after).filter((e) => !e.error).map((e) => [e.key, e.text]));
    const old = Object.fromEntries(extract(before).map((e) => [e.key, e.text]));
    const changed = Object.keys(old).filter((k) => old[k] === "Bring a module, tool, idea or a careful reading.");
    assert.equal(changed.length, 1);
    assert.equal(got[changed[0]], "Bring a module or an idea.");   // neues Englisch, also neues src
    assert.notEqual(hashOf(got[changed[0]]), hashOf(old[changed[0]]));
    const sized = Object.keys(old).find((k) => old[k] === "Propose a module");
    assert.equal(got[sized], "Propose a module");                  // Text in der Grössenhülle wird gefunden
    assert.match(after, /<span class="fs-lg">Propose a module<\/span>/);
    assert.equal(extract(after).filter((e) => e.error).length, 0);   // das geleerte Feld ist kein Fehler
    assert.deepEqual(extract(after).map((e) => e.key).filter((k) => !keysBefore.includes(k)), []);
    // Eine Übersetzung zum alten Englisch landet nicht über dem neuen Text; die zum unveränderten schon.
    const dict = { [changed[0]]: { text: "Bring ein Modul …", src: hashOf(old[changed[0]]) }, [sized]: { text: "Ein Modul vorschlagen", src: hashOf("Propose a module") } };
    const de = apply(after, lookupOf(dict));
    assert.match(de, /Bring a module or an idea\./);
    assert.match(de, /<span class="fs-lg">Ein Modul vorschlagen<\/span>/);
    // Mit showStale (SHOW_STALE in serve.mjs) erscheint auch die alte Übersetzung.
    assert.match(apply(after, lookupOf(dict, { showStale: true })), /Bring ein Modul …/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
