# Errors and limits

Every error is a status code and a body `{"error": "…"}` with the reason in plain words. A script reads `error`: it is always English. Most errors carry `say` beside it, from which the pages show the reason in the reader's language: a key, an English sentence and the values in it, such as `{"key": "msg.work.noTitle", "text": "work {n} needs a title", "vars": {"n": 2}}`. Some carry one more field, described with the call.

## Status codes

| Code | When |
|---|---|
| 400 | a field is missing or malformed; the reason names it |
| 401 | no token, or an expired one |
| 403 | the token is valid but the account may not do this |
| 404 | nothing under this identifier, or nothing you may see |
| 409 | the state does not allow it: a closed gate, a second open application, the 31st service, a `text_lang_was` that is no longer right, the owner erasing itself, `DELETE /api/me` without the `account` of this token, a stale token (`"fresh_required": true`) |
| 410 | a link from a mail that was used, has expired or is not valid |
| 411, 413, 415 | a file upload without a length, too large, or of a kind not accepted; on the other calls the body is too large (413) or was not sent as JSON (415) |
| 429 | a rate limit reached; try again later |
| 502 | a mail could not be sent |
| 503 | 40 files are being downloaded already; whether the database answers, `GET /api/healthz` tells |

## Rate limits

Counted in memory per hour, not stored; a restart of the platform empties them. An origin is an IPv4 address, or the first 64 bits of an IPv6 address: the rest belongs to the same connection. A connection is an IPv4 address, or the first 48 bits of an IPv6 address. Beyond a limit the answer is 429, and the refused call stores and changes nothing; the first sign-in request or proposal refused in an hour for want of letters leaves one line in the record that says so.

| What | Limit |
|---|---|
| proposals, requests and the contact form | 5 an hour per origin and 15 an hour per connection, counted together |
| sign-in links to one address | 3 within 20 minutes, which is as long as a link is good for; a link that was opened or could not be sent does not count. Addresses with a `+tag` share one count, apart from the address without it. Beyond it the answer carries `"reason": "address"` |
| sign-in links from one connection | 5 an hour; from the sixth on they come from a pot of 30 an hour that all connections share, so that a class can sign in together |
| proposals, requests, contact form and invitations | 5 an hour per address, counted together |
| sign-in links in total | 60 an hour, counted on their own, so the other forms cannot use them up; beyond them a sign-in request answers 429 |
| stored requests in total | 200 an hour |
| the contact form in total | 20 an hour; beyond them it answers 429 |
| changes of an account | 120 an hour, 1200 for the team: every call that writes a line into the platform's record, such as saving the profile, the portfolio, a picture, a journal entry, a file, a service, a module, or the data export; beyond it the answer is «too many changes this hour; try again later». Signing out, on this device or on others, and erasing the account are not counted and always work. Taking something back (making an entry or a file private, deleting it, removing the picture, a link or a work, switching off a section or the whole public page, withdrawing or deleting a proposal, taking your name off a module, removing a contributor or a service) is counted but never refused |
| downloads of files at the same time | 40 for the whole platform; beyond it the answer is 503 with `Retry-After` |
| all other mails in total | 60 calls an hour that send mail; a request sends two letters. Beyond it nothing is sent later: a proposal without a session for its address, an invitation and the contact form answer 429 and store nothing (send the proposal again later, or signed in, or write to info@entrosana.com, a mailbox that a large language model (LLM) can read); a request is stored, but neither its receipt nor the notice to the team goes out (the team still finds it in its list); the notices to the team about a new application or a confirmed proposal are left out the same way (both stand on the team's review page); the notice to a dormant account waits for the next run, six hours later, and its three months count only from a notice that went out. Letters about a decision and the notice about a new device are not counted and always go out |
| invitations | 10 attempts an hour per account, those to an address with an account included |
| searches | 1200 an hour per origin |
| journal entries | 60 an hour per account |
| points | 120 changes an hour per account |
| «check now» on a service | for accounts the checks are open to, at present the team (403 for others): 60 an hour per account; at most six checks run at once for all accounts together, a seventh answers 429 |
| new services | 30 attempts an hour per account, refused ones included |
| heartbeats | 600 an hour per address |
| file uploads | 60 an hour per account |

## Sizes

| What | Limit |
|---|---|
| request body | JSON up to 256 KB; a file upload up to 50 MB |
| services per account | 30 |
| files per account | 200, 400 MB in total |
| journal entry | 2000 characters |
| proposal summary | 4000 characters; 10 file links |
| reason of a decision | 3 to 2000 characters |
| module text | 4000 characters; 12 facts; 8 lines under «What you get» |
