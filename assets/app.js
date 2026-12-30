/* entrosana.app — die Arbeitsfläche.
 *
 * Alles liegt auf diesem Gerät, in localStorage. Es gibt keine Konten und keinen
 * Server, der schreiben könnte: serve.mjs lässt nur GET und HEAD zu, und die
 * Inhaltssicherheitsregel setzt form-action 'none' (handoff-design.md §6, §10).
 * Die Siegel sind echt, sie kommen aus crypto.subtle und nicht aus einer Attrappe.
 * Texte über I18N.t (i18n, 2026-12-01); die Zeilen der Kette bleiben englisch, sie sind gesiegelte Daten.
 */
(function () {
  "use strict";
  var I = window.I18N;

  var KEY = "entrosana-app:v1";
  var seeds = window.__seeds || {};

  // ---------------------------------------------------------------- Speicher
  // Spur ohne Anmeldung (Eigentümer 2026-10-31, «when you reload its gone, if not logged in»):
  // die Zeilen leben nur im Speicher dieser Seite. Was früher schon gespeichert wurde, bleibt
  // unangetastet in localStorage liegen und erscheint wieder, sobald man angemeldet ist.
  function signedIn() {
    try { var t = JSON.parse(localStorage.getItem("entrosana-app:token") || "null"); return !!(t && t.expires > new Date().toISOString()); }
    catch (e) { return false; }
  }
  var KEEP = signedIn();
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }   // Speicher gesperrt: dann eben nur diese Sitzung
  function load() {
    var s = read() || { created: null, projects: {}, records: [] };
    if (!KEEP) s.records = [];
    return s;
  }
  // Ohne Anmeldung bleibt die gespeicherte Spur, wie sie jetzt daliegt (T24, 2026-12-27). Vorher merkte sich die Seite beim Laden, was da lag, und
  // schrieb es mit dem nächsten Schritt zurück: eine inzwischen gelöschte Spur war wieder da.
  var refused = false;   // der Browser nahm das letzte Mal nichts an (voll): nur dann weiss diese Seite mehr als er
  var stored = !!read();   // lag oder liegt hier etwas von ihr?
  function save(s) {
    var out = KEEP ? s : Object.assign({}, s, { records: (read() || {}).records || [] });
    try { localStorage.setItem(KEY, JSON.stringify(out)); refused = false; stored = true; } catch (e) { refused = true; }
  }
  var state = load();
  // Bevor diese Seite schreibt, gilt, was gespeichert ist, auch wenn dort nichts mehr liegt (T24): ein anderer Reiter hat Zeilen oder eine Checkliste dazugelegt,
  // oder der Browser wurde geleert. Vorher schrieb ein Reiter, der noch offen war, die gelöschte Spur mit seiner nächsten Zeile zurück.
  // Die Checklisten bleiben dieselben Objekte: submit.js hält eine davon fest. Ist inzwischen niemand mehr angemeldet, speichert auch diese Seite keine Zeile mehr;
  // hat sich in einem anderen Reiter wieder jemand angemeldet, speichert sie von da an wieder (2026-12-28: vorher nie mehr, bis sie neu lud).
  // Liegt nichts mehr da, wo etwas lag, ist der Browser geleert, auch wenn er voll war.
  function sync() {
    var now = read(), had = KEEP; if (refused && (now || !stored)) return;
    stored = !!now; now = now || {}; KEEP = signedIn(); var files = now.projects || {};
    if (had || KEEP) state.records = now.records || [];
    Object.keys(state.projects).forEach(function (id) { if (!files[id]) delete state.projects[id]; });
    Object.keys(files).forEach(function (id) { if (!state.projects[id]) state.projects[id] = files[id]; });
  }
  // «Sign out and clear this browser» (T24): alles, was die Plattform hier abgelegt hat. Unter dieser Adresse liegt nur Eigenes, darum clear() und
  // keine Liste von Schlüsseln, in der der nächste neue fehlte. Auch diese Seite vergisst, was sie im Speicher hält; die anderen offenen lädt theme.js neu.
  // Liegen bleibt die Zeit der Leerung und sonst nichts: an ihr erkennt theme.js Seiten von vorher, die mit «Zurück» wiederkommen (2026-12-28).
  function clear() {
    KEEP = false; state = { created: null, projects: {}, records: [] };
    try { localStorage.clear(); localStorage.setItem("entrosana-cleared", new Date().toISOString()); } catch (e) { /* gesperrt: dann liegt dort auch nichts */ }
    paintRail(); if (window.__rail) window.__rail();
  }

  // ---------------------------------------------------------------- Aufgaben
  // Volle Struktur nach dem Vorbild von Todoist: Abschnitt, Unteraufgabe,
  // Termin mit Wiederholung, Rang und Kürzel. Bestehende Dateien wandern still
  // mit, ein fehlendes Feld bekommt seinen Vorgabewert.
  // Feldnamen wie in der Todoist-Schnittstelle v1: content, description,
  // priority, due, labels, parent_id, section_id, child_order, checked,
  // added_at, completed_at. Zwei Zählweisen, die man leicht verwechselt: gespeichert
  // ist der Rang wie in der Schnittstelle (1 der niedrigste, 4 der höchste), ausgegeben
  // wird er wie in der Oberfläche (p1 der höchste), siehe uiPrio().
  // Das Brett, das diese Dateien zeichnete, steht seit dem 2026-12-27 nicht mehr hier:
  // seit dem 2026-09-08 hatte keine Seite mehr ein #project-view. /project zeichnet
  // project.js; es übernimmt eine Datei von hier, wenn man sie dort öffnet.
  function normTask(s, i) {
    return {
      id: s.id || ("t" + i),
      content: s.content != null ? s.content : (s.t || ""),
      description: s.description != null ? s.description : (s.n || ""),
      priority: s.priority || (s.prio ? 5 - s.prio : 1),
      due: s.due || null,                 // {date, string, is_recurring, lang, timezone}
      labels: s.labels || [],
      parent_id: s.parent_id || s.parent || null,
      section_id: s.section_id || s.section || null,
      child_order: (s.child_order != null ? s.child_order : (s.order != null ? s.order : i)),
      checked: s.checked != null ? !!s.checked : !!s.done,
      added_at: s.added_at || new Date().toISOString(),
      completed_at: s.completed_at || s.at || null,
      instructions: s.instructions || "", // ausführliche Anleitung, nur im Fenster
      note: s.note || ""                  // eigen: die Entscheidung hinter dem Schritt
    };
  }
  function uiPrio(t) { return 5 - (t.priority || 1); }   // Schnittstelle -> Oberfläche

  (function migrate() {
    var touched = false;
    Object.keys(state.projects).forEach(function (k) {
      var p = state.projects[k];
      if (!p.sections) { p.sections = []; touched = true; }
      p.steps = p.steps.map(function (s, i) {
        if (s.content === undefined) touched = true;
        return normTask(s, i);
      });
    });
    if (touched) save(state);
  })();

  // ---------------------------------------------------------------- Siegel
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }
  // Ausserhalb eines sicheren Kontexts (HTTPS oder localhost) gibt es kein
  // crypto.subtle. Dann null statt Leerstring: ein Leerstring sähe aus wie ein
  // Siegel, und die Kette würde sich gegen lauter leere Siegel "bestätigen".
  function sealable() { return !!(window.crypto && window.crypto.subtle); }
  function sha256(text) {
    if (!sealable()) return Promise.resolve(null);
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(hex);
  }

  // Jede Zeile wird gegen die vorherige gesiegelt. Genau das macht die Kette prüfbar.
  function payload(r) { return [r.t, r.kind, r.project || "", r.text].join("|"); }
  /* Zeilen entstehen nacheinander und hängen am Stand, der gespeichert ist (2026-12-27, sync oben). Vorher rechneten zwei Schritte
     im selben Augenblick mit derselben Vorzeile, die Kette brach, und ein zweiter Reiter schrieb die Zeilen des ersten weg.
     Das Siegel braucht einen Augenblick; hat in ihm ein anderer Reiter geschrieben oder den Browser geleert (T24), wird neu angehängt. */
  var line = Promise.resolve();
  function record(kind, text, project) {
    return (line = line.then(function () { return append(kind, text, project); }));
  }
  function last() { return state.records.length ? state.records[state.records.length - 1].h : ""; }
  function append(kind, text, project) {
    var prev = last();
    var r = { t: new Date().toISOString(), kind: kind, text: text, project: project || null };
    return sha256(prev + "|" + payload(r)).then(function (h) {
      if (h == null) {
        // Ohne Siegel keine Zeile: eine ungesiegelte Zeile wäre eine Attrappe.
        // Die Handlung selbst bleibt erlaubt, aber sie wird laut angesagt.
        say(I.t("app.seal.impossible", "No seal possible here (needs HTTPS) — this action left no record."), "warn");
        return null;
      }
      sync(); if (last() !== prev) return append(kind, text, project);
      r.h = h;
      state.records.push(r);
      save(state);
      return r;
    });
  }
  // true: jede Zeile passt. false: ein Bruch. null: hier nicht prüfbar.
  function verifyChain() {
    if (!sealable()) return Promise.resolve(null);
    var prev = "";
    var chain = Promise.resolve(true);
    state.records.forEach(function (r) {
      chain = chain.then(function (ok) {
        if (!ok) return false;
        return sha256(prev + "|" + payload(r)).then(function (h) {
          prev = r.h;
          return h === r.h;
        });
      });
    });
    return chain;
  }

  // ---------------------------------------------------------------- Projekte
  function openProject(seedId) {
    sync();
    if (state.projects[seedId]) return Promise.resolve(state.projects[seedId]);
    var seed = seeds[seedId];
    if (!seed) return Promise.resolve(null);
    var p = {
      id: seedId, seed: seedId, title: seed.title,
      opened: new Date().toISOString(),
      view_style: "list", sort: "manual", show_completed: true,
      sections: [],
      steps: seed.steps.map(function (s, i) { return normTask({ content: s.t, description: s.n }, i); })
    };
    p.sum = sum(p); turn(p); state.projects[seedId] = p;
    if (!state.created) state.created = p.opened;
    save(state);
    return record("open", I.t("app.line.opened", "Project opened from the checklist «{title}»", { title: seed.title }), seedId).then(function () { return p; });
  }
  function isActiveProject(p) {
    if (!p) return false;
    if (p.is_archived || p.archived || p.is_deleted || p.deleted) return false;
    if (p.status === "archived" || p.status === "deleted") return false;
    return true;
  }
  // Workspace counter + resume card — MUST match the rail "Projects" list
  // (rail-projects.js → entrosana-todo-demo:v3). Never fall back to hub seed
  // projects (entrosana-app:v1): those made the page say "4 projects open"
  // while the rail correctly showed "none yet".
  function isDone(t) { return !!t.checked || t.section_id === "done" || t.status === "done"; }   // eine Karte des Bretts
  function activeProjects() {
    try {
      var board = JSON.parse(localStorage.getItem("entrosana-todo-demo:v3") || "null");
      if (!board || !board.projects) return [];
      return Object.keys(board.projects).filter(function (id) {
        return isActiveProject(board.projects[id]);
      }).map(function (id) {
        var p = board.projects[id];
        var tasks = p.tasks || [];
        return {
          // unberührter Vorschlag des Hubs: alle Schritte noch in «Pending», keiner abgehakt
          fresh: PROPOSED.indexOf(id) >= 0 && tasks.every(function (t) { return !t.checked && (t.section_id || "pending") === "pending"; }),
          id: id,
          seed: id,
          title: p.name || I.t("app.project.untitled", "Untitled"),
          opened: p.updated_at || p.updated || p.created_at || p.opened || "",
          board: true,
          steps: tasks.map(function (t) { return { content: t.content || "", checked: isDone(t) }; })
        };
      });
    } catch (e) {
      return [];
    }
  }
  function progress(p) {
    var steps = p.steps || [];
    var done = steps.filter(function (s) { return s.checked; }).length;
    return { done: done, total: steps.length };
  }

  // ---------------------------------------------------------------- Werkzeug
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function hhmm(iso) {
    var d = new Date(iso);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }
  function isToday(iso) {
    var d = new Date(iso), n = new Date();
    return d.toDateString() === n.toDateString();
  }
  function ring(done, total) {
    var r = 21.5, c = 2 * Math.PI * r, off = total ? c * (1 - done / total) : c;
    return '<div class="ring"><svg width="50" height="50" viewBox="0 0 50 50">' +
      '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="var(--line)" stroke-width="3.5"/>' +
      '<circle cx="25" cy="25" r="' + r + '" fill="none" stroke="var(--verify)" stroke-width="3.5" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) +
      '" stroke-linecap="round"/></svg><span>' + done + "/" + total + "</span></div>";
  }
  function download(name, text) {
    try {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      return true;
    } catch (e) { return false; }
  }
  function say(msg, kind) {
    var bar = sayBar();
    bar.className = "saybar note note--" + (kind || "idle");
    bar.textContent = msg;
    clearTimeout(bar._t);
    bar._t = setTimeout(function () { bar.className = "saybar"; bar.textContent = ""; }, 4000);
  }
  // Die Zeile steht leer und unsichtbar da, seit die Seite geladen ist: ein Vorleseprogramm sagt nur an, was in einem
  // Bereich mit role="status" neu ist, nicht einen Bereich, der eben erst entstand (2026-12-27, Durchsicht der Leiste).
  function sayBar() {
    var n = document.getElementById("say");
    if (!n) { n = el("div", "saybar"); n.id = "say"; n.setAttribute("role", "status"); document.body.appendChild(n); }
    return n;
  }
  sayBar();

  // ---------------------------------------------------------------- Leiste
  function paintRail() {
    var rc = document.getElementById("rec-count");
    if (rc) rc.textContent = state.records.length || "";
    var rt = document.getElementById("rec-today");
    if (rt) rt.textContent = state.records.filter(function (r) { return isToday(r.t); }).length || "";
    var sc = document.getElementById("svc-count");
    if (sc) { try { var stk = JSON.parse(localStorage.getItem("entrosana-app:token") || "null"), own = Number(localStorage.getItem("entrosana-svc-own:v1") || 0) || 0;
      var mach = Number(localStorage.getItem("entrosana-svc-machine:v1") || 0) || 0;   // nur beim Eigentümer je > 0
      sc.textContent = (stk && stk.expires > new Date().toISOString() ? own + mach : 0) || ""; } catch (e) { sc.textContent = ""; } }
  }

  // ---------------------------------------------------------------- Ansichten
  // Erstes Projekt (2026-09-09): ein leerer Arbeitsplatz zeigt nichts, womit man anfangen könnte.
  // Beim ersten Besuch ohne Projekte auf dem Gerät legt der Hub «Contribute a module» aus der
  // Checkliste contribute/003 in den Board-Speicher, ohne Kettenzeile: das Gerät hat noch nichts getan.
  // Die vorgeschlagenen Projekte (2026-09-10): drei Vorhaben des Hubs, jedem Brett einmal angelegt.
  // Der frühere Startvorschlag «Contribute a module» geht, wenn er unberührt ist.
  var PROPOSED = ["hub/004", "hub/005", "hub/006"], PROPOSED_FLAG = "entrosana-proposed:v2", OLD_STARTER = "contribute/003";
  function projectFromSeed(id, seed) {
    var now = new Date().toISOString(), stamp = Date.now().toString(36) + id.replace(/\W/g, "");
    var p = { id: id, name: seed.title, seed: id, created_at: now, updated_at: now, sort: "manual", view: "board", showDone: true,
      tasks: seed.steps.map(function (s, i) { return { id: "t" + stamp + i, content: s.t || "", description: s.n || "", instructions: s.i || "", priority: 1, section_id: "pending", parent_id: null, order: i, labels: [], due: null, checked: false, completed_at: null }; }) };
    p.sum = sum(p); turn(p); return p;
  }
  // Was die Plattform in eine Checkliste schrieb, steht in der Sprache der Seite und im heutigen Wortlaut. Gespeichert ist ihr Text, wie er beim Anlegen war: wer die
  // Plattform zuerst auf Englisch sah und dann DE drückte, hatte auf einer deutschen Seite drei englische Checklisten (2026-12-28).
  // Hat noch niemand etwas an ihr getan, ist sie als Ganzes die von heute, auch mit dem Schritt, den das Team seither dazulegte oder wegnahm (turn).
  // Arbeitet jemand mit ihr, geht es Text um Text (byText, 2026-12-29): was noch Zeichen für Zeichen von uns ist, folgt; was jemand geschrieben oder geändert hat, bleibt.
  // Häkchen, Spalten, Reihenfolge, Termine und eigene Karten fasst das nicht an, und keine Karte kommt dazu oder fällt weg. Vorher blieb eine solche Checkliste ganz
  // in der Sprache, in der sie beim ersten Häkchen stand.
  // Gilt für das Brett (name, tasks) und für die Kopie von openProject (title, steps). An der Checkliste stehen dafür zwei Angaben. Beide sind nur aus unseren eigenen
  // Texten gerechnet und sagen nichts über die Person:
  // sum   das Kürzel aller ihrer Texte, wie die Plattform sie zuletzt hineinschrieb. Stimmt es noch, hat niemand ein Wort geändert, gleich was das Team seither an der
  //       Vorlage tat: einen Schritt anders gesagt, eine Übersetzung erneuert, einen Schritt dazugelegt oder weggenommen.
  // ours  dasselbe für jeden Text: zu seinem Kürzel das des Englischen, zu dem er gehört. Ein umgeschriebener Schritt steht nicht darin, auch wenn er wörtlich wie
  //       unserer in der anderen Sprache heisst (zweite Durchsicht, 2026-12-28).
  var CARD = [["content", "t"], ["description", "n"], ["instructions", "i"]];   // Feld der Karte, Feld der Vorlage
  function sum(p) {
    return I.hash(JSON.stringify([p.tasks ? p.name : p.title].concat((p.tasks || p.steps).map(function (x) { return CARD.map(function (c) { return x[c[0]] || ""; }); }))));
  }
  // Frühere Wortlaute der Plattform; je Paar das Kürzel des Textes und das des Englischen, zu dem er gehört. WAS: englische Texte, die seit August an diesen Stellen standen.
  // SIE: die deutschen, wie sie am 2026-12-28 einen Tag lang mit «Sie» dastanden; das Wörterbuch von damals kennt der Browser nur, bis er das neue holt, und das kann auf
  // einer Seite ohne Checklisten sein. Der Test nennt alle im Wortlaut. Gebraucht werden sie, wo ours noch fehlt, also an Checklisten, die seit dem 2026-12-29 auf keiner Seite
  // mehr waren: ändert sich ein Text, der damals schon so dastand, gehört sein alter Wortlaut hierher.
  // Die je zwei letzten änderten sich, als Spanisch dazukam (Stand der Sprachen, Telefonnummer), einen Tag nach ours: da hatte es noch kaum ein Browser. Die neun davor in SIE
  // hatten bis zum 2026-12-30 einen Strichpunkt zwischen zwei Sätzen.
  function pairs(text) { var m = {}; text.split(" ").forEach(function (x) { m[x.slice(0, 8)] = x.slice(8); }); return m; }
  var WAS = pairs("dac59de96f65c0e3 b2f9662b314936f1 57b64afeba39d787 d308ec15651ea060 c40bf48b706b701d 4b78d851661e2cbb 3b258a55661e2cbb a475773fad2b82e1 " +
                    "e999b71d810b2346 57866857516c7bd9 fb09995b9b3071f6 a33acbe362730814 949ab84a55093b7d df749973466e181e fde3e83ba96b4446 bbe43575a96b4446 " +
                    "54f44579a96b4446 0b10fc2010bd4d55 3817c7bb20ad1be8 7845d2f520b3ddf1 526c752e313c8d97 65c68c60b5677cee fc6d54a5343bc6f6 be858ea124f3b139 " +
                    "e293d7d624f3b139 d45425128a097110 1b69341a54402118 c951739254402118 be5aa8a954402118 bca7698254402118 3436848e655572b1 0ee33e53221f1399 " +
                    "ed25cd606f65c0e3 95bceb82cba9d3c6");
  var SIE = pairs("fa833f29b23afbab c8b48b91314936f1 bf9feeeb651ea060 f7a845f4c9900acb c9fb0875ad2b82e1 b701c5e7516c7bd9 598efb409b3071f6 389327e4c5b7c49f " +
                    "cd5a0f46c837b816 5cb6c3adb8e9f001 5fa146f9f61ef3df 203ee67a62730814 67e40a9ba96b4446 cd08becb10bd4d55 317e3d2420ad1be8 245bc39ddff2c38a " +
                    "8506e60c313c8d97 08b6ac841d99c930 4270d3992856faec 7ddaa398d589ef2c f2248df986b45403 04c56d17b684aac5 810add49e62a8782 81a3ddb84393019f " +
                    "f3fe52cf8a5fcc40 85b84bd347c9a33a 19093689cba9d3c6 2abc571cc26fbe0e 28d3991924f3b139 c1e2871fe8159b2c " +
                    "342178e0888b841e 3bb181ef8a097110 aa59d21b7ce49295 c9953da25dd38c7f a9afa52efaf33686 ee96986454402118 5fb357b8655572b1 " +
                    "360d0234c830d8d0 dcb9d70adecab6be a431f482d7fb93f4 5f23b8c1040cd148 2a0c0d2c221f1399 5edb6276b0c53ba3 " +
                    "12337c3c6f65c0e3 20a89475314936f1 004cd94030f42ef8 f97c5261a96b4446 be231c5c20ad1be8 9154fb6920b3ddf1 64f5a1e34393019f c166c9bcc26fbe0e aa332a5f54402118 " +
                    "1d89a3166f65c0e3 ecc177eecba9d3c6");
  // MANY: so viele Schritte hatte jede Checkliste, solange die Plattform noch kein Kürzel dazuschrieb (vom 2026-08-02 bis zum 2026-12-28). Hat ihre Vorlage heute eine
  // andere Zahl, lässt sich an einer Liste aus dieser Zeit nicht mehr sagen, ob jemand einen Schritt gelöscht hat: wer damals den letzten löschte, bekam ihn zurück,
  // sobald das Team einen anderen wegnahm, denn beide hatten wieder gleich viele (Leser zu Fassung 2a, N1). Diese Zahlen ändern sich nie mehr.
  var MANY = { "hub/004": 7, "hub/005": 8, "hub/006": 6, "tools/000": 7, "tools/001": 6, "tools/002": 6, "modules/000": 7, "modules/002": 6 };
  var books = null;   // die gemerkten Wörterbücher; gelesen erst, wenn es darauf ankommt, und jedes Mal neu: ein zweiter Reiter holt eines dazu
  function known() {
    return (books = books || I.known.filter(function (l) { return l !== "en"; }).map(function (l) {
      try { return JSON.parse(localStorage.getItem("entrosana-app:i18n:" + l)).d || {}; } catch (e) { return {}; }
    }));
  }
  // Die Stellen der Vorlage: zuerst ihr Titel, dann je Schritt t, n und i. now: was auf dieser Seite dasteht; en: das Englische darunter; src: dessen Kürzel, wie im Wörterbuch.
  function places(p, seed) {
    var key = "seed." + p.seed.replace(/\//g, ".");
    return [seed].concat(seed.steps).map(function (s, i) {
      var at = {};
      (i ? ["t", "n", "i"] : ["title"]).forEach(function (g) {
        var en = (s.__en && s.__en[g]) || s[g] || "";
        at[g] = { key: key + (i ? ".steps." + (i - 1) : "") + "." + g, now: s[g] || "", en: en, src: I.hash(en.replace(/\s+/g, " ").trim()) };
      });
      return at;
    });
  }
  // Was ein Wörterbuch zu einer Stelle sagt, und ob das fehlt oder zu einem früheren Englisch gehört: dann steht auf Seiten dieser Sprache das Englische.
  function said(d, a) { var v = d[a.key]; return v && typeof v === "object" ? v : { text: v }; }
  function behind(v, a) { return !v.text || !!(v.src && v.src !== a.src); }
  // Alle Texte einer Checkliste, die leeren nicht: x und f sagen, wo er steht, g, welcher Art er ist (title, t, n, i), h ist sein Kürzel.
  function words(p) {
    var out = [];
    function add(x, f, g) { if (x[f]) out.push({ x: x, f: f, g: g, h: I.hash(x[f]) }); }
    add(p, p.tasks ? "name" : "title", "title");
    (p.tasks || p.steps).forEach(function (x) { CARD.forEach(function (c) { add(x, c[0], c[1]); }); });
    return out;
  }
  // Eine Checkliste ohne beide Angaben: ist sie noch ganz von uns? Dann steht jeder Text an seiner Stelle, und alle in einer Sprache.
  function allOurs(p, at, list, title, full) {
    if (list.length !== at.length - 1 || (MANY[p.seed] && MANY[p.seed] !== list.length && (p.created_at || p.opened || "") < "2026-12-29")) return false;
    var all = [[p[title] || "", at[0].title]];
    list.forEach(function (x, i) { CARD.forEach(function (c) { if (c[1] !== "i" || full) all.push([x[c[0]] || "", at[i + 1][c[1]]]); }); });
    // src ist das Kürzel des Englischen, aus dem eine Übersetzung entstand: ist sie überholt, das frühere.
    function english(w) { var h = I.hash(w[0]); return w[0] === w[1].en || !!WAS[h] || known().some(function (d) { return said(d, w[1]).src === h; }); }
    return all.every(function (w) { return w[0] === w[1].now; }) || all.every(english) || known().some(function (d) {
      return all.every(function (w) { var v = said(d, w[1]); return v.text === w[0] || (behind(v, w[1]) && english(w)) || (!!v.text && SIE[I.hash(w[0])] === w[1].src); });
    });
  }
  // Was die Plattform in einer Sprache sagt, in der Form von ours. Ohne d: auf dieser Seite. {}: auf Englisch. Sonst mit einem gemerkten Wörterbuch.
  function says(at, d) {
    var en = d && !Object.keys(d).length, m = Object.assign({}, en ? WAS : d && SIE);
    at.forEach(function (s) {
      Object.keys(s).forEach(function (g) {
        var a = s[g], v = d ? said(d, a) : { text: a.now };
        if (v.text) m[I.hash(v.text)] = v.src || a.src;
        if (a.en && behind(v, a)) m[I.hash(a.en)] = a.src;
        // Ein früheres Englisch, dessen Übersetzung der Browser sich noch merkt: sein Kürzel steht dort als src.
        if (en) known().forEach(function (k) { var old = said(k, a).src; if (old) m[old] = old; });
      });
    });
    return m;
  }
  function pick(p, m) { var out = { n: 0, ours: {} }; words(p).forEach(function (w) { if (m[w.h]) { out.ours[w.h] = m[w.h]; out.n++; } }); return out; }
  // Welche Texte von uns sind, wo es noch nicht dasteht: die der Sprache, in der die meisten dastehen, und nur die. Zwei Sprachen in einer Liste sind nicht von uns.
  function recognise(p, at) {
    var best = { n: 0, ours: {} };
    [null, {}].concat(known()).forEach(function (d) { var x = pick(p, says(at, d)); if (x.n > best.n) best = x; });
    return best.ours;
  }
  // Text um Text. Ein Titel gehört zu dem Schritt, dessen Englisch er ist; gibt es das nicht mehr, bleibt er stehen: ein abgehakter Schritt soll nie auf einmal eine
  // andere Aufgabe sein. Erklärung und Anleitung gehen nach ihrem eigenen Englisch und, wenn das Team es neu gesagt hat, nach dem Schritt, zu dem der Titel ihrer Karte
  // gehört. Der Name gehört zur Checkliste selbst.
  function byText(p, at, same, waits) {
    var was = p.ours || {}, now = {}, card = null, step = null, all = words(p);
    // Noch nicht erkannt, oder eine Seite einer früheren Fassung hat die Texte seither umgestellt.
    if (all.filter(function (w) { return was[w.h]; }).length < (same ? all.length : 1)) was = Object.assign(recognise(p, at), was);
    all.forEach(function (w) {
      var src = was[w.h], to;
      if (w.x !== card) { card = w.x; step = null; }
      if (!src) return;
      to = [step].concat(at).filter(function (s) { return s && s[w.g] && s[w.g].src === src; })[0];
      if (w.g === "t") step = to; else to = to || (w.g === "title" ? at[0] : step);
      if (to && to[w.g].now && !waits) { w.x[w.f] = to[w.g].now; src = to[w.g].src; }
      now[I.hash(w.x[w.f])] = src;
    });
    if (p.ours || Object.keys(now).length) p.ours = now;
    if (same) p.sum = sum(p);
  }
  // Gibt zurück, ob sich an der Checkliste etwas geändert hat.
  function turn(p) {
    var seed = p && seeds[p.seed], list = p && (p.tasks || p.steps), title = p && p.tasks ? "name" : "title";
    if (!seed || !seed.steps || !Array.isArray(list)) return false;
    if (I.lang !== "en" && !I.book()) return false;   // ohne Wörterbuch ist auch die Vorlage englisch: bis es da ist, bleibt alles, wie es ist
    var before = JSON.stringify(p), at = places(p, seed);
    // Mit dem Wörterbuch eines früheren Stands steht ein Schritt, den das Team seither in beiden Sprachen neu sagte, auf dieser Seite englisch zwischen deutschen (zehnter
    // Leser). Fehlt der Vorlage so eine Übersetzung, wartet die Checkliste auf die nächste Seite.
    var waits = I.lang !== "en" && I.book() < 2 && [seed].concat(seed.steps).some(function (s, i) { return (i ? ["t", "n", "i"] : ["title"]).some(function (f) { return s[f] && !(s.__en && s.__en[f]); }); });
    // An einer unberührten Karte steht neben ihren Texten nur, was jede hat.
    var own = list.some(function (x, i) {
      var as = { order: i, child_order: i, priority: 1, section_id: "pending" };
      return Object.keys(x).some(function (k) {
        var v = x[k]; if (/^(id|added_at|content|description|instructions)$/.test(k) || v == null || v === "" || v === false || (Array.isArray(v) && !v.length)) return false;
        return v !== as[k];
      });
    });
    // full: die Anleitungen zählen mit. Die Kopie (steps) hat keine. Auf dem Brett zählen sie mit einem Kürzel auch, wenn keine mehr dasteht: wer alle geleert hatte, dessen
    // Checkliste galt sonst als unberührt (Leser des Managers, 2026-12-28). Ohne Kürzel sieht das aus wie eine aus der Zeit, als es noch keine gab.
    var stood = sum(p), same = p.sum === stood, full = (!!p.tasks && !!p.sum) || list.some(function (x) { return x.instructions; });
    if (own || !(same || (!p.sum && !p.ours && allOurs(p, at, list, title, full)))) byText(p, at, same, waits);
    else if (waits) { p.sum = stood; if (!p.ours) p.ours = recognise(p, at); }   // schon jetzt: neben dem neuen Wörterbuch wäre ihr alter Wortlaut nicht mehr zu erkennen
    else {
      p[title] = seed.title || "";
      var cards = seed.steps.map(function (s, i) {
        // Ein Schritt mehr als beim Anlegen: an einer unberührten Karte steht nichts Eigenes, also ist die erste das Muster. Der Name folgt aus ihrem: zwei Reiter legen dieselbe Karte an.
        var x = list[i] || Object.assign(JSON.parse(JSON.stringify(list[0])), { id: list[0].id + "-" + i });
        ["order", "child_order"].forEach(function (k) { if (k in x) x[k] = i; });
        CARD.forEach(function (c) { if (c[1] !== "i" || full) x[c[0]] = s[c[1]] || ""; });
        return x;
      });
      if (p.tasks) p.tasks = cards; else p.steps = cards;
      p.sum = sum(p); p.ours = pick(p, says(at)).ours;
    }
    return JSON.stringify(p) !== before;
  }
  // Alle in projects. Eine, die sich nicht lesen lässt, hält weder die anderen auf noch die Seite.
  function turnAll(projects) {
    books = null;
    return Object.keys(projects || {}).filter(function (id) { try { return turn(projects[id]); } catch (e) { return false; } }).length > 0;
  }
  function inPageLanguage() {
    try {
      var board = JSON.parse(localStorage.getItem("entrosana-todo-demo:v3") || "null");
      if (board && turnAll(board.projects)) { localStorage.setItem("entrosana-todo-demo:v3", JSON.stringify(board)); if (window.__rail) window.__rail(); }
    } catch (e) { /* gesperrt, voll oder unlesbar: dann bleibt, was da ist */ }
    // Erst nachlesen, dann schreiben (2026-12-28): das Wörterbuch kann eine Sekunde brauchen, und was ein anderer Reiter in der Zeit an die Spur hängte, war danach weg.
    sync(); if (turnAll(state.projects)) save(state);
  }
  function ensureStarter() {
    if (!document.getElementById("oversight")) return false;
    try {
      if (localStorage.getItem(PROPOSED_FLAG)) return false;
      var raw = localStorage.getItem("entrosana-todo-demo:v3");
      var board = raw ? JSON.parse(raw) : null;
      board = board && board.projects ? board : { projects: {}, active: null, focus: null };
      var old = board.projects[OLD_STARTER];
      if (old && old.seed === OLD_STARTER && (old.tasks || []).every(function (t) { return t.section_id === "pending" && !t.checked; })) delete board.projects[OLD_STARTER];
      var added = 0;
      PROPOSED.forEach(function (id) { if (board.projects[id] || !seeds[id] || !seeds[id].steps) return; board.projects[id] = projectFromSeed(id, seeds[id]); added++; });
      if (!isActiveProject(board.projects[board.active])) { board.active = PROPOSED[0]; board.focus = null; }
      localStorage.setItem("entrosana-todo-demo:v3", JSON.stringify(board));
      localStorage.setItem(PROPOSED_FLAG, "1");
      if (added && window.__rail) try { window.__rail(); } catch (e) {}
      return added > 0;
    } catch (e) { return false; }
  }

  // Der Text eines Absatzes der Seite, den das Team in der Konsole ändern kann. Gezeichnet wird, bevor die Seite selbst übersetzt ist: aus dem Element
  // allein käme beim zweiten Besuch das Englische (G3, 2026-12-28). Darum über das Wörterbuch, mit dem Schlüssel, der am Element steht.
  function pageWords(n, own) {   // own: was dort stand, bevor diese Seite es überschrieb
    var s = own || (n ? n.textContent.trim() : ""), key = n && n.getAttribute("data-i18n");
    return s && key ? I.t(key, s) : s;
  }
  // Karte eines Projekts: Ring, Titel, eine Zeile, ein Weg hinein.
  function projectCard(ringHtml, title, line, cls, id, label) {
    var card = el("div", "card resume"), box = el("div"), go = el("a", cls, label);
    card.innerHTML = ringHtml;
    box.appendChild(I.asEnglish(el("p", "h3", title))); box.appendChild(el("p", "resume__m", line)); card.appendChild(box);
    go.href = "/project?p=" + encodeURIComponent(id); card.appendChild(go);
    return card;
  }
  function paintWorkspace() {
    ensureStarter();
    var emptyBox = document.getElementById("state-empty");
    var resumeBox = document.getElementById("state-resume");
    var resume = document.getElementById("resume");
    // Active only: not archived, not deleted (board store — same as rail).
    var list = activeProjects().sort(function (a, b) {
      return (b.opened || "").localeCompare(a.opened || "");
    });
    // Two separate DOM blocks so admin can edit both empty + resume copy
    // without JS overwriting the editable nodes.
    if (emptyBox) emptyBox.hidden = !!list.length;
    if (resumeBox) resumeBox.hidden = !list.length;
    if (resume) resume.textContent = "";
    var gr = document.getElementById("greeting-resume");
    if (gr && gr.dataset.own == null) gr.dataset.own = pageWords(gr);
    if (list.length && resumeBox && list.every(function (p) { return p.fresh; })) {
      // Nur Vorschläge: alle zeigen, als Angebote, nicht als «your projects».
      var gs = document.getElementById("greeting-suggest"), ls = document.getElementById("lede-suggest"), lr = document.getElementById("lede-resume");
      if (gr) gr.textContent = pageWords(gs) || I.t("app.workspace.suggestTitle", "Projects you can join");
      if (lr) lr.textContent = pageWords(ls);
      list.sort(function (a, b) { return PROPOSED.indexOf(a.id) - PROPOSED.indexOf(b.id); }).forEach(function (p) {
        var first = (p.steps[0] || {}).content || "";
        resume.appendChild(projectCard(ring(0, p.steps.length), p.title, first
          ? I.tn("app.workspace.suggestMetaFirst", p.steps.length, "{n} steps · first: {first}", "{n} steps · first: {first}", { n: p.steps.length, first: first })
          : I.tn("app.workspace.suggestMeta", p.steps.length, "{n} steps", "{n} steps", { n: p.steps.length }),
          "btn btn--ghost", p.id, I.t("app.workspace.open", "Open")));
      });
    } else if (list.length && resumeBox) {
      if (gr) gr.textContent = pageWords(gr, gr.dataset.own);
      list = list.filter(function (p) { return !p.fresh; });   // gezählt und fortgesetzt wird nur, was man angefangen hat
      var one = document.getElementById("lede-resume-one");
      var many = document.getElementById("lede-resume-many");
      var lede = document.getElementById("lede-resume");
      if (lede) {
        if (list.length === 1) {
          lede.textContent = pageWords(one) || I.t("app.workspace.oneOpen", "One project open.");
        } else {
          var manyTpl = pageWords(many) || I.t("app.workspace.manyOpen", "{n} projects open.");
          lede.textContent = manyTpl.replace(/\{n\}/g, String(list.length));
        }
      }
      if (resume) {
        var p = list[0], pr = progress(p);
        var next = (p.steps || []).filter(function (s) { return !s.checked; })[0];
        resume.appendChild(projectCard(ring(pr.done, pr.total), p.title,
          (p.board ? "" : p.seed + " · ") +   // Titel steht schon darüber (2026-10-31)
          (next ? I.t("app.workspace.resumeNext", "{done}/{total} done · next: {next}", { done: pr.done, total: pr.total, next: next.content || "" })
                : I.t("app.workspace.resumeFinished", "{done}/{total} done · finished", { done: pr.done, total: pr.total })),
          "btn", p.seed, I.t("app.workspace.openProject", "Open project")));
      }
    }
  }

  // ---------------------------------------------------------------- Ausgabe
  function orderedSections(p) {
    return (p.sections || []).slice().sort(function (a, b) {
      return (a.section_order || 0) - (b.section_order || 0);
    });
  }
  // Dateien aus dem früheren Brett haben die festen Bahnen (pending … done) als Abschnitte, jeder Schritt liegt in einer.
  function laneSections(p) {
    var secs = orderedSections(p);
    var hasLanes = secs.some(function (x) { return x.id === "pending"; });
    return hasLanes ? secs : [{ id: null, name: null }].concat(secs);
  }

  // Abgehakt wird auf dem Brett; die Datei hält die Checkliste, wie sie geöffnet wurde. «Download .md» schrieb darum «progress: 0/7», auch wenn alles
  // erledigt war (K16, 2026-12-28). Steht dieselbe Checkliste auf dem Brett, gilt sein Stand: Titel, Karten, Haken.
  // Unterschritte, Termine und Kürzel aus dem früheren Brett übernimmt das heutige nicht, wenn es die Liste öffnet; sie stehen nur in der Datei. Eine solche
  // Liste wird geschrieben, wie sie daliegt (2026-12-28): sonst fehlten sie in der Datei ohne ein Wort.
  function current(p) {
    if (p.steps.some(function (s) { return s.parent_id || s.due || s.labels.length; })) return p;
    var b = null; try { b = JSON.parse(localStorage.getItem("entrosana-todo-demo:v3")).projects[p.id || p.seed]; } catch (e) { /* kein Brett, oder unlesbar */ }
    if (!b || !b.tasks) return p;
    return Object.assign({}, p, { title: b.name || p.title, sections: [], steps: b.tasks.map(function (t, i) { return normTask(Object.assign({}, t, { section_id: null, child_order: i, checked: isDone(t) }), i); }) });
  }
  function markdown(p) {
    p = current(p); var pr = progress(p);
    var out = ["# " + p.title, "", "seed: " + p.seed, "opened: " + p.opened,
               "progress: " + pr.done + "/" + pr.total, ""];
    function line(s, indent) {
      var bits = [];
      if (uiPrio(s) < 4) bits.push("p" + uiPrio(s));
      if (s.due) bits.push(s.due.is_recurring ? s.due.string : s.due.date);
      s.labels.forEach(function (l) { bits.push("@" + l); });
      out.push(indent + "- [" + (s.checked ? "x" : " ") + "] " + s.content +
               (bits.length ? "  " + bits.join(" ") : "") +
               (s.completed_at ? "  (" + s.completed_at + ")" : ""));
      if (s.description) out.push(indent + "      " + s.description);
      if (s.note) out.push(indent + "      note: " + s.note);
    }
    laneSections(p).forEach(function (sec) {
      var mine = p.steps.filter(function (s) {
        return (s.section_id || null) === sec.id && !s.parent_id;
      }).sort(function (a, b) { return a.child_order - b.child_order; });
      if (!mine.length) return;
      if (sec.id) out.push("", "## " + sec.name, "");
      mine.forEach(function (s) {
        line(s, "");
        p.steps.filter(function (c) { return c.parent_id === s.id; })
          .sort(function (a, b) { return a.child_order - b.child_order; })
          .forEach(function (c) { line(c, "  "); });
      });
    });
    out.push("", "## Records", "");
    state.records.filter(function (r) { return r.project === p.seed; }).forEach(function (r) {
      out.push("- " + r.t + "  " + (r.h || "").slice(0, 8) + "  " + r.text);
    });
    return out.join("\n") + "\n";
  }

  function markdownTrail() {
    var out = ["# entrosana.app — record trail", "", "records: " + state.records.length, ""];
    state.records.forEach(function (r) {
      out.push("- " + r.t + "  " + (r.h || "").slice(0, 8) + "  [" + r.kind + "]  " + r.text);
    });
    return out.join("\n") + "\n";
  }

  // ---------------------------------------------------------------- Spur und Dienste
  // Gespeichert und gesiegelt bleibt die Art als Kürzel, die Spalte zeigt ein Wort (T9d). Der Export nennt weiter das Kürzel.
  function kindWord(k) {
    return k === "view" ? I.t("app.kind.view", "page") : k === "open" ? I.t("app.kind.open", "project") : k === "done" ? I.t("app.kind.done", "done")
         : k === "undone" ? I.t("app.kind.undone", "reopened") : k === "lane" ? I.t("app.kind.lane", "moved") : k || "";
  }
  function paintTrail() {
    var host = document.getElementById("trail");
    if (!host) return;
    host.textContent = "";
    var when = new URLSearchParams(location.search).get("when");
    var rows = state.records.slice().reverse();
    if (when === "today") {
      rows = rows.filter(function (r) { return isToday(r.t); });
      // «Today» ist dieselbe Seite mit einem Filter: der aktive Eintrag der Leiste folgt ihm.
      var every = document.querySelector('.rail__fold a[href="/records"]'), today = document.querySelector('.rail__fold a[href="/records?when=today"]');
      if (every && today) { every.classList.remove("is-active"); every.removeAttribute("aria-current"); today.classList.add("is-active"); today.setAttribute("aria-current", "page"); }
    }
    if (!rows.length) {
      host.innerHTML = '<div class="card empty"><span class="eyebrow">' + I.t("app.trail.empty", "Empty") + '</span>' +
        "<h4>" + I.t("app.trail.emptyTitle", "Nothing recorded yet.") + "</h4><p>" + I.t("app.trail.emptyHint", "Each page you open and each step you take leaves a record.") + "</p>" +
        '<a class="btn" href="/workspace">' + I.t("app.back.workspace", "Back to the workspace") + '</a></div>';
      return;
    }
    var card = el("div", "card"); card.style.padding = "0";
    var tbl = el("table", "tbl");
    tbl.innerHTML = "<thead><tr><th>" + I.t("app.trail.colTime", "time") + "</th><th>" + I.t("app.trail.colWhat", "what happened") + "</th><th>" +
      I.t("app.trail.colKind", "kind") + "</th><th class='num'>" + I.t("app.trail.colSeal", "seal") + "</th></tr></thead>";
    var body = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr");
      [["svc__p", hhmm(r.t)], ["svc__w", r.text], ["svc__s", kindWord(r.kind)], ["svc__p num", (r.h || "").slice(0, 6)]].forEach(function (c) { tr.appendChild(el("td", c[0], c[1])); });
      body.appendChild(tr);
    });
    tbl.appendChild(body);
    card.appendChild(tbl);
    host.appendChild(card);

    verifyChain().then(function (ok) {
      if (host.firstChild !== card) return;   // inzwischen neu gezeichnet (die Seite schreibt beim Laden selbst eine Zeile): sonst stand der Satz zweimal da
      var n = ok == null
        ? el("p", "note note--idle", I.t("app.trail.cannotVerify", "cannot verify here — seals need HTTPS"))
        : el("p", "note note--" + (ok ? "ok" : "warn"),
             ok ? I.tn("app.trail.verified", state.records.length, "chain verified · {n} records", "chain verified · {n} records", { n: state.records.length })
                : I.t("app.trail.broken", "chain broken · a line does not match its predecessor"));
      n.style.marginTop = "1rem";
      host.appendChild(n);
    });
  }

  // ---------------------------------------------------------------- Handlungen
  // Ein Knopf je Startdatei: Titel, Schritte, Kennung, «already open». Vorher stand
  // die Schleife nur im Dialog «New project»; seit die Startdateien auch auf
  // /contribute genannt werden, hängt beides an dieser einen Form.
  function seedButton(id) {
    var b = el("button", "pick__seed");
    b.type = "button";
    b.appendChild(I.asEnglish(el("span", "pick__t", seeds[id].title)));
    b.appendChild(el("span", "pick__m", state.projects[id]
      ? I.tn("app.seed.metaOpen", seeds[id].steps.length, "{n} steps · {id} · already open", "{n} steps · {id} · already open", { n: seeds[id].steps.length, id: id })
      : I.tn("app.seed.meta", seeds[id].steps.length, "{n} steps · {id}", "{n} steps · {id}", { n: seeds[id].steps.length, id: id })));
    b.addEventListener("click", function () {
      if (state.projects[id]) { location.href = "/project?p=" + encodeURIComponent(id); return; }
      openProject(id).then(function () { location.href = "/project?p=" + encodeURIComponent(id); });
    });
    return b;
  }

  // Startdateien auf /contribute (Eigentümer 2026-09-11: «take the examples in project
  // and mention them in the contribute section»). Dieselbe Quelle und dieselbe
  // Gruppierung wie der Dialog; data-seed-list nennt die Abschnitte, die drei
  // Hub-Vorhaben stehen darüber schon als Karten.
  function paintSeedList() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-seed-list]"), function (box) {
      var want = (box.getAttribute("data-seed-list") || "").split(",")
        .map(function (s) { return s.trim(); }).filter(Boolean);
      box.textContent = "";
      want.forEach(function (sec) {
        var ids = Object.keys(seeds).filter(function (id) { return seeds[id].section === sec; });
        if (!ids.length) return;
        box.appendChild(I.asEnglish(el("p", "pick__sec", ((window.__catalogue || {})[sec] || {}).title || sec)));   // «Tools», «Modules», wie in der Leiste (T9e)
        ids.forEach(function (id) { box.appendChild(seedButton(id)); });
      });
    });
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-act]");
    if (!t) return;
    var act = t.getAttribute("data-act");
    if (act === "verify") {
      ev.preventDefault();
      if (!state.records.length) return say(I.t("app.verify.nothing", "Nothing to verify yet."), "idle");
      verifyChain().then(function (ok) {
        if (ok == null) return say(I.t("app.verify.cannot", "Cannot verify here — seals need HTTPS."), "warn");
        say(ok ? I.tn("app.verify.ok", state.records.length, "Chain verified, {n} records match.", "Chain verified, {n} records match.", { n: state.records.length })
               : I.t("app.verify.broken", "Chain broken: a line does not match its predecessor."), ok ? "ok" : "warn");
      });
    }
    if (act === "export") {
      ev.preventDefault();
      if (!state.records.length) return say(I.t("app.export.nothingYet", "Nothing to export yet."), "idle");
      download("entrosana-record-trail.md", markdownTrail()) ? say(I.t("app.export.trailDone", "Trail exported."), "ok")
        : say(I.t("app.export.refused", "The browser refused the download."), "warn");
    }
  });

  // ---------------------------------------------------------------- Start
  // Gezeichnet wird, sobald das Wörterbuch feststeht; für en sofort und synchron, wie vor 2026-12-01.
  // Kommt das Wörterbuch erst nach der Wartezeit an, stellt i18n.js die festen Texte noch um; die Namen der Checklisten in der Leiste folgen (2026-12-28).
  function paintPage() { paintRail(); paintWorkspace(); paintSeedList(); paintTrail(); }
  // Zeichnet sich eine Seite von selbst neu, bleibt der Fokus auf demselben Verweis oder Knopf, gezählt in seinem Bereich.
  function keep(box, draw) {
    var at = document.activeElement, all = function () { return Array.prototype.slice.call(box.querySelectorAll("a,button")); }, i = all().indexOf(at);
    draw(); if (i >= 0 && !at.isConnected && all()[i]) all()[i].focus({ preventScroll: true });
  }
  // Kommt das Wörterbuch erst nach dem ersten Zeichnen (langsames Netz), standen die Karten bis zum nächsten Laden englisch neben dem deutschen Menü (dritte Durchsicht, 2026-12-28).
  window.addEventListener("entrosana:i18n", function () { inPageLanguage(); keep(document.getElementById("main") || document.body, paintPage); });
  I.ready(function () { inPageLanguage(); paintPage(); });

  // Jeder Seitenaufruf ist eine Zeile der Spur (Eigentümer 2026-10-31, «record the page loaded»).
  // Ohne HTTPS kein Siegel: dann still keine Zeile statt einer Warnung bei jedem Aufruf.
  // In der Sprache, die die Seite in dem Moment hat, und so gesiegelt; ältere Zeilen bleiben, wie sie sind (T9d, 2026-12-28).
  if (sealable()) I.ready(function () {
    record("view", I.t("app.line.page", "Page opened — {path}", { path: location.pathname })).then(function (r) {
      if (r) { paintRail(); paintTrail(); }
    });
  });
  // «Zurück» zeigt eine aufbewahrte Seite mit dem Stand von damals: neu lesen und zeichnen, wie es Brett, Übersicht und Leiste schon tun (T24).
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted) return;
    var own = state.records; state = load(); if (!KEEP) state.records = own;
    paintRail(); paintWorkspace(); paintTrail();
  });

  // Schmale Nahtstelle für submit.js (Phase 4) und me.js. Ändert hier nichts, gibt nur
  // die vorhandenen Helfer heraus.
  window.__hub = {
    state: function () { return state; },
    save: function () { sync(); save(state); },
    // Angefangene Projekte, wie der Arbeitsplatz sie zählt: ohne die Vorschläge, die noch niemand angerührt hat (K6, 2026-12-27).
    projects: function () { return activeProjects().filter(function (p) { return !p.fresh; }); },
    record: record, say: say, markdown: markdown, download: download, clear: clear, keep: keep,
    // Für Brett, Übersicht und Leiste, wenn sie den Speicher neu lesen: unsere Texte in die Sprache dieser Seite, nur im Gelesenen (2026-12-28). Ein zweiter
    // Reiter in einer anderen Sprache speichert sie in seiner. Geschrieben wird deswegen nichts: sonst schrieben zwei Reiter in zwei Sprachen einander ohne Ende um.
    inPageLanguage: function (projects) { turnAll(projects); return projects; }
  };
})();

