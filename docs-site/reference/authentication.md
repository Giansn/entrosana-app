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

The answer is 202 whether or not the address exists. `purpose` is `login` for a sign-in link (20 minutes) or `address` for a plain confirmation (one hour). Only the sign-in link signs a device in; the confirmation confirms the address and returns no token. `age_ok: true` is required for `login`; it is not stored. Optional `name` (one line, without a link) becomes the account's name when the link is opened and the address is confirmed for the first time; an account that exists already keeps the name it has. The mail itself greets by name only an account that has confirmed its address before, and then by the account's own name. Five requests an hour per address and per origin. An address is one mailbox: spaces and the characters `, ; : < > " ( ) [ ] \` are refused with 400, and `you+tag@example.org` counts as `you@example.org` for the limit.

**2. Open the link.** It ends on `/me?verify=<token>`. The page calls:

```bash
curl "https://entrosana.app/api/verify?token=<token>"
```

```json
{"ok": true, "token": "…", "expires": "2026-10-11T14:02:10.421Z", "confirmed": 0, "proposal": null,
 "actor": {"id": 4, "email": "you@example.org", "name": "…", "created": "…", "roles": ["contributor"], "standing": "contributor"}}
```

A link works once. An account exists from the first link that is opened for its address; before that there is no account, no public page and no search result under it. A link that was sent for a proposal confirms that proposal and no other: `confirmed` is 1 then, and 0 for a sign-in link.

What a link does depends on why it was sent. A sign-in link and an invitation link return a token. A confirmation link, for an address or for a proposal, returns `"token": null` and `"actor": null`, and for a proposal `"proposal": {"id", "title"}`; to read the proposal afterwards, sign in. An invitation link answers 410 once its address has an account. Before it creates an account it needs the same confirmation as the sign-in form: `GET /api/verify?token=…&age_ok=1`. Without `age_ok=1` the answer is 409 with `"age_required": true` and the link is not used up; the account page then asks and calls again. A 410 carries `reason`: `used`, `expired`, `void` (an invitation whose address has an account) or `unknown`.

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

When a device signs in to an existing account, the address gets a mail with the time and a rough origin.

## Fresh tokens

Two actions need a token younger than 15 minutes: `DELETE /api/me` and changing a proposal's attribution. With an older token the answer is:

```json
{"error": "fresh sign-in required: open a new link from your mailbox", "fresh_required": true}
```

with status 409. Ask for a new link, open it, and repeat the call with the new token.

## Team access

The owner's console uses a service token sent as `X-Entrosana-Token`. It lives on the platform's machine and is not something an account can obtain; team endpoints accept it or a bearer token of an account with the reviewer or owner role.
