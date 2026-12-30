// Minimaler Server für entrosana.app.
//
// Bewusst ohne Fremdabhängigkeiten und ohne Dateisystem-Auflösung: die Zuordnung
// von URL zu Datei steht vollständig in ROUTES. Aus einer Anfrage wird nie ein
// Pfad gebaut, deshalb ist Pfad-Traversal strukturell ausgeschlossen und nicht
// bloss abgesichert. Neue Seite heisst: neuer Eintrag in ROUTES.
import { createServer } from "node:http";
import { readFileSync, statSync, existsSync, readdirSync } from "node:fs";
import { manifest as docsManifest, sitePage, siteIndex, siteStamp, docPath, docLangs } from "./docs-render.mjs";
import { apply as applyI18n, lookupOf, langUrlOf, hreflangLinks, sitemapXml } from "./i18n-html.mjs";
import { LOCALES } from "./api/i18n.mjs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4322);
const HOST = process.env.HOST || "127.0.0.1";
// Öffentlich gibt es genau einen Ursprung: https://entrosana.app. www und
// blankes http leiten dorthin um, sonst legt localStorage je Ursprung eine
// eigene, leere Kopie aller Daten an. Lokale Zugriffe (127.0.0.1, Proben)
// tragen einen anderen Host und bleiben unberührt.
const CANON = "entrosana.app";
// docs.entrosana.app (2026-09-10): Markdown aus docs-site/, gerendert in docs-render.mjs.
const DOCS_HOST = process.env.DOCS_HOST || "docs." + CANON;
// atrium.entrosana.com (2026-09-10): Landung aus atrium-site/, Docs in Entwicklung aus docs-dev/.
const ATRIUM_HOST = process.env.ATRIUM_HOST || "atrium.entrosana.com";
// Der einzige Schalter für die Sichtbarkeit in Suchmaschinen. Solange er false
// ist, geht auf jeder Seite X-Robots-Tag: noindex raus; die Seiten selbst
// tragen dazu nichts, damit es nur eine Stelle gibt. Auf true setzen, sobald
// der Hub öffentlich gefunden werden soll — mehr ist nicht zu tun, robots.txt
// und sitemap.xml richten sich danach. Routen mit private: true (was auf dem
// Gerät liegt, Konto, Team) behalten den noindex-Kopf auch dann.
// Testbau: INDEXABLE_TEST=1 in der Umgebung (wie I18N_ENABLED unten), damit api/test/public-page.test.mjs den
// eingeschalteten Zustand prüfen kann. Der Schalter für die Veröffentlichung bleibt das «false» in dieser Zeile.
const INDEXABLE = false || process.env.INDEXABLE_TEST === "1";
// Roboter, die Seiten für das Training grosser Sprachmodelle sammeln, bittet robots.txt auf der Plattform und den Docs draussen zu bleiben (2026-12-28), wie es
// entrosana.com und Atrium über das CDN schon tun. Das hängt nicht am Schalter für die Suchmaschinen. Hier steht kein Roboter einer Suchmaschine: wer
// draussen bleibt, sieht den noindex-Kopf nie. Google-Extended und Applebot-Extended sind keine Suchroboter, nur Namen für diese Bitte.
const NO_TRAINING = ["GPTBot", "ClaudeBot", "anthropic-ai", "Claude-Web", "CCBot", "Google-Extended", "Applebot-Extended", "Amazonbot", "Bytespider", "meta-externalagent",
  "cohere-ai", "MistralAI-Training", "Diffbot", "omgili"];
// Sprachen der Oberfläche (i18n, 2026-12-01). Die eine Stelle, an der eine Sprache veröffentlicht wird:
// erst wenn sie hier steht, bekommt jede Seite sie als data-i18n-on (assets/i18n.js zeigt dann den
// Umschalter), gibt es /de/… auf den Docs, ?lang=de mit Übersetzung schon im HTML, hreflang und
// Alternativen in der Sitemap. Für einen Testbau ohne Veröffentlichung: Umgebung I18N_ENABLED=en,de,es
// (dazu I18N_EXTRA_DIR=/pfad für ein Wörterbuch ausserhalb des Repos, etwa die Pseudo-Sprache xx).
// Deutsch seit 2026-12-28, Spanisch seit 2026-12-29. Diese Zeile allein nimmt sie nicht zurück: die Briefe richten sich nach der Sprache des Kontos, nicht nach ihr.
const UI_LANGS_ON = ["en", "de", "es"];
const LANGS_ON = process.env.I18N_ENABLED ? ["en"].concat(process.env.I18N_ENABLED.split(",").map((l) => l.trim()).filter((l) => /^[a-z]{2}$/.test(l) && l !== "en")) : UI_LANGS_ON;
// Sprache des Browsers beim ersten Besuch übernehmen (ohne Umleitung, im Browser): Entscheid des Eigentümers
// offen, Vorgabe nach PLAN aus. Veraltete Übersetzung zeigen statt Englisch: aus (Englisch ist dann richtig).
const UI_LANG_FROM_BROWSER = false;
const SHOW_STALE = false;
// Länder-Erkennung (2026-12-01, vorbereitet, aus). An: eine englische Seite ohne ?lang= bekommt am <html>
// data-i18n-suggest="de", wenn die gemeinsame Regel (lang-rule.js, dieselbe Datei wie auf entrosana.com) aus
// Accept-Language und Land eine andere eingeschaltete Sprache ergibt; assets/i18n.js zeigt dann einmal den Hinweis
// «Diese Seite gibt es auch auf Deutsch», sofern auf dem Gerät keine Wahl liegt und das Konto keine ui_lang hat.
// Nie eine Umleitung. Das Land (CF-IPCountry) gilt nur von 127.0.0.1, also von nginx, und erst, wenn nginx es
// überschreibt (deploy/nginx/app-country.conf: nur für Anfragen von Cloudflare-Adressen); vorher die Zeile dort
// installieren. Das Land wird nirgends gespeichert. Testbau: I18N_COUNTRY=1.
const COUNTRY_HINT = false;
const SUGGEST = COUNTRY_HINT || process.env.I18N_COUNTRY === "1";
const I18N_EXTRA_DIR = process.env.I18N_EXTRA_DIR || "";
// Was in die sitemap.xml gehört: die inhaltlichen Seiten. /project, /records,
// /projects und /services zeigen, was auf dem jeweiligen Gerät liegt — nichts
// davon hat in einem Suchindex etwas verloren.
const SITEMAP_BASE = ["/start", "/workspace", "/tools", "/modules", "/contribute", "/guidelines"];   // /start: Landeseite (2026-09-11)
// Dazu kommen die abgeleiteten Detailseiten ohne Entwurfsmarke, siehe deriveRoutes().
const SITEMAP = { get list() { return SITEMAP_BASE.concat([...DERIVED].filter(([, r]) => !r.draft).map(([p]) => p)); } };

