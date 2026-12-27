/** Library modules: everything the user keeps in Spotify, pins of their own and links they chose. */
import { replace, h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { locale, t, tp } from "../../i18n/index.ts";
import { fmtClock } from "../../core/format.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import type { Track } from "../../platform/track.ts";
import { emptyBlock, mediaCard, mediaRow, statTile } from "../kit.ts";
import { morph } from "../morph.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";
import { LIB_SORTS, arrange, toLibItem, type LibItem, type LibSort } from "../../library/model.ts";
import { loadCollection } from "../../pages/source.ts";
import { cap, VIEW_FIELD, artistNames, asyncEntities, chosen, defineModule, flag, limitField, liveBody, multiField, openEntity, selectField } from "./shared.ts";

const KINDS = ["playlist", "album", "artist", "show"] as const;
type LibKind = (typeof KINDS)[number];
/** Library entries of the given kinds. Pinned entries lead unless the module asks for pinned ones only or for the newest. */
function entityModule(type: string, name: string, icon: ModuleDefinition["icon"], kinds: LibKind[], o: { pinned?: boolean; sort?: LibSort; size: [number, number]; empty: string }): ModuleDefinition {
  const many = kinds.length > 1;
  return defineModule({
    type, category: "library", pattern: "media", name, icon, size: [...o.size, 2, 2, 12, 8],
    config: [...(many ? [multiField("kinds", "cfg.kinds", "cfg.kind", ...kinds)] : []), VIEW_FIELD, ...(o.pinned || o.sort === "added" ? [] : [selectField("sort", "cfg.sort", "lib.sort", ...LIB_SORTS)]), flag("showSub"), limitField(0, 48)],
    defaults: { limit: 0, view: "covers", showSub: true, ...(many ? { kinds: [...kinds] } : {}), ...(o.pinned || o.sort === "added" ? {} : { sort: o.sort ?? "recent" }) }, deps: ["library"],
    render(ctx) {
      const c = ctx.instance.config, limit = cap(ctx); // 0 = fit the available space
      return asyncEntities(ctx, async () => {
        const want = many ? chosen(ctx, "kinds", kinds) : kinds;
        const all = (await ctx.deps.platform.libraryRaw()).map(toLibItem).filter((i): i is LibItem => !!i && want.includes(i.type as LibKind) && (!o.pinned || i.pinned));
        const list = o.sort === "added" ? all.filter((i) => i.added).sort((x, y) => y.added - x.added) : arrange(all, { tab: "all", text: "", sort: (c.sort as LibSort) || "recent", hidePodcasts: false });
        return list.slice(0, limit).map((i) => ({ uri: i.uri, type: i.type, name: i.name, image: i.image, subtitle: c.showSub === false ? "" : i.by || t(`home.kind.${i.type}`) }));
      }, t(o.empty));
    },
  });
}

/** Positions and lengths exist in the list only. */
const LIST_FLAGS: ModuleDefinition["configSchema"] = [{ ...flag("showRank"), when: (c) => c.view !== "covers" }, { ...flag("showDuration"), when: (c) => c.view !== "covers" }];

function trackList(ctx: ModuleRenderContext, tracks: Track[], limit: number): HTMLElement {
  const p = ctx.deps.platform, c = ctx.instance.config, list = tracks.slice(0, limit);
  const common = (tr: Track) => ({ key: tr.uri, title: tr.title, subtitle: artistNames(tr), image: tr.image || p.trackImage(tr.uri), onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri), menu: (ev: MouseEvent) => openEntityMenu(ctx.deps, tr.uri, ev, tr) });
  if (c.view === "covers") return h("div", { className: "oh-media-grid" }, ...list.map((tr) => mediaCard(common(tr))));
  return h("div", { className: "oh-list" }, ...list.map((tr, i) => mediaRow({ ...common(tr), rank: c.showRank ? i + 1 : undefined, trailing: c.showDuration !== false && tr.durationMs ? fmtClock(tr.durationMs) : undefined })));
}

