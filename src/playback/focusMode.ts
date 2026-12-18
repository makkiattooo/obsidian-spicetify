/** Focus Mode: minimal distractions, prominent dock, easy one-click exit. */
import { h } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";

export class FocusMode {
  private active = false;
  private pill: HTMLElement | null = null;

  get isActive(): boolean {
    return this.active;
  }

  toggle(): boolean {
    return this.set(!this.active);
  }

  set(on: boolean): boolean {
    if (this.active === on) return on;
    this.active = on;
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("ob-focus-mode", on);
      if (on) this.mountPill();
      else this.unmountPill();
    }
    return on;
  }

  private mountPill(): void {
    this.unmountPill();
    const btn = h("button", { type: "button", class: "ob-btn is-ghost", style: "min-height:26px;padding:0 10px", onClick: () => this.set(false) }, t("focus_exit"));
    this.pill = h("div", { class: "ob-focus-pill", role: "status" }, icon("focus", { size: 16 }), h("span", null, t("focus_banner")), btn);
    document.body.append(this.pill);
  }

  private unmountPill(): void {
    this.pill?.remove();
    this.pill = null;
  }

  dispose(): void {
    this.set(false);
  }
}
