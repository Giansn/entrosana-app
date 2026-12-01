#!/usr/bin/env node
// i18n-docs.mjs — Docs-Seiten als ganze Dateien übersetzen (i18n, 2026-12-01).
//
// Eine übersetzte Seite liegt als <dir>/<lang>/<key>.md neben dem Englischen (docs-render.mjs liest sie,
// sonst gilt je Seite das Englische). Ihre erste Zeile trägt das Kürzel des englischen Originals, aus dem sie
// entstand: <!-- i18n-src: 1a2b3c4d -->. Ändert jemand das Englische (Konsole, Docs-Editor), meldet status
// die Seite als veraltet; nach dem Nachführen setzt stamp das Kürzel neu.
// docs-dev/ ist die Entwicklungskopie von docs-site/: ist das Englische einer Seite in beiden gleich, geht
// eine Übersetzung beim merge in beide (sonst nur in den Ordner, aus dem sie exportiert wurde).
//
//   status [--lang de]                   je Seite ok | stale | missing, Wörter, Abweichungen docs-dev
//   export --lang de [--out DIR]         DIR/docs-de/<dir>/<key>.md: vorhandene Übersetzung, sonst das
//                                        Englische mit Kürzel als Vorlage zum Überschreiben; dazu DIR/de-docs-pages.csv
//   merge --lang de [--dry] DIR          übersetzte Dateien aus DIR/docs-de/ zurück ins Repo (nur, was nicht mehr
//                                        das Englische ist)
//   stamp --lang de <dir>/<key>          Kürzel einer übersetzten Seite auf das heutige Englisch setzen
// Vorgabe für DIR: ~/entrosana-i18n/worksheets/app (ausserhalb des öffentlichen Repos).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname, relative } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { manifest, docSrc, docHash } from "../docs-render.mjs";
import { toCsv } from "./i18n-sheet.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DIRS = ["docs-site", "docs-dev", "atrium-site"];
const stampLine = (h) => `<!-- i18n-src: ${h} -->\n`;
const body = (t) => String(t).replace(/^<!--\s*i18n-src:[^>]*-->\s*\n?/, "");
const words = (t) => body(t).replace(/```[\s\S]*?```/g, "").split(/\s+/).filter(Boolean).length;

export function status(lang, root = ROOT) {
  const out = [];
  for (const dir of DIRS) {
    if (!existsSync(join(root, dir, "pages.json"))) continue;
    for (const p of manifest(root, dir).flat) {
      const enF = join(root, dir, p.key + ".md"); if (!existsSync(enF)) continue;
      const en = readFileSync(enF, "utf8"), trF = join(root, dir, lang, p.key + ".md");
      let st = "missing";
      if (existsSync(trF)) st = docSrc(readFileSync(trF, "utf8")) === docHash(en) ? "ok" : "stale";
      let dev = "";
      if (dir === "docs-site" && existsSync(join(root, "docs-dev", p.key + ".md"))) {
        const devEn = readFileSync(join(root, "docs-dev", p.key + ".md"), "utf8"), devTr = join(root, "docs-dev", lang, p.key + ".md");
        if (devEn !== en) dev = "docs-dev English differs";
        else if (existsSync(trF) && (!existsSync(devTr) || readFileSync(devTr, "utf8") !== readFileSync(trF, "utf8"))) dev = "docs-dev copy missing or different";
      }
      out.push({ dir, key: p.key, label: p.label, status: st, words: words(en), file: relative(root, trF), dev });
    }
  }
  return out;
}

export function exportDocs(lang, out, root = ROOT) {
  const rows = status(lang, root), base = join(out, `docs-${lang}`);
  for (const r of rows) {
    const en = readFileSync(join(root, r.dir, r.key + ".md"), "utf8"), f = join(base, r.dir, r.key + ".md");
    mkdirSync(dirname(f), { recursive: true });
    const tr = join(root, r.file);
    writeFileSync(f, existsSync(tr) ? readFileSync(tr, "utf8") : stampLine(docHash(en)) + en);
  }
  const csv = join(out, `${lang}-docs-pages.csv`);
  writeFileSync(csv, toCsv([["dir", "key", "label", "status", "words", "worksheet_file", "repo_file", "notes"],
    ...rows.map((r) => [r.dir, r.key, r.label, r.status, r.words, relative(out, join(base, r.dir, r.key + ".md")), r.file,
      [r.dev, r.status === "stale" ? "English changed since this translation; update it, then keep the first line as it is (merge restamps)" : "",
       "keep headings, code blocks, API paths and field names; links to /… stay as they are (the renderer adds the language)"].filter(Boolean).join("; ")])]));
  return { rows, base, csv };
}

