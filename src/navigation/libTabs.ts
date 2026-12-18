/**
 * Library tabs: replaces Spotify's scrolling filter chips (Playlisty / Albumy / Wykonawcy / ...) with a
 * persistent tab strip. It only drives the native chips (same React handlers), so sorting, counts and
 * Spotify's own filter state stay authoritative. Native chips are visually hidden, not removed.
 */
import { h } from "../core/dom.ts";
import { Scope, counters } from "../core/lifecycle.ts";
import { q } from "../platform/selectors.ts";
import { t } from "../i18n/index.ts";

const CHIP = ".legacy-chip, [class*='legacy-chip']";

export class LibraryTabs {
  private scope = new Scope("lib-tabs");
  private bar: HTMLElement | null = null;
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
      if (!this.bar || !this.bar.isConnected || !this.strip?.isConnected) this.mount();
    }, 1500);
  }

  private options(): HTMLElement[] {
    const root = q("leftSidebar");
    if (!root) return [];
    return [...root.querySelectorAll<HTMLElement>("[role='option']")].filter((o) => o.querySelector(CHIP));
  }

  private mount(): boolean {
    const opts = this.options();
    if (!opts.length) return false;
    const holder = opts[0].parentElement?.parentElement ?? opts[0].parentElement;
    const host = holder?.parentElement;
    if (!holder || !host) return false;
    this.strip = holder;
    holder.classList.add("ob-native-chips");
    if (!this.bar || !this.bar.isConnected) {
      this.bar = h("div", { class: "ob-lib-tabs", role: "tablist", "aria-label": t("library_tabs") });
      host.insertBefore(this.bar, holder);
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
    this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${active ? "" : " is-active"}`, "aria-selected": String(!active), onClick: () => {
      this.options().find((o) => this.checkedOf(o))?.querySelector<HTMLElement>(CHIP)?.click(); // toggling the active chip off = all
    } }, t("library_all")));
    for (const label of labels) {
      const on = label === active;
      this.bar.append(h("button", { type: "button", role: "tab", class: `ob-lib-tab${on ? " is-active" : ""}`, "aria-selected": String(on), onClick: () => this.select(label) }, label));
    }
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
    this.bar?.remove();
    this.strip?.classList.remove("ob-native-chips");
    this.scope.dispose();
  }
}
