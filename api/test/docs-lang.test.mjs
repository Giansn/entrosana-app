// docs-lang.test.mjs — Docs je Sprache mit Rückfall auf Englisch, Seite für Seite (i18n, 2026-12-01).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sitePage, siteIndex, siteStamp, pageFile, manifest } from "../../docs-render.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHELL = `<!DOCTYPE html>\n<html lang="en">\n<title>{{titletag}}</title><main>{{content}}</main>`;

test("docs: übersetzte seite aus <dir>/<lang>/, sonst je seite das englische", () => {
  const root = mkdtempSync(join(tmpdir(), "entrosana-docs-"));
  try {
    mkdirSync(join(root, "docs-site", "how-to"), { recursive: true }); mkdirSync(join(root, "docs-site", "de", "how-to"), { recursive: true });
    writeFileSync(join(root, "docs-site", "pages.json"), JSON.stringify({ groups: [{ title: "Overview", items: [{ key: "index", label: "Overview" }] },
      { title: "How to", items: [{ key: "how-to/propose", label: "Propose" }, { key: "how-to/erase", label: "Erase" }] }] }));
    writeFileSync(join(root, "docs-site", "index.md"), "# Overview\n\nThe Hub.\n\nEnglish body.\n");
    writeFileSync(join(root, "docs-site", "how-to", "propose.md"), "# Propose a module\n\nLede.\n\nSend it.\n");
    writeFileSync(join(root, "docs-site", "how-to", "erase.md"), "# Erase\n\nLede.\n\nGone.\n");
    writeFileSync(join(root, "docs-site", "de", "how-to", "propose.md"), "# Ein Modul vorschlagen\n\nKurz.\n\nSchick es.\n");
    const page = (key, lang) => sitePage(root, key, SHELL, { lang });
    assert.match(page("how-to/propose", "de"), /<html lang="de">[\s\S]*Ein Modul vorschlagen[\s\S]*Schick es\./);
    assert.match(page("how-to/erase", "de"), /<html lang="en">[\s\S]*Gone\./);          // fehlt auf Deutsch: Englisch
    assert.equal(page("index", "de"), page("index"));
    for (const l of ["es", "en", "", null, "../de", "DE"]) assert.equal(page("how-to/propose", l), page("how-to/propose"), String(l));
    assert.equal(pageFile(root, "docs-site", "how-to/propose", "de").lang, "de");
    assert.equal(pageFile(root, "docs-site", "how-to/propose", "es").lang, "en");
    const idx = siteIndex(root, { lang: "de" });
    assert.equal(idx.find((p) => p.path === "/how-to/propose").title, "Ein Modul vorschlagen");
    assert.equal(idx.find((p) => p.path === "/how-to/erase").title, "Erase");
    assert.notEqual(siteStamp(root, "docs-site", "de"), siteStamp(root, "docs-site"));    // übersetzte Dateien zählen im Stempel
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("docs: jede echte seite ohne übersetzung ist mit lang=de dieselbe wie englisch (trockenlauf)", () => {
  const shell = readFileSync(join(ROOT, "docs-site", "shell.html"), "utf8");
  const keys = manifest(ROOT, "docs-site").flat.map((p) => p.key);
  assert.ok(keys.length > 5);
  for (const k of keys) {
    if (pageFile(ROOT, "docs-site", k, "de").lang !== "en") continue;   // sobald es übersetzte Seiten gibt, gelten nur die übrigen
    assert.equal(sitePage(ROOT, k, shell, { lang: "de" }), sitePage(ROOT, k, shell), k);
  }
});
