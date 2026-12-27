/**
 * Home dialogs. Fully opaque surface (explicit solid color, never a variable that can resolve to a spacing token),
 * a separate dimmed backdrop sibling (no opacity on a parent of interactive content), focus trap,
 * Escape-to-close and focus restoration.
 */
import { h } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { onNavigate } from "../components/layer.ts";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface HomeDialog {
  close: () => void;
  body: HTMLElement;
  root: HTMLElement;
}

export function openHomeDialog(o: { title: string; subtitle?: string; wide?: boolean; build: (body: HTMLElement, close: () => void) => void; footer?: (close: () => void) => HTMLElement[]; className?: string; onClose?: () => void }): HomeDialog {
  const prev = document.activeElement as HTMLElement | null;
  const body = h("div", { className: "oh-dialog-body" });
  const titleId = `oh-dlg-${Math.random().toString(36).slice(2, 8)}`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    leave();
    document.removeEventListener("keydown", onKey, true);
    root.remove();
    prev?.focus?.();
    o.onClose?.();
  };
  const dialog = h("div", { className: `oh-dialog${o.wide ? " is-wide" : ""}${o.className ? ` ${o.className}` : ""}`, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId },
    h("header", { className: "oh-dialog-head" },
      h("div", {}, h("h2", { id: titleId }, o.title), o.subtitle ? h("p", {}, o.subtitle) : null),
      h("button", { className: "oh-icon-btn", type: "button", "aria-label": t("close"), onClick: close }, icon("close", { size: 20 }))),
    body,
    o.footer ? h("footer", { className: "oh-dialog-foot" }, ...o.footer(close)) : null);
  const backdrop = h("div", { className: "oh-backdrop", onClick: close });
  const root = h("div", { className: "oh-dialog-root", "data-oh-dialog": "true", "data-font": "sans" }, backdrop, dialog);
  const onKey = (e: KeyboardEvent) => {
    if (!root.isConnected) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (!dialog.contains(active)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", onKey, true);
  const leave = onNavigate(close);
  o.build(body, close);
  document.body.append(root);
  (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? dialog.querySelector<HTMLElement>(FOCUSABLE))?.focus();
  return { close, body, root };
}
