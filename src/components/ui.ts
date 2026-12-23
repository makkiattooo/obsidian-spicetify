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

/** Accessible popover menu anchored to a trigger element with viewport clamping. */
export interface MenuItem {
  label: string;
  /** Non-interactive group title. */
  header?: boolean;
  /** Render the label in this font (font pickers show each font as it looks). */
  fontFamily?: string;
  wide?: boolean;
  iconName?: IconName;
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

let activeMenuClose: (() => void) | null = null;

/** Context menu at the pointer (or at the focused element when it was opened from the keyboard). */
export function openContextMenu(ev: MouseEvent, items: MenuItem[]): () => void {
  const target = (ev.target as HTMLElement | null) ?? document.body;
  const r = target.getBoundingClientRect?.();
  const byKeyboard = ev.clientX === 0 && ev.clientY === 0 && r;
  const point = byKeyboard ? { x: r.left + 12, y: r.bottom } : { x: ev.clientX, y: ev.clientY };
  return openPopoverMenu(target, items, "left", false, point);
}

export function openPopoverMenu(anchor: HTMLElement, items: MenuItem[], align: "left" | "right" = "left", preferUp = false, point?: { x: number; y: number }): () => void {
  activeMenuClose?.();
  const menu = h("div", { class: "ob-menu", role: "menu" });
  const btns: HTMLButtonElement[] = [];

  const close = () => {
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    menu.remove();
    if (!point) anchor.setAttribute("aria-expanded", "false");
    if (activeMenuClose === close) activeMenuClose = null;
  };
  activeMenuClose = close;

  items.forEach((it) => {
    if (it.header) {
      menu.append(h("div", { class: "ob-menu-header", role: "presentation" }, it.label));
      return;
    }
    const b = h("button", {
      type: "button",
      role: "menuitem",
      class: `ob-menu-item${it.active ? " is-active" : ""}`,
      disabled: it.disabled,
      onClick: () => {
        close();
        it.onSelect();
      },
    },
      it.iconName ? icon(it.iconName, { size: 16 }) : null,
      ((): HTMLElement => {
        const lbl = h("span", { class: "ob-menu-lbl" }, it.label);
        // !important: with "font everywhere" a global !important rule would otherwise flatten every preview
        if (it.fontFamily) lbl.style.setProperty("font-family", it.fontFamily, "important");
        return lbl;
      })(),
      it.active ? icon("check", { size: 16 }) : null,
    );
    btns.push(b);
    menu.append(b);
  });

  document.body.append(menu);
  if (!point) anchor.setAttribute("aria-expanded", "true");

  // Position safely inside viewport
  const rect = point ? { left: point.x, right: point.x, top: point.y, bottom: point.y, width: 0, height: 0 } : anchor.getBoundingClientRect?.() ?? { left: 12, right: 200, top: 40, bottom: 76, width: 180, height: 36 };
  const vw = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight || 800 : 800;
  const wide = items.some((i) => i.wide);
  const mw = Math.min(wide ? 360 : 280, Math.max(rect.width, wide ? 300 : 190));
  if (wide) { menu.style.maxHeight = "min(460px, calc(100vh - 24px))"; menu.style.maxWidth = "min(360px, calc(100vw - 16px))"; }
  menu.style.minWidth = `${Math.round(mw)}px`;
  const estH = menu.offsetHeight || Math.min(wide ? 460 : 320, items.length * 38 + 12); // real height once it is in the page
  let left = align === "right" ? rect.right - mw : rect.left;
  left = Math.max(8, Math.min(vw - mw - 8, left));
  const openUp = preferUp || (rect.bottom + estH > vh - 12 && rect.top > estH);
  const top = openUp ? Math.max(8, rect.top - estH - 6) : Math.min(vh - estH - 8, rect.bottom + 6);
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;

  let idx = Math.max(0, btns.findIndex((b) => b.classList.contains("is-active")));
  btns[idx]?.focus?.();

  const onOutside = (e: Event) => {
    const target = e.target as Node | null;
    if (target && !menu.contains(target) && (point || !anchor.contains(target))) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      anchor.focus?.();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      idx = (idx + 1) % btns.length;
      btns[idx]?.focus?.();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      idx = (idx - 1 + btns.length) % btns.length;
      btns[idx]?.focus?.();
    } else if (e.key === "Home") {
      e.preventDefault();
      idx = 0;
      btns[0]?.focus?.();
    } else if (e.key === "End") {
      e.preventDefault();
      idx = btns.length - 1;
      btns[idx]?.focus?.();
    } else if (e.key === "Tab") {
      close(); // a menu is one tab stop: Tab leaves it
    } else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLocaleLowerCase();
      const from = btns.slice(idx + 1).concat(btns.slice(0, idx + 1));
      const hit = from.find((b) => b.textContent?.trim().toLocaleLowerCase().startsWith(k));
      if (hit) { e.preventDefault(); e.stopPropagation(); idx = btns.indexOf(hit); hit.focus?.(); }
    }
  };
  document.addEventListener("pointerdown", onOutside, true);
  document.addEventListener("keydown", onKey, true);
  return close;
}

