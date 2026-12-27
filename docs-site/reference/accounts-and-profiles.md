# Accounts and profiles

Everything about the signed-in account, its public page, journal, applications and invitations. All calls need a bearer token unless marked public.

## Who am I

`GET /api/me`

```json
{"id": 4, "kind": "email", "email": "you@example.org", "name": "Dominik Plumettaz", "created": "2026-09-10T09:24:59.000Z",
 "roles": ["contributor"], "standing": "contributor", "slug": "dominik-plumettaz", "public_page": false,
 "profile": {"org": "", "role": "teacher", "about": "", "bio": "", "place": "", "contact": "", "website": "", "langs": ["de"]}, "avatar": null}
```

`standing` is derived from the roles: owner, reviewer, contributor, or collector when none is set.

## Change the profile

`PATCH /api/me` with any of the fields; absent fields stay as they are, an empty string clears one.

| Field | Rule |
|---|---|
| `name` | 2 to 120 characters on one line. Refused when it is clearly a link or an address: with `https://` or another scheme, with `www.`, with a path behind a dotted word (`evil-example.com/login`, also `St.Gallen/Rotmonten`: put a space after the full stop), or an e-mail address; the answer names the part. Titles and initials are fine (`Prof.Dr. Anna Meier`, `h.meier`). Invisible characters are removed, except the joining characters that Persian, Arabic and Indic spelling and emoji need. To send an invitation, the name must also pass the stricter rule for texts that reach someone else's mailbox: no dotted word that can be read as a web address (`h.meier`, `evil-example.com`) |
| `org` | up to 200 |
| `role` | one of `teacher`, `student`, `parent`, `social-worker`, `developer`, `researcher`, `other` |
| `about` | up to 280 |
| `bio` | up to 4000 |
| `place` | up to 120 |
| `contact` | an e-mail address for the public page |
| `website` | an `https://` link |
| `langs` | an array of language codes from the entrosana platform's list |
| `public_page` | `true` or `false`: whether your public page exists. Off for a new account until you send `true`; anything but a boolean answers 400 |

```bash
curl -X PATCH https://entrosana.app/api/me -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
  -d '{"role": "teacher", "place": "Belp", "langs": ["de", "fr"]}'
```

The answer repeats `name` and `profile`. Each changed field is a line in the record trail without its content.

## Picture

`POST /api/me/avatar` with `{"data": "…"}`: the image as base64 or as a `data:` URL, a JPEG, PNG or WebP of at most 180 KB (the account page scales a picture to 256 × 256 before sending it). The answer carries `avatar`, the key of the picture, and so does `GET /api/me`. `DELETE /api/me/avatar` removes it.

`GET /api/avatars/<id>` sends the picture to anyone while the account's public page is on. While it is off, the picture comes only with its key, `GET /api/avatars/<id>?v=<key>`, which only the account itself is told; everything else answers 404, also for the team. A new picture has a new key.

## Public profiles, public

`GET /api/profiles/<id>` and `GET /api/profiles/slug/<name>` return:

```json
{"ok": true, "profile": {"id": 4, "name": "…", "slug": "…", "standing": "contributor", "since": "2026-09-10", "avatar": null, "contact": "",
  "profile": {"org": "", "role": "", "about": "", "bio": "", "place": "", "website": "", "langs": []},
  "modules": [{"title": "…", "slug": "…", "published": "…"}], "journal": [{"id": 1, "text": "…", "created": "…", "updated": null}]}}
```

A profile is public only while the account has switched its page on (`public_page`) and has a name; otherwise both calls answer 404, and the search leaves the person and their journal entries out. The sign-in address is never included.

`slug` is the name in plain letters, and `/contributors/<slug>` is the page's second address. Among accounts whose page is on, the earliest of a name keeps the plain form and a later one gets `_<number>` appended; accounts whose page is off do not count. The address by name can therefore change when an earlier account of the same name switches its page on or off. The address by number, `/p/<id>`, never changes: use it where a link has to last.

## Journal

| Call | What it does |
|---|---|
| `GET /api/me/journal` | your entries, newest first: `{"items": [{"id", "text", "public", "created", "updated"}]}` |
| `POST /api/me/journal` | `{"text": "…", "public": true}`; text 1 to 2000 characters; `public` defaults to false, so an entry stays private unless you send `true`; 60 entries an hour; answers 201 with `item` |
| `PATCH /api/me/journal/<id>` | `text` and/or `public` |
| `DELETE /api/me/journal/<id>` | removes it |

## Apply for contributor standing

`POST /api/me/apply` with `{"text": "…"}`, 20 to 2000 characters. Answers 202 with `{"application": {"id", "created"}}`. One open application at a time; the decision comes by mail and is visible under `GET /api/me`.

## Invitations

| Call | What it does |
|---|---|
| `GET /api/me/invites` | the ones you sent, with `accepted` and the resulting account number |
| `POST /api/me/invites` | `{"email": "…", "message": "…"}`; message up to 500, without links or web addresses (400 otherwise); needs your name set; refuses your own address and addresses with an account; ten attempts an hour per account, refused ones included; the link lasts seven days and stops working as soon as the address has an account |

## Export and erase

- `GET /api/me/export` returns a JSON file with what is stored with your account: account, profile, journal, applications, proposals with files and records, requests under your address, the invitations you sent, services, the list of your files, points, the modules you contribute to, the times of your signed-in devices, and the lines of the record chain about your account and your proposals.
- `DELETE /api/me` erases the account. Needs a fresh token. Body, optional: `{"keep": [ids], "remove": [ids]}` to decide per published proposal whether the module keeps your name; without it, the attribution set on each proposal applies. Answers `{"ok": true, "kept": n, "unpublished": n, "deleted": n}`.

> **Owner:** The owner account cannot erase itself; the answer is 409 until ownership is handed over on the server.
