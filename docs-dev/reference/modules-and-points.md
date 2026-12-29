# Modules and points

Published modules are catalogue entries with contributors. This page covers editing them, their contributors, points, search and the public meta data.

## Your modules

`GET /api/me/modules` lists the modules you contribute to; for the owner, every module.

```json
{"items": [{"slug": "values-and-community", "title": "…", "who": "…", "lede": "…", "about": "…", "note": null, "meta": "…",
            "state": "development", "track": "…", "area": "social", "updated": "2026-09-10", "by": "…",
            "facts": [["Age", "10 to 12"]], "gets": ["Worksheet A"], "contributors": [{"id": 12, "name": "…"}], "points": 3, "url": "/modules/values-and-community"}],
 "team": false}
```

`GET /api/me/modules/<slug>` returns one as `{"item": …}`; 403 when you are not a contributor of it.

## Edit a module

`PATCH /api/me/modules/<slug>` with any of the fields. The catalogue file is rewritten at once and `updated` is stamped. While the team holds your account out of [public view](/get-started/set-up-your-profile#report-a-page-or-a-file) the call answers 403; other contributors and the owner can still change the module.

| Field | Rule |
|---|---|
| `title` | 3 to 160 characters |
| `who` | up to 160 |
| `lede` | up to 300 |
| `about` | up to 4000 |
| `note` | up to 2000, empty clears |
| `state` | `idea`, `development` or `finished` |
| `meta` | up to 160, empty clears |
| `facts` | up to 12 pairs `[label, value]`, label up to 60, value up to 200; pairs with an empty side are dropped |
| `gets` | up to 8 lines, each up to 200 characters |

A text over its limit answers 400 and changes nothing.

```bash
curl -X PATCH https://entrosana.app/api/me/modules/values-and-community -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"state": "finished", "facts": [["Age", "10 to 12"], ["Duration", "2 lessons"]]}'
```

## Contributors

| Call | What it does |
|---|---|
| `POST /api/me/modules/<slug>/contributors` | `{"email": "…"}`; the address must belong to an account with contributor standing and a name; answers the module with the new list |
| `DELETE /api/me/modules/<slug>/contributors/<id>` | removes one; a module keeps at least one contributor |

## Points

`POST /api/modules/<slug>/point` toggles your point on the module: the first call gives it, the second takes it back. Needs a token; 120 changes an hour per account. Answers `{"ok": true, "points": n, "mine": true}`.

`GET /api/points`, public, returns `{"counts": {"<slug>": n}, "mine": ["<slug>"]}`; `mine` is empty without a token.

## Catalogue meta, public

`GET /api/modules/meta` returns, per slug, the contributors and the point count:

```json
{"items": {"values-and-community": {"contributors": [{"id": 12, "name": "…", "page": true, "kind": "person"}], "points": 3}}}
```

`page` says whether the contributor has a public page: switched on, and not on hold by the team; the cards link the name only then, and only then the entry carries `id`, the account number, and `kind`, what that page presents (`person` or `organisation`): `{"name": "…", "page": false}` otherwise. Beside the name of an organisation the platform prints the word. The card texts themselves are in the catalogue file the pages load; this call carries only what changes without a publication.

## Search, public

`GET /api/search?q=<text>` with at least two characters:

```json
{"ok": true, "people": [{"id", "name", "kind", "line", "href"}], "journal": [{"id", "text", "name", "kind", "created", "href"}], "modules": [{"title", "name", "kind", "href"}]}
```

Only public things are searched: accounts whose public page is on and not on hold, their public journal entries, and published modules. Upper and lower case and accents do not count: `muller` finds «Müller». `kind` is what the account's public page presents, `person` or `organisation`; a module carries it only while its author's page is on. `line` is role and organisation or school for a person, the place for an organisation. With `&lang=<code>` the place comes in that language where the organisation has given it; `line_lang` names the language it came in, if that is known. The line about a person or an organisation is searched in every language. 1200 searches an hour per origin. The entrosana platform does not log the query.