export function mergeDocs(lang, from, { dry = false } = {}, root = ROOT) {
  const done = [], skipped = [];
  const base = join(from, `docs-${lang}`);
  for (const dir of DIRS) {
    const d = join(base, dir); if (!existsSync(d)) continue;
    const walk = (p) => readdirSync(p).flatMap((n) => statSync(join(p, n)).isDirectory() ? walk(join(p, n)) : n.endsWith(".md") ? [join(p, n)] : []);
    for (const f of walk(d)) {
      const key = relative(d, f).replace(/\.md$/, ""), enF = join(root, dir, key + ".md");
      if (!existsSync(enF)) { skipped.push(`${dir}/${key}: no English page`); continue; }
      const en = readFileSync(enF, "utf8"), tr = readFileSync(f, "utf8");
      if (body(tr).trim() === body(en).trim()) { skipped.push(`${dir}/${key}: still English`); continue; }
      const text = docSrc(tr) ? tr : stampLine(docHash(en)) + tr;   // ohne Kürzel: gilt als Übersetzung des heutigen Englisch
      const targets = [join(root, dir, lang, key + ".md")];
      if (dir === "docs-site" && existsSync(join(root, "docs-dev", key + ".md")) && readFileSync(join(root, "docs-dev", key + ".md"), "utf8") === en) targets.push(join(root, "docs-dev", lang, key + ".md"));
      for (const t of targets) { if (!dry) { mkdirSync(dirname(t), { recursive: true }); writeFileSync(t, text); } done.push(relative(root, t)); }
    }
  }
  return { done, skipped };
}

export function stamp(lang, path, root = ROOT) {
  const [dir, ...rest] = path.split("/"), key = rest.join("/").replace(/\.md$/, "");
  const tr = join(root, dir, lang, key + ".md"), en = readFileSync(join(root, dir, key + ".md"), "utf8");
  writeFileSync(tr, stampLine(docHash(en)) + body(readFileSync(tr, "utf8")));
  return relative(root, tr);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), cmd = args[0];
  const opt = (n) => { const i = args.indexOf(n); return i > 0 ? args[i + 1] : null; };
  const lang = opt("--lang") || "de";
  const def = join(homedir(), "entrosana-i18n", "worksheets", "app");
  if (cmd === "status") {
    const rows = status(lang), n = (s) => rows.filter((r) => r.status === s).length;
    for (const r of rows) console.log(`${r.status.padEnd(7)} ${r.dir}/${r.key} (${r.words} words)${r.dev ? "  · " + r.dev : ""}`);
    console.log(`${lang}: ${n("ok")} ok · ${n("stale")} stale · ${n("missing")} missing · ${rows.reduce((a, r) => a + r.words, 0)} words in all`);
    process.exit(n("stale") ? 1 : 0);
  } else if (cmd === "export") {
    const r = exportDocs(lang, opt("--out") || def);
    console.log(`${r.rows.length} pages → ${r.base}\n${r.csv}`);
  } else if (cmd === "merge") {
    const dir = args.filter((a) => !a.startsWith("--") && a !== lang && a !== "merge").pop() || def;
    const r = mergeDocs(lang, dir, { dry: args.includes("--dry") });
    for (const f of r.done) console.log("wrote " + f);
    for (const s of r.skipped) console.log("skip  " + s);
  } else if (cmd === "stamp") {
    console.log("stamped " + stamp(lang, args.filter((a) => !a.startsWith("--") && a !== lang && a !== "stamp").pop()));
  } else { console.error("usage: i18n-docs.mjs status|export|merge|stamp --lang de …"); process.exit(2); }
}
