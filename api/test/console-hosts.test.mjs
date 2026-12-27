// console-hosts.test.mjs — unter welchen Adressen die beiden Konsolen antworten (zweite Runde nach der unabhängigen
// Prüfung vom 2026-12-27, Punkte C2 und D5).
// C2: seit Fund 4 antwortete die Konsole :8396 nur unter genau «HOST:PORT» ihres Starts oder einem wörtlichen
// Eintrag aus ADMIN_HOSTS. Kurzer Name, voller Name, localhost, ein Punkt am Ende, Grossbuchstaben: 403 mit dem
// blossen Wort «forbidden» und ohne Zeile im Protokoll; auf 0.0.0.0 gestartet bestand keine Adresse, die ein Browser
// schickt. So sperrte sie den Eigentümer aus. Jetzt gilt auch die Adresse, auf der die Verbindung ankam (eine
// Adresse, kein Name: ein umgebogener Name bleibt draussen), Schreibweise und Punkt am Ende zählen nicht, und das
// 403 sagt, welcher Name abgewiesen wurde und wie er zu erlauben ist.
// D5: die zweite Konsole (admin-modules-ux.py, :8397) prüfte nichts davon.
// Echte Konsolen (python3) in einem eigenen HOME auf 127.0.0.1; rohe Anfragen über node:http, um Host und Origin zu setzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { request } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const py = spawnSync("python3", ["--version"]);
const skip = py.status !== 0 && "python3 fehlt";
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

