// old-shape.mjs — eine Datenbank im Stand vor einer Migration, für die Tests der Migrationen (2026-12-27).
// oldShape(23) wendet 001 bis 023 an und trägt sie ein, genau wie open() in db.mjs; migrate(db) holt danach
// nach, was neuer ist, auf demselben Weg wie der Dienst beim Start. So läuft jede neue Migration im Test
// gegen Zeilen, die im alten Stand geschrieben wurden.
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DB_DIR } from "../db.mjs";

export function oldShape(upTo, path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, applied TEXT NOT NULL)");
  for (const f of readdirSync(DB_DIR).filter(f => /^\d{3}[^/]*\.sql$/.test(f)).sort()) {
    if (Number(f.slice(0, 3)) > upTo) break;
    db.exec(readFileSync(join(DB_DIR, f), "utf8"));
    db.prepare("INSERT INTO migrations(name, applied) VALUES (?, ?)").run(f, "2026-12-01T00:00:00.000Z");
  }
  return db;
}
