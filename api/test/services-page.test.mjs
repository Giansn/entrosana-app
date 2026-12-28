// services-page.test.mjs — die Seite «Running services» (services.html mit assets/services-ui.js) richtet sich nach dem,
// was die Schnittstelle dem Konto antwortet (dritte Runde, 2026-12-27, Punkt S11). Die vier Arten von Prüfungen, die
// vom Server aus verbinden, standen fest in der Seite und wurden jedem Konto angeboten; seit sie vorerst nur dem Team
// offenstehen, hätte ein gewöhnliches Konto ein Formular gesehen, dessen Absenden mit 403 endet, und in seiner Liste
// ein altes Ergebnis, das niemand mehr prüft.
// Das Skript läuft hier ohne Browser (page-stand-in.mjs); das Formular entsteht dafür aus dem echten services.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./page-stand-in.mjs";
import { parse, decode } from "../../i18n-html.mjs";
import { api } from "./services-api.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const HTML = readFileSync(join(ROOT, "services.html"), "utf8");
// Das Fenster «Add a service», wie es in services.html steht, als Baum für den Seiten-Ersatz. Dazu das wenige, was
// ein Browser an diesen Elementen von selbst kann und der Ersatz nicht: der Wert einer Auswahl, Öffnen und
// Schliessen des Fensters, «davor einfügen».
export function formFromPage(body, make) {
  const find = (n) => { if (n.t === "el" && n.attrs.id && n.attrs.id.value === "svc-add") return n; for (const k of n.kids || []) { const hit = find(k); if (hit) return hit; } return null; };
  const build = (n) => {
    const e = make(n.name, Object.fromEntries(Object.entries(n.attrs).map(([k, a]) => [k, a.value])));
    if ("hidden" in n.attrs) e.hidden = true;
    if ("selected" in n.attrs) e.selected = true;
    for (const k of n.kids) { if (k.t === "el") e.appendChild(build(k)); else if (k.t === "text") { const t = make("#text"); t._text = decode(HTML.slice(k.s, k.e)); e.appendChild(t); } }
    const valueOf = (o) => o.value || o.getAttribute("value") || "";
    if (n.name === "select") Object.defineProperty(e, "value", { get() { const os = e.querySelectorAll("option"); const on = os.find((o) => o.selected) || os[0]; return on ? valueOf(on) : ""; }, set(v) { for (const o of e.querySelectorAll("option")) o.selected = valueOf(o) === v; } });
    return e;
  };
  const dlg = build(find(parse(HTML)));
  dlg.showModal = () => { dlg.open = true; }; dlg.close = () => { dlg.open = false; };
  const actions = dlg.querySelector(".actions"); actions.before = (n) => actions.parentNode.insertBefore(n, actions);
  body.appendChild(dlg);
}

