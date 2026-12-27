#!/usr/bin/env node
// i18n-sheet.mjs — Arbeitsblätter für Übersetzende, und zurück in die Wörterbücher (i18n, 2026-12-01).
//
// export  schreibt je Sprache CSV-Dateien (UTF-8 mit BOM, RFC 4180, Zeilenumbrüche in Anführungszeichen;
//         LibreOffice und Excel öffnen sie direkt), in der Reihenfolge aus PLAN 4.4:
//           <lang>.csv                    alles in einem Blatt, Spalte «part» sagt den Teil
//           <lang>-1-shell-mails.csv      Oberfläche (Seiten, Knöpfe, Meldungen) und Mails
//           <lang>-2-docs.csv             Navigation der Docs (die Seiten selbst: tools/i18n-docs.mjs)
//           <lang>-3-content.csv          Katalog und Checklisten (ohne Text von Beitragenden)
//           <lang>-4-server.csv           was der Dienst selbst sagt (api/messages.mjs)
//         Spalten: key, part, status (missing | stale | invalid | ok), english, translation (leer, oder die
//         bisherige Übersetzung zum Überarbeiten), previous_english (bei stale: wozu die alte Übersetzung
//         gehörte, sofern bekannt), context (wie und wo: Element, Klasse, Datei:Zeile), max (Zeichen, wo der
//         Platz knapp ist: Leiste, Kopfzeile, Knöpfe, Reiter, Pillen), notes (Platzhalter, Marken, Begriffe
//         aus dem Glossar, «same as» für gleiches Englisch unter einem anderen Schlüssel).
//         Arbeitsblätter gehören nicht ins Repo (es ist öffentlich): Vorgabe ~/entrosana-i18n/worksheets/app.
// merge   liest ausgefüllte Blätter und schreibt jede nicht leere Übersetzung mit dem src des Englisch, aus dem
//         sie entstand (Spalte english), nach assets/i18n/<lang>.json oder api/i18n/<lang>.json; prüft dabei
//         Platzhalter, Marken und Tags (i18n-check.mjs problem) und lässt Ungültiges weg; leere Zellen lassen
//         eine vorhandene Übersetzung stehen. --fill-same füllt leere Zeilen mit der Übersetzung einer anderen
//         Zeile mit gleichem Englisch. Danach läuft die Prüfung wie node tools/i18n-check.mjs --lang <lang>.
//
// Aufruf:  node tools/i18n-sheet.mjs export --lang de [--out DIR]
//          node tools/i18n-sheet.mjs merge --lang de [--fill-same] [--dry] DATEI.csv [DATEI.csv …]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { ROOT, collect, bundleFile, hashOf } from "./i18n-extract.mjs";
import { check, problem, readBundles } from "./i18n-check.mjs";
import { richTags } from "../i18n-html.mjs";

export const COLS = ["key", "part", "status", "english", "translation", "previous_english", "context", "max", "notes"];
export const SHEETS = [["1-shell-mails", ["shell", "mails"]], ["2-docs", ["docs"]], ["3-content", ["content"]], ["4-server", ["server"]]];
const PART_ORDER = { shell: 1, mails: 2, docs: 3, content: 4, server: 5 };
// Was in den Klammern der Meldungen des Dienstes steht (api/messages.mjs).
const SAID = { n: "a number", a: "a number", ms: "milliseconds", look: "msg.look.like or msg.look.space", why: "another message of this sheet, or several with «; » between them", what: "one of msg.at.… (in msg.hold.now: msg.hold.module or msg.hold.invite)",
  beat: "msg.state.beat or msg.state.beatWith", ago: "one of msg.ago.…", part: "what the person typed", word: "a word the person typed", list: "file endings", used: "a size, such as 398 MB", ext: "a file ending", code: "a technical code such as ECONNREFUSED, or msg.state.closed… or msg.state.answer…", name: "the name of an MCP server", note: "a word sent by the watched job" };
// Begriffe aus ~/entrosana-i18n/GLOSSARY.md, damit die Spalte notes darauf zeigt.
const GLOSSARY = ["Open the platform", "Voice Room", "Value System", "record trail", "Record trail", "the entrosana platform", "module", "tool", "contribution", "proposal", "trail", "record", "account",
  "checklist", "collector", "contributor", "reviewer", "owner", "standing", "workspace", "Workspace", "project", "service", "heartbeat", "journal", "seal", "chain"];

// CSV nach RFC 4180.
const cell = (v) => { const s = v == null ? "" : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (rows) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
export function parseCsv(text) {
  const s = String(text).replace(/^﻿/, ""), rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== "");
}