/* Konto in der Leiste (2026-09-08): liest die Marke der Anmeldung (localStorage
 * entrosana-app:token, gesetzt von /me und /contribute/status) und zeigt Name und
 * Stand statt «Not signed in». Kein Netz: die Marke trägt Name und Stand seit dem
 * letzten Besuch von /me; ist sie abgelaufen, steht wieder «Not signed in».
 * Wortlaut über I18N.t (i18n, 2026-12-01); kommt das Wörterbuch erst nach dem Zeichnen, zeichnet
 * «entrosana:i18n» noch einmal. Die Felder selbst tragen kein data-i18n: dort steht oft ein Name. */
(function () {
  "use strict";
  var t = window.I18N ? window.I18N.t : function (k, f) { return f; };
  var KEY = "entrosana-app:token";
  // Stand in der Zeile unter dem Namen; jeder Schlüssel ausgeschrieben, damit tools/i18n-extract.mjs ihn findet.
  function standing(s) {
    return s === "collector" ? t("account.standing.collector", "collector") : s === "contributor" ? t("account.standing.contributor", "contributor")
         : s === "reviewer" ? t("account.standing.reviewer", "team") : s === "owner" ? t("account.standing.owner", "owner") : t("account.signedInLower", "signed in");
  }
  function read() { try { var t = JSON.parse(localStorage.getItem(KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  function paint() {
    var tk = read();
    Array.prototype.forEach.call(document.querySelectorAll(".rail__acct"), function (a) {
      var name = a.querySelector(".rail__acctname"), sub = a.querySelector(".rail__acctsub"), av = a.querySelector(".rail__avatar");
      if (!name || !sub || !av) return;
      // Der Name der Verknüpfung enthält, was sichtbar auf ihr steht (WCAG 2.5.3; vierte Runde, dritte Prüfung N5).
      // Sichtbar stand «B Bruno Privat»: der Anfangsbuchstabe im Kreis zählte mit, und der Name («Your account: Bruno
      // Privat») enthielt ihn nicht. Der Kreis ist Schmuck: der Buchstabe steht jetzt als Attribut data-initial am Kreis
      // und wird vom Stylesheet gezeichnet, nicht als Text geschrieben. Oben im Kopf steht nur der Name der Person, in der
      // Leiste auch die Zeile darunter: dort nennt der Name der Verknüpfung beides.
      av.setAttribute("aria-hidden", "true"); av.removeAttribute("data-initial");
      var top = !!(a.closest && a.closest(".top__acct"));
      if (tk) {
        var label = tk.name || tk.email || t("account.signedIn", "Signed in");
        name.textContent = label; sub.textContent = standing(tk.standing) + (tk.name && tk.email ? " · " + tk.email : "");
        av.textContent = "";
        var initial = label.trim().charAt(0).toUpperCase();
        // Lädt das Bild nicht, steht der Anfangsbuchstabe da (2026-12-27, zweite Runde, C11): ein Gerät, das noch den
        // alten Wert des Bildes hält, bekommt ohne öffentliche Seite 404 und zeigte das Zeichen für ein kaputtes Bild.
        if (tk.avatar && tk.id) { var im = document.createElement("img"); im.src = "/api/avatars/" + tk.id + "?v=" + encodeURIComponent(tk.avatar); im.alt = ""; im.className = "rail__avatarimg";
          im.addEventListener("error", function () { av.textContent = ""; av.setAttribute("data-initial", initial); }); av.appendChild(im); }
        else av.setAttribute("data-initial", initial);
        a.classList.add("is-in"); a.setAttribute("aria-label", t("account.yourAccount", "Your account: {name}", { name: top ? label : label + ", " + sub.textContent }));
        if (location.pathname === "/me") a.setAttribute("aria-current", "page");
      } else {
        name.textContent = t("account.notSignedIn", "Not signed in"); sub.textContent = t("account.localOnly", "local device only"); av.textContent = "?";
        a.classList.remove("is-in"); a.setAttribute("aria-label", t("account.signInOrRegister", "Sign in or register"));
      }
      // Sichtbarer Knopf darunter: anmelden führt zu /me, abmelden löscht die Marke dieses Geräts.
      var foot = a.parentNode; if (!foot) return;
      var row = foot.querySelector(".rail__auth"); if (!row) { row = document.createElement("div"); row.className = "rail__auth"; foot.appendChild(row); }
      row.textContent = "";
      if (tk) {
        var out = document.createElement("button"); out.type = "button"; out.className = "btn btn--ghost rail__authbtn"; out.textContent = t("account.signOut", "Sign out");
        out.addEventListener("click", function () {
          if (window.__mayLeave && !window.__mayLeave()) return;   // getippt und nicht gespeichert (me.js): erst fragen, dann abmelden
          var h = { "Authorization": "Bearer " + tk.token };
          var done = function () { try { localStorage.removeItem(KEY); } catch (e) {} paint(); if (location.pathname === "/me") { window.__cleared = true; location.reload(); } };   // gefragt ist schon
          fetch("/api/me/token", { method: "DELETE", headers: h }).then(done, done);
        });
        row.appendChild(out);
      } else {
        // Anmelden und Registrieren sind derselbe Weg (Link per Mail auf /me): ein Knopf (Eigentümer 2026-10-31).
        var inn = document.createElement("a"); inn.className = "btn rail__authbtn"; inn.href = "/me"; inn.textContent = t("account.login", "Login"); if (location.pathname === "/me") inn.setAttribute("aria-current", "page"); row.appendChild(inn);
      }
    });
  }
  paint();
  window.addEventListener("storage", function (e) { if (e.key === KEY) paint(); });
  window.addEventListener("entrosana:i18n", paint);   // Wörterbuch kam nach dem ersten Zeichnen
  window.__account = { paint: paint, read: read };
})();

