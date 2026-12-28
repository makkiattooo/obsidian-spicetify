/**
 * Music DNA: the artist's connections as a graph. Solid lines are shared recordings (thicker = more), dashed ones
 * Spotify's "similar". The first ring comes from the answer already loaded; another artist is read only when their
 * node is opened, so every further level is loaded on demand.
 */
import { h, replace } from "../../core/dom.ts";
import { t } from "../../i18n/index.ts";
import { Button, IconButton } from "../../components/ui.ts";
import { parseOverview } from "../parse.ts";
import { overviewRaw } from "../service.ts";
import type { RadarOverview } from "../types.ts";
import { art, empty, note, type RadarView } from "./kit.ts";

interface Node { uri: string; name: string; image: string; x: number; y: number; vx: number; vy: number; level: number; open: boolean; data?: RadarOverview | null }
interface Edge { a: string; b: string; shared: number }
interface Graph { nodes: Map<string, Node>; edges: Map<string, Edge>; cam: { x: number; y: number; k: number } | null }

const NS = "http://www.w3.org/2000/svg", W = 1000, H = 720, LIMIT = 200;
/** Kept while the client runs, so switching tabs does not fold the graph back. */
const graphs = new Map<string, Graph>();

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Adds one artist's neighbours around their node; an artist already on screen only gets a new line. */
function grow(g: Graph, from: Node, data: RadarOverview, limit: number): void {
  from.open = true;
  from.image ||= data.image;
  const collabs = (data.activity.collabs ?? []).slice(0, limit).map((e) => ({ ...e, shared: Number(e.subtitle) || 1 }));
  const near = [...collabs, ...data.activity.related.slice(0, limit).map((e) => ({ ...e, shared: 0 }))].filter((e) => e.uri !== from.uri);
  const fresh = near.filter((e, i) => !g.nodes.has(e.uri) && near.findIndex((x) => x.uri === e.uri) === i);
  fresh.forEach((e, i) => {
    const angle = (i / fresh.length) * Math.PI * 2 + from.level;
    g.nodes.set(e.uri, { uri: e.uri, name: e.name, image: e.image, x: from.x + Math.cos(angle) * 40, y: from.y + Math.sin(angle) * 40, vx: 0, vy: 0, level: from.level + 1, open: false });
  });
  for (const e of near) {
    const key = [from.uri, e.uri].sort().join("|"), had = g.edges.get(key);
    if (had) had.shared = Math.max(had.shared, e.shared); else g.edges.set(key, { a: from.uri, b: e.uri, shared: e.shared });
    const known = g.nodes.get(e.uri);
    if (known) known.image ||= e.image;
  }
}

/** One step of the force layout: circles push each other away, lines pull like springs, a weak pull holds the middle. */
function tickLayout(g: Graph, heat: number, held: Node | null): void {
  const l = [...g.nodes.values()], root = l[0];
  for (let i = 0; i < l.length; i++) {
    const a = l[i];
    for (let j = i + 1; j < l.length; j++) {
      const b = l[j], dx = b.x - a.x || 0.5, dy = b.y - a.y || 0.5, d2 = Math.max(dx * dx + dy * dy, 400);
      if (d2 > 250_000) continue;
      const d = Math.sqrt(d2), push = (9000 / d2 + (d < 92 ? (92 - d) * 0.06 : 0)) * heat;
      a.vx -= (dx / d) * push; a.vy -= (dy / d) * push; b.vx += (dx / d) * push; b.vy += (dy / d) * push;
    }
    a.vx -= a.x * 0.004 * heat; a.vy -= a.y * 0.006 * heat;
  }
  for (const e of g.edges.values()) {
    const a = g.nodes.get(e.a)!, b = g.nodes.get(e.b)!, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const pull = ((d - (a === root || b === root ? 210 : 140)) / d) * 0.025 * heat;
    a.vx += dx * pull; a.vy += dy * pull; b.vx -= dx * pull; b.vy -= dy * pull;
  }
  for (const n of l) {
    if (n === held || n === root) { n.vx = n.vy = 0; continue; }
    n.vx *= 0.82; n.vy *= 0.82;
    n.x += clamp(n.vx, -30, 30); n.y += clamp(n.vy, -30, 30);
  }
}