// Eine Konsole starten: script im Wurzelordner, env dazu. ready: woran ihr Start zu erkennen ist.
async function console_(script, env, ready) {
  const home = mkdtempSync(join(tmpdir(), "entrosana-hosts-")), cat = join(home, "entrosana-app", "assets", "catalogue.js");
  mkdirSync(dirname(cat), { recursive: true }); writeFileSync(cat, 'window.__catalogue = {\n "modules": {\n  "title": "Modules",\n  "list": []\n }\n};\n');
  const port = await freePort(); let log = "";
  const child = spawn("python3", [join(ROOT, script)], { env: { ...process.env, HOME: home, PORT: String(port), PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1", ADMIN_HOSTS: "", ...env(port, home) }, stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.on("data", (d) => { log += d; });
  // Startet sie nicht, bleibt weder der Prozess noch der Ordner zurück.
  await new Promise((ok, bad) => {
    let out = ""; const late = setTimeout(() => bad(new Error(script + " did not start: " + out + log)), 30000);
    child.stdout.on("data", (d) => { out += d; if (ready.test(out)) { clearTimeout(late); ok(); } });
    child.on("exit", (c) => { clearTimeout(late); bad(new Error(script + " exited " + c + " " + log)); });
  }).catch((e) => { child.kill(); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); throw e; });
  const call = (method, path, { host, origin, type, body, cookie, more } = {}) => new Promise((ok, bad) => {
    const headers = { Host: host === undefined ? `127.0.0.1:${port}` : host, ...more }; if (origin) headers.Origin = origin; if (type) headers["Content-Type"] = type; if (cookie) headers.Cookie = cookie;
    const data = body === undefined ? null : JSON.stringify(body); if (data) headers["Content-Length"] = Buffer.byteLength(data);
    const r = request({ host: "127.0.0.1", port, method, path, headers }, (res) => { let t = ""; res.on("data", (d) => { t += d; }); res.on("end", () => ok({ s: res.statusCode, t, h: res.headers })); });
    r.on("error", bad); r.end(data);
  });
  return { port, home, call, log: () => log, stop: async () => { child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } };
}
// Stellvertreter für git, systemctl und tailscale im Ordner der Konsole, vorn im PATH: jeder Aufruf kommt als Zeile nach
// calls.log und scheitert. So zeigt ein Test, ob eine Anfrage die Konsole arbeiten liess, und keine Probe fasst ein
// echtes Repository oder den Dienstverwalter dieser Maschine an. Dazu ein Proxy, den es nicht gibt: was die Konsole
// von sich aus holen wollte (stand() fragt die Live-Seite), käme nicht von dieser Maschine weg.
function stubs(home, answers = {}) {
  mkdirSync(join(home, "bin"), { recursive: true });
  for (const name of ["git", "systemctl", "tailscale"]) { const f = join(home, "bin", name); writeFileSync(f, `#!/bin/sh\necho "${name} $*" >> "$HOME/calls.log"\n${answers[name] || "exit 1"}\n`); chmodSync(f, 0o755); }
  return { PATH: join(home, "bin") + ":" + process.env.PATH, http_proxy: "http://127.0.0.1:9", https_proxy: "http://127.0.0.1:9", HTTP_PROXY: "http://127.0.0.1:9", HTTPS_PROXY: "http://127.0.0.1:9", no_proxy: "", NO_PROXY: "" };
}
const calls = (c, name) => (existsSync(join(c.home, "calls.log")) ? readFileSync(join(c.home, "calls.log"), "utf8").split("\n") : []).filter((l) => l.startsWith(name + " "));
const keyOf = (c) => readFileSync(join(c.home, ".config", "entrosana-app-admin.token"), "utf8").trim();
// Anmelden mit dem Schlüssel, wie das Formular der Konsole es tut; zurück kommt «eaa=<wert>» für den Kopf Cookie.
const signIn = async (c) => ((await c.call("GET", "/login?key=" + keyOf(c))).h["set-cookie"] || [""])[0].split(";")[0];
const status = async (c, hosts, path = "/login") => { const out = {}; for (const h of hosts) out[h] = (await c.call("GET", path, { host: h })).s; return out; };
const all = (hosts, code) => Object.fromEntries(hosts.map((h) => [h, code]));

test("konsole :8396: sie antwortet unter ihrer adresse, ihren namen und der adresse der verbindung, und sagt, was sie abweist", { skip }, async () => {
  let c = await console_("admin-app.py", (p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `Entrosana-Admin:${p}, https://admin.example.ts.net/ , kurz` }), /admin auf/);
  try {
    const P = c.port;
    const yes = [`127.0.0.1:${P}`, `localhost:${P}`, `LOCALHOST:${P}`, `entrosana-admin:${P}`, `ENTROSANA-ADMIN:${P}`, `entrosana-admin.:${P}`, "admin.example.ts.net", `admin.example.ts.net:${P}`, "Admin.Example.TS.net.", `kurz:${P}`, "kurz"];
    const no = [`evil.example:${P}`, `entrosana-admin:${P + 1}`, `127.0.0.2:${P}`, `entrosana-admin.evil.example:${P}`, `localhost.evil.example:${P}`];
    assert.deepEqual(await status(c, yes), all(yes, 200));
    assert.deepEqual(await status(c, no), all(no, 403));
    // Das 403 nennt den abgewiesenen Namen und den Weg, ihn zu erlauben; im Protokoll steht eine Zeile dazu.
    const r = await c.call("GET", "/login", { host: `evil.example:${P}` });
    assert.match(r.t, new RegExp(`evil\\.example:${P}`)); assert.match(r.t, /ADMIN_HOSTS/);
    assert.match(c.log(), new RegExp(`403 .*evil\\.example:${P}`));
    // Schreiben: der Origin folgt denselben Regeln. Eigene Herkunft kommt bis zum Inhalt (400: kein Text), fremde nicht.
    const write = (origin, host) => c.call("POST", "/api/catalogue", { host, origin, type: "application/json", body: { slug: "x", values: { title: 7 } } });
    for (const [host, origin] of [[`localhost:${P}`, `http://localhost:${P}`], [`entrosana-admin:${P}`, `http://Entrosana-Admin:${P}`], ["admin.example.ts.net", "https://admin.example.ts.net"]]) assert.equal((await write(origin, host)).s, 400, origin);
    const foreign = await write(`http://evil.example:${P}`, `127.0.0.1:${P}`);
    assert.equal(foreign.s, 403); assert.match(foreign.t, /evil\.example/); assert.match(foreign.t, /ADMIN_HOSTS/);
    assert.equal((await write(undefined, `127.0.0.1:${P}`)).s, 403, "ohne Origin");
  } finally { await c.stop(); }
  // Auf allen Schnittstellen gestartet und ohne ADMIN_HOSTS: die Adresse, auf der die Verbindung ankam, genügt.
  c = await console_("admin-app.py", () => ({ HOST: "0.0.0.0" }), /admin auf/);
  try {
    const P = c.port;
    assert.deepEqual(await status(c, [`127.0.0.1:${P}`, `localhost:${P}`, `evil.example:${P}`, `192.0.2.7:${P}`]), { [`127.0.0.1:${P}`]: 200, [`localhost:${P}`]: 200, [`evil.example:${P}`]: 403, [`192.0.2.7:${P}`]: 403 });
  } finally { await c.stop(); }
});

test("konsole :8397: dieselben prüfungen von Host, Origin und Content-Type wie die erste", { skip }, async () => {
  const c = await console_("admin-modules-ux.py", (p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `entrosana-admin:${p}` }), /UX page editor/);
  try {
    const P = c.port, own = `127.0.0.1:${P}`;
    assert.deepEqual(await status(c, [own, `localhost:${P}`, `entrosana-admin:${P}`, `Entrosana-Admin.:${P}`, `evil.example:${P}`], "/healthz"),
      { [own]: 200, [`localhost:${P}`]: 200, [`entrosana-admin:${P}`]: 200, [`Entrosana-Admin.:${P}`]: 200, [`evil.example:${P}`]: 403 });
    const refused = await c.call("GET", "/healthz", { host: `evil.example:${P}` });
    assert.match(refused.t, /evil\.example/); assert.match(refused.t, /ADMIN_HOSTS/); assert.match(c.log(), /403 .*evil\.example/);
    // Schreiben, angemeldet mit dem Schlüssel der Konsole (diese Konsole verlangt die Anmeldung immer).
    const cookie = await signIn(c);
    const post = (o) => c.call("POST", "/api/gibt-es-nicht", { cookie, body: {}, ...o });
    assert.equal((await post({ origin: `http://${own}`, type: "application/json" })).s, 404, "eigene Seite und JSON: bis zum Pfad");
    assert.equal((await post({ origin: `http://entrosana-admin:${P}`, host: `entrosana-admin:${P}`, type: "application/json" })).s, 404);
    assert.equal((await post({ origin: "http://evil.example", type: "application/json" })).s, 403, "fremder Origin");
    assert.equal((await post({ type: "application/json" })).s, 403, "ohne Origin");
    assert.equal((await post({ origin: `http://${own}`, type: "text/plain" })).s, 415, "ohne application/json");
    assert.equal((await post({ origin: `http://evil.example:${P}`, host: `evil.example:${P}`, type: "application/json" })).s, 403, "fremder Host");
  } finally { await c.stop(); }
});

