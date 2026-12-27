/**
 * Unified Obsidian Design System UI Components.
 * Zero unstyled native <select> popups: Select renders a custom accessible
 * dropdown with keyboard navigation, outside-click dismissal, Escape and
 * viewport clamping.
 */
import { h } from "../core/dom.ts";
import { normalizeHex } from "../core/color.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import type { Preset } from "../state/config.ts";
import { Layer, layerOf, type LayerOptions } from "./layer.ts";

export function Button(label: string, onClick: () => void, opts: { variant?: "default" | "primary" | "danger" | "ghost"; iconName?: IconName; disabled?: boolean; title?: string } = {}): HTMLButtonElement {
  const cls = ["ob-btn", opts.variant && opts.variant !== "default" ? `is-${opts.variant}` : ""].filter(Boolean).join(" ");
  return h("button", { type: "button", class: cls, disabled: opts.disabled, title: opts.title, onClick }, opts.iconName ? icon(opts.iconName, { size: 16 }) : null, label);
}

export function IconButton(iconName: IconName, label: string, onClick: () => void, opts: { size?: 16 | 20 | 24 | 28; active?: boolean; fill?: boolean; className?: string; disabled?: boolean } = {}): HTMLButtonElement {
  const cls = ["ob-icon-btn", opts.active ? "is-active" : "", opts.className || ""].filter(Boolean).join(" ");
  return h("button", { type: "button", class: cls, title: label, "aria-label": label, "aria-pressed": opts.active ? "true" : undefined, disabled: opts.disabled, onClick }, icon(iconName, { size: opts.size ?? 20, fill: opts.fill ?? opts.active }));
}

export function Switch(checked: boolean, label: string, onChange: (v: boolean) => void): HTMLButtonElement {
  const btn = h("button", { type: "button", role: "switch", class: "ob-switch", "aria-checked": String(checked), "aria-label": label }, h("span", { class: "ob-switch-thumb" }));
  btn.addEventListener("click", () => {
    const next = btn.getAttribute("aria-checked") !== "true";
    btn.setAttribute("aria-checked", String(next));
    onChange(next);
  });
  return btn;
}