const KEY = "entrosana-app:token", LATER = new Date(Date.now() + 30 * 86400e3).toISOString();
const signedIn = { [KEY]: JSON.stringify({ token: "tok", expires: LATER, id: 3 }) };
const LISTS = { groups: ["Public", "LAN and tailnet", "Data", "Jobs"], places: ["via tunnel", "cloudflared", "LAN", "tailnet", "container only", "oneshot", "cloud", "on site"], intervals: [5, 15, 60, 240, 1440], max: 30 };
const item = (more) => ({ id: 1, name: "dienst", what: "", group: "Public", place: "via tunnel", kind: "url", interval: 60, target_hint: "https://dienst.example.org", state: "ok", status: "200 · 12 ms", checked: "2026-12-20T10:00:00.000Z", ms: 12, beat: null, created: "2026-12-01T10:00:00.000Z", paused: false, ...more });
const TEAM_FORM = "Checks that connect from our server are for the team at present. A heartbeat works for every account: your service calls the address shown here.";
const TEAM_ROW = "Not checked at present: checks that connect from our server are for the team.";
const TEAM_INFO = "At present the first way, a check that connects from our server, is for the platform's team. The second, the heartbeat, works for every account.";
// Die Seite mit der Antwort der Schnittstelle; sent sammelt, was das Formular abschickt.
const open = async (answer, sent = [], words = null) => {
  const p = await page({ script: "assets/services-ui.js", hosts: ["svc-ui"], prepare: formFromPage, store: answer ? signedIn : {}, words, api: {
    "GET /api/me/services": () => [200, answer], "POST /api/me/services": (r) => { sent.push(r.body); return [200, { ok: true, item: item({ id: 9, kind: "webhook", name: r.body.name, state: "wait", status: "waiting for the first heartbeat" }), hook_url: "https://entrosana.app/api/hooks/abcdefghijklmnopqrstuv" }]; } } });
  const dlg = p.body.querySelector("#svc-add");
  return { p, dlg, kinds: () => dlg.querySelectorAll("#svc-kind option").map((o) => o.getAttribute("value")), hub: () => dlg.querySelector("#svc-dir [data-dir='hub']"),
    dir: () => dlg.querySelector("#svc-dir .is-on").getAttribute("data-dir"), note: () => dlg.querySelectorAll(".svc__team").map((n) => n.textContent),
    add: () => p.withText(/^\+ Add a service$/, "button")[0].click() };
};

// Textprüfung vom 2026-12-27, T2: ein Dienst, der nicht antwortet, hatte den blassesten Punkt von allen, und die Erklärung nannte
// Grau «noch nichts gehört». Die Zeile über der Liste zählte ihn schon als «down», in Bernstein.
test("seite: was nicht läuft, hat denselben punkt wie in der zeile darüber; die erklärung nennt die punkte, die es gibt", async () => {
  const states = [["läuft", "ok"], ["läuft bald ab", "warn"], ["antwortet nicht", "off"], ["noch nie geprüft", "wait"]];
  const v = await open({ items: states.map(([name, state], i) => item({ id: i + 1, name, state, status: name })), team: true, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], outbound: true, ...LISTS });
  const dot = (n) => n.className.replace("led led--", "");
  assert.deepEqual(v.p.all((n) => n.tag === "tr" && n.querySelector(".svc__n")).map((tr) => dot(tr.querySelector(".led"))), ["ok", "warn", "warn", "wait"]);
  const bar = v.p.body.querySelector(".svcbar"); assert.deepEqual(bar.querySelectorAll(".note").map((n) => [n.textContent, n.querySelector(".led").className]), [["1 running", "led"], ["2 down", "led led--warn"], ["1 waiting", "led led--wait"]]);
  // Die Zeilen der Maschine des Eigentümers zeichnen denselben Punkt.
  const m = await open({ items: [], team: true, machine: { host: "server", read: "2026-12-27 10:00", services: states.map(([name, state]) => ({ name, what: "", where: "LAN", group: "Data", state, status: name })) }, kinds: ["url"], outbound: true, ...LISTS });
  assert.deepEqual(m.p.all((n) => n.tag === "tr" && n.querySelector(".svc__n")).map((tr) => dot(tr.querySelector(".led"))), ["ok", "warn", "warn", "wait"]);
  // Die Erklärung hinter dem (i) nennt die drei Punkte, und so sehen sie aus: Bernstein auf dieser Seite (sonst ist .led--warn das Rot der Fehlermeldungen; die Farben prüft contrast.test.mjs), der Ring ist leer.
  const info = v.p.body.querySelector(".svc__infodlg").textContent; assert.ok(info.includes("Green: it answered. Amber: something is wrong. An empty ring: the platform has not heard from it yet, or does not check it at present."), info);
  const css = readFileSync(join(ROOT, "assets", "app.css"), "utf8"); assert.match(css, /^#svc-ui \.led--warn\{ background:#C9A227 \}/m); assert.match(css, /\.led--wait\{ background:transparent; border:1px solid var\(--line-ui\) \}/); assert.doesNotMatch(css, /led--off/);
  // Und nirgends steht noch das Grau, auch nicht in den Docs und im Formular.
  for (const rel of ["services.html", "assets/services-ui.js", ...["docs-site", "docs-dev"].flatMap((d) => [d + "/how-to/watch-a-service.md", d + "/how-to/report-with-a-heartbeat.md", d + "/concepts/services-and-heartbeats.md"])])
    assert.doesNotMatch(readFileSync(join(ROOT, rel), "utf8").replace(/^\s*\/\/.*$/gm, ""), /\bgr[ea]y\b/i, rel);
});

