/** Keyboard shortcut parsing, matching and conflict detection (pure). */
export interface Chord {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

export function parseChord(s: string): Chord | null {
  if (!s || typeof s !== "string") return null;
  const parts = s.split("+").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const c: Chord = { ctrl: false, alt: false, shift: false, meta: false, key: "" };
  for (const p of parts) {
    const l = p.toLowerCase();
    if (l === "ctrl" || l === "control") c.ctrl = true;
    else if (l === "alt") c.alt = true;
    else if (l === "shift") c.shift = true;
    else if (l === "meta" || l === "cmd" || l === "win") c.meta = true;
    else if (c.key) return null;
    else c.key = l.length === 1 ? l : l;
  }
  return c.key ? c : null;
}

export function normalizeChord(s: string): string {
  const c = parseChord(s);
  if (!c) return "";
  return [c.ctrl && "Ctrl", c.alt && "Alt", c.shift && "Shift", c.meta && "Meta", c.key.length === 1 ? c.key.toUpperCase() : c.key[0].toUpperCase() + c.key.slice(1)].filter(Boolean).join("+");
}

export function matches(e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "key" | "code">, s: string): boolean {
  const c = parseChord(s);
  if (!c) return false;
  if (e.ctrlKey !== c.ctrl || e.altKey !== c.alt || e.shiftKey !== c.shift || e.metaKey !== c.meta) return false;
  const k = (e.key || "").toLowerCase();
  // With Alt held some layouts (e.g. Polish programmer) produce diacritics; fall back to the physical code.
  const codeKey = /^Key([A-Z])$/.exec(e.code || "")?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(e.code || "")?.[1];
  return k === c.key || codeKey === c.key;
}

/** Known Spotify Desktop shortcuts we must not override. */
export const RESERVED = ["Ctrl+L", "Ctrl+N", "Ctrl+Shift+N", "Ctrl+F", "Ctrl+S", "Ctrl+R", "Ctrl+Q", "Ctrl+P", "Ctrl+Shift+Left", "Ctrl+Shift+Right", "Alt+Left", "Alt+Right", "Ctrl+Up", "Ctrl+Down", "Ctrl+Shift+Down", "Space", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z"];

export function findConflicts(map: Record<string, string>): { action: string; with: string }[] {
  const out: { action: string; with: string }[] = [];
  const seen = new Map<string, string>();
  for (const [action, chord] of Object.entries(map)) {
    const n = normalizeChord(chord);
    if (!n) continue;
    if (RESERVED.includes(n)) out.push({ action, with: "spotify" });
    const prev = seen.get(n);
    if (prev) out.push({ action, with: prev });
    else seen.set(n, action);
  }
  return out;
}

/** Subsequence fuzzy score; higher is better, -1 = no match. */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 0;
  if (t.startsWith(q)) return 1000 - t.length;
  const idx = t.indexOf(q);
  if (idx >= 0) return 800 - idx - t.length * 0.1;
  let ti = 0, score = 0, streak = 0;
  for (const ch of q) {
    const f = t.indexOf(ch, ti);
    if (f === -1) return -1;
    streak = f === ti ? streak + 1 : 0;
    score += 10 + streak * 5 - (f - ti);
    ti = f + 1;
  }
  return score;
}
