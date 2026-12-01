#!/usr/bin/env node
// i18n-lint.mjs — Text ohne Schlüssel in den Seiten finden und, wo es eindeutig ist, Schlüssel setzen
// (i18n, 2026-12-01).
//
// Gemeldet wird jeder sichtbare Text (Textknoten mit Buchstaben, ausserhalb von script, style, svg,
// noscript) und jedes Attribut, das Menschen lesen (title, aria-label, placeholder, alt, aria-description,
// value von Knöpfen, content der Beschreibungs- und Vorschau-Meta), wenn kein data-i18n, data-i18n-rich
// oder data-i18n-attr ihn abdeckt. Ausgenommen: die Marke «entrosana», Lizenz, Tastenzeichen, Text ohne
// Buchstaben.
//
// --fix setzt nur Attribute in öffnende Tags, nie Text: so bleibt jede Textstelle der Konsole :8396
// (admin-app.py spans) an ihrem Ort und in ihrer Zahl, und ein offener Editor passt weiter zur Datei.
//   Element nur mit Text (oder Grössenhülle)    → data-i18n="page.<seite>.<wörter>"
//   Element mit Text und Inline-Kindern          → data-i18n-rich="…" (Kinder ohne eigenen Schlüssel)
//   <title>, Meta-Beschreibung, og:/twitter:     → page.<seite>.title / .desc, gleiche Texte teilen den Schlüssel
//   Attribute                                    → data-i18n-attr="attr:page.<seite>.<wörter>"
// Was sich so nicht lösen lässt (Text neben Blockelementen), bleibt als «manual» stehen.
//
// Aufruf:  node tools/i18n-lint.mjs [seite.html …]          Bericht, Ausgang 1 bei Funden
//          node tools/i18n-lint.mjs --fix [seite.html …]    Schlüssel setzen, dann Bericht über den Rest
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, walk, decode, glatt, ownText } from "../i18n-html.mjs";

const ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");
export const READ_ATTRS = ["title", "aria-label", "placeholder", "alt", "aria-description", "aria-roledescription"];
const META_NAMES = new Set(["description", "twitter:title", "twitter:description", "og:title", "og:description", "og:image:alt"]);
const INLINE = new Set(["a", "b", "i", "em", "strong", "code", "kbd", "span", "br", "abbr", "small", "sup", "sub", "mark", "s", "u", "time", "q", "cite", "dfn", "var", "samp", "wbr", "img"]);
// Texte, die schon anderswo einen gemeinsamen Schlüssel haben (Konto in Leiste und Kopfpille, wie app.js
// sie neu zeichnet); dazu kommen beim Lauf alle Texte mit Schlüsseln aus rail., top., crumb., a11y., account.
const SHARED = { "Not signed in": "account.notSignedIn", "local device only": "account.localOnly" };
const SHARED_PREFIX = /^(rail|top|crumb|a11y|account|lang)\./;
export function sharedKeys(files) {
  const map = Object.assign({}, SHARED);
  for (const { src } of files) for (const el of walk(parse(src))) {
    if (el.t !== "el" || !el.attrs["data-i18n"] || !SHARED_PREFIX.test(el.attrs["data-i18n"].value)) continue;
    const n = ownText(src, el); if (n) map[glatt(decode(src.slice(n.s, n.e)))] ??= el.attrs["data-i18n"].value;
  }
  return map;
}
// Platzhalter der Docs-Hüllen ({{title}} …) füllt docs-render.mjs, in der Sprache der Seite.
const IGNORE_TEXT = /^(entrosana|AGPL-3\.0|⌘K|Ctrl K|[^A-Za-zÀ-ž]*|.*\{\{\w+\}\}.*)$/;
const PAGE_NAMES = { "index.html": "workspace" };
export const pageName = (file) => PAGE_NAMES[file] || file.replace(/\.html$/, "").replace(/[^a-z0-9]+(.)/g, (m, c) => c.toUpperCase());
const words = (s) => glatt(s).replace(/[^A-Za-z0-9 ]+/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4)
  .map((w, i) => i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()).join("") || "text";

