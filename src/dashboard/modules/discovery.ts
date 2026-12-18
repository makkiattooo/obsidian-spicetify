/**
 * Discovery modules (7): discover, personalized-mixes, new-releases, native-recommendations,
 * recently-discovered-artists, recently-discovered-tracks, rediscover-favorites.
 * Only real Spotify / local-history data is shown; sections are empty (never invented) when unavailable.
 */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import { t, tp } from "../../i18n/index.ts";
import type { RankedItem, TimeRangePreset } from "../../history/analytics.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { emptyBlock, errorBlock, mediaRow, sectionTitle, skeleton } from "../kit.ts";
import { periodOf, type Period } from "../../home/context.ts";
import { artistNames, gestureActive } from "./shared.ts";
import { morph } from "../morph.ts";
import { asyncEntities, defineModule, limitField, openEntity } from "./shared.ts";

const PERIOD = { key: "range", label: "cfg.period", type: "select" as const, options: ["7d", "30d", "90d"].map((v) => ({ value: v, label: `range.${v}` })) };

function historyList(type: string, name: string, ic: ModuleDefinition["icon"], pick: "recentlyDiscoveredArtists" | "recentlyDiscoveredTracks", kind: "artist" | "track", emptyKey: string): ModuleDefinition {
  return defineModule({
    type, category: "discovery", pattern: kind === "artist" ? "artists" : "tracks", name, icon: ic,
    size: [6, 4, 3, 2, 12, 8], config: [PERIOD, limitField(3, 15)], defaults: { range: "30d", limit: 6 }, deps: ["history"],
    render(ctx) {
      const scope = new Scope(`mod:${type}`);
      const root = h("div", { className: "oh-mod-fill" }, skeleton(3));
      replace(ctx.container, root);
      let alive = true, seq = 0;
      const p = ctx.deps.platform;
      const load = async () => {
        const my = ++seq;
        if (!ctx.deps.store.get().historyEnabled) { replace(root, emptyBlock(t("home.state.historyOff"), "history", { label: t("home.action.historySettings"), onClick: () => ctx.deps.openSettings("history") })); return; }
        try {
          const a = await ctx.deps.history.getAnalytics((ctx.instance.config.range as TimeRangePreset) || "30d", { includeComparison: false });
          if (!alive || my !== seq) return;
          const list = a[pick].slice(0, Number(ctx.instance.config.limit) || 6);
          if (!list.length) { replace(root, emptyBlock(t(emptyKey), kind === "artist" ? "artist" : "play")); return; }
          replace(root, h("div", { className: "oh-list" }, ...list.map((it) => mediaRow({
            title: it.name, subtitle: kind === "track" ? it.subtitle : undefined, trailing: fmtDuration(it.listenedMs), round: kind === "artist", fallback: kind === "artist" ? "artist" : "play",
            image: it.uri ? (kind === "artist" ? p.artistImage(it.uri) : p.trackImage(it.uri)) : null,
            onOpen: () => { if (it.uri) kind === "artist" ? openEntity(ctx, it.uri) : p.play(it.uri); }, onPlay: it.uri ? () => p.play(it.uri) : undefined }))));
        } catch { if (alive && my === seq) replace(root, errorBlock(t("home.state.error"), () => void load())); }
      };
      void load();
      scope.add(ctx.deps.history.events.on("changed", () => void load()));
      return () => { alive = false; scope.dispose(); };
    },
  });
}

/** Playlist-name hints per context. They only filter the user's OWN library; if nothing matches, the section is simply absent. */
const CONTEXT_HINTS: Record<string, RegExp> = {
  morning: /morning|sunrise|wake|coffee|breakfast|rano|poranek|morgen|matin|mañana|mattina|manhã|ранок|ráno/i,
  focus: /focus|deep work|study|concentrat|productiv|lo-?fi|ambient|instrumental|skupieni|nauka|konzentr|concentrat/i,
  evening: /evening|chill|relax|unwind|calm|sunset|wieczór|abend|soirée|noche|sera|noite|вечір|večer/i,
  lateNight: /night|sleep|dream|late|noc|sen|nacht|nuit|noche|notte|noite|ніч|noc/i,
  weekend: /weekend|party|summer|road ?trip|daily mix|wakacje|impreza|fête|fiesta|festa/i,
};

export function contextOf(now: Date): { id: "morning" | "focus" | "evening" | "lateNight" | "weekend"; period: Period } {
  const period = periodOf(now.getHours());
  const wd = now.getDay();
  const weekend = wd === 0 || wd === 6;
  if (period === "lateNight" || period === "night") return { id: "lateNight", period };
  if (weekend) return { id: "weekend", period };
  if (period === "morning") return { id: "morning", period };
  if (period === "evening") return { id: "evening", period };
  return { id: "focus", period };
}

