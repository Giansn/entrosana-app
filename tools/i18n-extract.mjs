#!/usr/bin/env node
// i18n-extract.mjs — sammelt die englischen Quelltexte (i18n, 2026-12-01).
//
// Englisch steht in den Seiten, Skripten und Dateien selbst, nicht in einer Datei daneben: die
// Konsole :8396 schreibt die Texte in die HTML-Seiten, den Katalog und die Checklisten,
// tools/hub-sync.sh checkt sie ein. Dieses Werkzeug liest daraus, was übersetzt werden kann, und
// schreibt es nach assets/i18n/en.json, je Schlüssel { text, src, where, part, bundle }:
//   text    das Englische, wie es dasteht (Leerraum zusammengezogen)
//   src     Kürzel (FNV-1a, 8 Zeichen, i18n-html.mjs hashOf) dieses Englischen; eine Übersetzung trägt das src, aus dem
//           sie entstand, und tools/i18n-check.mjs meldet sie als veraltet, sobald sich das
//           Englische ändert (auch, wenn die Konsole einen Text umschreibt)
//   where   Dateien, in denen der Schlüssel vorkommt
//   part    Teil der Arbeitsblätter, in der Reihenfolge aus PLAN 4.4: shell, mails, docs, content; dazu server
//   how, ctx, at   wie und wo der Text steht (text/rich/attr:…/t()/tn()/content/nav/mail/say; Tag mit Klassen;
//           Datei:Zeile des ersten Fundes), für die Spalte «context» der Arbeitsblätter
//   bundle  wohin die Übersetzung gehört: ui → assets/i18n/<sprache>.json (an den Browser),
//           mail → api/i18n/<sprache>.json (nur der Dienst liest sie)
// Quellen:
//   *.html, docs-site/shell.html,   data-i18n, data-i18n-rich, data-i18n-attr (Regeln in i18n-html.mjs)
//   atrium-site/shell.html
//   assets/*.js, docs-render.mjs    t("k", "English …"), I.t(…), I18N.t(…); tn("k", n, "one", "other")
//                                   ergibt k.one und k.other; Schlüssel und Englisch als Literal in
//                                   doppelten Anführungszeichen; erzeugte Dateien bleiben aussen vor
//   assets/catalogue.js             cat.<abschnitt>.<slug>.<feld>, ohne das Gleis «contributed» (Text von
//                                   Beitragenden wird nie übersetzt); dieselbe Regel wie I18N.contentKeys
//   assets/seeds.js                 seed.<id>.<feld>
//   docs-site, docs-dev, atrium-site  pages.json: Gruppen und Seitennamen der Navigation (docs.nav.…,
//                                   dev.nav.…, atrium.nav.…); die Seiten selbst übersetzt man als ganze
//                                   Datei, siehe tools/i18n-docs.mjs
//   api/mails.mjs                   MAIL_EN, die Bausteine der Mails
//   api/messages.mjs                MESSAGES, was der Dienst sagt und eine Seite Menschen zeigt (T9, 2026-12-28)
// Derselbe Schlüssel mit verschiedenem Englisch ist ein Fehler (Ausgang 1, nichts geschrieben):
// meist hat die Konsole die Leiste auf einer Seite anders als auf den übrigen.
//
// Aufruf:  node tools/i18n-extract.mjs            schreibt en.json, wenn sich etwas ändert
//          node tools/i18n-extract.mjs --dry       zeigt nur, was sich ändern würde
// en.json wird nicht ausgeliefert und von keiner Seite gelesen; sie ist der Arbeitsstand für
// Übersetzende und für i18n-check.mjs. Nicht in tools/hub-sync.sh eingehängt.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { extract as fromHtmlRaw, hashOf } from "../i18n-html.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const KEY_RE = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_-]+)+$/;
// Erzeugt oder Inhalt, nicht Oberfläche: languages.js (aus api/languages.mjs), services.js (alle 10 min),
// Katalog und Checklisten (eigener Weg, siehe contentEntries).
const SKIP_JS = new Set(["catalogue.js", "catalogue-sizes.js", "seeds.js", "languages.js", "services.js"]);
export const SHELLS = ["docs-site/shell.html", "atrium-site/shell.html"];
export const DOC_SITES = [["docs-site", "docs.nav"], ["docs-dev", "dev.nav"], ["atrium-site", "atrium.nav"]];
export const PARTS = ["shell", "mails", "docs", "content", "server"];

