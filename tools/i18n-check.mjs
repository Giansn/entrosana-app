#!/usr/bin/env node
// i18n-check.mjs — Stand der Übersetzungen gegen das Englische (i18n, 2026-12-01).
//
// Das Englische wird frisch aus Seiten und Skripten gelesen (dieselbe Sammlung wie
// tools/i18n-extract.mjs), nicht aus en.json: die Konsole :8396 ändert Texte stündlich,
// en.json kann hinterherhinken (das meldet der Lauf als Hinweis). Für jedes Wörterbuch
// assets/i18n/<sprache>.json ausser en.json:
//   missing  Schlüssel ohne Übersetzung (fehlt, oder Text leer)
//   stale    Übersetzung zu einem Englisch, das sich seither geändert hat: ihr src ist nicht
//            mehr das src des Englischen; eine Übersetzung als blosse Zeichenkette ohne src
//            zählt auch dazu, weil niemand weiss, zu welchem Englisch sie gehört
//   orphan   Schlüssel, die es im Englischen nicht mehr gibt (laufen nicht mit, schaden nicht)
// Form eines Eintrags: "rail.tools": { "text": "Werkzeuge", "src": "<src aus en.json>" }.
//
// Aufruf:  node tools/i18n-check.mjs [--lang de] [--list] [--json]
// Ausgang 1, wenn eine Sprache missing oder stale hat, sonst 0; Fehler in der Sammlung: 2.
// Bewusst nirgends eingehängt (nicht in hub-sync, nicht in den Tests): eine halbe Übersetzung
// darf nie den Abgleich oder einen Neustart aufhalten.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, collect, EN_FILE, serialize } from "./i18n-extract.mjs";

// Ein Wörterbuch gegen das Englische. en: { key: { text, src } }, dict: { key: string | { text, src } }.
export function compare(en, dict) {
  const missing = [], stale = [], orphan = [], ok = [];
  for (const k of Object.keys(en)) {
    const v = dict[k];
    const text = v && typeof v === "object" ? v.text : v;
    if (typeof text !== "string" || !text.trim()) { missing.push(k); continue; }
    const src = v && typeof v === "object" ? v.src : null;
    if (src !== en[k].src) stale.push(k); else ok.push(k);
  }
  for (const k of Object.keys(dict)) if (!en[k]) orphan.push(k);
  return { total: Object.keys(en).length, ok, missing, stale, orphan };
}

export function check(root = ROOT, only = null) {
  const { entries, errors } = collect(root);
  const dir = join(root, "assets", "i18n");
  const langs = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f) && f !== "en.json").map((f) => f.slice(0, 2)).filter((l) => !only || l === only).sort();
  const report = {};
  for (const l of langs) report[l] = compare(entries, JSON.parse(readFileSync(join(dir, l + ".json"), "utf8")));
  const enFile = EN_FILE(root);
  const enStale = !existsSync(enFile) || readFileSync(enFile, "utf8") !== serialize(entries);
  return { errors, enStale, keys: Object.keys(entries).length, report };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const r = check(ROOT, arg("--lang"));
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    for (const e of r.errors) console.error("error: " + e);
    if (r.enStale) console.log("note: assets/i18n/en.json is behind the pages; run node tools/i18n-extract.mjs");
    for (const [l, x] of Object.entries(r.report)) {
      console.log(`${l}: ${x.ok.length}/${x.total} translated · ${x.missing.length} missing · ${x.stale.length} stale · ${x.orphan.length} orphaned`);
      if (process.argv.includes("--list")) for (const [what, ks] of [["missing", x.missing], ["stale", x.stale], ["orphan", x.orphan]]) for (const k of ks) console.log(`  ${what} ${k}`);
    }
  }
  process.exit(r.errors.length ? 2 : Object.values(r.report).some((x) => x.missing.length || x.stale.length) ? 1 : 0);
}
