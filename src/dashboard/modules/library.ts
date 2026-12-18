/**
 * Library Dashboard Modules (9):
 * quick-access, pinned-albums, pinned-artists, pinned-playlists, liked-songs,
 * recently-played, recently-added, favorite-collections, custom-shortcuts.
 */
import { h, safeImageUrl } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { icon } from "../../icons/index.ts";
import type { SpotifyEntity } from "../../platform/spotify.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";

function emptyState(text: string): HTMLElement {
  return h("div", { className: "ob-mod-empty" }, text);
}

function renderEntityGrid(ctx: ModuleRenderContext, items: SpotifyEntity[], emptyMsg: string): HTMLElement {
  if (!items.length) return emptyState(emptyMsg);
  return h(
    "div",
    { className: "ob-mod-entity-grid" },
    ...items.map((it) =>
      h(
        "button",
        {
          className: "ob-mod-entity-card",
          type: "button",
          onClick: () => {
            const p = ctx.deps.platform.uriToPath(it.uri);
            if (p) ctx.deps.platform.navigate(p);
            else ctx.deps.platform.play(it.uri);
          },
        },
        it.image
          ? h("img", { className: "ob-mod-entity-img", src: it.image, alt: "" })
          : h("div", { className: "ob-mod-entity-img ob-mod-art-ph" }, icon("playlist", { size: 16 })),
        h(
          "div",
          { className: "ob-mod-row-meta" },
          h("div", { className: "ob-mod-row-title ob-trunc" }, it.name || it.uri),
          it.subtitle ? h("div", { className: "ob-mod-row-sub ob-trunc" }, it.subtitle) : null,
        ),
      ),
    ),
  );
}

function makeLibraryModule(
  type: string,
  name: string,
  description: string,
  iconName: ModuleDefinition["icon"],
  kind: "all" | "playlists" | "albums" | "artists",
  pinnedOnly = false,
): ModuleDefinition {
  return {
    type,
    category: "library",
    name,
    description,
    icon: iconName,
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Items to show", type: "number", min: 2, max: 24, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["library"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-fill" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.libraryItems(kind, Math.max(limit * 2, 16)).then((items) => {
        if (!alive) return;
        const filtered = pinnedOnly ? items.filter((i) => i.pinned) : items;
        const list = (filtered.length ? filtered : pinnedOnly ? [] : items).slice(0, limit);
        root.replaceChildren(
          renderEntityGrid(
            ctx,
            list,
            pinnedOnly ? `No pinned ${kind} found in your Spotify library` : "No library items available",
          ),
        );
      });

      return () => {
        alive = false;
      };
    },
  };
}

