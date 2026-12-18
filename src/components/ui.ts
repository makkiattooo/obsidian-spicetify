/** Reusable Obsidian Design System UI components. */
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

export function Select<T extends string>(value: T, options: readonly [T, string][], label: string, onChange: (v: T) => void): HTMLSelectElement {
  const sel = h("select", { class: "ob-select", "aria-label": label });
  for (const [v, text] of options) {
    const o = h("option", { value: v }, text);
    if (v === value) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => onChange(sel.value as T));
  return sel;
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
    }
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

export function EmptyState(iconName: IconName, title: string, desc?: string): HTMLElement {
  return h("div", { class: "ob-empty" }, icon(iconName, { size: 32 }), h("strong", null, title), desc ? h("span", null, desc) : null);
}

/** Genuine miniature preview generated directly from a preset's actual palette tokens. */
export function PresetThumb(p: Preset): HTMLElement {
  const sidebar = h("div", { style: `background:${p.surface1};border:1px solid ${p.border};border-radius:4px;padding:4px;display:flex;flex-direction:column;gap:3px` },
    h("div", { style: `height:4px;width:80%;border-radius:2px;background:${p.accent}` }),
    h("div", { style: `height:3px;width:65%;border-radius:2px;background:${p.subtext};opacity:0.5` }),
    h("div", { style: `height:3px;width:72%;border-radius:2px;background:${p.muted};opacity:0.5` }),
  );
  const main = h("div", { style: `background:${p.surface1};border:1px solid ${p.border};border-radius:4px;padding:5px;display:flex;flex-direction:column;gap:4px` },
    h("div", { style: `height:6px;width:55%;border-radius:2px;background:${p.text}` }),
    h("div", { style: "display:grid;grid-template-columns:repeat(3,1fr);gap:4px;flex:1" },
      h("div", { style: `background:${p.surface2};border-radius:3px;border:1px solid ${p.border}` }),
      h("div", { style: `background:${p.surface2};border-radius:3px;border:1px solid ${p.border}` }),
      h("div", { style: `background:${p.surface3};border-radius:3px;border:1px solid ${p.border}` }),
    ),
  );
  const dock = h("div", { style: `grid-column:1/-1;background:${p.surface2};border:1px solid ${p.border};border-radius:4px;display:flex;align-items:center;justify-content:center;gap:4px` },
    h("div", { style: `width:8px;height:8px;border-radius:50%;background:${p.accent}` }),
    h("div", { style: `height:3px;width:44%;border-radius:2px;background:${p.surface3}` }),
  );
  return h("div", { class: "ob-preset-thumb", style: `background:${p.bg};border:1px solid ${p.border}` }, sidebar, main, dock);
}