// Dritte Runde (P1): keine der beiden Konsolen verbot, in den Rahmen einer fremden Seite gelegt zu werden. Der Klick
// einer Person auf der fremden Seite war dann ein Klick in der Konsole, und der kam von der Seite der Konsole selbst:
// Host, Origin und Content-Type stimmten, die Prüfungen der zweiten Runde liessen ihn durch (ein Klick startete den
// Abgleich oder speicherte eine Seite). Jetzt trägt jede Antwort «X-Frame-Options: SAMEORIGIN» und
// «Content-Security-Policy: frame-ancestors 'self'»: nicht DENY, weil die Editoren ihre eigene Vorschau einrahmen.
// Jede Antwort heisst: auch die Umleitung, das 403, das 404, die Antwort auf einen Schreibaufruf und die Fehlerseite,
// die nicht die Konsole schreibt, sondern Pythons http.server (501 für eine Methode, die es nicht gibt).
test("beide konsolen: jede antwort verbietet den rahmen einer fremden seite, den eigenen nicht", { skip }, async () => {
  for (const [script, ready] of [["admin-app.py", /admin auf/], ["admin-modules-ux.py", /UX page editor/]]) {
    const c = await console_(script, (p, home) => { writeFileSync(join(home, "entrosana-app", "start.html"), "<!DOCTYPE html><html lang=\"en\"><head><title>Start</title></head><body><h1>Start</h1><p>Ein Satz.</p></body></html>\n"); return { HOST: "127.0.0.1" }; }, ready);
    try {
      const P = c.port, own = `127.0.0.1:${P}`, key = keyOf(c), cookie = await signIn(c);
      const answers = {
        "die Anmeldeseite (200)": [200, await c.call("GET", "/login")],
        "die Vorschau, die der Editor einrahmt (200)": [200, await c.call("GET", "/preview/start.html", { cookie })],
        "die Antwort auf die Anmeldung (302)": [302, await c.call("GET", "/login?key=" + key)],
        "ein fremder Host (403)": [403, await c.call("GET", "/login", { host: `evil.example:${P}` })],
        "ein Pfad, den es nicht gibt (404)": [404, await c.call("GET", "/gibt-es-nicht", { cookie })],
        "ein Schreibaufruf von der eigenen Seite (404, JSON)": [404, await c.call("POST", "/api/gibt-es-nicht", { cookie, origin: `http://${own}`, type: "application/json", body: {} })],
        "ein Schreibaufruf von einer fremden Seite (403, JSON)": [403, await c.call("POST", "/api/gibt-es-nicht", { cookie, origin: "http://evil.example", type: "application/json", body: {} })],
        "eine Methode, die es nicht gibt (501, von http.server)": [501, await c.call("PUT", "/api/gibt-es-nicht", { cookie, origin: `http://${own}`, type: "application/json", body: {} })],
      };
      for (const [what, [status, r]] of Object.entries(answers)) {
        assert.equal(r.s, status, `${script}: ${what}`);
        assert.equal(r.h["x-frame-options"], "SAMEORIGIN", `${script}: ${what}: X-Frame-Options fehlt, eine fremde Seite kann die Konsole einrahmen`);
        assert.equal(r.h["content-security-policy"], "frame-ancestors 'self'", `${script}: ${what}: frame-ancestors fehlt`);
      }
    } finally { await c.stop(); }
  }
});

