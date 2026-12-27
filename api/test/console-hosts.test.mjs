// console-hosts.test.mjs — unter welchen Adressen die beiden Konsolen antworten (zweite Runde nach der unabhängigen
// Prüfung vom 2026-12-27, Punkte C2 und D5).
// C2: seit Fund 4 antwortete die Konsole :8396 nur unter genau «HOST:PORT» ihres Starts oder einem wörtlichen
// Eintrag aus ADMIN_HOSTS. Kurzer Name, voller Name, localhost, ein Punkt am Ende, Grossbuchstaben: 403 mit dem
// blossen Wort «forbidden» und ohne Zeile im Protokoll; auf 0.0.0.0 gestartet bestand keine Adresse, die ein Browser
// schickt. So sperrte sie den Eigentümer aus. Jetzt gilt auch die Adresse, auf der die Verbindung ankam (eine
// Adresse, kein Name: ein umgebogener Name bleibt draussen), Schreibweise und Punkt am Ende zählen nicht, und das
// 403 sagt, welcher Name abgewiesen wurde und wie er zu erlauben ist.
// D5: die zweite Konsole (admin-modules-ux.py, :8397) prüfte nichts davon.
// Dritte Runde (2026-12-27, nach der zweiten Prüfung; die einzelnen Punkte stehen bei ihren Tests weiter unten):
// der Rahmen einer fremden Seite, /api/stand, das Cookie, die Herkunft, und an der Regel selbst: ein Eintrag ohne Port
// heisst der Name mit dem Port der Konsole, 0.0.0.0 und :: gelten nie, ein kaputter Port bekommt 400.
// Vierte Runde (2026-12-27, nach der dritten Prüfung, N3): die Anmeldung geht mit POST statt mit dem Schlüssel in der
// Adresse; der Test dazu steht am Ende.
// Echte Konsolen (python3) in einem eigenen HOME auf 127.0.0.1; rohe Anfragen über node:http, um Host und Origin zu setzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer, connect } from "node:net";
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
  // body: ein Rumpf als JSON; form: ein Rumpf, wie ein Formular ihn schickt (Text); local: von welcher Adresse dieser
  // Maschine die Anfrage ausgeht (127.0.0.2 ist auch die eigene Maschine, aber nicht die Adresse, der die Konsole traut).
  const call = (method, path, { host, origin, type, body, form, cookie, more, local } = {}) => new Promise((ok, bad) => {
    const headers = { Host: host === undefined ? `127.0.0.1:${port}` : host, ...more }; if (origin) headers.Origin = origin; if (type) headers["Content-Type"] = type; if (cookie) headers.Cookie = cookie;
    const data = form !== undefined ? form : body === undefined ? null : JSON.stringify(body); if (data !== null) headers["Content-Length"] = Buffer.byteLength(data);
    const r = request({ host: "127.0.0.1", port, method, path, headers, ...(local ? { localAddress: local } : {}) }, (res) => { let t = ""; res.on("data", (d) => { t += d; }); res.on("end", () => ok({ s: res.statusCode, t, h: res.headers })); });
    r.on("error", bad); r.end(data === null ? undefined : data);
  });
  // Anhalten: warten, bis der Prozess wirklich zu Ende ist (nicht eine feste Zeit lang), dann den Ordner entfernen.
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) { const gone = new Promise((r) => child.once("exit", r)); child.kill(); await gone; } rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  return { port, home, call, log: () => log, stop };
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
// Eine rohe Anfrage: für Köpfe, die node:http nicht schickt (Steuerzeichen, eine Fortsetzungszeile). Zurück kommen
// Status und Rumpf, oder Status 0, wenn die Konsole die Verbindung ohne Antwort schliesst.
const raw = (c, lines) => new Promise((ok, bad) => {
  const s = connect(c.port, "127.0.0.1"); let buf = Buffer.alloc(0);
  s.on("data", (d) => { buf = Buffer.concat([buf, d]); }); s.on("error", bad);
  s.on("close", () => { const cut = buf.indexOf("\r\n\r\n"); ok({ s: Number((/^HTTP\/1\.\d (\d{3})/.exec(buf.toString("latin1")) || [0, 0])[1]), t: cut < 0 ? "" : buf.subarray(cut + 4).toString("utf8") }); });
  s.end(Buffer.from(lines.join("\r\n") + "\r\n\r\n", "latin1"));
});
// Warten, bis das Protokoll der Konsole (stderr) n Zeilen mehr hat als vorher; zurück kommen die neuen Zeilen.
const logged = async (c, before, n) => { for (let i = 0; i < 1500; i++) { const now = c.log().split("\n").filter(Boolean); if (now.length >= before + n) return now.slice(before); await new Promise((r) => setTimeout(r, 20)); } return c.log().split("\n").filter(Boolean).slice(before); };
const logLines = (c) => c.log().split("\n").filter(Boolean).length;
const keyOf = (c) => readFileSync(join(c.home, ".config", "entrosana-app-admin.token"), "utf8").trim();
// Das Anmeldeformular abschicken, wie ein Browser es von der Seite der Konsole tut (vierte Runde: POST, der Schlüssel
// im Rumpf, die Herkunft im Kopf Origin). o: was daran anders sein soll.
const FORM = "application/x-www-form-urlencoded";
const login = (c, key, o = {}) => c.call("POST", "/login", { origin: `http://127.0.0.1:${c.port}`, type: FORM, form: "key=" + encodeURIComponent(key), ...o });
// Anmelden mit dem Schlüssel; zurück kommt «eaa=<wert>» für den Kopf Cookie.
const signIn = async (c) => ((await login(c, keyOf(c))).h["set-cookie"] || [""])[0].split(";")[0];
const status = async (c, hosts, path = "/login") => { const out = {}; for (const h of hosts) out[h] = (await c.call("GET", path, { host: h })).s; return out; };
const all = (hosts, code) => Object.fromEntries(hosts.map((h) => [h, code]));

