// i18n-html.mjs — Schlüssel in HTML lesen und anwenden, ohne DOM (i18n, 2026-12-01).
//
// Ein Zerleger für drei Zwecke: tools/i18n-extract.mjs liest daraus das Englische, serve.mjs und
// docs-render.mjs setzen damit eine Übersetzung schon auf dem Server ein (?lang=… und die Docs),
// tools/i18n-lint.mjs findet Text ohne Schlüssel. Die Regeln sind dieselben wie in assets/i18n.js:
//
//   data-i18n="k"          der erste eigene Textknoten des Elements; steckt er in einer Grössenhülle
//                          der Konsole (<span class="fs-lg">…</span>, admin-app.py field_sized_html),
//                          dann der Text darin. Ein geleertes Feld (<!--leer-->) hat kein Englisch.
//   data-i18n-rich="k"     der ganze Inhalt mit Inline-Kindern. Jedes Kindelement wird zu <N>Text</N>
//                          (N = Stelle unter den Kindelementen, ab 0), oder zu <N/>, wenn es selbst
//                          Elemente enthält oder leer ist (Bild, <br>, Glyphe). Die Übersetzung trägt
//                          dieselben Marken, die Reihenfolge darf wechseln; fehlt eine oder kommt eine
//                          dazu, gilt das Englische.
//   data-i18n-attr="a:k;…" Attributwerte; Englisch ist der Wert im HTML.
//
// Die Konsole :8396 tauscht nur Text zwischen Tags aus (admin-app.py page_write) und lässt die
// Tags mit ihren Attributen stehen; deshalb überleben die Schlüssel jede Bearbeitung dort, und
// eine Änderung am Englischen kommt beim nächsten Sammeln als neues src (veraltet) an.