export const LIBRARY_MODULES: ModuleDefinition[] = [
  makeLibraryModule("quick-access", "Quick Access", "Fast shortcuts to your pinned and recent playlists, albums, and artists.", "homePage", "all", false),
  makeLibraryModule("pinned-albums", "Pinned Albums", "Albums pinned in your Spotify library.", "album", "albums", true),
  makeLibraryModule("pinned-artists", "Pinned Artists", "Artists pinned in your Spotify library.", "artist", "artists", true),
  makeLibraryModule("pinned-playlists", "Pinned Playlists", "Playlists pinned in your Spotify library.", "playlist", "playlists", true),
  makeLibraryModule("favorite-collections", "Favorite Collections", "Your saved playlists and albums.", "library", "playlists", false),

  {
    type: "liked-songs",
    category: "library",
    name: "Liked Songs",
    description: "Recent tracks from your Liked Songs collection.",
    icon: "favorite",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Tracks to show", type: "number", min: 3, max: 25, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["library"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading Liked Songs…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.likedTracks(limit).then((tracks) => {
        if (!alive) return;
        if (!tracks.length) {
          root.replaceChildren(emptyState("No Liked Songs available from Spotify API"));
          return;
        }
        root.replaceChildren(
          ...tracks.map((tr) => {
            const artUrl = safeImageUrl(tr.image);
            return h(
              "button",
              { className: "ob-mod-row", type: "button", onClick: () => ctx.deps.platform.play(tr.uri) },
              artUrl ? h("img", { className: "ob-mod-art-xs", src: artUrl, alt: "" }) : icon("favorite", { size: 16 }),
              h(
                "div",
                { className: "ob-mod-row-meta" },
                h("div", { className: "ob-mod-row-title ob-trunc" }, tr.title),
                h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.artists.map((a) => a.name).join(", ")),
              ),
            );
          }),
        );
      });

      return () => {
        alive = false;
      };
    },
  },

  {
    type: "recently-played",
    category: "library",
    name: "Recently Played",
    description: "Recently played tracks from Spotify or local Obsidian history.",
    icon: "history",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Tracks to show", type: "number", min: 3, max: 25, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["library", "history"],
    render(ctx) {
      const scope = new Scope("mod:recently-played");
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;

      const load = async () => {
        const limit = Number(ctx.instance.config.limit) || 6;
        const spotifyRecent = await ctx.deps.platform.recentlyPlayed(limit);
        if (!alive) return;
        if (spotifyRecent.length) {
          root.replaceChildren(
            ...spotifyRecent.slice(0, limit).map((tr) =>
              h(
                "button",
                { className: "ob-mod-row", type: "button", onClick: () => ctx.deps.platform.play(tr.uri) },
                safeImageUrl(tr.image) ? h("img", { className: "ob-mod-art-xs", src: safeImageUrl(tr.image)!, alt: "" }) : icon("history", { size: 16 }),
                h(
                  "div",
                  { className: "ob-mod-row-meta" },
                  h("div", { className: "ob-mod-row-title ob-trunc" }, tr.title),
                  h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.artists.map((a) => a.name).join(", ")),
                ),
              ),
            ),
          );
          return;
        }
        // Fallback to local Obsidian history if Spotify API returns empty
        const local = ctx.deps.history.db.supported ? await ctx.deps.history.db.query({ limit }) : [];
        if (!alive) return;
        if (!local.length) {
          root.replaceChildren(emptyState("No recently played tracks yet"));
          return;
        }
        root.replaceChildren(
          ...local.map((ev) =>
            h(
              "button",
              { className: "ob-mod-row", type: "button", onClick: () => ctx.deps.platform.play(ev.uri) },
              icon("history", { size: 16 }),
              h(
                "div",
                { className: "ob-mod-row-meta" },
                h("div", { className: "ob-mod-row-title ob-trunc" }, ev.title),
                h("div", { className: "ob-mod-row-sub ob-trunc" }, ev.artists.map((a) => a.name).join(", ")),
              ),
            ),
          ),
        );
      };

      void load();
      scope.add(ctx.deps.history.events.on("recorded", () => void load()));
      return () => {
        alive = false;
        scope.dispose();
      };
    },
  },

  {
    type: "recently-added",
    category: "library",
    name: "Recently Added",
    description: "Tracks most recently added to your Liked Songs.",
    icon: "add",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Tracks to show", type: "number", min: 3, max: 20, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["library"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.likedTracks(limit).then((tracks) => {
        if (!alive) return;
        if (!tracks.length) {
          root.replaceChildren(emptyState("Recently Added unavailable in this Spotify client"));
          return;
        }
        root.replaceChildren(
          ...tracks.map((tr) =>
            h(
              "button",
              { className: "ob-mod-row", type: "button", onClick: () => ctx.deps.platform.play(tr.uri) },
              icon("add", { size: 16 }),
              h(
                "div",
                { className: "ob-mod-row-meta" },
                h("div", { className: "ob-mod-row-title ob-trunc" }, tr.title),
                h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.artists.map((a) => a.name).join(", ")),
              ),
            ),
          ),
        );
      });
      return () => {
        alive = false;
      };
    },
  },

  {
    type: "custom-shortcuts",
    category: "library",
    name: "Custom URI Shortcuts",
    description: "Pin validated Spotify URIs (playlists, albums, artists, tracks).",
    icon: "openNew",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "uris", label: "Spotify URIs (comma-separated)", type: "uri-list", placeholder: "spotify:playlist:..., spotify:album:..." }],
    defaultConfig: { uris: "" },
    dataDependencies: [],
    render(ctx) {
      const raw = String(ctx.instance.config.uris ?? "");
      const validUris = raw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => /^spotify:(track|album|artist|playlist|show|episode):[A-Za-z0-9]+$/.test(s));

      if (!validUris.length) {
        ctx.container.replaceChildren(emptyState("Configure valid Spotify URIs in module settings"));
        return;
      }
      ctx.container.replaceChildren(
        h(
          "div",
          { className: "ob-mod-list" },
          ...validUris.map((uri) => {
            const [, kind, id] = uri.split(":");
            return h(
              "button",
              {
                className: "ob-mod-row",
                type: "button",
                onClick: () => {
                  const p = ctx.deps.platform.uriToPath(uri);
                  if (p) ctx.deps.platform.navigate(p);
                  else ctx.deps.platform.play(uri);
                },
              },
              icon(kind === "album" ? "album" : kind === "artist" ? "artist" : "playlist", { size: 16 }),
              h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title ob-trunc" }, `${kind}: ${id}`)),
              icon("chevronRight", { size: 16 }),
            );
          }),
        ),
      );
    },
  },
];
