// messages.test.mjs — was der Dienst sagt, hat einen Satz für Menschen (T9, 2026-12-28).
// Der erste Test liest alle Texte aus den Quellen, statt sich auf eine Liste zu verlassen: eine neue Meldung ohne Satz fällt hier auf,
// bevor jemand auf einer deutschen Seite Englisch liest. Umgekehrt fällt auf, was in der Liste steht und niemand mehr sagt.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MESSAGES, PROGRAMS, INSIDE, say, shape } from "../messages.mjs";
import { up } from "./api-stand-in.mjs";
import { page } from "./page-stand-in.mjs";

const API = join(dirname(fileURLToPath(import.meta.url)), ".."), PAGES = join(API, "..", "assets");
const FILES = ["applications", "contributions", "files", "gate", "hold", "journal", "portfolio", "profile-texts", "server", "services"];

// ── JavaScript, so weit wie nötig gelesen: Kommentare weg, Zeichenketten bleiben, Klammern werden gezählt.
function strip(s) {
  let o = "", q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], d = s[i + 1];
    if (q) { o += c; if (c === "\\") { o += d; i++; } else if (c === q) q = null; continue; }
    if (c === "/" && d === "/") { while (i < s.length && s[i] !== "\n") i++; o += "\n"; continue; }
    if (c === "/" && d === "*") { const e = s.indexOf("*/", i + 2); o += s.slice(i, e).replace(/[^\n]/g, ""); i = e + 1; continue; }
    if (c === "/" && /[(,=:[!&|?{};]\s*$|=>\s*$|\breturn\s+$/.test(o.slice(-12))) {   // ein Suchmuster: wörtlich bis zum Ende
      let k = i + 1, set = false; while (s[k] !== "/" || set) { if (s[k] === "\\") k++; else if (s[k] === "[") set = true; else if (s[k] === "]") set = false; k++; }
      o += s.slice(i, k + 1).replace(/["'`]/g, "."); i = k; continue;
    }
    if (c === '"' || c === "'" || c === "`") q = c; o += c;
  }
  return o;
}
// Der Ausdruck ab i, bis eines der Zeichen in end auf derselben Ebene steht.
function until(s, i, end) {
  let depth = 0, q = null;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (q) { if (c === "\\") j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (!depth && end.includes(c)) return j;
    if ("([{".includes(c)) depth++; else if (")]}".includes(c)) { if (!depth) return j; depth--; }
  }
  return s.length;
}
const split = (e, sep) => { const out = []; let i = 0; for (;;) { const j = until(e, i, sep); out.push(e.slice(i, j).trim()); if (j >= e.length || !sep.includes(e[j])) return out; i = j + 1; } };
// «bedingung ? a : b» → a und b, auch geschachtelt; «x || "…"» → beide Seiten.
function either(e) {
  e = e.trim(); const k = until(e, 0, "?");
  if (k < e.length && e[k] === "?" && e[k + 1] !== "?" && e[k + 1] !== ".") { let i = k + 1, open = 1, j = i; for (;;) { j = until(e, i, "?:"); if (e[j] === "?") open++; else if (--open === 0 || j >= e.length) break; i = j + 1; } return [...either(e.slice(k + 1, j)), ...either(e.slice(j + 1))]; }
  if (/^\(.*\)$/s.test(e) && until(e, 1, "") === e.length - 1) return either(e.slice(1, -1));
  const or = split(e, "|").filter(Boolean); return or.length > 1 ? or.flatMap(either) : [e];
}
const HOLE = "\u0001", TEXT = /^"((?:[^"\\]|\\.)*)"$/s, TEMPLATE = /^`((?:[^`\\]|\\.)*)`$/s;
// Ein Ausdruck als Text mit Löchern: "a: " + x → «a: ␁». Ein Teil in Klammern mit einer Bedingung gibt für jeden Ausgang einen Text:
// "a" + (x ? " b" : "") → «a b» und «a». Ein Name, der in derselben Datei als Text festgelegt ist (const w = `work ${i}`), zählt als dieser Text.
// Ein Text ohne festen Teil bleibt weg.
function forms(e, src, deep = 0) {
  const cross = (list, any) => list.flatMap((a) => any.map((b) => a + b)), inner = (x) => { const l = forms(x, src, deep + 1); return l.length ? l : [HOLE]; };
  const hole = (x) => {
    const ways = either(x); if (ways.length > 1 || ways[0] !== x) return ways.flatMap((y) => y === '""' ? [""] : inner(y));
    const def = deep < 4 && /^\w+$/.test(x) && new RegExp(`\\bconst ${x} = `).exec(src); if (!def) return [HOLE];
    const i = def.index + def[0].length; return either(src.slice(i, until(src, i, ";,"))).flatMap(inner);
  };
  let out = [""];
  for (const p of split(e, "+")) {
    let m = TEXT.exec(p);
    if (m) { out = cross(out, [JSON.parse('"' + m[1] + '"')]); continue; }
    if (!(m = TEMPLATE.exec(p))) { out = cross(out, hole(p)); continue; }
    for (let i = 0, s = m[1]; i < s.length; i++) { if (s[i] === "$" && s[i + 1] === "{") { const j = until(s, i + 2, "}"); out = cross(out, hole(s.slice(i + 2, j).trim())); i = j; } else out = cross(out, [s[i]]); }
  }
  return [...new Set(out.map((t) => t.replace(/\u0001+/g, HOLE)))].filter((t) => t && t !== HOLE);
}
const rxOf = (f) => new RegExp("^" + f.split(HOLE).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+") + "$", "su");
const said = (list) => list.length > 1 ? list.slice(1) : list;
const TEMPLATES = [...Object.values(MESSAGES).flatMap(said), ...PROGRAMS];

// Woher ein Text kommt, der an seiner Stelle nur ein Name ist. Wer hier etwas einträgt, sagt damit, dass die Texte dort gelesen werden.
const ELSEWHERE = {
  "e.message": "lift() reicht weiter, was applications, journal, portfolio, hold und files werfen", "v.error": "validate() und vetTarget()", "p.error": "parseCheck()", "chk.error": "files.mjs, acceptUpload()",
  "await guardTarget()": "vetTarget()", "borrowedName()": "contributions.mjs", "borrowedMailbox()": "contributions.mjs", "mixes()": "contributions.mjs", "refusal": "spend(), dritter Wert", "SVC_TEAM_ONLY": "services.mjs, TEAM_ONLY",
  "e.code": "ein technisches Kürzel", "e.cause?.code": "ein technisches Kürzel", "String()": "«unreachable: » und «closed: » nehmen das Kürzel oder den Text aus new Error() darunter",
  "hb.status": "heartbeatState()", "r.last_status": "runCheck(), gespeichert", "res.statusCode": "eine Zahl, kein Text", "r.status": "eine Zahl, kein Text",
};
const UNSEEN = new Set(["the guard answered after the deadline"]);   // ein AbortError: gezeigt wird LATE
function texts() {
  const out = [];
  for (const name of FILES) {
    const s = strip(readFileSync(join(API, name + ".mjs"), "utf8")), at = (i) => `api/${name}.mjs:${s.slice(0, i).split("\n").length}`;
    const take = (e, where, deep = 0) => {
      for (const one of either(e)) {
        if (/^(null|undefined|""|``|\d+)$/.test(one)) continue;
        const list = forms(one, s), parts = split(one, "+"); for (const f of list) out.push({ f, where });
        // «(a ? "x: " : "") + y» sagt manchmal nur y: dann ist auch y zu lesen.
        if (parts.length > 1 && parts.every((p) => !TEXT.test(p) && !TEMPLATE.test(p))) for (const p of parts) if (!/^\(/.test(p)) take(p, where, deep + 1);
        if (list.length || parts.length > 1) continue;
        const def = /^\w+$/.test(one) && new RegExp(`\\bconst ${one} = `).exec(s);
        if (def && deep < 4) { const i = def.index + def[0].length; take(s.slice(i, until(s, i, ";,")), where, deep + 1); continue; }
        out.push({ name: one.replace(/\(.*\)$/s, "()"), where });
      }
    };
    const arg = (rx, n, close = ",") => { for (const m of s.matchAll(rx)) { let i = m.index + m[0].length; for (let k = 0; k < n; k++) i = until(s, i, ",") + 1; take(s.slice(i, until(s, i, close)), at(m.index)); } };
    arg(/\bnew HttpError\(/g, 1); arg(/\bthrow err\(/g, 1); arg(/\bnew Refused\(/g, 0); arg(/\berror: /g, 0);
    if (name === "services") { arg(/\bstatus: /g, 0); arg(/export const TEAM_ONLY = /g, 0, ";"); }
    if (name === "services" || name === "files") arg(/\bnew Error\((?!msg\b)/g, 0);   // steht hinter «unreachable: », oder lift() reicht es weiter
    if (name === "files") arg(/(?<!const )\bfail\(/g, 1);
    if (name === "server") { arg(/\bconst status = (?=hb \?)/g, 0, ","); arg(/(?<!function )\bnotOnHold\(ctx, /g, 0); arg(/\bspend\(ctx, \[/g, 2); arg(/\bhttpsLink\(body\.\w+, /g, 0); arg(/(?<!const )\bwhole\(/g, 2, ")"); }
    if (name === "contributions") { arg(/\bf\.push\(/g, 0); arg(/export const (?:borrowedName|borrowedMailbox) = \([^)]*\) => /g, 0, ";"); arg(/const mixes = [^?]*\? /g, 0, ":"); arg(/export const looksLike = \(f\) => /g, 0, ";"); }
    if (name === "portfolio") { arg(/\bhttpsLink\(x\.url, /g, 0); arg(/\bwords\(x\.\w+, /g, 1); arg(/\breleaseDate\(x\.\w+, /g, 0); arg(/\blookup\(body\.\w+, /g, 0); arg(/\bhttpsLink\(body\.\w+, /g, 0); }
  }
  return out;
}

test("T9: jeder text des dienstes hat einen satz für menschen oder steht bei den programmen; nichts steht umsonst in der liste", () => {
  const all = texts(), used = new Set(), missing = new Set();
  assert.ok(all.length > 230, `nur ${all.length} Stellen gelesen: der Leser oben sieht nicht mehr alles`);
  for (const x of all) {
    if (UNSEEN.has(x.f)) continue;
    if (x.name) { if (!ELSEWHERE[x.name]) missing.add(`${x.where}: «${x.name}» ist kein Text; woher kommt er? (ELSEWHERE)`); continue; }
    // Hat der Text kein Loch, muss er genau dastehen. Sonst passt eine Vorlage, deren feste Teile dieselben sind, oder eine, die den Text mit
    // einer Zahl oder einem Wort in den Löchern erkennt («text must be 1 to …» → «text must be {a} to {n} …»).
    const like = ["7", "1", "abc def"].map((v) => x.f.replaceAll(HOLE, v));
    const hits = TEMPLATES.filter((t) => t === x.f || like.includes(t) || (/\{/.test(t) && like.some((l) => shape(t).test(l))) || t.replace(/\{\w+\}/g, HOLE) === x.f);
    if (!hits.length) missing.add(`${x.where}: «${x.f.replaceAll(HOLE, "…")}»`); for (const t of hits) used.add(t);
    if (!x.f.includes(HOLE)) (function inside(m) { for (const v of Object.values((m && m.vars) || {}).flat()) if (v && v.key) { for (const t of said(MESSAGES[v.key])) used.add(t); inside(v); } })(say(x.f));
  }
  assert.deepEqual([...missing], [], "ohne Satz für Menschen: in api/messages.mjs eintragen, unter MESSAGES oder PROGRAMS");
  // Die Einheiten von ago() und die Namen in PROGRAMS mit {name} entstehen erst beim Lauf.
  assert.deepEqual(TEMPLATES.filter((t) => !used.has(t) && !/^\{n\} (s|min|h|d)$/.test(t)), [], "sagt niemand mehr: aus der Liste nehmen");
});

test("T9: die liste ist in ordnung: jeder text gehört zu genau einem schlüssel, und der satz braucht nur, was der text hergibt", () => {
  const seen = new Map(), names = (t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  for (const [key, list] of Object.entries(MESSAGES)) for (const f of said(list)) {
    assert.ok(!seen.has(f) && !PROGRAMS.includes(f), `«${f}» steht zweimal da: ${key}, ${seen.get(f) || "PROGRAMS"}`); seen.set(f, key);
    for (const v of names(list[0])) assert.ok(names(f).includes(v), `${key}: {${v}} gibt «${f}» nicht her`);
    // Mehr als zwei freie Stellen in einem Muster kosten bei einem langen Text zu viel Zeit; der Text kann von aussen kommen.
    assert.ok(names(f).filter((v) => !/^(n|a|ms)$/.test(v)).length <= 2, key);
  }
  for (const [key, [text]] of Object.entries(MESSAGES)) { assert.ok(!/[.!?]$/.test(text), `${key}: der Satz steht in einem anderen, ohne Punkt`); assert.ok(!/^[A-Z][a-z]/.test(text), `${key}: klein geschrieben`); assert.ok(!/\bAI\b|\bthe Hub\b|\bthe app\b/.test(text), key); }
});

test("T9: say() erkennt den text mit seinen werten, auch eine meldung in einer meldung", () => {
  const read = (m) => Array.isArray(m) ? m.map(read).join("; ") : m && typeof m === "object" ? m.text.replace(/\{(\w+)\}/g, (x, k) => read(m.vars[k])) : String(m);
  assert.deepEqual(say("reason required"), { key: "msg.reasonNeeded", text: "a reason is needed" });
  assert.deepEqual(say("text must be 20 to 2000 characters"), { key: "msg.textLength", text: "the text must have {a} to {n} characters", vars: { a: 20, n: 2000 } });
  assert.deepEqual(say("link 3: the address must begin with https://"), { key: "msg.link.https", text: "{what} must begin with https://", vars: { what: { key: "msg.at.linkAddress", text: "link {n}: the address", vars: { n: 3 } } } });
  assert.equal(read(say("publication blocked: title missing; file link not https")), "it cannot be published yet: its title is missing; a link to a file does not begin with https://");
  assert.equal(say("publication blocked: something new; title missing").vars.why, "something new; title missing");   // ein Teil unbekannt: der Text bleibt ganz
  // Das genauere Muster gilt, nicht das erste passende.
  assert.equal(say("the name must not contain a link, a web address or an e-mail address: «a.example» looks like one").key, "msg.name.link");
  assert.equal(say("work 2: the title must not contain a link, a web address or an e-mail address: «a.example» looks like one (put a space after the full stop)").vars.look.key, "msg.look.space");
  assert.equal(read(say("«Primаr» mixes letters of two alphabets; type it again in one; change it first, the invitation carries it")), "«Primаr» mixes letters of two alphabets; type it again in one; change it first, the invitation carries it");
  // Der Stand eines Dienstes: alle vier Einheiten, mit und ohne das Wort, das der Auftrag mitschickt.
  for (const [u, k] of [["s", "seconds"], ["min", "minutes"], ["h", "hours"], ["d", "days"]]) { const m = say(`late: heartbeat 3 ${u} ago · nightly backup`); assert.deepEqual([m.key, m.vars.beat.key, m.vars.beat.vars.ago.key, m.vars.beat.vars.ago.vars.n, m.vars.beat.vars.note], ["msg.state.late", "msg.state.beatWith", "msg.ago." + k, 3, "nightly backup"]); }
  assert.equal(say("401 · reachable, needs auth · 50 ms").text, "{n} · reachable, needs sign-in · {ms} ms");
  assert.equal(say("certificate expired 1 d ago").key, "msg.state.expiredOne"); assert.equal(say("certificate expired 11 d ago").key, "msg.state.expired"); assert.equal(say("certificate valid 1 more days · 9 ms").key, "msg.state.validOne");
  assert.equal(say("lp21 · 1 tool · 9 ms").key, "msg.state.tool"); assert.equal(say("lp21 · 12 tools · 9 ms").vars.n, 12);
  for (const p of ["bad json", "200 · 52 ms", "", null, undefined, 7, {}, "x".repeat(1001)]) assert.equal(say(p), null, String(p).slice(0, 20));
  for (const v of INSIDE) assert.ok(Object.values(MESSAGES).some(([t]) => t.includes(`{${v}}`)), v);
});

test("T9: der dienst schickt den satz neben jedem fehler mit, und neben dem stand eines dienstes; error bleibt, wie es ist", async () => {
  const s = await up({ prepare: (db, { account }) => ({ anna: account("anna@example.org", "Anna") }) });
  try {
    const at = async (m, path, body, token) => { const r = await s.call(m, path, body, token); return [r.s, r.j.error, r.say && r.say.key]; };
    assert.deepEqual(await at("PATCH", "/api/me", { name: "a" }, s.anna.token), [400, "name too short", "msg.name.short"]);
    assert.deepEqual(await at("GET", "/api/me/none", undefined, s.anna.token), [404, "not found", "msg.notFound"]);
    // Wer nicht angemeldet ist, liest, dass die Anmeldung zu Ende ist, auch wo der Dienst «not allowed» sagt; wer angemeldet ist, dass das Konto es nicht darf.
    assert.deepEqual(await at("PATCH", "/api/me", { name: "Anna" }), [401, "no actor", "msg.signedOut"]);
    assert.deepEqual(await at("GET", "/api/services"), [401, "not allowed", "msg.signedOut"]);
    assert.deepEqual(await at("GET", "/api/services", undefined, s.anna.token), [403, "not allowed", "msg.notAllowed"]);
    // Was nur ein Programm auslöst, kommt ohne Satz.
    assert.deepEqual(await at("PATCH", "/api/me", { ui_lang: "xx" }, s.anna.token), [400, "ui_lang must be one of en, de, es", undefined]);
    // Eine Meldung mit Werten; der Rumpf trägt daneben nichts anderes als vorher.
    const r = await s.call("PUT", "/api/me/portfolio", { works: [{ name: "Gut" }, { name: "" }] }, s.anna.token);
    assert.deepEqual([r.s, r.j, r.say], [400, { error: "work 2 needs a title" }, { key: "msg.work.noTitle", text: "work {n} needs a title", vars: { n: 2 } }]);
    // Der Stand eines Dienstes steht in status; der Satz dazu gehört zur Zeile.
    const made = await s.call("POST", "/api/me/services", { name: "Sicherung", check: "webhook:" }, s.anna.token); assert.equal(made.s, 200);
    const row = (await s.call("GET", "/api/me/services", undefined, s.anna.token)).j.items[0];
    assert.deepEqual([row.status, row.say], ["waiting for the first heartbeat", { key: "msg.state.first", text: "waiting for the first heartbeat" }]);
  } finally { await s.down(); s.clean(); }
});

// Eine Seite, die den Text für Programme zeigt, zeigt auf einer deutschen Seite Englisch. Lesen darf sie ihn, um zu wissen, welches Feld gemeint ist.
test("T9: keine seite zeigt den text für programme; sie fragt I18N.said()", () => {
  const READS = [/var error = \(r\.j && r\.j\.error\) \|\| ""/g, /\/13 or older\/\.test\(String\(r\.j\.error \|\| ""\)\)/g, /r\.j\.error \? t\(/g];
  let shown = 0;
  for (const f of readdirSync(PAGES).filter((x) => x.endsWith(".js") && x !== "i18n.js")) {
    let s = readFileSync(join(PAGES, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""); for (const rx of READS) s = s.replace(rx, "");
    s = s.replace(/said: function \(j\) \{[^}]*\}/, "");   // der Ersatz in status.js, falls i18n.js fehlt
    assert.deepEqual(s.match(/.{0,60}\b(?:j|x\.j|r\.j)\.error\b.{0,40}/g) || [], [], f); shown += (s.match(/\bsaid\(/g) || []).length;
  }
  assert.ok(shown >= 15, `nur ${shown} Stellen fragen said()`);
});

// Was dem Veröffentlichen im Weg steht, kommt mit dem Vorschlag als Liste (checks); die Sätze dazu stehen daneben (checks_say, Fund von COM).
test("T9: die prüfungen vor dem veröffentlichen stehen auf /review in der sprache der seite; welcher satz den hinweis auf die bewerbungen gibt, entscheidet der text für programme", async () => {
  const s = await up({ prepare: (db, { account, now }) => {
    const olga = account("olga@example.org", "Olga", { role: "owner" }), ben = account("ben@example.org", null);
    const id = Number(db.prepare("INSERT INTO contributions(kind,status,actor_id,title,area,summary,created,confirmed,attribution) VALUES ('module','reviewing',?,'Modul','social','Zu kurz.',?,?,'keep')").run(ben.id, now, now).lastInsertRowid);
    return { olga, id };
  } });
  let item; try { item = (await s.call("GET", "/api/contributions/" + s.id, undefined, s.olga.token)).j.item; } finally { await s.down(); s.clean(); }
  assert.ok(item.checks.includes("submitter not approved as contributor"), item.checks.join("; ")); assert.equal(item.checks_say.length, item.checks.length);
  assert.ok(item.checks_say.every((m) => m && m.key.startsWith("msg.publish.")), JSON.stringify(item.checks_say));
  const show = async (words) => {
    const p = await page({ script: "assets/review.js", hosts: ["review"], path: "/review", search: "?c=" + s.id, words, globals: { __account: { paint() {} } },
      store: { "entrosana-app:token": JSON.stringify({ token: "tok", expires: new Date(Date.now() + 864e5).toISOString(), id: 1, standing: "owner" }) }, api: { ["GET /api/contributions/" + s.id]: () => [200, { ok: true, item }] } });
    assert.deepEqual(p.errors, []); return p.text();
  };
  assert.match(await show(null), /The gate is closed: the person who sent it has no name; the person who sent it has no contributor standing/);
  const de = await show({ "review.gate.closed": "Noch nicht in Ordnung: {fails}", "msg.publish.noStanding": "die Person ist keine Beitragende", "review.gate.collector.link": "Bewerbungen" });
  assert.match(de, /Noch nicht in Ordnung: .*die Person ist keine Beitragende/); assert.doesNotMatch(de, /submitter not approved/); assert.match(de, /Bewerbungen/);
});