const HTML = "text/html; charset=utf-8";
const CSS = "text/css; charset=utf-8";
const JS = "text/javascript; charset=utf-8";
const JSON_T = "application/json; charset=utf-8";
const ROUTES = new Map([
  ["/workspace",  { file: "index.html",      type: HTML }],   // Arbeitsfläche, bis 2026-10-31 auf "/"
  ["/start",      { file: "start.html",      type: HTML }],   // Landeseite (2026-09-11)
  ["/tools",      { file: "tools.html",      type: HTML }],
  ["/modules",    { file: "modules.html",    type: HTML }],
  ["/contribute", { file: "contribute.html", type: HTML }],
  ["/project",    { file: "project.html",    type: HTML, private: true }],
  ["/records",    { file: "records.html",    type: HTML, private: true }],
  ["/projects",   { file: "projects.html",   type: HTML, private: true }],
  ["/services",   { file: "services.html",   type: HTML, private: true }],
  // Detailseiten (/modules/*, /tools/*, /contribute/*) stehen nicht mehr hier:
  // sie werden aus assets/catalogue.js abgeleitet, siehe deriveRoutes(). Die
  // Allowlist bleibt: ein Slug, der nicht im Katalog steht, ist weiterhin 404.
  // Stand eines Beitrags und Einreichen (Phase 4). Nicht in der Sitemap.
  ["/contribute/status",               { file: "status.html", type: HTML, private: true }],
  ["/me",                              { file: "me.html", type: HTML, private: true }],
  ["/guidelines",                      { file: "guidelines.html", type: HTML }],   // Regeln in einer Seite (2026-09-10)
  ["/review",                          { file: "review.html", type: HTML, private: true }],   // Team: Schlange, Entscheide, Bewerbungen
  ["/me/modules",                      { file: "module.html", type: HTML, private: true }],   // Beitragende: eigene Module bearbeiten
  ["/request",                         { file: "request.html", type: HTML }],
  ["/contribute/submit",               { file: "submit.html", type: HTML }],
  ["/assets/catalogue.js",   { file: "assets/catalogue.js",   type: JS }],
  ["/assets/catalogue-sizes.js", { file: "assets/catalogue-sizes.js", type: JS }],
  ["/assets/cards.js",       { file: "assets/cards.js",       type: JS }],
  ["/assets/detail.js",      { file: "assets/detail.js",      type: JS }],
  ["/assets/services-ui.js", { file: "assets/services-ui.js", type: JS }],
  ["/assets/docs.js",     { file: "assets/docs.js",     type: JS }],   // Docs-Hosts: Kopierknöpfe und Suche (2026-09-11)
  ["/assets/app.css",     { file: "assets/app.css",     type: CSS }],
  ["/assets/app.js",      { file: "assets/app.js",      type: JS }],
  ["/assets/overview.js", { file: "assets/overview.js", type: JS }],
  ["/assets/dialog.js",   { file: "assets/dialog.js",   type: JS }],
  ["/assets/propose.js",  { file: "assets/propose.js",  type: JS }],   // Ablauf vor dem Vorschlagsformular (2026-10-31)
  ["/assets/rail-projects.js", { file: "assets/rail-projects.js", type: JS }],
  ["/assets/project.js",  { file: "assets/project.js",  type: JS }],
  ["/assets/project-head.js", { file: "assets/project-head.js", type: JS }],
  ["/assets/project.css", { file: "assets/project.css", type: CSS }],
  ["/assets/project-shell.css", { file: "assets/project-shell.css", type: CSS }],
  ["/assets/seeds.js",    { file: "assets/seeds.js",    type: JS }],
  ["/assets/theme.js",    { file: "assets/theme.js",    type: JS }],
  // Sprache der Oberfläche (i18n, 2026-12-01): Laufzeit und je Sprache ein Wörterbuch. en.json wird nicht
  // ausgeliefert: Englisch steht in den Seiten selbst, die Datei ist nur Arbeitsstand für tools/i18n-*.
  ["/assets/i18n.js",     { file: "assets/i18n.js",     type: JS }],
  ["/assets/i18n/de.json", { file: "assets/i18n/de.json", type: JSON_T }],
  ["/assets/i18n/es.json", { file: "assets/i18n/es.json", type: JSON_T }],
  // Weitere Wörterbücher nur im Testbau, aus I18N_EXTRA_DIR (ausserhalb des Repos, siehe unten).
  ["/assets/status.js",   { file: "assets/status.js",   type: JS }],
  ["/assets/me.js",       { file: "assets/me.js",       type: JS }],
  ["/assets/review.js",       { file: "assets/review.js",       type: JS }],
  ["/assets/module.js",       { file: "assets/module.js",       type: JS }],
  ["/assets/request.js",  { file: "assets/request.js",  type: JS }],
  ["/assets/languages.js", { file: "assets/languages.js", type: JS }],
  ["/assets/profile.js",  { file: "assets/profile.js",  type: JS }],
  ["/assets/portfolio.js", { file: "assets/portfolio.js", type: JS }],   // Portfolio im Reiter «Profile» von /me (028, 2026-12-27)
  ["/assets/portfolio.css", { file: "assets/portfolio.css", type: CSS }],   // seine Gestaltung, auch für /p/<id>
  ["/assets/search.js",   { file: "assets/search.js",   type: JS }],
  ["/assets/submit.js",   { file: "assets/submit.js",   type: JS }],
  ["/assets/mark.svg",    { file: "assets/mark.svg",    type: "image/svg+xml" }],
  ["/assets/fonts/inconsolata-latin.woff2",     { file: "assets/fonts/inconsolata-latin.woff2",     type: "font/woff2" }],
  ["/assets/fonts/inconsolata-latin-ext.woff2", { file: "assets/fonts/inconsolata-latin-ext.woff2", type: "font/woff2" }],
  // Der Lizenztext geht mit der Schrift mit (SIL OFL 1.1, Bedingung 2): in den Dateien selbst stehen nur Urheber und Verweis (2026-12-28).
  ["/assets/fonts/Inconsolata-OFL.txt", { file: "assets/fonts/Inconsolata-OFL.txt", type: "text/plain; charset=utf-8" }],
  // Drei Folien aus «Value System» für die Landeseite (Eigentümer erlaubt 2026-10-31).
  ["/assets/vs-slide-1.webp", { file: "assets/vs-slide-1.webp", type: "image/webp" }],
  ["/assets/vs-slide-2.webp", { file: "assets/vs-slide-2.webp", type: "image/webp" }],
  ["/assets/vs-slide-5.webp", { file: "assets/vs-slide-5.webp", type: "image/webp" }],
  // Vorschaubild für geteilte Links. Wird nicht von der Seite geladen, sondern
  // von fremden Diensten geholt, deshalb greift die CSP hier nicht.
  ["/assets/share-1200x630.png", { file: "assets/share-1200x630.png", type: "image/png" }],
]);

