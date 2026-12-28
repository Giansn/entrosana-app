// docs-render.mjs — Markdown-Hosts (docs.entrosana.app, atrium.entrosana.com): eine kleine Teilmenge Markdown, in eine
// Hülle gesetzt, mit Seitenleiste nach Gruppen (docs-site/pages.json), Brotkrume, «On this page», Vor/Zurück,
// Hinweiskästen und Suchindex. Bewusst ohne Abhängigkeit: die Seiten schreiben wir selbst.
import { readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { apply as applyI18n, hashOf, langUrlOf } from "./i18n-html.mjs";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => s.toLowerCase().replace(/`/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Das Inhaltsverzeichnis: Gruppen mit Seiten. Schlüssel = Pfad unter der Basis, Datei = <dir>/<key>.md.
// Texte des Renderers über t() (i18n, 2026-12-01): lookup ist das Wörterbuch der Oberfläche (serve.mjs), Englisch der Rückfall.
let lookup = null;
const t = (key, en, vars) => { const s = (lookup && lookup(key, en)) || en; return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m)) : s; };
// Präfix der Navigationsschlüssel je Ordner, wie in tools/i18n-extract.mjs (DOC_SITES).
const NAV_PREFIX = { "docs-site": "docs.nav", "docs-dev": "dev.nav", "atrium-site": "atrium.nav" };
const navSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const navKey = (dir, key) => `${NAV_PREFIX[dir] || "docs.nav"}.${key.replace(/\//g, ".")}`;
// Eine übersetzte Seite trägt in der ersten Zeile das Kürzel ihres englischen Originals: <!-- i18n-src: 1a2b3c4d -->.
// tools/i18n-docs.mjs schreibt und prüft es; hier wird die Zeile nur entfernt.
const SRC_LINE = /^<!--\s*i18n-src:\s*([0-9a-f]+)\s*-->\s*\n?/;
export const docSrc = (text) => { const m = SRC_LINE.exec(String(text)); return m ? m[1] : null; };
export const docHash = (text) => hashOf(String(text).replace(/\r\n?/g, "\n"));

export function manifest(root, dir = "docs-site") {
  const m = JSON.parse(readFileSync(join(root, dir, "pages.json"), "utf8"));
  const flat = [];
  for (const g of m.groups) for (const it of g.items) flat.push({ key: it.key, label: it.label, desc: it.desc || "", group: g.title });
  return { groups: m.groups, flat, has: (k) => flat.some((p) => p.key === k) };
}

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(`<code>${esc(c)}</code>`); return `@@c${codes.length - 1}@@`; });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${u}"${/^https?:\/\//.test(u) && !/^https?:\/\/(docs\.|atrium\.)?entrosana\.(app|com)\//.test(u) ? ' rel="noopener"' : ""}>${t}</a>`);
  return s.replace(/@@c(\d+)@@/g, (m, i) => codes[Number(i)]);
}

const CALLOUT = { Note: () => t("docs.callout.note", "Note"), Tip: () => t("docs.callout.tip", "Tip"), Warning: () => t("docs.callout.warning", "Warning"), Owner: () => t("docs.callout.owner", "Owner") };
export function render(md, opts = {}) {
  const lines = String(md).replace(SRC_LINE, "").replace(/\r\n?/g, "\n").split("\n");
  const inl = opts.link ? (x) => inline(x).replace(/href="([^"]*)"/g, (m, u) => `href="${opts.link(u)}"`) : inline;
  const out = [], toc = []; let title = "", lede = "", para = [], i = 0, plain = [];
  const flush = () => {
    if (!para.length) return;
    const text = para.join(" "); para = []; plain.push(text);
    if (title && !lede) { lede = text; return; }
    out.push(`<p>${inl(text)}</p>`);
  };
  const LI = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) { flush(); const lang = line.slice(3).trim(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(`<div class="code"><pre tabindex="0"${lang ? ` data-lang="${esc(lang)}"` : ""}><code>${esc(buf.join("\n"))}</code></pre><button class="code__copy" type="button" aria-label="${esc(t("docs.copy", "Copy"))}">${esc(t("docs.copy", "Copy"))}</button></div>`); continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) { flush(); const level = h[1].length, text = h[2].trim(); if (level === 1 && !title) title = text; else { const id = slug(text); if (level === 2) toc.push({ id, text }); plain.push(text); out.push(`<h${level} id="${id}"><a class="anchor" href="#${id}">${inl(text)}</a></h${level}>`); } i++; continue; }
    if (/^\s*$/.test(line)) { flush(); i++; continue; }
    if (/^---+\s*$/.test(line)) { flush(); out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(line)) {
      flush(); const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      const text = buf.join(" "); const k = /^\*\*(Note|Tip|Warning|Owner):\*\*\s*/.exec(text);
      plain.push(text);
      if (k) out.push(`<aside class="callout callout--${k[1].toLowerCase()}"><span class="callout__k">${esc(CALLOUT[k[1]]())}</span><p>${inl(text.slice(k[0].length))}</p></aside>`);
      else out.push(`<blockquote><p>${inl(text)}</p></blockquote>`);
      continue;
    }
    if (/^\|/.test(line)) {
      flush(); const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]), body = rows.slice(1).filter((r) => !/^\|\s*:?-{2,}/.test(r));
      body.forEach((r) => plain.push(cells(r).join(" ")));
      // tabindex: was seitwärts rollt, muss die Tastatur erreichen (vierte Runde, dritte Prüfung N5; ebenso <pre> oben).
      // Wo nichts rollt, nimmt assets/docs.js den Halt wieder weg.
      out.push(`<div class="doc__scroll" tabindex="0"><table><thead><tr>${head.map((c) => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const li = LI.exec(line);
    if (li && !li[1]) {
      flush(); const ordered = /\d/.test(li[2]), items = [];
      while (i < lines.length) {
        const m = LI.exec(lines[i]);
        if (m && !m[1]) { items.push({ t: m[3], sub: [] }); i++; continue; }
        if (items.length && m && m[1]) { items[items.length - 1].sub.push(m[3]); i++; continue; }
        if (items.length && /^\s{2,}\S/.test(lines[i])) { items[items.length - 1].t += " " + lines[i].trim(); i++; continue; }
        break;
      }
      items.forEach((it) => plain.push(it.t + " " + it.sub.join(" ")));
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((it) => `<li>${inl(it.t)}${it.sub.length ? `<ul>${it.sub.map((s) => `<li>${inl(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</${tag}>`);
      continue;
    }
    para.push(line.trim()); i++;
  }
  flush();
  return { title, lede, toc, html: out.join("\n"), text: plain.join(" ").replace(/[`*\[\]]/g, "").slice(0, 4000), lede_html: lede ? inl(lede) : "" };
}

