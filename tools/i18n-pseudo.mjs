#!/usr/bin/env node
// i18n-pseudo.mjs — eine Wegwerf-Sprache zum Prüfen (i18n, 2026-12-01). Nie ins Repo, nie veröffentlichen.
//
// Jeder Schlüssel bekommt sein Englisch verfremdet: Buchstaben mit Akzenten (Ŝéàŕçĥ), rund 35 % länger
// (eingeschobene Füllwörter, damit auch Umbrüche geprüft werden), in ⟦ ⟧ eingefasst. Platzhalter {name},
// Marken <0>…</0>, HTML-Tags und Adressen bleiben, wie sie sind. Was im Testbau danach noch glatt englisch
// dasteht, hat keinen Schlüssel; was überläuft oder umbricht, braucht Platz (GAP-app.md).
//
// Aufruf:  node tools/i18n-pseudo.mjs [--lang xx] [--out /tmp/i18n-pseudo]
//          dann: I18N_ENABLED=en,xx I18N_EXTRA_DIR=/tmp/i18n-pseudo node serve.mjs   (und ?lang=xx)
import { writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collect, hashOf } from "./i18n-extract.mjs";

const MAP = { a: "á", b: "ƀ", c: "ç", d: "ð", e: "é", f: "ƒ", g: "ĝ", h: "ĥ", i: "í", j: "ĵ", k: "ķ", l: "ļ", m: "ɱ", n: "ñ", o: "ö", p: "þ", q: "ǫ", r: "ŕ", s: "š", t: "ţ", u: "ü", v: "ṽ", w: "ŵ", x: "ẋ", y: "ý", z: "ž",
  A: "Å", B: "Ɓ", C: "Ç", D: "Ð", E: "É", F: "Ƒ", G: "Ĝ", H: "Ĥ", I: "Í", J: "Ĵ", K: "Ķ", L: "Ļ", M: "Ṁ", N: "Ñ", O: "Ö", P: "Þ", Q: "Ǫ", R: "Ŕ", S: "Š", T: "Ţ", U: "Ü", V: "Ṽ", W: "Ŵ", X: "Ẋ", Y: "Ý", Z: "Ž" };
// Was unverändert bleiben muss: Platzhalter, Marken, Tags, Entitäten, Adressen, Zeilenumbrüche.
const KEEP = /(\{\w+\}|<\/?\d+\/?>|<[^>]+>|&[a-z#0-9]+;|https?:\/\/\S+|[\w.+-]+@[\w.-]+\.\w+|\n)/g;
export function pseudo(text) {
  const parts = String(text).split(KEEP);
  let letters = 0;
  const out = parts.map((p, i) => (i % 2 ? p : p.replace(/[A-Za-z]/g, (c) => { letters++; return MAP[c] || c; }))).join("");
  const pad = Math.ceil(String(text).replace(KEEP, "").length * 0.35);
  if (!letters) return text;                     // nur Zeichen und Zahlen: so lassen
  const fill = pad <= 3 ? "ẍ".repeat(pad) : ("ẍẍẍẍ ".repeat(Math.ceil(pad / 5))).slice(0, pad).trim();
  return `⟦${out} ${fill}⟧`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const lang = arg("--lang", "xx"), out = arg("--out", "/tmp/i18n-pseudo");
  const { entries, errors } = await collect();
  if (errors.length) { for (const e of errors) console.error("error: " + e); process.exit(1); }
  const d = {};
  for (const [k, e] of Object.entries(entries)) if (e.bundle === "ui") d[k] = { text: pseudo(e.text), src: e.src };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, lang + ".json"), JSON.stringify(d));
  console.log(`${Object.keys(d).length} keys → ${join(out, lang + ".json")} (outside the repo; never commit)`);
}
