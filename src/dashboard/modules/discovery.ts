/** Discovery modules: Spotify's own suggestions and what the local history says is new or forgotten. Nothing is invented: without data a section is absent. */
import { h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import { t, tp } from "../../i18n/index.ts";
import type { RankedItem, TimeRangePreset } from "../../history/analytics.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { emptyBlock, mediaRow, sectionTitle } from "../kit.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";
import { periodOf, type Period } from "../../home/context.ts";
import type { SpotifyEntity } from "../../platform/spotify.ts";
import type { ModuleConfigField } from "../types.ts";
import { homeFeed } from "../../pages/find.ts";
import { VIEW_FIELD, artistNames, asyncEntities, chosen, defineModule, historyDisabled, limitField, liveBody, multiField, openEntity } from "./shared.ts";

const PERIOD = { key: "range", label: "cfg.period", type: "select" as const, options: ["7d", "30d", "90d"].map((v) => ({ value: v, label: `ins.r.${v}` })) };

function historyList(type: string, name: string, ic: ModuleDefinition["icon"], pick: "recentlyDiscoveredArtists" | "recentlyDiscoveredTracks", kind: "artist" | "track", emptyKey: string): ModuleDefinition {
  return defineModule({
    type, category: "discovery", pattern: kind === "artist" ? "artists" : "tracks", name, icon: ic,
    size: [6, 4, 3, 2, 12, 8], config: [PERIOD, limitField(3, 15)], defaults: { range: "30d", limit: 6 }, deps: ["history"],
    render(ctx) {
      const scope = new Scope(`mod:${type}`);
      const p = ctx.deps.platform;
      const run = liveBody(ctx, scope, async () => {
        if (!ctx.deps.store.get().historyEnabled) return [historyDisabled(ctx)];
        const a = await ctx.deps.history.getAnalytics((ctx.instance.config.range as TimeRangePreset) || "30d", { includeComparison: false });
        const list = a[pick].slice(0, Number(ctx.instance.config.limit) || 6);
        if (!list.length) return [emptyBlock(t(emptyKey), kind === "artist" ? "artist" : "play")];
        return [h("div", { className: "oh-list" }, ...list.map((it) => mediaRow({
          key: it.uri || it.name, title: it.name, subtitle: kind === "track" ? it.subtitle : undefined, trailing: fmtDuration(it.listenedMs), round: kind === "artist", fallback: kind === "artist" ? "artist" : "play",
          image: it.uri ? (kind === "artist" ? p.artistImage(it.uri) : p.trackImage(it.uri)) : null,
          onOpen: () => { if (it.uri) kind === "artist" ? openEntity(ctx, it.uri) : p.play(it.uri); }, onPlay: it.uri ? () => p.play(it.uri) : undefined,
          menu: it.uri ? (ev) => openEntityMenu(ctx.deps, it.uri, ev) : undefined })))];
      });
      scope.add(ctx.deps.history.events.on("changed", run));
      return () => scope.dispose();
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

/** Playlists Spotify builds for one listener (mixes, Discover Weekly, Release Radar): recognised by their id, so it works in every language. */
const MADE_FOR_YOU = /^spotify:playlist:37i9dQZ(F1E|EVX)/;
type Feed = Awaited<ReturnType<typeof homeFeed>>;
function feedModule(type: string, name: string, icon: ModuleDefinition["icon"], pick: (ctx: ModuleRenderContext, feed: Feed) => Promise<SpotifyEntity[]>, emptyKey: string, extra?: ModuleConfigField): ModuleDefinition {
  return defineModule({
    type, category: "discovery", pattern: "discovery", name, icon, size: [6, 4, 3, 2, 12, 8], config: [...(extra ? [extra] : []), VIEW_FIELD, limitField(2, 24)], defaults: { limit: 6, view: "covers", ...(extra ? { [extra.key]: "" } : {}) }, deps: ["discovery"],
    render: (ctx) => asyncEntities(ctx, async () => (await pick(ctx, await homeFeed(ctx.deps.platform))).slice(0, Number(ctx.instance.config.limit) || 6), t(emptyKey), false, { library: false }),
  });
}

const PICKS = ["now", "continue", "usual", "rediscover", "recent"] as const;

export const DISCOVERY_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "context-picks", category: "discovery", pattern: "picks", name: "Picks for Now", icon: "smartShuffle",
    size: [6, 5, 4, 3, 12, 8], config: [multiField("sections", "cfg.sections", "cfg.pick", ...PICKS), limitField(2, 8)], defaults: { limit: 4, sections: [...PICKS] }, deps: ["history", "library", "clock"],
    render(ctx) {
      const scope = new Scope("mod:context-picks");
      const p = ctx.deps.platform;
      const load = liveBody(ctx, scope, async () => {
        if (!ctx.deps.store.get().homePersonalization.contextRecs) return [emptyBlock(t("home.ctx.off"), "smartShuffle")];
          const limit = Number(ctx.instance.config.limit) || 4;
          const now = new Date();
          const c = contextOf(now);
          const histOn = ctx.deps.store.get().historyEnabled;
          const [recent, usual, lib, allA, newA] = await Promise.all([
            p.recentlyPlayed(limit).catch(() => []), // each source may be missing on its own; the others still show
            histOn ? ctx.deps.history.tracksAroundHour(now.getHours(), limit) : Promise.resolve([]),
            p.libraryItems("playlists", 50).catch(() => []),
            histOn ? ctx.deps.history.getAnalytics("all", { includeComparison: false }) : Promise.resolve(null),
            histOn ? ctx.deps.history.getAnalytics("30d", { includeComparison: false }) : Promise.resolve(null),
          ]);
          const hint = CONTEXT_HINTS[c.id];
          const picks = lib.filter((i) => hint.test(i.name)).slice(0, limit);
          const cutoff = Date.now() - 30 * 86_400_000;
          const forgotten = (allA?.topTracks ?? []).filter((x) => x.qualifiedPlays >= 2 && x.lastPlayed < cutoff).slice(0, limit);
          const fresh = (newA?.recentlyDiscoveredArtists ?? []).slice(0, limit);
          const sec = (title: string, rows: HTMLElement[]) => (rows.length ? h("section", { className: "oh-pick-sec", "data-key": title }, sectionTitle(title), h("div", { className: "oh-list" }, ...rows)) : null);
          const on = chosen(ctx, "sections", PICKS);
          const sections = [
            sec(t(`home.ctx.${c.id}`), picks.map((it) => mediaRow({ key: it.uri, menu: (ev) => openEntityMenu(ctx.deps, it.uri, ev), title: it.name, subtitle: it.subtitle, image: it.image, fallback: "playlist", onOpen: () => openEntity(ctx, it.uri), onPlay: () => p.play(it.uri) }))),
            sec(t("home.ctx.continue"), recent.slice(0, limit).map((tr) => mediaRow({ key: tr.uri, menu: (ev) => openEntityMenu(ctx.deps, tr.uri, ev, tr), title: tr.title, subtitle: artistNames(tr), image: tr.image || p.trackImage(tr.uri), onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri) }))),
            sec(t("home.ctx.usual"), usual.map((u) => mediaRow({ key: u.uri, menu: (ev) => openEntityMenu(ctx.deps, u.uri, ev), title: u.title, subtitle: u.artist, trailing: tp("home.unit.plays", u.count), image: p.trackImage(u.uri), onOpen: () => p.play(u.uri), onPlay: () => p.play(u.uri) }))),
            sec(t("home.ctx.rediscover"), forgotten.map((f) => mediaRow({ key: f.uri || f.name, menu: f.uri ? (ev) => openEntityMenu(ctx.deps, f.uri, ev) : undefined, title: f.name, subtitle: f.subtitle, image: f.uri ? p.trackImage(f.uri) : null, fallback: "play", onOpen: () => f.uri && p.play(f.uri), onPlay: f.uri ? () => p.play(f.uri) : undefined }))),
            sec(t("home.ctx.recent"), fresh.map((a) => mediaRow({ key: a.uri || a.name, menu: a.uri ? (ev) => openEntityMenu(ctx.deps, a.uri, ev) : undefined, title: a.name, round: true, fallback: "artist", image: a.uri ? p.artistImage(a.uri) : null, onOpen: () => a.uri && openEntity(ctx, a.uri) }))),
          ].filter((x, i): x is HTMLElement => x !== null && on.includes(PICKS[i]));
          return [sections.length ? h("div", { className: "oh-picks" }, ...sections) : emptyBlock(t("home.ctx.empty"), "smartShuffle")];
      });
      // refresh triggers: finished listens, library edits, track changes (debounced) and config (opt-in/out); hour changes via a 10-minute check
      let debounce: ReturnType<typeof setTimeout> | null = null;
      const soon = () => { if (debounce) clearTimeout(debounce); debounce = setTimeout(() => { debounce = null; load(); }, 800); };
      scope.add(() => { if (debounce) clearTimeout(debounce); });
      scope.add(ctx.deps.history.events.on("changed", soon));
      scope.add(ctx.deps.platform.events.on("library", soon));
      scope.add(ctx.deps.platform.events.on("song", soon));
      scope.add(ctx.deps.store.events.on("change", ({ keys }) => { if (keys.includes("homePersonalization")) soon(); }));
      scope.interval(load, 10 * 60_000);
      return () => scope.dispose();
    },
  }),

  feedModule("discover", "Discover", "navigation", async (_ctx, feed) => { // one card from every shelf, so it shows the breadth of what Spotify suggests
    const seen = new Set<string>(), out: SpotifyEntity[] = [];
    for (let i = 0; i < 6; i++) for (const s of feed) { const x = s.cards[i]; if (x && !MADE_FOR_YOU.test(x.uri) && /^spotify:(playlist|album|artist):/.test(x.uri) && !seen.has(x.uri)) { seen.add(x.uri); out.push(x); } }
    return out;
  }, "home.mod.noDiscover"),
  feedModule("personalized-mixes", "Personalized Mixes", "smartShuffle", async (ctx, feed) => {
    const mine = await ctx.deps.platform.libraryItems("playlists", 200).catch(() => [] as SpotifyEntity[]);
    return [...new Map([...feed.flatMap((s) => s.cards), ...mine].filter((x) => MADE_FOR_YOU.test(x.uri)).map((x) => [x.uri, x])).values()];
  }, "home.mod.noMixes"),
  feedModule("native-recommendations", "Spotify Recommendations", "home", async (ctx, feed) => {
    const id = String(ctx.instance.config.section ?? "");
    return (feed.find((s) => s.id === id || s.title === id) ?? (id ? undefined : feed[0]))?.cards ?? [];
  }, "home.mod.noSection", { key: "section", label: "cfg.section", type: "select", load: async (deps) => (await homeFeed(deps.platform)).filter((s) => s.cards.length > 1).map((s) => ({ value: s.title, label: s.title })) }),
  defineModule({
    type: "new-releases", category: "discovery", pattern: "discovery", name: "New Releases", icon: "album", size: [6, 4, 3, 2, 12, 8], config: [VIEW_FIELD, limitField(2, 20)], defaults: { limit: 6, view: "covers" }, deps: ["discovery"],
    render: (ctx) => asyncEntities(ctx, () => ctx.deps.platform.newReleases(Number(ctx.instance.config.limit) || 6), t("home.mod.noReleases"), false, { library: false }),
  }),
  historyList("recently-discovered-artists", "Recently Discovered Artists", "artist", "recentlyDiscoveredArtists", "artist", "home.mod.noNewArtists"),
  historyList("recently-discovered-tracks", "Recently Discovered Tracks", "insights", "recentlyDiscoveredTracks", "track", "home.mod.noNewTracks"),
  defineModule({
    type: "rediscover-favorites", category: "discovery", pattern: "discovery", name: "Rediscover Forgotten Favorites", icon: "refresh",
    size: [6, 4, 3, 2, 12, 8], config: [{ key: "days", label: "cfg.forgottenDays", type: "number", min: 7, max: 365, step: 1 }, limitField(3, 25)], defaults: { days: 30, limit: 6 }, deps: ["history"],
    render(ctx) {
      const scope = new Scope("mod:rediscover");
      const p = ctx.deps.platform;
      const run = liveBody(ctx, scope, async () => {
        if (!ctx.deps.store.get().historyEnabled) return [historyDisabled(ctx)];
        const a = await ctx.deps.history.getAnalytics("all", { includeComparison: false });
        const cutoff = Date.now() - (Number(ctx.instance.config.days) || 30) * 86_400_000;
        const list: RankedItem[] = a.topTracks.filter((x) => x.qualifiedPlays >= 2 && x.lastPlayed < cutoff).slice(0, Number(ctx.instance.config.limit) || 6);
        if (!list.length) return [emptyBlock(t("home.mod.noForgotten"), "refresh")];
        return [h("div", { className: "oh-list" }, ...list.map((it) => mediaRow({ key: it.uri || it.name, title: it.name, subtitle: it.subtitle, trailing: tp("home.unit.plays", it.qualifiedPlays), image: it.uri ? p.trackImage(it.uri) : null, fallback: "play",
          onOpen: () => it.uri && p.play(it.uri), onPlay: it.uri ? () => p.play(it.uri) : undefined, menu: it.uri ? (ev) => openEntityMenu(ctx.deps, it.uri, ev) : undefined })))];
      });
      scope.add(ctx.deps.history.events.on("changed", run));
      return () => scope.dispose();
    },
  }),
];