export function Slider(value: number, min: number, max: number, step: number, unit: string, label: string, onChange: (v: number) => void): HTMLElement {
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v - min) / (max - min || 1)) * 100))}%`;
  const valEl = h("span", { class: "ob-slider-val" }, `${value}${unit}`);
  const inp = h("input", { type: "range", class: "ob-slider", min, max, step, value, "aria-label": label, style: `--ob-pct:${pct(value)}` });
  inp.addEventListener("input", () => {
    const n = Number(inp.value);
    inp.style.setProperty("--ob-pct", pct(n));
    valEl.textContent = `${n}${unit}`;
    onChange(n);
  });
  return h("div", { class: "ob-slider-wrap" }, inp, valEl);
}

/** One entry of a menu, at any level. */
export interface MenuItem {
  label: string;
  /** Non-interactive group title. */
  header?: boolean;
  /** Line between groups. */
  separator?: boolean;
  /** Render the label in this font (font pickers show each font as it looks). */
  fontFamily?: string;
  wide?: boolean;
  iconName?: IconName;
  /** Second, quieter line. */
  hint?: string;
  shortcut?: string;
  /** Registered action this entry performs: its current shortcut is shown and works while the menu is open. */
  action?: string;
  image?: string;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
  /** Submenu; a function is asked when the submenu opens. */
  children?: MenuItem[] | (() => MenuItem[] | Promise<MenuItem[]>);
  /** Keeps the menu open (switches inside a menu). */
  keepOpen?: boolean;
  onSelect?: () => void;
}

export const menuLine: MenuItem = { label: "", separator: true };

/** The shortcut registry, as far as menus need it: what to show and which key press means which action. */
export interface MenuKeys { hint: (ref: string) => string; matches: (ref: string, e: KeyboardEvent) => boolean }
let keys: MenuKeys = { hint: () => "", matches: () => false };
export function setMenuKeys(k: MenuKeys): void { keys = k; }

let wanted = "";
/** Runs a row's menu entry without showing the menu, so a shortcut and the menu can never do different things. */
export function performMenuAction(ref: string, row: HTMLElement): void {
  wanted = ref;
  try { row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); } finally { wanted = ""; }
}

/** Context menu at the pointer (or at the focused element when it was opened from the keyboard). */
export function openContextMenu(ev: MouseEvent, items: MenuItem[]): () => void {
  const target = (ev.target as HTMLElement | null) ?? document.body;
  const r = target.getBoundingClientRect?.();
  const byKeyboard = ev.clientX === 0 && ev.clientY === 0 && r;
  const point = byKeyboard ? { x: r.left + 12, y: r.bottom } : { x: ev.clientX, y: ev.clientY };
  if (wanted) {
    const it = items.find((i) => i.action === wanted && !i.disabled);
    wanted = "";
    if (!it) return () => {};
    if (!it.children) { it.onSelect?.(); return () => {}; }
    let layer: Layer | null = null;
    void Promise.resolve(typeof it.children === "function" ? it.children() : it.children).then((list) => { layer = openMenu(list, { anchor: target, point, label: it.label }); });
    return () => layer?.close();
  }
  return openMenu(items, { anchor: target, point }).close;
}

export function openPopoverMenu(anchor: HTMLElement, items: MenuItem[], align: "left" | "right" = "left", preferUp = false, point?: { x: number; y: number }): () => void {
  return openMenu(items, { anchor, point, align: align === "right" ? "end" : "start", side: preferUp ? "top" : "bottom" }).close;
}

/** Menu with any number of levels. Arrow keys, Home/End, first letters, Right/Left for submenus; closing gives the focus back. */
export function openMenu(items: MenuItem[], opts: LayerOptions & { label?: string }): Layer {
  // the button that opened a menu closes it again; every top bar, dock and page button gets this from here
  const already = opts.anchor && !opts.point && !opts.parent ? layerOf(opts.anchor) : undefined;
  if (already) { already.close(); return already; }
  const menu = h("div", { class: `ob-menu${items.some((i) => i.wide) ? " is-wide" : ""}`, role: "menu", "aria-label": opts.label });
  const rows: { el: HTMLButtonElement; it: MenuItem }[] = [];
  let sub: Layer | null = null, wait: ReturnType<typeof setTimeout> | undefined;
  const anchorWidth = opts.point ? 0 : opts.anchor?.getBoundingClientRect?.().width ?? 0;
  if (!opts.parent && anchorWidth > 190) menu.style.minWidth = `${Math.round(Math.min(360, anchorWidth))}px`;

  const root = (l: Layer): Layer => { let x = l; while (x.parent && x.parent.el.classList.contains("ob-menu")) x = x.parent; return x; };
  const openSub = async (row: { el: HTMLButtonElement; it: MenuItem }, focus: boolean) => {
    if (sub && !sub.closed && sub.opts.anchor === row.el) { if (focus) sub.el.querySelector<HTMLElement>("button:not(:disabled)")?.focus(); return; }
    sub?.close();
    const src = row.it.children!;
    const got = typeof src === "function" ? src() : src;
    const list = Array.isArray(got) ? got : await got.catch((): MenuItem[] => [{ label: t("menu.loadFailed"), disabled: true }]);
    if (layer.closed || !row.el.isConnected) return;
    sub = openMenu(list, { anchor: row.el, parent: layer, side: "right", align: "start", gap: 2, label: row.it.label });
    if (!focus) row.el.focus({ preventScroll: true });
  };

  for (const it of items) {
    if (it.separator) { menu.append(h("div", { class: "ob-menu-line", role: "separator" })); continue; }
    if (it.header) { menu.append(h("div", { class: "ob-menu-header", role: "presentation" }, it.label)); continue; }
    const lbl = h("span", { class: "ob-menu-lbl" }, it.label, it.hint ? h("small", null, it.hint) : null);
    // !important: with "font everywhere" a global !important rule would otherwise flatten every preview
    if (it.fontFamily) lbl.style.setProperty("font-family", it.fontFamily, "important");
    const el = h("button", {
      type: "button", role: "menuitem", class: `ob-menu-item${it.active ? " is-active" : ""}${it.danger ? " is-danger" : ""}`, disabled: it.disabled,
      "aria-haspopup": it.children ? "menu" : undefined, "aria-expanded": it.children ? "false" : undefined,
      onClick: () => {
        if (it.children) { void openSub(row, true); return; }
        if (!it.keepOpen) root(layer).close();
        it.onSelect?.();
      },
    },
      it.image ? h("img", { class: "ob-menu-img", src: it.image, alt: "", decoding: "async" }) : it.iconName ? icon(it.iconName, { size: 16 }) : null,
      lbl,
      it.shortcut || (it.action && keys.hint(it.action)) ? h("span", { class: "ob-kbd" }, it.shortcut || keys.hint(it.action!)) : null,
      it.children ? icon("chevronRight", { size: 16 }) : it.active ? icon("check", { size: 16 }) : null);
    const row = { el, it };
    // The pointer needs a moment to cross to an open submenu; only resting on another row changes it.
    el.addEventListener("pointerenter", () => { clearTimeout(wait); wait = setTimeout(() => { if (it.children) void openSub(row, false); else sub?.close(); }, 140); });
    rows.push(row);
    menu.append(el);
  }
  if (!rows.length) menu.append(h("div", { class: "ob-menu-header" }, t("menu.empty")));

  const focusRow = (i: number) => { const on = rows.filter((r) => !r.it.disabled); if (on.length) on[(i + on.length) % on.length].el.focus?.(); };
  const at = () => rows.filter((r) => !r.it.disabled).findIndex((r) => r.el === document.activeElement);
  const onKey = (e: KeyboardEvent): boolean | void => {
    const done = () => { e.preventDefault(); e.stopPropagation(); return true; };
    const cur = rows.find((r) => r.el === document.activeElement);
    if (e.key === "ArrowDown") { focusRow(at() + 1); return done(); }
    if (e.key === "ArrowUp") { focusRow(at() < 0 ? -1 : at() - 1); return done(); }
    if (e.key === "Home") { focusRow(0); return done(); }
    if (e.key === "End") { focusRow(-1); return done(); }
    if (e.key === "ArrowRight" && cur?.it.children) { void openSub(cur, true); return done(); }
    if (e.key === "ArrowLeft" && opts.parent) { layer.close(); return done(); }
    if (e.key === "Tab") { root(layer).close(); return true; }
    const bound = rows.find((r) => r.it.action && !r.it.disabled && keys.matches(r.it.action, e));
    if (bound) { done(); bound.el.click(); return true; }
    if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLocaleLowerCase(), on = rows.filter((r) => !r.it.disabled), i = at();
      const hit = on.slice(i + 1).concat(on.slice(0, i + 1)).find((r) => r.it.label.trim().toLocaleLowerCase().startsWith(k));
      if (hit) { hit.el.focus?.(); return done(); }
    }
  };
  const layer = new Layer(menu, { ...opts, onKey, onClose: () => { clearTimeout(wait); opts.onClose?.(); } });
  const first = rows.find((r) => r.it.active && !r.it.disabled) ?? rows.find((r) => !r.it.disabled);
  first?.el.focus?.();
  return layer;
}

/** Anchored panel for richer content than a menu (devices, playlists, notifications). Same dismissal rules as a menu. */
export function openPanel(anchor: HTMLElement, body: HTMLElement, opts: { label: string; width?: number; maxHeight?: number; point?: { x: number; y: number }; onClose?: () => void }): () => void {
  const already = opts.point ? undefined : layerOf(anchor);
  if (already) { already.close(); return () => {}; }
  const panel = h("div", { class: "ob-panel", role: "dialog", "aria-label": opts.label, tabindex: "-1", style: `width:min(${opts.width ?? 340}px, calc(100vw - 16px))` }, body);
  const r = anchor.getBoundingClientRect(), vh = window.innerHeight || 800;
  const onKey = (e: KeyboardEvent): boolean | void => {
    if (!panel.contains(document.activeElement)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = [...panel.querySelectorAll<HTMLElement>("[data-nav]:not([disabled])")];
      if (!items.length || (document.activeElement as HTMLElement).tagName === "INPUT" && e.key === "ArrowUp") return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      return true;
    }
    trapTab(e, panel);
  };
  const layer = new Layer(panel, { anchor, point: opts.point, align: "end", gap: 8, side: r.top > vh - r.bottom ? "top" : "bottom", maxHeight: opts.maxHeight, onKey, onClose: opts.onClose });
  (panel.querySelector<HTMLElement>("[data-autofocus], [data-nav]:not([disabled])") ?? panel).focus?.();
  return layer.close;
}

/** Custom accessible Obsidian Dropdown (replaces native browser <select>). */
export function Select<T extends string>(value: T, options: readonly [T, string][], label: string, onChange: (v: T) => void): HTMLElement {
  let current = value;
  const lblEl = h("span", { class: "ob-dropdown-lbl" }, options.find(([v]) => v === current)?.[1] ?? current);
  const btn = h("button", {
    type: "button",
    class: "ob-dropdown-trigger",
    "aria-haspopup": "menu",
    "aria-expanded": "false",
    "aria-label": label,
  }, lblEl, icon("expand", { size: 16 }));

  btn.addEventListener("click", () => {
    openPopoverMenu(
      btn,
      options.map(([v, text]) => ({
        label: text,
        active: v === current,
        onSelect: () => {
          current = v;
          lblEl.textContent = text;
          onChange(v);
        },
      })),
    );
  });
  return btn;
}

export function Segmented<T extends string>(value: T, options: readonly [T, string][], onChange: (v: T) => void): HTMLElement {
  const wrap = h("div", { class: "ob-segmented", role: "radiogroup" });
  const btns: HTMLButtonElement[] = [];
  for (const [v, text] of options) {
    const b = h("button", { type: "button", role: "radio", class: v === value ? "is-active" : "", "aria-checked": String(v === value) }, text);
    b.addEventListener("click", () => {
      btns.forEach((x) => {
        const active = x === b;
        x.classList.toggle("is-active", active);
        x.setAttribute("aria-checked", String(active));
      });
      onChange(v);
    });
    btns.push(b);
    wrap.append(b);
  }
  const rove = () => btns.forEach((x) => { x.tabIndex = x.classList.contains("is-active") ? 0 : -1; });
  rove();
  if (!btns.some((x) => x.tabIndex === 0) && btns[0]) btns[0].tabIndex = 0;
  wrap.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = Math.max(0, btns.indexOf(document.activeElement as HTMLButtonElement));
    const nextBtn = btns[(at + step + btns.length) % btns.length];
    nextBtn.click();
    nextBtn.focus();
  });
  wrap.addEventListener("click", rove);
  return wrap;
}

export function ColorControl(value: string, placeholder: string, onChange: (v: string) => void): HTMLElement {
  const picker = h("input", { type: "color", class: "ob-color-swatch", value: normalizeHex(value, "#8ab4ff"), "aria-label": placeholder });
  const text = h("input", { type: "text", class: "ob-input", value, placeholder, style: "width:108px" });
  picker.addEventListener("input", () => {
    text.value = picker.value;
    onChange(picker.value);
  });
  text.addEventListener("change", () => {
    const raw = text.value.trim();
    if (!raw) return onChange("");
    const valid = normalizeHex(raw, "");
    if (valid) {
      picker.value = valid;
      text.value = valid;
      onChange(valid);
    }
  });
  return h("div", { class: "ob-color-wrap" }, picker, text);
}

/** Keeps Tab inside `root` while a modal surface is open. */
export function trapTab(e: KeyboardEvent, root: HTMLElement): void {
  if (e.key !== "Tab") return;
  const items = [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1], cur = document.activeElement;
  if (!root.contains(cur)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
}

/** Accessible modal dialog with Escape, outside click, and focus restoration. */
export function openModal(opts: { title: string; body: Node | string; actions?: HTMLElement[]; wide?: boolean; onClose?: () => void }): () => void {
  const close = () => layer.close();
  const closeBtn = IconButton("close", t("close"), close, { size: 20 });
  const dialog = h("div", { class: `ob-dialog${opts.wide ? " is-wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": opts.title },
    h("div", { class: "ob-dialog-head" }, h("h2", null, opts.title), closeBtn),
    h("div", { class: "ob-dialog-body" }, opts.body),
    opts.actions?.length ? h("div", { class: "ob-dialog-foot" }, ...opts.actions) : null);
  const backdrop = h("div", { class: "ob-backdrop" }, dialog);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
  const layer: Layer = new Layer(backdrop, { modal: true, onKey: (e) => { trapTab(e, backdrop); }, onClose: opts.onClose });
  (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? closeBtn).focus();
  return close;
}

