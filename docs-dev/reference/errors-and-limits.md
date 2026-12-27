# Errors and limits

Every error is a status code and a body `{"error": "…"}` with the reason in plain words. Some carry one extra field, noted below.

## Status codes

| Code | When |
|---|---|
| 400 | a field is missing or malformed; the reason names it |
| 401 | no token, or an expired one |
| 403 | the token is valid but the account may not do this |
| 404 | nothing under this identifier, or nothing you may see |
| 409 | the state does not allow it: a closed gate, a second open application, the 30th service, the owner erasing itself, a stale token (`"fresh_required": true`) |
| 410 | a sign-in link that was used or has expired |
| 411, 413, 415 | a file upload without a length, too large, or of a kind not accepted |
| 429 | a rate limit reached; try again later |
| 502 | a mail could not be sent |
| 503 | the database does not answer; `GET /api/healthz` says so |

## Rate limits

Counted in memory per hour, not stored.

| What | Limit |
|---|---|
| sign-in links | 5 an hour per address, counted apart from the other forms under that address; 5 per origin; `you+tag@…` counts as `you@…` |
| proposals | 5 an hour per address, 5 per origin |
| sign-in links in total | 60 an hour, counted on their own, so the other forms cannot use them up |
| all other mails in total | 60 an hour. Beyond it nothing is sent later: a proposal is stored and its answer says `"mail": false` (send it again later, or signed in, or write to info@entrosana.com); an invitation and the contact form answer 429; a request is stored, but neither its receipt nor the notice to the team goes out (the team still finds it in its list); the notices to the team about a new application or a confirmed proposal are left out the same way (both stand on the team's review page); the notice to a dormant account waits for the next run, six hours later, and its three months count only from a notice that went out. Letters about a decision and the notice about a new device are not counted and always go out |
| invitations | 10 attempts an hour per account, refused ones included |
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
| request body | JSON of a few kilobytes; a file upload up to 50 MB |
| services per account | 30 |
| files per account | 200, 400 MB in total |
| journal entry | 2000 characters |
| proposal summary | 4000 characters; 10 file links |
| module text | 4000 characters; 12 facts; 8 links |
