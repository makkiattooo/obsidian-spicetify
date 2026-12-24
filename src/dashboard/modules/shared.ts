/**
 * Shared module plumbing: definition factory, analytics binding (single cached load per change),
 * entity helpers. Modules compose `../kit.ts` components instead of hand-rolling markup.
 */
import { replace, h } from "../../core/dom.ts";
import { scroller } from "../../components/layer.ts";
import { Scope } from "../../core/lifecycle.ts";
import { t } from "../../i18n/index.ts";
import type { AnalyticsFilter, FullAnalytics, TimeRangePreset } from "../../history/analytics.ts";
import type { SpotifyEntity } from "../../platform/spotify.ts";
import type { Track } from "../../platform/track.ts";
import type { DataDependency, ModuleCategory, ModuleConfigField, ModuleDefinition, ModuleRenderContext } from "../types.ts";
import type { IconName } from "../../icons/map.ts";
import { emptyBlock, errorBlock, mediaCard, mediaRow, skeleton } from "../kit.ts";
import { morph } from "../morph.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";

export type Pattern = "picks" | "media" | "tracks" | "artists" | "playback" | "stats" | "chart" | "timer" | "utility" | "discovery" | "lyrics";

const opts = (prefix: string, ...values: string[]) => values.map((v) => ({ value: v, label: `${prefix}.${v}` }));
export const selectField = (key: string, label: string, prefix: string, ...values: string[]): ModuleConfigField => ({ key, label, type: "select", options: opts(prefix, ...values) });
export const multiField = (key: string, label: string, prefix: string, ...values: string[]): ModuleConfigField => ({ key, label, type: "multi", options: opts(prefix, ...values) });
export const flag = (key: string, label = `cfg.${key}`): ModuleConfigField => ({ key, label, type: "boolean" });
/** Chosen values of a "multi" field; nothing stored means everything. */
export const chosen = (ctx: ModuleRenderContext, key: string, all: readonly string[]): string[] => { const v = ctx.instance.config[key]; return Array.isArray(v) ? all.filter((x) => v.includes(x)) : [...all]; };

export const RANGE_OPTIONS = ["today", "yesterday", "7d", "30d", "90d", "thisMonth", "thisYear", "prevYear", "all"].map((v) => ({ value: v, label: `ins.r.${v}` }));
export const SOURCE_FIELD = selectField("source", "ins.source", "ins.source", "all", "observed", "imported");
export const METRIC_FIELD: ModuleConfigField = { key: "sortBy", label: "cfg.metric", type: "select", options: [{ value: "listenedMs", label: "ins.sort.duration" }, { value: "qualifiedPlays", label: "ins.sort.plays" }] };
export const sourceOf = (ctx: ModuleRenderContext): AnalyticsFilter | undefined => { const s = ctx.instance.config.source; return s === "observed" || s === "imported" ? { source: s } : undefined; };
/** Every module can carry its own title and stand on the page without a card. */
const COMMON: ModuleConfigField[] = [{ key: "title", label: "cfg.title", type: "text", common: true }, { ...selectField("surface", "cfg.surface", "cfg.surface", "card", "plain"), common: true }, { ...flag("hideTitle"), common: true }];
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
    configSchema: [...(o.config ?? []), ...COMMON],
    // An option without a default of its own starts at its first choice.
    defaultConfig: { ...Object.fromEntries((o.config ?? []).filter((f) => f.options?.length && f.type === "select").map((f) => [f.key, f.options![0].value])), ...o.defaults },
    dataDependencies: o.deps,
    render: o.render,
  };
}