export function confirmDialog(title: string, message: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v: boolean) => {
      if (settled) return;
      settled = true;
      close();
      resolve(v);
    };
    const close = openModal({
      title,
      body: h("p", { style: "margin:0" }, message),
      actions: [
        Button(t("cancel"), () => finish(false)),
        Button(t("confirm"), () => finish(true), { variant: danger ? "danger" : "primary" }),
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
  });
}

export function EmptyState(iconName: IconName, title: string, desc?: string, action?: HTMLElement): HTMLElement {
  return h("div", { class: "ob-empty" }, icon(iconName, { size: 32 }), h("strong", null, title), desc ? h("span", null, desc) : null, action ?? null);
}

export function PresetThumb(p: Preset): HTMLElement {
  const sidebar = h("div", { style: `background:${p.surface1};border-radius:4px;padding:4px;display:flex;flex-direction:column;gap:3px` },
    h("div", { style: `height:4px;width:80%;border-radius:2px;background:${p.accent}` }),
    h("div", { style: `height:3px;width:65%;border-radius:2px;background:${p.subtext};opacity:0.5` }),
    h("div", { style: `height:3px;width:72%;border-radius:2px;background:${p.muted};opacity:0.5` }),
  );
  const main = h("div", { style: `background:${p.surface1};border-radius:4px;padding:5px;display:flex;flex-direction:column;gap:4px` },
    h("div", { style: `height:6px;width:55%;border-radius:2px;background:${p.text}` }),
    h("div", { style: "display:grid;grid-template-columns:repeat(3,1fr);gap:4px;flex:1" },
      h("div", { style: `background:${p.surface2};border-radius:3px` }),
      h("div", { style: `background:${p.surface2};border-radius:3px` }),
      h("div", { style: `background:${p.surface3};border-radius:3px` }),
    ),
  );
  const dock = h("div", { style: `grid-column:1/-1;background:${p.surface2};border-radius:4px;display:flex;align-items:center;justify-content:center;gap:4px` },
    h("div", { style: `width:8px;height:8px;border-radius:50%;background:${p.accent}` }),
    h("div", { style: `height:3px;width:44%;border-radius:2px;background:${p.surface3}` }),
  );
  return h("div", { class: "ob-preset-thumb", style: `background:${p.bg}` }, sidebar, main, dock);
}

