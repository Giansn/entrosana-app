# Team endpoints

Calls for reviewers and the owner. They accept a bearer token of an account with the reviewer or owner role, or the console's service token. Everyone else gets 403, signed-out callers 401.

## The queue

| Call | Role | What it does |
|---|---|---|
| `GET /api/contributions` | team | every proposal with state, submitter and the gate checks |
| `PATCH /api/contributions/<id>` with `{"status": "reviewing"}` | team | opens a confirmed proposal |
| `PATCH /api/contributions/<id>` with `{"status": "admitted"}` or `"rejected"` and `reason` | team | decides; reason at least three characters, mailed to the submitter |
| `PATCH /api/contributions/<id>` with `{"status": "published"}` and `reason` | owner | publishes an admitted or reviewing proposal in one step; refused with 409 and the list of failed checks while the gate is closed |
| `PATCH /api/contributions/<id>` with `{"status": "admitted"}` from `published` | owner | takes a module back from the catalogue |

Publishing is the owner's step alone since 2026-09-10; a reviewer's attempt answers 403.

## Applications

| Call | What it does |
|---|---|
| `GET /api/applications`, `?all=1` for decided ones | open applications with the applicant |
| `PATCH /api/applications/<id>` with `{"outcome": "approved"}` or `"declined"` and `reason` | decides; approval writes the contributor role |

## Members, invitations, requests, services

| Call | What it does |
|---|---|
| `GET /api/actors` | every account with roles, standing, profile, counts of contributions, open applications, devices, invitations, services and files, `dormant_notice`, `public_page`, `page_kind` (`person` or `organisation`, also while the page is off), `hold` (`null`, or since when and why the team holds the account out of public view), and `confirmed`: the time of the first confirmation, or null for the placeholder of a proposal whose link has not been opened |
| `GET /api/invites` | every invitation with inviter and outcome |
| `GET /api/requests`, `?all=1` | open requests; `PATCH /api/requests/<id>` with `{"handled": true}` marks one |
| `GET /api/services` | every account's services with account and target, plus the machine snapshot |
| `GET /api/me/modules` | for the team, every published module |
| `GET /api/audit/verify` | the check of the record chain: whether it holds, and how many lines it has |

## Roles

Roles are not granted through the API. The owner grants and revokes them on the machine:

```bash
node api/admin.mjs grant someone@example.org reviewer
node api/admin.mjs revoke someone@example.org reviewer
```

Each is a line in the record trail.

## Holds

The team can take what an account shows to others out of public view and give it back. There is no API call for it; the owner does it on the machine, with the account's e-mail address, its number, or the address from a report: `https://entrosana.app/p/<number>`, `https://entrosana.app/contributors/<name>` or `https://entrosana.app/api/files/<number>/…`:

```bash
node api/admin.mjs hold https://entrosana.app/p/42 "The page is written in the name of a school that did not agree to it."
node api/admin.mjs lift 42
```

Look at the page before you hold it: while a hold stands, it answers 404 to the team as well. Run the command as the user the platform's service runs as; the letter goes out with that user's mail settings.

`hold` acts first and then mails the reason to the account, word for word, so it names no third person. The reason has at most 600 characters. If the letter does not go out, the hold stands and the command says so; the same line again replaces the reason and sends the letter again. `list` shows every hold. What a hold covers is described under [Report a page or a file](/get-started/set-up-your-profile#report-a-page-or-a-file).

A hold and its end are one line each in the record trail, with the account's number and without the reason.