const keyed = (el) => el.attrs["data-i18n"] || el.attrs["data-i18n-rich"];
const attrKeys = (el) => {
  const v = el.attrs["data-i18n-attr"]; const out = new Set();
  if (v) for (const p of v.value.split(";")) { const i = p.indexOf(":"); if (i > 0) out.add(p.slice(0, i).trim().toLowerCase()); }
  return out;
};
const simpleInline = (el) => INLINE.has(el.name) && el.kids.every((k) => k.t !== "el" || (simpleInline(k) && !keyed(k)));

// Funde einer Seite: [{ kind: "text"|"attr", el, node?, attr?, text, fix? }]
export function findings(src) {
  const tree = parse(src), out = [];
  const inRich = (el) => { for (let p = el; p; p = p.parent) if (p.attrs && p.attrs["data-i18n-rich"]) return true; return false; };
  for (const el of walk(tree)) {
    if (el.t !== "el") continue;
    // Attribute
    const have = attrKeys(el);
    const attrs = [...READ_ATTRS];
    if (el.name === "input" && /^(submit|button|reset)$/i.test(el.attrs.type?.value || "")) attrs.push("value");
    if (el.name === "meta" && (META_NAMES.has(el.attrs.name?.value) || META_NAMES.has(el.attrs.property?.value))) attrs.push("content");
    for (const a of attrs) {
      const v = el.attrs[a];
      if (!v || have.has(a) || IGNORE_TEXT.test(glatt(v.value)) || !/[A-Za-z]{2}/.test(v.value)) continue;
      out.push({ kind: "attr", el, attr: a, text: glatt(v.value) });
    }
    // Text
    for (const k of el.kids) {
      if (k.t !== "text") continue;
      const text = glatt(decode(src.slice(k.s, k.e)));
      if (!text || IGNORE_TEXT.test(text) || el.name === "#root") continue;
      if (inRich(el)) continue;
      if (el.attrs["data-i18n"] && ownText(src, el) === k) continue;
      let p = el; if (!el.attrs["data-i18n"] && el.name === "span" && /^\s*(fs-\w+\s*)+$/.test(el.attrs.class?.value || "") && el.parent && el.parent.attrs["data-i18n"]) continue;
      out.push({ kind: "text", el, node: k, text });
    }
  }
  return out;
}

