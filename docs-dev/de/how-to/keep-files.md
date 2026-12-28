<!-- i18n-src: 8332e2e1 -->
# Dateien im Konto aufbewahren

Jedes Konto hat 400 MB auf dem Server der entrosana-Plattform in der Schweiz: für die Dateien Ihrer Module, für Arbeitsblätter und für alles, worauf Sie in einem Vorschlag verlinken möchten.

## Schritte

1. Öffnen Sie [Ihre Kontoseite](https://entrosana.app/me), Reiter **Meine Arbeit**, Abschnitt **Dokumente**.
2. Drücken Sie **Eine Datei hochladen**, wählen Sie die Datei, geben Sie ihr einen Titel, und drücken Sie **Hochladen**. Bis 50 MB je Datei, 200 Dateien je Konto.
3. Entscheiden Sie bei jeder Datei, ob sie **öffentlich** ist. Eine öffentliche Datei hat einen Link, den jede Person öffnen kann; eine private gibt die Plattform nur Ihnen heraus, wenn Sie angemeldet sind. Auch dem Team bietet sie keinen Weg, eine private Datei zu öffnen; wer den Server verwaltet, könnte sie technisch lesen.
4. Über **Bearbeiten** in der Zeile einer Datei ändern Sie ihren Titel, stellen sie öffentlich oder privat oder löschen sie. Eine gelöschte Datei ist sofort aus Ihrem Konto verschwunden und spätestens nach etwa sieben Wochen auch aus dem nächtlichen Archiv; ältere Kopien ausserhalb dieses Archivs können sie noch enthalten ([Was wir speichern, und wie lange](/privacy/retention)).

## Erlaubte Dateien

`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.md`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`, `.zip`.

Andere Dateien werden abgelehnt; die Meldung nennt alle erlaubten Endungen. Umbenennen lässt sich eine Datei nur über die API; ihre Endung behält sie auch dort.

## Links

Der Link einer öffentlichen Datei hat die Form `https://entrosana.app/api/files/<account>/<file>/<name>`. Verwenden Sie ihn in einem Vorschlag oder auf der Seite eines Moduls. Er funktioniert nicht mehr, wenn Sie die Datei löschen, umbenennen oder privat stellen: Der Link enthält den Namen der Datei; mit einem anderen Namen meldet die Plattform 404 (nicht gefunden). Für andere funktioniert er auch nicht, solange das Team Ihr Konto [aus der Öffentlichkeit genommen](/get-started/set-up-your-profile#seite-oder-datei-melden) hat. Bei einer privaten Datei sehen alle ausser Ihnen dieselbe Meldung. Beachten Sie: Eine Kopie, die abgerufen wurde, als die Datei öffentlich war, kann danach noch etwa fünf Minuten ausgeliefert werden.

> **Note:** Jedes Hochladen, Ändern und Löschen einer Datei ist eine Zeile in der Aufzeichnung der Plattform, mit der Nummer der Datei und ohne ihren Inhalt.
