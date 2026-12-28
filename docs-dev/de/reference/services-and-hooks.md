<!-- i18n-src: f91507db -->
# Dienste und Hooks

Ihre Liste der Dienste, die Prüfungen der entrosana-Plattform und die Adressen für Lebenszeichen. Alle Aufrufe brauchen ein Bearer-Token, nur der Hook selbst nicht.

## Liste

`GET /api/me/services`

```json
{"items": [{"id": 7, "name": "Nightly sync", "what": "", "group": "Jobs", "place": "oneshot", "kind": "webhook", "interval": 240,
            "target_hint": null, "state": "ok", "status": "heartbeat 12 min ago · ok, 642311b, 0 new", "checked": "…", "ms": null, "beat": "…", "created": "…", "paused": false}],
 "team": false, "machine": null,
 "kinds": ["webhook"], "outbound": false, "groups": ["Public", "LAN and tailnet", "Data", "Jobs"],
 "places": ["via tunnel", "cloudflared", "LAN", "tailnet", "container only", "oneshot", "cloud", "on site"], "intervals": [5, 15, 60, 240, 1440], "max": 30}
```

`kinds` enthält, was dieses Konto eintragen darf, und `outbound` sagt, ob ihm Prüfungen offenstehen, die vom Server der Plattform aus eine Verbindung aufbauen (`url`, `mcp`, `tcp`, `tls`). Zurzeit sind sie dem Team vorbehalten, also der Inhaberin oder dem Inhaber und den Prüfenden: Sie erhalten alle fünf Arten und `true`, jedes andere Konto erhält `["webhook"]` und `false`. Steht eine solche Prüfung in einem Konto, dem Prüfungen nicht offenstehen, enthält der Eintrag `"paused": true`, den Zustand `wait` und den Status «not checked at present», und der Zeitgeber lässt ihn aus.

`state` ist `ok`, `warn`, `off` oder `wait`. `status` ist immer auf Englisch; enthält er mehr als Zahlen, steht `say` daneben, wie bei den [Fehlern](/reference/errors-and-limits). `target_hint` zeigt von einer Webadresse nur Schema und Host, nie den Pfad, und bei einem Port oder Zertifikat das ganze Ziel. Das Team liest die ganze Adresse der Dienste aller Konten über `GET /api/services` (siehe [Endpunkte des Teams](/reference/team-endpoints)). Für die Inhaberin oder den Inhaber enthält `machine` die Momentaufnahme des Rechners, auf dem die Plattform läuft: `{"host", "read", "services": [{"group", "name", "what", "where", "state", "status", "flag"}]}`.

## Eintragen

`POST /api/me/services`

| Feld | Regel |
|---|---|
| `name` | 2 bis 80 Zeichen, Pflicht |
| `check` | wie geprüft wird, siehe unten, Pflicht |
| `what` | bis 160 |
| `group` | ein Wert aus `groups` |
| `place` | ein Wert aus `places` |
| `interval` | ein Wert aus `intervals`, in Minuten; ohne Angabe 60 |

Das Feld `check` nennt Art und Ziel in einer Zeichenfolge:

| Form | Art |
|---|---|
| `url:https://host/path` | Adresse; http oder https, ohne Zugangsdaten darin |
| `mcp:https://host/mcp` | MCP-Server, Streamable HTTP |
| `tcp:host:port` | Port, 1 bis 65535 |
| `tls:host` oder `tls:host:port` | Zertifikat, ohne Angabe Port 443 |
| `webhook:` | Lebenszeichen, ohne Ziel |

```bash
curl -X POST https://entrosana.app/api/me/services -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"name": "nightly export", "check": "webhook:", "group": "Jobs", "place": "oneshot", "interval": 240}'
```

```json
{"ok": true, "item": {…}, "hook_url": "https://entrosana.app/api/hooks/EcJEZwnZgpxwi4XNIjmkIzRV6yeVgml2ENb2Qa1AK2Q"}
```

`hook_url` steht nur hier und in der Antwort auf das Erneuern, und nur bei einem Lebenszeichen. Eine Prüfung aus einem Konto, dem Prüfungen nicht offenstehen, erhält die Antwort 403 «checks that connect from our server are for the team at present; a heartbeat works for every account», bevor ein Name aufgelöst wird. Bei einer Prüfung läuft die erste, bevor die Antwort zurückkommt; `item` enthält deshalb schon ein Ergebnis. Laufen in diesem Moment bereits sechs Prüfungen, steht in `item` «not checked yet», und der Zeitgeber startet die erste Prüfung innert einer Minute. Nach 30 Versuchen in einer Stunde antwortet das Eintragen mit 429. Private Ziele werden mit 400 abgelehnt, ausser beim Konto der Inhaberin oder des Inhabers. Der Host wird aufgelöst, und seine Adressen werden geprüft: Auch ein öffentlicher Name, der in einen privaten Bereich zeigt, wird abgelehnt. Die eigenen Adressen des Servers gelten als privat, auch die öffentlichen. Bis zu 30 Dienste je Konto, darüber 409.

## Ändern, prüfen, erneuern, entfernen

| Aufruf | Was er tut |
|---|---|
| `PATCH /api/me/services/<id>` | ändert `name`, `what`, `group`, `place`, `interval`; Art und Ziel lassen sich nicht ändern, dafür müssen Sie den Dienst entfernen und neu eintragen; 403 für eine Prüfung in einem Konto, dem Prüfungen nicht offenstehen |
| `POST /api/me/services/<id>/check` | prüft sofort und gibt `item` zurück; für Konten, denen Prüfungen offenstehen, zurzeit das Team (sonst 403); 60 in der Stunde je Konto; 429, wenn bereits sechs Prüfungen laufen; nicht für Lebenszeichen |
| `POST /api/me/services/<id>/rotate` | nur Lebenszeichen: eine neue Adresse in `hook_url`, die alte gilt sofort nicht mehr |
| `DELETE /api/me/services/<id>` | entfernt den Dienst |

## Das Lebenszeichen (ohne Token)

`GET` oder `POST /api/hooks/<key>`, ohne Token. Ein Text `status` mit bis zu 120 Zeichen wird gespeichert: als `?status=…` oder als JSON `{"status": "…"}` im Body.

```bash
curl -fsS "https://entrosana.app/api/hooks/<key>?status=ok"
```

```json
{"ok": true, "service": "nightly export", "received": "2026-09-11T03:17:04.101Z"}
```

Bei einem unbekannten Schlüssel ist die Antwort 404; je Adresse gehen 600 Aufrufe in der Stunde, darüber ist die Antwort 429. Der Zustand richtet sich nach dem Abstand: `ok` innerhalb davon, `warn` bis zum doppelten Abstand, danach `off`.

## Wie Prüfungen laufen

Ein Zeitgeber auf dem Server der Plattform startet jede Minute die fälligen Prüfungen, höchstens drei gleichzeitig, für die Konten, denen Prüfungen offenstehen. Eine Prüfung wartet bis zu acht Sekunden auf eine Antwort, und von der Antwort eines MCP-Servers wird höchstens 1 MB gelesen. Jede Prüfung löst den Host neu auf. Ist eine seiner Adressen privat, wird er abgelehnt (ausser beim Konto der Inhaberin oder des Inhabers), und der Dienst steht auf `off`, mit dem Grund; sonst geht die Verbindung genau an die Adressen, die geprüft wurden. Die Prüfung einer Webadresse folgt bis zu fünf Weiterleitungen; jedes neue Ziel wird auf dieselbe Weise geprüft. Gespeichert wird je Dienst: letzter Zustand, letzter Statustext, Zeit und Dauer.
