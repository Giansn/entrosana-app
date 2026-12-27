# Restoring an installation

For anyone who runs this platform. What to keep, and what to do when something breaks. The operator of
entrosana.app keeps its own instructions, with machines and places, outside this repository.

Commands assume the working tree in `~/entrosana-app` and two services: the API (`api/server.mjs`) and the pages
(`serve.mjs`).

## What to keep

| What | Where | How |
|---|---|---|
| The database | `api/db/hub.sqlite` (or `DB_PATH`) | `tools/hub-backup.sh` writes a consistent copy, `api/db/hub.backup.sqlite`, and checks it. A plain copy of the live file can be torn: SQLite keeps `-wal` and `-shm` files beside it. The script needs the `sqlite3` program and knows only the usual place; with `DB_PATH` set, use `sqlite3 "$DB_PATH" ".backup 'hub.backup.sqlite'"`. |
| Files of the accounts | `files/` beside the database | copy the folder |
| The catalogue | `assets/catalogue.js` | the service writes published modules, and later changes to them, into this file; commit it or copy it |
| Settings and secrets | outside the working tree | note where they are; issue new ones instead of storing copies |

Keep at least one copy on another machine, encrypted before it leaves yours, and keep the key somewhere else than the
copies. Without the key they are worth nothing.

## Going back to an earlier version of the code

`git log --oneline`, then `git revert` the commits in question and restart both services. The database only moves forward:
migrations in `api/db/*.sql` are applied at start and never undone. Older code runs on a newer database only if the
migrations since then add and do not remove; read them first.

## Restoring the database

After a crash or a power cut, start the API first and see whether it answers: SQLite takes the last entries from the
`-wal` file by itself. Restore a copy only when that does not help. Everything after the copy was made is lost.

First, while the API still runs, look at the copy:

```bash
cd ~/entrosana-app/api/db
[ -s hub.backup.sqlite ] && sqlite3 hub.backup.sqlite 'PRAGMA integrity_check; SELECT count(*) FROM audit'
```

It must say `ok` and the number of entries you expect (`hub-backup.sh` printed it). If it prints nothing, there is no copy:
stop here. Then stop the API and put the copy in place, in the same folder:

```bash
B=hub.sqlite.broken-$(date +%Y%m%d-%H%M)
for x in "" -wal -shm; do if [ -e "hub.sqlite$x" ]; then mv "hub.sqlite$x" "$B$x"; fi; done   # never delete them: after a crash the newest entries are only in -wal
cp hub.backup.sqlite hub.sqlite
node --no-warnings ../admin.mjs verify-chain   # must say "ok":true and the same number
```

Put the folder `files/` back from the same day, otherwise files added since then cannot be downloaded or are not listed.
Start the API and ask it: `curl -s http://127.0.0.1:4324/api/healthz`.

## Rehearse it

A copy that was never restored is a hope. This changes nothing on the live installation:

```bash
P=$(mktemp -d) && cp ~/entrosana-app/api/db/hub.backup.sqlite "$P/hub.sqlite"
DB_PATH="$P/hub.sqlite" node --no-warnings ~/entrosana-app/api/admin.mjs verify-chain
rm -r "$P"
```

It must say `"ok":true` and a number above 0. A 0 means that there was no copy.

## When the owner can no longer read the mailbox

Sign-in links go by mail. On the machine itself, in the working tree, `node api/admin.mjs grant <address> owner` gives another
address the owner's role; that person then signs in with a link as usual. `node api/admin.mjs revoke <address> owner` takes
the role from the old address.
