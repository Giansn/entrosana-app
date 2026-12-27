# Restoring an installation

For anyone who runs this platform. What to keep, and what to do when something breaks. The operator of
entrosana.app keeps its own instructions, with machines and places, outside this repository.

Commands assume the working tree in `~/entrosana-app` and two services: the API (`api/server.mjs`) and the pages
(`serve.mjs`).

## What to keep

| What | Where | How |
|---|---|---|
| The database | `api/db/hub.sqlite` (or `DB_PATH`) | `tools/hub-backup.sh` writes a consistent copy, `api/db/hub.backup.sqlite`, and checks it. A plain copy of the live file can be torn: SQLite keeps `-wal` and `-shm` files beside it. |
| Files of the accounts | `files/` beside the database | copy the folder |
| Settings and secrets | outside the working tree | note where they are; issue new ones instead of storing copies |

Keep at least one copy on another machine, encrypted before it leaves yours, and keep the key somewhere else than the
copies. Without the key they are worth nothing.

## Going back to an earlier version of the code

`git log --oneline`, then `git revert` the commits in question and restart both services. The database only moves forward:
migrations in `api/db/*.sql` are applied at start and never undone. Older code runs on a newer database only if the
migrations since then add and do not remove; read them first.

## Restoring the database

Everything after the copy was made is lost. Stop the API first.

```bash
cd ~/entrosana-app/api/db
mv hub.sqlite hub.sqlite.broken-$(date +%Y%m%d-%H%M)
rm -f hub.sqlite-wal hub.sqlite-shm        # they belong to the broken file
cp hub.backup.sqlite hub.sqlite
node --no-warnings ../admin.mjs verify-chain   # must say ok
```

Start the API and ask it: `curl -s http://127.0.0.1:4324/api/healthz`.

## Rehearse it

A copy that was never restored is a hope. This changes nothing on the live installation:

```bash
P=$(mktemp -d) && cp ~/entrosana-app/api/db/hub.backup.sqlite "$P/hub.sqlite"
DB_PATH="$P/hub.sqlite" node --no-warnings ~/entrosana-app/api/admin.mjs verify-chain
rm -r "$P"
```
