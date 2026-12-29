/* Eigene Dienste (2026-09-10): jedes Konto führt seine Liste auf dem Server. Geprüft wird
   von e14 (url, mcp, tcp, tls) oder der Dienst meldet sich selbst (webhook). Ohne Konto
   steht hier die Erklärung und der Weg zur Anmeldung; ein neues Konto sieht eine leere
   Liste mit derselben Erklärung. Das Team sieht darunter den Schnappschuss der eigenen
   Maschine (data.machine aus tools/services-snapshot.sh, kommt nur für den Eigentümer mit).
   Texte über I18N.t (i18n, 2026-12-01); t ist hier ein Name im Bauteil, darum I.t. */
(function () {
  var I = window.I18N;
  var UI = document.getElementById("svc-ui");
  if (!UI) return;
  var TOKEN_KEY = "entrosana-app:token", K_OPEN = "entrosana-svcgroups:v2";
  function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function token() { try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.expires > new Date().toISOString() ? t : null; } catch (e) { return null; } }
  // Die Seite bleibt bei dem Konto, für das sie gezeichnet ist (2026-12-28), wie auf /me: first ist die Anmeldung der ersten Anfrage, und mit einer fremden geht nichts hinaus.
  var first;
  function mine() { var t = token(); if (first === undefined) first = t; return I.sameAccount(t, first) ? t : null; }
  function api(path, opts) {
    opts = opts || {}; var tk = mine(); var h = { Accept: "application/json" }; if (tk) h.Authorization = "Bearer " + tk.token; if (opts.body) h["Content-Type"] = "application/json";
    return fetch(path, Object.assign({ headers: h }, opts)).then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }, function () { return { s: r.ok ? 0 : r.status, j: {} }; }); });
  }
  function read(key, fb) { try { return JSON.parse(localStorage.getItem(key)) || fb; } catch (e) { return fb; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  var openState = read(K_OPEN, {});
  function kindWord(k) { return { url: I.t("services.kind.url", "address"), mcp: "MCP", webhook: I.t("services.kind.webhook", "heartbeat"), tcp: I.t("services.kind.tcp", "port"), tls: I.t("services.kind.tls", "certificate") }[k]; }
  var tk = token(), data = null;

  // Die Erklärung, in einfachen Worten: erst wozu die Seite da ist, dann die zwei Richtungen, dann die Schritte.
  // Für Besucher ohne Konto steht sie in der Seite, für Konten in einem grossen Fenster hinter dem (i).
  function bubble(signedIn, inDialog) {
    var h = el("div", "hint svc__bubble");
    if (!inDialog) h.appendChild(el("p", "hint__t", I.t("services.info.title", "What this page is for")));
    h.appendChild(el("p", null, I.t("services.info.intro", "You have things that must keep running: a school server, a shared folder, a backup that runs at night, an MCP server your assistant uses. This page keeps your list of them and shows a dot for each one. Green: it answered. Amber: something is wrong. An empty ring: the platform has not heard from it yet, or does not check it at present. The platform does the checking. It sends no message when something is down, so look in here from time to time.")));

    h.appendChild(el("p", "hint__t", I.t("services.info.waysTitle", "Two ways a check can work")));
    var ul = el("ul", "measure");
    [[I.t("services.info.hubChecks", "The platform checks my service."), " " + I.t("services.info.hubChecksText", "You give the platform an address of yours: a web address, an MCP server, a host and port, or a certificate name. The platform tries it on a fixed rhythm and records whether it answered.")],
     [I.t("services.info.reports", "My service reports to the platform."), " " + I.t("services.info.reportsText", "For things the platform cannot reach itself: a machine inside your network, a cron job, a backup script. The platform gives you a secret web address. Your job calls that address every time it runs. While the calls keep coming, the dot stays green; when they stop, it turns amber.")]].forEach(function (k) {
      var li = el("li"); li.appendChild(el("b", null, k[0])); li.appendChild(document.createTextNode(k[1])); ul.appendChild(li);
    });
    h.appendChild(ul);
    // Prüfungen, die vom Server aus verbinden, stehen vorerst dem Team offen (2026-12-27, dritte Runde, S11). Mit Konto
    // sagt es die Schnittstelle (data.outbound); ohne Konto steht hier, was für ein neues Konto gilt.
    var teamOnly = signedIn ? !mayOutbound() : true;
    if (teamOnly) h.appendChild(el("p", null, I.t("services.info.teamOnly", "At present the first way, a check that connects from our server, is for the platform's team. The second, the heartbeat, works for every account.")));

    h.appendChild(el("p", "hint__t", I.t("services.info.setupTitle", "How to set one up")));
    var ol = el("ol", "measure");
    [[I.t("services.info.step1", "Press «+ Add a service»."), ""],
     [I.t("services.info.step2", "Give it a name."), " " + I.t("services.info.step2Text", "That is the only thing you must fill in.")],
     [I.t("services.info.step3", "Choose the direction:"), " " + I.t("services.info.step3Text", "«The platform checks my service» or «My service reports to the platform»."), "outbound"],
     [I.t("services.info.step4", "If the platform checks it:"), " " + I.t("services.info.step4Text", "pick the kind of check (address, MCP, port or certificate) and type the address of your service."), "outbound"],
     [I.t("services.info.step5", "If it reports to the platform:"), " " + I.t("services.info.step5Text", "press «Add and get the address». The platform shows the secret address once, with a ready-made command line. Copy it into the job or the machine, so it calls the address each time it runs. Lost it? «new address» in the row makes a new one.")],
     [I.t("services.info.step6", "Optional:"), " " + I.t("services.info.step6Text", "a short description, a category, where it sits, and how often. Category and place only sort the list. «How often» is how often the platform checks, or how often a report must arrive.")]].forEach(function (k) {
      if (k[2] === "outbound" && signedIn && teamOnly) return;   // das Formular dieses Kontos kennt die Wahl nicht
      var li = el("li"); li.appendChild(el("b", null, k[0]));
      if (k[1]) li.appendChild(document.createTextNode(k[1]));
      ol.appendChild(li);
    });
    h.appendChild(ol);

    h.appendChild(el("p", "hint__t", I.t("services.info.whoTitle", "Who sees it")));
    // Wer die Liste sieht (2026-12-27, dritte Runde, S12): das Team liest über GET /api/services die Einträge aller
    // Konten mit der vollen Adresse. Vorher stand hier «Only you».
    var who = signedIn ? I.t("services.info.whoSignedIn", "You and the platform's team. Your list shows name, category and result; the team can also see the full address a check goes to.") : I.t("services.info.whoAnon", "The account that made the list, and the platform's team. Sign in or register to keep one.");
    if (signedIn && snapFor()) who += " " + I.t("services.info.whoOwner", "As the owner you also see the services of the platform's own machine here; they are read on the machine every ten minutes.");
    h.appendChild(el("p", null, who));
    return h;
  }

  // Das Fenster: gross, in der Mitte, scrollt in sich. Schliesst mit ×, «Got it», Escape oder Klick daneben.
  var infoDlg = null;
  function infoDialog(signedIn) {
    if (infoDlg) infoDlg.remove();
    infoDlg = el("dialog", "pick svc__infodlg"); infoDlg.setAttribute("aria-label", I.t("services.info.title", "What this page is for"));
    var box = el("div", "pick__box");
    var head = el("div", "svc__pop__head"); head.appendChild(el("p", "h3", I.t("services.info.title", "What this page is for")));
    var x = el("button", "iconbtn svc__pop__x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", I.t("services.info.close", "Close")); x.addEventListener("click", function () { infoDlg.close(); }); head.appendChild(x);
    box.appendChild(head); box.appendChild(bubble(signedIn, true));
    var act = el("div", "actions"); var ok = el("button", "btn", I.t("services.info.gotIt", "Got it")); ok.type = "button"; ok.addEventListener("click", function () { infoDlg.close(); }); act.appendChild(ok); box.appendChild(act);
    infoDlg.appendChild(box);
    infoDlg.addEventListener("click", function (e) { if (e.target === infoDlg) infoDlg.close(); });
    document.body.appendChild(infoDlg);
    return infoDlg;
  }
  function infoBtn(dialogEl) {
    var b = el("button", "iconbtn iconbtn--info"); b.type = "button";
    b.title = I.t("services.info.title", "What this page is for");
    b.setAttribute("aria-label", I.t("services.info.title", "What this page is for"));
    b.setAttribute("aria-haspopup", "dialog");
    b.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" ' +
      'stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/>' +
      '<path d="M12 11.4v4.8"/><circle cx="12" cy="8.1" r=".95" fill="currentColor" stroke="none"/></svg>';
    b.addEventListener("click", function () { if (!dialogEl.open) dialogEl.showModal(); });
    return b;
  }

  // «off» (keine Antwort, ein Fehler, still geworden) bekommt denselben Punkt wie «warn» und wie die Zeile über der Liste, die beide als
  // «down» zählt (2026-12-27, Textprüfung T2). Vorher war er der blasseste von allen, und die Erklärung nannte Grau «noch nichts gehört».
  function ledFor(state) { return el("span", "led led--" + (state === "ok" ? "ok" : state === "warn" || state === "off" ? "warn" : "wait")); }
  function when(iso) { return iso ? I.date(iso, "minute") : "—"; }
  // Gespeichert bleiben die Werte von früher («Jobs», «LAN»); gezeigt werden Worte in der Sprache der Seite (T9c, 2026-12-28).
  // «cloudflared» und «tailnet» sind Namen und heissen überall so.
  function groupWord(v) {
    return v === "Public" ? I.t("services.group.public", "Public") : v === "LAN and tailnet" ? I.t("services.group.internal", "Internal network")
         : v === "Data" ? I.t("services.group.data", "Data") : v === "Jobs" ? I.t("services.group.jobs", "Scheduled jobs") : v || "";
  }
  function placeWord(v) {
    return v === "on site" ? I.t("services.place.onSite", "on site") : v === "cloud" ? I.t("services.place.cloud", "in the cloud") : v === "LAN" ? I.t("services.place.lan", "in the local network")
         : v === "via tunnel" ? I.t("services.place.tunnel", "through a tunnel") : v === "container only" ? I.t("services.place.container", "in a container only") : v === "oneshot" ? I.t("services.place.oneshot", "a job that runs and ends") : v || "";
  }

  function paint() {
    UI.textContent = "";
    if (!tk) {
      UI.appendChild(bubble(false));
      var act = el("div", "actions"); var a1 = el("a", "btn", I.t("services.signIn", "Sign in or register")); a1.href = "/me"; act.appendChild(a1); UI.appendChild(act);
      var lg = legacyItems(); if (lg.length) UI.appendChild(el("p", "note note--idle", I.tn("services.legacy.signedOut", lg.length, "{count} entry from the earlier version of this page is still in this browser; sign in and it can be moved to your account.", "{count} entries from the earlier version of this page are still in this browser; sign in and they can be moved to your account.")));
      return;
    }
    var own = (data && data.items) || [];
    var snap = snapFor(), machine = snap ? snap.services.map(function (s) { return { machine: true, name: s.name, what: s.what, place: s.where, group: s.group, state: s.state, status: s.status, flag: s.flag, read: snap.read, host: snap.host }; }) : [];
    var items = own.concat(machine);   // eine Liste: eigene Einträge und, beim Eigentümer, die Dienste der Maschine
    var bar = el("div", "svcbar");
    var nOk = items.filter(function (r) { return r.state === "ok"; }).length, nBad = items.filter(function (r) { return r.state === "warn" || r.state === "off"; }).length, nWait = items.length - nOk - nBad;
    if (items.length) {
      var ok = el("span", "note note--ok"); ok.appendChild(el("span", "led")); ok.appendChild(document.createTextNode(I.tn("services.state.running", nOk, "{n} running", "{n} running", { n: I.num(nOk) }))); bar.appendChild(ok);
      if (nBad) { var w = el("span", "note note--warn"); w.appendChild(el("span", "led led--warn")); w.appendChild(document.createTextNode(I.tn("services.state.down", nBad, "{n} down", "{n} down", { n: I.num(nBad) }))); bar.appendChild(w); }
      if (nWait) { var q = el("span", "note note--idle"); q.appendChild(el("span", "led led--wait")); q.appendChild(document.createTextNode(I.tn("services.state.waiting", nWait, "{n} waiting", "{n} waiting", { n: I.num(nWait) }))); bar.appendChild(q); }
    }
    var add = el("button", "btn", I.t("services.addButton", "+ Add a service")); add.type = "button"; add.addEventListener("click", openAdd); bar.appendChild(add);
    bar.appendChild(infoBtn(infoDialog(true)));
    UI.appendChild(bar);
    try { localStorage.setItem("entrosana-svc-own:v1", String(own.length)); localStorage.setItem("entrosana-svc-machine:v1", String(machine.length)); } catch (e) {}   // Zähler in der Leiste auf den anderen Seiten
    var sc = document.getElementById("svc-count"); if (sc) sc.textContent = items.length || "";
    if (machine.length) UI.appendChild(el("p", "fine", I.t("services.machine.note", "{n} of these are read straight from {host} by the snapshot script, last at {read}; the others are checked by the platform on the interval you set.", { n: I.num(machine.length), host: snap.host, read: snap.read })));
    var legacy = legacyItems();
    if (legacy.length) UI.appendChild(legacyBox(legacy));
    if (!items.length) {
      var none = el("div", "hint");
      none.appendChild(el("p", "hint__t", I.t("services.empty.title", "Your list is empty.")));
      none.appendChild(el("p", null, legacy.length ? I.t("services.empty.legacy", "The entries from the earlier version of this page are above; move them to your account or add a new one.") : I.t("services.empty.text", "Add the first service above. The button beside it says what the platform can watch.")));
      UI.appendChild(none); return;
    }

    var order = [], byGroup = {};
    items.forEach(function (r) { if (!byGroup[r.group]) { byGroup[r.group] = []; order.push(r.group); } byGroup[r.group].push(r); });
    order.forEach(function (g) {
      var list = byGroup[g];
      var bad = list.filter(function (r) { return r.state === "warn" || r.state === "off"; }).length;
      var wait = list.filter(function (r) { return r.state !== "ok" && r.state !== "warn" && r.state !== "off"; }).length;
      var d = el("details", "grp"); d.open = openState[g] != null ? !!openState[g] : true;
      d.addEventListener("toggle", function () { openState[g] = d.open; write(K_OPEN, openState); });
      var sum = el("summary"); sum.appendChild(el("span", "grp__n", groupWord(g))); sum.appendChild(el("span", "grp__c", String(list.length)));
      sum.appendChild(el("span", "grp__s " + (bad ? "warn" : wait ? "" : "ok"), bad ? I.tn("services.state.down", bad, "{n} down", "{n} down", { n: I.num(bad) }) : wait ? I.tn("services.state.waiting", wait, "{n} waiting", "{n} waiting", { n: I.num(wait) }) : I.t("services.state.allOk", "all ok"))); d.appendChild(sum);
      var body = el("div", "grp__body"), tbl = el("table", "tbl");
      tbl.innerHTML = "<thead><tr><th></th><th>" + I.t("services.table.service", "service") + "</th><th>" + I.t("services.table.what", "what it serves") + "</th><th>" + I.t("services.table.where", "where") + "</th><th>" + I.t("services.table.check", "check") + "</th><th class='num'>" + I.t("services.table.state", "state") + "</th><th></th></tr></thead>";
      var tb = el("tbody");
      list.forEach(function (r) {
        if (r.machine) { tb.appendChild(machineRow(r)); if (r.flag) { var fr = el("tr"); var fc = el("td"); fc.colSpan = 7; fc.appendChild(el("span", "svc__flag", r.flag)); fr.appendChild(fc); tb.appendChild(fr); } return; }
        var tr = el("tr"); var c0 = el("td"); c0.appendChild(ledFor(r.state)); tr.appendChild(c0);
        var c1 = el("td", "svc__n"); c1.appendChild(document.createTextNode(r.name)); if (r.target_hint) { c1.appendChild(document.createElement("br")); c1.appendChild(el("span", "fine", r.target_hint)); } tr.appendChild(c1);
        tr.appendChild(el("td", "svc__w", r.what || "")); tr.appendChild(el("td", "svc__p", placeWord(r.place)));
        var c4 = el("td", "svc__p"); c4.appendChild(el("span", "origin origin--own", kindWord(r.kind) || r.kind)); c4.appendChild(document.createElement("br")); c4.appendChild(el("span", "fine", r.interval >= 60 ? I.t("services.row.everyHours", "every {n} h", { n: I.num(r.interval / 60) }) : I.t("services.row.everyMinutes", "every {n} min", { n: I.num(r.interval) }))); tr.appendChild(c4);
        var c5 = el("td", "svc__s num " + (r.state === "ok" ? "ok" : (r.state === "warn" || r.state === "off") ? "warn" : ""));
        // paused: der Server prüft diesen Eintrag zurzeit nicht (S11). Dann steht hier ein Satz, kein altes Ergebnis.
        if (r.paused) c5.appendChild(document.createTextNode(I.t("services.row.paused", "Not checked at present: checks that connect from our server are for the team.")));
        else { c5.appendChild(document.createTextNode(I.said(r))); c5.appendChild(document.createElement("br")); c5.appendChild(el("span", "fine", r.kind === "webhook" ? (r.beat ? I.t("services.row.lastBeat", "last {when}", { when: when(r.beat) }) : "") : (r.checked ? I.t("services.row.checked", "checked {when}", { when: when(r.checked) }) : ""))); }
        tr.appendChild(c5);
        var c6 = el("td", "num");
        if (r.paused) { /* kein «check now»: die Prüfung stünde diesem Konto nicht offen */ }
        else if (r.kind !== "webhook") { var chk = el("button", "rowact", I.t("services.row.checkNow", "check now")); chk.type = "button"; chk.addEventListener("click", function () { chk.textContent = "…"; api("/api/me/services/" + r.id + "/check", { method: "POST" }).then(function (x) { if (x.s === 200) load(); else chk.textContent = I.said(x.j) || I.t("services.row.failed", "failed"); }); }); c6.appendChild(chk); }
        else { var rot = el("button", "rowact", I.t("services.row.newAddress", "new address")); rot.type = "button"; rot.addEventListener("click", function () { if (!confirm(I.t("services.row.renewConfirm", "Renew the secret address? The old one stops working."))) return; api("/api/me/services/" + r.id + "/rotate", { method: "POST" }).then(function (x) { if (x.s === 200) showHook(r.name, x.j.hook_url); else rot.textContent = I.said(x.j) || I.t("services.row.failed", "failed"); }); }); c6.appendChild(rot); }
        var rm = el("button", "rowact rowact--danger", I.t("services.row.remove", "remove")); rm.type = "button"; rm.addEventListener("click", function () { if (!confirm(I.t("services.row.removeConfirm", "Remove «{name}» from your list?", { name: r.name }))) return; api("/api/me/services/" + r.id, { method: "DELETE" }).then(function (x) { if (x.s === 200) load(); else rm.textContent = I.said(x.j) || I.t("services.row.failed", "failed"); }, function () { rm.textContent = I.t("services.row.failed", "failed"); }); }); c6.appendChild(rm);
        tr.appendChild(c6); tb.appendChild(tr);
      });
      tbl.appendChild(tb); body.appendChild(tbl); d.appendChild(body); UI.appendChild(d);
    });
    UI.appendChild(el("p", "note note--idle", machine.length ? I.t("services.foot.withMachine", "Rows marked {host} are read on the machine itself every ten minutes; the others are checked from the platform's server on the interval you set. Heartbeats count when they arrive. You and the platform's team see this list; the team can also see the full address.", { host: snap.host })
      : mayOutbound() ? I.t("services.foot.own", "Checked from the platform's server on the interval you set; heartbeats count when they arrive. You and the platform's team see this list; the team can also see the full address.")
      : I.t("services.foot.heartbeats", "Heartbeats count when they arrive. You and the platform's team see this list; the team can also see the full address of an entry.")));
  }
  // Eine Zeile der Maschine: gleiche Spalten wie die eigenen, Herkunft statt Prüfart, keine Knöpfe.
  function machineRow(r) {
    var tr = el("tr", "svc__mrow"); var c0 = el("td"); c0.appendChild(ledFor(r.state)); tr.appendChild(c0);
    tr.appendChild(el("td", "svc__n", r.name)); tr.appendChild(el("td", "svc__w", r.what || "")); tr.appendChild(el("td", "svc__p", placeWord(r.place)));
    var c4 = el("td", "svc__p"); c4.appendChild(el("span", "origin origin--own", r.host)); c4.appendChild(document.createElement("br")); c4.appendChild(el("span", "fine", I.t("services.machine.read", "read {time}", { time: String(r.read || "").slice(11) }))); tr.appendChild(c4);   // nur die Uhrzeit; Datum steht in der Zeile über der Liste
    tr.appendChild(el("td", "svc__s num " + (r.state === "ok" ? "ok" : (r.state === "warn" || r.state === "off") ? "warn" : ""), r.status || ""));
    tr.appendChild(el("td", "num"));
    return tr;
  }

  // Schnappschuss der eigenen Maschine: nur für das Team.
  // Die Maschine gehört dem Eigentümer: die Schnittstelle gibt den Schnappschuss nur ihm mit.
  function snapFor() { var s = data && data.machine; return s && s.services ? s : null; }
  // Einträge aus der Fassung bis 2026-09-10 (entrosana-services:v1): lagen nur im Browser, der Server kannte sie nie.
  var K_LEGACY = "entrosana-services:v1";
  function legacyItems() { var o = read(K_LEGACY, null); return o && o.items && o.items.length ? o.items.filter(function (i) { return i && i.name; }) : []; }
  function legacyBox(list) {
    var box = el("div", "hint svc__legacy");
    box.appendChild(el("p", "hint__t", I.tn("services.legacy.title", list.length, "{count} entry from the earlier version of this page, still in this browser", "{count} entries from the earlier version of this page, still in this browser")));
    box.appendChild(el("p", null, I.t("services.legacy.text", "They were kept in the browser only, so the server never saw them and no other device shows them. Move them to your account: an entry without a check becomes a heartbeat. A check that connects from our server runs only for the platform's team at present; for any other account such an entry stays here.")));
    var ul = el("ul", "measure");
    list.forEach(function (i) { var li = el("li"); li.appendChild(el("b", null, i.name)); li.appendChild(document.createTextNode((i.what ? " · " + i.what : "") + (i.where ? " · " + placeWord(i.where) : "") + " · " + (i.check && /^[a-z]+:/.test(i.check) ? i.check.split(":")[0] : I.t("services.legacy.noCheck", "no check, becomes heartbeat")))); ul.appendChild(li); });
    box.appendChild(ul);
    var act = el("div", "actions");
    var mv = el("button", "btn", I.t("services.legacy.move", "Move them to my account")); mv.type = "button";
    mv.addEventListener("click", function () {
      mv.disabled = true; mv.textContent = I.t("services.legacy.moving", "Moving…");
      var left = [], failed = [];
      (function next(k) {
        if (k >= list.length) {
          write(K_LEGACY, left.length ? { items: left } : null); if (!left.length) { try { localStorage.removeItem(K_LEGACY); } catch (e) {} }
          load().then(function () { if (failed.length) { var m = el("p", "note note--warn", failed.join(" · ")); UI.insertBefore(m, UI.firstChild.nextSibling); } });
          return;
        }
        var i = list[k], check = i.check && /^[a-z]+:/.test(i.check) ? i.check : "webhook:";
        api("/api/me/services", { method: "POST", body: JSON.stringify({ name: i.name, what: i.what && i.what !== "no description" ? i.what : "", group: i.group || "Public", place: i.where || undefined, check: check, interval: 60 }) })
          .then(function (r) { if (r.s !== 200) { left.push(i); failed.push("«" + i.name + "»: " + (I.said(r.j) || I.t("services.legacy.unreachable", "server not reachable"))); } next(k + 1); })
          .catch(function () { left.push(i); failed.push("«" + i.name + "»: " + I.t("services.legacy.unreachable", "server not reachable")); next(k + 1); });
      })(0);
    });
    var drop = el("button", "btn btn--quiet", I.t("services.legacy.discard", "Discard them")); drop.type = "button";
    drop.addEventListener("click", function () { if (!confirm(I.tn("services.legacy.discardConfirm", list.length, "Discard the {n} entry from the earlier page? It exists nowhere else.", "Discard the {n} entries from the earlier page? They exist nowhere else.", { n: I.num(list.length) }))) return; try { localStorage.removeItem(K_LEGACY); } catch (e) {} paint(); });
    act.appendChild(mv); act.appendChild(drop); box.appendChild(act);
    return box;
  }
  // ------------------------------------------------------------ Hinzufügen
  var dlg = document.getElementById("svc-add");
  function help(k) {
    return { url: I.t("services.help.url", "The address the platform should open, https://… It expects an answer below 400. You and the platform's team see this list; the team can also see the full address. Leave passwords and keys out of it."),
             mcp: I.t("services.help.mcp", "Streamable HTTP endpoint of an MCP server, for example https://host/mcp. The platform sends initialize and tools/list and counts the tools. Servers behind a key show as «needs sign-in»."),
             webhook: I.t("services.help.webhook", "Nothing to type here. Press «Add and get the address» and the platform shows the secret address for this entry, once, with a ready curl line. It looks like https://entrosana.app/api/hooks/3f9c… Copy it into the job or the machine you want to watch and have it call the address on its schedule, at least once per interval. If the calls stop for longer than the interval, the dot turns amber. Lost it? «new address» in the row makes a fresh one."),
             tcp: I.t("services.help.tcp", "host:port, for example mail.example.org:993. The platform checks that the port answers."),
             tls: I.t("services.help.tls", "A host name, for example example.org. The platform reads the certificate, and the dot turns amber two weeks before it expires.") }[k];
  }
  var PLACEHOLDER = { url: "https://schulserver.example.org/", mcp: "https://tools.example.org/mcp", webhook: "", tcp: "mail.example.org:993", tls: "example.org" };
  // Welche Gruppen und Orte das Formular anbietet. Die fünf Orte aus der Technik («cloudflared», «tailnet» …) sieht nur das Team; wer einen
  // Rechner in der Schule überwacht, wählt zwischen dreien, der erste ist «on site» (T9c).
  function fillLists() {
    var d = data || {}, team = !!d.team, places = team ? d.places : ["on site", "cloud", "LAN"], g = dlg.querySelector("#svc-group").value, w = dlg.querySelector("#svc-where").value;
    fill("#svc-group", d.groups || ["Public", "LAN and tailnet", "Data", "Jobs"], g || "Public", groupWord);
    fill("#svc-where", places, places.indexOf(w) >= 0 ? w : places[0], placeWord);
  }
  function fill(id, values, selected, word) { var sel = dlg.querySelector(id); sel.textContent = ""; values.forEach(function (v) { var o = document.createElement("option"); o.value = v; o.textContent = word(v); if (v === selected) o.selected = true; sel.appendChild(o); }); }
  // Wer ruft wen: «hub» = der Hub prüft etwas von dir (Adresse nötig), «mine» = dein Dienst meldet sich (Lebenszeichen, Adresse kommt vom Hub).
  var K_DIR = "entrosana-svc-dir:v1";
  function dirHelp(d) {
    return { hub: I.t("services.dir.hub", "You give the platform an address of yours; the platform opens it on the interval and tells you whether it answers."),
             mine: I.t("services.dir.mine", "The platform gives you a secret address. Your job or machine calls it on its schedule, and the dot stays green while the calls keep coming. Nothing to type.") }[d];
  }
  // Was dieses Konto anlegen darf, sagt die Schnittstelle (kinds, outbound; 2026-12-27, dritte Runde, S11): die Arten
  // stehen mit ihren Texten in der Seite, zur Wahl stehen davon nur die, die die Antwort nennt. Nennt sie keine, die
  // vom Server aus prüft, gibt es nur das Lebenszeichen, und unter dem Formular steht ein Satz dazu.
  function mayOutbound() { return !(data && data.outbound === false); }
  function show(n, on) { n.hidden = !on; n.style.display = on ? "" : "none"; }
  var kindOptions = dlg ? Array.prototype.slice.call(dlg.querySelectorAll("#svc-kind option")) : [];
  function hubKinds() { var kinds = data && data.kinds; return kindOptions.filter(function (o) { return mayOutbound() && (!kinds || kinds.indexOf(o.getAttribute("value")) >= 0); }); }
  function applyKinds() {
    if (!dlg) return;
    var sel = dlg.querySelector("#svc-kind"), was = sel.value, allowed = hubKinds();
    sel.textContent = ""; allowed.forEach(function (o) { sel.appendChild(o); });
    if (allowed.length) sel.value = allowed.some(function (o) { return o.getAttribute("value") === was; }) ? was : allowed[0].getAttribute("value");
    show(dlg.querySelector("#svc-dir [data-dir='hub']"), allowed.length > 0);
    var note = dlg.querySelector(".svc__team"); if (note) note.remove();
    if (!allowed.length) {
      dlg.querySelector(".actions").before(el("p", "note note--idle svc__team", I.t("services.teamOnly", "Checks that connect from our server are for the team at present. A heartbeat works for every account: your service calls the address shown here.")));
      if (dirNow() === "hub") setDir("mine");
    }
  }
  function dirNow() { var on = dlg.querySelector("#svc-dir .is-on"); return on ? on.getAttribute("data-dir") : "hub"; }
  function kindNow() { return dirNow() === "mine" ? "webhook" : dlg.querySelector("#svc-kind").value; }
  function setDir(d) {
    dlg.querySelectorAll("#svc-dir .bar__b").forEach(function (b) { var on = b.getAttribute("data-dir") === d; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); });
    dlg.querySelector("#svc-dir-help").textContent = dirHelp(d);
    dlg.querySelector("#svc-kind-field").hidden = d === "mine";
    var stale = dlg.querySelector(".svc__msg"); if (stale) stale.remove();   // ein Hinweis zur anderen Richtung gilt nicht mehr
    dlg.querySelector("#svc-target-field").className = "field";
    write(K_DIR, d); syncKind();
  }
  function syncKind() {
    var k = kindNow(), inp = dlg.querySelector("#svc-target"), lab = dlg.querySelector("label[for='svc-target']");
    dlg.querySelector("#svc-target-help").textContent = help(k); inp.placeholder = PLACEHOLDER[k];
    inp.hidden = lab.hidden = (k === "webhook");   // beim Lebenszeichen bleibt die Erklärung stehen, nur das Adressfeld geht
    dlg.querySelector("[data-act='svc-save']").textContent = saveLabel();
  }
  function saveLabel() { return kindNow() === "webhook" ? I.t("services.save.webhook", "Add and get the address") : I.t("services.save.add", "Add"); }
  function say(text) { var old = dlg.querySelector(".svc__msg"); if (old) old.remove(); var m = el("p", "note note--warn svc__msg", text); dlg.querySelector(".actions").before(m); }
  // Nach dem Anlegen eines Lebenszeichens bleibt der Dialog offen und zeigt die Adresse dort, wo man gerade hinschaut.
  function hookView(name, url) {
    var v = el("div", "svc__hookview");
    v.appendChild(el("span", "eyebrow", I.t("services.hook.eyebrow", "Added")));
    v.appendChild(el("p", "h3", I.t("services.hook.title", "The secret address for «{name}»", { name: name })));
    v.appendChild(el("p", null, I.t("services.hook.text", "It belongs to this entry alone and is shown only now. Paste it into the job or the machine you want to watch and have it call the address on its schedule, at least once per interval; GET or POST both count, an optional «status» text is kept. The dot in the list stays green while the calls keep coming. If you lose the address, «new address» in the row makes a fresh one.")));
    var pre = el("pre", "watchline", url + "\n\ncurl -fsS " + url + "?status=ok"); v.appendChild(pre);
    var act = el("div", "actions");
    var copy = el("button", "btn", I.t("services.hook.copy", "Copy the address")); copy.type = "button";
    copy.addEventListener("click", function () { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { copy.textContent = I.t("services.hook.copied", "Copied"); }, function () { copy.textContent = I.t("services.hook.selectCopy", "Select it above and copy"); }); else copy.textContent = I.t("services.hook.selectCopy", "Select it above and copy"); });
    var done = el("button", "btn btn--ghost", I.t("services.hook.done", "Done")); done.type = "button"; done.addEventListener("click", function () { dlg.close(); });
    act.appendChild(copy); act.appendChild(done); v.appendChild(act);
    return v;
  }
  function openAdd() {
    if (!dlg) return;
    if (!tk) { location.href = "/me"; return; }
    ["#svc-name", "#svc-what", "#svc-target"].forEach(function (id) { dlg.querySelector(id).value = ""; dlg.querySelector(id).closest(".field").className = "field"; });
    var msg = dlg.querySelector(".svc__msg"); if (msg) msg.remove();
    dlg.classList.remove("is-hook"); var hv = dlg.querySelector(".svc__hookview"); if (hv) hv.remove();
    applyKinds();
    setDir(read(K_DIR, "hub") === "mine" || !hubKinds().length ? "mine" : "hub"); dlg.showModal();
  }
  if (dlg) {
    fillLists();
    dlg.querySelector("#svc-kind").addEventListener("change", syncKind);
    dlg.querySelectorAll("#svc-dir .bar__b").forEach(function (b) { b.addEventListener("click", function () { setDir(b.getAttribute("data-dir")); }); });
    dlg.querySelector("[data-act='svc-save']").addEventListener("click", function () {
      var name = dlg.querySelector("#svc-name").value.trim(), nf = dlg.querySelector("#svc-name").closest(".field");
      if (!name) { nf.className = "field is-bad"; say(I.t("services.add.needName", "Give the service a name first; it is the only field that is always required.")); dlg.querySelector("#svc-name").focus(); return; } nf.className = "field";
      var kind = kindNow(), target = dlg.querySelector("#svc-target").value.trim();
      var tfld = dlg.querySelector("#svc-target-field");
      if (kind !== "webhook" && !target) { tfld.className = "field is-bad"; say(I.t("services.add.needTarget", "This needs the address of your service, the one the platform should open. If your service should call the platform instead, choose «My service reports to the platform» above.")); dlg.querySelector("#svc-target").focus(); return; } tfld.className = "field";
      var old = dlg.querySelector(".svc__msg"); if (old) old.remove();
      var btn = dlg.querySelector("[data-act='svc-save']"); btn.disabled = true; btn.textContent = I.t("services.add.checking", "Checking…");
      api("/api/me/services", { method: "POST", body: JSON.stringify({ name: name, what: dlg.querySelector("#svc-what").value.trim(), group: dlg.querySelector("#svc-group").value, place: dlg.querySelector("#svc-where").value, check: kind + ":" + target, interval: Number(dlg.querySelector("#svc-interval").value) }) })
        .then(function (r) {
          btn.disabled = false; btn.textContent = saveLabel();
          if (r.s === 200 && r.j.hook_url) { dlg.querySelector(".pick__box").appendChild(hookView(name, r.j.hook_url)); dlg.classList.add("is-hook"); load(); }
          else if (r.s === 200) { dlg.close(); load(); }
          else { var m = el("p", "note note--warn svc__msg", I.sentence(r.s === 401 ? I.otherAccount(token(), first) || I.t("me.why.signedOut", "your sign-in on this device has ended; sign in again in a second tab, then try again here") : I.said(r.j)) || I.t("services.unreachable", "The platform's server is not reachable right now.")); dlg.querySelector(".actions").before(m); }
        }).catch(function () { btn.disabled = false; btn.textContent = saveLabel(); say(I.t("services.unreachable", "The platform's server is not reachable right now.")); });
    });
    dlg.querySelector("[data-act='svc-cancel']").addEventListener("click", function () { dlg.close(); });
  }

  // Jede andere Antwort als 200 ist wie keine (2026-12-27): ein 502 zeigte «Your list is empty.», obwohl das Konto Dienste hat.
  function unreachable() { UI.textContent = ""; UI.appendChild(el("p", "note note--warn", I.t("services.unreachable", "The platform's server is not reachable right now."))); }
  function load() {
    if (!tk) { paint(); return Promise.resolve(); }
    return api("/api/me/services").then(function (r) {
      if (r.s === 401) { tk = null; paint(); return; }
      if (r.s !== 200) { unreachable(); return; }
      data = r.j;
      if (dlg) fillLists();
      applyKinds();
      paint();
    }, unreachable);
  }
  I.ready(function () {
    load();
    if (/(^|[?&])add(=|&|$)/.test(location.search)) setTimeout(openAdd, 300);
  });
})();