export const TAG_RE = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g;
export const VOID = new Set(["br", "img", "input", "meta", "link", "hr", "source", "wbr", "area", "base", "col", "embed", "track", "param"]);
export const RAW = new Set(["script", "style", "svg", "noscript", "template", "textarea"]);
export const LEER = "<!--leer-->";
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m));
export const escText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = (s) => escText(s).replace(/"/g, "&quot;");
export const glatt = (s) => String(s).replace(/\s+/g, " ").trim();
// Kürzel eines englischen Textes (FNV-1a, 32 Bit, über UTF-16-Einheiten, 8 Hex-Zeichen). Steht als src an jeder
// Übersetzung; assets/i18n.js rechnet dasselbe im Browser und zeigt eine Übersetzung nur, solange ihr src zum
// Englisch passt, das gerade dasteht. So überschreibt sie weder Text, den ein Skript inzwischen gesetzt hat,
// noch zeigt sie eine veraltete Fassung, nachdem die Konsole das Englische geändert hat (SHOW_STALE in serve.mjs).
export function hashOf(text) {
  let h = 0x811c9dc5; const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

// Attribute eines öffnenden Tags mit ihrer Lage im Quelltext (Wert ohne Anführungszeichen).
const ATTR_RE = /([^\s"'=<>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
function attrsOf(raw, offset) {
  const out = {};
  ATTR_RE.lastIndex = 0; let m;
  while ((m = ATTR_RE.exec(raw))) {
    const name = m[1].toLowerCase(), v = m[2] ?? m[3] ?? m[4];
    if (v === undefined) { out[name] = { value: "", vs: -1, ve: -1 }; continue; }
    const q = m[2] !== undefined || m[3] !== undefined ? 1 : 0;
    const vs = offset + m.index + m[0].length - v.length - q;
    out[name] = { value: decode(v), vs, ve: vs + v.length };
  }
  return out;
}

// Baum aus { t: "el"|"text"|"comment"|"raw", s, e, … }. el: name, attrs, os/oe (öffnendes Tag),
// cs (Beginn des schliessenden Tags oder e), kids. Unpassende schliessende Tags werden übergangen.
export function parse(src) {
  const root = { t: "el", name: "#root", attrs: {}, s: 0, e: src.length, os: 0, oe: 0, cs: src.length, kids: [] };
  const stack = [root];
  let pos = 0, m;
  const re = new RegExp(TAG_RE.source, "g");
  const text = (a, b) => { if (b > a) stack[stack.length - 1].kids.push({ t: "text", s: a, e: b }); };
  while ((m = re.exec(src))) {
    text(pos, m.index); pos = re.lastIndex;
    const top = stack[stack.length - 1];
    const name = (m[2] || "").toLowerCase();
    if (!name) { top.kids.push({ t: "comment", s: m.index, e: pos }); continue; }
    if (m[1] === "/") {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].name === name) {
        const hit = stack[i];
        while (stack.length > i) { const el = stack.pop(); el.cs = m.index; el.e = el === hit ? pos : m.index; }
        break;
      }
      continue;
    }
    const el = { t: "el", name, attrs: attrsOf(m[3] || "", m.index + 1 + m[2].length), s: m.index, os: m.index, oe: pos, cs: pos, e: pos, kids: [], parent: top };
    top.kids.push(el);
    if (m[4] === "/" || VOID.has(name)) continue;
    if (RAW.has(name)) {   // Inhalt bleibt roh, wie in der Konsole (SKIP)
      const close = new RegExp(`</${name}\\s*>`, "ig"); close.lastIndex = pos;
      const c = close.exec(src);
      const end = c ? c.index : src.length;
      if (end > pos) el.kids.push({ t: "raw", s: pos, e: end });
      el.cs = end; el.e = c ? close.lastIndex : src.length; pos = re.lastIndex = el.e;
      continue;
    }
    stack.push(el);
  }
  text(pos, src.length);
  while (stack.length > 1) { const el = stack.pop(); el.cs = src.length; el.e = src.length; }
  return root;
}

export function* walk(node) { for (const k of node.kids || []) { yield k; if (k.t === "el") yield* walk(k); } }
const isFsWrap = (el) => el && el.t === "el" && el.name === "span" && el.attrs.class && /^\s*(fs-(xs|sm|md|lg|xl|2xl)\s*)+$/.test(el.attrs.class.value);
const elKids = (el) => el.kids.filter((k) => k.t === "el");

// Der Textknoten, den data-i18n meint: erster eigener mit Inhalt; sonst der in einer alleinigen Grössenhülle.
export function ownText(src, el) {
  for (const k of el.kids) if (k.t === "text" && /\S/.test(src.slice(k.s, k.e))) return k;
  const ek = elKids(el);
  if (ek.length === 1 && isFsWrap(ek[0])) return ownText(src, ek[0]);
  return null;
}
export const isLeer = (src, el) => el.kids.some((k) => k.t === "comment" && src.slice(k.s, k.e) === LEER) && !el.kids.some((k) => k.t === "text" && /\S/.test(src.slice(k.s, k.e)));

// Quelle eines data-i18n-rich: Text und <N>…</N> / <N/>.
export function richSource(src, el) {
  let i = 0, out = "";
  for (const k of el.kids) {
    if (k.t === "text") out += decode(src.slice(k.s, k.e));
    else if (k.t === "el") {
      const n = i++, inner = k.kids.length && k.kids.every((x) => x.t === "text") ? decode(src.slice(k.oe, k.cs)) : null;
      const wrap = !inner && elKids(k).length === 1 && isFsWrap(elKids(k)[0]) && elKids(k)[0].kids.every((x) => x.t === "text") ? decode(src.slice(elKids(k)[0].oe, elKids(k)[0].cs)) : null;
      const words = (x) => x != null && /[A-Za-z]/.test(x);   // ohne Buchstaben (Zahl, Zeichen): undurchsichtig, ein Skript darf es setzen
      out += words(inner) ? `<${n}>${glatt(inner)}</${n}>` : words(wrap) ? `<${n}>${glatt(wrap)}</${n}>` : `<${n}/>`;
    }
  }
  return glatt(out);
}
const RICH_TOKEN = /<(\d+)>([\s\S]*?)<\/\1>|<(\d+)\/>/g;
export function richTags(s) { const a = []; for (const m of String(s).matchAll(RICH_TOKEN)) a.push(Number(m[1] ?? m[3])); return a.sort((x, y) => x - y); }
export const richOk = (source, translation) => JSON.stringify(richTags(source)) === JSON.stringify(richTags(translation));

// [{ key, text, how, error? }] aus einer Seite.
// ctx: wo der Text steht, für die Arbeitsblätter (Tag und Klassen, z. B. «a.rail__item»).
const ctxOf = (el) => el.name + (el.attrs.class ? "." + el.attrs.class.value.trim().split(/\s+/).join(".") : "");
export function extract(src) {
  const out = [], tree = parse(src);
  for (const el of walk(tree)) {
    if (el.t !== "el") continue;
    const a = el.attrs, ctx = ctxOf(el), line = src.slice(0, el.s).split("\n").length;
    if (a["data-i18n"]) {
      const key = a["data-i18n"].value, n = ownText(src, el);
      if (n) out.push({ key, text: glatt(decode(src.slice(n.s, n.e))), how: "text", ctx, line });
      else if (!isLeer(src, el) && !(isFsWrap(elKids(el)[0]) && isLeer(src, elKids(el)[0]))) out.push({ key, text: "", how: "text", error: "no text" });
    }
    if (a["data-i18n-rich"]) {
      const key = a["data-i18n-rich"].value, text = richSource(src, el);
      if (text) out.push({ key, text, how: "rich", ctx, line }); else out.push({ key, text: "", how: "rich", error: "no text" });
    }
    if (a["data-i18n-attr"]) for (const p of a["data-i18n-attr"].value.split(";")) {
      const i = p.indexOf(":"); if (i < 1) continue;
      const an = p.slice(0, i).trim().toLowerCase(), k = p.slice(i + 1).trim(), v = a[an];
      out.push(v === undefined ? { key: k, text: "", how: "attr:" + an, error: `attribute ${an} missing` } : { key: k, text: glatt(v.value), how: "attr:" + an, ctx, line });
    }
  }
  return out;
}

// Eine Übersetzung in HTML einsetzen. lookup(key) → Text oder null. Gibt das neue HTML zurück;
// was keine Übersetzung hat, bleibt Byte für Byte stehen.
export function apply(src, lookup) {
  const edits = [];   // [s, e, text], ohne Überlappung: was in einem data-i18n-rich liegt, setzt dessen Aufbau ein
  const visit = (node) => {
    for (const el of node.kids) {
      if (el.t !== "el") continue;
      const a = el.attrs;
      if (a["data-i18n"]) {
        const n = ownText(src, el), v = n ? lookup(a["data-i18n"].value, glatt(decode(src.slice(n.s, n.e)))) : null;
        if (v) { const raw = src.slice(n.s, n.e), lead = /^\s*/.exec(raw)[0], tail = /\s*$/.exec(raw)[0]; edits.push([n.s, n.e, lead + escText(v) + tail]); }
      }
      if (a["data-i18n-attr"]) for (const p of a["data-i18n-attr"].value.split(";")) {
        const i = p.indexOf(":"); if (i < 1) continue;
        const an = p.slice(0, i).trim().toLowerCase(), at = a[an], v = at ? lookup(p.slice(i + 1).trim(), glatt(at.value)) : null;
        if (v && at.vs >= 0) edits.push([at.vs, at.ve, escAttr(v)]);
      }
      const rv = a["data-i18n-rich"] && el.kids.length ? lookup(a["data-i18n-rich"].value, richSource(src, el)) : null;
      if (rv && el.kids.length && richOk(richSource(src, el), rv)) { edits.push(rich(el, rv)); continue; }
      if (a["data-i18n-rich"] && el.kids.length) { edits.push([el.kids[0].s, el.kids[el.kids.length - 1].e, apply(src.slice(el.kids[0].s, el.kids[el.kids.length - 1].e), lookup)]); continue; }
      visit(el);
    }
  };
  // Inhalt eines data-i18n-rich neu zusammensetzen; Kindelemente bleiben, wie sie sind (ihre eigenen Schlüssel eingesetzt).
  const rich = (el, v) => {
    const kids = elKids(el), first = el.kids[0], last = el.kids[el.kids.length - 1];
    const lead = first.t === "text" ? /^\s*/.exec(src.slice(first.s, first.e))[0] : "", tail = last.t === "text" ? /\s*$/.exec(src.slice(last.s, last.e))[0] : "";
    let html = "", pos = 0, m; const re = new RegExp(RICH_TOKEN.source, "g");
    while ((m = re.exec(v))) {
      html += escText(v.slice(pos, m.index)); pos = re.lastIndex;
      const k = kids[Number(m[1] ?? m[3])];
      if (m[3] !== undefined || !k.kids.length) html += apply(src.slice(k.s, k.e), lookup);
      else {
        const tgt = k.kids.every((x) => x.t === "text") ? k : elKids(k)[0];
        html += apply(src.slice(k.s, tgt.oe), lookup) + escText(m[2]) + src.slice(tgt.cs, k.e);
      }
    }
    return [first.s, last.e, lead + html + escText(v.slice(pos)) + tail];
  };
  visit(parse(src));
  edits.sort((x, y) => y[0] - x[0]);
  let out = src;
  for (const [s, e, t] of edits) out = out.slice(0, s) + t + out.slice(e);
  return out;
}

// Ein Wörterbuch { key: string | { text, src } } als lookup(key, englisch). Mit englisch und ohne showStale gilt
// eine Übersetzung nur, wenn ihr src das Kürzel dieses Englischen ist; blosse Zeichenketten (ohne src) gelten immer.
export function lookupOf(dict, { showStale = false } = {}) {
  return (key, english) => {
    const v = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null;
    const t = v && typeof v === "object" ? v.text : v;
    if (typeof t !== "string" || !t) return null;
    if (!showStale && english !== undefined && v && typeof v === "object" && v.src && v.src !== hashOf(english)) return null;
    return t;
  };
}

// Adressen je Sprache für serve.mjs: Englisch ohne Zusatz, sonst ?lang=xx (die Sprache steht in der Adresse,
// damit Vorschauen, Suchmaschinen und der Sprung von entrosana.com/de/ sie sehen).
export const langUrlOf = (canon, path, lang) => `https://${canon}${path}${lang === "en" ? "" : (path.includes("?") ? "&" : "?") + "lang=" + lang}`;
export function hreflangLinks(canon, path, langs) {
  if (!langs || langs.length < 2) return "";
  return langs.map((l) => `<link rel="alternate" hreflang="${l}" href="${escAttr(langUrlOf(canon, path, l))}">`).join("\n") +
    `\n<link rel="alternate" hreflang="x-default" href="${escAttr(langUrlOf(canon, path, "en"))}">\n`;
}
// sitemap.xml; mit mehr als einer Sprache je Adresse jede Fassung mit allen Alternativen (xhtml:link). langs: die Sprachen aller Seiten,
// oder eine Funktion, die sie je Seite nennt (die Docs: was noch nicht übersetzt ist, steht nur englisch darin).
export function sitemapXml(canon, list, langs, urlOf = langUrlOf) {   // urlOf: die Docs tragen die Sprache im Pfad, nicht in der Abfrage
  const of = typeof langs === "function" ? langs : () => langs && langs.length > 1 ? langs : ["en"], many = list.some((p) => of(p).length > 1);
  const alt = (p, use) => use.length < 2 ? "" : use.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${escAttr(urlOf(canon, p, l))}"/>`).join("") +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${escAttr(urlOf(canon, p, "en"))}"/>`;
  const urls = list.flatMap((p) => { const use = of(p); return use.map((l) => `  <url><loc>${escAttr(urlOf(canon, p, l))}</loc>${alt(p, use)}</url>`); }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${many ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ""}>\n${urls}\n</urlset>\n`;
}
