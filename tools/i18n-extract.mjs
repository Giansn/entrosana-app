#!/usr/bin/env node
// i18n-extract.mjs — sammelt die englischen Quelltexte der Oberfläche (i18n, 2026-12-01).
//
// Englisch steht in den Seiten und Skripten selbst, nicht in einer Datei daneben: die
// Konsole :8396 schreibt die Texte in die HTML-Seiten, tools/hub-sync.sh checkt sie ein.
// Dieses Werkzeug liest daraus, was übersetzt werden kann, und schreibt es nach
// assets/i18n/en.json, je Schlüssel { text, src, where }:
//   text   das Englische, wie es auf der Seite steht (Leerraum zusammengezogen)
//   src    Kürzel (sha256, 10 Zeichen) dieses Englischen; eine Übersetzung trägt das src,
//          aus dem sie entstand, und tools/i18n-check.mjs meldet sie als veraltet, sobald
//          sich das Englische ändert
//   where  Dateien, in denen der Schlüssel vorkommt
// Quellen:
//   *.html            data-i18n="k" (Text des Elements, bei Kindelementen sein erster eigener
//                     Textknoten, wie in assets/i18n.js) und data-i18n-attr="attr:k;…"
//   assets/*.js       t("k", "English …") und I18N.t("k", "English …"), beide Argumente als
//                     Literal in doppelten Anführungszeichen; erzeugte Dateien bleiben aussen vor
// Derselbe Schlüssel mit verschiedenem Englisch ist ein Fehler (Ausgang 1, nichts geschrieben):
// meist hat die Konsole die Leiste auf einer Seite anders als auf den übrigen.
//
// Aufruf:  node tools/i18n-extract.mjs            schreibt en.json, wenn sich etwas ändert
//          node tools/i18n-extract.mjs --dry       zeigt nur, was sich ändern würde
// en.json wird nicht ausgeliefert und von keiner Seite gelesen; sie ist der Arbeitsstand für
// Übersetzende und für i18n-check.mjs. Nicht in tools/hub-sync.sh eingehängt, nichts hängt
// davon ab, dass sie aktuell ist.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
// Erzeugt oder Katalog, nicht Oberfläche: languages.js (aus api/languages.mjs), services.js (alle 10 min),
// Katalog und Saatdateien (Konsole, eigener Weg).
const SKIP_JS = new Set(["catalogue.js", "catalogue-sizes.js", "seeds.js", "languages.js", "services.js"]);

export const hashOf = (text) => createHash("sha256").update(String(text)).digest("hex").slice(0, 10);
const glatt = (s) => String(s).replace(/\s+/g, " ").trim();
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m));

// Tags wie im Zerleger der Konsole (admin-app.py TAG_RE); script, style, svg … werden übersprungen.
const TAG_RE = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g;
const VOID = new Set(["br", "img", "input", "meta", "link", "hr", "source", "wbr", "area", "base", "col", "embed", "track"]);
const RAW = new Set(["script", "style", "svg", "noscript", "template"]);
const attrOf = (attrs, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(attrs); return m ? decode(m[1]) : null; };

// [{ key, text, file, how }] aus einer Seite.
export function fromHtml(src, file) {
  const out = [], stack = [];   // { name, key, depth, text }
  let pos = 0, raw = 0, m;
  TAG_RE.lastIndex = 0;
  const textAt = (s) => {
    if (raw || !/\S/.test(s)) return;
    const top = stack[stack.length - 1];
    if (top && top.key && top.text === null) top.text = s;   // erster eigener Textknoten
  };
  while ((m = TAG_RE.exec(src))) {
    textAt(src.slice(pos, m.index)); pos = TAG_RE.lastIndex;
    const name = (m[2] || "").toLowerCase();
    if (!name) continue;
    const closing = m[1] === "/", self = m[4] === "/" || VOID.has(name);
    if (RAW.has(name)) { if (closing) raw = Math.max(0, raw - 1); else if (!self) raw++; continue; }
    if (raw) continue;
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].name === name) {
        const done = stack.splice(i);
        for (const e of done) if (e.key) {
          if (e.text === null) out.push({ key: e.key, text: "", file, how: "text", error: "no text" });
          else out.push({ key: e.key, text: glatt(decode(e.text)), file, how: "text" });
        }
        break;
      }
      continue;
    }
    const attrs = m[3] || "";
    const key = attrOf(attrs, "data-i18n");
    const pairs = attrOf(attrs, "data-i18n-attr");
    if (pairs) for (const p of pairs.split(";")) {
      const i = p.indexOf(":"); if (i < 1) continue;
      const an = p.slice(0, i).trim(), k = p.slice(i + 1).trim(), v = attrOf(attrs, an);
      out.push(v === null ? { key: k, text: "", file, how: "attr:" + an, error: `attribute ${an} missing` } : { key: k, text: glatt(v), file, how: "attr:" + an });
    }
    if (!self) stack.push({ name, key, text: key ? null : undefined });
  }
  return out;
}