// Wo der Platz knapp ist: Leiste, Kopfzeile, Knöpfe, Reiter, Pillen, Zähler, Umschalter, Brotkrume.
const TIGHT = /(^|\.)(rail|top|crumb|lang|tabs?|pill|chip|badge|btn|button)(\.|$)|rail__|btn|tabs__b|pill|chip|badge|crumb|eyebrow|palette__k|count/;
function maxOf(key, e) {
  if (e.part === "server") return "";
  const tight = /^(rail|top|crumb|lang|account)\./.test(key) || /^(docs|dev|atrium)\.nav\.(.*\.label|group\..*)$/.test(key) || TIGHT.test(e.ctx || "") || /\.(button|btn|tab|label|chip|pill)$/i.test(key);
  return tight ? Math.max(Math.ceil(e.text.length * 1.3), e.text.length + 4) : "";
}
function notesOf(key, e, sameAs) {
  const n = [];
  const vars = [...new Set([...e.text.matchAll(/\{(\w+)\}/g)].map((m) => m[0]))];
  if (vars.length) n.push("keep " + vars.join(" "));
  const tags = richTags(e.text);
  if (tags.length) n.push("keep markers " + [...new Set(tags)].map((t) => `<${t}>`).join(" ") + " (may move)");
  if (/<[a-z][^>]*>/i.test(e.text.replace(/<\/?\d+\/?>/g, ""))) n.push("keep HTML tags");
  if (/\.one$/.test(key)) n.push("plural: one");
  if (/\.other$/.test(key) && /\{count\}/.test(e.text)) n.push("plural: other (add .few/.many keys only if the language needs them)");
  if (e.bundle === "mail") n.push("mail; \\n is a line break, keep blank lines");
  if (e.part === "server") { for (const v of vars) n.push(`${v}: ${SAID[v.slice(1, -1)] || "text"}`); n.push("lower case, no full stop: it stands inside a sentence"); if (e.says) n.push("the service itself says " + e.says.map((t) => `«${t}»`).join(" or ")); }
  if (e.how === "content") n.push("catalogue/checklist text written in the console");
  if (/Href$/.test(key)) n.push("a URL, not text: the address of this page in the language (e.g. the German privacy statement); leave empty to keep the English page");
  if (/^project\.addbar\.placeholder$/.test(key)) n.push("keep the words pending|doing|audit|done|today: the quick-add parser only understands English");
  const g = GLOSSARY.filter((w) => new RegExp(`\\b${w.replace(/ /g, "\\s")}s?\\b`).test(e.text));
  if (g.length) n.push("glossary: " + [...new Set(g.map((w) => w.toLowerCase()))].join(", "));
  if (sameAs) n.push("same English as " + sameAs);
  return n.join("; ");
}
const ctxOf = (e) => [e.how, e.ctx, e.at || (e.where || [])[0], (e.where || []).length > 1 ? `+${e.where.length - 1} more` : ""].filter(Boolean).join(" · ");

export async function exportSheets(lang, out, root = ROOT) {
  const { entries, errors } = await collect(root);
  if (errors.length) throw new Error("collect failed:\n" + errors.join("\n"));
  const b = readBundles(root, lang), prevEn = previousEnglish(root);
  const firstByText = new Map();
  const keys = Object.keys(entries).sort((a, c) => (PART_ORDER[entries[a].part] - PART_ORDER[entries[c].part]) || (a < c ? -1 : 1));
  const rows = keys.map((k) => {
    const e = entries[k], v = b[e.bundle][k], tx = v && typeof v === "object" ? v.text : v;
    const has = typeof tx === "string" && tx.trim();
    const status = !has ? "missing" : problem(e.text, tx) ? "invalid" : (v && typeof v === "object" && v.src === e.src) ? "ok" : "stale";
    const prev = status === "stale" && v && v.src ? (prevEn[v.src] || "") : "";
    const same = firstByText.get(e.text); if (!same) firstByText.set(e.text, k);
    return { part: e.part, row: [k, e.part, status, e.text, has ? tx : "", prev, ctxOf(e), maxOf(k, e), notesOf(k, e, same)] };
  });
  mkdirSync(out, { recursive: true });
  const files = [];
  const write = (name, list) => { const f = join(out, name); writeFileSync(f, toCsv([COLS, ...list.map((r) => r.row)])); files.push([f, list.length]); };
  write(`${lang}.csv`, rows);
  for (const [name, parts] of SHEETS) write(`${lang}-${name}.csv`, rows.filter((r) => parts.includes(r.part)));
  return { files, counts: rows.reduce((a, r) => (a[r.row[2]] = (a[r.row[2]] || 0) + 1, a), {}) };
}
// src → Englisch aus früheren Ständen von en.json (git), damit eine veraltete Zeile zeigt, wozu sie gehörte.
function previousEnglish(root) {
  const map = {};
  const f = join(root, "assets", "i18n", "en.json");
  if (existsSync(f)) for (const v of Object.values(JSON.parse(readFileSync(f, "utf8")))) map[v.src] = v.text;
  return map;
}

