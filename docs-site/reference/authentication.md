# Authentication

Sign-in is by e-mail link, also for the API. A link creates a token for one device; the token is what you send afterwards.

## Get a token

**1. Ask for a link.**

```bash
curl -X POST https://entrosana.app/api/verify/request \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.org", "purpose": "login", "age_ok": true}'
```

```json
{"ok": true, "sent": true}
```

The answer is 202 whether or not the address has an account. `purpose` must be `login`: a sign-in link, valid 20 minutes; anything else answers 400. `age_ok: true` is required (without it: 400 with `"age_required": true`); it is not stored. The letter greets without a name («Hello,»), like every letter the platform sends to a person. Optional `name` (one line, by [the rule for an account's name](/reference/accounts-and-profiles)) becomes the account's name when the link is opened and the address is confirmed for the first time; an account that exists already keeps the name it has. Optional `ui_lang` (`en`, `de` or `es`) is the language of the letter; if the address has an account with a language of its own, that one counts. At most three links go to one address within 20 minutes, counted apart from the other forms (a proposal, a request or an invitation under your address does not use them up); a link that was opened or could not be sent does not count. Beyond that the answer carries `"reason": "address"`. One connection gets five links an hour, then links from a share of 30 an hour that all connections have together. All sign-in links together: 60 an hour. Beyond a limit the answer is 429 and nothing is stored; 502 means that the mail server did not take the letter. An address is one mailbox: spaces, the characters `, ; : < > " ( ) [ ] \`, the sequence `=?` (an encoded word) and control or invisible characters are refused with 400, and addresses with a `+tag` (`you+tag@example.org`) share one count, apart from `you@example.org`.

**2. Open the link.** It ends on `/me?verify=<token>`. With `&ui_lang=de` at the end of the address below, an account that has no language yet takes German. The page calls:

```bash
curl "https://entrosana.app/api/verify?token=<token>"
```

```json
{"ok": true, "token": "…", "expires": "2026-10-11T14:02:10.421Z", "confirmed": 0, "proposal": null,
 "actor": {"id": 12, "email": "you@example.org", "name": "…", "created": "…", "roles": ["contributor"], "standing": "contributor"}}
```

A link works once. An account exists from the first link that is opened for its address; before that there is no account, no public page and no search result under it. A link that was sent for a proposal confirms that proposal and no other: `confirmed` is 1 then, and 0 for a sign-in link.

What a link does depends on why it was sent. A sign-in link and an invitation link return a token. The confirmation link of a proposal returns `"token": null`, `"actor": null` and `"proposal": {"id", "title"}`; to read the proposal afterwards, sign in. An invitation link answers 410 once its address has an account. Before it creates an account it needs the same confirmation as the sign-in form: `GET /api/verify?token=…&age_ok=1`. Without `age_ok=1` the answer is 409 with `"age_required": true` and the link is not used up; the account page then asks and calls again. A 410 carries `reason`: `used`, `expired`, `void` (an invitation whose address has an account) or `unknown`.

**3. Send the token.** On every account call:

```
Authorization: Bearer <token>
```

The token is good for 30 days per device; each use extends nothing, the expiry is fixed at sign-in. The entrosana platform stores only a hash of it.

## Devices

| Call | What it does |
|---|---|
| `GET /api/me/devices` | your sessions: `{"items": [{"id", "created", "expires", "last_used", "current"}]}` |
| `DELETE /api/me/devices/<id>` | ends one session |
| `DELETE /api/me/devices?all=1` | ends all sessions, this one included |
| `DELETE /api/me/token` | signs this device out |

When a device signs in to an existing account, the address gets a mail with the time and the shortened IP address.

## Fresh tokens

Two actions need a token younger than 15 minutes: `DELETE /api/me` and changing a proposal's attribution. With an older token the answer carries:

```json
{"error": "fresh sign-in required: open a new link from your mail on this device, then erase", "fresh_required": true}
```

with status 409. Ask for a new link, open it, and repeat the call with the new token. `DELETE /api/me` also has to name the account in its body; how, says [Accounts and profiles](/reference/accounts-and-profiles).

## Team access

The owner's console uses a service token sent as `X-Entrosana-Token`. It lives on the platform's machine and is not something an account can obtain; team endpoints accept it or a bearer token of an account with the reviewer or owner role.
