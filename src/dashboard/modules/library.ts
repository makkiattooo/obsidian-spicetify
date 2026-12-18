/**
 * Library modules (9): quick-access, pinned-albums, pinned-artists, pinned-playlists, liked-songs,
 * recently-played, recently-added, favorite-collections, custom-shortcuts.
 */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { t } from "../../i18n/index.ts";
import { fmtClock } from "../../core/format.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import type { Track } from "../../platform/track.ts";
import { emptyBlock, errorBlock, mediaCard, mediaRow, skeleton } from "../kit.ts";
import { artistNames, asyncEntities, defineModule, gestureActive, limitField, openEntity } from "./shared.ts";
import { morph } from "../morph.ts";

function entityModule(type: string, name: string, icon: ModuleDefinition["icon"], kind: "all" | "playlists" | "albums" | "artists", pinnedOnly: boolean, size: [number, number], emptyKey: string): ModuleDefinition {
  return defineModule({
    type, category: "library", pattern: "media", name, icon, size: [size[0], size[1], 3, 2, 12, 6], config: [limitField(0, 48)], defaults: { limit: 0 }, deps: ["library"],
    render(ctx) {
      const limit = Number(ctx.instance.config.limit) || 24; // 0 = fit the available space
      return asyncEntities(ctx, async () => {
        const items = await ctx.deps.platform.libraryItems(kind, Math.max(limit * 2, 24));
        const filtered = pinnedOnly ? items.filter((i) => i.pinned) : items;
        return (filtered.length ? filtered : pinnedOnly ? [] : items).slice(0, limit);
      }, t(emptyKey));
    },
  });
}

function trackList(ctx: ModuleRenderContext, tracks: Track[], limit: number): HTMLElement {
  const p = ctx.deps.platform;
  return h("div", { className: "oh-list" }, ...tracks.slice(0, limit).map((tr) =>
    mediaRow({ title: tr.title, subtitle: artistNames(tr), trailing: tr.durationMs ? fmtClock(tr.durationMs) : undefined, image: tr.image || p.trackImage(tr.uri), onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri) })));
}

function trackModule(type: string, name: string, icon: ModuleDefinition["icon"], deps: ModuleDefinition["dataDependencies"], load: (ctx: ModuleRenderContext, limit: number) => Promise<Track[]>, emptyKey: string, redraw: "recorded" | null, onSong = false): ModuleDefinition {
  return defineModule({
    type, category: "library", pattern: "tracks", name, icon, size: [6, 4, 3, 2, 12, 8], config: [limitField(3, 25)], defaults: { limit: 6 }, deps,
    render(ctx) {
      const scope = new Scope(`mod:${type}`);
      const root = h("div", { className: "oh-mod-fill" }, skeleton(4));
      replace(ctx.container, root);
      let alive = true, seq = 0, hasData = false, dirty = false;
      const run = async () => {
        if (!alive) return;
        if (gestureActive() || (typeof document !== "undefined" && document.hidden)) { dirty = true; return; }
        dirty = false;
        const my = ++seq; const limit = Number(ctx.instance.config.limit) || 6;
        const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
        try {
          const tracks = await load(ctx, limit);
          if (!alive || my !== seq) return;
          const next = tracks.length ? trackList(ctx, tracks, limit) : emptyBlock(t(emptyKey), "history");
          if (hasData) morph(root, [next]); else replace(root, next);
          hasData = true;
          ctx.container.removeAttribute("data-stale");
          ctx.touch?.((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
        } catch {
          if (!alive || my !== seq) return;
          if (hasData) { ctx.container.setAttribute("data-stale", "true"); ctx.container.title = t("home.state.stale"); }
          else replace(root, errorBlock(t("home.state.error"), () => void run()));
        }
      };
      void run();
      scope.add(ctx.deps.platform.events.on("library", () => void run()));
      if (onSong) scope.add(ctx.deps.platform.events.on("song", () => setTimeout(() => void run(), 1500)));
      if (typeof document !== "undefined") {
        scope.on(document, "oh-gesture-end", () => { if (dirty) void run(); });
        scope.on(document, "visibilitychange", () => { if (!document.hidden && dirty) void run(); });
      }
      if (redraw) scope.add(ctx.deps.history.events.on(redraw, () => void run()));
      return () => { alive = false; scope.dispose(); };
    },
  });
}

export const LIBRARY_MODULES: ModuleDefinition[] = [
  entityModule("quick-access", "Quick Access", "homePage", "all", false, [12, 3], "home.mod.noLibrary"),
  entityModule("pinned-albums", "Pinned Albums", "album", "albums", true, [6, 3], "home.mod.noPinned"),
  entityModule("pinned-artists", "Pinned Artists", "artist", "artists", true, [6, 3], "home.mod.noPinned"),
  entityModule("pinned-playlists", "Pinned Playlists", "playlist", "playlists", true, [6, 3], "home.mod.noPinned"),
  entityModule("favorite-collections", "Favorite Collections", "library", "playlists", false, [6, 3], "home.mod.noLibrary"),

  trackModule("liked-songs", "Liked Songs", "favorite", ["library"], (ctx, n) => ctx.deps.platform.likedTracks(n), "home.mod.noLiked", null),
  trackModule("recently-played", "Recently Played", "history", ["library", "history"], async (ctx, n) => {
    const spotify = await ctx.deps.platform.recentlyPlayed(n);
    if (spotify.length) return spotify;
    const local = ctx.deps.history.db.supported ? await ctx.deps.history.db.query({ limit: n }) : [];
    return local.map((ev) => ({ uri: ev.uri, id: ev.uri.split(":").pop() ?? "", title: ev.title, artists: ev.artists, album: "", albumUri: "", image: "", durationMs: 0, isLocal: false, isEpisode: false }) as Track);
  }, "home.mod.noRecent", "recorded", true),
  trackModule("recently-added", "Recently Added", "add", ["library"], (ctx, n) => ctx.deps.platform.likedTracks(n), "home.mod.noRecentAdded", null),

  defineModule({
    type: "custom-shortcuts", category: "library", pattern: "media", name: "Custom URI Shortcuts", icon: "openNew",
    size: [4, 3, 3, 2, 12, 6], config: [{ key: "uris", label: "cfg.uris", type: "uri-list", placeholder: "spotify:playlist:…" }], defaults: { uris: "" }, deps: [],
    render(ctx) {
      const uris = String(ctx.instance.config.uris ?? "").split(/[\n,]+/).map((s) => s.trim()).filter((s) => /^spotify:(track|album|artist|playlist|show|episode):[A-Za-z0-9]+$/.test(s));
      if (!uris.length) { replace(ctx.container, emptyBlock(t("home.mod.configureUris"), "openNew")); return; }
      replace(ctx.container, h("div", { className: "oh-media-grid is-compact" }, ...uris.map((uri) => {
        const kind = uri.split(":")[1];
        return mediaCard({ title: t(`home.kind.${kind}`), subtitle: uri.split(":")[2], fallback: kind === "album" ? "album" : kind === "artist" ? "artist" : "playlist", round: kind === "artist", onOpen: () => openEntity(ctx, uri), onPlay: () => ctx.deps.platform.play(uri) });
      })));
    },
  }),
];
