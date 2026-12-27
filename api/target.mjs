// target.mjs — das Ziel einer Anfrage lesen (2026-12-27; Audit Fund 7, zweite Runde A6).
// Gelesen wird nur die Pfadform: genau ein «/» am Anfang, kein «//» und kein «/\» (das läse new URL() als Rechner),
// und kein Tabulator oder Zeilenende irgendwo. Die streicht new URL(), bevor es liest: «/<Tab>/x/api/me» begänne
// sonst mit einem einzelnen «/» und würde doch als «//x/api/me» gelesen, Rechner x, Pfad /api/me. Nodes HTTP-Leser
// weist solche Ziele heute schon ab; diese Prüfung verlässt sich nicht darauf.
// Zurück kommt die URL (gegen einen gedachten Rechner «x» gelesen) oder null: dann antwortet der Dienst mit 400.
export function readTarget(raw) {
  const target = String(raw ?? "");
  if (!/^\/(?![\/\\])[^\t\r\n]*$/.test(target)) return null;
  try { return new URL(target, "http://x"); } catch { return null; }
}
