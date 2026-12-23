/**
 * Library tabs: replaces Spotify's scrolling filter chips (Playlisty / Albumy / Wykonawcy / ...) with a
 * persistent tab strip. It only drives the native chips (same React handlers), so sorting, counts and
 * Spotify's own filter state stay authoritative. Native chips are visually hidden, not removed.
 */
import { h } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { Scope, counters } from "../core/lifecycle.ts";
import { q } from "../platform/selectors.ts";
import { t } from "../i18n/index.ts";

const CHIP = ".legacy-chip, [class*='legacy-chip']";

export class LibraryTabs {
  private scope = new Scope("lib-tabs");
  private bar: HTMLElement | null = null;
  private wrap: HTMLElement | null = null;
  private prev: HTMLButtonElement | null = null;
  private next: HTMLButtonElement | null = null;
  private ro: ResizeObserver | null = null;
  private strip: HTMLElement | null = null;
  private raf = 0;
  private sig = "";
  private mo: MutationObserver | null = null;
  private moHolder: Element | null = null;

  init(): void {
    if (typeof document === "undefined") return;
    this.mount();
    // Spotify re-renders the library header (collapse/expand, locale, filters): keep the strip alive.
    this.scope.interval(() => {
      if (!this.bar || !this.wrap?.isConnected || !this.strip?.isConnected) this.mount();
    }, 1500);
  }

  private options(): HTMLElement[] {
    const root = q("leftSidebar");
    if (!root) return [];
    return [...root.querySelectorAll<HTMLElement>("[role='option']")].filter((o) => o.querySelector(CHIP));
  }