// Dritte Runde (P6): GET /api/stand liess die erste Konsole für jede Seite arbeiten, die der Eigentümer im privaten Netz
// öffnet: ein Bild oder ein Verweis auf «/api/stand?datei=…» genügte. Je genannter Datei starten zwei git-Prozesse, und
// für eine Datei, die schon hochgeladen ist, holt die Konsole die Live-Seite; «datei» liess sich beliebig oft
// wiederholen. Jetzt antwortet die Route nur mit dem Kopf «X-Console: 1», den die Seite der Konsole setzt. Eine fremde
// Seite kann einem GET keinen eigenen Kopf mitgeben, ohne vorher zu fragen (OPTIONS), und darauf antwortet die Konsole
// nicht. Und sie nimmt höchstens vier Dateien; die Seiten der Konsole nennen eine oder zwei.
test("konsole :8396: /api/stand antwortet nur ihrer eigenen seite und nimmt höchstens vier dateien", { skip }, async () => {
  const c = await console_("admin-app.py", (p, home) => ({ HOST: "127.0.0.1", ...stubs(home) }), /admin auf/);
  try {
    const own = { "X-Console": "1" }, one = "/api/stand?datei=assets/catalogue.js";
    const many = (n) => "/api/stand?" + Array.from({ length: n }, () => "datei=assets/catalogue.js").join("&");
    // Was eine fremde Seite auslösen kann: ein GET ohne den Kopf. Abgewiesen, und kein git-Prozess ist gestartet.
    for (const path of [one, many(40), "/api/stand?alles=1"]) {
      const r = await c.call("GET", path);
      assert.equal(r.s, 403, path + " ohne den Kopf der eigenen Seite"); assert.equal(JSON.parse(r.t).ok, false);
    }
    assert.equal(calls(c, "git").length, 0, "eine Anfrage ohne den Kopf der eigenen Seite hat git gestartet");
    // Die Vorfrage, die ein Browser schickt, bevor er einer fremden Seite den Kopf erlaubt: keine Erlaubnis in der Antwort.
    const ask = await c.call("OPTIONS", one, { origin: "http://evil.example", more: { "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-console" } });
    assert.equal(ask.s, 501); assert.deepEqual(Object.keys(ask.h).filter((k) => k.startsWith("access-control-")), []);
    // Die eigene Seite: eine Antwort, zwei git-Aufrufe je Datei.
    let r = await c.call("GET", one, { more: own });
    assert.equal(r.s, 200); assert.equal(JSON.parse(r.t).ok, true); assert.equal(JSON.parse(r.t).stufe, "gespeichert");
    assert.equal(calls(c, "git").length, 2);
    r = await c.call("GET", many(4), { more: own }); assert.equal(r.s, 200); assert.equal(calls(c, "git").length, 2 + 8);
    // Mehr als vier: abgewiesen, bevor etwas gestartet wird.
    for (const n of [5, 400]) {
      r = await c.call("GET", many(n), { more: own });
      assert.equal(r.s, 400, n + " Dateien"); assert.match(JSON.parse(r.t).error, /höchstens 4 Dateien/);
    }
    assert.equal(calls(c, "git").length, 2 + 8, "eine Anfrage mit zu vielen Dateien hat git gestartet");
    // Die Seite der Konsole setzt den Kopf selbst (der Block «Stand», hier auf der Seite «Abgleich»).
    const page = await c.call("GET", "/sync"); assert.equal(page.s, 200);
    assert.match(page.t, /fetch\('\/api\/stand\?'\+q,\{cache:'no-store',headers:\{'X-Console':'1'\}\}\)/, "die Seite der Konsole ruft /api/stand ohne ihren Kopf");
  } finally { await c.stop(); }
});

