#!/usr/bin/env node
// i18n-check.mjs — Stand der Übersetzungen gegen das Englische (i18n, 2026-12-01).
//
// Das Englische wird frisch aus Seiten, Skripten, Katalog, Checklisten und Mails gelesen (dieselbe
// Sammlung wie tools/i18n-extract.mjs), nicht aus en.json: die Konsole :8396 ändert Texte stündlich,
// en.json kann hinterherhinken (das meldet der Lauf als Hinweis). Für jede Sprache werden beide
// Wörterbücher zusammen geprüft, assets/i18n/<sprache>.json (Oberfläche, Katalog, Docs-Navigation)
// und api/i18n/<sprache>.json (Mails); ein Schlüssel im falschen Wörterbuch zählt als fehlend:
//   missing  Schlüssel ohne Übersetzung (fehlt, oder Text leer)
//   stale    Übersetzung zu einem Englisch, das sich seither geändert hat: ihr src ist nicht
//            mehr das src des Englischen; eine Übersetzung als blosse Zeichenkette ohne src
//            zählt auch dazu, weil niemand weiss, zu welchem Englisch sie gehört
//   invalid  Übersetzung, die so nicht gezeigt würde oder etwas kaputt macht: {platzhalter} oder
//            Marken <0>…</0> anders als im Englischen, andere HTML-Tags als im Englischen
//   orphan   Schlüssel, die es im Englischen nicht mehr gibt (laufen nicht mit, schaden nicht)
// Form eines Eintrags: "rail.tools": { "text": "Werkzeuge", "src": "<src aus en.json>" }.
// Die Docs-Seiten selbst (ganze Markdown-Dateien) prüft tools/i18n-docs.mjs.
//
// Aufruf:  node tools/i18n-check.mjs [--lang de] [--list] [--json]
// Ausgang 1, wenn eine Sprache missing, stale oder invalid hat, sonst 0; Fehler in der Sammlung: 2.
// Bewusst nirgends eingehängt (nicht in hub-sync, nicht in den Tests): eine halbe Übersetzung
// darf nie den Abgleich oder einen Neustart aufhalten.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, collect, EN_FILE, serialize, BUNDLE_DIR } from "./i18n-extract.mjs";
import { richTags } from "../i18n-html.mjs";

const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const htmlTags = (s) => [...String(s).replace(/<\/?\d+\/?>/g, "").matchAll(/<\/?([a-zA-Z][\w-]*)[^>]*>/g)].map((m) => m[0].startsWith("</") ? "/" + m[1].toLowerCase() : m[1].toLowerCase()).sort().join(",");
// Warum eine Übersetzung so nicht taugt, oder null.
export function problem(en, tr) {
  if (vars(en) !== vars(tr)) return `placeholders {${vars(en)}} expected, got {${vars(tr)}}`;
  if (richTags(en).join() !== richTags(tr).join()) return `markers <${richTags(en).join("> <")}> expected, got <${richTags(tr).join("> <")}>`;
  if (htmlTags(en) !== htmlTags(tr)) return `HTML tags [${htmlTags(en)}] expected, got [${htmlTags(tr)}]`;
  return null;
}

// Ein Wörterbuch gegen das Englische. en: { key: { text, src } }, dict: { key: string | { text, src } }.
export function compare(en, dict) {
  const missing = [], stale = [], orphan = [], ok = [], invalid = [];
  for (const k of Object.keys(en)) {
    const v = dict[k];
    const text = v && typeof v === "object" ? v.text : v;
    if (typeof text !== "string" || !text.trim()) { missing.push(k); continue; }
    const why = problem(en[k].text, text);
    if (why) { invalid.push({ key: k, why }); continue; }
    const src = v && typeof v === "object" ? v.src : null;
    if (src !== en[k].src) stale.push(k); else ok.push(k);
  }
  for (const k of Object.keys(dict)) if (!en[k]) orphan.push(k);
  return { total: Object.keys(en).length, ok, missing, stale, invalid, orphan };
}

// Die Sprachen, für die es ein Wörterbuch gibt (ausser en), und ihre Einträge aus beiden Orten.
export function languages(root) {
  const langs = new Set();
  for (const parts of Object.values(BUNDLE_DIR)) {
    const dir = join(root, ...parts);
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (/^[a-z]{2}\.json$/.test(f) && f !== "en.json") langs.add(f.slice(0, 2));
  }
  return [...langs].sort();
}
export function readBundles(root, lang) {
  const out = {};
  for (const [bundle, parts] of Object.entries(BUNDLE_DIR)) {
    const f = join(root, ...parts, lang + ".json");
    out[bundle] = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  }
  return out;
}

export async function check(root = ROOT, only = null) {
  const { entries, errors } = await collect(root);
  const report = {};
  for (const l of languages(root).filter((l) => !only || l === only)) {
    const b = readBundles(root, l), parts = {};
    for (const bundle of Object.keys(BUNDLE_DIR)) {
      const en = Object.fromEntries(Object.entries(entries).filter(([, e]) => e.bundle === bundle));
      parts[bundle] = compare(en, b[bundle]);
    }
    const sum = (f) => Object.values(parts).flatMap((p) => p[f]);
    report[l] = { total: Object.keys(entries).length, ok: sum("ok"), missing: sum("missing"), stale: sum("stale"), invalid: sum("invalid"), orphan: sum("orphan"), bundles: parts };
  }
  const enFile = EN_FILE(root);
  const enStale = !existsSync(enFile) || readFileSync(enFile, "utf8") !== serialize(entries);
  return { errors, enStale, keys: Object.keys(entries).length, report };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const r = await check(ROOT, arg("--lang"));
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    for (const e of r.errors) console.error("error: " + e);
    if (r.enStale) console.log("note: assets/i18n/en.json is behind the sources; run node tools/i18n-extract.mjs");
    for (const [l, x] of Object.entries(r.report)) {
      console.log(`${l}: ${x.ok.length}/${x.total} translated · ${x.missing.length} missing · ${x.stale.length} stale · ${x.invalid.length} invalid · ${x.orphan.length} orphaned`);
      for (const i of x.invalid) console.log(`  invalid ${i.key}: ${i.why}`);
      if (process.argv.includes("--list")) for (const [what, ks] of [["missing", x.missing], ["stale", x.stale], ["orphan", x.orphan]]) for (const k of ks) console.log(`  ${what} ${k}`);
    }
  }
  process.exit(r.errors.length ? 2 : Object.values(r.report).some((x) => x.missing.length || x.stale.length || x.invalid.length) ? 1 : 0);
}
