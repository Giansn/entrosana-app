<!-- i18n-src: 260e5288 -->
# Dateien

Jedes Konto hat bis zu 400 MB auf dem Server der entrosana-Plattform: bis zu 200 Dateien mit je bis zu 50 MB. Alle Aufrufe brauchen ein Bearer-Token, nur das Lesen einer öffentlichen Datei nicht.

## Liste

`GET /api/me/files`

```json
{"ok": true, "items": [{"id": 3, "name": "worksheet-a.pdf", "label": "Worksheet A", "type": "application/pdf", "size": 184220, "public": true, "created": "…", "sha256": "…", "url": "/api/files/12/3/worksheet-a.pdf"}],
 "used": 184220, "quota": 419430400, "max_file": 52428800, "where": "on the platform's server in Switzerland"}
```

## Hochladen

`PUT /api/me/files` mit den Bytes der Datei als Body. Name und Titel stehen in Headern, sonst muss nichts kodiert werden:

| Header | Bedeutung |
|---|---|
| `Content-Type` | die Art der Datei |
| `Content-Length` | die Grösse in Bytes, Pflicht |
| `X-File-Name` | der Dateiname, URL-kodiert. Die Endung bestimmt die Art. Unsichtbare Zeichen und Zeichen, die die Leserichtung umkehren, werden vor dem Speichern aus Name und Titel entfernt. Die Verbindungszeichen für Persisch, Arabisch, indische Schriften und Emojis bleiben |
| `X-File-Label` | ein Titel mit bis zu 60 Zeichen, URL-kodiert, freiwillig |
| `X-Public` | `1` für eine öffentliche Datei, sonst ist sie privat |

```bash
curl -X PUT https://entrosana.app/api/me/files -H "Authorization: Bearer $T" \
  -H "Content-Type: application/pdf" -H "X-File-Name: worksheet-a.pdf" -H "X-File-Label: Worksheet%20A" -H "X-Public: 1" \
  --data-binary @worksheet-a.pdf
```

Antwortet 201 mit `item`, `used` und `quota`. Abgelehnt wird mit 400, wenn der Name fehlt, wenn er sich nicht dekodieren lässt oder wenn die Datei leer ist, mit 411 ohne Längenangabe, mit 413 über 50 MB oder über dem Speicherplatz des Kontos, mit 415 bei einer Endung, die nicht angenommen wird (die Antwort zählt die erlaubten auf), mit 409 bei 200 Dateien und mit 429 nach 60 hochgeladenen Dateien oder 120 Änderungen des Kontos in einer Stunde. Kommen weniger Bytes an als angekündigt, wird die Datei verworfen, und die Antwort ist 400.

## Ändern und löschen

| Aufruf | Was er tut |
|---|---|
| `PATCH /api/me/files/<id>` | `public`, entweder `true` oder `false` (bei allem anderen ist die Antwort 400), `label` bis 60, `name` mit derselben Endung |
| `DELETE /api/me/files/<id>` | löscht sie, antwortet mit `used` und `quota` |

Jedes Hochladen, jedes Löschen und jede Änderung, die etwas bewirkt (`now public`, `now private`, `label changed`, `renamed`), schreibt eine Zeile in die Aufzeichnung der Plattform, mit der Nummer der Datei und ohne ihren Namen, Titel oder Inhalt.

## Lesen (öffentliche Dateien ohne Token)

`GET /api/files/<account>/<file>/<name>` sendet die Bytes mit der gespeicherten Art und einem Namen zum Herunterladen. `<name>` muss der Name der Datei sein, URL-kodiert, wie ihn `url` in der Liste zeigt. Bei jedem anderen Namen ist die Antwort 404, eine Datei lässt sich also nicht finden, indem man Nummern durchzählt. Eine private Datei liest nur das Konto, dem sie gehört, mit seinem Token. Alle anderen erhalten 404, auch das Team der Plattform. Hat das Team ein Konto aus der Öffentlichkeit genommen, gilt dasselbe für dessen öffentliche Dateien. Öffentliche Dateien bleiben fünf Minuten lang im Zwischenspeicher des Auslieferungsnetzes und der Browser, private nie. Der Link zu einer Datei, die eben privat gestellt, umbenannt oder gelöscht wurde, kann deshalb noch etwa fünf Minuten lang antworten, ebenso der Link zu einer öffentlichen Datei, deren Konto eben aus der Öffentlichkeit genommen wurde.

> **Note:** Die Dateien gehen jede Nacht ins verschlüsselte Archiv. Eine gelöschte Datei ist dort spätestens nach etwa sieben Wochen verschwunden, ältere Kopien ausserhalb dieses Archivs können sie noch enthalten ([Was wir speichern, und wie lange](/privacy/retention)).
