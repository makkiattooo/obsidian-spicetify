/**
 * Library modules (10): quick-access, pinned-albums, pinned-artists, pinned-playlists, liked-songs,
 * recently-played, recently-added, favorite-collections, my-pins, custom-shortcuts.
 */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { t } from "../../i18n/index.ts";
import { fmtClock } from "../../core/format.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import type { Track } from "../../platform/track.ts";
import { emptyBlock, mediaCard, mediaRow } from "../kit.ts";
import { morph } from "../morph.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";
import { artistNames, asyncEntities, defineModule, limitField, liveBody, openEntity } from "./shared.ts";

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
    mediaRow({ key: tr.uri, title: tr.title, subtitle: artistNames(tr), trailing: tr.durationMs ? fmtClock(tr.durationMs) : undefined, image: tr.image || p.trackImage(tr.uri), onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri), menu: (ev) => openEntityMenu(ctx.deps, tr.uri, ev, tr) })));
}

function trackModule(type: string, name: string, icon: ModuleDefinition["icon"], deps: ModuleDefinition["dataDependencies"], load: (ctx: ModuleRenderContext, limit: number) => Promise<Track[]>, emptyKey: string, redraw: "recorded" | null, onSong = false): ModuleDefinition {
  return defineModule({
    type, category: "library", pattern: "tracks", name, icon, size: [6, 4, 3, 2, 12, 8], config: [limitField(3, 25)], defaults: { limit: 6 }, deps,
    render(ctx) {
      const scope = new Scope(`mod:${type}`);
      const limit = Number(ctx.instance.config.limit) || 6;
      const run = liveBody(ctx, scope, async () => {
        const tracks = await load(ctx, limit);
        return [tracks.length ? trackList(ctx, tracks, limit) : emptyBlock(t(emptyKey), "history")];
      }, 4);
      scope.add(ctx.deps.platform.events.on("library", run));
      // Spotify adds the finished track to "recently played" a moment after the change
      if (onSong) scope.add(ctx.deps.platform.events.on("song", () => scope.timeout(run, 1500)));
      if (redraw) scope.add(ctx.deps.history.events.on(redraw, run));
      return () => scope.dispose();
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
    let failed: unknown = null;
    const spotify = await ctx.deps.platform.recentlyPlayed(n).catch((e) => { failed = e; return [] as Track[]; });
    if (spotify.length) return spotify;
    const local = ctx.deps.history.db.supported ? await ctx.deps.history.db.query({ limit: n }) : [];
    if (!local.length && failed) throw failed;
    return local.map((ev) => ({ uri: ev.uri, id: ev.uri.split(":").pop() ?? "", title: ev.title, artists: ev.artists, album: "", albumUri: "", image: "", durationMs: 0, isLocal: false, isEpisode: false }) as Track);
  }, "home.mod.noRecent", "recorded", true),
  trackModule("recently-added", "Recently Added", "add", ["library"], (ctx, n) => ctx.deps.platform.likedTracks(n), "home.mod.noRecentAdded", null),

  defineModule({
    type: "my-pins", category: "library", pattern: "media", name: "My Pins", icon: "pin",
    size: [6, 3, 3, 2, 12, 8], deps: [],
    render(ctx) {
      const scope = new Scope("mod:my-pins");
      const { store, platform: p } = ctx.deps;
      const root = h("div", { className: "oh-mod-fill" });
      replace(ctx.container, root);
      const draw = () => {
        const pins = store.get().pins;
        morph(root, [pins.length ? h("div", { className: "oh-media-grid" }, ...pins.map((it) => {
          const kind = it.uri.split(":")[1], playable = kind === "track" || kind === "episode";
          return mediaCard({ key: it.uri, title: it.name, subtitle: it.subtitle || t(`home.kind.${kind}`), image: it.image || (kind === "track" ? p.trackImage(it.uri) : ""), round: kind === "artist",
            fallback: kind === "artist" ? "artist" : kind === "playlist" ? "playlist" : "album",
            onOpen: () => (playable ? p.play(it.uri) : openEntity(ctx, it.uri)), onPlay: () => p.play(it.uri), menu: (ev) => openEntityMenu(ctx.deps, it.uri, ev, undefined, it) });
        })) : emptyBlock(t("home.mod.noLocalPins"), "pin")]);
      };
      draw();
      scope.add(store.events.on("change", ({ keys }) => { if (keys.includes("pins")) draw(); }));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "custom-shortcuts", category: "library", pattern: "media", name: "Custom URI Shortcuts", icon: "openNew",
    size: [4, 3, 3, 2, 12, 6], config: [{ key: "uris", label: "cfg.uris", type: "uri-list", placeholder: "spotify:playlist:…" }], defaults: { uris: "" }, deps: [],
    render(ctx) {
      const uris = String(ctx.instance.config.uris ?? "").split(/[\n,]+/).map((s) => s.trim()).filter((s) => /^spotify:(track|album|artist|playlist|show|episode):[A-Za-z0-9]+$/.test(s));
      if (!uris.length) { replace(ctx.container, emptyBlock(t("home.mod.configureUris"), "openNew")); return; }
      const scope = new Scope("mod:custom-shortcuts");
      liveBody(ctx, scope, async () => {
        const found = await Promise.all(uris.map((uri) => ctx.deps.platform.describe(uri)));
        return [h("div", { className: "oh-media-grid is-compact" }, ...uris.map((uri, i) => {
          const kind = uri.split(":")[1], it = found[i];
          return mediaCard({ key: uri, title: it?.name || t(`home.kind.${kind}`), subtitle: it?.subtitle || (it ? t(`home.kind.${kind}`) : uri.split(":")[2]), image: it?.image, fallback: kind === "album" ? "album" : kind === "artist" ? "artist" : "playlist", round: kind === "artist",
            onOpen: () => openEntity(ctx, uri), onPlay: () => ctx.deps.platform.play(uri), menu: (ev) => openEntityMenu(ctx.deps, uri, ev) });
        }))];
      });
      return () => scope.dispose();
    },
  }),
];