function trackModule(type: string, name: string, icon: ModuleDefinition["icon"], deps: ModuleDefinition["dataDependencies"], load: (ctx: ModuleRenderContext, limit: number) => Promise<Track[]>, emptyKey: string, redraw: "recorded" | null, onSong = false): ModuleDefinition {
  return defineModule({
    type, category: "library", pattern: "tracks", name, icon, size: [6, 4, 3, 2, 12, 8], config: [selectField("view", "cfg.view", "cfg.view", "list", "covers"), ...LIST_FLAGS, limitField(3, 50)], defaults: { limit: 0, view: "list", showRank: false, showDuration: true }, deps,
    render(ctx) {
      const scope = new Scope(`mod:${type}`);
      const limit = cap(ctx);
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
  entityModule("quick-access", "Quick Access", "homePage", [...KINDS], { size: [12, 3], empty: "home.mod.noLibrary" }),
  entityModule("pinned-albums", "Pinned Albums", "album", ["album"], { pinned: true, size: [6, 3], empty: "home.mod.noPinned" }),
  entityModule("pinned-artists", "Pinned Artists", "artist", ["artist"], { pinned: true, size: [6, 3], empty: "home.mod.noPinned" }),
  entityModule("pinned-playlists", "Pinned Playlists", "playlist", ["playlist"], { pinned: true, size: [6, 3], empty: "home.mod.noPinned" }),
  entityModule("favorite-collections", "Playlists", "library", ["playlist"], { size: [6, 3], empty: "home.mod.noLibrary" }),
  entityModule("recently-added", "Recently Added", "add", ["playlist", "album", "artist", "show"], { sort: "added", size: [6, 4], empty: "home.mod.noRecentAdded" }),

  trackModule("liked-songs", "Liked Songs", "favorite", ["library"], (ctx, n) => ctx.deps.platform.likedTracks(n), "home.mod.noLiked", null),
  trackModule("recently-played", "Recently Played", "history", ["library", "history"], async (ctx, n) => {
    let failed: unknown = null;
    const spotify = await ctx.deps.platform.recentlyPlayed(n).catch((e) => { failed = e; return [] as Track[]; });
    if (spotify.length) return spotify;
    const local = ctx.deps.history.db.supported ? await ctx.deps.history.db.query({ limit: n }) : [];
    if (!local.length && failed) throw failed;
    return local.map((ev) => ({ uri: ev.uri, id: ev.uri.split(":").pop() ?? "", title: ev.title, artists: ev.artists, album: "", albumUri: "", image: "", durationMs: 0, isLocal: false, isEpisode: false }) as Track);
  }, "home.mod.noRecent", "recorded", true),
  defineModule({
    type: "playlist-tracks", category: "library", pattern: "tracks", name: "Playlist Contents", icon: "playlist", size: [6, 4, 3, 2, 12, 10],
    config: [{ key: "uri", label: "cfg.playlist", type: "select", load: async (deps) => (await deps.platform.libraryItems("playlists", 200)).map((x) => ({ value: x.uri, label: x.name })) }, selectField("order", "cfg.order", "cfg.order", "original", "newest", "random"), selectField("view", "cfg.view", "cfg.view", "list", "covers"), ...LIST_FLAGS, limitField(3, 50)],
    defaults: { uri: "", order: "original", view: "list", showRank: false, showDuration: true, limit: 0 }, deps: ["library"],
    render(ctx) {
      const uri = String(ctx.instance.config.uri ?? ""), p = ctx.deps.platform;
      if (!/^spotify:playlist:[A-Za-z0-9]+$/.test(uri)) { replace(ctx.container, emptyBlock(t("home.mod.choosePlaylist"), "playlist")); return; }
      const scope = new Scope("mod:playlist-tracks"), limit = cap(ctx), order = ctx.instance.config.order, dice = new Map<string, number>();
      const run = liveBody(ctx, scope, async () => {
        const c = await p.remote.get(`home-list:${uri}`, 5 * 60_000, () => loadCollection("playlist", uri, p, ""));
        if (!c?.rows.length) return [emptyBlock(t("home.mod.playlistEmpty"), "playlist")];
        const rows = [...c.rows], roll = (u: string) => dice.get(u) ?? dice.set(u, Math.random()).get(u)!; // the draw stays put through refreshes
        if (order === "newest") rows.sort((x, y) => (y.addedAt ?? 0) - (x.addedAt ?? 0));
        else if (order === "random") rows.sort((x, y) => roll(x.uri) - roll(y.uri));
        return [h("button", { className: "oh-btn oh-btn-ghost oh-list-head", type: "button", "data-key": "head", onClick: () => openEntity(ctx, uri) }, `${c.name} · ${tp("home.unit.tracks", c.total)}`), trackList(ctx, rows, limit)];
      }, 5);
      scope.add(p.events.on("library", () => { p.remote.invalidate(`home-list:${uri}`); run(); }));
      return () => scope.dispose();
    },
  }),
  defineModule({
    type: "library-stats", category: "library", pattern: "stats", name: "Library in Numbers", icon: "library", size: [6, 2, 3, 2, 12, 3], deps: ["library"],
    render(ctx) {
      const scope = new Scope("mod:library-stats"), p = ctx.deps.platform;
      const run = liveBody(ctx, scope, async () => {
        const all = (await p.libraryRaw(5000)).map(toLibItem).filter((i): i is LibItem => !!i), n = (k: string) => new Intl.NumberFormat(locale()).format(all.filter((i) => i.type === k).length);
        return [h("div", { className: "oh-stat-grid" }, ...KINDS.map((k) => statTile({ label: t(`cfg.kind.${k}`), value: n(k) })))];
      });
      scope.add(p.events.on("library", run));
      return () => scope.dispose();
    },
  }),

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

  defineModule({
    type: "downloads", category: "library", pattern: "media", name: "Downloads", icon: "download",
    size: [4, 4, 3, 2, 12, 8], config: [limitField(2, 30)], defaults: { limit: 0 }, deps: ["library"],
    render(ctx) {
      const scope = new Scope("mod:downloads"), { client, platform, openDownloads } = ctx.deps;
      const info = h("p", { className: "oh-muted" }), list = h("div", { className: "oh-list" });
      replace(ctx.container, info, list);
      if (!client?.canDownload()) { replace(ctx.container, emptyBlock(t("dl.premium"), "download")); return; }
      const mb = (n: number) => (n >= 1024 ? `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(n / 1024)} GB` : `${Math.round(n)} MB`);
      const load = async () => {
        const [all, space] = await Promise.all([client.downloads().catch(() => null), client.storage().catch(() => null)]);
        if (scope.isDisposed) return;
        const order = { downloading: 0, waiting: 1, yes: 2, no: 3 };
        const shown = (all ?? []).sort((x, y) => order[x.state] - order[y.state]).slice(0, cap(ctx));
        info.textContent = space && shown.length ? `${t("dl.space")}: ${mb(space.downloads)}` : "";
        const state = (u: string) => { const s = client.offline(u); return s === "no" ? t(client.hasFailed(u) ? "dl.failed" : "dl.waiting") : t(`dl.${s}`); };
        morph(list, shown.length ? shown.map((e) => mediaRow({ key: e.uri, title: e.name, subtitle: [state(e.uri), e.by].filter(Boolean).join(" · "), image: e.image, onOpen: () => openEntity(ctx, e.uri) }))
          : [emptyBlock(t(all ? "dl.empty" : "dl.loadFailed"), all ? "download" : "warning", openDownloads && { label: t("dl.title"), onClick: openDownloads })]);
      };
      let queued = false;
      scope.add(client.events.on("downloads", () => { if (queued) return; queued = true; scope.timeout(() => { queued = false; void load(); }, 600); }));
      void load();
      return () => scope.dispose();
    },
  }),
];
