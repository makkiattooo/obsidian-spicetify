/**
 * Compact horizontal capsule selector for Spotify's 3 native shuffle modes:
 * sequential (off), Shuffle (shuffle), and Smart Shuffle (smart).
 *
 * Collapsed to the active mode. On hover or keyboard focus a capsule unfolds to the right, over its neighbours, so nothing in the
 * layout moves. The order is fixed when it opens (active mode first, under the pointer) and does not change until it has closed;
 * only the highlight travels. Uses Spotify's native ShuffleAPI exclusively.
 */
import { h, setAttr } from "../core/dom.ts";
import type { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import type { NativeShuffleMode, SpotifyPlatform } from "../platform/spotify.ts";

export const SHUFFLE_MODES: readonly NativeShuffleMode[] = ["off", "shuffle", "smart"];

export const SHUFFLE_MODE_ICON: Record<NativeShuffleMode, IconName> = {
  off: "queueAuto",
  shuffle: "shuffle",
  smart: "smartShuffle",
};

export function shuffleModeLabel(mode: NativeShuffleMode): string {
  return t(mode === "smart" ? "shuffle.mode.smart" : mode === "shuffle" ? "shuffle.mode.shuffle" : "shuffle.mode.off");
}

export interface ShufflePillOptions {
  platform: SpotifyPlatform;
  scope: Scope;
  /** Context URI for a playlist/album toolbar; omit for the global player dock. */
  contextUri?: () => string;
  /** Icon size in px (20 in dock, 20 or 24 in playlist bar). */
  iconSize?: 16 | 20 | 24;
  /** Optional class name added to the pill container. */
  className?: string;
}

export interface ShufflePill {
  readonly el: HTMLElement;
  /** Synchronizes active mode and availability with Spotify without rebuilding DOM. */
  sync: (mode?: NativeShuffleMode) => void;
}

/** Creates a shared inline horizontal capsule selector for Shuffle / Smart Shuffle. */
export function createShufflePill(opts: ShufflePillOptions): ShufflePill {
  const { platform, scope } = opts;
  const size = opts.iconSize ?? 20;
  let current: NativeShuffleMode = "off";
  let available: NativeShuffleMode[] = ["off", "shuffle", "smart"];
  let seq = 0;
  let open = false, busy = false;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  let order: NativeShuffleMode[] = [...SHUFFLE_MODES];

  const buttons = new Map<NativeShuffleMode, HTMLButtonElement>();

  const thumb = h("i", { class: "ob-shuf-thumb", "aria-hidden": "true" });
  const track = h("div", { class: "ob-shuf-track" }, thumb);
  const el = h("div", {
    class: `ob-shuf-pill${opts.className ? ` ${opts.className}` : ""}`,
    role: "radiogroup",
    "aria-label": t("dock_shuffle"),
    "data-mode": current,
  }, track);

  const pick = async (mode: NativeShuffleMode) => {
    const ctx = opts.contextUri?.() || undefined;
    if (mode === "smart" && !available.includes("smart")) {
      platform.notify(t("shuffle.smartUnavailable"), true);
      return;
    }
    if (busy) return;
    const targetMode = mode === current && !open ? nextMode() : mode;
    if (targetMode === current) return;
    const before = current;
    busy = true;
    seq++; // an availability read already on its way must not paint the old mode back
    paint(targetMode);
    const ok = await platform.setShuffleMode(targetMode, ctx).catch(() => false);
    busy = false;
    if (ok) return;
    paint(before);
    if (targetMode === "smart") {
      platform.notify(t("shuffle.smartUnavailable"), true);
      void refreshAvailability();
    }
  };

  /** Where each button and the highlight sit: the active one alone at the start while closed. */
  const layout = () => {
    if (!open) order = [current, ...SHUFFLE_MODES.filter((m) => m !== current)];
    for (const [m, b] of buttons) b.style?.setProperty?.("--slot", String(order.indexOf(m)));
    el.style?.setProperty?.("--shuf-i", String(order.indexOf(current)));
  };
  const setOpen = (v: boolean) => {
    clearTimeout(leaving);
    if (v === open) return;
    if (v) layout(); // the order it opens with
    open = v;
    el.classList.toggle("is-open", v);
    if (v) void refreshAvailability();
    else layout();
  };

  const nextMode = (): NativeShuffleMode => {
    const order = SHUFFLE_MODES.filter((m) => available.includes(m));
    if (!order.length) return current === "off" ? "shuffle" : "off";
    return order[(order.indexOf(current) + 1) % order.length];
  };

  for (const mode of SHUFFLE_MODES) {
    const btn = h("button", {
      type: "button",
      class: "ob-shuf-opt",
      role: "radio",
      "data-mode": mode,
      "aria-checked": String(mode === current),
      tabindex: mode === current ? "0" : "-1",
      title: shuffleModeLabel(mode),
      "aria-label": shuffleModeLabel(mode),
      onClick: (e: MouseEvent) => {
        e.stopPropagation();
        void pick(mode);
      },
    }, icon(SHUFFLE_MODE_ICON[mode], { size }));
    buttons.set(mode, btn);
    track.append(btn);
  }

  const paint = (mode: NativeShuffleMode) => {
    current = mode;
    setAttr(el, "data-mode", mode);
    el.classList.toggle("is-active", mode !== "off");
    el.classList.toggle("is-smart", mode === "smart");
    layout();

    for (const m of SHUFFLE_MODES) {
      const b = buttons.get(m)!;
      const active = m === mode;
      const disabled = m === "smart" && !available.includes("smart");
      b.classList.toggle("is-active", active);
      b.classList.toggle("is-unavailable", disabled);
      b.disabled = disabled;
      setAttr(b, "aria-checked", String(active));
      setAttr(b, "aria-disabled", disabled ? "true" : null);
      b.tabIndex = active ? 0 : -1;
      const base = shuffleModeLabel(m);
      const tip = m === "smart"
        ? (disabled ? `${base} — ${t("shuffle.smartUnavailable")}` : `${base} — ${t("shuffle.smartHint")}`)
        : base;
      if (b.title !== tip) { b.title = tip; setAttr(b, "aria-label", tip); }
    }
  };

  const refreshAvailability = async () => {
    if (busy) return;
    const n = ++seq;
    const ctx = opts.contextUri?.() || undefined;
    const [mode, avail] = await Promise.all([
      platform.getShuffleMode(ctx),
      platform.getAvailableShuffleModes(ctx),
    ]);
    if (scope.isDisposed || n !== seq) return;
    available = avail;
    paint(mode);
  };

  // Opening is state of the control alone: playback updates repaint it without touching this.
  scope.on(el, "pointerenter", () => setOpen(true));
  scope.on(el, "pointerleave", () => {
    clearTimeout(leaving);
    leaving = setTimeout(() => { if (!el.querySelector(":focus-visible")) setOpen(false); }, 260);
  });
  scope.on(el, "focusin", (e) => { if ((e.target as Element).matches?.(":focus-visible") ?? true) setOpen(true); });
  scope.on(el, "focusout", (e) => {
    const next = (e as FocusEvent).relatedTarget as Node | null;
    if ((!next || !el.contains(next)) && !el.matches?.(":hover")) setOpen(false);
  });
  scope.add(() => clearTimeout(leaving));

  // Keyboard navigation across the 3 options
  scope.on(el, "keydown", (e) => {
    const ev = e as KeyboardEvent;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(false);
      (document.activeElement as HTMLElement | null)?.blur?.();
      return;
    }
    const step = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    ev.preventDefault();
    ev.stopPropagation();
    setOpen(true);
    const enabled = order.filter((m) => !buttons.get(m)!.disabled);
    if (!enabled.length) return;
    const activeEl = document.activeElement as HTMLElement | null;
    const focusedMode = (activeEl?.getAttribute?.("data-mode") as NativeShuffleMode | null) ?? current;
    const at = Math.max(0, enabled.indexOf(focusedMode));
    const target = enabled[(at + step + enabled.length) % enabled.length];
    const targetBtn = buttons.get(target)!;
    for (const m of SHUFFLE_MODES) buttons.get(m)!.tabIndex = m === target ? 0 : -1;
    targetBtn.focus();
  });

  paint(platform.snapshot().shuffleMode);
  void refreshAvailability();

  return {
    el,
    sync(mode?: NativeShuffleMode) {
      if (mode !== undefined) {
        paint(mode);
        void refreshAvailability();
      } else {
        void refreshAvailability();
      }
    },
  };
}
