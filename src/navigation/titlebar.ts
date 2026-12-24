/**
 * Title-bar guard.
 *
 * Root cause addressed: the global nav bar is an app-region "drag" surface. Chromium routes
 * pointer events inside a drag region to the OS (no click/pointer events reach the page), so any
 * interactive element that is not explicitly `no-drag` — including controls Spotify re-mounts after
 * a React update — silently stops responding. A static selector list cannot keep up, so this guard:
 *   1. audits every interactive control in the bar with elementFromPoint (hit-test),
 *   2. marks controls that would be swallowed with `.ob-nodrag` (CSS: app-region no-drag),
 *   3. re-audits (rAF-batched, scoped to the nav subtree) after remounts and window resizes,
 *   4. reserves the real caption-button width (Window Controls Overlay when available),
 *   5. keeps a bounded ring buffer of nav pointer events for diagnostics.
 * It never covers the bar with an overlay; empty areas remain native drag regions.
 */
import { Scope } from "../core/lifecycle.ts";
import { q } from "../platform/selectors.ts";

export const INTERACTIVE = "button, a[href], input, select, textarea, [role='button'], [role='combobox'], [role='link'], [role='tab'], [tabindex]:not([tabindex='-1'])";

export interface HitResult {
  label: string;
  rect: { x: number; y: number; w: number; h: number };
  ok: boolean;
  reason?: "occluded" | "zero-size" | "drag-region" | "drag-override";
  occluder?: string;
}

export interface NavEventRecord {
  t: number;
  type: string;
  target: string;
  insideInteractive: boolean;
  defaultPrevented: boolean;
}

export const describe = (el: Element | null): string => {
  if (!el) return "null";
  const id = el.id ? `#${el.id}` : "";
  const tid = el.getAttribute("data-testid");
  const cls = typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join("") : "";
  return `${el.tagName.toLowerCase()}${id}${cls}${tid ? `[data-testid=${tid}]` : ""}`;
};

const appRegion = (el: Element): string => {
  try {
    const cs = getComputedStyle(el) as CSSStyleDeclaration & { webkitAppRegion?: string };
    return (cs.webkitAppRegion || cs.getPropertyValue("-webkit-app-region") || "").trim();
  } catch {
    return "";
  }
};