if (I18N_EXTRA_DIR && existsSync(I18N_EXTRA_DIR)) for (const f of readdirSync(I18N_EXTRA_DIR).filter((f) => /^[a-z]{2}\.json$/.test(f)))
  ROUTES.set(`/assets/i18n/${f}`, { file: `assets/i18n/${f}`, path: join(I18N_EXTRA_DIR, f), type: JSON_T });

// Die Seiten sind eigenständig: kein fremdes Skript, kein fremder Stil, kein
// fremdes Bild. Das einzige Skript ist der Themenumschalter von hier, deshalb
// 'self' und nicht 'unsafe-inline'. Schriften und das Rauschen im Hintergrund
// stecken als data:-URI in den eigenen Dateien.
const CSP = "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; " +
            "img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self'; " +
            "form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
// Was die Seiten vom Gerät nie brauchen, ist ausdrücklich aus (2026-12-27, Audit Fund 18): Bewegungssensoren, Kamera,
// Bildschirmaufnahme, Standort, Mikrofon, MIDI, Zahlung, USB. Gilt auch für alles, was in einem Rahmen der Seite liefe.
const PERMISSIONS = "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=()";

// Die Regel läuft hier wie im Browser der .com-Seite: als Skript im Sandkasten (wie der Katalog unten).
const LANG_RULE = (() => { const box = {}; vm.runInNewContext(readFileSync(join(ROOT, "lang-rule.js"), "utf8"), box, { timeout: 1000 }); return box.EntrosanaLangRule; })();
const COUNTRY_LANG = JSON.parse(readFileSync(join(ROOT, "country-lang.json"), "utf8"));
// Sprache für den Hinweis, oder "": nur mit SUGGEST, mehr als einer Sprache und auf einer englischen Seite ohne ?lang=.
function suggestFor(req, lang, trusted) {
  if (!SUGGEST || LANGS_ON.length < 2 || lang !== "en") return "";
  const country = trusted ? String(req.headers["cf-ipcountry"] || "") : "";
  return LANG_RULE.hint({ browser: LANG_RULE.parseAccept(req.headers["accept-language"]), country, table: COUNTRY_LANG,
                          published: LANGS_ON, page: "en" }) || "";
}
// Dieselbe Seite mit data-i18n-suggest; je Fassung und Sprache gehalten (eigener ETag).
const suggestCache = new WeakMap();
function suggested(entry, s) {
  if (!s) return entry;
  let m = suggestCache.get(entry); if (!m) { m = new Map(); suggestCache.set(entry, m); }
  if (!m.has(s)) {
    const body = Buffer.from(entry.body.toString("utf8").replace(/<html(\s|>)/, (x, c) => `<html data-i18n-suggest="${s}"${c}`), "utf8");
    m.set(s, { body, etag: `W/"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`, type: entry.type });
  }
  return m.get(s);
}

// Abgeleitete Routen: der Katalog wird so gelesen, wie der Browser ihn liest
// (im Sandkasten, ohne Netz), und je Eintrag entsteht /abschnitt/slug auf
// detail.html. Ändert sich die Datei, wird neu abgeleitet, ohne Neustart.
const CATALOGUE = join(ROOT, "assets", "catalogue.js");
let DERIVED = new Map(), catalogueTag = "";
function deriveRoutes() {
  const s = statSync(CATALOGUE);
  const tag = `${s.mtimeMs}-${s.size}`;
  if (tag === catalogueTag) return;
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(CATALOGUE, "utf8"), sandbox, { timeout: 1000 });
  const cat = sandbox.window.__catalogue || {};
  const m = new Map();
  for (const sec of ["modules", "tools", "contribute"]) {
    for (const e of ((cat[sec] || {}).list || [])) {
      if (typeof e.slug === "string" && /^[a-z0-9][a-z0-9-]{0,60}$/.test(e.slug)) {
        const title = oneLine(e.title);
        m.set(`/${sec}/${e.slug}`, { file: "detail.html", type: HTML, draft: !!e.draft, sec, slug: e.slug, contributed: e.track === "contributed",
                                     meta: title ? { title, description: clip(e.lede, 200) } : null });
      }
    }
  }
  DERIVED = m; catalogueTag = tag; metaCache.clear();
  console.log(`entrosana-app derived ${m.size} detail routes from catalogue.js`);
}
// Text aus dem Katalog für den Seitenkopf: eine Zeile, höchstens max Zeichen, an
// einer Wortgrenze gekürzt und dann mit «…».
function oneLine(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
function clip(s, max) {
  const t = oneLine(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1), sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–-]+$/, "") + "…";
}
const metaCache = new Map();
try { deriveRoutes(); } catch (e) { console.error("catalogue.js not derivable:", e.message); }