test("seite: ein konto, dem prüfungen vom server aus nicht offenstehen, bekommt nur das lebenszeichen angeboten, mit einem satz dazu", async () => {
  const sent = [];
  const v = await open({ items: [item({ id: 1, name: "von früher", state: "wait", status: "not checked at present", paused: true }), item({ id: 2, name: "sicherung", kind: "webhook", target_hint: null, state: "ok", status: "heartbeat 12 min ago", beat: "2026-12-27T08:00:00.000Z" })],
    team: false, machine: null, kinds: ["webhook"], outbound: false, ...LISTS }, sent);
  assert.deepEqual(v.p.errors, []); assert.deepEqual(v.p.unanswered, []);
  // Das Formular: keine Art zur Wahl, die Richtung «The platform checks my service» ist weg, darunter der eine Satz.
  assert.deepEqual(v.kinds(), []);
  assert.deepEqual([v.hub().hidden, v.hub().style.display, v.dir(), v.note()], [true, "none", "mine", [TEAM_FORM]]);
  v.add();
  assert.deepEqual([v.dlg.open, v.dir(), v.dlg.querySelector("#svc-kind-field").hidden, v.note()], [true, "mine", true, [TEAM_FORM]]);
  v.dlg.querySelector("#svc-name").value = "nachtlauf"; v.dlg.querySelector("[data-act='svc-save']").click(); await v.p.settle();
  assert.deepEqual(sent.map((b) => [b.name, b.check]), [["nachtlauf", "webhook:"]]);
  assert.match(v.p.text(), /The secret address for «nachtlauf»/);
  // Die Liste: der Eintrag von früher zeigt den Satz statt eines Ergebnisses und hat keinen «check now»; das Lebenszeichen ist, wie es war.
  const rows = v.p.all((n) => n.tag === "tr" && n.querySelector(".svc__n")).map((tr) => [tr.querySelector(".svc__n").textContent, tr.querySelector(".svc__s").textContent, tr.querySelectorAll("button").map((b) => b.textContent)]);
  assert.deepEqual(rows, [["von früherhttps://dienst.example.org", TEAM_ROW, ["remove"]], ["sicherung", "heartbeat 12 min agolast 2026-12-27 08:00", ["new address", "remove"]]]);
  assert.doesNotMatch(v.p.text(), /checked 2026-12-20|200 · 12 ms/);
  // Die Erklärung hinter dem (i) sagt es auch, und nennt die Schritte zur Wahl der Richtung nicht.
  const info = v.p.body.querySelector(".svc__infodlg").textContent;
  assert.ok(info.includes(TEAM_INFO)); assert.doesNotMatch(info, /Choose the direction|If the platform checks it/); assert.match(info, /If it reports to the platform:/);
});