export async function mergeSheets(lang, files, { fillSame = false, dry = false } = {}, root = ROOT) {
  const { entries } = await collect(root);
  const bundles = readBundles(root, lang), report = { written: 0, kept: 0, invalid: [], unknown: [], filled: 0 };
  const rows = [];
  for (const f of files) {
    const t = parseCsv(readFileSync(f, "utf8")), head = t[0].map((h) => h.trim().toLowerCase());
    const ix = (n) => head.indexOf(n);
    if (ix("key") < 0 || ix("english") < 0 || ix("translation") < 0) throw new Error(`${f}: needs columns key, english, translation`);
    for (const r of t.slice(1)) rows.push({ key: (r[ix("key")] || "").trim(), english: r[ix("english")] || "", tr: (r[ix("translation")] || "").replace(/\r\n/g, "\n") });
  }
  if (fillSame) {
    const byEn = new Map(); for (const r of rows) if (r.tr.trim() && !byEn.has(r.english)) byEn.set(r.english, r.tr);
    for (const r of rows) if (!r.tr.trim() && byEn.has(r.english)) { r.tr = byEn.get(r.english); report.filled++; }
  }
  for (const r of rows) {
    if (!r.key) continue;
    const e = entries[r.key];
    if (!e) { if (r.tr.trim()) report.unknown.push(r.key); continue; }
    if (!r.tr.trim()) { report.kept++; continue; }
    const why = problem(r.english || e.text, r.tr);
    if (why) { report.invalid.push(`${r.key}: ${why}`); continue; }
    // src des Englisch, aus dem die Übersetzung entstand; hat sich das Englische seither geändert, gilt sie als veraltet.
    bundles[e.bundle][r.key] = { text: r.tr, src: hashOf(r.english || e.text) };
    report.written++;
  }
  if (!dry) for (const [bundle, d] of Object.entries(bundles)) {
    const sorted = {}; for (const k of Object.keys(d).sort()) sorted[k] = d[k];
    const f = bundleFile(root, bundle, lang); mkdirSync(resolve(f, ".."), { recursive: true });
    writeFileSync(f, JSON.stringify(sorted, null, 1) + "\n");
  }
  const c = await check(root, lang);
  return { report, check: c.report[lang] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), cmd = args[0];
  const opt = (n) => { const i = args.indexOf(n); return i > 0 ? args[i + 1] : null; };
  const lang = opt("--lang");
  if (!lang || !/^[a-z]{2}$/.test(lang) || lang === "en") { console.error("usage: i18n-sheet.mjs export|merge --lang de …"); process.exit(2); }
  if (cmd === "export") {
    const out = opt("--out") || join(homedir(), "entrosana-i18n", "worksheets", "app");
    const r = await exportSheets(lang, out);
    for (const [f, n] of r.files) console.log(`${f}  ${n} rows`);
    console.log(Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(" · "));
  } else if (cmd === "merge") {
    const files = args.slice(1).filter((a) => a.endsWith(".csv"));
    const r = await mergeSheets(lang, files, { fillSame: args.includes("--fill-same"), dry: args.includes("--dry") });
    console.log(`${r.report.written} written${args.includes("--dry") ? " (dry run, nothing saved)" : ""} · ${r.report.kept} empty rows left as they were · ${r.report.filled} filled from same English`);
    for (const i of r.report.invalid) console.log("  invalid " + i);
    for (const k of r.report.unknown) console.log("  unknown key " + k);
    const x = r.check;
    console.log(`${lang}: ${x.ok.length}/${x.total} translated · ${x.missing.length} missing · ${x.stale.length} stale · ${x.invalid.length} invalid · ${x.orphan.length} orphaned`);
    process.exit(r.report.invalid.length ? 1 : 0);
  } else { console.error("usage: i18n-sheet.mjs export|merge --lang de …"); process.exit(2); }
}
