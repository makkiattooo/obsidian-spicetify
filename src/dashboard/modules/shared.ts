/**
 * Shared module plumbing: definition factory, analytics binding (single cached load per change),
 * entity helpers. Modules compose `../kit.ts` components instead of hand-rolling markup.
 */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { t } from "../../i18n/index.ts";
import type { FullAnalytics, TimeRangePreset } from "../../history/analytics.ts";
import type { SpotifyEntity } from "../../platform/spotify.ts";
import type { Track } from "../../platform/track.ts";
import type { DataDependency, ModuleCategory, ModuleConfigField, ModuleDefinition, ModuleRenderContext } from "../types.ts";
import type { IconName } from "../../icons/map.ts";
import { emptyBlock, errorBlock, mediaCard, skeleton } from "../kit.ts";
import { morph } from "../morph.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";

export type Pattern = "picks" | "media" | "tracks" | "artists" | "playback" | "stats" | "chart" | "timer" | "utility" | "discovery" | "lyrics";

export const RANGE_OPTIONS = ["today", "7d", "30d", "90d", "thisYear", "all"].map((v) => ({ value: v, label: `range.${v}` }));
export const RANGE_FIELD: ModuleConfigField = { key: "range", label: "cfg.range", type: "select", options: RANGE_OPTIONS };
export const limitField = (min = 3, max = 20): ModuleConfigField => ({ key: "limit", label: "cfg.limit", type: "number", min, max, step: 1 });

/** Spec: [defaultW, defaultH, minW, minH, maxW, maxH]. */
export type SizeSpec = [number, number, number, number, number, number];

export function defineModule(o: {
  type: string;
  category: ModuleCategory;
  pattern: Pattern;
  name: string;
  icon: IconName;
  size: SizeSpec;
  config?: ModuleConfigField[];
  defaults?: Record<string, unknown>;
  deps: DataDependency[];
  render: ModuleDefinition["render"];
}): ModuleDefinition {
  const [w, hh, mw, mh, xw, xh] = o.size;
  return {
    type: o.type,
    category: o.category,
    pattern: o.pattern,
    name: o.name,
    description: "",
    nameKey: `mod.${o.type}`,
    icon: o.icon,
    defaultSize: { w, h: hh },
    minSize: { w: mw, h: mh },
    maxSize: { w: xw, h: xh },
    configSchema: o.config ?? [],
    defaultConfig: o.defaults ?? {},
    dataDependencies: o.deps,
    render: o.render,
  };
}

/** Display name honoring the active language, falling back to the English registry name. */
export function moduleName(def: ModuleDefinition): string {
  if (!def.nameKey) return def.name;
  const v = t(def.nameKey);
  return v === def.nameKey ? def.name : v;
}

export function artistNames(tr: Track): string {
  return tr.artists.map((a) => a.name).join(", ");
}

export function openEntity(ctx: ModuleRenderContext, uri: string): void {
  const p = ctx.deps.platform.uriToPath(uri);
  if (p) ctx.deps.platform.navigate(p);
  else ctx.deps.platform.play(uri);
}

export function historyDisabled(ctx: ModuleRenderContext): HTMLElement {
  return emptyBlock(t("home.state.historyOff"), "history", { label: t("home.action.historySettings"), onClick: () => ctx.deps.openSettings("history") });
}

/** True while the user is dragging/resizing a module: background refreshes wait so they can never interrupt it. */
export const gestureActive = (): boolean => typeof document !== "undefined" && document.documentElement.hasAttribute("data-oh-gesture");

/** Home stays in memory while another page is open; "data-oh-paused" tells its modules to stop working until it is shown again. */
export const homePaused = (): boolean => typeof document !== "undefined" && document.documentElement.hasAttribute("data-oh-paused");
/** Nobody can see a refresh right now (window hidden, other page open) or it would interrupt a drag. */
export const refreshPaused = (): boolean => gestureActive() || homePaused() || (typeof document !== "undefined" && document.hidden);

/**
 * Runs `fn` now if the module is visible, otherwise once when it becomes visible again.
 * Every periodic or event-driven module refresh goes through this.
 */
