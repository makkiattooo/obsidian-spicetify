/**
 * Everything Obsidian can do, by name. The palette, the top bar, the player, menus, shortcuts and macros all run the same entry, so a
 * function exists once and is described once. Actions are code that ships with Obsidian: settings can only refer to them by id.
 */
import { Emitter, Scope } from "./lifecycle.ts";
import { RESERVED, parseChord } from "./keys.ts";
import type { IconName } from "../icons/map.ts";

export const ACTION_CATEGORIES = ["playback", "player", "navigation", "search", "library", "home", "insights", "video", "cinematic", "appearance", "layout", "downloads", "settings", "account", "macros"] as const;
export type ActionCategory = (typeof ACTION_CATEGORIES)[number];
export const CONTEXTS = ["app", "home", "library", "search", "player", "cinematic", "insights", "video", "page", "track"] as const;
export type ActionContext = (typeof CONTEXTS)[number];

export interface ActionValue { value: string; label: string }
export interface Action {
  id: string;
  label: () => string;
  hint?: () => string;
  category: ActionCategory;
  icon: IconName;
  /** Default shortcuts. A sequence is written with a space: "Ctrl+K Ctrl+T". */
  keys?: string[];
  /** Where its shortcut works. A narrower place wins over "app". */
  context?: ActionContext;
  /** Also while typing in a field (only combinations with Ctrl, Alt or Meta, and function keys). */
  inFields?: boolean;
  /** Values the action accepts: "theme.set:TokyoNight". An action with values is not runnable without one. */
  values?: () => ActionValue[];
  /** Free value (a percentage, seconds) instead of a list. */
  number?: { min: number; max: number; step: number; unit: string; def: number };
  available?: () => boolean;
  /** For switches: shown as a tick. */
  on?: (value?: string) => boolean;
  run: (value: string, from?: HTMLElement) => void | Promise<unknown>;
}
export const splitRef = (ref: string): [string, string] => { const i = ref.indexOf(":"); return i < 0 ? [ref, ""] : [ref.slice(0, i), ref.slice(i + 1)]; };

export class ActionRegistry {
  private map = new Map<string, Action>();
  readonly events = new Emitter<{ change: void; ran: string }>();

  add(...list: Action[]): void { for (const a of list) this.map.set(a.id, a); this.events.emit("change", undefined); }
  remove(prefix: string): void { for (const id of [...this.map.keys()]) if (id.startsWith(prefix)) this.map.delete(id); }
  get(ref: string): Action | undefined { return this.map.get(splitRef(ref)[0]); }
  list(): Action[] { return [...this.map.values()]; }
  has(ref: string): boolean { return !!this.get(ref); }
  available(ref: string): boolean { const a = this.get(ref); if (!a) return false; try { return a.available?.() !== false; } catch { return false; } }

  /** "Theme: Tokyo Night" */
  label(ref: string): string {
    const a = this.get(ref), v = splitRef(ref)[1];
    if (!a) return ref;
    if (!v) return a.label();
    return `${a.label()}: ${a.number ? `${v}${a.number.unit}` : a.values?.().find((x) => x.value === v)?.label ?? v}`;
  }
  /** Every runnable entry: actions without values, and one per listed value. */
  entries(): { ref: string; action: Action; label: string }[] {
    return this.list().flatMap((a) => (a.values ? a.values().map((v) => ({ ref: `${a.id}:${v.value}`, action: a, label: `${a.label()}: ${v.label}` })) : a.number ? [] : [{ ref: a.id, action: a, label: a.label() }]));
  }
  run(ref: string, from?: HTMLElement): boolean {
    const a = this.get(ref), v = splitRef(ref)[1];
    if (!a || !this.available(ref) || ((a.values || a.number) && !v)) return false;
    if (a.number && !(Number(v) >= a.number.min && Number(v) <= a.number.max)) return false;
    try {
      const r = a.run(v, from);
      if (r instanceof Promise) r.catch((e) => console.warn(`[Obsidian] action ${ref} failed`, e));
    } catch (e) { console.warn(`[Obsidian] action ${ref} failed`, e); return false; }
    this.events.emit("ran", ref);
    return true;
  }
  /** Runs the steps of a macro one after another; a step that is not available is skipped. */
  async sequence(steps: string[]): Promise<void> {
    for (const s of steps) {
      const a = this.get(s);
      if (!a || !this.available(s)) continue;
      try { await a.run(splitRef(s)[1]); } catch (e) { console.warn(`[Obsidian] macro step ${s} failed`, e); }
      await new Promise((r) => setTimeout(r, 40));
    }
  }
}