test("seite: dem team, und jedem konto, dem die antwort es nennt, steht jede art zur wahl", async () => {
  // Team: alle vier Arten, die Richtung, kein Satz; der Eintrag zeigt sein Ergebnis und «check now».
  let v = await open({ items: [item({})], team: true, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], outbound: true, ...LISTS });
  assert.deepEqual(v.p.errors, []);
  assert.deepEqual([v.kinds(), v.hub().hidden, v.dir(), v.note()], [["url", "mcp", "tcp", "tls"], false, "hub", []]);
  v.add(); assert.deepEqual([v.dlg.open, v.dir(), v.dlg.querySelector("#svc-kind-field").hidden, v.dlg.querySelector("#svc-kind").value], [true, "hub", false, "url"]);
  assert.match(v.p.text(), /200 · 12 mschecked 2026-12-20 10:00/); assert.equal(v.p.withText(/^check now$/, "button").length, 1);
  const info = v.p.body.querySelector(".svc__infodlg").textContent;
  assert.ok(!info.includes(TEAM_INFO)); assert.match(info, /Choose the direction/);
  // Nennt die Antwort nur einen Teil der Arten, steht nur dieser Teil zur Wahl.
  v = await open({ items: [], team: false, machine: null, kinds: ["tls", "url", "webhook"], outbound: true, ...LISTS });
  assert.deepEqual([v.kinds(), v.hub().hidden, v.note()], [["url", "tls"], false, []]);
  // Eine Antwort ohne das Feld outbound (die Seite trifft einen älteren Dienst): wie bisher alles.
  v = await open({ items: [item({ paused: undefined })], team: false, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], ...LISTS });
  assert.deepEqual([v.kinds(), v.hub().hidden, v.note()], [["url", "mcp", "tcp", "tls"], false, []]); assert.equal(v.p.withText(/^check now$/, "button").length, 1);
});

// T9c, 2026-12-28: Gruppe und Ort standen da, wie sie gespeichert sind («Jobs», «oneshot», «cloudflared»), auch auf einer deutschen Seite, und das
// Formular bot jedem Konto Orte aus der Technik an. Gespeichert bleiben die Werte; gezeigt werden Worte.
test("seite: gruppe und ort stehen in worten da, ein gewöhnliches konto wählt zwischen drei orten, gespeichert werden die alten werte", async () => {
  const options = (v, id) => v.dlg.querySelectorAll(id + " option").map((o) => [o.value || o.getAttribute("value"), o.textContent]), sent = [];
  let v = await open({ items: [item({ id: 1, name: "a", group: "Jobs", place: "LAN" }), item({ id: 2, name: "b", group: "LAN and tailnet", place: "cloud" }), item({ id: 3, name: "c", place: "tailnet" })], team: false, machine: null, kinds: ["webhook"], outbound: false, ...LISTS }, sent);
  assert.deepEqual(v.p.errors, []);
  assert.deepEqual(options(v, "#svc-group"), [["Public", "Public"], ["LAN and tailnet", "Internal network"], ["Data", "Data"], ["Jobs", "Scheduled jobs"]]);
  assert.deepEqual(options(v, "#svc-where"), [["on site", "on site"], ["cloud", "in the cloud"], ["LAN", "in the local network"]]);
  assert.deepEqual(v.p.all((n) => n.className === "grp__n").map((n) => n.textContent), ["Scheduled jobs", "Internal network", "Public"]);
  assert.deepEqual(v.p.all((n) => n.tag === "tr" && n.querySelector(".svc__n")).map((tr) => tr.querySelectorAll(".svc__p")[0].textContent), ["in the local network", "in the cloud", "tailnet"]);
  v.add(); v.dlg.querySelector("#svc-name").value = "nachtlauf"; v.dlg.querySelector("#svc-group").value = "Jobs"; v.dlg.querySelector("[data-act='svc-save']").click(); await v.p.settle();
  assert.deepEqual(sent.map((b) => [b.group, b.place]), [["Jobs", "on site"]]);
  // Das Team sieht alle acht, der erste ist wie bisher der Tunnel.
  v = await open({ items: [], team: true, machine: null, kinds: ["url", "webhook"], outbound: true, ...LISTS });
  assert.deepEqual(options(v, "#svc-where").map((o) => o[0]), LISTS.places); assert.deepEqual(options(v, "#svc-where")[0], ["via tunnel", "through a tunnel"]);
  // Auf einer deutschen Seite deutsch, auch die Überschrift der Gruppe und die Zelle.
  v = await open({ items: [item({ group: "Jobs", place: "on site" })], team: false, machine: null, kinds: ["webhook"], outbound: false, ...LISTS }, [], { "services.group.jobs": "Geplante Läufe", "services.place.onSite": "vor Ort" });
  assert.deepEqual([v.p.all((n) => n.className === "grp__n")[0].textContent, v.p.all((n) => n.className === "svc__p")[0].textContent, options(v, "#svc-where")[0]], ["Geplante Läufe", "vor Ort", ["on site", "vor Ort"]]);
});
test("dienst: ohne ort gilt für ein gewöhnliches konto «on site», für das team der tunnel; jeder ort aus der liste bleibt erlaubt", async () => {
  let s = null;
  try {
    s = await api({ prepare: ({ account }) => ({ user: account("nutzerin@example.org"), owner: account("eigentum@example.org", "owner") }) });
    const add = async (who, more) => (await s.call(who, "POST", "/api/me/services", { name: "nachtlauf", check: "webhook:", ...more })).j.item.place;
    assert.deepEqual([await add(s.user), await add(s.user, { place: "irgendwo" }), await add(s.user, { place: "oneshot" }), await add(s.owner)], ["on site", "on site", "oneshot", "via tunnel"]);
  } finally { if (s) await s.stop(); }
});