export { hashOf };
const glatt = (s) => String(s).replace(/\s+/g, " ").trim();

export function fromHtml(src, file) { return fromHtmlRaw(src).map((e) => Object.assign(e, { file })); }

// t("k", "English") und I.t / I18N.t; tn("k", n, "one", "other"); dazu Aufrufe, deren Englisch kein Literal ist.
const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const PRE = String.raw`(?<![\w$.])(?:I18N\.|I\.)?`;
const CALL_RE = new RegExp(PRE + String.raw`t\(\s*"([^"\\\n]+)"\s*,\s*` + STR + String.raw`\s*(?=[,)])`, "g");
const LOOSE_RE = new RegExp(PRE + String.raw`t\(\s*"([a-z][a-zA-Z0-9.]+)"\s*,(?!\s*")`, "g");
const CONCAT_RE = new RegExp(PRE + String.raw`t\(\s*"([^"\\\n]+)"\s*,\s*` + STR + String.raw`\s*\+`, "g");
const PLURAL_RE = new RegExp(PRE + String.raw`tn\(\s*"([^"\\\n]+)"\s*,\s*(?:[^,()]|\([^()]*\))+,\s*` + STR + String.raw`\s*,\s*` + STR + String.raw`\s*(?=[,)])`, "g");
const PLURAL_LOOSE_RE = new RegExp(PRE + String.raw`tn\(\s*"([a-z][a-zA-Z0-9.]+)"`, "g");
// Blockkommentare (Beispiele wie t("key", "English")) leeren, Zeilen bleiben. Zeichenketten, Suchmuster und Zeilenkommentare liest
// das Muster mit und lässt sie stehen (2026-12-27): sonst gilt das «/*» in "image/*" als Anfang eines Kommentars, und alles bis zum
// nächsten «*/» fehlt in der Liste. So fehlten 44 Texte der Kontoseite.
const COMMENT_RE = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(?<=[(,=:[!&|?{};]\s*|\breturn\s+)\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const blankComments = (src) => src.replace(COMMENT_RE, (c) => (c.startsWith("/*") ? c.replace(/[^\n]/g, " ") : c));
export function fromJs(src, file) {
  const out = [];
  src = blankComments(src);
  const un = (s) => JSON.parse('"' + s + '"');
  const lineAt = (i) => src.slice(0, i).split("\n").length;
  for (const m of src.matchAll(CALL_RE)) out.push({ key: m[1], text: un(m[2]), file, how: "t()", line: lineAt(m.index) });
  for (const m of src.matchAll(LOOSE_RE)) out.push({ key: m[1], text: "", file, how: "t()", error: "English is not a string literal" });
  for (const m of src.matchAll(CONCAT_RE)) out.push({ key: m[1], text: "", file, how: "t()", error: "English is concatenated; use {placeholders}" });
  let plurals = 0;
  for (const m of src.matchAll(PLURAL_RE)) {
    plurals++;
    out.push({ key: m[1] + ".one", text: un(m[2]), file, how: "tn() one", line: lineAt(m.index) }, { key: m[1] + ".other", text: un(m[3]), file, how: "tn() other", line: lineAt(m.index) });
  }
  const loose = [...src.matchAll(PLURAL_LOOSE_RE)].length;
  if (loose > plurals) out.push({ key: "tn.call", text: "", file, how: "tn()", error: `${loose - plurals} tn() call(s) without literal one/other or with a complex count expression` });
  return out;
}

// Katalog und Checklisten, wie der Browser sie sieht (im Sandkasten, ohne Netz).
const SKIP_FIELD = new Set(["slug", "seed", "track", "area", "updated", "state", "by", "repo", "id", "section", "draft"]);
function visit(obj, prefix, fn) {
  if (!obj || typeof obj !== "object") return;
  const keys = Array.isArray(obj) ? obj.map((x, i) => i) : Object.keys(obj).filter((k) => !SKIP_FIELD.has(k));
  for (const k of keys) {
    const v = obj[k], p = prefix + "." + k;
    if (typeof v === "string") { if (/\S/.test(v) && !/^(https?:|mailto:|\/)/.test(v)) fn(p, v); }
    else visit(v, p, fn);
  }
}
export function contentKeys(kind, data, fn) {
  if (!data || typeof data !== "object") return;
  if (kind === "cat") {
    for (const sec of Object.keys(data)) {
      const s = data[sec]; if (!s || typeof s !== "object") continue;
      if (typeof s.title === "string") fn(`cat.${sec}.title`, s.title);
      for (const tr of s.tracks || []) if (tr && tr.id) for (const f of ["name", "short"]) if (typeof tr[f] === "string") fn(`cat.${sec}.tracks.${tr.id}.${f}`, tr[f]);
      for (const e of s.list || []) if (e && e.slug && e.track !== "contributed") visit(e, `cat.${sec}.${e.slug}`, fn);
    }
  } else for (const id of Object.keys(data)) visit(data[id], "seed." + id.replace(/\//g, "."), fn);
}
export function readGlobal(file, name) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox, { timeout: 1000 });
  return sandbox.window[name];
}
function contentEntries(root) {
  const out = [];
  for (const [file, name, kind] of [["assets/catalogue.js", "__catalogue", "cat"], ["assets/seeds.js", "__seeds", "seed"]]) {
    const f = join(root, file); if (!existsSync(f)) continue;
    try { contentKeys(kind, readGlobal(f, name), (key, text) => out.push({ key, text: glatt(text), file, how: "content", part: "content" })); }
    catch (e) { out.push({ key: kind + ".file", text: "", file, how: "content", error: "does not evaluate: " + e.message }); }
  }
  return out;
}
// Navigation der Markdown-Hosts aus pages.json.
export const navSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const navKey = (prefix, key) => `${prefix}.${key.replace(/\//g, ".")}`;
function navEntries(root) {
  const out = [];
  for (const [dir, prefix] of DOC_SITES) {
    const f = join(root, dir, "pages.json"); if (!existsSync(f)) continue;
    const m = JSON.parse(readFileSync(f, "utf8")), file = dir + "/pages.json";
    for (const g of m.groups || []) {
      out.push({ key: `${prefix}.group.${navSlug(g.title)}`, text: g.title, file, how: "nav", part: "docs" });
      for (const it of g.items || []) {
        out.push({ key: navKey(prefix, it.key) + ".label", text: it.label, file, how: "nav", part: "docs" });
        if (it.desc) out.push({ key: navKey(prefix, it.key) + ".desc", text: it.desc, file, how: "nav", part: "docs" });
      }
    }
  }
  return out;
}
async function mailEntries(root) {
  const f = join(root, "api", "mails.mjs"); if (!existsSync(f)) return [];
  const mod = await import(pathToFileURL(f).href);
  return Object.entries(mod.MAIL_EN || {}).map(([key, text]) => ({ key, text, file: "api/mails.mjs", how: "mail", part: "mails", bundle: "mail", raw: true }));
}

// Was der Dienst sagt. Wo es erscheint, steht für die Übersetzenden in der Spalte «context»; fast immer hinter «Not saved:» oder «Not sent:».
const SAID_AT = [["msg.signIn.", "/me signed out, /contribute/submit, the page a link from a mail opens"], ["msg.name.", "/me (name, contact address), /contribute/submit, /request, invitations"], ["msg.look.", "stands in place of {look}"],
  ["msg.proposal.", "/contribute/submit, /contribute/status, /review"], ["msg.publish.", "/review, the team only; most of them stand in place of {why}"], ["msg.module.", "/me/modules, the module pages"], ["msg.hold.", "/me; the last two stand in place of {what}"],
  ["msg.invite.", "/me, «Invite»"], ["msg.apply.", "/me, applying for contributor standing; /review"], ["msg.profile.", "/me, public pages"], ["msg.picture.", "/me, profile picture"], ["msg.at.", "/me, portfolio form; stands in place of {what}, at the start of a sentence"],
  ["msg.link.", "/me, portfolio form and website"], ["msg.work.", "/me, portfolio form"], ["msg.date.", "/me, portfolio form"], ["msg.file.", "/me, documents"], ["msg.service.", "/services, adding or checking a service"],
  ["msg.ago.", "/services; stands in place of {ago}: seconds, minutes, hours, days"], ["msg.state.", "/services, column «state»"], ["msg.", "after «Not saved:» or «Not sent:», on every page with a form"]];
async function serverEntries(root) {
  const f = join(root, "api", "messages.mjs"); if (!existsSync(f)) return [];
  const mod = await import(pathToFileURL(f).href);
  return Object.entries(mod.MESSAGES || {}).map(([key, [text, ...from]]) => ({ key, text, says: from.filter((f) => f !== text), file: "api/messages.mjs", how: "say", ctx: (SAID_AT.find(([p]) => key.startsWith(p)) || [])[1], part: "server" }));
}

// Alles einsammeln. { entries: { key: { text, src, where, part, bundle } }, errors: [..] }
export async function collect(root = ROOT) {
  const found = [];
  for (const f of readdirSync(root).filter((f) => f.endsWith(".html")).sort()) found.push(...fromHtml(readFileSync(join(root, f), "utf8"), f));
  for (const f of SHELLS) if (existsSync(join(root, f))) found.push(...fromHtml(readFileSync(join(root, f), "utf8"), f));
  const adir = join(root, "assets");
  if (existsSync(adir)) for (const f of readdirSync(adir).filter((f) => f.endsWith(".js") && !SKIP_JS.has(f)).sort())
    found.push(...fromJs(readFileSync(join(adir, f), "utf8"), "assets/" + f));
  if (existsSync(join(root, "docs-render.mjs"))) found.push(...fromJs(readFileSync(join(root, "docs-render.mjs"), "utf8"), "docs-render.mjs"));
  found.push(...navEntries(root), ...contentEntries(root), ...(await mailEntries(root)), ...(await serverEntries(root)));
  const entries = {}, errors = [];
  for (const e of found) {
    if (!KEY_RE.test(e.key)) { errors.push(`${e.file}: key «${e.key}» is not dotted lowerCamel (e.g. rail.tools)`); continue; }
    if (e.error) { errors.push(`${e.file}: ${e.key}: ${e.error}`); continue; }
    if (!e.text) { errors.push(`${e.file}: ${e.key}: empty English`); continue; }
    const text = e.text;   // Mails behalten ihre Zeilenumbrüche; Seiten sind schon geglättet
    const have = entries[e.key];
    if (!have) entries[e.key] = { text, src: hashOf(text), where: [e.file], part: e.part || "shell", bundle: e.bundle || "ui", how: e.how, ...(e.ctx ? { ctx: e.ctx } : {}), ...(e.says && e.says.length ? { says: e.says } : {}), ...(e.line ? { at: `${e.file}:${e.line}` } : {}) };
    else if (have.text !== text) errors.push(`${e.file}: ${e.key}: «${text}» differs from «${have.text}» in ${have.where.join(", ")}`);
    else if (!have.where.includes(e.file)) have.where.push(e.file);
  }
  const sorted = {};
  for (const k of Object.keys(entries).sort()) sorted[k] = entries[k];
  return { entries: sorted, errors };
}

export const EN_FILE = (root = ROOT) => join(root, "assets", "i18n", "en.json");
export const BUNDLE_DIR = { ui: ["assets", "i18n"], mail: ["api", "i18n"] };
export const bundleFile = (root, bundle, lang) => join(root, ...BUNDLE_DIR[bundle], lang + ".json");
export const serialize = (entries) => JSON.stringify(entries, null, 1) + "\n";

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes("--dry");
  const { entries, errors } = await collect();
  if (errors.length) { for (const e of errors) console.error("error: " + e); process.exit(1); }
  const next = serialize(entries), file = EN_FILE();
  const prev = existsSync(file) ? readFileSync(file, "utf8") : "";
  const old = prev ? JSON.parse(prev) : {};
  const added = Object.keys(entries).filter((k) => !old[k]), gone = Object.keys(old).filter((k) => !entries[k]);
  const changed = Object.keys(entries).filter((k) => old[k] && old[k].src !== entries[k].src);
  const byPart = PARTS.map((p) => `${p} ${Object.values(entries).filter((e) => e.part === p).length}`).join(" · ");
  console.log(`${Object.keys(entries).length} keys (${byPart}) · ${added.length} new · ${changed.length} English changed · ${gone.length} gone`);
  for (const k of changed) console.log(`  changed ${k}: «${old[k].text}» → «${entries[k].text}»`);
  if (prev === next) console.log("en.json is up to date");
  else if (dry) console.log("en.json would change (--dry: nothing written)");
  else { writeFileSync(file, next); console.log("wrote " + file.slice(ROOT.length + 1)); }
}
