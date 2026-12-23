/**
 * Obsidian Home — responsive SVG area/bar chart.
 * Measures its own container (ResizeObserver), renders axes, readable date labels and a hover tooltip.
 * Pure DOM/SVG: no canvas, no external deps. The previous div-based bars collapsed to 0 height
 * (percentage heights inside an auto-height flex item), which produced the gray rectangle.
 */
import { h } from "../core/dom.ts";
import { locale, t } from "../i18n/index.ts";

export interface ChartPoint {
  key: string; // YYYY-MM-DD | YYYY-Www | YYYY-MM | free label
  value: number;
  detail?: string;
  /** The same point of the compared period: a dashed line behind the data. */
  compare?: number;
}

export interface ChartOptions {
  kind: "area" | "bar";
  formatValue: (v: number) => string;
  /** Axis maximum chooser (defaults to a 1/2/5 decade step); durations use clean minute/hour steps. */
  niceMax?: (v: number) => number;
  ariaLabel: string;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function formatAxisLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" }).format(d);
  }
  const mo = /^(\d{4})-(\d{2})$/.exec(key);
  if (mo) return new Intl.DateTimeFormat(locale(), { month: "short", year: "2-digit" }).format(new Date(Number(mo[1]), Number(mo[2]) - 1, 1));
  return key;
}

/** "Nice" axis maximum so ticks land on round values. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

/** Indices of the x labels to show so they never overlap (about one per 72px). */
export function labelIndices(count: number, width: number): number[] {
  if (count <= 0) return [];
  const max = Math.max(2, Math.floor(width / 72));
  if (count <= max) return Array.from({ length: count }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < max; i++) out.push(Math.round((i * (count - 1)) / (max - 1)));
  return [...new Set(out)];
}