/** Modules whose own presentation replaces the card chrome when not editing. */
export const CHROMELESS = new Set(["now-playing", "spacer", "divider", "large-artwork", "compact-now-playing", "playback-controls", "playback-progress", "up-next"]);
/** The name the user gave a module, or its own. */
export const instanceName = (def: ModuleDefinition, config: Record<string, unknown>): string => String(config.title ?? "").trim() || moduleName(def);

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
      const a = opts.fetch ? await opts.fetch(range, sortBy) : ((await ctx.deps.history.getAnalytics(range, { sortBy, includeComparison: opts.comparison ?? false, filter: sourceOf(ctx) })) as unknown as T);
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
 * Media-card grid with as many rows and columns as the module's REAL size can hold (measured, not guessed from the window).
 * What does not fit continues sideways, one screen per arrow click.
 */
export function entityGrid(ctx: ModuleRenderContext, items: SpotifyEntity[], emptyMsg: string, round = false): HTMLElement {
  if (!items.length) return emptyBlock(emptyMsg);
  const grid = h("div", { className: "oh-media-grid is-fit" },
    ...items.map((it) => mediaCard({
      key: it.uri,
      title: it.name || it.uri,
      subtitle: it.subtitle || t(`home.kind.${it.type}`),
      image: it.image,
      round: round || it.type === "artist",
      fallback: it.type === "artist" ? "artist" : it.type === "album" ? "album" : "playlist",
      onOpen: () => openEntity(ctx, it.uri),
      onPlay: () => ctx.deps.platform.play(it.uri),
      menu: (ev) => openEntityMenu(ctx.deps, it.uri, ev),
    })));
  const wrap = scroller(grid, t(`mod.${ctx.instance.type}`));
  wrap.classList.add("oh-fit");
  if (typeof ResizeObserver !== "undefined") {
    const fit = () => {
      const host = wrap.parentElement;
      if (!host || !grid.isConnected) { ro.disconnect(); return; }
      if (!host.clientHeight) return; // Home is hidden: keep the last fit
      const kids = [...grid.children] as HTMLElement[];
      grid.classList.remove("is-pages");
      const cs = getComputedStyle(grid);
      const cols = Math.max(1, cs.gridTemplateColumns.split(" ").filter(Boolean).length);
      const first = kids[0]?.getBoundingClientRect();
      const avail = host.clientHeight;
      if (!first || !first.height || !avail) return;
      const gap = parseFloat(cs.rowGap) || 0;
      const rows = Math.max(1, Math.floor((avail + gap) / (first.height + gap)));
      if (kids.length <= rows * cols) return;
      grid.style.setProperty("--rows", String(rows));
      grid.style.setProperty("--col", `${(grid.clientWidth - (cols - 1) * (parseFloat(cs.columnGap) || 0)) / cols}px`);
      grid.classList.add("is-pages");
    };
    const ro = new ResizeObserver(() => fit());
    grid.addEventListener("oh-refit", fit); // a live refresh may have added items
    requestAnimationFrame(() => { if (wrap.parentElement) ro.observe(wrap.parentElement); fit(); });
  }
  return wrap;
}

export const VIEW_FIELD = selectField("view", "cfg.view", "cfg.view", "covers", "list");
/** Entities as covers that fill the module, or as a list. */
export function entityView(ctx: ModuleRenderContext, items: SpotifyEntity[], emptyMsg: string, round = false): HTMLElement {
  if (ctx.instance.config.view !== "list" || !items.length) return entityGrid(ctx, items, emptyMsg, round);
  return h("div", { className: "oh-list" }, ...items.map((it) => mediaRow({
    key: it.uri, title: it.name || it.uri, subtitle: it.subtitle || t(`home.kind.${it.type}`), image: it.image, round: round || it.type === "artist", fallback: it.type === "artist" ? "artist" : it.type === "album" ? "album" : "playlist",
    onOpen: () => openEntity(ctx, it.uri), onPlay: () => ctx.deps.platform.play(it.uri), menu: (ev) => openEntityMenu(ctx.deps, it.uri, ev),
  })));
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
  const run = liveBody(ctx, scope, async () => [entityView(ctx, await load(), emptyMsg, round)]);
  if (opts.library !== false) scope.add(ctx.deps.platform.events.on("library", run));
  return () => scope.dispose();
}
