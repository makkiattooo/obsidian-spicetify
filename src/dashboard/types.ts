/**
 * Obsidian Home — Modular Dashboard Engine types.
 */
import type { VideoService } from "../playback/video.ts";
import type { ClientServices } from "../platform/client.ts";
import type { Disposer } from "../core/lifecycle.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { HistoryService } from "../history/service.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import type { FocusMode } from "../playback/focusMode.ts";
import type { IconName } from "../icons/map.ts";

export const DASHBOARD_LAYOUT_SCHEMA = 1;

export type HomeMode = "obsidian" | "native" | "hybrid";
export type DashboardPresetId = "minimal" | "productivity" | "discovery" | "analytics" | "classic" | "custom";
export type ModuleCategory = "playback" | "library" | "discovery" | "utility" | "analytics";
export type DataDependency = "playback" | "queue" | "lyrics" | "history" | "library" | "discovery" | "connect" | "clock";

export interface ModuleConfigField {
  key: string;
  label: string;
  type: "boolean" | "number" | "select" | "multi" | "text" | "uri-list";
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  /** Choices only Spotify knows (names are shown as they are). */
  load?: (deps: DashboardRuntimeDeps) => Promise<{ value: string; label: string }[]>;
  placeholder?: string;
  /** Offered by every module: title and appearance. */
  common?: boolean;
  /** Shown only while it changes something. */
  when?: (config: Record<string, unknown>) => boolean;
}

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ModuleInstance extends GridRect {
  id: string;
  type: string;
  hidden?: boolean;
  locked?: boolean;
  config: Record<string, unknown>;
}

export interface DashboardLayout {
  schemaVersion: number;
  id: string;
  name: string;
  presetId?: DashboardPresetId;
  locked?: boolean;
  autoCompact?: boolean;
  columns: number;
  modules: ModuleInstance[];
  updatedAt: number;
}

export interface DashboardHeaderConfig {
  showGreeting: boolean;
  showClock: boolean;
  showDate: boolean;
  showTitle: boolean;
  titleText: string;
  showLayoutSelector: boolean;
  showEditButton: boolean;
  showAddButton: boolean;
  showResetButton: boolean;
  /** No greeting row at all; editing and Insights stay in a small toolbar. */
  hidden: boolean;
  showName: boolean;
  showMessage: boolean;
  showStreak: boolean;
  size: "s" | "m" | "l";
  align: "left" | "center" | "right";
  compact: boolean;
}

export interface DashboardRuntimeDeps {
  platform: SpotifyPlatform;
  store: ConfigStore;
  history: HistoryService;
  timer: SleepTimer;
  focus: FocusMode;
  openInsights: () => void;
  openCinematic: () => void;
  openSettings: (cat?: string) => void;
  video?: VideoService;
  client?: ClientServices;
  openDownloads?: () => void;
}

export interface ModuleRenderContext {
  container: HTMLElement;
  instance: ModuleInstance;
  deps: DashboardRuntimeDeps;
  isEditing: boolean;
  onConfigChange: (patch: Record<string, unknown>) => void;
  /** Reports a completed data refresh (duration in ms) to the developer inspector. */
  touch?: (durationMs: number) => void;
}

export interface ModuleDefinition {
  type: string;
  /** Presentation pattern (drives picker previews and responsive behavior). */
  pattern?: string;
  category: ModuleCategory;
  name: string;
  description: string;
  nameKey?: string;
  descKey?: string;
  icon: IconName;
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  maxSize: { w: number; h: number };
  sizeVariants?: string[];
  configSchema: ModuleConfigField[];
  defaultConfig: Record<string, unknown>;
  dataDependencies: DataDependency[];
  render: (ctx: ModuleRenderContext) => Disposer | void;
}
