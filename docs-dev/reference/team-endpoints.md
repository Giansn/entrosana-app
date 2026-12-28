# Team endpoints

Calls for reviewers and the owner. They accept a bearer token of an account with the reviewer or owner role, or the console's service token. Other accounts get 403, or their own entries in the lists of proposals and modules; signed-out callers get 401.

## The queue

| Call | Role | What it does |
|---|---|---|
| `GET /api/contributions` | team | the newest 200 proposals with their state, with `?mine=1` only your own; the submitter's account number and the failed checks come with a single proposal |
| `PATCH /api/contributions/<id>` with `{"status": "reviewing"}` | team | opens a confirmed proposal; needs no reason, keeps none and mails nobody |
| `PATCH /api/contributions/<id>` with `{"status": "admitted"}` or `"rejected"` and `reason` | team | decides; reason at least three characters, mailed to the submitter |
| `PATCH /api/contributions/<id>` with `{"status": "published"}` and `reason` | owner | publishes an admitted or reviewing proposal in one step; refused with 409 and the list of failed checks while the gate is closed |
| `PATCH /api/contributions/<id>` with `{"status": "admitted"}` from `published` | owner | takes a module back from the catalogue; needs a `reason` too. If the submitter's account is erased, the proposal is deleted as well, and `item` in the answer is `null` |

Publishing is the owner's step alone since 2026-09-10; a reviewer's attempt answers 403.

## Applications

| Call | What it does |
|---|---|
| `GET /api/applications`, `?all=1` for decided ones | open applications with the applicant |
| `PATCH /api/applications/<id>` with `{"outcome": "approved"}` or `"declined"` and `reason` | decides; approval writes the contributor role |

## Members, invitations, requests, services

| Call | What it does |
|---|---|
| `GET /api/actors` | every account with roles, standing, profile, counts of contributions, open applications, devices, invitations, services and files, `dormant_notice`, `public_page`, `page_kind` (`person` or `organisation`, also while the page is off), `hold` (`null`, or since when and why the team holds the account out of public view), `about_lang` (the language of `about`, or `null` if nobody has said it; with `?lang=<code>` `about` comes in that language where the account has it), and `confirmed`: the time of the first confirmation, or null for the placeholder of a proposal whose link has not been opened |
| `GET /api/invites` | the newest 500 invitations with inviter and outcome |
| `GET /api/requests`, `?all=1` | open requests; `PATCH /api/requests/<id>` with `{"handled": true}` marks one |
| `GET /api/services` | every account's services with account and target, plus the machine snapshot |
| `GET /api/me/modules` | for the owner, every published module; everybody else, reviewers included, gets the ones they contribute to |
| `GET /api/audit/verify` | the check of the record chain: whether it holds, and how many lines it has |

## Roles

The contributor role comes with the decision on an application (`PATCH /api/applications/<id>`). The owner grants and revokes roles on the server:

```bash
node api/admin.mjs grant someone@example.org reviewer
node api/admin.mjs revoke someone@example.org reviewer
```

The roles are `contributor`, `reviewer` and `owner`. Each is a line in the platform's record; no mail goes out.

## Holds

The team can take what an account shows to others out of public view and give it back. There is no API call for it; the owner does it on the machine, with the account's number:

```bash
node api/admin.mjs hold 42
node api/admin.mjs lift 42
```

`hold` reads the reason from standard input: type it and end with Ctrl-D on an empty line, or pass a file with `< reason.txt`. It refuses a reason on the command line, because that would stay in the shell's history.

The number stands in the subject of a report and in the address of a page or a file: `https://entrosana.app/p/<number>`, `https://entrosana.app/api/files/<number>/…`. These addresses work in place of the number, and so does the account's e-mail address. An address with a name, `https://entrosana.app/contributors/<name>`, does not: by the time you act, it can lead to another account of the same name. The command then changes nothing and lists the accounts of that name with their numbers.

Look at the page before you hold it: while a hold stands, it answers 404 to the team as well. Run the command as the user the platform's service runs as; the letter goes out with that user's mail settings.

`hold` acts first and then mails the reason to the account, word for word, so it names no third person. The reason has at most 600 characters. If the letter does not go out, the hold stands and the command says so; run it again with the number and the reason, and it replaces the reason and sends the letter again. `lift` acts first too, and then mails the account one sentence; if that letter does not go out, the command shows its text for you to send. `list` shows every hold. What a hold covers is described under [Report a page or a file](/get-started/set-up-your-profile#report-a-page-or-a-file).

Each of these steps is one line in the platform's record, with the account's number and without the reason.

## Taking a module back

The owner takes a published module back in the review page, in the console, or on the machine with the number of its proposal:

```bash
node api/admin.mjs unpublish 12
```

All three do the same. The module leaves the catalogue. Its page with all later changes to the text, its points and its list of contributors go with it, the proposal returns to *admitted* as it was sent, and the reason goes to the submitter by mail, word for word. On the machine the command reads the reason from standard input, as `hold` does. If the catalogue file cannot be changed, nothing happens and no letter goes out. An original entry of the catalogue is not taken back this way.