export function whenVisible(scope: Scope, fn: () => void): () => void {
  let dirty = false;
  const run = () => {
    if (scope.isDisposed) return;
    if (refreshPaused()) { dirty = true; return; }
    dirty = false;
    fn();
  };
  if (typeof document !== "undefined") {
    const wake = () => { if (dirty) run(); };
    scope.on(document, "oh-gesture-end", wake);
    scope.on(document, "oh-resume", wake);
    scope.on(document, "visibilitychange", wake);
  }
  return run;
}

/** Marks a module that shows older data because its last refresh failed (null = data is current). */
export function setStale(ctx: ModuleRenderContext, stale: boolean): void {
  if (stale) { ctx.container.setAttribute("data-stale", "true"); ctx.container.setAttribute("title", t("home.state.stale")); }
  else { ctx.container.removeAttribute("data-stale"); ctx.container.removeAttribute("title"); }
}

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * One data-driven module body: skeleton, ordered loads (stale answers are dropped), in-place updates, error with retry
 * and "older data" marking. `load` returns the nodes to show.
 */
export function liveBody(ctx: ModuleRenderContext, scope: Scope, load: () => Promise<Node[]>, rows = 3): () => void {
  const root = h("div", { className: "oh-mod-fill" }, skeleton(rows));
  replace(ctx.container, root);
  let seq = 0, hasData = false, fails = 0;
  const retry = () => { ctx.deps.platform.retryRemote?.(); run(); };
  const run: () => void = whenVisible(scope, () => {
    const my = ++seq;
    const t0 = now();
    load().then((nodes) => {
      if (scope.isDisposed || my !== seq) return;
      if (hasData) {
        morph(root, nodes);
        root.querySelector?.(".is-fit")?.dispatchEvent(new Event("oh-refit"));
      } else replace(root, ...nodes);
      hasData = true;
      fails = 0;
      setStale(ctx, false);
      ctx.touch?.(now() - t0);
    }).catch(() => {
      if (scope.isDisposed || my !== seq) return;
      if (hasData) setStale(ctx, true);
      else replace(root, errorBlock(t("home.state.error"), retry));
      // Recovers by itself too: 5 s, 10 s, 20 s … at most every minute, and never while Home is hidden.
      scope.timeout(run, Math.min(60_000, 5_000 * 2 ** Math.min(fails++, 4)));
    });
  });
  if (typeof window !== "undefined") scope.on(window, "online", () => { if (fails) retry(); });
  run();
  return run;
}

/** How often statistics follow the track that is playing. */
const LIVE_REFRESH_MS = 5000;

/**
 * Binds a module to the shared analytics service (persisted history + live session overlay).
 * Refresh triggers: history "changed" (a listen was finalised) and "live" (≤1 Hz while a track plays).
 * Refreshes are visibility-aware, deferred during drag/resize, ordered (stale responses are dropped) and applied in place.
 * `direct: true` hands the real root to the renderer (charts keep their own persistent instance).
 */