const cache = new Map();
// Versionen von Hand (?v=…) waren die Regel, weil die Kante Assets vier Stunden
// vorhält. Seit 2026-09-09 setzt der Server sie selbst: jeder Verweis auf
// /assets/<datei> in einer HTML-Seite bekommt den Inhalts-Hash der Datei als
// ?v=. Ändert sich ein Asset (Katalog, Checklisten, CSS), ändert sich der
// Verweis, und die Kante liefert die neue Fassung sofort. Das <html>-Element
// trägt den Hash des Katalogs (data-cv), damit search.js ihn nachladen kann.
// Auch mit der ganzen Adresse davor: das Vorschaubild für geteilte Verweise steht so da, und Dienste, die Bilder nach Adresse aufbewahren, zeigten sonst
// weiter das alte (2026-12-28).
const ASSET_REF = /(["'])(https:\/\/entrosana\.app)?\/assets\/([A-Za-z0-9._-]+)(\?v=[0-9A-Za-z_-]+)?\1/g;
function assetTag(name) {
  const e = cache.get("assets/" + name);
  return e ? createHash("sha1").update(e.body).digest("base64url").slice(0, 10) : null;
}
// Dazu data-i18n-v (2026-12-01): ein Kürzel über alle Wörterbücher. i18n.js hängt es als ?v= an den
// Abruf und hält das Wörterbuch damit im Speicher des Geräts, bis sich eine Übersetzung ändert.
const I18N_DICTS = () => [...ROUTES.keys()].filter(p => /^\/assets\/i18n\/[a-z]{2}\.json$/.test(p)).map(p => p.slice(8));
// Die Schalter von oben als Attribute am <html>, nur wenn sie vom Englisch-allein abweichen (sonst bleibt jede
// Seite Byte für Byte, was sie war, ausser data-i18n-v).
const i18nAttrs = () => (LANGS_ON.length > 1 ? ` data-i18n-on="${LANGS_ON.join(",")}"` : "") + (UI_LANG_FROM_BROWSER ? ' data-i18n-auto="1"' : "") + (SHOW_STALE ? ' data-i18n-stale="show"' : "");
function i18nTag() {
  return createHash("sha1").update(I18N_DICTS().map(n => n + ":" + (assetTag(n) || "")).join("|")).digest("base64url").slice(0, 10);
}
function version(src) {
  const cv = assetTag("catalogue.js") || "", iv = i18nTag();
  return src.replace(ASSET_REF, (m, q, own = "", name) => { const tag = assetTag(name); return tag ? `${q}${own}/assets/${name}?v=${tag}${q}` : m; })
            .replace(/<html(\s|>)/, (m, s) => `<html data-cv="${cv}" data-i18n-v="${iv}"${i18nAttrs()}${s}`);
}
function load(route) {
  const path = route.path || join(ROOT, route.file);
  const source = readFileSync(path);
  const s = statSync(path);
  const srcTag = `${s.mtimeMs.toString(36)}-${source.length.toString(36)}`;
  const isHtml = route.type === HTML;
  const body = isHtml ? Buffer.from(version(source.toString("utf8")), "utf8") : source;
  const etag = isHtml ? `W/"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"` : `W/"${srcTag}"`;
  cache.set(route.file, { body, etag, type: route.type, srcTag });
}
// detail.html gehört zu keiner festen Route mehr, wird aber von allen
// abgeleiteten gebraucht; deshalb steht sie hier ausdrücklich.
const DETAIL = { file: "detail.html", type: HTML };
// Eine Datei, aber je Eintrag ein eigener Kopf: Titel, Beschreibung, canonical und
// og:url des Eintrags stehen schon im ausgelieferten HTML. Link-Vorschauen und
// Suchmaschinen führen kein JS aus; ohne das zeigten alle Detailseiten, auch die
// unter /tools und /contribute, den Kopf der Modulübersicht. Gehalten, bis
// detail.html, ein Asset (neue ?v=) oder der Katalog sich ändert.
const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function withMeta(path, route, base, meta = route.meta, cacheKey = path) {
  const hit = metaCache.get(cacheKey);
  if (hit && hit.base === base && hit.meta === meta) return hit.entry;
  const title = attr(meta.title + " | entrosana"), desc = attr(meta.description), url = attr(`https://${CANON}${path}`);
  // Ersetzen über Funktionen, damit ein «$» im Katalogtext nicht als Muster gilt.
  const set = (html, re, value) => html.replace(re, (m, a, b) => a + value + b);
  let html = base.body.toString("utf8").replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
  html = set(html, /(<link rel="canonical" href=")[^"]*(")/, url);
  html = set(html, /(<meta property="og:url" content=")[^"]*(")/, url);
  html = set(html, /(<meta property="og:title" content=")[^"]*(")/, title);
  html = set(html, /(<meta name="twitter:title" content=")[^"]*(")/, title);
  if (desc) {
    html = set(html, /(<meta name="description" content=")[^"]*(")/, desc);
    html = set(html, /(<meta property="og:description" content=")[^"]*(")/, desc);
    html = set(html, /(<meta name="twitter:description" content=")[^"]*(")/, desc);
  }
  const body = Buffer.from(html, "utf8");
  const entry = { body, etag: `W/"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`, type: HTML };
  metaCache.set(cacheKey, { base, meta, entry });
  return entry;
}

// Sprache im HTML (i18n, 2026-12-01). Mit ?lang=xx (eingeschaltet, nicht en) kommt die Seite schon übersetzt
// an: Link-Vorschauen und Suchmaschinen führen kein JS aus. Dieselben Regeln wie assets/i18n.js (i18n-html.mjs),
// Übersetzungen nur über dem Englisch, aus dem sie entstanden. Ist mehr als eine Sprache an, trägt jede Seite
// hreflang-Verweise auf ihre Fassungen; canonical und og:url zeigen auf die Fassung selbst.
const dictCache = new Map();
function dictFor(lang) {
  const name = `i18n/${lang}.json`, tag = assetTag(name);
  if (!tag) return null;
  const hit = dictCache.get(lang);
  if (hit && hit.tag === tag) return hit;
  let dict = {};
  try { dict = JSON.parse(cache.get("assets/" + name).body.toString("utf8")); } catch { /* kaputtes Wörterbuch: Englisch */ }
  const d = { tag, dict, lookup: lookupOf(dict, { showStale: SHOW_STALE }) };
  dictCache.set(lang, d);
  return d;
}
function askedLang(url) {
  const q = url.indexOf("?");
  if (q < 0) return "en";
  const l = (new URLSearchParams(url.slice(q + 1)).get("lang") || "").toLowerCase();
  return LANGS_ON.includes(l) ? l : "en";
}
const langUrl = (path, lang) => langUrlOf(CANON, path, lang);
// Kopf eines Katalogeintrags in der Sprache (cat.<abschnitt>.<slug>.title/lede); Beiträge bleiben, wie sie sind.
const metaLang = new Map();
function metaIn(route, lang) {
  if (lang === "en" || route.contributed) return route.meta;
  const d = dictFor(lang); if (!d) return route.meta;
  const k = `${route.sec}/${route.slug}/${lang}`, hit = metaLang.get(k);
  if (hit && hit.tag === d.tag && hit.src === route.meta) return hit.meta;
  const cat = readCatalogueRaw(), e = ((cat[route.sec] || {}).list || []).find((x) => x.slug === route.slug) || {};
  const title = d.lookup(`cat.${route.sec}.${route.slug}.title`, oneLine(e.title)), lede = d.lookup(`cat.${route.sec}.${route.slug}.lede`, oneLine(e.lede));
  const meta = { title: title ? oneLine(title) : route.meta.title, description: lede ? clip(lede, 200) : route.meta.description };
  metaLang.set(k, { tag: d.tag, src: route.meta, meta });
  return meta;
}
let rawCat = { tag: "", cat: {} };
function readCatalogueRaw() {
  if (rawCat.tag === catalogueTag) return rawCat.cat;
  const sandbox = { window: {} };
  try { vm.runInNewContext(readFileSync(CATALOGUE, "utf8"), sandbox, { timeout: 1000 }); } catch { /* wie deriveRoutes */ }
  rawCat = { tag: catalogueTag, cat: sandbox.window.__catalogue || {} };
  return rawCat.cat;
}
const langCache = new Map();
function localized(entry, lang, path, cacheKey) {
  if (lang === "en" && LANGS_ON.length < 2) return entry;
  const d = lang === "en" ? null : dictFor(lang);
  const key = cacheKey + "|" + lang, hit = langCache.get(key);
  if (hit && hit.base === entry && hit.tag === (d ? d.tag : "")) return hit.entry;
  let html = entry.body.toString("utf8");
  if (d) {
    html = applyI18n(html, d.lookup).replace(/(<html\b[^>]*\slang=")en(")/, (m, a, b) => a + lang + b);
    // Das Wörterbuch als Datenblock vor i18n.js: so zeichnen auch die Skripte schon beim ersten Besuch übersetzt
    // (assets/i18n.js liest ihn, wenn das Gerät keins vom heutigen Stand hat). Kein Code, deshalb mit script-src 'self' vereinbar.
    const data = JSON.stringify(d.dict).replace(/</g, "\\u003c");
    html = html.replace(/<script src="\/assets\/i18n\.js/, (m) => `<script type="application/json" id="i18n-dict" data-lang="${lang}">${data}</script>\n${m}`);
    const self = attr(langUrl(path, lang));
    html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, (m, a, b) => a + self + b).replace(/(<meta property="og:url" content=")[^"]*(")/, (m, a, b) => a + self + b);
  }
  html = html.replace("</head>", () => hreflangLinks(CANON, path, LANGS_ON) + "</head>");
  const body = Buffer.from(html, "utf8");
  const out = { body, etag: `W/"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`, type: entry.type };
  langCache.set(key, { base: entry, tag: d ? d.tag : "", entry: out });
  return out;
}
// Unbekannte Adresse: die Arbeitsfläche kommt mit 404 und sagt es seit 2026-12-26 auch. Der Hinweis steht in
// index.html (data-missing, hidden), damit sein Text wie jeder andere übersetzt wird; hier fällt nur das hidden weg.
function missing(entry) {
  const body = Buffer.from(entry.body.toString("utf8").replace(/(<[^>]*\sdata-missing)\s+hidden(?=[\s>])/, "$1"), "utf8");
  return { body, etag: entry.etag, type: entry.type };
}
// /p/<id> und /contributors/<name>: das öffentliche Profil, alleinstehend ohne
// Leiste und Kopfleiste (2026-09-10).
const PROFILE = { file: "contributor.html", type: HTML };
// Ob eine Profilseite in einen Suchindex darf (2026-12-27, Audit Fund 10; Entscheid: die öffentliche Seite ist die
// Wahl der Person, und bis sie eingeschaltet ist, bleibt ihre Adresse aus dem Index). Die Hülle ist für alle
// Profile dieselbe Datei, und welches Konto seine Seite eingeschaltet hat, weiss nur der Dienst: serve.mjs fragt ihn
// auf derselben Maschine (API_ORIGIN), merkt sich die Antwort eine Minute und sagt im Zweifel nein (Dienst weg, keine
// Antwort in 1,5 s). Gefragt wird nur, wenn INDEXABLE an ist; vorher trägt ohnehin jede Seite noindex. Vor diesem
// Schritt wäre mit dem Schalter jede Profiladresse freigegeben gewesen, auch die einer Nummer ohne Seite.
// Der Speicher ist begrenzt, denn die Pfade wählt der Besucher.
const API_ORIGIN = process.env.API_ORIGIN || "http://127.0.0.1:4324";
const profileSeen = new Map();
function profileListed(path) {
  const hit = profileSeen.get(path), now = Date.now();
  if (hit && now - hit.t < 60e3) return Promise.resolve(hit.on);
  const ask = path.startsWith("/p/") ? "/api/profiles/" + path.slice(3) : "/api/profiles/slug/" + path.slice("/contributors/".length);
  return fetch(API_ORIGIN + ask, { signal: AbortSignal.timeout(1500) })
    .then((r) => { if (r.body) r.body.cancel().catch(() => {}); return r.status === 200; }, () => false)
    .then((on) => { if (profileSeen.size >= 2000) profileSeen.clear(); profileSeen.set(path, { on, t: now }); return on; });
}
const FILES = () => [...ROUTES.values(), DETAIL, PROFILE];
// Erst die Assets, dann die Seiten: die Seiten brauchen die Hashes der Assets.
for (const route of FILES()) if (route.type !== HTML) load(route);
for (const route of FILES()) if (route.type === HTML) load(route);

// Beim Ändern einer Datei neu einlesen, ohne Neustart. Ändert sich ein Asset,
// werden alle Seiten neu versioniert.
setInterval(() => {
  try { deriveRoutes(); } catch (e) { console.error("catalogue.js not derivable:", e.message); }
  let assetsChanged = false;
  for (const route of FILES()) {
    try {
      const s = statSync(route.path || join(ROOT, route.file));
      const tag = `${s.mtimeMs.toString(36)}-${s.size.toString(36)}`;
      if (cache.get(route.file).srcTag !== tag) { load(route); if (route.type !== HTML) assetsChanged = true; }
    } catch { /* Datei kurzzeitig weg: alte Fassung weiter ausliefern */ }
  }
  if (assetsChanged) for (const route of FILES()) if (route.type === HTML) load(route);
}, 5000);

// Nur Query und abschliessenden Schrägstrich entfernen; kein Auflösen von "..".
function normalize(url) {
  const path = url.split("?")[0].split("#")[0];
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

// Trägt die Adresse einen Verweis aus einem Brief (?verify=…: Anmeldung, Einladung, Bestätigung eines Vorschlags oder
// einer Adresse)? Gelesen wie die Seite ihn liest (URLSearchParams in assets/me.js und assets/status.js): der Name
// zählt, auch maskiert («%76erify») und an jeder Stelle der Abfrage. Vorher ein Muster über die rohe Adresse, an dem
// die maskierte Schreibweise vorbeiging, während die Seite sie einlöste (dritte Prüfung, kleiner Punkt).
function carriesLink(url) {
  const q = String(url || "").indexOf("?");
  return q >= 0 && new URLSearchParams(String(url).slice(q + 1).split("#")[0]).has("verify");
}

// docs.entrosana.app (2026-09-10): dieselbe Hülle, dieselben Assets, Text aus docs-site/<seite>.md. Unbekannte Pfade
// liefern die erste Seite mit 404, wie beim Hub. Gehalten, bis Quelle, Hülle, Glyphen oder app.css sich ändern.
const docsCache = new Map();
// Ob eine Seite in den Suchindex darf, steckt im ETag, sobald der Schalter an ist (2026-12-27, Durchsicht F5). Sonst bekäme eine
// Suchmaschine, die mit dem ETag von früher nachfragt, 304 ohne Kopf, und das alte «noindex» bliebe bei ihr stehen; umgekehrt ebenso.
const marked = (etag, noindex) => INDEXABLE ? etag.replace(/"$/, noindex ? '-n"' : '-i"') : etag;
// Gemeinsamer Weg für Markdown-Hosts: Seite rendern, halten, mit den Köpfen der App ausliefern.
function sendSite(req, res, proto, cacheKey, known, build, type = HTML, lang = "en") {
  const stamp = build.stamp();
  let e = docsCache.get(cacheKey);
  if (!e || e.stamp !== stamp) {
    const html = build.html(); const body = Buffer.from(type === HTML ? version(html) : html, "utf8");
    e = { stamp, body, etag: `W/"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"` };
    docsCache.set(cacheKey, e);
  }
  // Atrium zeigt die Docs noch einmal, in Entwicklung: es bleibt auch dann draussen, wenn die Plattform und die Docs in
  // Suchmaschinen stehen. Sonst fände jemand zuerst die Fassung, die noch nicht gilt.
  const status = known ? 200 : 404, noindex = !INDEXABLE || cacheKey.startsWith("atrium"), etag = marked(e.etag, noindex);
  if (status === 200 && req.headers["if-none-match"] === etag) { res.writeHead(304, { ETag: etag, "Cache-Control": "no-cache" }).end(); return; }
  const headers = { "Content-Type": type, "Content-Length": e.body.length, "Cache-Control": "no-cache", "ETag": etag,
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Content-Security-Policy": CSP, "Permissions-Policy": PERMISSIONS };
  if (type === HTML) headers["Content-Language"] = lang;
  if (noindex) headers["X-Robots-Tag"] = "noindex, nofollow";
  if (proto === "https") headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  res.writeHead(status, headers);
  res.end(req.method === "HEAD" ? undefined : e.body);
}
const assetsStamp = () => (assetTag("app.css") || "") + (assetTag("theme.js") || "") + (assetTag("docs.js") || "");
// Sprache auf den Markdown-Hosts (i18n, 2026-12-01): das erste Stück des Pfads (/de/…, /docs/de/…), nur für
// eingeschaltete Sprachen; ausgeschaltet führt es auf die englische Seite (302). Das Wörterbuch der Oberfläche
// übersetzt Hülle, Navigation und die Texte des Renderers, die Seite selbst kommt aus <dir>/<lang>/<key>.md.
function docsLang(rel) {
  const m = /^([a-z]{2})(?:\/(.*))?$/.exec(rel || "");
  if (!m || m[1] === "en" || !(LANGS_ON.includes(m[1]) || ["de", "es"].includes(m[1]))) return { lang: "en", rel, off: false };
  // Der Rest ohne führende Schrägstriche (2026-12-27, Audit Fund 12). Aus «/de//fremd.example» wurde sonst die
  // Weiterleitung «//fremd.example», und das liest ein Browser als fremden Rechner; mit «/de/\fremd.example» ebenso.
  return { lang: m[1], rel: (m[2] || "").replace(/^[\/\\]+/, ""), off: !LANGS_ON.includes(m[1]) };
}
const docsOpts = (lang, host) => { const d = lang === "en" ? null : dictFor(lang); return { lang, langs: LANGS_ON, dict: d ? d.lookup : null, host, hub: "https://" + CANON, locale: LOCALES[lang] }; };
const dictStamp = (lang) => (lang === "en" ? "" : assetTag(`i18n/${lang}.json`) || "") + ":" + LANGS_ON.join(",");
// Ein Markdown-Host: dir = Ordner der Seiten (pages.json + <key>.md), shellFile = Hülle, base = Pfadpräfix ("" oder "/docs").
function serveMarkdown(req, res, path, proto, { dir, shellFile, base, extra, tag, site, host }) {
  const shellPath = join(ROOT, shellFile);
  const rel0 = base ? (path === base ? "" : path.startsWith(base + "/") ? path.slice(base.length + 1) : null) : path.replace(/^\//, "");
  if (rel0 === null) return false;
  const { lang, rel, off } = docsLang(rel0);
  if (off) { res.writeHead(302, { Location: (base || "") + "/" + rel, "Content-Length": 0 }).end(); return true; }
  const opts = docsOpts(lang, host), ltag = tag + ":" + lang;
  const stamp = () => siteStamp(ROOT, dir, lang) + ":" + statSync(shellPath).mtimeMs + ":" + assetsStamp() + ":" + dictStamp(lang);
  if (rel === "index.json" || (!base && rel === "docs-index.json")) {
    sendSite(req, res, proto, ltag + ":index.json", true, { stamp, html: () => JSON.stringify(siteIndex(ROOT, Object.assign({ dir, base }, opts))) }, "application/json; charset=utf-8", lang);
    return true;
  }
  const key = rel.replace(/\/+$/, "") || "index";
  const LEGACY = { "getting-started": "get-started/create-an-account", "accounts": "concepts/standings-and-roles", "contribute": "how-to/propose-a-module",
                   "services": "concepts/services-and-heartbeats", "api": "reference/api-overview", "privacy": "privacy/summary" };   // die sechs Seiten vom 2026-09-10
  if (LEGACY[key] && lang === "en") { res.writeHead(301, { Location: (base || "") + "/" + LEGACY[key], "Content-Length": 0 }).end(); return true; }   // relativer Ort: der Browser hängt den Host an
  const o = Object.assign({ dir, base, extra, site }, opts);
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(key)) { sendSite(req, res, proto, ltag + ":index", false, { stamp, html: () => sitePage(ROOT, "index", readFileSync(shellPath, "utf8"), o) }, HTML, lang); return true; }
  const known = docsManifest(ROOT, dir).has(key);
  const page = known ? key : "index";
  sendSite(req, res, proto, ltag + ":" + page, known, { stamp, html: () => sitePage(ROOT, page, readFileSync(shellPath, "utf8"), o) }, HTML, lang);
  return true;
}
function serveDocs(req, res, path, proto) { serveMarkdown(req, res, path, proto, { dir: "docs-site", shellFile: "docs-site/shell.html", base: "", tag: "docs", host: DOCS_HOST }); }
// atrium.entrosana.com: "/" ist die Landung (atrium-site/index.md), "/docs…" die Docs in Entwicklung (docs-dev/).
function serveAtrium(req, res, path, proto) {
  const glyphs = JSON.parse(readFileSync(join(ROOT, "docs-site", "glyphs.json"), "utf8"));
  const home = { href: "/", label: "Atrium", labelKey: "atrium.nav.index.label", glyph: glyphs.index };
  if (path === "/docs" || path.startsWith("/docs/")) { serveMarkdown(req, res, path, proto, { dir: "docs-dev", shellFile: "atrium-site/shell.html", base: "/docs", extra: [home], tag: "atrium", site: "entrosana atrium", host: ATRIUM_HOST }); return; }
  const { lang, rel, off } = docsLang(path.replace(/^\//, ""));
  if (off) { res.writeHead(302, { Location: "/" + rel, "Content-Length": 0 }).end(); return; }
  const shellPath = join(ROOT, "atrium-site", "shell.html");
  const stamp = () => siteStamp(ROOT, "atrium-site", lang) + ":" + statSync(shellPath).mtimeMs + ":" + assetsStamp() + ":" + dictStamp(lang);
  // Die Landung zeigt die Navigation der Docs in Entwicklung; ihre Verweise tragen das Sprachstück der Landung.
  sendSite(req, res, proto, "atrium:home:" + lang, rel === "", { stamp: () => stamp() + ":" + siteStamp(ROOT, "docs-dev", lang),
    html: () => sitePage(ROOT, "index", readFileSync(shellPath, "utf8"), Object.assign({ dir: "atrium-site", navDir: "docs-dev", base: "/docs", extra: [Object.assign({ active: true }, home)], site: "entrosana atrium" }, docsOpts(lang, ATRIUM_HOST))) }, HTML, lang);
}

createServer((req, res) => {
  try {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Allow": "GET, HEAD" }).end();
    return;
  }
  if (req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" }).end("ok\n");
    return;
  }

  // Host und Schema kommen durch den Tunnel unverändert an: cloudflared reicht
  // den Host durch, die Cloudflare-Kante setzt X-Forwarded-Proto auf das
  // Schema des Besuchers. Hinter einem Proxy auf derselben Maschine (Apache
  // auf Metanet, 2026-11-05) steht im Host nur 127.0.0.1:<port>; der echte
  // Name kommt dann als X-Forwarded-Host. Nur von 127.0.0.1 geglaubt.
  const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
  const fwdHost = loopback ? String(req.headers["x-forwarded-host"] || "").split(",")[0].trim() : "";
  const host = String(fwdHost || req.headers.host || "").split(":")[0].toLowerCase();
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (host === "www." + CANON || (host === CANON && proto === "http")) {
    // Das Ziel wird nur angehängt, wenn es ein Pfad ist (2026-12-27, zweite Runde, A6): «le://x/» ergab sonst
    // «https://entrosana.apple://x/», einen anderen Rechner. Alles andere führt auf die Startadresse.
    // Eine 301 ohne Kopf behält ein Browser auf Dauer, mit ihrem Ziel: trägt die Adresse einen Verweis aus einem Brief,
    // bleibt auch diese Antwort nirgends liegen (vierte Runde, N1; carriesLink unten).
    res.writeHead(301, Object.assign({ "Location": "https://" + CANON + (String(req.url || "").startsWith("/") ? req.url : "/"), "Content-Length": 0 }, carriesLink(req.url) ? { "Cache-Control": "no-store" } : {})).end();
    return;
  }

  const path = normalize(req.url);
  // /.well-known/security.txt (RFC 9116; 2026-12-27, zweite Runde, D6): wohin eine Sicherheitsmeldung geht. Auf allen
  // drei Rechnernamen der Plattform, jede Antwort mit ihrer eigenen kanonischen Adresse. «Expires» ist vor dem
  // 27.12.2027 zu erneuern: eine abgelaufene Angabe gilt nach dem RFC als nicht mehr vorhanden.
  if (path === "/.well-known/security.txt") {
    const own = host === DOCS_HOST || host === ATRIUM_HOST ? host : CANON;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" })
      .end(`Contact: mailto:info@entrosana.com\nExpires: 2027-12-27T00:00:00.000Z\nPreferred-Languages: en, de\nCanonical: https://${own}/.well-known/security.txt\n`);
    return;
  }
  if (host === DOCS_HOST && path === "/sitemap.xml" && INDEXABLE) {   // die Docs haben ihre eigene Liste: jede Seite aus docs-site/pages.json
    res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" }).end(sitemapXml(DOCS_HOST, docsManifest(ROOT, "docs-site").flat.map((p) => p.key), (key) => docLangs(ROOT, "docs-site", key, LANGS_ON), (h, key, l) => "https://" + h + docPath(key, l)));
    return;
  }
  if (host === DOCS_HOST && !path.startsWith("/assets/") && path !== "/robots.txt") { serveDocs(req, res, path, proto); return; }
  if (host === ATRIUM_HOST && !path.startsWith("/assets/") && path !== "/robots.txt") { serveAtrium(req, res, path, proto); return; }

  // robots.txt und sitemap.xml entstehen aus SITEMAP und INDEXABLE, damit sie
  // nicht getrennt gepflegt werden müssen und nie etwas anderes behaupten als
  // der Kopf, den die Seiten mitbekommen.
  if (path === "/robots.txt") {
    // Auch bei noindex bleibt das Crawlen erlaubt: wer nicht laden darf, sieht
    // den noindex-Kopf nicht und darf die URL trotzdem in den Index nehmen.
    const own = host === DOCS_HOST ? DOCS_HOST : host === ATRIUM_HOST ? "" : CANON;   // jeder Name nennt seine eigene Liste, Atrium keine
    const body = "User-agent: *\nAllow: /\n" + (own ? "\n" + NO_TRAINING.map((name) => `User-agent: ${name}\n`).join("") + "Disallow: /\n" : "")
      + (INDEXABLE && own ? `\nSitemap: https://${own}/sitemap.xml\n` : "");
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end(body);
    return;
  }
  if (path === "/sitemap.xml") {
    if (!INDEXABLE) { res.writeHead(404, { "Content-Type": "text/plain" }).end("404\n"); return; }
    res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" }).end(sitemapXml(CANON, SITEMAP.list, LANGS_ON));
    return;
  }

  // "/" führt auf die Landeseite (Eigentümer 2026-10-31), serverseitig, damit auch
  // Link-Vorschauen (Telegram, Mail) die Karte von /start zeigen. 302, nicht 301:
  // Browser merken sich keinen dauerhaften Umweg, falls "/" später wieder etwas wird.
  if (path === "/") {
    const q = req.url.indexOf("?");
    res.writeHead(302, { "Location": "/start" + (q >= 0 ? req.url.slice(q) : ""), "Cache-Control": carriesLink(req.url) ? "no-store" : "no-cache", "Content-Length": 0 }).end();
    return;
  }

  const route = ROUTES.get(path) || DERIVED.get(path) || ((/^\/p\/\d{1,12}$/.test(path) || /^\/contributors\/[a-z0-9_-]{1,80}$/.test(path)) ? PROFILE : undefined);
  // Unbekannte Pfade liefern die Startseite mit 404, damit nichts vorgetäuscht wird.
  const base = cache.get((route ?? ROUTES.get("/workspace")).file);
  const isHtml = base.type === HTML, lang = isHtml ? askedLang(req.url) : "en";
  const meta = route && route.meta ? metaIn(route, lang) : null;
  let entry = meta ? withMeta(path, route, base, meta, path + "|" + lang) : base;
  if (isHtml) entry = localized(entry, lang, route ? path : "/workspace", route ? path : "404");
  if (isHtml) entry = suggested(entry, suggestFor(req, lang, loopback));
  if (isHtml && !route) entry = missing(entry);
  const status = route ? 200 : 404;
  // Mit der Länder-Erkennung hängt das HTML auch an Accept-Language und dem Land (data-i18n-suggest).
  const vary = isHtml && SUGGEST && LANGS_ON.length > 1 ? { "Vary": "Accept-Language, CF-IPCountry" } : {};

  // Die Antwort, sobald feststeht, ob sie aus dem Suchindex bleiben soll. Bei einer Profilseite hängt das am Konto
  // (profileListed oben) und steckt darum auch im ETag (marked oben): wer mit dem ETag der freigegebenen Fassung nachfragt,
  // bekommt nach dem Ausschalten die ganze Antwort mit noindex und nicht 304.
  // Eine Seite, die mit einem Verweis aus einem Brief geöffnet wird (?verify=…: Anmeldung, Einladung, Bestätigung eines
  // Vorschlags), gibt ihre Adresse niemandem als Referer mit (dritte Runde, P11). Sonst reist der Verweis mit jeder
  // Datei, die die Seite lädt, und mit jedem Aufruf des Dienstes, bevor das Skript der Seite ihn aus der Adresse nehmen
  // kann: dreizehn bis vierzehn Anfragen, gemessen in drei Browsern. Alle anderen Seiten bleiben, wie sie waren.
  // Und sie wird nirgends aufbewahrt (vierte Runde, dritte Prüfung N1): mit «no-cache» legte der Browser die Seite samt
  // Adresse in seinen Zwischenspeicher, gemessen eine Datei im Profil mit dem Verweis einer unbeantworteten Einladung.
  // «no-store» verbietet das; darum auch nie 304 auf eine solche Adresse, sonst bliebe liegen, was ein Browser von
  // früher noch hat. Der Verlauf des Browsers ist davon nicht berührt: den schreibt er selbst, ohne zu fragen.
  const withLink = carriesLink(req.url);
  const answer = (noindex) => {
    const etag = marked(entry.etag, noindex);
    if (status === 200 && !withLink && req.headers["if-none-match"] === etag) {
      res.writeHead(304, Object.assign({ ETag: etag, "Cache-Control": "no-cache" }, vary)).end();
      return;
    }
    const headers = {
      "Content-Type": entry.type,
      "Content-Length": entry.body.length,
      // no-cache statt no-store: der Browser darf behalten, muss aber mit dem
      // ETag nachfragen. Änderungen erscheinen weiterhin sofort, Unverändertes
      // kommt als 304 ohne Rumpf zurück statt jedes Mal ganz.
      "Cache-Control": withLink ? "no-store" : "no-cache",
      "ETag": etag,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": withLink ? "no-referrer" : "strict-origin-when-cross-origin",
      "Content-Security-Policy": CSP,
      "Permissions-Policy": PERMISSIONS,
    };
    // Sprache der Antwort. Kein Vary nötig: die Sprache steht in der Adresse (?lang=), nie in einem Kopf der
    // Anfrage; was im Browser gemerkt ist, setzt i18n.js dort um.
    if (isHtml) headers["Content-Language"] = lang;
    Object.assign(headers, vary);
    if (noindex) headers["X-Robots-Tag"] = "noindex, nofollow";
    // Die .app-Zone ist ohnehin HSTS-vorgeladen; die Kopfzeile macht es explizit.
    if (proto === "https") headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    res.writeHead(status, headers);
    res.end(req.method === "HEAD" ? undefined : entry.body);
  };
  if (INDEXABLE && route === PROFILE) {
    profileListed(path).then((on) => answer(!on)).catch((e) => {
      console.error("request failed:", req.url, e.message);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("internal error\n");
    });
    return;
  }
  answer(!INDEXABLE || host === ATRIUM_HOST || !!(route && route.private));   // unter dem Namen von Atrium auch die Dateien in /assets/
  } catch (e) {
    console.error("request failed:", req.url, e.message);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("internal error\n");
  }
}).listen(PORT, HOST, () => {
  console.log(`entrosana-app serving ${ROUTES.size} routes on http://${HOST}:${PORT}`);
});
