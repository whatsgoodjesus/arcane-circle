// Temporary draft-preview diagnostics for the shared-world path. A plain event log, so the
// hooks, the host bridge and the panel all report the same stages. Nothing here records a
// token, a wizard name, an account id or any other personal data: only stage names and
// whether something was present or rejected.
const MAX_LINES = 14;
const lines = [];
const listeners = new Set();

export function note(stage, detail = "") {
  const line = { at: Date.now(), stage: String(stage).slice(0, 12), detail: String(detail).slice(0, 96) };
  lines.push(line);
  while (lines.length > MAX_LINES) lines.shift();
  for (const listener of listeners) {
    try {
      listener(line);
    } catch {
      // A diagnostics listener must never break the game.
    }
  }
}

export function readNotes() {
  return lines.slice();
}

export function clearNotes() {
  lines.length = 0;
}

export function subscribeNotes(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}