export function bindAnalytics<T = FullAnalytics>(
  ctx: ModuleRenderContext,
  defaultRange: TimeRangePreset,
  renderData: (a: T, root: HTMLElement) => void,
  opts: { comparison?: boolean; direct?: boolean; fetch?: (range: TimeRangePreset, sortBy: "listenedMs" | "qualifiedPlays") => Promise<T> } = {},
): () => void {
  const scope = new Scope(`mod:${ctx.instance.type}`);
  const root = h("div", { className: "oh-mod-fill" }, skeleton(3));
  replace(ctx.container, root);
  let alive = true;
  let seq = 0;
  let hasData = false;
  let lastAt = 0;
  const load = async () => {
    const my = ++seq;
    const t0 = now();
    lastAt = t0;
    if (!ctx.deps.store.get().historyEnabled) {
      replace(root, historyDisabled(ctx));
      hasData = false;
      return;
    }
    try {
      const range = (ctx.instance.config.range as TimeRangePreset) || defaultRange;
      const sortBy = (ctx.instance.config.sortBy as "listenedMs" | "qualifiedPlays") || "listenedMs";
      const a = opts.fetch ? await opts.fetch(range, sortBy) : ((await ctx.deps.history.getAnalytics(range, { sortBy, includeComparison: opts.comparison ?? false })) as unknown as T);
      if (!alive || my !== seq) return; // obsolete response
      if (opts.direct) renderData(a, root);
      else {
        const staging = h("div");
        renderData(a, staging);
        if (hasData) morph(root, [...staging.childNodes]);
        else replace(root, ...staging.childNodes);
      }
      hasData = true;
      setStale(ctx, false);
      ctx.touch?.(now() - t0);
    } catch {
      if (!alive || my !== seq) return;
      if (hasData) setStale(ctx, true);
      else replace(root, errorBlock(t("home.state.error"), run));
    }
  };
  const run = whenVisible(scope, () => void load());
  run();
  scope.add(ctx.deps.history.events.on("changed", run));
  // A running track moves totals by a second at a time: refreshing every few seconds is indistinguishable and far cheaper.
  scope.add(ctx.deps.history.events.on("live", () => { if (now() - lastAt >= LIVE_REFRESH_MS) run(); }));
  scope.add(ctx.deps.store.events.on("change", ({ keys }) => { if (keys.includes("historyEnabled")) run(); }));
  return () => {
    alive = false;
    scope.dispose();
  };
}

/**
 * Media-card grid that shows as many items as the module's REAL size can hold (rows x columns are measured, not
 * guessed from the window), and hides the rest. A manually configured item limit still wins when it is lower.
 */
export function entityGrid(ctx: ModuleRenderContext, items: SpotifyEntity[], emptyMsg: string, round = false): HTMLElement {
  if (!items.length) return emptyBlock(emptyMsg);
  const grid = h("div", { className: "oh-media-grid is-fit" },
    ...items.map((it) => mediaCard({
      key: it.uri,
      title: it.name || it.uri,
      subtitle: it.subtitle,
      image: it.image,
      round: round || it.type === "artist",
      fallback: it.type === "artist" ? "artist" : it.type === "album" ? "album" : "playlist",
      onOpen: () => openEntity(ctx, it.uri),
      onPlay: () => ctx.deps.platform.play(it.uri),
      menu: (ev) => openEntityMenu(ctx.deps, it.uri, ev),
    })));
  if (typeof ResizeObserver !== "undefined") {
    const fit = () => {
      const host = grid.parentElement;
      if (!host || !grid.isConnected) { ro.disconnect(); return; }
      if (!host.clientHeight) return; // Home is hidden: keep the last fit
      const kids = [...grid.children] as HTMLElement[];
      kids.forEach((k) => { k.hidden = false; });
      const cs = getComputedStyle(grid);
      const cols = Math.max(1, cs.gridTemplateColumns.split(" ").filter(Boolean).length);
      const first = kids[0]?.getBoundingClientRect();
      const avail = host.clientHeight;
      if (!first || !first.height || !avail) return;
      const gap = parseFloat(cs.rowGap) || 0;
      const rows = Math.max(1, Math.floor((avail + gap) / (first.height + gap)));
      kids.forEach((k, i) => { k.hidden = i >= rows * cols; });
    };
    const ro = new ResizeObserver(() => fit());
    ro.observe(grid);
    grid.addEventListener("oh-refit", fit); // a live refresh may have added items
    requestAnimationFrame(() => { if (grid.parentElement) ro.observe(grid.parentElement); fit(); });
  }
  return grid;
}

/**
 * Loads entities asynchronously with loading + error states.
 * `library: true` refreshes (silently, in place, coalesced) when the Spotify library or a playlist changes.
 */
export function asyncEntities(
  ctx: ModuleRenderContext,
  load: () => Promise<SpotifyEntity[]>,
  emptyMsg: string,
  round = false,
  opts: { library?: boolean } = { library: true },
): () => void {
  const scope = new Scope(`mod:${ctx.instance.type}`);
  const run = liveBody(ctx, scope, async () => [entityGrid(ctx, await load(), emptyMsg, round)]);
  if (opts.library !== false) scope.add(ctx.deps.platform.events.on("library", run));
  return () => scope.dispose();
}