// Sprache (i18n, 2026-12-01): eine übersetzte Seite liegt als <dir>/<lang>/<key>.md neben dem Englischen;
// fehlt sie, gilt je Seite die englische <dir>/<key>.md (die Hülle und die Navigation sind trotzdem übersetzt,
// soweit das Wörterbuch reicht). Englisch (en, leer, Unbekanntes) liest nie einen Unterordner. Welche Sprachen
// es gibt, entscheidet serve.mjs (UI_LANGS_ON); die Adresse trägt sie als erstes Stück (/de/…).
const DOC_LANGS = ["de", "es"];
export function pageFile(root, dir, key, lang) {
  if (lang && lang !== "en" && (DOC_LANGS.includes(lang) || /^[a-z]{2}$/.test(lang))) { const f = join(root, dir, lang, key + ".md"); if (existsSync(f)) return { file: f, lang }; }
  return { file: join(root, dir, key + ".md"), lang: "en" };
}
// In welchen der eingeschalteten Sprachen es eine Seite wirklich gibt (F10, 28.12.). Nur sie stehen in der Liste für Suchmaschinen und im Kopf der Seite:
// eine Seite, die noch nicht übersetzt ist, steht unter /de/ mit englischem Text und galt dort als deutsche Fassung.
export const docLangs = (root, dir, key, langs) => langs.filter((l) => l === "en" || pageFile(root, dir, key, l).lang === l);

