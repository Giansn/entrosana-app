// page-stand-in.mjs — ein Skript einer Seite ohne Browser laufen lassen (2026-12-27, zu den Audit-Funden 9 und 10).
// Die Seiten haben keinen Bauschritt und keine Abhängigkeiten, die Tests auch nicht: darum hier ein kleiner Ersatz für
// das, was die Skripte vom Browser brauchen (ein Baum aus Elementen, localStorage, fetch mit vorbereiteten Antworten,
// I18N in Englisch). Es ist kein Browser: kein Layout, kein CSS, keine echten Ereignisse. Es beantwortet eine Frage:
// läuft der geänderte Weg durch, ohne zu werfen, und zeichnet und sendet er, was er soll. Bis dahin wurden Seiten nur
// am Quelltext geprüft (journal-default.test.mjs); ein Tippfehler in einem Funktionsnamen fiel so nicht auf.
import vm from "node:vm";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hashOf } from "../../i18n-html.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Die Seiten zeigen Zeiten nach der Uhr dessen, der liest (G1). Hier steht sie auf UTC, damit ein Test überall dasselbe liest; times.test.mjs stellt andere Zonen.
process.env.TZ = "UTC";
// said(), sentence(), area(), erased(), textIn(), put() und die Zeiten kommen aus der Datei der Seite selbst, damit beide nicht auseinanderlaufen (T9 und G1, 2026-12-28).
const SAID = ((s) => /  function glatt\(.*\n/.exec(s)[0] + s.slice(s.indexOf("  function sayText("), s.indexOf("  var FS = ")))(readFileSync(join(ROOT, "assets", "i18n.js"), "utf8"));

class El {
  constructor(tag) {
    this.tag = String(tag).toLowerCase(); this.tagName = this.tag.toUpperCase(); this.nodeType = this.tag === "#text" ? 3 : 1;
    this.children = []; this.parentNode = null; this._text = ""; this.attrs = {}; this.style = {}; this.dataset = {}; this.listeners = {};
    this.className = ""; this.id = ""; this.value = ""; this.hidden = false; this.disabled = false; this.checked = false;
    if (/^(input|textarea|select)$/.test(this.tag)) this.autocomplete = "";
  }
  get classList() {
    const self = this, list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      add: (...c) => { self.className = [...new Set([...list(), ...c])].join(" "); },
      remove: (...c) => { self.className = list().filter(x => !c.includes(x)).join(" "); },
      toggle: (c, on) => { const has = list().includes(c), want = on === undefined ? !has : !!on; if (want !== has) self.className = (want ? [...list(), c] : list().filter(x => x !== c)).join(" "); return want; },
      contains: (c) => list().includes(c),
    };
  }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.children.push(n); return n; }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(n); else this.children.splice(i, 0, n); return n; }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChild(n, old) { if (n.parentNode) n.parentNode.removeChild(n); const i = this.children.indexOf(old); if (i < 0) return old; n.parentNode = this; this.children.splice(i, 1, n); old.parentNode = null; return old; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get childNodes() { return this.children; }
  get nextSibling() { const p = this.parentNode; return p ? p.children[p.children.indexOf(this) + 1] || null : null; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(""); }
  set textContent(v) { for (const c of this.children) c.parentNode = null; this.children = []; this._text = v == null ? "" : String(v); }
  get nodeValue() { return this.nodeType === 3 ? this._text : null; } set nodeValue(v) { if (this.nodeType === 3) this._text = String(v); }   // damit i18n.js den Rahmen übersetzt (apply)
  get innerHTML() { return this._html || ""; }
  set innerHTML(v) { this.textContent = ""; this._html = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "class") this.className = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn); }
  // fire("submit") ruft, was die Seite mit addEventListener angehängt hat; mehr «Ereignis» gibt es hier nicht.
  fire(type, extra = {}) { const ev = { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra }; for (const fn of this.listeners[type] || []) fn.call(this, ev); return ev; }
  click() { this.fire("click"); }
  dispatchEvent(ev) { this.fire(ev.type); return true; }
  focus() { El.active = this; } blur() { if (El.active === this) { El.active = null; this.fire("blur"); } } select() {} scrollIntoView() {}
  get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x.tag === "html"; }
  showModal() { this.open = true; } close() { this.open = false; this.fire("close"); }   // <dialog>, für assets/search.js
  getClientRects() { for (let x = this; x; x = x.parentNode) if (x.hidden || (x.tag === "dialog" && !x.open)) return []; return this.isConnected ? [{}] : []; }   // ohne Layout: zu sehen ist, was auf der Seite steht und nicht versteckt ist
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  matches(sel) { return sel.split(",").some(s => compound(this, s.trim())); }
  closest(sel) { for (let x = this; x; x = x.parentNode) if (x.nodeType === 1 && x.matches(sel)) return x; return null; }
  querySelectorAll(sel) {
    const out = [];
    for (const one of sel.split(",")) {
      const parts = one.trim().split(/\s*>\s*|\s+/).filter(Boolean), last = parts.pop();
      const walk = (n) => { for (const c of n.children) { if (c.nodeType === 1 && compound(c, last) && above(c, parts, this) && !out.includes(c)) out.push(c); walk(c); } };
      walk(this);
    }
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
// Selektoren: tag, .klasse, #id, [attribut] und [attribut=wert], aneinandergehängt; Nachfahren mit Leerzeichen.
// Alles andere wirft, damit ein Test nicht still an einem nicht verstandenen Selektor vorbeiläuft.
function compound(n, sel) {
  const m = /^([a-z0-9*]+)?((?:[.#][\w-]+|\[[^\]]+\])*)$/i.exec(sel);
  if (!m) throw new Error("page-stand-in: Selektor nicht unterstützt: " + sel);
  if (m[1] && m[1] !== "*" && m[1].toLowerCase() !== n.tag) return false;
  for (const p of m[2].match(/[.#][\w-]+|\[[^\]]+\]/g) || []) {
    if (p[0] === ".") { if (!n.className.split(/\s+/).includes(p.slice(1))) return false; continue; }
    if (p[0] === "#") { if (n.id !== p.slice(1)) return false; continue; }
    const a = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p);
    if (!a) throw new Error("page-stand-in: Selektor nicht unterstützt: " + p);
    let v = n.getAttribute(a[1]);
    if (v == null && a[1].startsWith("data-")) v = n.dataset[a[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] ?? null;   // dataset und Attribut sind im Browser dasselbe
    if (v == null || (a[2] !== undefined && v !== a[2])) return false;
  }
  return true;
}
function above(node, parts, root) {
  let i = parts.length - 1;
  for (let x = node.parentNode; x && i >= 0; x = x.parentNode) { if (compound(x, parts[i])) i--; if (x === root) break; }
  return i < 0;
}
const textNode = (s) => { const t = new El("#text"); t._text = String(s); return t; };
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m));

// Eine Seite: script (ein Pfad ab der Wurzel des Repos oder mehrere, in dieser Reihenfolge; statt eines Pfads auch
// { name, text }: ein Stück eines Skripts, wenn das ganze hier nicht läuft), ready (ruft danach, was sich für
// «DOMContentLoaded» angemeldet hat; ohne ready geschieht das nie), path (der Pfad), search (der Teil der
// Adresse ab «?»), hash (der Teil ab «#»), hosts (ids leerer Elemente, in die das Skript zeichnet), prepare (legt weitere Elemente an),
// store (localStorage zu Beginn), globals (was sonst an window hängt, etwa ein Katalog),
// api ("GET /api/…" → (anfrage) => [status, antwort]; statt des Paars auch ein Promise darauf: eine Antwort, die erst
// kommt, wenn der Test es will; lehnt es ab, ist das für die Seite ein Netzfehler; [200, undefined]: ein Rumpf, der kein JSON ist),
// clock (true: setTimeout der Seite läuft nicht von selbst; advance(ms) stellt die Uhr vor und ruft, was fällig ist).
// Zurück kommt, was ein Test ansehen will; eine Anfrage ohne vorbereitete Antwort steht in unanswered und bekommt 599.
// browser (aus sameBrowser(store), statt store): mehrere Seiten im selben Browser, also zwei Reiter. Sie teilen sich den Speicher, und was die eine
// schreibt oder löscht, meldet er jeder anderen als «storage», wie im Browser erst danach (settle() wartet es ab). clear() meldet sich mit key null.
// reloads() sagt, wie oft die Seite sich neu laden wollte; der Ersatz lädt nicht, sie läuft weiter wie ein Reiter, der noch nicht dazu kam.
// went() nennt ebenso die Adressen, zu denen sie mit location.replace gehen wollte.
// state und nav (2026-12-28): was der Browser zu dieser Seite schon weiss: der Vermerk in ihrem Eintrag des Verlaufs (history.state) und wie sie aufgerufen
// wurde («navigate», «reload», «back_forward»), wie performance es nennt.
// fireWindow(typ) ruft, was die Seite mit window.addEventListener angemeldet hat (etwa «pagehide»).
// type(feld, text) tippt wie eine Person: das Feld bekommt den Fokus, dann den Text, und auch das Dokument hört beides (focusin, input). Steht assets/i18n.js unter
// den Skripten, gilt sein I18N auch für die Skripte danach, nicht mehr das englische von hier.
// hashchange(hash) stellt den Teil der Adresse ab «#» um und ruft, was die Seite dafür angemeldet hat (auch window.onhashchange).
// words: ein Wörterbuch { schlüssel: text }; die Seite ist dann deutsch, und was nicht darin steht, bleibt englisch wie im Betrieb.
// path (seit 028): der Pfad der Adresse, für Skripte, die ihn lesen (assets/profile.js liest die Nummer aus «/p/3»).
// sealing().crypto (für globals, mit TextEncoder): das Siegel der Spur (app.js) ohne die Fäden von webcrypto, darum auch unter Last sofort da. hold() hält es
// auf, bis go() kommt: so lässt sich prüfen, was zwischen Rechnen und Schreiben geschieht.
export function sealing() { const held = []; let wait = false; return { hold: () => { wait = true; }, go: () => { wait = false; for (const f of held.splice(0)) f(); },
  crypto: { subtle: { digest: (_name, data) => new Promise((ok) => { const done = () => ok(createHash("sha256").update(data).digest()); if (wait) held.push(done); else done(); }) } } }; }
export const sameBrowser = (store = {}) => ({ storage: { ...store }, tabs: [] });
export async function page({ script, search = "", path = "/", hash = "", hosts = [], prepare = null, store = {}, browser = sameBrowser(store), globals = {}, api = {}, ready = false, clock = false, state = null, nav = "navigate", words = null }) {
  const body = new El("body"), head = new El("head"), html = new El("html"); html.appendChild(head); html.appendChild(body);
  for (const id of hosts) { const h = new El("div"); h.setAttribute("id", id); body.appendChild(h); }
  if (prepare) prepare(body, (tag, attrs = {}) => { const n = new El(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; });
  const calls = [], unanswered = [], errors = [], storage = browser.storage;
  const tell = (key, newValue) => { for (const other of browser.tabs) if (other !== fireWindow) setImmediate(() => other("storage", { key, newValue })); };
  const localStorage = Object.create({ getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { const same = storage[k] === String(v); storage[k] = String(v); if (!same) tell(k, String(v)); },
    removeItem: (k) => { if (k in storage) { delete storage[k]; tell(k, null); } }, clear: () => { const keys = Object.keys(storage); for (const k of keys) delete storage[k]; if (keys.length) tell(null, null); } });   // die Funktionen am Prototyp, wie bei Storage im Browser; jede Seite hat ihren eigenen
  El.active = null;   // welches Element den Fokus hat (focus() und blur()); document.activeElement liest es
  const document = {
    body, head, documentElement: html, title: "", readyState: ready ? "loading" : "complete", get activeElement() { return El.active || body; },
    createElement: (t) => new El(t), createElementNS: (_ns, t) => new El(t), createTextNode: textNode,
    getElementById: (id) => html.querySelector("#" + id), querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    listeners: {}, addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }, removeEventListener() {},
  };
  let reloads = 0; const went = [], location = { search, pathname: path, hash, origin: "https://entrosana.app", href: "https://entrosana.app" + path + search + hash, reload() { reloads++; },
    replace(to) { const u = new URL(to, location.href); went.push(u.origin === location.origin ? u.pathname + u.search + u.hash : u.href); } };   // aufgelöst wie im Browser; ein anderer Rechner steht mit seinem Namen da
  const plain = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
  const history = { state: plain(state), replaced: [], replaceState(next, _title, url) { this.state = plain(next); if (url !== undefined) this.replaced.push(url); } };
  const performance = { getEntriesByType: (type) => (type === "navigation" ? [{ type: nav }] : []) };
  const fetch = (url, opts = {}) => {
    const method = (opts.method || "GET").toUpperCase(), path = String(url).split("?")[0];
    let sent = opts.body; try { sent = JSON.parse(opts.body); } catch { /* kein JSON: bleibt, wie es kam */ }
    const req = { method, path, url: String(url), headers: opts.headers || {}, body: sent, keepalive: !!opts.keepalive };
    calls.push(req);
    const prepared = api[method + " " + path];
    if (!prepared) unanswered.push(method + " " + path);
    return Promise.resolve(prepared ? prepared(req) : [599, { error: "page-stand-in: keine Antwort vorbereitet" }]).then(([status, answer]) => {
      const copy = () => JSON.parse(JSON.stringify(answer));
      return { status, ok: status >= 200 && status < 300, json: () => Promise.resolve().then(copy), text: () => Promise.resolve(JSON.stringify(answer)), blob: () => Promise.resolve({ parts: [typeof answer === "string" ? answer : JSON.stringify(answer)] }) };
    });
  };
  // Die gestellte Uhr: Zeitgeber der Seite stehen in einer Liste, bis advance() sie ruft.
  const due = []; let now = 0, lastId = 0;
  const timers = clock ? { setTimeout: (fn, ms = 0) => { due.push({ id: ++lastId, at: now + Math.max(0, Number(ms) || 0), fn }); return lastId; }, clearTimeout: (id) => { const i = due.findIndex((x) => x.id === id); if (i >= 0) due.splice(i, 1); } } : { setTimeout, clearTimeout };
  const windowListeners = {};
  const fireWindow = (type, extra = {}) => { for (const fn of windowListeners[type] || []) { try { fn.call(window, { type, preventDefault() {}, ...extra }); } catch (e) { errors.push(e.message); } } };
  browser.tabs.push(fireWindow);
  // I18N wie assets/i18n.js für Englisch: das mitgegebene Englisch, {name} gefüllt; ready() ruft sofort.
  const word = (key, en) => (words && words[key]) || en;
  const I18N = { lang: words ? "de" : "en", locale: words ? "de-CH" : undefined, t: (key, en, v) => fill(word(key, en), v), tn: (key, n, one, other, v) => fill(n === 1 ? word(key + ".one", one) : word(key + ".other", other), { count: String(n), ...(v || {}) }),
    num: (n) => String(n), ready: (fn) => fn(), known: ["en", "de", "es"], hash: hashOf, typed: () => false, sending: () => () => {}, heardOf: [], heard(l) { this.heardOf.push(l); } };   // heardOf: welche Sprachen des Kontos die Seite in die Anmeldung geschrieben hätte
  Object.assign(I18N, new Function("t", "num", "lang", "locale", "Date", SAID + "\nreturn { said: said, sentence: sentence, area: area, erased: erased, plain: plain, textIn: textIn, put: put, only: only, still: still, asEnglish: asEnglish, sameAccount: sameAccount, otherAccount: otherAccount, date: date, local: local, ago: ago };")(I18N.t, I18N.num, I18N.lang, I18N.locale, globals.Date || Date));
  const window = { I18N, localStorage, location, history, performance, document, fetch, Intl, navigator: { language: "en" }, addEventListener(type, fn) { (windowListeners[type] = windowListeners[type] || []).push(fn); }, removeEventListener() {}, ...timers, ...globals };
  const context = vm.createContext({ window, document, localStorage, location, history, fetch, I18N, navigator: window.navigator, URLSearchParams, URL, Intl, console, ...timers, ...globals });
  for (const one of [].concat(script)) { try { vm.runInContext(typeof one === "string" ? readFileSync(join(ROOT, one), "utf8") : one.text, context, { filename: typeof one === "string" ? one : one.name }); } catch (e) { errors.push(e.message); } context.I18N = window.I18N; }
  if (ready) document.readyState = "interactive";
  if (ready) for (const fn of document.listeners.DOMContentLoaded || []) { try { fn.call(document, { type: "DOMContentLoaded" }); } catch (e) { errors.push(e.message); } }
  // Die Skripte arbeiten mit Promise-Ketten über fetch: ein paar Runden warten, bis sie gezeichnet haben.
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  await settle();
  const advance = async (ms) => {
    const end = now + ms;
    for (;;) { due.sort((a, b) => a.at - b.at || a.id - b.id); if (!due.length || due[0].at > end) break; const x = due.shift(); now = x.at; try { x.fn(); } catch (e) { errors.push(e.message); } await settle(); }
    now = end; await settle();
  };
  const hashchange = (to) => { location.hash = to; try { if (typeof window.onhashchange === "function") window.onhashchange({ type: "hashchange" }); } catch (e) { errors.push(e.message); } fireWindow("hashchange"); };
  const heard = (type, target) => { for (const fn of document.listeners[type] || []) fn({ type, target }); };
  const type = (field, text) => { field.focus(); heard("focusin", field); field.value = text; heard("input", field); field.fire("input"); };
  const all = (pred) => { const out = []; const walk = (n) => { for (const c of n.children) { if (c.nodeType === 1 && pred(c)) out.push(c); walk(c); } }; walk(body); return out; };
  return { body, storage, calls, unanswered, errors, history, settle, all, type, advance, fireWindow, hashchange, reloads: () => reloads, went: () => went, focused: () => El.active, window, document,
    text: () => body.textContent,
    // Elemente, deren eigener Text (nicht der ihrer Kinder) auf re passt; tag schränkt ein.
    withText: (re, tag) => all(n => (!tag || n.tag === tag) && re.test(n._text || (n.children.length === 1 && n.children[0].nodeType === 3 ? n.children[0]._text : ""))) };
}
