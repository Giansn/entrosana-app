# Requests and proposals

The two public forms of the entrosana platform, callable without an account, and the status calls that go with them.

## A request or a report

`POST /api/requests`

| Field | Rule |
|---|---|
| `name` | 2 to 120 characters |
| `email` | an address |
| `kind` | `module`, `track`, `tool`, `service`, `report`, `contribute`, `other`; unknown becomes `other` |
| `text` | 10 to 4000 characters |
| `org` | up to 200, optional |
| `module` | a module slug, for `report` and `contribute` |
| `website` | leave empty; a filled field is treated as spam and answered 202 without effect |

```bash
curl -X POST https://entrosana.app/api/requests -H "Content-Type: application/json" \
  -d '{"name": "…", "email": "…", "kind": "report", "module": "values-and-community", "text": "The worksheet link on page 2 is dead."}'
```

Answers 202 with `{"ok": true, "id": n}`. Requests for a module, track, tool or service go to info@entrosana.com; reports and contribution offers go to sygnif@entrosana.com with a link to the module. A large language model (LLM) can read both mailboxes. The sender gets a short confirmation without the text. Requests are kept 180 days.

## The website's contact form

`POST /api/contact`

The form on entrosana.com sends through this call. The message goes as a mail to info@entrosana.com, a mailbox that a large language model (LLM) can read, with the sender's address as the reply address. Nothing is stored.

| Field | Rule |
|---|---|
| `name` | 2 to 120 characters |
| `email` | an address |
| `interest` | what the message is about, up to 120 characters |
| `org` | up to 200, optional |
| `msg` | up to 4000, optional |
| `website` | leave empty; a filled field is treated as spam and answered 200 without effect |

Answers 200 with `{"ok": true}` once the mail has been handed over. Refusals: 400 without a name, an address or an interest, 429 when an [hourly limit](/reference/errors-and-limits) is reached (for the address, the origin or the connection the other forms count too; and the form as a whole has its own), 502 when the mail could not be sent.

## A proposal

`POST /api/contributions`

| Field | Rule |
|---|---|
| `name` | 2 to 120 characters on one line, refused when it is clearly a link or an e-mail address, or contains «entrosana» ([the rule for an account's name](/reference/accounts-and-profiles)); the work is published under it, unless your account has another name already |
| `email` | an address |
| `title` | 3 to 160 |
| `area` | `social`, `nature-based`, `technical`, `other` |
| `summary` | 1 to 4000 |
| `age_ok` | `true` when the request is not signed in with the proposal's own address: you confirm that you are 13 or older. Without it the answer is 400 with `"age_required": true` |
| `trail`, `records`, `chain` | ignored since 1 November 2026: a proposal carries no record trail, the trail stays in your browser (a `trail` longer than 12000 characters is still refused) |
| `files` | up to 10 entries `{"label", "url"}`, label up to 120, url up to 500 |
| `attribution` | `keep` or `remove` (also when absent): whether the module stays in the catalogue under your name or is deleted with your account |
| `website` | leave empty |

Signed in with the same address, the proposal is `confirmed` at once and the team is notified. Without a session it is `received`, a confirmation link goes to the address, valid one hour, and the proposal counts once the link is opened; unopened, the proposal is deleted after seven days. The link confirms this proposal only. If the platform's mails of the hour are used up, the answer is 429 and nothing is stored. If the mail server refuses the confirmation mail, the answer says `"mail": false`: no link exists for this proposal, so send it again later (the page keeps the form as it is and offers «Send again») or write to info@entrosana.com, a mailbox that a large language model (LLM) can read; the one without a link is deleted after seven days. Sending a proposal without a session creates no account yet. Opening its confirmation link does, if the address had none: the name you gave travels with the link and becomes the account's name. An account that exists already is never renamed this way. Five an hour per address and per origin and 15 per connection, counted together with the other forms ([limits](/reference/errors-and-limits)).

```json
{"ok": true, "id": 12, "status": "received", "mail": true, "trail_ok": null}
```

## Status and withdrawal

| Call | Who | What it does |
|---|---|---|
| `GET /api/contributions/<id>` | the submitter or the team | the proposal with its state, its times and the latest reason; `own` says whether it is yours |
| `DELETE /api/contributions/<id>` | the submitter or the owner | deletes a proposal that is neither admitted nor published; 409 otherwise |
| `PATCH /api/contributions/<id>` with `{"status": "withdrawn", "reason": "…"}` | the submitter | withdraws it while open |
| `PATCH /api/contributions/<id>` with `{"attribution": "keep"}` | the submitter, fresh token | sets the attribution |

The status page under `/contribute/status?id=<id>` shows the same to the signed-in submitter. The confirmation link from the mail confirms the proposal and names it, but does not sign a device in.