// Dritte Runde (P7): das Cookie «eaa» trug den Zugangsschlüssel selbst. Ein Cookie kennt keinen Port: der Browser
// schickt es jedem Dienst, der unter demselben Namen auf einem anderen Port läuft, und der hatte damit den Schlüssel,
// der beide Konsolen öffnet und sich nicht zurückziehen lässt, ohne die Datei zu ersetzen. Jetzt steht im Cookie ein
// aus dem Schlüssel gerechneter Wert (HMAC-SHA-256), in beiden Konsolen derselbe, damit eine Anmeldung wie bisher für
// beide gilt. Ein Cookie von vorher, das noch den Schlüssel trägt, gilt als Anmeldung mit dem Schlüssel (das ist es) und
// wird mit der ersten Antwort ersetzt: danach liegt der Schlüssel in keinem Browser mehr.
test("beide konsolen: im cookie steht ein aus dem schlüssel gerechneter wert, nie der schlüssel; ein altes cookie wird ersetzt", { skip }, async () => {
  const values = [];
  for (const [script, ready] of [["admin-app.py", /admin auf/], ["admin-modules-ux.py", /UX page editor/]]) {
    const c = await console_(script, () => ({ HOST: "127.0.0.1" }), ready);
    try {
      const key = keyOf(c), login = await c.call("GET", "/login?key=" + key);
      assert.equal(login.s, 302); assert.equal((login.h["set-cookie"] || []).length, 1, script + ": genau ein Cookie nach der Anmeldung");
      const set = login.h["set-cookie"][0], value = (/^eaa=([^;]+)/.exec(set) || [])[1];
      assert.ok(!set.includes(key), script + ": das Cookie trägt den Zugangsschlüssel selbst");
      assert.match(value, /^[0-9a-f]{64}$/, script + ": kein gerechneter Wert"); assert.match(set, /; HttpOnly/); assert.match(set, /; SameSite=Strict/);
      values.push([key, value]);
      // Ein Cookie von vor der dritten Runde (der Schlüssel selbst): die Antwort ersetzt es durch den gerechneten Wert.
      const old = await c.call("GET", "/gibt-es-nicht", { cookie: "eaa=" + key });
      assert.equal(old.s, 404, script + ": das alte Cookie sperrt aus");
      assert.equal((old.h["set-cookie"] || [])[0], set, script + ": das alte Cookie mit dem Schlüssel wird nicht ersetzt");
      // Mit dem gerechneten Wert kommt nichts Neues zurück.
      assert.equal((await c.call("GET", "/gibt-es-nicht", { cookie: "eaa=" + value })).h["set-cookie"], undefined);
      if (script === "admin-modules-ux.py") {   // diese Konsole verlangt die Anmeldung immer
        const where = async (cookie) => { const r = await c.call("GET", "/gibt-es-nicht", { cookie }); return r.s === 302 ? r.h.location : r.s; };
        assert.equal(await where("eaa=" + value), 404, "der gerechnete Wert meldet nicht an");
        assert.equal(await where("andere=1; eaa=" + value + "; nochwas=2"), 404);
        for (const wrong of [undefined, "eaa=falsch", "eaa=" + value.slice(0, 63), "eaa=" + value + "0", "xeaa=" + value, "eaa=" + key.split("").reverse().join(""), "eaa=", "eaa=\u00e9\u00fc"]) assert.equal(await where(wrong), "/login", String(wrong));
        // Zeichen ausserhalb von ASCII im Cookie oder im Schlüssel: abgewiesen wie jeder falsche Wert (vorher brach die Verbindung ohne Antwort ab).
        assert.equal((await c.call("GET", "/login?key=%C3%A9%C3%BC")).s, 200, "ein Schlüssel mit Umlauten: das Formular, kein Abbruch");
        assert.equal((await c.call("POST", "/api/gibt-es-nicht", { cookie: "eaa=falsch", origin: `http://127.0.0.1:${c.port}`, type: "application/json", body: {} })).s, 403);
      }
    } finally { await c.stop(); }
  }
  // Jede Konsole hier hat ihren eigenen Schlüssel (eigener Ordner): andere Schlüssel, andere Werte.
  assert.notEqual(values[0][0], values[1][0]); assert.notEqual(values[0][1], values[1][1]);
});