/** Axis maximum for durations in ms: three clean steps (5 min … 24 h) so ticks read 0 / 30 min / 1 h / 1 h 30 min. */
export function niceDurationMax(ms: number): number {
  const steps = [5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
  const step = steps.find((m) => m * 3 * 60_000 >= ms) ?? 1440;
  return step * 3 * 60_000;
}

export interface ChartHandle {
  /** Replace the data. Same-shaped data is applied in place (CSS transitions animate it); no container is rebuilt. */
  update: (points: ChartPoint[]) => void;
  dispose: () => void;
}

/** Copies attributes/text of `next` onto the structurally identical `prev` subtree (keeps nodes, so CSS transitions run). */
function syncTree(prev: Element, next: Element): void {
  for (const a of [...next.attributes]) if (prev.getAttribute(a.name) !== a.value) prev.setAttribute(a.name, a.value);
  if (next.children.length === 0 && prev.textContent !== next.textContent) prev.textContent = next.textContent;
  for (let i = 0; i < next.children.length; i++) if (prev.children[i]) syncTree(prev.children[i], next.children[i]);
}

export function mountChart(host: HTMLElement, initial: ChartPoint[], opts: ChartOptions): ChartHandle {
  const wrap = h("div", { className: "oh-chart", role: "img", "aria-label": opts.ariaLabel });
  const tip = h("div", { className: "oh-chart-tip", role: "tooltip", hidden: true });
  host.replaceChildren(wrap);
  wrap.append(tip);
  let points = initial;
  let svg: SVGSVGElement | null = null;
  let sig = "";
  let raf = 0;
  let hover = -1;
  // geometry of the latest draw, read by the pointer handlers (so in-place updates never leave stale closures)
  let cur = { W: 0, padL: 0, iw: 0, n: 0, kind: "bar" as "bar" | "area", xAt: (_i: number) => 0, yAt: (_v: number) => 0 };
  let guide: SVGLineElement | null = null;
  let dot: SVGCircleElement | null = null;

  const showTip = (i: number) => {
    const p = points[i];
    if (!p || !guide || !dot) return;
    hover = i;
    const cx = cur.kind === "bar" ? cur.padL + (i + 0.5) * (cur.iw / cur.n) : cur.xAt(i);
    const isBar = cur.kind === "bar";
    guide.setAttribute("x1", String(cx)); guide.setAttribute("x2", String(cx)); guide.setAttribute("visibility", isBar ? "hidden" : "visible");
    dot.setAttribute("cx", String(cx)); dot.setAttribute("cy", String(cur.yAt(p.value))); dot.setAttribute("visibility", isBar ? "hidden" : "visible");
    tip.hidden = false;
    tip.replaceChildren(h("strong", {}, formatAxisLabel(p.key)), h("span", {}, opts.formatValue(p.value)));
    if (p.detail) tip.append(h("span", { className: "oh-chart-tip-sub" }, p.detail));
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.max(4, Math.min(cur.W - tw - 4, cx - tw / 2))}px`;
    tip.style.top = `${Math.max(0, cur.yAt(p.value) - tip.offsetHeight - 10)}px`;
  };
  const hideTip = () => {
    hover = -1;
    tip.hidden = true;
    guide?.setAttribute("visibility", "hidden");
    dot?.setAttribute("visibility", "hidden");
  };

  const build = (): { s: SVGSVGElement; sig: string } | null => {
    const W = Math.floor(wrap.clientWidth);
    const H = Math.floor(wrap.clientHeight);
    if (W < 40 || H < 40) return null; // container not laid out yet; the observer re-fires when it is
    const maxV = (opts.niceMax ?? niceMax)(points.reduce((m, p) => Math.max(m, p.value, p.compare ?? 0), 0));
    const ticks = [0, 1, 2, 3].map((i) => opts.formatValue((maxV / 3) * i));
    // Room for the longest label: a cut-off "1 h 30 min" reads as "30 min", which is a wrong value and not a cosmetic flaw.
    const padL = Math.max(40, Math.min(W * 0.4, Math.ceil(Math.max(...ticks.map((x) => x.length)) * 6.6) + 12)), padR = 8, padT = 10, padB = 24;
    const iw = W - padL - padR, ih = H - padT - padB;
    const n = points.length;
    const kind = n < 4 ? "bar" : opts.kind; // a line through 1–3 points is misleading: show bars
    const xAt = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const yAt = (v: number) => padT + ih - (v / maxV) * ih;
    const s = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "oh-chart-svg", "aria-hidden": "true" });
    for (let i = 0; i <= 3; i++) {
      const v = (maxV / 3) * i;
      const y = yAt(v);
      s.append(svgEl("line", { x1: padL, x2: W - padR, y1: y, y2: y, class: "oh-chart-grid" }));
      const lbl = svgEl("text", { x: padL - 8, y: y + 4, class: "oh-chart-ytick", "text-anchor": "end" });
      lbl.textContent = ticks[i];
      s.append(lbl);
    }
    const xl = labelIndices(n, iw);
    for (const i of xl) {
      const lbl = svgEl("text", { x: xAt(i), y: H - 6, class: "oh-chart-xtick", "text-anchor": i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle" });
      lbl.textContent = formatAxisLabel(points[i].key);
      s.append(lbl);
    }
    if (kind === "bar") {
      const bw = Math.max(2, Math.min(28, (iw / n) * 0.66));
      points.forEach((p, i) => {
        const x = padL + (i + 0.5) * (iw / n) - bw / 2;
        const y = yAt(p.value);
        s.append(svgEl("rect", { x, y: p.value > 0 ? y : padT + ih - 1, width: bw, height: p.value > 0 ? padT + ih - y : 1, rx: Math.min(3, bw / 2), class: "oh-chart-bar" }));
      });
    } else {
      const pts = points.map((p, i) => [xAt(i), yAt(p.value)] as const);
      const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
      s.append(svgEl("path", { d: `${line} L${xAt(n - 1).toFixed(1)} ${padT + ih} L${xAt(0).toFixed(1)} ${padT + ih} Z`, class: "oh-chart-area" }));
      if (points.some((p) => p.compare !== undefined)) s.append(svgEl("path", { d: points.map((p, i) => `${i ? "L" : "M"}${xAt(i).toFixed(1)} ${yAt(p.compare ?? 0).toFixed(1)}`).join(" "), class: "oh-chart-compare", fill: "none" }));
      s.append(svgEl("path", { d: line, class: "oh-chart-line", fill: "none" }));
    }
    s.append(svgEl("line", { y1: padT, y2: padT + ih, class: "oh-chart-guide", visibility: "hidden" }), svgEl("circle", { r: 4, class: "oh-chart-dot", visibility: "hidden" }));
    s.append(svgEl("rect", { x: padL, y: padT, width: iw, height: ih, fill: "transparent", class: "oh-chart-hit" }));
    cur = { W, padL, iw, n, kind, xAt, yAt };
    return { s, sig: `${W}x${H}:${n}:${kind}:${xl.join(",")}` };
  };

  const draw = () => {
    const b = build();
    if (!b) return;
    if (svg && b.sig === sig) {
      syncTree(svg, b.s); // in place: nodes persist, CSS transitions animate bars/areas, hover state survives
      if (hover >= 0) showTip(Math.min(hover, points.length - 1));
      return;
    }
    svg?.remove();
    svg = b.s;
    sig = b.sig;
    guide = svg.querySelector(".oh-chart-guide");
    dot = svg.querySelector(".oh-chart-dot");
    const hit = svg.querySelector(".oh-chart-hit") as SVGRectElement;
    hit.addEventListener("pointermove", (ev: Event) => {
      const r = svg!.getBoundingClientRect();
      const px = (ev as PointerEvent).clientX - r.left;
      const idx = cur.kind === "bar" ? Math.floor(((px - cur.padL) / cur.iw) * cur.n) : Math.round(((px - cur.padL) / cur.iw) * (cur.n - 1));
      showTip(Math.max(0, Math.min(cur.n - 1, idx)));
    });
    hit.addEventListener("pointerleave", hideTip);
    wrap.prepend(svg);
    if (hover >= 0) hideTip();
  };

  const schedule = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { raf = 0; draw(); });
  };
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(schedule);
    ro.observe(wrap);
  }
  schedule();
  void t; // i18n is applied by callers via ariaLabel / formatValue
  return {
    update(next: ChartPoint[]) { points = next; schedule(); },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
    },
  };
}
