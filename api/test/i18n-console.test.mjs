// i18n-console.test.mjs — die Schlüssel überleben die Konsole (i18n, 2026-12-01).
// Die Konsole :8396 (admin-app.py page_write, auch von admin-modules-ux.py :8397 benutzt) schreibt
// englischen Text direkt in die Seiten. Hier läuft ihr echter Code gegen eine gestellte Seite mit
// Schlüsseln wie in den echten (nicht gegen deren Text: den ändert die Konsole, und ein Test, der an
// ihm hängt, hielte in tools/hub-sync.sh den Neustart der API auf) in einem eigenen HOME: ein Text wird
// umgeschrieben, einer vergrössert (Grössenhülle), einer geleert, einer bekommt ein <br>.
// Danach müssen alle data-i18n-Attribute noch stehen, das neue Englisch gesammelt werden (neues src,
// also «veraltet» für jede Übersetzung) und eine alte Übersetzung nicht mehr über dem neuen Text landen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { extract, apply, lookupOf, hashOf } from "../../i18n-html.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = "contribute.html";
const FIXTURE = `<!DOCTYPE html>
<html lang="en">
<head>
<title data-i18n="page.contribute.title">Contribute | entrosana</title>
<meta name="description" content="Bring a module." data-i18n-attr="content:page.contribute.desc">
</head>
<body>
<a class="vh" href="#main" data-i18n="a11y.skip">Skip to content</a>
<aside class="rail"><a class="rail__item" href="/tools" data-i18n="rail.tools"><span class="rail__glyph"><svg><path d="M1 1"/></svg></span> Tools <span class="rail__count">2</span></a></aside>
<main id="main">
  <section class="block hair">
    <span class="eyebrow" data-i18n="page.contribute.eyebrow">Contribute</span>
    <h1 class="work__h" data-i18n="page.contribute.bringAModuleTool">Bring a module, tool, idea or a careful reading.</h1>
    <p class="work__sub" data-i18n-rich="page.contribute.theHubIsOpen">The Hub is open under <a href="/guidelines">our guidelines</a>.</p>
    <a class="btn" href="/contribute/submit" data-i18n="page.contribute.proposeAModule">Propose a module</a>
    <h2 data-i18n="page.contribute.goodToKnow">Good to know</h2>
    <p data-i18n="page.contribute.twoLines">One line</p>
  </section>
</main>
</body>
</html>
`;
const py = spawnSync("python3", ["--version"]);

test("konsole: page_write lässt data-i18n stehen, neues Englisch wird veraltet gemeldet", { skip: py.status !== 0 && "python3 fehlt" }, async () => {
  const home = mkdtempSync(join(tmpdir(), "i18n-console-"));
  try {
    mkdirSync(join(home, "entrosana-app"), { recursive: true });
    writeFileSync(join(home, "entrosana-app", PAGE), FIXTURE);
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
d = idx("One line")
texts[a] = "Bring a module or an idea."
texts[c] = ""
texts[d] = "One line<br>and a second"
texts[idx("2")] = "3"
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
    assert.equal(got["rail.tools"], "Tools");                        // der Zähler daneben änderte sich, der Schlüssel nicht
    assert.match(after, /Tools <span class="rail__count">3<\/span>/);
    assert.equal(got["page.contribute.twoLines"], "One line");       // nach einem <br> gilt der erste Teil; der Rest ist ohne
    const { findings } = await import("../../tools/i18n-lint.mjs");  // Schlüssel, und tools/i18n-lint.mjs meldet ihn
    assert.deepEqual(findings(after).map((x) => x.text), ["and a second"]);
    // Eine Übersetzung zum alten Englisch landet nicht über dem neuen Text; die zum unveränderten schon.
    const dict = { [changed[0]]: { text: "Bring ein Modul …", src: hashOf(old[changed[0]]) }, [sized]: { text: "Ein Modul vorschlagen", src: hashOf("Propose a module") } };
    const de = apply(after, lookupOf(dict));
    assert.match(de, /Bring a module or an idea\./);
    assert.match(de, /<span class="fs-lg">Ein Modul vorschlagen<\/span>/);
    // Mit showStale (SHOW_STALE in serve.mjs) erscheint auch die alte Übersetzung.
    assert.match(apply(after, lookupOf(dict, { showStale: true })), /Bring ein Modul …/);
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
