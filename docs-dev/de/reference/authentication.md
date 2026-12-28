<!-- i18n-src: 57751b53 -->
# Authentifizierung

Angemeldet wird mit einem Link per E-Mail, auch für die API. Ein Link erzeugt ein Token für ein Gerät; dieses Token senden Sie danach mit.

## Token holen

**1. Link anfordern.**

```bash
curl -X POST https://entrosana.app/api/verify/request \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.org", "purpose": "login", "age_ok": true}'
```

```json
{"ok": true, "sent": true}
```

Die Antwort ist 202, ob es zur E-Mail-Adresse ein Konto gibt oder nicht. `purpose` muss `login` sein: ein Anmeldelink, 20 Minuten gültig; bei jedem anderen Wert ist die Antwort 400. `age_ok: true` ist Pflicht (sonst 400 mit `"age_required": true`); es wird nicht gespeichert. Die Mail grüsst ohne Namen («Guten Tag»), wie jede Mail, die die Plattform an eine Person sendet. Das freiwillige Feld `name` (eine Zeile, nach [der Regel für den Namen eines Kontos](/reference/accounts-and-profiles)) wird zum Namen des Kontos, wenn der Link geöffnet und die E-Mail-Adresse damit zum ersten Mal bestätigt wird; ein Konto, das es schon gibt, behält seinen Namen. Das freiwillige Feld `ui_lang` (`en` oder `de`) bestimmt die Sprache der Mail; hat das Konto zu dieser E-Mail-Adresse schon eine Sprache, gilt diese. An eine E-Mail-Adresse gehen höchstens drei Links innert 20 Minuten, getrennt von den anderen Formularen gezählt (ein Vorschlag, eine Anfrage oder eine Einladung mit Ihrer E-Mail-Adresse verbraucht sie nicht); ein Link, der geöffnet wurde oder sich nicht senden liess, zählt nicht. Darüber enthält die Antwort `"reason": "address"`. Ein Internetanschluss erhält fünf Links in der Stunde, danach Links aus einem Vorrat von 30 in der Stunde, den sich alle Anschlüsse teilen. Alle Anmeldelinks zusammen: 60 in der Stunde. Über einer Grenze ist die Antwort 429, und gespeichert wird nichts; 502 bedeutet, dass der Mailserver die Mail nicht angenommen hat. Eine E-Mail-Adresse ist genau ein Postfach: Leerzeichen, die Zeichen `, ; : < > " ( ) [ ] \`, die Folge `=?` (ein kodiertes Wort) und Steuerzeichen oder unsichtbare Zeichen werden mit 400 abgelehnt, und Adressen mit einem `+tag` (`you+tag@example.org`) zählen zusammen, getrennt von `you@example.org`.

**2. Link öffnen.** Er führt auf `/me?verify=<token>`. Steht am Ende der Adresse unten `&ui_lang=de`, wird Deutsch die Sprache eines Kontos, das noch keine hat. Die Seite ruft auf:

```bash
curl "https://entrosana.app/api/verify?token=<token>"
```

```json
{"ok": true, "token": "…", "expires": "2026-10-11T14:02:10.421Z", "confirmed": 0, "proposal": null,
 "actor": {"id": 12, "email": "you@example.org", "name": "…", "created": "…", "roles": ["contributor"], "standing": "contributor"}}
```

Ein Link funktioniert einmal. Ein Konto gibt es ab dem ersten Link, der für seine E-Mail-Adresse geöffnet wird; vorher gibt es darunter weder ein Konto noch eine öffentliche Seite noch ein Suchergebnis. Ein Link, der für einen Vorschlag gesendet wurde, bestätigt diesen Vorschlag und keinen anderen: `confirmed` ist dann 1, bei einem Anmeldelink 0.

Was ein Link tut, hängt davon ab, wofür er gesendet wurde. Ein Anmeldelink und ein Einladungslink geben ein Token zurück. Der Link zum Bestätigen eines Vorschlags gibt `"token": null`, `"actor": null` und `"proposal": {"id", "title"}` zurück; um den Vorschlag danach zu lesen, melden Sie sich an. Ein Einladungslink antwortet 410, sobald es zu seiner E-Mail-Adresse ein Konto gibt. Bevor er ein Konto anlegt, braucht er dieselbe Bestätigung wie das Formular zum Anmelden: `GET /api/verify?token=…&age_ok=1`. Ohne `age_ok=1` ist die Antwort 409 mit `"age_required": true`, und der Link ist nicht verbraucht; die Kontoseite fragt dann nach und wiederholt den Aufruf. Eine Antwort 410 enthält `reason`: `used`, `expired`, `void` (eine Einladung, zu deren E-Mail-Adresse es ein Konto gibt) oder `unknown`.

**3. Token senden.** Bei jedem Aufruf für ein Konto:

```
Authorization: Bearer <token>
```

Das Token gilt 30 Tage, je Gerät. Es verlängert sich durch Benutzen nicht; der Ablauf steht seit der Anmeldung fest. Die entrosana-Plattform speichert davon nur einen Hash.

## Geräte

| Aufruf | Was er tut |
|---|---|
| `GET /api/me/devices` | Ihre Sitzungen: `{"items": [{"id", "created", "expires", "last_used", "current"}]}` |
| `DELETE /api/me/devices/<id>` | beendet eine Sitzung |
| `DELETE /api/me/devices?all=1` | beendet alle Sitzungen, auch diese |
| `DELETE /api/me/token` | meldet dieses Gerät ab |

Meldet sich ein Gerät bei einem bestehenden Konto an, erhält die E-Mail-Adresse des Kontos eine Mail mit Zeit und grober Herkunft.

## Frisches Token

Zwei Handlungen brauchen ein Token, das jünger als 15 Minuten ist: `DELETE /api/me` und das Ändern der Namensnennung bei einem Vorschlag. Mit einem älteren Token hat die Antwort den Status 409 und enthält:

```json
{"error": "fresh sign-in required: open a new link from your mail on this device, then erase", "fresh_required": true}
```

Fordern Sie einen neuen Link an, öffnen Sie ihn, und wiederholen Sie den Aufruf mit dem neuen Token. `DELETE /api/me` muss im Body ausserdem das Konto nennen; wie, steht unter [Konten und Profile](/reference/accounts-and-profiles).

## Zugang des Teams

Die Konsole der Inhaberin oder des Inhabers benutzt ein Dienst-Token, gesendet als `X-Entrosana-Token`. Es liegt auf dem Server der Plattform, und ein Konto kann es nicht erhalten. Die Endpunkte des Teams nehmen dieses Token an oder ein Bearer-Token eines Kontos mit der Rolle «Prüfende/r» oder «Inhaber/in».