/** Plain text field (committed on change/blur, Enter to apply). */
export function TextField(value: string, placeholder: string, onChange: (v: string) => void): HTMLElement {
  const inp = h("input", { type: "text", class: "ob-input", value, placeholder, spellcheck: "false", maxlength: "60" }) as HTMLInputElement;
  const commit = () => { if (inp.value !== value) onChange(inp.value.trim()); };
  inp.addEventListener("change", commit);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } });
  return h("div", { class: "ob-textfield" }, inp);
}

/** Dropdown whose options are rendered in their own typeface; `onOpen` lets callers preload web fonts for the previews. */
export function FontSelect(currentLabel: string, currentFamily: string, groups: { title: string; items: { label: string; family: string; active: boolean; keepOpen?: boolean; onSelect: () => void }[] }[], label: string, onOpen?: () => void): HTMLElement {
  const lblEl = h("span", { class: "ob-dropdown-lbl" }, currentLabel);
  if (currentFamily) lblEl.style.setProperty("font-family", currentFamily, "important");
  const btn = h("button", { type: "button", class: "ob-dropdown-trigger", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": label }, lblEl, icon("expand", { size: 16 }));
  btn.addEventListener("click", () => {
    onOpen?.();
    const items: MenuItem[] = [];
    for (const g of groups) {
      items.push({ label: g.title, header: true });
      for (const it of g.items) items.push({ label: it.label, fontFamily: it.family, active: it.active, wide: true, onSelect: () => {
        if (it.keepOpen) {
          it.onSelect();
          setTimeout(() => btn.click(), 500); // reopen so the freshly loaded previews are visible
          return;
        }
        lblEl.textContent = it.label;
        lblEl.style.setProperty("font-family", it.family, "important");
        it.onSelect();
      } });
    }
    openPopoverMenu(btn, items);
  });
  return btn;
}

/** Asks for one short name. */
export function askText(title: string, value: string, done: (v: string) => void, max = 40): void {
  const input = h("input", { type: "text", class: "ob-input", maxlength: String(max), value, "aria-label": title });
  let close = () => {};
  const ok = () => { const v = input.value.trim(); if (!v) { input.focus(); return; } close(); done(v); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok(); } });
  close = openModal({ title, body: h("div", { class: "ob-form" }, input), actions: [Button(t("cancel"), () => close()), Button(t("save"), ok, { variant: "primary" })] });
  input.focus();
}
