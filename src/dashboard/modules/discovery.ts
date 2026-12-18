/**
 * Discovery Dashboard Modules (7):
 * discover, personalized-mixes, new-releases, native-recommendations,
 * recently-discovered-artists, recently-discovered-tracks, rediscover-favorites.
 */
import { h } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtDuration } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import type { SpotifyEntity } from "../../platform/spotify.ts";
import type { TimeRangePreset } from "../../history/analytics.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";

function emptyState(text: string): HTMLElement {
  return h("div", { className: "ob-mod-empty" }, text);
}

function renderEntities(ctx: ModuleRenderContext, items: SpotifyEntity[], emptyMsg: string): HTMLElement {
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
          : h("div", { className: "ob-mod-entity-img ob-mod-art-ph" }, icon("navigation", { size: 16 })),
        h(
          "div",
          { className: "ob-mod-row-meta" },
          h("div", { className: "ob-mod-row-title ob-trunc" }, it.name),
          it.subtitle ? h("div", { className: "ob-mod-row-sub ob-trunc" }, it.subtitle) : null,
        ),
      ),
    ),
  );
}

export const DISCOVERY_MODULES: ModuleDefinition[] = [
  {
    type: "discover",
    category: "discovery",
    name: "Discover",
    description: "Discover Weekly, Release Radar, and algorithmic playlists in your library.",
    icon: "navigation",
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Items to show", type: "number", min: 2, max: 12, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["discovery", "library"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-fill" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.libraryItems("playlists", 50).then((items) => {
        if (!alive) return;
        const discover = items.filter((i) => /discover|radar|daily mix|daylist|blend|radio/i.test(i.name)).slice(0, limit);
        root.replaceChildren(
          renderEntities(ctx, discover, "No Spotify Discover or Radar playlists found in your library"),
        );
      });
      return () => {
        alive = false;
      };
    },
  },

  {
    type: "personalized-mixes",
    category: "discovery",
    name: "Personalized Mixes",
    description: "Your Spotify Daily Mixes, Daylist, and Made For You playlists.",
    icon: "smartShuffle",
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Mixes to show", type: "number", min: 2, max: 12, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["discovery", "library"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-fill" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.libraryItems("playlists", 50).then((items) => {
        if (!alive) return;
        const mixes = items.filter((i) => /mix|daylist|on repeat|repeat rewind|time capsule/i.test(i.name)).slice(0, limit);
        root.replaceChildren(renderEntities(ctx, mixes, "No personalized mixes found in your library"));
      });
      return () => {
        alive = false;
      };
    },
  },

  {
    type: "new-releases",
    category: "discovery",
    name: "New Releases",
    description: "Latest album releases from Spotify Browse API.",
    icon: "album",
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Releases to show", type: "number", min: 2, max: 16, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["discovery"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-fill" }, emptyState("Loading new releases…"));
      ctx.container.replaceChildren(root);
      let alive = true;
      const limit = Number(ctx.instance.config.limit) || 6;

      ctx.deps.platform.newReleases(limit).then((items) => {
        if (!alive) return;
        root.replaceChildren(renderEntities(ctx, items, "New Releases unavailable from Spotify API"));
      });
      return () => {
        alive = false;
      };
    },
  },

  {
    type: "native-recommendations",
    category: "discovery",
    name: "Native Recommendations",
    description: "Jump to Spotify's native Home recommendations or open Hybrid Home.",
    icon: "home",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["discovery"],
    render(ctx) {
      ctx.container.replaceChildren(
        h(
          "div",
          { className: "ob-mod-native-recs" },
          h("div", { className: "ob-mod-sub" }, "Spotify's personalized home shelves are rendered directly by Spotify in Native or Hybrid Home mode."),
          h(
            "div",
            { className: "ob-mod-chips" },
            h("button", { className: "ob-mod-btn", type: "button", onClick: () => ctx.deps.store.update({ homeMode: "hybrid" }) }, "Switch to Hybrid Home"),
            h("button", { className: "ob-mod-btn", type: "button", onClick: () => ctx.deps.store.update({ homeMode: "native" }) }, "Open Native Home"),
          ),
        ),
      );
    },
  },

  {
    type: "recently-discovered-artists",
    category: "discovery",
    name: "Recently Discovered Artists",
    description: "Artists you listened to for the first time in the selected period.",
    icon: "artist",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [
      { key: "range", label: "Period", type: "select", options: [{ value: "7d", label: "Last 7 days" }, { value: "30d", label: "Last 30 days" }, { value: "90d", label: "Last 90 days" }] },
      { key: "limit", label: "Artists to show", type: "number", min: 3, max: 15, step: 1 },
    ],
    defaultConfig: { range: "30d", limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      const scope = new Scope("mod:disc-artists");
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;

      const load = async () => {
        if (!ctx.deps.store.get().historyEnabled) {
          root.replaceChildren(emptyState("Listening history is paused. Enable it in Settings to track discoveries."));
          return;
        }
        const a = await ctx.deps.history.getAnalytics((ctx.instance.config.range as TimeRangePreset) || "30d");
        if (!alive) return;
        const limit = Number(ctx.instance.config.limit) || 6;
        const list = a.recentlyDiscoveredArtists.slice(0, limit);
        if (!list.length) {
          root.replaceChildren(emptyState("No newly discovered artists in this period"));
          return;
        }
        root.replaceChildren(
          ...list.map((ar, i) =>
            h(
              "button",
              {
                className: "ob-mod-row",
                type: "button",
                onClick: () => {
                  const p = ar.uri ? ctx.deps.platform.uriToPath(ar.uri) : null;
                  if (p) ctx.deps.platform.navigate(p);
                },
              },
              h("span", { className: "ob-mod-idx" }, String(i + 1)),
              h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title ob-trunc" }, ar.name)),
              h("span", { className: "ob-mod-muted" }, fmtDuration(ar.listenedMs)),
            ),
          ),
        );
      };

      void load();
      scope.add(ctx.deps.history.events.on("changed", () => void load()));
      return () => {
        alive = false;
        scope.dispose();
      };
    },
  },

  {
    type: "recently-discovered-tracks",
    category: "discovery",
    name: "Recently Discovered Tracks",
    description: "Tracks you played for the first time in the selected period.",
    icon: "insights",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [
      { key: "range", label: "Period", type: "select", options: [{ value: "7d", label: "Last 7 days" }, { value: "30d", label: "Last 30 days" }, { value: "90d", label: "Last 90 days" }] },
      { key: "limit", label: "Tracks to show", type: "number", min: 3, max: 15, step: 1 },
    ],
    defaultConfig: { range: "30d", limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      const scope = new Scope("mod:disc-tracks");
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;

      const load = async () => {
        if (!ctx.deps.store.get().historyEnabled) {
          root.replaceChildren(emptyState("Listening history is paused. Enable it in Settings to track discoveries."));
          return;
        }
        const a = await ctx.deps.history.getAnalytics((ctx.instance.config.range as TimeRangePreset) || "30d");
        if (!alive) return;
        const limit = Number(ctx.instance.config.limit) || 6;
        const list = a.recentlyDiscoveredTracks.slice(0, limit);
        if (!list.length) {
          root.replaceChildren(emptyState("No newly discovered tracks in this period"));
          return;
        }
        root.replaceChildren(
          ...list.map((tr) =>
            h(
              "button",
              { className: "ob-mod-row", type: "button", onClick: () => tr.uri && ctx.deps.platform.play(tr.uri) },
              h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title ob-trunc" }, tr.name), h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.subtitle)),
              h("span", { className: "ob-mod-muted" }, fmtDuration(tr.listenedMs)),
            ),
          ),
        );
      };

      void load();
      scope.add(ctx.deps.history.events.on("changed", () => void load()));
      return () => {
        alive = false;
        scope.dispose();
      };
    },
  },

  {
    type: "rediscover-favorites",
    category: "discovery",
    name: "Rediscover Forgotten Favorites",
    description: "Frequently played tracks from your local history that you haven't played recently.",
    icon: "refresh",
    defaultSize: { w: 6, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "limit", label: "Tracks to show", type: "number", min: 3, max: 15, step: 1 }],
    defaultConfig: { limit: 6 },
    dataDependencies: ["history"],
    render(ctx) {
      const root = h("div", { className: "ob-mod-list" }, emptyState("Loading…"));
      ctx.container.replaceChildren(root);
      let alive = true;

      const load = async () => {
        if (!ctx.deps.store.get().historyEnabled) {
          root.replaceChildren(emptyState("Listening history is paused."));
          return;
        }
        const a = await ctx.deps.history.getAnalytics("all", { includeComparison: false });
        if (!alive) return;
        const cutoff = Date.now() - 30 * 86_400_000;
        const limit = Number(ctx.instance.config.limit) || 6;
        const forgotten = a.topTracks.filter((t) => t.qualifiedPlays >= 2 && t.lastPlayed < cutoff).slice(0, limit);
        if (!forgotten.length) {
          root.replaceChildren(emptyState("Keep listening — forgotten favorites appear after 30+ days of history"));
          return;
        }
        root.replaceChildren(
          ...forgotten.map((tr) =>
            h(
              "button",
              { className: "ob-mod-row", type: "button", onClick: () => tr.uri && ctx.deps.platform.play(tr.uri) },
              h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title ob-trunc" }, tr.name), h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.subtitle)),
              h("span", { className: "ob-mod-muted" }, `${tr.qualifiedPlays} plays`),
            ),
          ),
        );
      };

      void load();
      return () => {
        alive = false;
      };
    },
  },
];
