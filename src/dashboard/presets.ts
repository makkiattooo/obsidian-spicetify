/**
 * Built-in Obsidian Home Dashboard Presets:
 * Minimal, Productivity, Discovery, Analytics, Classic, Custom.
 */
import { DASHBOARD_LAYOUT_SCHEMA, type DashboardLayout, type DashboardPresetId } from "./types.ts";

export function createPresetLayout(presetId: DashboardPresetId): DashboardLayout {
  const now = Date.now();
  switch (presetId) {
    case "minimal":
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-minimal",
        name: "Obsidian Default",
        presetId: "minimal",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "def-now", type: "now-playing", x: 0, y: 0, w: 5, h: 3, config: {} },
          { id: "def-quick", type: "quick-access", x: 5, y: 0, w: 7, h: 3, config: { limit: 6 } },
          { id: "def-recent", type: "recently-played", x: 0, y: 3, w: 6, h: 3, config: { limit: 6 } },
          { id: "def-today", type: "listening-today", x: 6, y: 3, w: 6, h: 3, config: {} },
          { id: "def-activity", type: "listening-activity", x: 0, y: 6, w: 8, h: 3, config: { range: "7d" } },
          { id: "def-artists", type: "top-artists", x: 8, y: 6, w: 4, h: 3, config: { range: "30d", limit: 5 } },
          { id: "def-tracks", type: "top-tracks", x: 0, y: 9, w: 4, h: 3, config: { range: "30d", limit: 5 } },
          { id: "def-disc", type: "recently-discovered-artists", x: 4, y: 9, w: 4, h: 3, config: { range: "30d", limit: 5 } },
          { id: "def-new", type: "new-releases", x: 8, y: 9, w: 4, h: 3, config: { limit: 4 } },
        ],
      };

    case "productivity":
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-productivity",
        name: "Productivity",
        presetId: "productivity",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "prod-now", type: "now-playing", x: 0, y: 0, w: 5, h: 3, config: {} },
          { id: "prod-focus", type: "focus-session", x: 5, y: 0, w: 4, h: 3, config: {} },
          { id: "prod-clock", type: "clock", x: 9, y: 0, w: 3, h: 3, config: { showSeconds: true, showDate: true } },
          { id: "prod-queue", type: "queue", x: 0, y: 3, w: 7, h: 4, config: { limit: 8 } },
          { id: "prod-today", type: "listening-today", x: 7, y: 3, w: 5, h: 4, config: {} },
        ],
      };

    case "discovery":
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-discovery",
        name: "Discovery",
        presetId: "discovery",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "disc-quick", type: "quick-access", x: 0, y: 0, w: 12, h: 2, config: { limit: 6 } },
          { id: "disc-discover", type: "discover", x: 0, y: 2, w: 6, h: 4, config: { limit: 6 } },
          { id: "disc-new", type: "new-releases", x: 6, y: 2, w: 6, h: 4, config: { limit: 6 } },
          { id: "disc-artists", type: "recently-discovered-artists", x: 0, y: 6, w: 6, h: 3, config: { range: "30d", limit: 6 } },
          { id: "disc-recs", type: "native-recommendations", x: 6, y: 6, w: 6, h: 3, config: { limit: 6 } },
        ],
      };

    case "analytics":
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-analytics",
        name: "Analytics",
        presetId: "analytics",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "ana-overview", type: "listening-overview", x: 0, y: 0, w: 12, h: 2, config: { range: "30d" } },
          { id: "ana-activity", type: "listening-activity", x: 0, y: 2, w: 8, h: 3, config: { range: "30d" } },
          { id: "ana-records", type: "listening-records", x: 8, y: 2, w: 4, h: 3, config: { range: "30d" } },
          { id: "ana-artists", type: "top-artists", x: 0, y: 5, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-tracks", type: "top-tracks", x: 4, y: 5, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-albums", type: "top-albums", x: 8, y: 5, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-heatmap", type: "listening-heatmap", x: 0, y: 9, w: 12, h: 3, config: { range: "90d" } },
        ],
      };

    case "classic":
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-classic",
        name: "Classic",
        presetId: "classic",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "cls-quick", type: "quick-access", x: 0, y: 0, w: 12, h: 2, config: { limit: 6 } },
          { id: "cls-recent", type: "recently-played", x: 0, y: 2, w: 6, h: 4, config: { limit: 8 } },
          { id: "cls-mixes", type: "personalized-mixes", x: 6, y: 2, w: 6, h: 4, config: { limit: 6 } },
          { id: "cls-recs", type: "native-recommendations", x: 0, y: 6, w: 12, h: 3, config: { limit: 8 } },
        ],
      };

    case "custom":
    default:
      return {
        schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
        id: "preset-custom",
        name: "Custom",
        presetId: "custom",
        autoCompact: true,
        columns: 12,
        updatedAt: now,
        modules: [
          { id: "cus-now", type: "now-playing", x: 0, y: 0, w: 5, h: 3, config: {} },
          { id: "cus-quick", type: "quick-access", x: 5, y: 0, w: 7, h: 3, config: { limit: 6 } },
          { id: "cus-recent", type: "recently-played", x: 0, y: 3, w: 6, h: 3, config: { limit: 6 } },
          { id: "cus-today", type: "listening-today", x: 6, y: 3, w: 6, h: 3, config: {} },
        ],
      };
  }
}

export const BUILTIN_DASHBOARD_PRESETS: DashboardPresetId[] = [
  "minimal",
  "productivity",
  "discovery",
  "analytics",
  "classic",
  "custom",
];
