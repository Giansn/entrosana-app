# Accounts and profiles

Everything about the signed-in account, its public page, journal, applications and invitations. All calls need a bearer token unless marked public.

## Who am I

`GET /api/me`

```json
{"id": 12, "kind": "email", "email": "you@example.org", "name": "Anna Meier", "created": "2026-11-03T08:15:00.000Z",
 "roles": ["contributor"], "standing": "contributor", "slug": "anna-meier", "public_page": false, "ui_lang": "de", "hold": null,
 "profile": {"org": "", "role": "teacher", "about": "", "bio": "", "place": "", "contact": "", "website": "", "langs": ["de"]},
 "text_lang": "en", "texts": {"de": {"about": "", "place": "", "bio": ""}}, "avatar": null}
```

`standing` is derived from the roles: owner, reviewer, contributor, or collector when none is set.

`hold` is `null`, or `{"since", "reason"}` while the team keeps what the account shows out of [public view](/get-started/set-up-your-profile#report-a-page-or-a-file). No call sets or lifts a hold.

`about`, `place` and `bio` in `profile` are the first version of these three texts. `text_lang` is its language, or `null` as long as nobody has said it; `texts` holds the other versions by language code, the oldest first.

## Change the profile

`PATCH /api/me` with any of the fields; absent fields stay as they are, an empty string clears a field, except the name.

| Field | Rule |
|---|---|
| `name` | 2 to 120 characters on one line. Refused when it is clearly a link or an address: with `https://` or another scheme, with `www.`, with a path behind a dotted word (`evil-example.com/login`, also `St.Gallen/Rotmonten`: put a space after the full stop), or an e-mail address; the answer names the part. Titles and initials are fine (`Prof.Dr. Anna Meier`, `h.meier`). Refused as well: a name with the word «entrosana», which only the team's accounts carry, and a word that mixes Latin letters with letters of another alphabet that look the same, such as Cyrillic. Invisible characters are removed, except the joining characters that Persian, Arabic and Indic spelling and emoji need. To send an invitation, the name must also pass the stricter rule for texts that reach someone else's mailbox: no dotted word that can be read as a web address (`h.meier`, `evil-example.com`) |
| `org` | up to 200 |
| `role` | one of `teacher`, `school-head`, `student`, `parent`, `social-worker`, `developer`, `researcher`, `other` |
| `about` | up to 280 |
| `bio` | up to 4000 |
| `place` | up to 120 |
| `text_lang` | the language `about`, `place` and `bio` are in: a language code from the entrosana platform's list; `null` or an empty string says that it is not known. 400 if another version already has this language |
| `texts` | `about`, `place` and `bio` in further languages, by language code: `{"de": {"bio": "…"}, "es": null}`. What is absent stays as it is, `null` removes a version, and the code in `text_lang` means the first version. Up to five versions together; without `text_lang` there can be no second one |
| `text_lang_was` | optional: the language the first version had when you last read it, or `null`. If another version comes first by now, the answer is 409 and nothing is written; without this field, `about`, `place`, `bio` and `text_lang` go to whichever version is first |
| `contact` | an e-mail address for the public page and nothing after it, so no `?subject=…` or `?cc=…`; one at entrosana is for the team, and a word that mixes two alphabets is refused as in a name |
| `website` | an `https://` address, by the rule for a link's `url` in [Portfolio: button, links, works, sections, kind of page](#portfolio-button-links-works-sections-kind-of-page) |
| `langs` | an array of language codes from the entrosana platform's list |
| `ui_lang` | the language you read the platform in, `en` or `de`; your mails come in it too. `es` is accepted as well, but there are no Spanish texts yet: your mails then come in English. An empty string clears the choice, and at the next sign-in the account takes the language of the page |
| `public_page` | `true` or `false`: whether your public page exists. Off for a new account until you send `true`; anything but a boolean answers 400 |

```bash
curl -X PATCH https://entrosana.app/api/me -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"role": "teacher", "place": "Belp", "langs": ["de", "fr"]}'
```

A version without any text is not kept. If the first one is emptied, the oldest of the others takes its place, and `text_lang` changes with it. Everything in a call is checked before anything is written.

The answer repeats `name`, `profile`, `text_lang` and `texts`. Each change is a line in the platform's record with the names of the changed fields and without their content or their language; for the public page it says whether it was switched on or off.

## Picture

`POST /api/me/avatar` with `{"data": "…"}`: the image as base64 or as a `data:` URL, a JPEG, PNG or WebP of at most 180 KB (the account page scales a picture to 256 × 256 before sending it). The answer carries `avatar`, the key of the picture, and so does `GET /api/me`. `DELETE /api/me/avatar` removes it.

`GET /api/avatars/<id>` sends the picture to anyone while the account's public page is on. While it is off, or while the team holds the account out of public view, the picture comes only with its key, `GET /api/avatars/<id>?v=<key>`, which only the account itself is told; everything else answers 404, also for the team. A new picture has a new key. While a hold stands, the present picture has a different key as well.

## Portfolio: button, links, works, sections, kind of page

`GET /api/me/portfolio` returns what the account holds for its public page beyond the profile fields:

```json
{"ok": true, "kind": "person",
 "sections": [{"key": "about", "on": true}, {"key": "documents", "on": true}, {"key": "links", "on": true},
              {"key": "works", "on": true}, {"key": "contributions", "on": true}, {"key": "journal", "on": true}],
 "portfolio_url": "https://example.org/portfolio",
 "links": [{"label": "School website", "url": "https://example.org/"}],
 "works": [{"name": "…", "publisher": "", "releaseDate": "2025-03", "url": "", "summary": ""}],
 "limits": {"links": 12, "works": 30, "label": 60, "url": 300, "name": 160, "publisher": 120, "summary": 600}}
```

`PUT /api/me/portfolio` takes any of the five parts. A part that is absent stays as it is, and a list replaces the stored one whole, in the order sent. Everything is checked before anything is written: if one part is refused, none changes.

| Part | Rule |
|---|---|
| `kind` | `person` or `organisation`: what the public page presents. The account states it; nobody checks it, and an organisation's page says so below the name. It leaves out `org` and `role` |
| `portfolio_url` | the address of a portfolio elsewhere, by the rule for a link's `url`; an empty string removes it. While it is set, the public page shows a button that leads there |
| `links` | at most 12 objects `{"label", "url"}`. `label`: 1 to 60 characters on one line, refused when it contains a link, a web address or an e-mail address, by the rule for `name` above. `url`: an `https://` address whose host name has a dot, without user name or password, without spaces, at most 300 characters as you read them and 1200 as a browser encodes them; it is stored the way a browser reads it. A sign-in or invitation link of the platform is refused: it would sign a visitor in to the account it was made for |
| `works` | at most 30 objects with the field names of JSON Resume's `publications`: `name` (1 to 160 characters, required), `publisher` (up to 120), `releaseDate` (`2025`, `2025-03` or `2025-03-17`), `url` (as for a link), `summary` (up to 600, line breaks kept). `name`, `publisher` and `summary` follow the same rule as a label |
| `sections` | the sections of the page in the wanted order, each `{"key", "on"}` or only the key. Keys: `about`, `documents`, `links`, `works`, `contributions`, `journal`; a key that is missing is appended, switched on |

```bash
curl -X PUT https://entrosana.app/api/me/portfolio -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"links": [{"label": "School website", "url": "https://example.org/"}], "sections": ["works", {"key": "journal", "on": false}]}'
```

The answer is the stored state, as `GET` returns it, without the limits. A refusal answers 400 and names the entry, like `link 2: the address must begin with https://`. Each change is a line in the platform's record with the names of the parts, the number of entries and the chosen kind of page, never the content of the entries, and counts toward the [changes of an account](/reference/errors-and-limits); a refused one does not count.

## Public profiles, public

`GET /api/profiles/<id>` and `GET /api/profiles/slug/<name>` return:

```json
{"ok": true, "profile": {"id": 12, "name": "…", "slug": "…", "kind": "person", "sections": ["about", "documents", "links", "works", "contributions", "journal"],
  "standing": "contributor", "since": "2026-09-10", "avatar": null, "contact": "", "files": [],
  "profile": {"org": "", "role": "", "about": "", "bio": "", "place": "", "website": "", "langs": []}, "text_lang": null, "texts": {},
  "portfolio_url": "", "links": [{"label": "…", "url": "https://…"}], "works": [{"name": "…", "publisher": "", "releaseDate": "", "url": "", "summary": ""}],
  "modules": [{"title": "…", "slug": "…", "published": "…"}], "journal": [{"id": 1, "text": "…", "created": "…", "updated": null}]}}
```

A profile is public only while the account has switched its page on (`public_page`), has a name and is not on hold by the team; otherwise both calls answer 404, and the search leaves the person and their journal entries out. The sign-in address is never included.

`sections` lists the sections the account shows, in its order. A section that is switched off is not sent: `bio` comes empty without `about`, `files` without `documents`, `website` and `links` without `links`, `works` without `works`, `modules` without `contributions`, `journal` without `journal`. `portfolio_url` belongs to no section. For `kind` `organisation`, `org` and `role` come empty.

`text_lang` and `texts` are the same as in `GET /api/me`, except that without the section `about` every `bio` comes empty and a version with nothing left is not sent. The public page shows each of the three texts in the language of the page, and where that is missing the one of the first version.

`slug` is the name in plain letters, and `/contributors/<slug>` is the page's second address. Among accounts whose page is on, the earliest of a name keeps the plain form and a later one gets `_<number>` appended; accounts whose page is off or on hold do not count. The address by name can therefore change when an earlier account of the same name switches its page on or off, or is put on hold or released by the team. The address by number, `/p/<id>`, never changes: use it where a link has to last.

## Journal

| Call | What it does |
|---|---|
| `GET /api/me/journal` | your entries, newest first: `{"items": [{"id", "text", "public", "created", "updated"}]}` |
| `POST /api/me/journal` | `{"text": "…", "public": true}`; text 1 to 2000 characters; `public` defaults to false, so an entry stays private unless you send `true`; anything but `true` or `false` answers 400; 60 entries an hour; answers 201 with `item` |
| `PATCH /api/me/journal/<id>` | `text` and/or `public`, which is `true` or `false`; anything else for `public` answers 400 |
| `DELETE /api/me/journal/<id>` | removes it |

## Apply for contributor standing

`POST /api/me/apply` with `{"text": "…"}`, 20 to 2000 characters. Answers 202 with `{"application": {"id", "created"}}`. One open application at a time; the decision comes by mail and is visible under `GET /api/me`.

## Invitations

| Call | What it does |
|---|---|
| `GET /api/me/invites` | the newest 100 you sent; `accepted` is the time an account came of it, or null |
| `POST /api/me/invites` | `{"email": "…", "message": "…"}`; message up to 500, without links or web addresses (400 otherwise); 403 while the team holds your account out of [public view](/get-started/set-up-your-profile#report-a-page-or-a-file); needs your name set; refuses your own address and addresses with an account; ten attempts an hour per account, those to an address with an account included; the link lasts seven days and stops working as soon as the address has an account |

## Export and erase

- `GET /api/me/export` returns a JSON file with what is stored with your account: account, profile in every language, journal, the portfolio address, the links, the works and papers and the section choices of your public page, applications, proposals with the links to their files (those from before 1 November 2026 also with the record trail they carried), requests under your address, the invitations you sent, services, the list of your files, points, the modules you contribute to, the times of your signed-in devices, a hold by the team with its reason, and the lines of the record chain about your account and your proposals.
- `DELETE /api/me` erases the account. Needs a fresh token, and a body that names the account you mean: `{"account": "you@example.org"}`. Without `account`, or with the address of another account, the answer is 409 and nothing is erased. Optional in the same body: `"keep": [ids]` and `"remove": [ids]` decide for each published proposal whether the module stays in the catalogue under your name or is deleted with the account; without them, the attribution set on each proposal applies. Answers `{"ok": true, "kept": n, "unpublished": n, "deleted": n}`.

> **Owner:** The owner account cannot erase itself; the answer is 409 until ownership is handed over on the server.
