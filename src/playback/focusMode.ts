/** Focus Mode: minimal distractions, prominent dock, easy one-click exit. */
import { h } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";

export class FocusMode {
  private active = false;
  private pill: HTMLElement | null = null;
  private since = 0;
  private tick: ReturnType<typeof setInterval> | null = null;
  private label: HTMLElement | null = null;
  private onKey = (e: KeyboardEvent) => { if (e.key === "Escape") this.set(false); };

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
    this.since = Date.now();
    this.label = h("span", { class: "ob-focus-time" }, "0 min");
    this.pill = h("div", { class: "ob-focus-pill", role: "status" }, icon("focus", { size: 16 }), h("span", null, t("focus_banner")), this.label, btn);
    document.body.append(this.pill);
    this.tick = setInterval(() => { if (this.label) this.label.textContent = `${Math.floor((Date.now() - this.since) / 60000)} min`; }, 15000);
    document.addEventListener("keydown", this.onKey);
  }

  private unmountPill(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    document.removeEventListener("keydown", this.onKey);
    this.label = null;
    this.pill?.remove();
    this.pill = null;
  }

  dispose(): void {
    this.set(false);
  }
}
