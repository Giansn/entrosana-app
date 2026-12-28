# Files

Each account holds up to 400 MB on the entrosana platform's server: up to 200 files of up to 50 MB each. All calls need a bearer token except reading a public file.

## List

`GET /api/me/files`

```json
{"ok": true, "items": [{"id": 3, "name": "worksheet-a.pdf", "label": "Worksheet A", "type": "application/pdf", "size": 184220, "public": true, "created": "…", "sha256": "…", "url": "/api/files/12/3/worksheet-a.pdf"}],
 "used": 184220, "quota": 419430400, "max_file": 52428800, "where": "on the platform's server in Switzerland"}
```

## Upload

`PUT /api/me/files` with the file's bytes as the body. The name and the title travel in headers, so nothing else needs encoding:

| Header | Meaning |
|---|---|
| `Content-Type` | the file's type |
| `Content-Length` | the size in bytes, required |
| `X-File-Name` | the file name, URL-encoded; the ending decides the kind. Invisible characters, and characters that reverse the reading direction, are removed from the name and the title before they are stored; the joining characters of Persian, Arabic and Indic spelling and of emoji stay |
| `X-File-Label` | a title of up to 60 characters, URL-encoded, optional |
| `X-Public` | `1` for a public file; private otherwise |

```bash
curl -X PUT https://entrosana.app/api/me/files -H "Authorization: Bearer $T" \
  -H "Content-Type: application/pdf" -H "X-File-Name: worksheet-a.pdf" -H "X-File-Label: Worksheet%20A" -H "X-Public: 1" \
  --data-binary @worksheet-a.pdf
```

Answers 201 with `item`, `used` and `quota`. Refusals: 400 without a name, with one that cannot be decoded or for an empty file, 411 without a length, 413 over 50 MB or over the quota, 415 for an ending that is not accepted (the answer names the accepted ones), 409 at 200 files, 429 after 60 uploads or 120 changes of the account in an hour. If fewer bytes arrive than announced, the file is discarded and the answer is 400.

## Change and delete

| Call | What it does |
|---|---|
| `PATCH /api/me/files/<id>` | `public`, which is `true` or `false` (anything else answers 400), `label` up to 60, `name` keeping the same ending |
| `DELETE /api/me/files/<id>` | removes it; answers `used` and `quota` |

An upload, a change that changes something (`now public`, `now private`, `label changed`, `renamed`) and a deletion each write a line into the platform's record, with the file's number and without its name, title or content.

## Read, public for public files

`GET /api/files/<account>/<file>/<name>` sends the bytes with the stored type and a download name. `<name>` must be the file's name, URL-encoded, as `url` in the list gives it; any other name answers 404, so a file cannot be found by counting numbers. A private file answers 404 to everyone but its owner, who may read it with a token; the platform's team gets 404 as well. While the team holds an account out of public view, its public files answer 404 in the same way. Public files are cached at the edge and in browsers for five minutes; private ones never. So the link to a file that was just made private, renamed or deleted can still answer for about five minutes. So can the link to a public file whose account was just put on hold.

> **Note:** The files go into the encrypted archive every night. A deleted file leaves it after about seven weeks at most; older copies outside this archive can still hold it ([Retention](/privacy/retention)).