export function dnaSection(v: RadarView): HTMLElement {
  const d = v.data, { platform, store } = v.page;
  if (!d.activity.related.length && !d.activity.collabs?.length) return empty("artist", t("radar.dna.empty"));
  let found = graphs.get(v.uri);
  if (!found) {
    found = { nodes: new Map([[v.uri, { uri: v.uri, name: d.name, image: d.image, x: 0, y: 0, vx: 0, vy: 0, level: 0, open: false, data: d }]]), edges: new Map(), cam: null };
    grow(found, found.nodes.get(v.uri)!, d, 10);
    for (let i = 0; i < 40; i++) tickLayout(found, 1, null);
    if (graphs.size >= 5) graphs.clear();
    graphs.set(v.uri, found);
  }
  const graph = found, still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const canvas = svg("svg", { class: "obr-dna-svg", role: "group", "aria-label": "Music DNA" }), lines = svg("g"), dots = svg("g");
  canvas.append(lines, dots);
  const info = h("div", { class: "obr-dna-info", "aria-live": "polite" }), card = h("div", { class: "obr-dna-card", role: "tooltip" });
  const nodeEls = new Map<string, SVGGElement>(), edgeEls = new Map<string, SVGLineElement>();
  let selected = v.uri, moved = false, frame = 0, loading = 0, heat = 1;
  /** The camera follows the whole graph until the user takes it over. */
  let follow = !graph.cam;
  let goal: Graph["cam"] = null, held: Node | null = null;
  let refill: (() => void) | null = null;
  const asked = new Set<string>(), queue: Node[] = [];

  const fitted = () => {
    const l = [...graph.nodes.values()], xs = l.map((n) => n.x), ys = l.map((n) => n.y);
    const w = Math.max(...xs) - Math.min(...xs) + 140, hh = Math.max(...ys) - Math.min(...ys) + 140;
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, k: clamp(Math.min(W / w, H / hh), 0.2, 1) };
  };
  let cam = { ...(graph.cam ?? fitted()) };

  const place = () => {
    canvas.setAttribute("viewBox", `${cam.x - W / cam.k / 2} ${cam.y - H / cam.k / 2} ${W / cam.k} ${H / cam.k}`);
    for (const [uri, el] of nodeEls) { const n = graph.nodes.get(uri)!; el.setAttribute("transform", `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`); }
    for (const [key, el] of edgeEls) {
      const e = graph.edges.get(key)!, a = graph.nodes.get(e.a)!, b = graph.nodes.get(e.b)!;
      for (const [k, val] of [["x1", a.x], ["y1", a.y], ["x2", b.x], ["y2", b.y]] as const) el.setAttribute(k, val.toFixed(1));
    }
  };

  /** Runs only while something still moves: the layout cooling down or the camera arriving. */
  function frameStep(): void {
    frame = 0;
    if (heat > 0.02) { tickLayout(graph, Math.max(heat, 0.1), held); heat *= held ? 1 : 0.975; }
    const to = follow ? fitted() : goal;
    let travel = 0;
    if (to) {
      travel = Math.abs(to.x - cam.x) + Math.abs(to.y - cam.y) + Math.abs(to.k - cam.k) * 500;
      cam = travel < 0.5 ? { ...to } : { x: cam.x + (to.x - cam.x) * 0.14, y: cam.y + (to.y - cam.y) * 0.14, k: cam.k + (to.k - cam.k) * 0.14 };
      if (travel < 0.5) goal = null;
    }
    graph.cam = follow ? null : cam;
    place();
    if (heat > 0.02 || travel >= 0.5) run();
  }
  function run(): void {
    if (still) {
      for (let i = 0; i < 200 && heat > 0.02; i++) { tickLayout(graph, heat, held); heat *= 0.96; }
      heat = 0; cam = { ...(follow ? fitted() : goal ?? cam) }; goal = null; place();
    } else if (!frame) frame = requestAnimationFrame(frameStep);
  }
  const warm = (to: number) => { heat = Math.max(heat, to); run(); };
  const glide = (to: { x: number; y: number; k: number }) => { follow = false; goal = to; run(); };

  /** Zoom around a point of the graph, so what is under the pointer stays there. */
  function zoom(factor: number, px = cam.x, py = cam.y, smooth = true): void {
    const k = clamp(cam.k * factor, 0.2, 3), to = { x: px + (cam.x - px) * (cam.k / k), y: py + (cam.y - py) * (cam.k / k), k };
    if (smooth) return glide(to);
    follow = false; goal = null; cam = to; graph.cam = to; place();
  }
  const point = (e: { clientX: number; clientY: number }) => { const m = canvas.getScreenCTM(); return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null; };
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault(); card.classList.remove("is-on");
    const p = point(e);
    if (p) zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y, false);
  }, { passive: false });

  /** One pointer gesture: the callback gets the travel in graph units. */
  function drag(el: SVGElement, down: () => (dx: number, dy: number) => void): void {
    el.addEventListener("pointerdown", (ev) => {
      const e = ev as PointerEvent, m = canvas.getScreenCTM();
      if (!m || e.button !== 0) return;
      e.stopPropagation();
      const sx = e.clientX, sy = e.clientY, move = down();
      moved = false;
      el.setPointerCapture(e.pointerId);
      el.onpointermove = (p) => { if (Math.hypot(p.clientX - sx, p.clientY - sy) > 4) moved = true; if (!moved) return; card.classList.remove("is-on"); move((p.clientX - sx) / m.a, (p.clientY - sy) / m.d); place(); };
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; held = null; canvas.classList.remove("is-panning"); };
    });
  }
  drag(canvas, () => { const x = cam.x, y = cam.y; canvas.classList.add("is-panning"); goal = null; return (dx, dy) => { follow = false; cam = { ...cam, x: x - dx, y: y - dy }; graph.cam = cam; }; });

  const counts = (n: Node) => {
    const links = [...graph.edges.values()].filter((e) => e.a === n.uri || e.b === n.uri);
    return `${t("radar.dna.collab")}: ${links.reduce((s, e) => s + e.shared, 0)} · ${t("radar.dna.similar")}: ${links.filter((e) => !e.shared).length}`;
  };
  const describe = (n: Node, message = "") => replace(info, h("strong", null, n.name), h("small", null, message || counts(n)),
    n.uri === v.uri ? null : Button(t("radar.dna.open"), () => platform.navigate(`/artist/${n.uri.split(":")[2]}`), { iconName: "artist" }));

  const read = async (n: Node) => (n.data ??= parseOverview((await overviewRaw(platform.remote, n.uri, platform.spotifyLocale() ?? "", store.get().radar.ttlMin * 60_000)).data));
  /** Fetches neighbours in the background, a few at a time, so opening one is instant; the pictures come with it. */
  function readAhead(first?: Node): void {
    if (first && !first.data && !asked.has(first.uri)) queue.unshift(first);
    while (loading < 6 && queue.length) {
      const n = queue.shift()!;
      if (n.data || asked.has(n.uri)) continue;
      asked.add(n.uri); loading++;
      void read(n).then((data) => {
        const el = nodeEls.get(n.uri);
        if (v.scope.isDisposed || !el || !data) return;
        n.image ||= data.image; picture(n, el); refill?.();
      }, () => undefined).finally(() => { loading--; if (!v.scope.isDisposed) readAhead(); });
    }
  }
  const enqueue = () => { queue.push(...[...graph.nodes.values()].filter((n) => !n.data && !asked.has(n.uri))); readAhead(); };

  /** The connected circles and their lines stand out, the rest steps back. */
  function light(uri: string | null): void {
    const near = new Set([uri]);
    for (const [key, el] of edgeEls) {
      const e = graph.edges.get(key)!, on = e.a === uri || e.b === uri;
      if (on) near.add(e.a).add(e.b);
      el.classList.toggle("is-on", on); el.classList.toggle("is-dim", uri !== null && !on);
    }
    for (const [u, el] of nodeEls) el.classList.toggle("is-dim", uri !== null && !near.has(u));
  }

  function showCard(n: Node): void {
    const fill = () => {
      replace(card, art(n.image, "artist", "obr-art is-round"), h("div", null, h("strong", null, n.name), h("small", null, counts(n)), n.open ? null : h("small", { class: "obr-dna-more" }, "+")));
      const box = card.parentElement!.getBoundingClientRect(), r = nodeEls.get(n.uri)!.querySelector("circle.obr-node-ring")!.getBoundingClientRect();
      const left = r.right - box.left + 10;
      card.style.left = `${left + 260 > box.width ? r.left - box.left - 270 : left}px`;
      card.style.top = `${clamp(r.top - box.top, 8, box.height - 100)}px`;
      card.classList.add("is-on");
    };
    fill();
    refill = () => { if (card.classList.contains("is-on")) fill(); };
  }
  const hideCard = () => { refill = null; card.classList.remove("is-on"); };

  function unfold(n: Node, data: RadarOverview): void {
    grow(graph, n, data, 6); picture(n, nodeEls.get(n.uri)!); sync(); enqueue();
    nodeEls.get(n.uri)!.classList.add("is-open");
    warm(1); describe(n);
  }
  async function pick(n: Node): Promise<void> {
    selected = n.uri;
    for (const [u, el] of nodeEls) el.classList.toggle("is-on", u === selected);
    describe(n); hideCard();
    if (n.open || graph.nodes.size >= LIMIT) return;
    if (n.data) return unfold(n, n.data);
    describe(n, t("loading"));
    nodeEls.get(n.uri)!.classList.add("is-loading");
    try {
      const data = await read(n);
      if (v.scope.isDisposed) return;
      if (data && !n.open) unfold(n, data); else describe(n);
    } catch { if (!v.scope.isDisposed) describe(n, t("radar.err.shape")); }
    finally { nodeEls.get(n.uri)!.classList.remove("is-loading"); }
  }

  function picture(n: Node, el: SVGGElement): void {
    if (!n.image || el.querySelector("image")) return;
    const r = n.uri === v.uri ? 48 : 30;
    el.querySelector(".obr-node-initial")?.remove();
    el.querySelector(".obr-node-ring")!.before(svg("image", { href: n.image, x: -r, y: -r, width: r * 2, height: r * 2, preserveAspectRatio: "xMidYMid slice", "clip-path": `url(#${el.dataset.clip})` }));
  }

  /** Creates what is in the graph and not yet on screen; a new circle starts where its parent is. */
  function sync(): void {
    for (const [key, e] of graph.edges) {
      let el = edgeEls.get(key);
      if (!el) { el = svg("line"); edgeEls.set(key, el); lines.append(el); }
      el.classList.toggle("is-collab", e.shared > 0);
      el.style.strokeWidth = e.shared ? String(2 + Math.min(e.shared - 1, 6) * 1.2) : "";
    }
    const born: Node[] = [];
    for (const n of graph.nodes.values()) if (!nodeEls.has(n.uri)) born.push(n);
    for (const n of born) {
      const main = n.uri === v.uri, r = main ? 48 : 30, clip = `obr-dna-${nodeEls.size}`;
      const el = svg("g", { class: `obr-node${main ? " is-main" : ""}${n.open ? " is-open" : ""}${n.uri === selected ? " is-on" : ""}`, tabindex: 0, role: "button", "aria-label": n.name });
      el.dataset.clip = clip;
      const inner = svg("g", { class: "obr-node-in" }), cp = svg("clipPath", { id: clip }), label = svg("text", { y: r + 16, "text-anchor": "middle" });
      cp.append(svg("circle", { r }));
      label.textContent = n.name.length > 18 ? `${n.name.slice(0, 17)}…` : n.name;
      const initial = svg("text", { class: "obr-node-initial", "text-anchor": "middle", dy: "0.35em" });
      initial.textContent = n.name.slice(0, 1);
      inner.append(cp, svg("circle", { class: "obr-node-bg", r }), initial, svg("circle", { class: "obr-node-ring", r }), label);
      el.append(inner);
      picture(n, el);
      el.addEventListener("click", () => { if (!moved) void pick(n); });
      el.addEventListener("keydown", (e) => { const k = (e as KeyboardEvent).key; if (k === "Enter" || k === " ") { e.preventDefault(); void pick(n); } });
      for (const on of ["pointerenter", "focus"]) el.addEventListener(on, () => { hideCard(); light(n.uri); showCard(n); readAhead(n); });
      for (const off of ["pointerleave", "blur"]) el.addEventListener(off, () => { light(null); hideCard(); });
      drag(el, () => { const x = n.x, y = n.y; return (dx, dy) => { held = n; n.x = x + dx; n.y = y + dy; warm(0.35); }; });
      nodeEls.set(n.uri, el); dots.append(el);
    }
  }

  // first draw: the circles settle into place while being watched
  sync();
  place();
  enqueue();
  run();
  v.scope.add(() => { cancelAnimationFrame(frame); frame = 0; queue.length = 0; });
  describe(graph.nodes.get(selected)!);

  const tool = (icon: Parameters<typeof IconButton>[0], label: string, run: () => void) => IconButton(icon, label, run, { size: 20, className: "ob-page-ic" });
  const tools = h("div", { class: "obr-dna-tools" }, tool("add", "+", () => zoom(1.35)), tool("minus", "−", () => zoom(1 / 1.35)), tool("center", "1:1", () => { follow = true; goal = null; run(); }));
  return h("div", { class: "obr-stack" }, h("div", { class: "obr-dna" }, canvas as unknown as HTMLElement, info, tools, card),
    h("div", { class: "obr-dna-legend" }, h("span", { class: "is-collab" }, t("radar.dna.collab")), h("span", { class: "is-collab is-many" }, `${t("radar.dna.collab")} ×3+`), h("span", null, t("radar.dna.similar"))), note(t("radar.dna.hint")));
}