test("konsole :8396: sie antwortet unter ihrer adresse, ihren namen und der adresse der verbindung, und sagt, was sie abweist", { skip }, async () => {
  // Dritte Runde: ein Eintrag ohne Port («https://admin.example.ts.net/», «kurz») heisst der Name mit dem Port der
  // Konsole. Wer die Konsole hinter einem Dienst auf 443 betreibt, schreibt den Port hin («proxy.example.ts.net:443»);
  // dann, und nur dann, gilt der Name auch ohne Port im Host-Kopf, weil ein Browser 80 und 443 weglässt.
  let c = await console_("admin-app.py", (p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `Entrosana-Admin:${p}, https://admin.example.ts.net/ , kurz, proxy.example.ts.net:443` }), /admin auf/);
  try {
    const P = c.port;
    const yes = [`127.0.0.1:${P}`, `localhost:${P}`, `LOCALHOST:${P}`, `entrosana-admin:${P}`, `ENTROSANA-ADMIN:${P}`, `entrosana-admin.:${P}`, `admin.example.ts.net:${P}`, `Admin.Example.TS.net.:${P}`, `kurz:${P}`, "proxy.example.ts.net", "Proxy.Example.TS.net.", "proxy.example.ts.net:443"];
    const no = [`evil.example:${P}`, `entrosana-admin:${P + 1}`, `127.0.0.2:${P}`, `entrosana-admin.evil.example:${P}`, `localhost.evil.example:${P}`, `proxy.example.ts.net:${P}`];
    assert.deepEqual(await status(c, yes), all(yes, 200));
    assert.deepEqual(await status(c, no), all(no, 403));
    // Das 403 nennt den abgewiesenen Namen und den Weg, ihn zu erlauben; im Protokoll steht eine Zeile dazu.
    const r = await c.call("GET", "/login", { host: `evil.example:${P}` });
    assert.match(r.t, new RegExp(`evil\\.example:${P}`)); assert.match(r.t, /ADMIN_HOSTS/);
    assert.match(c.log(), new RegExp(`403 .*evil\\.example:${P}`));
    // Schreiben: der Origin folgt denselben Regeln. Eigene Herkunft kommt bis zum Inhalt (400: kein Text), fremde nicht.
    const write = (origin, host) => c.call("POST", "/api/catalogue", { host, origin, type: "application/json", body: { slug: "x", values: { title: 7 } } });
    for (const [host, origin] of [[`localhost:${P}`, `http://localhost:${P}`], [`entrosana-admin:${P}`, `http://Entrosana-Admin:${P}`], [`admin.example.ts.net:${P}`, `http://admin.example.ts.net:${P}`], ["proxy.example.ts.net", "https://proxy.example.ts.net"], ["proxy.example.ts.net", "https://proxy.example.ts.net:443"]]) assert.equal((await write(origin, host)).s, 400, origin);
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

// Beide Konsolen mit denselben Fällen. gate: was ein Schreibaufruf bekommt, der an Host, Origin und Content-Type
// vorbeikommt (die erste weist den Inhalt ab: 400; die zweite kennt den Pfad nicht: 404).
const BOTH = [
  { script: "admin-app.py", ready: /admin auf/, page: "/login", gate: 400, write: (c, o) => c.call("POST", "/api/catalogue", { type: "application/json", body: { slug: "x", values: { title: 7 } }, ...o }) },
  { script: "admin-modules-ux.py", ready: /UX page editor/, page: "/healthz", gate: 404, write: (c, o) => c.call("POST", "/api/gibt-es-nicht", { type: "application/json", body: {}, cookie: c.cookie, ...o }) },
];
const both = async (env, fn) => { for (const k of BOTH) { const c = await console_(k.script, env, k.ready); try { c.cookie = await signIn(c); await fn(c, k); } finally { await c.stop(); } } };

// Dritte Runde (P10): zwei Fallen in der Regel.
// 1. Ein Eintrag in ADMIN_HOSTS ohne Port galt ohne Port und mit dem eigenen. Ohne Port heisst für einen Browser Port 80
//    oder 443: «Origin: http://name» und «https://name» kamen durch, also jeder andere Dienst, der unter diesem Namen
//    auf 80 oder 443 läuft, konnte schreiben. Jetzt heisst ein Eintrag ohne Port: dieser Name mit dem Port der Konsole,
//    für Host und Origin. Beim Origin sagt das Schema den Port, wenn keiner dasteht (http 80, https 443).
// 2. Auf 0.0.0.0 gestartet nahm die Konsole «0.0.0.0:port» als Host und Origin an. Unter 0.0.0.0 und :: ruft niemand
//    eine Konsole auf: sie gelten nie, auch nicht als Eintrag in ADMIN_HOSTS.
test("beide konsolen: ein eintrag ohne port heisst der name mit dem port der konsole; 0.0.0.0 und :: gelten nie", { skip }, async () => {
  await both((p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `kurz, voll.example.ts.net, mit.example.ts.net:${p}, vorn.example.ts.net:443` }), async (c, k) => {
    const P = c.port, own = `127.0.0.1:${P}`, what = (x) => `${k.script}: ${x}`;
    const yes = [`kurz:${P}`, `voll.example.ts.net:${P}`, `mit.example.ts.net:${P}`, "vorn.example.ts.net", "vorn.example.ts.net:443"];
    const no = ["kurz", "kurz:80", "kurz:443", "voll.example.ts.net", "voll.example.ts.net:443", "mit.example.ts.net", `vorn.example.ts.net:${P}`, "vorn.example.ts.net:80"];
    assert.deepEqual(await status(c, yes, k.page), all(yes, 200), what("Host")); assert.deepEqual(await status(c, no, k.page), all(no, 403), what("Host"));
    const writes = async (origins) => { const out = {}; for (const o of origins) out[o] = (await k.write(c, { origin: o })).s; return out; };
    const mine = [`http://kurz:${P}`, `http://voll.example.ts.net:${P}`, `http://mit.example.ts.net:${P}`, "https://vorn.example.ts.net", "https://vorn.example.ts.net:443", `http://${own}`, `http://localhost:${P}`];
    const theirs = ["http://kurz", "https://kurz", "http://kurz:80", "https://kurz:443", "http://voll.example.ts.net", "https://voll.example.ts.net", "http://mit.example.ts.net", "https://mit.example.ts.net",
      "http://vorn.example.ts.net", "http://vorn.example.ts.net:80", `https://vorn.example.ts.net:${P}`, `http://kurz:${P + 1}`];
    assert.deepEqual(await writes(mine), all(mine, k.gate), what("Origin")); assert.deepEqual(await writes(theirs), all(theirs, 403), what("Origin"));
  });
  // Auf allen Schnittstellen gestartet, und 0.0.0.0 und :: sogar als Namen eingetragen.
  await both((p) => ({ HOST: "0.0.0.0", ADMIN_HOSTS: `0.0.0.0:${p}, [::]:${p}, 0.0.0.0, [::]` }), async (c, k) => {
    const P = c.port, what = (x) => `${k.script}: ${x}`;
    const no = [`0.0.0.0:${P}`, "0.0.0.0", `[::]:${P}`, "[::]", `[::ffff:0.0.0.0]:${P}`, `[0:0:0:0:0:0:0:0]:${P}`, `0.0.0.0.:${P}`];
    assert.deepEqual(await status(c, no, k.page), all(no, 403), what("Host")); assert.equal((await c.call("GET", k.page)).s, 200);
    for (const o of [`http://0.0.0.0:${P}`, "http://0.0.0.0", `http://[::]:${P}`, `https://0.0.0.0:${P}`]) assert.equal((await k.write(c, { origin: o })).s, 403, what(o));
    assert.equal((await k.write(c, { origin: `http://127.0.0.1:${P}` })).s, k.gate, what("die Adresse der Verbindung"));
  });
});

// Dritte Runde (Nachträge der Prüfung): ein Port, der keiner ist, liess die Konsole die Verbindung ohne Antwort
// schliessen und eine Fehlerspur schreiben («x:²»: für Python eine Ziffer, für int() keine Zahl; 5000 Ziffern: zu lang
// für int()). Jetzt 400 mit einem Satz. Und ein abgewiesener Wert behielt < > & " ': in JSON und reinem Text harmlos,
// aber eine Seite der ersten Konsole setzte den Fehlertext als HTML ein (fehlerZeigen). Jetzt trägt der gezeigte Wert
// keines dieser Zeichen, und die Seite setzt Fehlertext als Text ein.
test("beide konsolen: ein kaputter port im Host-Kopf bekommt 400 statt eines abbruchs, und ein abgewiesener wert trägt nichts, was in HTML etwas bedeutet", { skip }, async () => {
  await both((p, home) => { writeFileSync(join(home, "entrosana-app", "start.html"), "<!DOCTYPE html><html lang=\"en\"><head><title>Start</title></head><body><h1>Start</h1><p>Ein Satz.</p></body></html>\n"); return { HOST: "127.0.0.1" }; }, async (c, k) => {
    const P = c.port, own = `127.0.0.1:${P}`, what = (x) => `${k.script}: ${x}`;
    const broken = [`127.0.0.1:\u00b2`, `127.0.0.1:\u00b2\u00b3`, "127.0.0.1:" + "1".repeat(5000), "[::1]:\u00b2", "127.0.0.1:99999", "127.0.0.1:65536", "127.0.0.1:", "127.0.0.1:abc", `127.0.0.1:${P}x`, "127.0.0.1:-1", "127.0.0.1:+80", "127.0.0.1:1e3", "[::1]:", `[::1]:${P}x`];
    for (const host of broken) {
      const r = await c.call("GET", k.page, { host });
      assert.equal(r.s, 400, what(JSON.stringify(host.slice(0, 30)))); assert.match(r.t, /Port/); assert.match(r.h["content-type"], /^text\/plain/);
    }
    for (const host of [broken[0], broken[2]]) { const r = await k.write(c, { host, origin: `http://${own}` }); assert.equal(r.s, 400, what("POST " + host.slice(0, 30))); assert.match(JSON.parse(r.t).error, /Port/); }
    // Ein Origin mit einem kaputten Port ist eine fremde Herkunft, kein Abbruch.
    for (const origin of [`http://127.0.0.1:\u00b2`, "http://127.0.0.1:" + "1".repeat(5000), "http://127.0.0.1:99999"]) assert.equal((await k.write(c, { origin })).s, 403, what(origin.slice(0, 40)));
    // Der höchste Port, den es gibt, ist ein Port: abgewiesen als fremd (403), nicht als kaputt.
    assert.equal((await c.call("GET", k.page, { host: "127.0.0.1:65535" })).s, 403);
    // Was in HTML etwas bedeutet, steht in keiner Abweisung: der gezeigte Wert (zwischen « und ») trägt keines der fünf
    // Zeichen, und im ganzen Satz steht keine spitze Klammer.
    const clean = (text, why) => { const shown = (/«([^»]*)»/.exec(text) || [])[1]; assert.ok(shown, why + ": kein Wert im Satz"); assert.doesNotMatch(shown, /[<>&"']/, why); assert.doesNotMatch(text, /[<>]/, why); };
    for (const host of [`<img src=x onerror=alert(1)>:${P}`, `"><script>alert(1)</script>`, `a&amp;b'c:${P}`]) {
      const r = await c.call("GET", k.page, { host }); assert.equal(r.s, 403, what(host)); clean(r.t, what(host));
      const w = await k.write(c, { host, origin: `http://${own}` }); assert.equal(w.s, 403); clean(JSON.parse(w.t).error, what("POST " + host));
      const o = await k.write(c, { origin: "http://" + host }); assert.equal(o.s, 403); clean(JSON.parse(o.t).error, what("Origin " + host));
    }
    assert.equal((await c.call("GET", k.page)).s, 200, what("die Konsole antwortet danach noch"));
    if (k.script === "admin-app.py") {   // die Seite, die Fehlertext als HTML einsetzte
      const page = (await c.call("GET", "/page/start.html")).t, fn = (/function fehlerZeigen\(t,nochmal\)\{[\s\S]*?\n\}/.exec(page) || [""])[0];
      assert.ok(fn, "fehlerZeigen() steht nicht auf der Seite"); assert.doesNotMatch(fn, /innerHTML/, "fehlerZeigen() setzt den Fehlertext als HTML ein"); assert.match(fn, /createTextNode\(/);
    }
  });
});

// Dritte Runde (P9): die Prüfung schwächte die Regel an sechs Stellen ab, und die Tests der zweiten Runde bemerkten eine.
// Die fünf anderen, hier mit den Fällen aus der Anfragenliste der Prüfung, an echten Konsolen:
//   1. ein eingetragener Name gilt auch als Ende eines längeren Namens;
//   2. die Adresse der Verbindung gilt mit jedem Port (das öffnete D5 wieder: der Nachbarport ist die andere Konsole);
//   3. «localhost» gilt auf jeder Schnittstelle (im Test ohne Netz weiter unten: dafür muss eine Verbindung auf einer
//      anderen Adresse als Loopback ankommen);
//   4. «Origin: null» gilt (ein Rahmen ohne Herkunft, eine Datei, eine Umleitung);
//   5. der abgewiesene Wert steht roh im Protokoll (Steuerzeichen und Zeilenenden: gefälschte Zeilen im Journal).
test("beide konsolen: fünf abschwächungen der regel fallen auf", { skip }, async () => {
  await both((p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `entrosana-admin:${p},entrosana-admin.example.ts.net:${p}` }), async (c, k) => {
    const P = c.port, own = `127.0.0.1:${P}`, what = (x) => `${k.script}: ${x}`;
    // 1. Namen, die einen eingetragenen enthalten.
    const longer = [`evil-entrosana-admin:${P}`, `x.entrosana-admin:${P}`, `xentrosana-admin:${P}`, `entrosana-adminx:${P}`, `entrosana-admin.evil.example:${P}`, `x.entrosana-admin.example.ts.net:${P}`, `evil-entrosana-admin.example.ts.net:${P}`, `entrosana-admin.example.ts.net.evil.example:${P}`, `evil.example/entrosana-admin:${P}`, `evil.example@entrosana-admin:${P}`];
    assert.deepEqual(await status(c, longer, k.page), all(longer, 403), what("ein längerer Name"));
    for (const h of longer.slice(0, 4)) assert.equal((await k.write(c, { origin: "http://" + h })).s, 403, what("Origin " + h));
    // 2. Die Adresse der Verbindung und «localhost» nur mit dem Port der Konsole.
    const ports = ["127.0.0.1", "127.0.0.1:80", `127.0.0.1:${P + 1}`, `127.0.0.1:${P - 1}`, "localhost", `localhost:${P + 1}`, `entrosana-admin:${P + 1}`, "entrosana-admin", `[::ffff:127.0.0.1]:${P + 1}`];
    assert.deepEqual(await status(c, ports, k.page), all(ports, 403), what("ein anderer Port"));
    for (const o of [`http://127.0.0.1:${P + 1}`, "http://127.0.0.1", "http://127.0.0.1:80", `http://localhost:${P + 1}`, "http://localhost", `http://entrosana-admin:${P + 1}`, `https://127.0.0.1:${P + 1}`]) assert.equal((await k.write(c, { origin: o })).s, 403, what("Origin " + o));
    // 4. Keine Herkunft und jede Herkunft, die nicht genau «http(s)://name:port» ist.
    for (const o of ["null", "NULL", "Null", undefined, " ", `http://${own}/`, `http://${own}/x`, `http://${own}?x`, `http://${own}#x`, `http://${own}, http://evil.example`, `http://evil.example, http://${own}`, `http://${own} http://evil.example`,
      `ftp://${own}`, `file://${own}`, `ws://${own}`, `//${own}`, own, `http:/${own}`, `http:${own}`, `chrome-extension://${own}`, `http://evil.example@${own}`, `http://${own}@evil.example`, `http://${own}.evil.example`]) assert.equal((await k.write(c, { origin: o })).s, 403, what("Origin " + JSON.stringify(o)));
    assert.equal((await k.write(c, { origin: `http://${own}` })).s, k.gate, what("die eigene Seite schreibt"));
    assert.equal((await k.write(c, { origin: `HTTP://LOCALHOST:${P}` })).s, k.gate);
    // 5. Das Protokoll: je Abweisung eine Zeile, nur druckbares ASCII, was auch immer im Kopf stand.
    const hostile = [`evil\x1b[2K\x1b[1A.example:${P}`, `evil\x07\x08\x7f.example:${P}`, `evil\x9b31m.example:${P}`, `evil\u00e4\u00f6.example:${P}`, `evil.example\t200 gefaelscht:${P}`, `<evil>&"'.example:${P}`,
      `evil.example:${P}\r\n 2026-12-27 00:00:00 200 gefaelscht`];
    for (const host of hostile) {
      const before = logLines(c), r = await raw(c, [`GET ${k.page} HTTP/1.1`, `Host: ${host}`, "Connection: close"]);
      assert.ok(r.s === 403 || r.s === 400, what("Status " + r.s + " für " + JSON.stringify(host))); assert.doesNotMatch(r.t, /[\x00-\x1f\x7f-\x9f]/, what("die Antwort trägt Steuerzeichen"));
      const lines = await logged(c, before, 1);
      assert.equal(lines.length, 1, what("eine Zeile je Abweisung, es sind " + lines.length + ": " + JSON.stringify(lines)));
      assert.match(lines[0], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d 40[03] Host abgewiesen: [\x21-\x7e]{1,120} von 127\.0\.0\.1$/, what("die Zeile im Protokoll"));
      assert.doesNotMatch(lines[0], /[<>&"']/, what("die Zeile im Protokoll"));
    }
    // Auch der Origin steht sauber im Protokoll.
    const before = logLines(c); await k.write(c, { origin: "http://evil.example/\u00e4<b>" });
    assert.match((await logged(c, before, 1))[0], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d 403 Origin abgewiesen: [\x21-\x7e]{1,120} von 127\.0\.0\.1$/);
  });
});

// Die Regel selbst, ohne Netz: was ein Test über Loopback nicht herstellen kann, ist eine Verbindung, die auf einer
// anderen Adresse ankommt. Die Funktionen der Konsolen bekommen die Adresse der Verbindung als Wert; hier werden sie
// damit befragt (beide Dateien geladen, wie die zweite die erste lädt). Abschwächung 3 («localhost» auf jeder
// Schnittstelle) und 2 (jeder Port) fallen hier auf, und der Start auf «::».
test("regel der konsolen: «localhost» nur auf loopback, die adresse der verbindung nur mit ihrem port, :: und 0.0.0.0 nie", { skip }, () => {
  const home = mkdtempSync(join(tmpdir(), "entrosana-rule-"));
  try {
    const P = 8396, lan = ["192.0.2.7", P], loop = ["127.0.0.1", P], loop6 = ["::1", P, 0, 0], lan6 = ["2001:db8::7", P, 0, 0], mapped = ["::ffff:192.0.2.7", P, 0, 0];
    // [HOST beim Start, ADMIN_HOSTS, Adresse der Verbindung, Wert, erwartet]
    const hosts = [
      ["0.0.0.0", "", lan, `192.0.2.7:${P}`, true], ["0.0.0.0", "", lan, `localhost:${P}`, false], ["0.0.0.0", "", lan, `LOCALHOST.:${P}`, false], ["0.0.0.0", "", lan, `127.0.0.1:${P}`, false],
      ["0.0.0.0", "", lan, "192.0.2.7", false], ["0.0.0.0", "", lan, `192.0.2.7:${P + 1}`, false], ["0.0.0.0", "", lan, "192.0.2.7:80", false], ["0.0.0.0", "", lan, `192.0.2.8:${P}`, false],
      ["0.0.0.0", "", lan, `0.0.0.0:${P}`, false], ["0.0.0.0", `0.0.0.0:${P}`, lan, `0.0.0.0:${P}`, false], ["0.0.0.0", "", lan, `[::ffff:192.0.2.7]:${P}`, true],
      ["0.0.0.0", "", loop, `localhost:${P}`, true], ["0.0.0.0", "", loop, `127.0.0.1:${P}`, true], ["0.0.0.0", "", loop, `[::ffff:127.0.0.1]:${P}`, true], ["0.0.0.0", "", loop, `localhost:${P + 1}`, false], ["0.0.0.0", "", loop, "localhost", false],
      ["::", "", loop6, `[::1]:${P}`, true], ["::", "", loop6, `localhost:${P}`, true], ["::", "", loop6, `[::]:${P}`, false], ["::", `[::]:${P}`, loop6, `[::]:${P}`, false], ["::", "", loop6, "[::1]", false], ["::", "", loop6, `[::1]:${P + 1}`, false],
      ["::", "", lan6, `[2001:db8::7]:${P}`, true], ["::", "", lan6, `[2001:DB8:0:0:0:0:0:7]:${P}`, true], ["::", "", lan6, `localhost:${P}`, false], ["::", "", lan6, `[2001:db8::8]:${P}`, false],
      ["::", "", mapped, `192.0.2.7:${P}`, true], ["::", "", mapped, `localhost:${P}`, false],
      ["192.0.2.7", "", lan, `192.0.2.7:${P}`, true], ["192.0.2.7", "", lan, `localhost:${P}`, false], ["192.0.2.7", "name", lan, `name:${P}`, true], ["192.0.2.7", "name", lan, "name", false], ["192.0.2.7", "name", lan, `x.name:${P}`, false], ["192.0.2.7", "name", lan, `xname:${P}`, false],
      ["192.0.2.7", "name:443", lan, "name", true], ["192.0.2.7", "name:80", lan, "name", true], ["192.0.2.7", "name:8443", lan, "name", false], ["192.0.2.7", "name:abc", lan, `name:${P}`, false], ["192.0.2.7", "name:99999", lan, "name:99999", false],
    ];
    const origins = [
      ["192.0.2.7", "name", lan, `http://name:${P}`, true], ["192.0.2.7", "name", lan, `https://name:${P}`, true], ["192.0.2.7", "name", lan, "http://name", false], ["192.0.2.7", "name", lan, "https://name", false],
      ["192.0.2.7", "name:443", lan, "https://name", true], ["192.0.2.7", "name:443", lan, "https://name:443", true], ["192.0.2.7", "name:443", lan, "http://name", false], ["192.0.2.7", "name:80", lan, "http://name", true], ["192.0.2.7", "name:80", lan, "https://name", false],
      ["192.0.2.7", "", lan, "null", false], ["192.0.2.7", "", lan, "", false], ["192.0.2.7", "", lan, null, false], ["192.0.2.7", "", lan, `http://192.0.2.7:${P}`, true], ["192.0.2.7", "", lan, `http://192.0.2.7:${P}/`, false], ["192.0.2.7", "", lan, `http://192.0.2.7:${P + 1}`, false],
      ["0.0.0.0", "", lan, `http://localhost:${P}`, false], ["0.0.0.0", "", loop, `http://localhost:${P}`, true], ["0.0.0.0", "", lan, `http://0.0.0.0:${P}`, false], ["::", "", loop6, `http://[::]:${P}`, false], ["::", "", loop6, `http://[::1]:${P}`, true],
    ];
    const r = spawnSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("ux", sys.argv[1]); ux = importlib.util.module_from_spec(spec); spec.loader.exec_module(ux)
aa, P = ux.aa, int(sys.argv[2])
hosts, origins = json.loads(sys.stdin.read())
print(json.dumps({"hosts": [aa.host_allowed(v, aa.own_hosts(h, P, extra), tuple(sock)) for h, extra, sock, v, _ in hosts],
                  "origins": [aa.origin_allowed(v, aa.own_hosts(h, P, extra), tuple(sock)) for h, extra, sock, v, _ in origins],
                  "own": aa.own_hosts("0.0.0.0", P, "0.0.0.0:%d, [::]:%d, Name, https://Voll.Example./, mit:1234, kaputt:abc, zu:99999" % (P, P))}))
`, join(ROOT, "admin-modules-ux.py"), String(P)], { env: { ...process.env, HOME: home, PYTHONDONTWRITEBYTECODE: "1" }, input: JSON.stringify([hosts, origins]), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout);
    hosts.forEach(([h, extra, sock, v, want], i) => assert.equal(got.hosts[i], want, `Host «${v}», gestartet auf ${h}${extra ? " mit ADMIN_HOSTS=" + extra : ""}, Verbindung auf ${sock[0]}`));
    origins.forEach(([h, extra, sock, v, want], i) => assert.equal(got.origins[i], want, `Origin «${v}», gestartet auf ${h}${extra ? " mit ADMIN_HOSTS=" + extra : ""}, Verbindung auf ${sock[0]}`));
    // Unter welchen Namen eine Konsole antwortet: 0.0.0.0 und :: nie, ein Eintrag ohne Port mit dem eigenen, einer mit kaputtem Port gar nicht.
    assert.deepEqual(got.own, [["name", P], ["voll.example", P], ["mit", 1234]]);
    assert.match(r.stderr, /ADMIN_HOSTS.*kaputt:abc/); assert.match(r.stderr, /ADMIN_HOSTS.*zu:99999/); assert.match(r.stderr, /ADMIN_HOSTS.*0\.0\.0\.0/);
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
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
        "die Antwort auf die Anmeldung (303)": [303, await login(c, key)],
        "die Antwort auf einen falschen Schlüssel (303)": [303, await login(c, key + "x")],
        "die Antwort auf eine Adresse mit dem Schlüssel (303)": [303, await c.call("GET", "/login?key=" + key)],
        "die Anmeldung von einer fremden Seite (403)": [403, await login(c, key, { origin: "http://evil.example" })],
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
      const key = keyOf(c), signedIn = await login(c, key);
      assert.equal(signedIn.s, 303); assert.equal((signedIn.h["set-cookie"] || []).length, 1, script + ": genau ein Cookie nach der Anmeldung");
      const set = signedIn.h["set-cookie"][0], value = (/^eaa=([^;]+)/.exec(set) || [])[1];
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
        const umlaut = await login(c, "\u00e9\u00fc"); assert.deepEqual([umlaut.s, umlaut.h.location, umlaut.h["set-cookie"]], [303, "/login?hint=wrong", undefined], "ein Schlüssel mit Umlauten: zurück auf das Formular, kein Abbruch");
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

// Vierte Runde (dritte Prüfung, N3). Das Anmeldeformular beider Konsolen schickte den Schlüssel mit GET: er stand in der
// Adresse einer Anfrage, und der Browser legte diese Adresse ab (gemessen: Firefox im Verlauf und in der Sitzungsdatei,
// Chromium im Zwischenspeicher; ein vertippter Schlüssel blieb in der Adresszeile stehen). Jetzt:
//  - das Formular geht mit POST, der Schlüssel steht im Rumpf;
//  - die Seite mit dem Formular und jede Antwort auf das Formular tragen «Cache-Control: no-store», und auf das Formular
//    folgt immer eine Umleitung (303): keine Seite im Verlauf hängt an einem Rumpf mit dem Schlüssel;
//  - eine Adresse mit ?key= (ein Lesezeichen von früher) meldet niemanden mehr an und führt auf das Formular;
//  - wie jedes Schreiben gilt das Formular nur von der Seite der Konsole (Host, Origin) und nur von dort, von wo die
//    Konsole überhaupt Anfragen annimmt;
//  - der Schlüssel steht in keiner Antwort und in keiner Zeile, die die Konsole schreibt.
test("beide konsolen: die anmeldung geht mit POST und wird nirgends aufbewahrt; eine adresse mit dem schlüssel meldet niemanden mehr an", { skip }, async () => {
  for (const [script, ready] of [["admin-app.py", /admin auf/], ["admin-modules-ux.py", /UX page editor/]]) {
    const c = await console_(script, (p) => ({ HOST: "127.0.0.1", ADMIN_HOSTS: `entrosana-admin:${p}` }), ready);
    try {
      const P = c.port, own = `127.0.0.1:${P}`, key = keyOf(c), seen = [], S = script + ": ";
      const ask = async (r) => { r = await r; seen.push(r); return r; };
      const isForm = (r, what) => { assert.equal(r.s, 200, S + what); assert.equal(r.h["cache-control"], "no-store", S + what + ": die Seite mit dem Formular darf aufbewahrt werden");
        const form = (/<form\b[^>]*>/i.exec(r.t) || [""])[0]; assert.match(form, /\bmethod=["']post["']/i, S + what + ": das Formular schickt den Schlüssel nicht mit POST («" + form + "»)"); assert.match(form, /\baction=["']\/login["']/, S + what);
        assert.match(r.t, /<input\b[^>]*\bname=["']?key["']?[^>]*>/i, S + what); assert.match((/<input\b[^>]*\bname=["']?key["']?[^>]*>/i.exec(r.t) || [""])[0], /type=["']?password/i, S + what);
        // Mit «no-referrer» nennt ein Browser beim Abschicken eines Formulars «null» als Herkunft; die Konsole verlangt ihre eigene.
        assert.equal(r.h["referrer-policy"], "same-origin", S + what); };
      const sentence = script === "admin-app.py" ? { address: /Diese Adresse trug den Zugangsschlüssel/, wrong: /Dieser Schlüssel stimmt nicht/ } : { address: /This address carried the access key/, wrong: /That key is not right/ };
      const noSignIn = (r, where, what) => { assert.deepEqual([r.s, r.h.location, r.h["set-cookie"], r.h["cache-control"]], [303, where, undefined, "no-store"], S + what); };

      // Die Seite mit dem Formular.
      const page = await ask(c.call("GET", "/login")); isForm(page, "die Seite mit dem Formular"); assert.doesNotMatch(page.t, sentence.address); assert.doesNotMatch(page.t, sentence.wrong);

      // Eine Adresse mit dem Schlüssel: keine Anmeldung mehr, weiter auf das Formular, und dort steht, warum.
      for (const q of ["?key=" + key, "?x=1&key=" + key, "?key=" + key + "&key=" + key, "?key=", "?key", "?hint=wrong&key=" + key])
        noSignIn(await ask(c.call("GET", "/login" + q)), "/login?hint=address", "GET /login" + q.replace(key, "<der Schlüssel>") + ": eine Adresse mit dem Schlüssel meldet noch an");
      const told = await ask(c.call("GET", "/login?hint=address")); isForm(told, "nach einer Adresse mit dem Schlüssel"); assert.match(told.t, sentence.address, S + "kein Wort dazu, warum die Adresse nicht mehr anmeldet");
      // Was hinter hint= steht, wählt, welcher der festen Sätze erscheint; es erscheint nie selbst.
      const odd = await ask(c.call("GET", "/login?hint=%3Cb%3Eoha%3C%2Fb%3E")); isForm(odd, "ein fremder Hinweis"); assert.doesNotMatch(odd.t, /oha/);

      // Das Formular mit dem richtigen Schlüssel: 303 nach «/», mit dem Cookie, und nichts davon wird aufbewahrt.
      const ok = await ask(login(c, key));
      assert.deepEqual([ok.s, ok.h.location, ok.h["cache-control"], ok.t], [303, "/", "no-store", ""], S + "die Anmeldung"); assert.equal((ok.h["set-cookie"] || []).length, 1, S + "genau ein Cookie");
      const cookie = ok.h["set-cookie"][0].split(";")[0]; assert.match(cookie, /^eaa=[0-9a-f]{64}$/);
      assert.equal((await ask(c.call("GET", "/gibt-es-nicht", { cookie }))).s, 404, S + "das Cookie der Anmeldung öffnet die Konsole nicht");
      // Unter einem Namen der Konsole, mit Host und Origin dieses Namens.
      assert.equal((await ask(login(c, key, { host: `entrosana-admin:${P}`, origin: `http://entrosana-admin:${P}` }))).h.location, "/", S + "unter ihrem Namen");

      // Ein falscher Schlüssel: zurück auf das Formular, ohne Cookie; dort steht es.
      for (const wrong of [key + "x", key.slice(0, -1), key.toUpperCase() === key ? key.toLowerCase() : key.toUpperCase(), "", " " + key, "\u00e9\u00fc"]) noSignIn(await ask(login(c, wrong)), "/login?hint=wrong", "ein falscher Schlüssel");
      const again = await ask(c.call("GET", "/login?hint=wrong")); isForm(again, "nach einem falschen Schlüssel"); assert.match(again.t, sentence.wrong);
      // Was kein abgeschicktes Formular ist, meldet nicht an, auch mit dem richtigen Schlüssel darin.
      noSignIn(await ask(c.call("POST", "/login", { origin: `http://${own}`, type: "application/json", body: { key } })), "/login?hint=wrong", "der Schlüssel als JSON");
      noSignIn(await ask(c.call("POST", "/login", { origin: `http://${own}`, type: "text/plain", form: "key=" + key })), "/login?hint=wrong", "der Schlüssel als text/plain");
      noSignIn(await ask(c.call("POST", "/login", { origin: `http://${own}`, form: "key=" + key })), "/login?hint=wrong", "ohne Content-Type");
      noSignIn(await ask(c.call("POST", "/login?key=" + key, { origin: `http://${own}`, type: FORM, form: "" })), "/login?hint=wrong", "der Schlüssel in der Adresse eines POST");
      noSignIn(await ask(c.call("POST", "/login", { origin: `http://${own}`, type: FORM, form: "schluessel=" + key })), "/login?hint=wrong", "ein anderes Feld");
      noSignIn(await ask(c.call("POST", "/login", { origin: `http://${own}`, type: FORM, form: "key=" + key + "&x=" + "y".repeat(2100) })), "/login?hint=wrong", "ein Rumpf über 2048 Bytes");
      assert.equal((await ask(login(c, key, { form: "x=" + "y".repeat(1900) + "&key=" + key }))).h.location, "/", S + "ein Rumpf unter 2048 Bytes mit dem Schlüssel am Ende");

      // Nur von der Seite der Konsole: ein fremder Origin, «null» und kein Origin bekommen 403, auch mit dem richtigen Schlüssel.
      for (const origin of ["http://evil.example", `http://evil.example:${P}`, "http://127.0.0.1", `https://127.0.0.1:${P}x`, "null", undefined]) {
        const r = await ask(login(c, key, { origin })); assert.deepEqual([r.s, r.h["set-cookie"], r.h["cache-control"]], [403, undefined, "no-store"], S + "Anmeldung mit Origin " + origin); assert.match(r.t, /fremde Herkunft/); }
      const foreignHost = await ask(login(c, key, { host: `evil.example:${P}`, origin: `http://evil.example:${P}` })); assert.deepEqual([foreignHost.s, foreignHost.h["set-cookie"]], [403, undefined], S + "ein fremder Host");
      const brokenPort = await ask(login(c, key, { host: "127.0.0.1:abc" })); assert.deepEqual([brokenPort.s, brokenPort.h["set-cookie"]], [400, undefined], S + "ein kaputter Port");
      // Nur von dort, von wo die Konsole Anfragen annimmt: 127.0.0.2 ist diese Maschine, aber keine Adresse, der sie traut.
      const elsewhere = await ask(login(c, key, { local: "127.0.0.2" })); assert.deepEqual([elsewhere.s, elsewhere.t, elsewhere.h["set-cookie"]], [403, "forbidden", undefined], S + "die Anmeldung von einer anderen Adresse");
      assert.equal((await ask(c.call("GET", "/login", { local: "127.0.0.2" }))).s, 403);

      // Der Schlüssel steht in keiner Antwort (Kopf oder Rumpf) und in keiner Zeile, die die Konsole geschrieben hat.
      assert.ok(seen.length >= 30, S + "zu wenige Antworten angesehen: " + seen.length);
      for (const r of seen) { assert.ok(!JSON.stringify(r.h).includes(key), S + "der Schlüssel steht in einem Kopf einer Antwort: " + JSON.stringify(r.h).replace(key, "<der Schlüssel>")); assert.ok(!r.t.includes(key), S + "der Schlüssel steht in einer Antwort"); }
      const lines = await logged(c, 0, 8);   // sechs abgewiesene Origin, ein fremder Host, ein kaputter Port
      assert.ok(lines.length >= 8, S + "die abgewiesenen Anmeldungen stehen nicht im Protokoll: " + lines.length + " Zeilen");
      assert.ok(!c.log().includes(key), S + "der Schlüssel steht im Protokoll der Konsole");
    } finally { await c.stop(); }
  }
});
