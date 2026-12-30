<!-- i18n-src: 15ac3321 -->
# Module und Punkte

Veröffentlichte Module sind Einträge im Katalog, an denen Beitragende arbeiten. Diese Seite beschreibt das Bearbeiten, die Beitragenden, die Punkte, die Suche und die öffentlichen Angaben zum Katalog.

## Deine Module

`GET /api/me/modules` listet die Module auf, an denen du mitarbeitest, beim Gründer jedes Modul.

```json
{"items": [{"slug": "values-and-community", "title": "…", "who": "…", "lede": "…", "about": "…", "note": null, "meta": "…",
            "state": "development", "track": "…", "area": "social", "updated": "2026-09-10", "by": "…",
            "facts": [["Age", "10 to 12"]], "gets": ["Worksheet A"], "contributors": [{"id": 12, "name": "…"}], "points": 3, "url": "/modules/values-and-community"}],
 "team": false}
```

`GET /api/me/modules/<slug>` gibt eines als `{"item": …}` zurück. 403, wenn du nicht daran mitarbeitest.

## Modul bearbeiten

`PATCH /api/me/modules/<slug>` mit einem oder mehreren dieser Felder. Die Katalogdatei wird sofort neu geschrieben, und `updated` erhält das Datum. Hat das Team dein Konto [aus der Öffentlichkeit genommen](/get-started/set-up-your-profile#seite-oder-datei-melden), antwortet der Aufruf 403. Andere Beitragende und der Gründer können das Modul weiterhin ändern.

| Feld | Regel |
|---|---|
| `title` | 3 bis 160 Zeichen |
| `who` | bis 160 |
| `lede` | bis 300 |
| `about` | bis 4’000 |
| `note` | bis 2’000, eine leere Zeichenfolge leert das Feld |
| `state` | `idea`, `development` oder `finished` |
| `meta` | bis 160, eine leere Zeichenfolge leert das Feld |
| `facts` | bis zu 12 Paare `[label, value]`, Bezeichnung bis 60, Wert bis 200. Paare mit einer leeren Seite fallen weg |
| `gets` | bis zu 8 Zeilen, je bis 200 Zeichen |

Ist ein Text länger als erlaubt, ist die Antwort 400, und nichts ändert sich.

```bash
curl -X PATCH https://entrosana.app/api/me/modules/values-and-community -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"state": "finished", "facts": [["Age", "10 to 12"], ["Duration", "2 lessons"]]}'
```

## Beitragende

| Aufruf | Was er tut |
|---|---|
| `POST /api/me/modules/<slug>/contributors` | `{"email": "…"}`. Die E-Mail-Adresse muss zu einem Konto mit dem Stand «Beitragende» und einem Namen gehören. Antwortet mit dem Modul samt der neuen Liste |
| `DELETE /api/me/modules/<slug>/contributors/<id>` | entfernt eine Person, mindestens eine bleibt immer |

## Punkte

`POST /api/modules/<slug>/point` schaltet deinen Punkt für das Modul um: Der erste Aufruf gibt ihn, der zweite nimmt ihn zurück. Braucht ein Token, 120 Änderungen in der Stunde je Konto. Antwortet `{"ok": true, "points": n, "mine": true}`.

`GET /api/points` geht auch ohne Token und gibt `{"counts": {"<slug>": n}, "mine": ["<slug>"]}` zurück, ohne Token ist `mine` leer.

## Angaben zum Katalog (ohne Token)

`GET /api/modules/meta` gibt je Slug die Beitragenden und die Zahl der Punkte zurück:

```json
{"items": {"values-and-community": {"contributors": [{"id": 12, "name": "…", "page": true, "kind": "person"}], "points": 3}}}
```

`page` sagt, ob die beitragende Person eine öffentliche Seite hat: eingeschaltet und nicht vom Team aus der Öffentlichkeit genommen. Nur dann verlinken die Karten den Namen, und nur dann enthält der Eintrag `id`, die Kontonummer, und `kind`, was die Seite vorstellt (`person` oder `organisation`). Sonst lautet er `{"name": "…", "page": false}`. Neben den Namen einer Organisation schreibt die Plattform «Organisation». Die Texte der Karten selbst stehen in der Katalogdatei, die die Seiten laden. Dieser Aufruf enthält nur, was sich ohne eine Veröffentlichung ändert.

## Suche (ohne Token)

`GET /api/search?q=<text>` mit mindestens zwei Zeichen:

```json
{"ok": true, "people": [{"id", "name", "kind", "line", "href"}], "journal": [{"id", "text", "name", "kind", "created", "href"}], "modules": [{"title", "name", "kind", "href"}]}
```

Durchsucht wird nur Öffentliches: Konten, deren öffentliche Seite eingeschaltet und nicht aus der Öffentlichkeit genommen ist, deren öffentliche Journaleinträge und veröffentlichte Module. Gross- und Kleinschreibung, Umlautpunkte und Akzente zählen nicht: `muller` findet «Müller». `kind` ist, was die öffentliche Seite des Kontos vorstellt, `person` oder `organisation`. Ein Modul enthält es nur, solange die Seite der Person eingeschaltet ist, von der es stammt. `line` ist bei einer Person Rolle und Organisation oder Schule, bei einer Organisation der Ort. Mit `&lang=<code>` kommt der Ort in dieser Sprache, wenn die Organisation ihn darin angegeben hat. `line_lang` nennt die Sprache, in der er kommt, wenn sie bekannt ist. Die Zeile über eine Person oder eine Organisation wird in jeder Sprache durchsucht. 1’200 Suchen in der Stunde je Herkunft. Die entrosana-Plattform protokolliert den Suchtext nicht.