// Dritte Runde (P7): die zweite Konsole liess jede Adresse aus 100.64.0.0/10 bis zum Anmeldeformular, die erste nur
// Geräte des eigenen Kontos (tailscale whois: der Anmeldename stimmt, das Gerät trägt keine Marke). Jetzt ist es eine
// Funktion für beide. Hier ohne Netz geprüft: beide Dateien werden geladen, wie die zweite die erste lädt, und für
// Herkunftsadressen befragt; «tailscale» ist ein Stellvertreter, der je Adresse antwortet und jeden Aufruf festhält.
test("beide konsolen: dieselbe prüfung der herkunft, im privaten netz nur geräte des eigenen kontos", { skip }, () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-src-"));
  try {
    const env = { ...process.env, HOME: home, PYTHONDONTWRITEBYTECODE: "1", ADMIN_TAILNET_LOGINS: "owner@example", ...stubs(home, { tailscale: `case "$3" in
  100.64.0.1|100.127.255.254) echo '{"UserProfile":{"LoginName":"owner@example"},"Node":{}}';;
  100.64.0.2) echo '{"UserProfile":{"LoginName":"guest@example"},"Node":{}}';;
  100.64.0.3) echo '{"UserProfile":{"LoginName":"owner@example"},"Node":{"Tags":["tag:server"]}}';;
  *) exit 1;;
esac` }) };
    const ips = ["127.0.0.1", "::1", "100.64.0.1", "100.127.255.254", "100.64.0.2", "100.64.0.3", "100.64.0.4", "100.128.0.1", "100.63.255.255", "192.168.1.5", "10.0.0.1", "203.0.113.7", "::ffff:100.64.0.1", "fd7a:115c:a1e0::1", "kein-ip"];
    const r = spawnSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("ux", sys.argv[1]); ux = importlib.util.module_from_spec(spec); spec.loader.exec_module(ux)
class Von:
    def __init__(self, ip): self.client_address = (ip, 50000)
print(json.dumps({ip: [ux.aa.H._src_ok(Von(ip)), ux.H._src_ok(Von(ip))] for ip in json.loads(sys.argv[2])}))
`, join(ROOT, "admin-modules-ux.py"), JSON.stringify(ips)], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const yes = [true, true], no = [false, false];   // [erste Konsole, zweite Konsole]
    assert.deepEqual(JSON.parse(r.stdout), { "127.0.0.1": yes, "::1": yes, "100.64.0.1": yes, "100.127.255.254": yes, "100.64.0.2": no, "100.64.0.3": no, "100.64.0.4": no,
      "100.128.0.1": no, "100.63.255.255": no, "192.168.1.5": no, "10.0.0.1": no, "203.0.113.7": no, "::ffff:100.64.0.1": no, "fd7a:115c:a1e0::1": no, "kein-ip": no });
    // Gefragt wird tailscale nur für Adressen aus 100.64.0.0/10, und je Adresse einmal (die Antwort gilt fünf Minuten).
    assert.deepEqual(readFileSync(join(home, "calls.log"), "utf8").trim().split("\n").sort(), ["100.127.255.254", "100.64.0.1", "100.64.0.2", "100.64.0.3", "100.64.0.4"].map((ip) => "tailscale whois --json " + ip));
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test("beide konsolen: ohne HOST in der umgebung lauschen sie auf 127.0.0.1, nicht auf einer privaten adresse", () => {
  for (const f of ["admin-app.py", "admin-modules-ux.py"]) {
    const src = readFileSync(join(ROOT, f), "utf8");
    assert.match(src, /^HOST = os\.environ\.get\("HOST", "127\.0\.0\.1"\)$/m, f);
    assert.doesNotMatch(src.replaceAll("100.64.0.0/10", ""), /\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/, f + " nennt eine Adresse aus dem privaten Netz 100.64.0.0/10");
  }
});