export const DISCOVERY_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "context-picks", category: "discovery", pattern: "picks", name: "Picks for Now", icon: "smartShuffle",
    size: [6, 5, 4, 3, 12, 8], config: [limitField(2, 8)], defaults: { limit: 4 }, deps: ["history", "library", "clock"],
    render(ctx) {
      const scope = new Scope("mod:context-picks");
      const root = h("div", { className: "oh-mod-fill" }, skeleton(3));
      replace(ctx.container, root);
      const p = ctx.deps.platform;
      let alive = true, seq = 0, hasData = false, dirty = false;
      const load = async () => {
        if (!alive) return;
        if (gestureActive() || (typeof document !== "undefined" && document.hidden)) { dirty = true; return; }
        dirty = false;
        const my = ++seq;
        const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (!ctx.deps.store.get().homePersonalization.contextRecs) { replace(root, emptyBlock(t("home.ctx.off"), "smartShuffle")); hasData = false; return; }
        try {
          const limit = Number(ctx.instance.config.limit) || 4;
          const now = new Date();
          const c = contextOf(now);
          const histOn = ctx.deps.store.get().historyEnabled;
          const [recent, usual, lib, allA, newA] = await Promise.all([
            p.recentlyPlayed(limit),
            histOn ? ctx.deps.history.tracksAroundHour(now.getHours(), limit) : Promise.resolve([]),
            p.libraryItems("playlists", 60),
            histOn ? ctx.deps.history.getAnalytics("all", { includeComparison: false }) : Promise.resolve(null),
            histOn ? ctx.deps.history.getAnalytics("30d", { includeComparison: false }) : Promise.resolve(null),
          ]);
          if (!alive || my !== seq) return;
          const hint = CONTEXT_HINTS[c.id];
          const picks = lib.filter((i) => hint.test(i.name)).slice(0, limit);
          const cutoff = Date.now() - 30 * 86_400_000;
          const forgotten = (allA?.topTracks ?? []).filter((x) => x.qualifiedPlays >= 2 && x.lastPlayed < cutoff).slice(0, limit);
          const fresh = (newA?.recentlyDiscoveredArtists ?? []).slice(0, limit);
          const sec = (title: string, rows: HTMLElement[]) => (rows.length ? h("section", { className: "oh-pick-sec", "data-key": title }, sectionTitle(title), h("div", { className: "oh-list" }, ...rows)) : null);
          const sections = [
            sec(t(`home.ctx.${c.id}`), picks.map((it) => mediaRow({ title: it.name, subtitle: it.subtitle, image: it.image, fallback: "playlist", onOpen: () => openEntity(ctx, it.uri), onPlay: () => p.play(it.uri) }))),
            sec(t("home.ctx.continue"), recent.slice(0, limit).map((tr) => mediaRow({ title: tr.title, subtitle: artistNames(tr), image: tr.image || p.trackImage(tr.uri), onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri) }))),
            sec(t("home.ctx.usual"), usual.map((u) => mediaRow({ title: u.title, subtitle: u.artist, trailing: tp("home.unit.plays", u.count), image: p.trackImage(u.uri), onOpen: () => p.play(u.uri), onPlay: () => p.play(u.uri) }))),
            sec(t("home.ctx.rediscover"), forgotten.map((f) => mediaRow({ title: f.name, subtitle: f.subtitle, image: f.uri ? p.trackImage(f.uri) : null, fallback: "play", onOpen: () => f.uri && p.play(f.uri), onPlay: f.uri ? () => p.play(f.uri) : undefined }))),
            sec(t("home.ctx.recent"), fresh.map((a) => mediaRow({ title: a.name, round: true, fallback: "artist", image: a.uri ? p.artistImage(a.uri) : null, onOpen: () => a.uri && openEntity(ctx, a.uri) }))),
          ].filter((x): x is HTMLElement => x !== null);
          const next = sections.length ? h("div", { className: "oh-picks" }, ...sections) : emptyBlock(t("home.ctx.empty"), "smartShuffle");
          if (hasData) morph(root, [next]); else replace(root, next);
          hasData = true;
          ctx.container.removeAttribute("data-stale");
          ctx.touch?.((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
        } catch {
          if (!alive || my !== seq) return;
          if (hasData) { ctx.container.setAttribute("data-stale", "true"); ctx.container.title = t("home.state.stale"); }
          else replace(root, errorBlock(t("home.state.error"), () => void load()));
        }
      };
      void load();
      // refresh triggers: finished listens, library edits, track changes (debounced) and config (opt-in/out); hour changes via a 10-minute check
      let debounce: ReturnType<typeof setTimeout> | null = null;
      const soon = () => { if (debounce) clearTimeout(debounce); debounce = setTimeout(() => { debounce = null; void load(); }, 800); };
      scope.add(() => { if (debounce) clearTimeout(debounce); });
      scope.add(ctx.deps.history.events.on("changed", soon));
      scope.add(ctx.deps.platform.events.on("library", soon));
      scope.add(ctx.deps.platform.events.on("song", soon));
      scope.add(ctx.deps.store.events.on("change", ({ keys }) => { if (keys.includes("homePersonalization")) soon(); }));
      scope.interval(() => void load(), 10 * 60_000);
      if (typeof document !== "undefined") {
        scope.on(document, "oh-gesture-end", () => { if (dirty) void load(); });
        scope.on(document, "visibilitychange", () => { if (!document.hidden && dirty) void load(); });
      }
      return () => { alive = false; scope.dispose(); };
    },
  }),

  defineModule({
    type: "discover", category: "discovery", pattern: "discovery", name: "Discover", icon: "navigation", size: [6, 4, 3, 2, 12, 6], config: [limitField(2, 12)], defaults: { limit: 6 }, deps: ["discovery", "library"],
    render: (ctx) => asyncEntities(ctx, async () => (await ctx.deps.platform.libraryItems("playlists", 50)).filter((i) => /discover|radar|daily mix|daylist|blend|radio/i.test(i.name)).slice(0, Number(ctx.instance.config.limit) || 6), t("home.mod.noDiscover")),
  }),
  defineModule({
    type: "personalized-mixes", category: "discovery", pattern: "discovery", name: "Personalized Mixes", icon: "smartShuffle", size: [6, 4, 3, 2, 12, 6], config: [limitField(2, 12)], defaults: { limit: 6 }, deps: ["discovery", "library"],
    render: (ctx) => asyncEntities(ctx, async () => (await ctx.deps.platform.libraryItems("playlists", 50)).filter((i) => /mix|daylist|on repeat|repeat rewind|time capsule/i.test(i.name)).slice(0, Number(ctx.instance.config.limit) || 6), t("home.mod.noMixes")),
  }),
  defineModule({
    type: "new-releases", category: "discovery", pattern: "discovery", name: "New Releases", icon: "album", size: [6, 4, 3, 2, 12, 6], config: [limitField(2, 16)], defaults: { limit: 6 }, deps: ["discovery"],
    render: (ctx) => asyncEntities(ctx, () => ctx.deps.platform.newReleases(Number(ctx.instance.config.limit) || 6), t("home.mod.noReleases"), false, { library: false }),
  }),
  defineModule({
    type: "native-recommendations", category: "discovery", pattern: "discovery", name: "Native Recommendations", icon: "home", size: [6, 3, 3, 2, 12, 6], deps: ["discovery"],
    render(ctx: ModuleRenderContext) {
      replace(ctx.container, h("div", { className: "oh-empty" }, icon("home", { size: 28 }), h("p", {}, t("home.mod.nativeRecs")),
        h("div", { className: "oh-chips" },
          h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => ctx.deps.store.update({ homeMode: "hybrid" }) }, t("home.mode.hybrid")),
          h("button", { className: "oh-btn oh-btn-secondary", type: "button", onClick: () => ctx.deps.store.update({ homeMode: "native" }) }, t("home.mode.native")))));
    },
  }),
  historyList("recently-discovered-artists", "Recently Discovered Artists", "artist", "recentlyDiscoveredArtists", "artist", "home.mod.noNewArtists"),
  historyList("recently-discovered-tracks", "Recently Discovered Tracks", "insights", "recentlyDiscoveredTracks", "track", "home.mod.noNewTracks"),
  defineModule({
    type: "rediscover-favorites", category: "discovery", pattern: "discovery", name: "Rediscover Forgotten Favorites", icon: "refresh",
    size: [6, 4, 3, 2, 12, 8], config: [limitField(3, 15)], defaults: { limit: 6 }, deps: ["history"],
    render(ctx) {
      const root = h("div", { className: "oh-mod-fill" }, skeleton(3));
      replace(ctx.container, root);
      let alive = true;
      const p = ctx.deps.platform;
      const load = async () => {
        if (!ctx.deps.store.get().historyEnabled) { replace(root, emptyBlock(t("home.state.historyOff"), "history")); return; }
        try {
          const a = await ctx.deps.history.getAnalytics("all", { includeComparison: false });
          if (!alive) return;
          const cutoff = Date.now() - 30 * 86_400_000;
          const list: RankedItem[] = a.topTracks.filter((x) => x.qualifiedPlays >= 2 && x.lastPlayed < cutoff).slice(0, Number(ctx.instance.config.limit) || 6);
          if (!list.length) { replace(root, emptyBlock(t("home.mod.noForgotten"), "refresh")); return; }
          replace(root, h("div", { className: "oh-list" }, ...list.map((it) => mediaRow({ title: it.name, subtitle: it.subtitle, trailing: tp("home.unit.plays", it.qualifiedPlays), image: it.uri ? p.trackImage(it.uri) : null, fallback: "play", onOpen: () => it.uri && p.play(it.uri), onPlay: it.uri ? () => p.play(it.uri) : undefined }))));
        } catch { if (alive) replace(root, errorBlock(t("home.state.error"), () => void load())); }
      };
      void load();
      return () => { alive = false; };
    },
  }),
];