// t("k", "English") und I18N.t("k", "English"); dazu Aufrufe mit Schlüssel-Literal, deren Englisch kein Literal ist.
const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const CALL_RE = new RegExp(String.raw`(?<![\w$.])(?:I18N\.)?t\(\s*"([^"\\\n]+)"\s*,\s*` + STR + String.raw`\s*(?=[,)])`, "g");
const LOOSE_RE = /(?<![\w$.])(?:I18N\.)?t\(\s*"([a-z][a-zA-Z0-9.]+)"\s*,(?!\s*")/g;
const CONCAT_RE = new RegExp(String.raw`(?<![\w$.])(?:I18N\.)?t\(\s*"([^"\\\n]+)"\s*,\s*` + STR + String.raw`\s*\+`, "g");
export function fromJs(src, file) {
  const out = [];
  src = src.replace(/\/\*[\s\S]*?\*\//g, "");   // Blockkommentare: dort stehen Beispiele wie t("key", "English")
  for (const m of src.matchAll(CALL_RE)) out.push({ key: m[1], text: JSON.parse('"' + m[2] + '"'), file, how: "t()" });
  for (const m of src.matchAll(LOOSE_RE)) out.push({ key: m[1], text: "", file, how: "t()", error: "English is not a string literal" });
  for (const m of src.matchAll(CONCAT_RE)) out.push({ key: m[1], text: "", file, how: "t()", error: "English is concatenated; use {placeholders}" });
  return out;
}

// Alles einsammeln. { entries: { key: { text, src, where } }, errors: [..] }
export function collect(root = ROOT) {
  const found = [];
  for (const f of readdirSync(root).filter((f) => f.endsWith(".html")).sort()) found.push(...fromHtml(readFileSync(join(root, f), "utf8"), f));
  const adir = join(root, "assets");
  if (existsSync(adir)) for (const f of readdirSync(adir).filter((f) => f.endsWith(".js") && !SKIP_JS.has(f)).sort())
    found.push(...fromJs(readFileSync(join(adir, f), "utf8"), "assets/" + f));
  const entries = {}, errors = [];
  for (const e of found) {
    if (!KEY_RE.test(e.key)) { errors.push(`${e.file}: key «${e.key}» is not dotted lowerCamel (e.g. rail.tools)`); continue; }
    if (e.error) { errors.push(`${e.file}: ${e.key}: ${e.error}`); continue; }
    if (!e.text) { errors.push(`${e.file}: ${e.key}: empty English`); continue; }
    const have = entries[e.key];
    if (!have) entries[e.key] = { text: e.text, src: hashOf(e.text), where: [e.file] };
    else if (have.text !== e.text) errors.push(`${e.file}: ${e.key}: «${e.text}» differs from «${have.text}» in ${have.where.join(", ")}`);
    else if (!have.where.includes(e.file)) have.where.push(e.file);
  }
  const sorted = {};
  for (const k of Object.keys(entries).sort()) sorted[k] = entries[k];
  return { entries: sorted, errors };
}

export const EN_FILE = (root = ROOT) => join(root, "assets", "i18n", "en.json");
export const serialize = (entries) => JSON.stringify(entries, null, 1) + "\n";

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes("--dry");
  const { entries, errors } = collect();
  if (errors.length) { for (const e of errors) console.error("error: " + e); process.exit(1); }
  const next = serialize(entries), file = EN_FILE();
  const prev = existsSync(file) ? readFileSync(file, "utf8") : "";
  const old = prev ? JSON.parse(prev) : {};
  const added = Object.keys(entries).filter((k) => !old[k]), gone = Object.keys(old).filter((k) => !entries[k]);
  const changed = Object.keys(entries).filter((k) => old[k] && old[k].src !== entries[k].src);
  console.log(`${Object.keys(entries).length} keys · ${added.length} new · ${changed.length} English changed · ${gone.length} gone`);
  for (const k of changed) console.log(`  changed ${k}: «${old[k].text}» → «${entries[k].text}»`);
  if (prev === next) console.log("en.json is up to date");
  else if (dry) console.log("en.json would change (--dry: nothing written)");
  else { writeFileSync(file, next); console.log("wrote " + file.slice(ROOT.length + 1)); }
}
