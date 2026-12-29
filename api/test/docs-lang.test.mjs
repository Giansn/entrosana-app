// docs-lang.test.mjs — Docs je Sprache mit Rückfall auf Englisch, Seite für Seite (i18n, 2026-12-01).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sitePage, siteIndex, siteStamp, pageFile, manifest, docLangs, docPath } from "../../docs-render.mjs";
import { hashOf, lookupOf, sitemapXml } from "../../i18n-html.mjs";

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
    const page = (key, lang, o = {}) => sitePage(root, key, SHELL, Object.assign({ lang }, o));
    assert.match(page("how-to/propose", "de"), /<html lang="de" data-i18n-fixed="de">[\s\S]*Ein Modul vorschlagen[\s\S]*Schick es\./);
    const erase = page("how-to/erase", "de");                                      // fehlt auf Deutsch: Text englisch, mit Hinweis
    assert.match(erase, /<html lang="de"[\s\S]*This page is not translated yet[\s\S]*Gone\./);
    for (const l of ["en", "", null, "../de", "DE", "deu"]) assert.equal(page("how-to/propose", l), page("how-to/propose"), String(l));
    // Mit Wörterbuch: Navigation und Texte des Renderers übersetzt, nur über passendem Englisch.
    const dict = { "docs.untranslated": { text: "Noch nicht übersetzt.", src: hashOf("This page is not translated yet; it is shown in English.") } };
    assert.match(page("how-to/erase", "de", { dict: lookupOf(dict) }), /Noch nicht übersetzt\./);
    // Zwei Sprachen an: Umschalter mit Verweisen und hreflang.
    const two = sitePage(root, "how-to/propose", SHELL.replace("</title>", "</title></head><div>{{langs}}</div>"), { lang: "de", langs: ["en", "de"], host: "docs.example" });
    assert.match(two, /<a class="rail__langbtn" href="\/how-to\/propose" hreflang="en"[^>]*>EN<\/a><a class="rail__langbtn" href="\/de\/how-to\/propose" hreflang="de"[^>]*aria-current="true">DE<\/a>/);
    assert.match(two, /<link rel="alternate" hreflang="de" href="https:\/\/docs\.example\/de\/how-to\/propose">/);
    // Was es auf Deutsch noch nicht gibt, gibt sich auch nicht dafür aus (F10, 28.12.): kein Verweis auf eine deutsche Fassung, und die gültige Adresse ist die englische.
    const HEAD = SHELL.replace("</title>", '</title><link rel="canonical" href="https://docs.example{{path}}"></head>');
    for (const base of ["", "/docs"]) for (const lang of ["en", "de"]) { const o = { lang, langs: ["en", "de"], host: "docs.example", base }, own = lang === "de" ? "/de" : "";
      const done = sitePage(root, "how-to/propose", HEAD, o), open = sitePage(root, "how-to/erase", HEAD, o);
      assert.ok(done.includes(`<link rel="canonical" href="https://docs.example${base}${own}/how-to/propose">`) && done.includes(`hreflang="de" href="https://docs.example${base}/de/how-to/propose"`), base + " " + lang);
      assert.ok(open.includes(`<link rel="canonical" href="https://docs.example${base}/how-to/erase">`) && !/rel="alternate"/.test(open), base + " " + lang + ": " + open.slice(0, 400)); }
    assert.deepEqual(["index", "how-to/propose", "how-to/erase"].map((k) => docLangs(root, "docs-site", k, ["en", "de", "es"])), [["en"], ["en", "de"], ["en"]]);
    const list = sitemapXml("docs.example", ["how-to/propose", "how-to/erase"], (k) => docLangs(root, "docs-site", k, ["en", "de"]), (h, k, l) => "https://" + h + docPath(k, l));
    assert.deepEqual([...list.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ["https://docs.example/how-to/propose", "https://docs.example/de/how-to/propose", "https://docs.example/how-to/erase"]);
    assert.ok(/<urlset [^>]*xmlns:xhtml=/.test(list) && /\/how-to\/erase<\/loc><\/url>/.test(list), list);
    assert.equal(pageFile(root, "docs-site", "how-to/propose", "de").lang, "de");
    assert.equal(pageFile(root, "docs-site", "how-to/propose", "es").lang, "en");
    const idx = siteIndex(root, { lang: "de" });
    assert.equal(idx.find((p) => p.path === "/de/how-to/propose").title, "Ein Modul vorschlagen");
    assert.equal(idx.find((p) => p.path === "/de/how-to/erase").title, "Erase");
    assert.notEqual(siteStamp(root, "docs-site", "de"), siteStamp(root, "docs-site"));    // übersetzte Dateien zählen im Stempel
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("docs: jede echte seite ohne übersetzung zeigt mit lang=de denselben text wie englisch, nur mit /de/-verweisen und hinweis", () => {
  const shell = readFileSync(join(ROOT, "docs-site", "shell.html"), "utf8");
  const keys = manifest(ROOT, "docs-site").flat.map((p) => p.key);
  assert.ok(keys.length > 5);
  const article = (h) => /<article class="doc"[^>]*>([\s\S]*?)<\/article>/.exec(h)[1];
  for (const k of keys) {
    if (pageFile(ROOT, "docs-site", k, "de").lang !== "en") continue;   // sobald es übersetzte Seiten gibt, gelten nur die übrigen
    const en = sitePage(ROOT, k, shell), de = sitePage(ROOT, k, shell, { lang: "de" });
    assert.equal(article(de).replace(/<p class="note note--idle">This page is not translated yet; it is shown in English\.<\/p>\n/, "").replace(/href="\/de\//g, 'href="/').replace(/href="\/de"/g, 'href="/"').replace(/([?&])lang=de/g, "").replace(/\?"/g, '"'), article(en), k);
    assert.match(de, /<article class="doc" lang="en">/);
  }
});

// Die Texte sind auf docs.entrosana.app (Docs an der Wurzel) und auf dem Atrium (Docs unter /docs) dieselben und
// schreiben Verweise ohne Präfix; der Renderer setzt es davor (2026-12-27, vorher führten sie auf dem Atrium ins Leere).
test("docs: jeder verweis einer seite führt auf eine seite, auch auf dem atrium unter /docs", () => {
  for (const s of [{ dir: "docs-site", shell: "docs-site", base: "" }, { dir: "docs-dev", shell: "atrium-site", base: "/docs" }, { dir: "atrium-site", navDir: "docs-dev", shell: "atrium-site", base: "/docs" }]) {
    const shell = readFileSync(join(ROOT, s.shell, "shell.html"), "utf8");
    const known = new Set(["/", ...manifest(ROOT, s.navDir || s.dir).flat.map((p) => p.key === "index" ? s.base || "/" : s.base + "/" + p.key)]);
    for (const lang of ["en", "de", "es"]) {
      const dead = new Set(), pages = {}; let seen = 0, marks = 0;
      for (const { key } of manifest(ROOT, s.dir).flat) {
        const html = sitePage(ROOT, key, shell, { dir: s.dir, navDir: s.navDir, base: s.base, lang });
        for (const [, u] of html.matchAll(/<a [^>]*href="(\/(?!\/|assets\/)[^"#?]*)/g)) { seen++; if (!known.has(lang === "en" ? u : u.replace(s.base + "/" + lang, s.base) || "/")) dead.add(u); }
      }
      // Und jeder Verweis auf eine Überschrift führt zu einer, die es in dieser Sprache gibt: ihre Adresse entsteht aus ihrem Wortlaut (2026-12-29).
      const pre = s.base + (lang === "en" ? "" : "/" + lang); for (const dir of new Set([s.dir, s.navDir || s.dir])) for (const { key } of manifest(ROOT, dir).flat) pages[key === "index" ? "" : "/" + key] ??= sitePage(ROOT, key, shell, { dir, navDir: s.navDir, base: s.base, lang });
      for (const [at, html] of Object.entries(pages)) for (const [, u, mark] of html.matchAll(/<a [^>]*href="([^"#]*)#([^"]+)"/g)) {
        const to = u ? (u.startsWith(pre) ? u.slice(pre.length).replace(/^\/$/, "") : null) : at; if (to === null || !(to in pages)) continue; marks++; if (!pages[to].includes(`id="${mark}"`)) dead.add(at + " → " + u + "#" + mark); }
      assert.ok(marks > 200, s.dir + " " + lang + ": " + marks + " links to a heading");
      assert.ok(seen > 20, s.dir + " " + lang + ": " + seen + " links seen");
      assert.deepEqual([...dead], [], s.dir + " " + lang);
    }
  }
});