// Schlüssel setzen. Gibt { src, added, manual } zurück.
export function fix(src, file, shared = SHARED) {
  const page = pageName(file), used = new Set();
  const all = parse(src); for (const el of walk(all)) if (el.t === "el") { for (const a of ["data-i18n", "data-i18n-rich"]) if (el.attrs[a]) used.add(el.attrs[a].value); }
  const titleEl = [...walk(all)].find((e) => e.t === "el" && e.name === "title");
  const titleText = titleEl ? glatt(decode(src.slice(titleEl.oe, titleEl.cs))) : null;
  const titleKey = titleEl && titleEl.attrs["data-i18n"] ? titleEl.attrs["data-i18n"].value : `page.${page}.title`;
  let descText = null; const descKey = `page.${page}.desc`;
  const keyFor = (text, hint) => {
    if (hint === "meta" && text === titleText) return titleKey;
    if (hint === "meta" && descText && text === descText) return descKey;
    if (hint === "title") return titleKey;
    if (!hint && shared[text]) return shared[text];
    let base = `page.${page}.${words(text)}`, k = base, n = 2;
    while (used.has(k)) k = base + n++;
    used.add(k); return k;
  };
  const inserts = [], manual = [], seenEl = new Set();   // [pos, text]
  const addAttr = (el, name, value) => inserts.push([el.oe - (src[el.oe - 2] === "/" ? 2 : 1), ` ${name}="${value}"`]);
  const f = findings(src);
  const meta = f.filter((x) => x.kind === "attr" && x.el.name === "meta" && /description/.test(x.el.attrs.name?.value || ""));
  if (meta.length) descText = meta[0].text;
  // Attribute je Element sammeln
  const perEl = new Map();
  for (const x of f.filter((x) => x.kind === "attr")) {
    const hint = x.el.name === "meta" ? "meta" : null;
    let k;
    if (hint && x.text === titleText) k = titleKey;
    else if (hint && x.text === descText) { k = descKey; used.add(k); }
    else k = keyFor(x.text, hint);
    (perEl.get(x.el) || perEl.set(x.el, []).get(x.el)).push(`${x.attr}:${k}`);
  }
  for (const [el, pairs] of perEl) {
    const old = el.attrs["data-i18n-attr"];
    if (old) inserts.push([old.vs, "", old.ve, old.value + ";" + pairs.join(";")]);
    else addAttr(el, "data-i18n-attr", pairs.join(";"));
  }
  // Text
  for (const x of f.filter((x) => x.kind === "text")) {
    const el = x.el;
    if (seenEl.has(el)) continue;
    const ek = el.kids.filter((k) => k.t === "el");
    const texts = el.kids.filter((k) => k.t === "text" && /[A-Za-z]/.test(src.slice(k.s, k.e)));
    if (keyed(el)) { manual.push(x); continue; }
    if (el.name === "title") { addAttr(el, "data-i18n", titleKey); seenEl.add(el); continue; }
    // Inline-Kinder mit Wörtern gehören zum Satz: dann data-i18n-rich (Wortstellung frei). Kinder ohne Wörter
    // (Glyphe, Zähler) bleiben draussen: dann data-i18n auf den eigenen Text, ein Zähler macht nichts veraltet.
    const wordy = ek.some((k) => /[A-Za-z]/.test(src.slice(k.oe, k.cs).replace(/<[^>]*>/g, "")));
    if (ek.length && (wordy || texts.length > 1) && ek.every((k) => simpleInline(k) && !keyed(k))) {
      addAttr(el, "data-i18n-rich", keyFor(glatt(decode(src.slice(el.oe, el.cs)).replace(/<[^>]*>/g, " "))));
      seenEl.add(el); for (const d of walk(el)) if (d.t === "el") seenEl.add(d);
      continue;
    }
    if (!ek.length || (texts.length === 1 && ownText(src, el) === texts[0])) { addAttr(el, "data-i18n", keyFor(x.text)); seenEl.add(el); continue; }
    manual.push(x);
  }
  // Einsetzen von hinten
  inserts.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const ins of inserts) {
    if (ins.length === 4) out = out.slice(0, ins[0]) + ins[3] + out.slice(ins[2]);
    else out = out.slice(0, ins[0]) + ins[1] + out.slice(ins[0]);
  }
  return { src: out, added: inserts.length, manual };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), doFix = args.includes("--fix");
  let files = args.filter((a) => a.endsWith(".html"));
  if (!files.length) files = readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
  let total = 0;
  const shared = sharedKeys(files.map((f) => ({ src: readFileSync(resolve(ROOT, f), "utf8") })));
  for (const file of files) {
    const path = resolve(ROOT, file);
    let src = readFileSync(path, "utf8");
    if (doFix) { const r = fix(src, file.split("/").pop(), shared); if (r.src !== src) { writeFileSync(path, r.src); console.log(`${file}: ${r.added} keys set`); src = r.src; } }
    const rest = findings(src);
    total += rest.length;
    for (const x of rest) {
      const line = src.slice(0, x.kind === "text" ? x.node.s : x.el.s).split("\n").length;
      console.log(`${file}:${line}  ${x.kind === "attr" ? x.attr : "text"} <${x.el.name}>  «${x.text.slice(0, 80)}»`);
    }
  }
  console.log(`${total} unkeyed`);
  process.exit(total ? 1 : 0);
}