test("seite: ohne konto sagt die erklärung, wem prüfungen vom server aus offenstehen", async () => {
  const v = await open(null);
  assert.deepEqual(v.p.errors, []); assert.deepEqual(v.p.calls, []);
  assert.ok(v.p.text().includes(TEAM_INFO)); assert.match(v.p.text(), /Choose the direction/);
});

// Dritte Runde (S12): die Seite sagte an drei Stellen «only you» («…only name, category and result are shown, and
// only to you», «Only you. Addresses stay on the server…», «…only you see this list»). Das stimmt nicht: das Team
// (Eigentümer und Prüfende) liest über GET /api/services die Einträge aller Konten, mit der vollen Adresse, zu der
// eine Prüfung geht. Dieser Test hält beides zusammen fest: was der Dienst dem Team herausgibt, und den Satz der Seite
// dazu. Ändert sich das eine, muss das andere mit.
const WHO = "You and the platform's team see this list; the team can also see the full address.";
test("seite und dienst: wer die liste eines kontos sieht, sagt die seite so, wie der dienst es hält", async () => {
  const FULL = "https://dienst.example.org/geheim/pfad?schluessel=1";
  let s = null;
  try {
    s = await api({ prepare: ({ account, service }) => { const user = account("nutzerin@example.org"), other = account("andere@example.org"), reviewer = account("pruefung@example.org", "reviewer"), owner = account("eigentum@example.org", "owner");
      service(user, "url", FULL, { name: "meiner" }); return { user, other, reviewer, owner }; } });
    // Dem Konto selbst zeigt die Liste, wohin die Adresse führt, nicht ihren Pfad.
    const own = await s.call(s.user, "GET", "/api/me/services");
    assert.equal(own.j.items[0].target_hint, "https://dienst.example.org"); assert.doesNotMatch(JSON.stringify(own.j), /geheim|schluessel/);
    // Das Team sieht den Eintrag mit Konto und voller Adresse; kein anderes Konto und niemand ohne Konto sieht ihn.
    for (const member of [s.reviewer, s.owner]) {
      const team = await s.call(member, "GET", "/api/services");
      assert.deepEqual([team.s, team.j.items.map((i) => [i.name, i.target, i.actor_email])], [200, [["meiner", FULL, "nutzerin@example.org"]]]);
    }
    assert.deepEqual([(await s.call(s.other, "GET", "/api/services")).s, (await s.call(null, "GET", "/api/services")).s, (await s.call(null, "GET", "/api/me/services")).s], [403, 401, 401]);
    assert.deepEqual((await s.call(s.other, "GET", "/api/me/services")).j.items, []);
  } finally { if (s) await s.stop(); }
  // Die Seite sagt genau das: im Formular unter dem Adressfeld (in services.html und, sobald das Skript läuft, aus dem Skript) ...
  const help = `The address the platform should open, https://… It expects an answer below 400. ${WHO} Leave passwords and keys out of it.`;
  assert.ok(HTML.includes(`<span class="help" id="svc-target-help" data-i18n="page.services.theAddressTheHub">${help}</span>`), "der Satz unter dem Adressfeld steht nicht in services.html");
  assert.equal(JSON.parse(readFileSync(join(ROOT, "assets", "i18n", "en.json"), "utf8"))["page.services.theAddressTheHub"].text, help);
  let v = await open({ items: [item({})], team: false, machine: null, kinds: ["url", "mcp", "tcp", "tls", "webhook"], outbound: true, ...LISTS });
  v.add(); assert.equal(v.dlg.querySelector("#svc-target-help").textContent, help);
  // ... unter der Liste, und in der Erklärung hinter dem (i).
  assert.ok(v.p.text().includes("Checked from the platform's server on the interval you set; heartbeats count when they arrive. " + WHO));
  assert.ok(v.p.body.querySelector(".svc__infodlg").textContent.includes("You and the platform's team. Your list shows name, category and result; the team can also see the full address a check goes to."));
  // Ein Konto ohne Prüfungen vom Server aus, und ein Besuch ohne Konto.
  v = await open({ items: [item({ kind: "webhook", target_hint: null })], team: false, machine: null, kinds: ["webhook"], outbound: false, ...LISTS });
  assert.ok(v.p.text().includes("Heartbeats count when they arrive. You and the platform's team see this list; the team can also see the full address of an entry."));
  assert.ok((await open(null)).p.text().includes("The account that made the list, and the platform's team. Sign in or register to keep one."));
  // Und nirgends mehr das Alte.
  for (const [name, text] of [["services.html", HTML], ["assets/services-ui.js", readFileSync(join(ROOT, "assets", "services-ui.js"), "utf8").replace(/\/\/[^\n]*/g, "")]])
    assert.doesNotMatch(text, /only you\b|only to you|Only the account that made the list\.|stays? on the server/i, name);
});