// Eine Seite: Hülle mit {{title}} {{desc}} {{lede}} {{path}} {{crumb}} {{nav}} {{toc}} {{content}} {{prevnext}} {{updated}} {{group}}
// und {{langs}} (Umschalter, leer bei einer Sprache).
// opts: dir, base ("" oder "/docs"), extra (Rail-Einträge vor den Gruppen), lang, langs (eingeschaltete Sprachen),
// dict (lookup(key, englisch) der Oberfläche für lang), host (für hreflang), hub ("https://entrosana.app").
// Der Pfad einer Seite auf ihrem Host: das Präfix (Atrium: /docs), die Sprache als erstes Stück, die erste Seite ohne Namen.
export const docPath = (key, lang = "en", base = "") => { const pre = base + (lang === "en" ? "" : "/" + lang); return key === "index" ? pre || "/" : pre + "/" + key; };
export function sitePage(root, key, shell, opts = {}) {
  const dir = opts.dir || "docs-site", base = opts.base || "", lang = /^[a-z]{2}$/.test(opts.lang || "") ? opts.lang : "en";
  const langs = opts.langs || ["en"];
  lookup = lang === "en" ? null : opts.dict || null;
  try {
    const man = manifest(root, dir);
    const page = man.flat.find((p) => p.key === key) || man.flat[0];
    const { file, lang: got } = pageFile(root, dir, page.key, lang);
    // Verweise in der Seite: Die Texte schreiben Docs-Pfade ohne Präfix (docs-dev und docs-site sind gleich). Hier kommen
    // das Präfix (Atrium: /docs) und das Sprachstück davor; Verweise auf den Hub bekommen ?lang=.
    const hub = opts.hub || "https://entrosana.app";
    const pre = lang === "en" ? "" : "/" + lang;
    const docsKeys = new Set(manifest(root, opts.navDir || dir).flat.map((p) => p.key));
    const link = lang === "en" && !base ? null : (u) => {
      if (base && u[0] === "/" && docsKeys.has(u.slice(1).split(/[?#]/)[0])) u = base + u;
      if (lang === "en") return u;
      if (/^\/(?!\/|assets\/)/.test(u) && (!base || u === base || u.startsWith(base + "/"))) return base + pre + (u.slice(base.length) === "/" ? "" : u.slice(base.length));
      if (u.startsWith(hub + "/") || u === hub) { const [p, h] = u.split("#"); return p + (p.includes("?") ? "&" : "?") + "lang=" + lang + (h ? "#" + h : ""); }
      return u;
    };
    const r = render(readFileSync(file, "utf8"), { link });
    // Seite noch nicht übersetzt: Hülle in der Sprache, der Text englisch, mit lang="en" und einem Satz dazu.
    if (lang !== "en" && got === "en") r.html = `<p class="note note--idle">${esc(t("docs.untranslated", "This page is not translated yet; it is shown in English."))}</p>\n` + r.html;
    const hrefOf = (k, l = lang) => docPath(k, l, base);
    const navMan = opts.navDir ? manifest(root, opts.navDir) : man;   // navDir: Rail aus einem anderen Verzeichnis (Landung des Atriums zeigt die Docs)
    const navDir = opts.navDir || dir;
    const lab = (d, it) => t(navKey(d, it.key) + ".label", it.label);
    const grp = (d, g) => t(`${NAV_PREFIX[d] || "docs.nav"}.group.${navSlug(g.title)}`, g.title);
    const nav = (opts.extra || []).map((x) => `    <a class="rail__item${x.active ? " is-active" : ""}" href="${x.href === "/" && pre ? pre : x.href}"${x.active ? ' aria-current="page"' : ""}>${x.glyph || ""} ${esc(x.labelKey ? t(x.labelKey, x.label) : x.label)}</a>`)
      .concat(navMan.groups.map((g) => {
        const cur = opts.navDir ? null : page.key;
        const open = g.items.some((it) => it.key === cur) || g.items.length <= 1;
        const items = g.items.map((it) => `      <a class="rail__item rail__item--plain${it.key === cur ? " is-active" : ""}" href="${hrefOf(it.key)}"${it.key === cur ? ' aria-current="page"' : ""}>${esc(lab(navDir, it))}</a>`).join("\n");
        if (g.items.length === 1) return items;   // eine Seite allein braucht keine Klappe (Overview, Changelog)
        return `    <details class="rail__sec"${open ? " open" : ""}><summary class="rail__group rail__sum">${esc(grp(navDir, g))}</summary>\n${items}\n    </details>`;
      })).join("\n");
    const onPage = t("docs.onThisPage", "On this page");
    const toc = r.toc.length ? `<nav class="doc__toc" aria-label="${esc(onPage)}"><span class="eyebrow">${esc(onPage)}</span>${r.toc.map((x) => `<a href="#${x.id}">${esc(x.text)}</a>`).join("")}</nav>` : "";
    const pdesc = page.desc ? t(navKey(dir, page.key) + ".desc", page.desc) : "";
    const desc = (pdesc || r.lede).replace(/`/g, "").replace(/\*\*?/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    const idx = man.flat.findIndex((p) => p.key === page.key), prev = idx > 0 ? man.flat[idx - 1] : null, next = idx < man.flat.length - 1 ? man.flat[idx + 1] : null;
    const prevnext = man.flat.length > 1 ? `<nav class="doc__pn" aria-label="${esc(t("docs.prevNext", "Previous and next"))}">${prev ? `<a class="doc__pn-a" href="${hrefOf(prev.key)}"><span class="fine">${esc(t("docs.previous", "Previous"))}</span><b>${esc(lab(dir, prev))}</b></a>` : "<span></span>"}${next ? `<a class="doc__pn-a doc__pn-a--next" href="${hrefOf(next.key)}"><span class="fine">${esc(t("docs.next", "Next"))}</span><b>${esc(lab(dir, next))}</b></a>` : "<span></span>"}</nav>` : "";
    const mtime = statSync(file).mtime;
    let updated = mtime.toISOString().slice(0, 10);
    if (lang !== "en") try { updated = new Intl.DateTimeFormat(opts.locale || lang, { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" }).format(mtime); } catch { /* bleibt ISO */ }
    const label = lab(dir, page), group = grp(dir, { title: page.group });
    const crumb = page.key === "index" ? esc(label) : `${esc(group)} <i>/</i> <b>${esc(label)}</b>`;
    const titletag = page.key === "index" ? esc(r.title || label) : `${esc(r.title || label)} | ${esc(opts.site || "entrosana docs")}`;
    // Umschalter und hreflang nur, wenn mehr als eine Sprache an ist.
    let langsHtml = "", alt = "";
    if (langs.length > 1) {
      const names = { en: "English", de: "Deutsch", es: "Español" };
      const btns = langs.map((l) => `<a class="rail__langbtn" href="${hrefOf(page.key, l)}" hreflang="${l}" lang="${l}" title="${esc(names[l] || l)}"${l === lang ? ' aria-current="true"' : ""}>${l.toUpperCase()}</a>`).join("");
      langsHtml = `<div class="rail__lang" role="group" aria-label="${esc(t("lang.label", "Language"))}">${btns}</div>`;
      const has = docLangs(root, dir, page.key, langs);
      if (opts.host && has.length > 1) alt = has.map((l) => `<link rel="alternate" hreflang="${l}" href="https://${opts.host}${hrefOf(page.key, l)}">`).join("\n") + `\n<link rel="alternate" hreflang="x-default" href="https://${opts.host}${hrefOf(page.key, "en")}">\n`;
    }
    let html = shell;
    if (lang !== "en" || langs.length > 1) html = html.replace(/<html lang="en"/, `<html lang="${lang}" data-i18n-fixed="${lang}"`);
    html = html.replace("{{titletag}}", titletag).replace(/\{\{title\}\}/g, esc(r.title || label)).replace(/\{\{desc\}\}/g, esc(desc)).replace("{{lede}}", r.lede_html).replace(/\{\{path\}\}/g, hrefOf(page.key, got))
                .replace("{{crumb}}", crumb).replace("{{group}}", esc(group)).replace("{{nav}}", nav).replace("{{toc}}", toc).replace("{{content}}", r.html)
                .replace("{{prevnext}}", prevnext).replace("{{updatedline}}", esc(t("docs.lastUpdated", "Last updated {date}", { date: updated }))).replace(/\{\{langs\}\}/g, langsHtml)
                .replace("</head>", () => alt + "</head>");
    if (lang !== "en" && got === "en") html = html.replace(/<article class="doc">/, '<article class="doc" lang="en">');
    if (lang !== "en") {
      // Die Hülle selbst (data-i18n wie in den Seiten des Hubs), Suchindex der Sprache, Verweise auf den Hub mit ?lang=.
      if (lookup) html = applyI18n(html, lookup);
      html = html.replace(new RegExp(`data-index="${base}/`), `data-index="${base}/${lang}/`);
      html = html.replace(/href="(https:\/\/entrosana\.app[^"#]*)(#[^"]*)?"/g, (m, u, h) => /[?&](amp;)?lang=/.test(u) ? m : `href="${u}${u.includes("?") ? "&amp;" : "?"}lang=${lang}${h || ""}"`);
    }
    return html;
  } finally { lookup = null; }
}

// Suchindex: je Seite Pfad, Titel, Gruppe, Überschriften, Text; in der Sprache, soweit übersetzt.
export function siteIndex(root, opts = {}) {
  const dir = opts.dir || "docs-site", base = opts.base || "", lang = /^[a-z]{2}$/.test(opts.lang || "") ? opts.lang : "en";
  const pre = lang === "en" ? "" : "/" + lang;
  lookup = lang === "en" ? null : opts.dict || null;
  try {
    const man = manifest(root, dir);
    return man.flat.map((p) => { const r = render(readFileSync(pageFile(root, dir, p.key, lang).file, "utf8")); return { path: p.key === "index" ? (base + pre || "/") : base + pre + "/" + p.key, title: r.title || t(navKey(dir, p.key) + ".label", p.label), group: t(`${NAV_PREFIX[dir] || "docs.nav"}.group.${navSlug(p.group)}`, p.group), heads: r.toc.map((x) => x.text), text: r.text.slice(0, 1200) }; });
  } finally { lookup = null; }
}
export function siteStamp(root, dir = "docs-site", lang = null) {
  const man = manifest(root, dir);
  const langFiles = lang && lang !== "en" ? man.flat.map((p) => join(root, dir, lang, p.key + ".md")) : [];   // fehlt: 0, kommt sie dazu, ändert sich der Stempel
  return [join(root, dir, "pages.json")].concat(man.flat.map((p) => join(root, dir, p.key + ".md")), langFiles).map((f) => { try { return statSync(f).mtimeMs; } catch { return 0; } }).join(":");
}