// ---------------------------------------------------------------- shortcuts

const NAMES: Record<string, string> = { " ": "space", arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right", escape: "esc", delete: "del", "+": "plus" };
const PRETTY: Record<string, string> = { space: "Space", up: "↑", down: "↓", left: "←", right: "→", esc: "Esc", del: "Del", plus: "+", enter: "Enter", tab: "Tab", backspace: "Backspace", pageup: "PgUp", pagedown: "PgDn", home: "Home", end: "End" };
const MODS = new Set(["control", "shift", "alt", "meta", "altgraph", "capslock", "dead"]);

type KeyLike = Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "key" | "code">;
/** "Ctrl+Shift+K" for an event; "" for a bare modifier. Letters and digits come from the physical key, so Alt+O works on layouts where Alt types "ó". */
export function chordOf(e: KeyLike): string {
  const raw = (e.key || "").toLowerCase();
  if (!raw || MODS.has(raw)) return "";
  const phys = /^Key([A-Z])$/.exec(e.code || "")?.[1] ?? /^(?:Digit|Numpad)(\d)$/.exec(e.code || "")?.[1];
  const latin = /^[a-z0-9]$/.test(raw) && !e.altKey && !e.shiftKey;
  const key = latin ? raw : phys?.toLowerCase() ?? NAMES[raw] ?? raw;
  return canonical([e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift", e.metaKey && "meta", key].filter(Boolean).join("+"));
}
/** One spelling per combination, so strings can be compared. */
export function canonical(seq: string): string {
  return seq.trim().split(/\s+/).map((s) => {
    const c = parseChord(s.replace(/\+\+$/, "+plus"));
    if (!c) return "";
    const k = NAMES[c.key] ?? c.key;
    return [c.ctrl && "Ctrl", c.alt && "Alt", c.shift && "Shift", c.meta && "Meta", k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1)].filter(Boolean).join("+");
  }).filter(Boolean).join(" ");
}
export const prettyKeys = (seq: string): string => canonical(seq).split(" ").map((c) => c.split("+").map((p) => PRETTY[p.toLowerCase()] ?? p).join("+")).join("  ");

/** Combinations Windows or the client's own window keeps for itself: they never arrive here, or must not be taken. */
const SYSTEM = new Set(["Alt+F4", "Alt+Tab", "Alt+Shift+Tab", "Alt+Esc", "Ctrl+Esc", "Ctrl+Alt+Del", "Alt+Space", "Ctrl+Shift+Esc", "F11", "Alt+Enter", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z"].map(canonical));
/** "system": cannot be used. "spotify": works, and then Spotify's own function of that combination does not. */
export function reservedBy(seq: string): "system" | "spotify" | "" {
  const first = canonical(seq).split(" ")[0];
  if (!first || SYSTEM.has(first) || /(^|\+)Meta(\+|$)/.test(first)) return first ? "system" : "";
  return RESERVED.some((r) => canonical(r) === first) ? "spotify" : "";
}

export interface Binding { ref: string; seq: string; context: ActionContext; isDefault: boolean }
/** All shortcuts in force: the defaults, replaced per action by what the user stored. */
export function bindingsOf(reg: ActionRegistry, keys: Record<string, string[]>): Binding[] {
  const out: Binding[] = [];
  const ctx = (ref: string): ActionContext => reg.get(ref)?.context ?? "app";
  for (const a of reg.list()) if (!(a.id in keys)) for (const k of a.keys ?? []) out.push({ ref: a.id, seq: canonical(k), context: ctx(a.id), isDefault: true });
  for (const [ref, l] of Object.entries(keys)) if (reg.has(ref)) for (const k of l) { const seq = canonical(k); if (seq) out.push({ ref, seq, context: ctx(ref), isDefault: false }); }
  return out;
}
const overlap = (a: ActionContext, b: ActionContext): boolean => a === b;
/** Pairs that cannot both work: the same keys in the same place, or one being the start of the other. */
export function conflictsOf(list: Binding[]): Map<string, { with: string; prefix: boolean }[]> {
  const out = new Map<string, { with: string; prefix: boolean }[]>();
  const add = (k: string, v: { with: string; prefix: boolean }) => out.set(k, [...(out.get(k) ?? []), v]);
  for (const a of list) for (const b of list) {
    if (a === b || a.ref === b.ref || !overlap(a.context, b.context)) continue;
    if (a.seq === b.seq) add(`${a.ref}|${a.seq}`, { with: b.ref, prefix: false });
    else if (b.seq.startsWith(`${a.seq} `)) add(`${a.ref}|${a.seq}`, { with: b.ref, prefix: true });
  }
  return out;
}

const SEQUENCE_MS = 1400, PREFIX_MS = 550;
export interface KeyDeps { registry: ActionRegistry; keys: () => Record<string, string[]>; contexts: () => ReadonlySet<ActionContext>; blocked: () => boolean; pending: (seq: string) => void }

/** Listens once for the whole app. The list of shortcuts is rebuilt only when settings or actions change. */
export class KeyService {
  private scope = new Scope("keys");
  private index: Binding[] | null = null;
  private held = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private d: KeyDeps;
  /** While a shortcut is being recorded, nothing runs. */
  recording = false;
  constructor(d: KeyDeps) { this.d = d; }

  init(): void {
    this.scope.on(document, "keydown", (e) => this.handle(e), true);
    this.scope.add(this.d.registry.events.on("change", () => this.refresh()));
    if (typeof window !== "undefined") this.scope.on(window, "blur", () => this.clear());
  }
  refresh(): void { this.index = null; }
  bindings(): Binding[] { return (this.index ??= bindingsOf(this.d.registry, this.d.keys())); }
  /** The first shortcut of an action, ready to show; "" when it has none. */
  hint(ref: string): string { const b = this.bindings().find((x) => x.ref === ref); return b ? prettyKeys(b.seq) : ""; }

  private clear(): void { this.held = ""; clearTimeout(this.timer); this.d.pending(""); }
  private pickBest(list: Binding[], on: ReadonlySet<ActionContext>): Binding | undefined {
    const ok = list.filter((b) => on.has(b.context) && this.d.registry.available(b.ref));
    return ok.find((b) => b.context !== "app") ?? ok[0];
  }

  handle(e: KeyboardEvent): void {
    if (this.recording || e.isComposing || e.defaultPrevented || e.getModifierState?.("AltGraph")) return;
    const chord = chordOf(e);
    if (!chord) return;
    const el = e.target as HTMLElement | null, tag = el?.tagName ?? "";
    const typing = (tag === "INPUT" && !/^(range|checkbox|radio|button|submit|color)$/.test((el as HTMLInputElement).type)) || tag === "TEXTAREA" || tag === "SELECT" || !!el?.isContentEditable;
    const strong = e.ctrlKey || e.altKey || e.metaKey || /^F\d+$/.test(chord);
    if (typing && !strong) return;
    // Space, Enter and arrows belong to the control that has the focus.
    if (!strong && /^(Space|Enter|Up|Down|Left|Right|Tab|Home|End)$/.test(chord) && el?.closest("button, a, input, [role=slider], [role=option], [role=menuitem], [role=listitem], [role=row], [tabindex='0']")) return;
    const seq = this.held ? `${this.held} ${chord}` : chord;
    const on = this.d.contexts(), blocked = this.d.blocked();
    const usable = this.bindings().filter((b) => (!typing || this.d.registry.get(b.ref)?.inFields) && (!blocked || this.d.registry.get(b.ref)?.inFields));
    const exact = this.pickBest(usable.filter((b) => b.seq === seq), on);
    const longer = usable.some((b) => b.seq.startsWith(`${seq} `) && on.has(b.context));
    if (!exact && !longer) { if (this.held) { this.clear(); e.preventDefault(); e.stopImmediatePropagation(); } return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat && !/^playback\.(volume|seek)/.test(exact?.ref ?? "")) return;
    clearTimeout(this.timer);
    if (!longer) { this.held = ""; this.d.pending(""); this.d.registry.run(exact!.ref); return; }
    // The start of a longer sequence: wait for the next key, then fall back to the short one.
    this.held = seq;
    this.d.pending(prettyKeys(seq));
    this.timer = setTimeout(() => { this.clear(); if (exact) this.d.registry.run(exact.ref); }, exact ? PREFIX_MS : SEQUENCE_MS);
  }
  dispose(): void { this.clear(); this.scope.dispose(); }
}
