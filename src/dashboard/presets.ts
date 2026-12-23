/**
 * Built-in Obsidian Home Dashboard Presets:
 * Minimal, Productivity, Discovery, Analytics, Classic, Custom.
 */
import { DASHBOARD_LAYOUT_SCHEMA, type DashboardLayout, type DashboardPresetId } from "./types.ts";

/** Geometry of the 6.1.0-beta.1 default. A stored copy that still matches it was never customized and is upgraded to the new default. */
export const LEGACY_MINIMAL_SIGNATURE = "def-now:0,0,5,3|def-quick:5,0,7,3|def-recent:0,3,6,3|def-today:6,3,6,3|def-activity:0,6,8,3|def-artists:8,6,4,3|def-tracks:0,9,4,3|def-disc:4,9,4,3|def-new:8,9,4,3";

export function layoutSignature(l: DashboardLayout): string {
  return l.modules.map((m) => `${m.id}:${m.x},${m.y},${m.w},${m.h}`).join("|");
}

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
          { id: "def-now", type: "now-playing", x: 0, y: 0, w: 7, h: 4, config: {} },
          { id: "def-quick", type: "quick-access", x: 7, y: 0, w: 5, h: 4, config: { limit: 0 } },
          { id: "def-overview", type: "listening-overview", x: 0, y: 4, w: 12, h: 3, config: { range: "7d" } },
          { id: "def-recent", type: "recently-played", x: 0, y: 7, w: 6, h: 5, config: { limit: 6 } },
          { id: "def-artists", type: "top-artists", x: 6, y: 7, w: 6, h: 5, config: { range: "30d", limit: 5 } },
          { id: "def-activity", type: "listening-activity", x: 0, y: 12, w: 8, h: 4, config: { range: "30d" } },
          { id: "def-tracks", type: "top-tracks", x: 8, y: 12, w: 4, h: 4, config: { range: "30d", limit: 4 } },
          { id: "def-new", type: "new-releases", x: 0, y: 16, w: 6, h: 4, config: { limit: 6 } },
          { id: "def-disc", type: "recently-discovered-artists", x: 6, y: 16, w: 6, h: 4, config: { range: "30d", limit: 5 } },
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
          { id: "prod-now", type: "now-playing", x: 0, y: 0, w: 7, h: 4, config: {} },
          { id: "prod-focus", type: "focus-session", x: 7, y: 0, w: 5, h: 2, config: {} },
          { id: "prod-clock", type: "clock", x: 7, y: 2, w: 5, h: 2, config: { showSeconds: true, showDate: true } },
          { id: "prod-queue", type: "queue", x: 0, y: 4, w: 7, h: 4, config: { limit: 8 } },
          { id: "prod-today", type: "listening-today", x: 7, y: 4, w: 5, h: 4, config: {} },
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
          { id: "disc-quick", type: "quick-access", x: 0, y: 0, w: 12, h: 3, config: { limit: 6 } },
          { id: "disc-discover", type: "discover", x: 0, y: 3, w: 6, h: 4, config: { limit: 6 } },
          { id: "disc-new", type: "new-releases", x: 6, y: 3, w: 6, h: 4, config: { limit: 6 } },
          { id: "disc-artists", type: "recently-discovered-artists", x: 0, y: 7, w: 6, h: 4, config: { range: "30d", limit: 6 } },
          { id: "disc-recs", type: "native-recommendations", x: 6, y: 7, w: 6, h: 4, config: { limit: 6 } },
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
          { id: "ana-overview", type: "listening-overview", x: 0, y: 0, w: 12, h: 3, config: { range: "30d" } },
          { id: "ana-activity", type: "listening-activity", x: 0, y: 3, w: 8, h: 4, config: { range: "30d" } },
          { id: "ana-records", type: "listening-records", x: 8, y: 3, w: 4, h: 4, config: { range: "30d" } },
          { id: "ana-artists", type: "top-artists", x: 0, y: 7, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-tracks", type: "top-tracks", x: 4, y: 7, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-albums", type: "top-albums", x: 8, y: 7, w: 4, h: 4, config: { range: "30d", limit: 6 } },
          { id: "ana-heatmap", type: "listening-heatmap", x: 0, y: 11, w: 12, h: 3, config: { range: "90d" } },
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
          { id: "cls-quick", type: "quick-access", x: 0, y: 0, w: 12, h: 3, config: { limit: 6 } },
          { id: "cls-recent", type: "recently-played", x: 0, y: 3, w: 6, h: 5, config: { limit: 8 } },
          { id: "cls-mixes", type: "personalized-mixes", x: 6, y: 3, w: 6, h: 5, config: { limit: 6 } },
          { id: "cls-recs", type: "native-recommendations", x: 0, y: 8, w: 12, h: 3, config: { limit: 8 } },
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
          { id: "cus-now", type: "now-playing", x: 0, y: 0, w: 7, h: 4, config: {} },
          { id: "cus-quick", type: "quick-access", x: 7, y: 0, w: 5, h: 4, config: { limit: 0 } },
          { id: "cus-recent", type: "recently-played", x: 0, y: 4, w: 6, h: 5, config: { limit: 6 } },
          { id: "cus-activity", type: "listening-activity", x: 6, y: 4, w: 6, h: 5, config: { range: "7d" } },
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
