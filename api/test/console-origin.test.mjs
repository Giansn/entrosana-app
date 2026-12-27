// console-origin.test.mjs — die Konsole :8396 nimmt Schreibaufrufe nur von ihrer eigenen Seite an, und ihr
// Katalogschreiber nur Text (Audit 2026-12-27, Fund 4). Vorher: im Tailnet reicht die Herkunftsadresse als Ausweis
// (TAILNET_OPEN), do_POST las jeden Rumpf als JSON und prüfte weder Origin noch Content-Type, und cat_write()
// schrieb aus einer Liste statt eines Textes Code nach assets/catalogue.js («"title":""+(…)+""»): ein Formular auf
// einer fremden Seite, die der Eigentümer öffnet, genügte, und der Code lief auf jeder Seite und in beiden Diensten.
// Echte Konsole (python3 admin-app.py) in einem eigenen HOME auf 127.0.0.1, mit einem gestellten Katalog (nicht dem
// echten: den ändert die Konsole, siehe i18n-console.test.mjs); rohe Anfragen über node:http, um Host und Origin zu setzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { request } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CATALOGUE = `window.__catalogue = {
 "modules": {
  "title": "Modules",
  "list": [
   {
    "slug":"probe-modul",
    "track":"contributed",
    "title":"Probe",
    "lede":"Ein Satz."
   }
  ]
 }
};
`;
const py = spawnSync("python3", ["--version"]);
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

test("konsole: schreiben nur mit JSON und von der eigenen seite; der katalog nimmt nur text", { skip: py.status !== 0 && "python3 fehlt" }, async () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-console-")), cat = join(home, "entrosana-app", "assets", "catalogue.js");
  mkdirSync(dirname(cat), { recursive: true }); writeFileSync(cat, CATALOGUE);
  const port = await freePort(), own = `127.0.0.1:${port}`;
  const child = spawn("python3", [join(ROOT, "admin-app.py")], { env: { ...process.env, HOME: home, HOST: "127.0.0.1", PORT: String(port), PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  const call = (method, path, { host = own, origin, type, body } = {}) => new Promise((ok, bad) => {
    const headers = { Host: host }; if (origin) headers.Origin = origin; if (type) headers["Content-Type"] = type;
    const data = body === undefined ? null : JSON.stringify(body); if (data) headers["Content-Length"] = Buffer.byteLength(data);
    const r = request({ host: "127.0.0.1", port, method, path, headers }, (res) => { let t = ""; res.on("data", d => { t += d; }); res.on("end", () => { let j = null; try { j = JSON.parse(t); } catch {} ok({ s: res.statusCode, j, t }); }); });
    r.on("error", bad); r.end(data);
  });
  // Der Katalog, wie beide Dienste ihn lesen (vm): was steht im Titel, und ist dabei etwas ausgeführt worden?
  const read = () => { const box = { window: {} }; vm.runInNewContext(readFileSync(cat, "utf8"), box, { timeout: 1000 }); return { title: box.window.__catalogue.modules.list[0].title, ran: box.__pwned }; };
  const evil = { slug: "probe-modul", values: { title: ["+(globalThis.__pwned=1)+"] } };
  try {
    await new Promise((ok, bad) => {
      let out = ""; const late = setTimeout(() => bad(new Error("admin-app.py did not start: " + out)), 30000);   // abgeräumt, sobald sie läuft
      child.stdout.on("data", d => { out += d; if (/admin auf/.test(out)) { clearTimeout(late); ok(); } });
      child.on("exit", c => { clearTimeout(late); bad(new Error("admin-app.py exited " + c)); });
    });
    // 1. Das Formular einer fremden Seite, wie im Audit: text/plain, fremder Origin, kein Schlüssel.
    let r = await call("POST", "/api/catalogue", { origin: "http://evil.example", type: "text/plain", body: { ...evil, pad: "=x" } });
    assert.equal(r.s, 403); assert.equal(readFileSync(cat, "utf8"), CATALOGUE, "der Katalog wurde trotzdem geschrieben");
    // 2. Jede Bedingung für sich.
    r = await call("POST", "/api/catalogue", { origin: `http://${own}`, type: "text/plain", body: { slug: "probe-modul", values: { title: "x" } } });
    assert.equal(r.s, 415, "ohne application/json");
    r = await call("POST", "/api/catalogue", { origin: "http://evil.example", type: "application/json", body: { slug: "probe-modul", values: { title: "x" } } });
    assert.equal(r.s, 403, "fremder Origin");
    r = await call("POST", "/api/catalogue", { type: "application/json", body: { slug: "probe-modul", values: { title: "x" } } });
    assert.equal(r.s, 403, "ohne Origin");
    r = await call("POST", "/api/catalogue", { host: `evil.example:${port}`, origin: `http://evil.example:${port}`, type: "application/json", body: { slug: "probe-modul", values: { title: "x" } } });
    assert.equal(r.s, 403, "fremder Host (DNS-Rebinding)");
    r = await call("GET", "/catalogue/probe-modul", { host: `evil.example:${port}` });
    assert.equal(r.s, 403, "auch Lesen nur unter der eigenen Adresse");
    // Die Anmeldung (Durchsicht 6, Punkt 9): der Fokus liegt im Feld, und nach einem falschen Schlüssel nennt das Feld den Satz dazu.
    r = await call("GET", "/login"); assert.match(r.t, /<input name='key'[^>]* autofocus style=/);
    r = await call("GET", "/login?hint=wrong"); assert.match(r.t, /id='satz'>Dieser Schlüssel stimmt nicht\.</); assert.match(r.t, /<input name='key'[^>]* autofocus aria-describedby='satz' /);
    assert.equal(readFileSync(cat, "utf8"), CATALOGUE);
    // 3. Von der eigenen Seite, aber kein Text: abgewiesen, nichts geschrieben.
    for (const title of [["+(globalThis.__pwned=1)+"], { a: "b" }, 7, null, true]) {
      r = await call("POST", "/api/catalogue", { origin: `http://${own}`, type: "application/json", body: { slug: "probe-modul", values: { title } } });
      assert.equal(r.s, 400, JSON.stringify(title)); assert.match(r.j.error, /Text/);
    }
    assert.equal(readFileSync(cat, "utf8"), CATALOGUE);
    // 4. Der gewöhnliche Weg geht weiter, und auch ein Text voller Sonderzeichen bleibt Text.
    assert.equal((await call("GET", "/catalogue/probe-modul")).s, 200);
    const tricky = 'Titel "mit" \\ und </script> und ""+(globalThis.__pwned=1)+""';
    r = await call("POST", "/api/catalogue", { origin: `http://${own}`, type: "application/json; charset=utf-8", body: { slug: "probe-modul", values: { title: tricky } } });
    assert.equal(r.s, 200); assert.equal(r.j.ok, true);
    assert.deepEqual(read(), { title: tricky, ran: undefined });
  } finally { child.kill(); await new Promise(r => setTimeout(r, 150)); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Textprüfung T11 und T16 (2026-12-27): «in Prüfung nehmen» ist auch in der Konsole ein Schritt ohne Begründung, die Entscheide
// verlangen sie weiter; und die Zeilen zur Aufzeichnung stehen nur bei einem Beitrag, der eine hat. Die Konsole als Modul
// geladen, der Dienst dahinter gestellt: so braucht es keinen festen Port.
test("konsole: «in Prüfung nehmen» ohne begründung, jeder entscheid mit; die aufzeichnung nur, wo es eine gibt", { skip: py.status !== 0 && "python3 fehlt" }, () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-console-"));
  try {
    const r = spawnSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("aa", sys.argv[1]); aa = importlib.util.module_from_spec(spec); spec.loader.exec_module(aa)
base = {"id": 7, "title": "Garten", "area": "social", "status": "confirmed", "summary": "Ein Ablauf.", "created": "2026-12-01T10:00:00Z", "actor_id": 2, "files": [], "records": [], "checks": [], "trail_ok": None, "trail": None}
now, sent, pages = {}, [], {}
def api(method, path, body=None):
    if method == "PATCH": sent.append([path, body]); return 200, {"ok": True}
    return 200, ({"ok": True, "n": 3} if "verify" in path else {"ok": True, "item": dict(now), "items": [dict(now)]})
aa.api_call = api
for name, more in {"new": {}, "open": {"status": "reviewing"}, "taken": {"status": "admitted", "decided_by": 3}, "old": {"status": "reviewing", "trail_ok": 1, "trail": "# Datei", "records": [{"i": 1, "t": "2026-10-01T10:00:00Z", "kind": "step", "text": "Erledigt", "h": "abc"}]}, "bad": {"trail_ok": 0}, "out": {"status": "published", "slug": "garten"}}.items():
    now.clear(); now.update(base); now.update(more); pages[name] = [str(aa.contrib_detail(7)), str(aa.contrib_list())]
for d in ({"status": "reviewing"}, {"status": "reviewing", "reason": "egal"}, {"status": "admitted", "reason": " Passt gut. "}): aa.contrib_decide(7, d)
no = []
for status in ("admitted", "rejected", "published"):
    try: aa.contrib_decide(7, {"status": status, "reason": " ab "}); no.append("ging durch")
    except ValueError as e: no.append(str(e))
print(json.dumps({"pages": pages, "sent": sent, "no": no}))
`, join(ROOT, "admin-app.py")], { env: { ...process.env, HOME: home, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr); const { pages, sent, no } = JSON.parse(r.stdout), at = "/api/contributions/7";
    assert.deepEqual(sent, [[at, { status: "reviewing" }], [at, { status: "reviewing" }], [at, { status: "admitted", reason: "Passt gut." }]]); assert.deepEqual(no, ["Begründung fehlt", "Begründung fehlt", "Begründung fehlt"]);
    assert.match(pages.new[0], /<h2>Nächster Schritt<\/h2><input type='hidden' id='next' value='reviewing'>[^]*id='decide'>in Prüfung nehmen<\/button>/); assert.doesNotMatch(pages.new[0], /<textarea|<select|Ohne Begründung geht nichts hinaus/);
    assert.match(pages.open[0], /<h2>Entscheiden<\/h2>[^]*<select id='next'[^]*<textarea id='reason'[^]*id='decide'>Entscheiden<\/button>/);
    // Bei mehreren Wegen ist zuerst keiner gewählt: sonst veröffentlicht «Entscheiden» mit dem Text einer Ablehnung (zweite Durchsicht).
    assert.match(pages.open[0], /<select id='next'[^>]*><option value=''>Entscheid wählen<\/option><option value='published'>/); assert.match(pages.taken[0], /<select id='next'[^>]*><option value='published'>veröffentlichen<\/option><\/select>/);
    // T21: vor dem Zurücknehmen steht da, was mit dem Modul verloren geht, und nur dort.
    for (const n of Object.keys(pages)) assert.equal(/Mit dem Modul gehen seine Seite mit allen späteren Änderungen am Text, seine Punkte und die Liste der Beitragenden\./.test(pages[n][0]), n === "out", n);
    // Das Skript der Seite läuft mit und ohne das Feld (die Klammern stimmen, und ohne Feld fragt es nicht danach).
    for (const [name, field, chosen, says] of [["new", null, "reviewing", "…"], ["open", { value: "ab", focus() {} }, "rejected", "Begründung fehlt."], ["open", { value: "Der Ablauf fehlt.", focus() {} }, "", "Zuerst einen Entscheid wählen."], ["open", { value: "Der Ablauf fehlt.", focus() {} }, "rejected", "…"]]) {
      const posts = [], nodes = { next: { value: chosen, focus() {} }, reason: field, msg: {}, decide: { addEventListener: (_, fn) => { nodes.go = fn; } } };
      vm.runInNewContext(/<script>(document\.getElementById\('decide'\)[^]*?)<\/script>/.exec(pages[name][0])[1], { document: { getElementById: (id) => nodes[id] }, location: { reload() {} }, JSON, fetch: (u, o) => { posts.push(JSON.parse(o.body)); return Promise.resolve({ json: () => ({ ok: true }) }); } });
      nodes.go(); assert.deepEqual([posts.length, nodes.msg.textContent], [says === "…" ? 1 : 0, says], name);
    }
    for (const n of ["new", "open"]) { assert.doesNotMatch(pages[n].join(""), /Trail|Aufzeichnungen der einreichenden Person|Datei als Text|nichts mitgeschickt/, n); }
    assert.match(pages.old[0], /Trail<\/td><td><span class='ok'>serverseitig geprüft/); assert.match(pages.old[0], /Alle Prüfungen bestanden: Name, Freigabe, Trail, Bereich/); assert.match(pages.open[0], /Alle Prüfungen bestanden: Name, Freigabe, Bereich/); assert.match(pages.taken[0], /Alle Prüfungen bestanden: Name, Freigabe, Annahme, Bereich/); assert.match(pages.old[0], /Aufzeichnungen der einreichenden Person[^]*Erledigt[^]*Datei als Text[^]*# Datei/);
    assert.match(pages.old[1], /Trail: geprüft/); assert.match(pages.bad[1], /Trail: stimmt nicht/); assert.match(pages.bad[0], /Trail<\/td><td><span class='err'>stimmt nicht/);
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Was serve.mjs ausliefert, ist öffentlich: darin steht keine Adresse aus einem privaten Netz (10/8, 172.16/12,
// 192.168/16, 100.64/10). Vorher nannte assets/review.js die Tailnet-Adresse der Konsole.
test("ausgelieferte dateien nennen keine adresse aus einem privaten netz", () => {
  const PRIVATE = /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})\b/;
  const files = [];
  const walk = (dir, ok) => { for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p, ok); else if (ok.test(e.name)) files.push(p); } };
  walk("assets", /\.(js|css|json|svg)$/); for (const d of ["docs-site", "docs-dev", "atrium-site"]) walk(d, /\.(md|json|html)$/);
  for (const e of readdirSync(ROOT)) if (/\.html$/.test(e)) files.push(e);
  assert.ok(files.length > 60, "zu wenige Dateien gefunden: " + files.length);
  for (const f of files) { const m = PRIVATE.exec(readFileSync(join(ROOT, f), "utf8")); assert.equal(m && m[0], null, f); }
});

// Zweite Runde (D1): der Satz über die Konsole auf der Seite des Teams nannte noch ihren Port. Was eine Person auf den
// Seiten liest (alle Texte stehen in assets/i18n/en.json, tools/i18n-extract.mjs zieht sie aus den Quellen), nennt
// keinen Port der beiden Konsolen.
test("die texte der seiten nennen keinen port der konsolen", () => {
  const texts = JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "en.json"), "utf8"));
  const all = JSON.stringify(texts);
  assert.match(all, /The owner's console is reachable only inside the owner's private network\./);
  assert.doesNotMatch(all, /\b839[67]\b|\bport \d{2,5}\b/i);
  assert.match(readFileSync(join(ROOT, "assets", "review.js"), "utf8"), /t\("review\.nav\.console", "The owner's console is reachable only inside the owner's private network\."\)/);
});