// T9 (2026-12-28): der Stand kommt als Text für Programme und als Satz für Menschen; auf einer deutschen Seite steht der deutsche da.
test("seite: der stand eines dienstes steht in der sprache der seite; was nur aus zahlen besteht, bleibt", async () => {
  const words = { "msg.state.late": "verspätet: {beat}", "msg.state.beat": "Lebenszeichen vor {ago}", "msg.ago.hours": "{n} Std." };
  const late = { key: "msg.state.late", text: "late: {beat}", vars: { beat: { key: "msg.state.beat", text: "heartbeat {ago} ago", vars: { ago: { key: "msg.ago.hours", text: "{n} h", vars: { n: 3 } } } } } };
  const answer = { items: [item({ kind: "webhook", state: "warn", status: "late: heartbeat 3 h ago", say: late, beat: "2026-12-20T10:00:00.000Z" }), item({ id: 2, status: "200 · 12 ms" })], team: true, machine: null, kinds: ["url", "webhook"], outbound: true, ...LISTS };
  const states = (v) => v.p.all((n) => n.className.startsWith("svc__s")).map((n) => n.children[0].textContent);
  assert.deepEqual(states(await open(answer, [], words)), ["verspätet: Lebenszeichen vor 3 Std.", "200 · 12 ms"]);
  assert.deepEqual(states(await open(answer)), ["late: heartbeat 3 h ago", "200 · 12 ms"]);
});
