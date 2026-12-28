<!-- i18n-src: 3af2243b -->
# Anfragen und Vorschläge

Die zwei öffentlichen Formulare der entrosana-Plattform, die ohne Konto gehen, und die Aufrufe zum Status, die dazugehören.

## Eine Anfrage oder eine Meldung

`POST /api/requests`

| Feld | Regel |
|---|---|
| `name` | 2 bis 120 Zeichen |
| `email` | eine E-Mail-Adresse |
| `kind` | `module`, `track`, `tool`, `service`, `report`, `contribute`, `other`; Unbekanntes wird zu `other` |
| `text` | 10 bis 4’000 Zeichen |
| `org` | bis 200, freiwillig |
| `module` | der Slug eines Moduls, bei `report` und `contribute` |
| `website` | leer lassen; ist das Feld ausgefüllt, gilt der Aufruf als Spam und erhält 202, ohne dass etwas geschieht |

```bash
curl -X POST https://entrosana.app/api/requests -H "Content-Type: application/json" \
  -d '{"name": "…", "email": "…", "kind": "report", "module": "values-and-community", "text": "The worksheet link on page 2 is dead."}'
```

Antwortet 202 mit `{"ok": true, "id": n}`. Anfragen zu einem Modul, einem Track, einem Werkzeug oder einer Dienstleistung gehen an info@entrosana.com; Meldungen und Angebote zur Mitarbeit gehen an sygnif@entrosana.com, mit einem Link zum Modul. Beide Postfächer kann ein grosses Sprachmodell (LLM) lesen. Wer die Anfrage gesendet hat, erhält eine kurze Bestätigung ohne den Text. Anfragen werden 180 Tage aufbewahrt.

## Das Kontaktformular der Website

`POST /api/contact`

Über diesen Aufruf sendet das Formular auf entrosana.com. Die Nachricht geht als Mail an info@entrosana.com, ein Postfach, das ein grosses Sprachmodell (LLM) lesen kann; als Antwortadresse dient die angegebene E-Mail-Adresse. Die Plattform speichert davon nichts.

| Feld | Regel |
|---|---|
| `name` | 2 bis 120 Zeichen |
| `email` | eine E-Mail-Adresse |
| `interest` | worum es geht, bis 120 Zeichen |
| `org` | bis 200, freiwillig |
| `msg` | bis 4’000, freiwillig |
| `website` | leer lassen; ist das Feld ausgefüllt, gilt der Aufruf als Spam und erhält 200, ohne dass etwas geschieht |

Antwortet 200 mit `{"ok": true}`, sobald die Mail übergeben ist. Abgelehnt wird mit 400 ohne Namen, E-Mail-Adresse oder Thema, mit 429, wenn eine [Grenze je Stunde](/reference/errors-and-limits) erreicht ist (bei E-Mail-Adresse, Herkunft und Anschluss zählen die anderen Formulare mit, und das Formular als Ganzes hat eine eigene Grenze), und mit 502, wenn sich die Mail nicht senden liess.

## Ein Vorschlag

`POST /api/contributions`

| Feld | Regel |
|---|---|
| `name` | 2 bis 120 Zeichen auf einer Zeile; abgelehnt, wenn es eindeutig ein Link oder eine E-Mail-Adresse ist oder «entrosana» darin steht ([die Regel für den Namen eines Kontos](/reference/accounts-and-profiles)); unter diesem Namen wird die Arbeit veröffentlicht, ausser Ihr Konto hat schon einen anderen |
| `email` | eine E-Mail-Adresse |
| `title` | 3 bis 160 |
| `area` | `social`, `nature-based`, `technical`, `other` |
| `summary` | 1 bis 4’000 |
| `age_ok` | `true`, wenn der Aufruf nicht mit der E-Mail-Adresse des Vorschlags angemeldet ist: Sie bestätigen, dass Sie mindestens 13 Jahre alt sind. Fehlt es, ist die Antwort 400 mit `"age_required": true` |
| `trail`, `records`, `chain` | seit dem 1. November 2026 ohne Wirkung: Zu einem Vorschlag gehört kein Record Trail mehr, er bleibt in Ihrem Browser (ein `trail` mit mehr als 12’000 Zeichen wird weiterhin abgelehnt) |
| `files` | bis zu 10 Einträge `{"label", "url"}`, Bezeichnung bis 120, Adresse bis 500 |
| `attribution` | `keep` oder `remove` (gilt auch ohne Angabe): ob das Modul unter Ihrem Namen im Katalog bleibt oder mit Ihrem Konto gelöscht wird |
| `website` | leer lassen |

Sind Sie mit derselben E-Mail-Adresse angemeldet, ist der Vorschlag sofort `confirmed`, und das Team erhält eine Mitteilung. Ohne Anmeldung ist er `received`: Ein Link zum Bestätigen geht an die E-Mail-Adresse und gilt eine Stunde; der Vorschlag zählt, sobald dieser Link geöffnet ist. Bleibt er ungeöffnet, wird der Vorschlag nach sieben Tagen gelöscht. Der Link bestätigt nur diesen Vorschlag. Sind die Mails der Plattform für diese Stunde aufgebraucht, ist die Antwort 429, und gespeichert wird nichts. Nimmt der Mailserver die Mail nicht an, steht in der Antwort `"mail": false`: Zu diesem Vorschlag gibt es dann keinen Link. Senden Sie den Vorschlag später noch einmal (die Seite behält das Formular, wie es ist, und bietet «Noch einmal senden» an), oder schreiben Sie an info@entrosana.com, ein Postfach, das ein grosses Sprachmodell (LLM) lesen kann; der Vorschlag ohne Link wird nach sieben Tagen gelöscht. Wer ohne Anmeldung einen Vorschlag sendet, hat damit noch kein Konto. Es entsteht, wenn der Link zum Bestätigen geöffnet wird und es zur E-Mail-Adresse noch keines gab: Der Name, den Sie angegeben haben, geht mit dem Link mit und wird zum Namen des Kontos. Ein Konto, das es schon gibt, wird so nie umbenannt. Fünf in der Stunde je E-Mail-Adresse und je Herkunft und 15 je Anschluss, zusammen mit den anderen Formularen gezählt ([Grenzen](/reference/errors-and-limits)).

```json
{"ok": true, "id": 12, "status": "received", "mail": true, "trail_ok": null}
```

## Status und Rückzug

| Aufruf | Wer | Was er tut |
|---|---|---|
| `GET /api/contributions/<id>` | wer den Vorschlag eingereicht hat, oder das Team | gibt den Vorschlag zurück, mit Status, Zeiten und der letzten Begründung; `own` sagt, ob es Ihr eigener ist |
| `DELETE /api/contributions/<id>` | wer ihn eingereicht hat, oder die Inhaberin oder der Inhaber | löscht einen Vorschlag, der weder angenommen noch veröffentlicht ist; sonst 409 |
| `PATCH /api/contributions/<id>` mit `{"status": "withdrawn", "reason": "…"}` | wer ihn eingereicht hat | zieht ihn zurück, solange er offen ist |
| `PATCH /api/contributions/<id>` mit `{"attribution": "keep"}` | wer ihn eingereicht hat, mit frischem Token | setzt die Namensnennung |

Die Statusseite unter `/contribute/status?id=<id>` zeigt dasselbe, wenn die Person angemeldet ist, die den Vorschlag eingereicht hat. Der Link zum Bestätigen aus der Mail bestätigt den Vorschlag und nennt ihn, meldet aber kein Gerät an.