  private mount(): boolean {
    if (document.documentElement.hasAttribute?.("data-ob-lib-own")) return false; // only decorates Spotify's own library
    const opts = this.options();
    if (!opts.length) return false;
    const holder = opts[0].parentElement?.parentElement ?? opts[0].parentElement;
    const host = holder?.parentElement;
    if (!holder || !host) return false;
    this.strip = holder;
    holder.classList.add("ob-native-chips");
    if (!this.bar || !this.wrap || !this.wrap.isConnected) {
      this.teardownBar();
      const bar = h("div", { class: "ob-lib-tabs", role: "tablist", "aria-label": t("library_tabs") });
      const mk = (dir: -1 | 1) => h("button", { type: "button", class: `ob-lib-arrow ob-lib-arrow-${dir < 0 ? "prev" : "next"}`, "aria-label": t(dir < 0 ? "library_tabs_prev" : "library_tabs_next"), tabindex: "-1", hidden: true, onClick: () => bar.scrollBy({ left: dir * Math.max(80, bar.clientWidth * 0.6), behavior: "smooth" }) }, icon("chevronRight", { size: 16 }));
      this.prev = mk(-1);
      this.next = mk(1);
      this.bar = bar;
      this.wrap = h("div", { class: "ob-lib-tabrow" }, this.prev, bar, this.next);
      host.insertBefore(this.wrap, holder);
      const upd = () => this.updateArrows();
      bar.addEventListener("scroll", upd, { passive: true });
      bar.addEventListener("wheel", (e: WheelEvent) => {
        // vertical wheel / trackpad scrolls the strip sideways, but only while it overflows (never hijack a fitting strip)
        if (bar.scrollWidth <= bar.clientWidth + 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        bar.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });
      bar.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
        const tabs = [...bar.querySelectorAll<HTMLElement>("[role='tab']")];
        const i = tabs.indexOf(document.activeElement as HTMLElement);
        const j = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : Math.min(tabs.length - 1, Math.max(0, (i < 0 ? 0 : i) + (e.key === "ArrowRight" ? 1 : -1)));
        tabs[j]?.focus();
        tabs[j]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        e.preventDefault();
      });
      if (typeof ResizeObserver !== "undefined") { this.ro = new ResizeObserver(upd); this.ro.observe(bar); counters.observers++; }
    }
    this.sync(true);
    // Scoped: chip container only (Spotify re-renders chips on filter changes / library updates).
    if (this.moHolder !== holder) {
      // Spotify replaced the chip strip: release the observer on the detached one instead of stacking observers.
      this.releaseObserver();
      this.mo = new MutationObserver(() => this.schedule());
      this.mo.observe(holder, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-checked", "aria-pressed", "class"] });
      this.moHolder = holder;
      counters.observers++;
    }
    return true;
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.sync(false);
    });
  }

  private labelOf(o: HTMLElement): string {
    return (o.textContent || "").trim();
  }
  private checkedOf(o: HTMLElement): boolean {
    const c = o.querySelector(CHIP);
    return c?.getAttribute("aria-checked") === "true" || c?.getAttribute("aria-pressed") === "true" || /selected|checked/i.test(c?.className ?? "");
  }

  /** Full label set, remembered while no chip is active (Spotify hides the other chips once one is selected). */
  private known: string[] = (() => {
    try {
      const v = JSON.parse(localStorage.getItem("obsidian:lib-tabs") || "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 12) : [];
    } catch {
      return [];
    }
  })();

  private select(label: string): void {
    const find = () => this.options().find((o) => this.labelOf(o) === label);
    const active = this.options().find((o) => this.checkedOf(o));
    const target = find();
    if (active && this.labelOf(active) === label) return;
    if (active) active.querySelector<HTMLElement>(CHIP)?.click(); // clear first, then pick (native only shows the active chip)
    const pick = (n: number) => {
      const o = find();
      if (o && !this.checkedOf(o)) o.querySelector<HTMLElement>(CHIP)?.click();
      else if (!o && n < 8) this.scope.timeout(() => pick(n + 1), 60);
    };
    if (active || !target) this.scope.timeout(() => pick(0), 60);
    else target.querySelector<HTMLElement>(CHIP)?.click();
  }

  private sync(force: boolean): void {
    if (!this.bar) return;
    const opts = this.options();
    const anyChecked = opts.some((o) => this.checkedOf(o));
    if (!anyChecked && opts.length) {
      this.known = opts.map((o) => this.labelOf(o));
      try { localStorage.setItem("obsidian:lib-tabs", JSON.stringify(this.known)); } catch { /* storage unavailable */ }
    }
    const rank = (l: string) => (/playlist|playlis/i.test(l) ? 0 : /album/i.test(l) ? 1 : /wykonaw|artist/i.test(l) ? 2 : 3);
    const labels = [...(this.known.length ? this.known : opts.map((o) => this.labelOf(o)))].sort((a, b) => rank(a) - rank(b));
    const activeLabel = opts.find((o) => this.checkedOf(o));
    const active = activeLabel ? this.labelOf(activeLabel) : "";
    const sig = `${labels.join("|")}#${active}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    while (this.bar.firstChild) this.bar.removeChild(this.bar.firstChild);
    this.bar.setAttribute("data-count", String(labels.length + 1));
    this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${active ? "" : " is-active"}`, "aria-selected": String(!active), onClick: () => {
      this.options().find((o) => this.checkedOf(o))?.querySelector<HTMLElement>(CHIP)?.click(); // toggling the active chip off = all
    } }, t("library_all")));
    for (const label of labels) {
      const on = label === active;
      this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${on ? " is-active" : ""}`, "aria-selected": String(on), onClick: () => this.select(label) }, label));
    }
    // keep the selected category visible, then refresh the arrows
    this.bar.querySelector<HTMLElement>(".ob-lib-tab.is-active")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    this.updateArrows();
  }

  private updateArrows(): void {
    const bar = this.bar;
    if (!bar || !this.prev || !this.next) return;
    const max = bar.scrollWidth - bar.clientWidth;
    const left = bar.scrollLeft > 1;
    const right = bar.scrollLeft < max - 1;
    this.prev.hidden = !left;
    this.next.hidden = !right;
    this.wrap?.classList.toggle("has-left", left);
    this.wrap?.classList.toggle("has-right", right);
  }

  private teardownBar(): void {
    this.ro?.disconnect();
    if (this.ro) counters.observers--;
    this.ro = null;
    this.wrap?.remove();
    this.wrap = this.bar = this.prev = this.next = null;
  }

  private releaseObserver(): void {
    if (!this.mo) return;
    this.mo.disconnect();
    this.mo = null;
    this.moHolder = null;
    counters.observers--;
  }

  dispose(): void {
    this.releaseObserver();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.teardownBar();
    this.strip?.classList.remove("ob-native-chips");
    this.scope.dispose();
  }
}