/** Pure-ish audit: hit-tests the centre of each control. */
export function auditControls(root: ParentNode, doc: Document = document): HitResult[] {
  const out: HitResult[] = [];
  const drag = [...root.querySelectorAll<HTMLElement>("*")].filter((o) => appRegion(o) === "drag");
  root.querySelectorAll<HTMLElement>(INTERACTIVE).forEach((el) => {
    const r = el.getBoundingClientRect();
    const label = el.getAttribute("aria-label") || el.getAttribute("data-testid") || describe(el);
    const rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    if (r.width < 1 || r.height < 1) {
      out.push({ label, rect, ok: true, reason: "zero-size" });
      return;
    }
    const top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && !(el === top || el.contains(top) || top.contains(el))) {
      out.push({ label, rect, ok: false, reason: "occluded", occluder: describe(top) });
      return;
    }
    if (appRegion(el) === "drag") {
      out.push({ label, rect, ok: false, reason: "drag-region" });
      return;
    }
    // Chromium resolves overlapping regions in DOM order: a LATER drag element covering the control wins over its no-drag.
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const over = drag.find((o) => {
      if (o === el || o.contains(el) || el.contains(o) || !(el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
      const b = o.getBoundingClientRect();
      return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
    });
    if (over) {
      out.push({ label, rect, ok: false, reason: "drag-override", occluder: describe(over) });
      return;
    }
    out.push({ label, rect, ok: true });
  });
  return out;
}

export class TitlebarGuard {
  private scope = new Scope("titlebar");
  private events: NavEventRecord[] = [];
  private last: HitResult[] = [];
  private repaired = 0;
  private raf = 0;
  private captionWidth = 138;
  /** Known width of Spotify's window buttons in CSS pixels, when there is one. */
  caption: () => number | null = () => null;

  init(): void {
    if (typeof document === "undefined") return;
    this.measureCaption();
    this.schedule();

    const record = (e: Event) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(".Root__globalNav, .main-globalNav-globalNav, .ob-chrome-actions")) return;
      this.events.push({ t: Date.now(), type: e.type, target: describe(t), insideInteractive: !!t.closest(INTERACTIVE), defaultPrevented: e.defaultPrevented });
      if (this.events.length > 40) this.events.shift();
    };
    for (const type of ["pointerdown", "click"]) this.scope.on(document, type, record, true);

    const nav = this.nav();
    if (nav) this.scope.observe(nav, { childList: true, subtree: true }, () => this.schedule());
    else {
      // Nav not mounted yet: bounded wait, then give up (route-level remounts re-enter via schedule()).
      let tries = 0;
      const stop = this.scope.interval(() => {
        tries++;
        const n = this.nav();
        if (n) {
          stop();
          this.scope.observe(n, { childList: true, subtree: true }, () => this.schedule());
          this.schedule();
        } else if (tries >= 40) stop();
      }, 300);
    }
    this.scope.on(window, "resize", () => { this.measureCaption(); this.schedule(); });
    const wco = (navigator as any).windowControlsOverlay;
    if (wco?.addEventListener) {
      const onGeo = () => { this.measureCaption(); this.schedule(); };
      wco.addEventListener("geometrychange", onGeo);
      this.scope.add(() => wco.removeEventListener("geometrychange", onGeo));
    }
  }

  private nav(): HTMLElement | null {
    return q("globalNav");
  }

  /** Real caption-button width: Window Controls Overlay geometry where exposed, else the Windows default. */
  measureCaption(): void {
    let w = Math.ceil(this.caption() ?? 138);
    try {
      const wco = (navigator as any).windowControlsOverlay;
      if (wco?.visible) {
        const r = wco.getTitlebarAreaRect();
        if (r && r.width > 0) w = Math.max(0, Math.round(window.innerWidth - (r.x + r.width)));
      }
    } catch {
      /* fall back to default */
    }
    if (document.fullscreenElement) w = 0;
    this.captionWidth = w;
    document.documentElement.style.setProperty("--ob-caption-w", `${w}px`);
  }

  schedule(): void {
    if (this.raf || typeof requestAnimationFrame === "undefined") return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.audit(true);
    });
  }

  /** Audits (and optionally repairs) the nav bar controls. Returns the hit results. */
  audit(repair = false): HitResult[] {
    const nav = this.nav();
    if (!nav) return (this.last = []);
    let results: HitResult[];
    if (!repair) results = auditControls(nav);
    else {
      // A later full-width drag layer overriding controls (click-through layers only) is flipped to no-drag.
      nav.querySelectorAll<HTMLElement>("*").forEach((o) => {
        if (!o.classList.contains("ob-nodrag") && getComputedStyle(o).pointerEvents === "none" && appRegion(o) === "drag") {
          o.classList.add("ob-nodrag");
          this.repaired++;
        }
      });
      results = auditControls(nav);
      const bad = new Set(results.filter((r) => r.reason === "drag-region").map((r) => r.label));
      if (bad.size) {
        nav.querySelectorAll<HTMLElement>(INTERACTIVE).forEach((el) => {
          const label = el.getAttribute("aria-label") || el.getAttribute("data-testid") || describe(el);
          if (bad.has(label) && !el.classList.contains("ob-nodrag")) {
            el.classList.add("ob-nodrag");
            this.repaired++;
          }
        });
        results = auditControls(nav);
      }
    }
    return (this.last = results);
  }

  report(): Record<string, unknown> {
    const bad = this.last.filter((r) => !r.ok);
    return {
      captionWidthPx: this.captionWidth,
      controls: this.last.length,
      blocked: bad,
      repairedControls: this.repaired,
      recentEvents: this.events.slice(-15),
    };
  }

  dispose(): void {
    if (this.raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (typeof document !== "undefined") {
      document.querySelectorAll(".ob-nodrag").forEach((e) => e.classList.remove("ob-nodrag"));
      document.documentElement.style.removeProperty("--ob-caption-w");
    }
    this.scope.dispose();
  }
}