/** Anchored panel for richer content than a menu (devices, view options). Same dismissal rules as a menu; stays inside the window. */
export function openPanel(anchor: HTMLElement, body: HTMLElement, opts: { label: string; width?: number; onClose?: () => void }): () => void {
  if (anchor.getAttribute("aria-expanded") === "true" && activeMenuClose) { activeMenuClose(); return () => {}; }
  activeMenuClose?.();
  const panel = h("div", { class: "ob-panel", role: "dialog", "aria-label": opts.label, tabindex: "-1", style: `width:min(${opts.width ?? 340}px, calc(100vw - 16px))` }, body);
  document.body.append(panel);
  const place = () => {
    const r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, w = panel.offsetWidth;
    const up = r.top > vh - r.bottom;
    panel.style.maxHeight = `${Math.max(160, Math.round((up ? r.top : vh - r.bottom) - 16))}px`;
    panel.style.left = `${Math.round(Math.max(8, Math.min(vw - w - 8, r.right - w)))}px`;
    // anchored by the near edge, so a list that grows does not move the anchor side
    panel.style.top = up ? "auto" : `${Math.round(r.bottom + 8)}px`;
    panel.style.bottom = up ? `${Math.round(vh - r.top + 8)}px` : "auto";
  };
  const close = () => {
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", place);
    const inside = panel.contains(document.activeElement);
    panel.remove();
    anchor.setAttribute("aria-expanded", "false");
    if (activeMenuClose === close) activeMenuClose = null;
    if (inside) anchor.focus?.();
    opts.onClose?.();
  };
  const onOutside = (e: Event) => {
    const n = e.target as Element | null;
    if (n && !panel.contains(n) && !anchor.contains(n) && !n.closest?.(".ob-menu")) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (!panel.contains(document.activeElement)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = [...panel.querySelectorAll<HTMLElement>("[data-nav]:not([disabled])")];
      if (!items.length || (document.activeElement as HTMLElement).tagName === "INPUT") return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    } else trapTab(e, panel);
  };
  document.addEventListener("pointerdown", onOutside, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", place);
  activeMenuClose = close;
  anchor.setAttribute("aria-expanded", "true");
  place();
  (panel.querySelector<HTMLElement>("[data-nav]:not([disabled])") ?? panel).focus?.();
  return close;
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
    if (btn.getAttribute("aria-expanded") === "true") {
      activeMenuClose?.();
      return;
    }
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
export function openModal(opts: {
  title: string;
  body: Node | string;
  actions?: HTMLElement[];
  onClose?: () => void;
}): () => void {
  const prevFocus = document.activeElement as HTMLElement | null;
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    backdrop.remove();
    prevFocus?.focus?.();
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else trapTab(e, backdrop);
  };
  const closeBtn = IconButton("close", t("close"), close, { size: 20 });
  const dialog = h(
    "div",
    { class: "ob-dialog", role: "dialog", "aria-modal": "true", "aria-label": opts.title },
    h("div", { class: "ob-dialog-head" }, h("h2", null, opts.title), closeBtn),
    h("div", { class: "ob-dialog-body" }, opts.body),
    opts.actions?.length ? h("div", { class: "ob-dialog-foot" }, ...opts.actions) : null,
  );
  const backdrop = h("div", { class: "ob-backdrop" }, dialog);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener("keydown", onKey, true);
  document.body.append(backdrop);
  closeBtn.focus();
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
    if (btn.getAttribute("aria-expanded") === "true") {
      activeMenuClose?.();
      return;
    }
    onOpen?.();
    const items: MenuItem[] = [];
    for (const g of groups) {
      items.push({ label: g.title, header: true, onSelect: () => {} });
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
