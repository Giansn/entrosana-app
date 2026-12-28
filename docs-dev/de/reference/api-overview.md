<!-- i18n-src: 53de2d33 -->
# API im Überblick

Die API der entrosana-Plattform liegt unter `https://entrosana.app/api/`. Was die Seiten auf dem Server abfragen, speichern oder ändern, läuft über diese API; das alles können Sie also auch aus einem Skript tun. Nicht dabei sind Projekte und Record Trail: Beides liegt nur in Ihrem Browser.

## Grundregeln

- **JSON hinein, JSON heraus.** Senden Sie `Content-Type: application/json`; Antworten sind JSON mit einem Statuscode. Ausnahmen sind Dateien und Profilbilder: Beim Hochladen einer Datei sind ihre Bytes der Body, und beim Lesen kommt die Datei oder das Bild als Bytes zurück.
- **Fehler** haben einen Statuscode und einen Body `{"error": "…"}` mit dem Grund in einfachem Englisch. Siehe [Fehler und Grenzen](/reference/errors-and-limits).
- **Öffentliches lesen Sie ohne Token.** Aufrufe für ein Konto senden `Authorization: Bearer <token>`, siehe [Authentifizierung](/reference/authentication).
- **Zeiten** stehen im Format ISO 8601 in UTC, zum Beispiel `2026-09-11T14:02:10.421Z`.
- **Kennungen** sind ganze Zahlen für Konten, Vorschläge, Dienste, Dateien und Journaleinträge; Module haben einen Slug, einen Kurznamen für die Webadresse, zum Beispiel `values-and-community`.
- **Noch keine Versionen.** Die API ändert sich mit der Plattform; was sich wann geändert hat, steht unter [Änderungen](/changelog).

## Ein erster Aufruf

```bash
curl https://entrosana.app/api/healthz
```

```json
{"ok": true, "db": "ok", "migrations": 20}
```

## Die Ressourcen

| Seite | Inhalt |
|---|---|
| [Authentifizierung](/reference/authentication) | Anmeldelinks, Token, Geräte, frische Token |
| [Konten und Profile](/reference/accounts-and-profiles) | `/api/me`, öffentliche Profile, Journal, Bewerbungen, Einladungen, Daten herunterladen, Konto löschen |
| [Module und Punkte](/reference/modules-and-points) | Ihre Module, Bearbeiten, Beitragende, Punkte, Suche, Angaben zum Katalog |
| [Dienste und Hooks](/reference/services-and-hooks) | Prüfungen, Lebenszeichen, Erneuern der Adresse |
| [Dateien](/reference/files) | hochladen, auflisten, teilen, löschen |
| [Anfragen und Vorschläge](/reference/requests-and-proposals) | die öffentlichen Formulare |
| [Endpunkte des Teams](/reference/team-endpoints) | Vorschläge prüfen, Entscheide, Mitglieder |
| [Fehler und Grenzen](/reference/errors-and-limits) | Statuscodes und Grenzen je Stunde |

## Öffentlich, ohne Token

| Aufruf | Worum es geht |
|---|---|
| `GET /api/healthz` | `{"ok": true, "db": "ok", "migrations": n}`; 503 mit `"db": "fail"`, wenn die Datenbank nicht antwortet |
| `GET /api/modules/meta` | Beitragende und Punkte je Modul, nach Slug |
| `GET /api/points` | die Zahl der Punkte je Modul und, wenn Sie angemeldet sind, Ihre eigenen Punkte |
| `GET /api/search?q=…` | Personen, öffentliche Journaleinträge und veröffentlichte Module |
| `GET /api/profiles/<id>`, `GET /api/profiles/slug/<name>` | ein öffentliches Profil |
| `GET /api/avatars/<id>` | ein Profilbild, solange die öffentliche Seite des Kontos eingeschaltet und nicht aus der Öffentlichkeit genommen ist |
| `GET /api/files/<account>/<file>/<name>` | eine öffentliche Datei, solange ihr Konto nicht aus der Öffentlichkeit genommen ist |
| `GET`, `POST /api/hooks/<key>` | ein Lebenszeichen |
| `POST /api/requests` | eine Anfrage oder eine Meldung |
| `POST /api/contributions` | ein Vorschlag |
| `POST /api/verify/request` | ein Anmeldelink |

> **Note:** Hinter der API steht ein einziger Server in der Schweiz, hinter Cloudflare. Gehen Sie sorgsam mit ihm um: Die Grenzen unter [Fehler und Grenzen](/reference/errors-and-limits) sind für eine Klasse hinter einem gemeinsamen Internetanschluss gedacht, nicht für Lasttests.
