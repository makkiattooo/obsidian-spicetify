/** The list of everything Obsidian can do. Each entry runs the code the interface itself uses; nothing here is a second implementation. */
import { t } from "../i18n/index.ts";
import type { Action, ActionRegistry, ActionValue } from "./actions.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { sceneLabel } from "../settings/cineStudio.ts";
import type { VideoService } from "../playback/video.ts";
import type { LayoutEngine } from "../layout/engine.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import type { FocusMode } from "../playback/focusMode.ts";
import { performMenuAction } from "../components/ui.ts";
import { BUILTIN_PRESETS, CINE_PRESETS, CINE_SCENES, OLD_CINE, switchScene, type CineScene, DOCK_PRESETS, ENUMS, applyProfile, type Config } from "../state/config.ts";
import { ISLAND_MODES, islandMode } from "../state/studio.ts";
import { BUILTIN_DASHBOARD_PRESETS } from "../dashboard/presets.ts";
import type { IconName } from "../icons/map.ts";

export interface Host {
  platform: SpotifyPlatform; store: ConfigStore; video: VideoService; layout: LayoutEngine; timer: SleepTimer; focus: FocusMode;
  workspace: (id: "settings" | "history" | "insights", category?: string) => void;
  workspaceOpen: () => string | null;
  palette: () => void;
  cinematic: { toggle: () => void; isOpen: () => boolean };
  center: (tab?: "now" | "lyrics" | "queue") => void;
  mini: () => void;
  devices: (from?: HTMLElement) => void;
  shufflePreview: () => void;
  playlistIntel: () => void;
  addToPlaylist: (from?: HTMLElement) => void;
  artist: (from?: HTMLElement) => void;
  details: (from?: HTMLElement) => void;
  home: { edit: () => void; preset: (id: string) => void; layout: (id: string) => void; add: (type: string) => void; types: () => string[] };
  open: { account: (from?: HTMLElement) => void; notifications: (from?: HTMLElement) => void; friends: (from?: HTMLElement) => void; downloads: (from?: HTMLElement) => void; studio: () => void; spotify: (section?: string) => void; profiles: (from?: HTMLElement) => void };
  downloadCurrent: () => void;
  canDownloadCurrent: () => boolean;
  privateSession: { get: () => boolean | null; toggle: () => void };
  logout: () => void;
  settingsSections: () => ActionValue[];
  focusSearch: () => void;
}

const themes = (c: Config): ActionValue[] => [...Object.keys(BUILTIN_PRESETS).map((n) => ({ value: n, label: t(`preset_${n}`) })), ...Object.keys(c.customPresets).map((n) => ({ value: n, label: n }))];

export function registerCatalog(reg: ActionRegistry, h: Host): void {
  const { platform: p, store, video, layout } = h;
  const cfg = () => store.get(), up = (x: Partial<Config>) => { store.update(x); };
  const track = () => p.snapshot().track;
  const row = () => document.activeElement?.closest<HTMLElement>(TRACK_ROW) ?? null;
  const onTrack = (name: string, icon: IconName, keys: string): Action => ({ ...a(`track.${name}`, "library", icon, () => { const r = row(); if (r) performMenuAction(`track.${name}`, r); }, { keys: [keys] }), context: "track", available: () => !!row() });
  const go = (uri?: string) => { const path = uri ? p.uriToPath(uri) : null; if (path) p.navigate(path); };
  const vol = (d: number) => p.setVolume(Math.max(0, Math.min(1, p.snapshot().volume + d)));
  const seek = (ms: number) => p.seek(Math.max(0, Math.min(p.duration(), p.progress() + ms)));
  const a = (id: string, category: Action["category"], icon: IconName, run: Action["run"], more: Partial<Action> = {}): Action => ({ id, category, icon, run, label: () => t(`act.${id}`), ...more });

  reg.add(
    a("playback.toggle", "playback", "play", () => p.togglePlay()),
    a("playback.next", "playback", "next", () => p.next()),
    a("playback.prev", "playback", "prev", () => p.prev()),
    a("playback.shuffle", "playback", "shuffle", () => p.toggleShuffle(), { on: () => p.snapshot().shuffle }),
    a("playback.repeat", "playback", "repeat", () => p.cycleRepeat(), { on: () => p.snapshot().repeat > 0 }),
    a("playback.like", "playback", "favorite", () => p.toggleHeart(), { available: () => p.snapshot().heart !== null, on: () => !!p.snapshot().heart }),
    a("playback.mute", "playback", "mute", () => p.toggleMute()),
    a("playback.volumeUp", "playback", "volume", () => vol(0.05)),
    a("playback.volumeDown", "playback", "volumeLow", () => vol(-0.05)),
    a("playback.volume", "playback", "volume", (v) => p.setVolume(Number(v) / 100), { number: { min: 0, max: 100, step: 5, unit: "%", def: 50 } }),
    a("playback.seekBack", "playback", "rewind", () => seek(-15_000)),
    a("playback.seekForward", "playback", "ahead", () => seek(15_000)),
    a("playback.seek", "playback", "ahead", (v) => seek(Number(v) * 1000), { number: { min: -300, max: 300, step: 5, unit: " s", def: 10 } }),
    a("playback.restart", "playback", "undo", () => p.seek(0)),
    a("playback.radio", "playback", "radio", () => { const x = track(); if (x) p.play(`spotify:station:track:${x.id}`); }, { available: () => !!track() && !track()!.isLocal && !track()!.isEpisode }),
    a("shuffle.preview", "playback", "smartShuffle", () => h.shufflePreview(), { keys: ["Alt+S"] }),
    a("shuffle.mode", "playback", "smartShuffle", (v) => up({ shuffleMode: v as Config["shuffleMode"] }), { values: () => ENUMS.shuffleMode.map((m) => ({ value: m, label: t(`shuffle_mode_${m}`) })), on: (v) => cfg().shuffleMode === v }),
    a("sleep.set", "playback", "timer", (v) => { if (v === "off") h.timer.cancel(); else if (v === "track") h.timer.startEndOfTrack(); else h.timer.startMinutes(Number(v)); }, { values: () => [...["15", "30", "45", "60", "90"].map((m) => ({ value: m, label: `${m} min` })), { value: "track", label: t("sleep_end_track") }, { value: "off", label: t("act.off") }] }),

    a("player.add", "player", "add", (_, f) => h.addToPlaylist(f), { available: () => !!track() }),
    a("player.details", "player", "info", (_, f) => h.details(f), { available: () => !!track() }),
    a("player.lyrics", "player", "lyrics", () => h.center("lyrics")),
    a("player.queue", "player", "queue", () => h.center("queue")),
    a("player.mini", "player", "mini", () => h.mini()),
    a("player.connect", "player", "connect", (_, f) => h.devices(f)),
    a("player.share", "player", "share", () => { const u = track()?.uri.split(":"); if (u) navigator.clipboard.writeText(`https://open.spotify.com/${u[1]}/${u[2]}`).then(() => p.notify(t("menu.copied")), () => p.notify(t("menu.copyFailed"), true)); }, { available: () => !!track() && !track()!.isLocal }),
    a("player.album", "player", "album", () => go(track()?.albumUri), { available: () => !!track()?.albumUri }),
    a("player.artist", "player", "artist", (_, f) => h.artist(f), { available: () => !!track()?.artists.some((x) => x.uri) }),
    onTrack("playlists", "add", "P"),
    onTrack("like", "favorite", "L"),
    onTrack("queue", "queue", "Q"),
    onTrack("radio", "radio", "R"),
    onTrack("album", "album", "A"),
    onTrack("artist", "artist", "Alt+A"),
    onTrack("share", "share", "S"),
    onTrack("remove", "delete", "Delete"),
    a("dock.preset", "player", "dock", (v) => up({ ...(DOCK_PRESETS[v] ?? cfg().dockCustomPresets[v]) }), { values: () => [...Object.keys(DOCK_PRESETS).map((n) => ({ value: n, label: t(`dock.preset.${n}`) })), ...Object.keys(cfg().dockCustomPresets).map((n) => ({ value: n, label: n }))] }),
    a("dock.toggle", "player", "dock", () => up({ dockEnabled: !cfg().dockEnabled }), { on: () => cfg().dockEnabled }),

    a("nav.back", "navigation", "back", () => p.back()),
    a("nav.forward", "navigation", "forward", () => p.forward()),
    a("nav.home", "navigation", "home", () => p.navigate("/")),
    a("nav.search", "search", "search", () => p.navigate("/search")),
    a("nav.searchField", "search", "search", () => h.focusSearch()),
    a("nav.liked", "library", "favorite", () => p.navigate("/collection/tracks")),
    a("nav.local", "library", "storage", () => p.navigate("/collection/local-files")),
    a("nav.queue", "navigation", "queue", () => p.navigate("/queue")),
    a("nav.profile", "account", "person", () => { const u = p.accountIdentifier(); if (u) p.navigate(`/user/${encodeURIComponent(u)}`); }),
    a("nav.marketplace", "navigation", "store", () => p.navigate("/marketplace")),
    a("palette.toggle", "search", "palette", () => h.palette(), { keys: ["Ctrl+K"], inFields: true }),

    a("layout.left", "layout", "leftClose", () => layout.cycleLeft()),
    a("layout.right", "layout", "rightClose", () => layout.toggleRight()),
    a("panel.show", "layout", "center", () => h.center(), { keys: ["Alt+P"] }),
    a("layout.swap", "layout", "swap", () => layout.swapSidebars()),
    a("layout.reset", "layout", "reset", () => { layout.resetLayout(); p.notify(t("layout_reset_done")); }),
    a("layout.islands", "layout", "layers", (v) => up({ islands: { ...cfg().islands, ...ISLAND_MODES[v] } }), { values: () => Object.keys(ISLAND_MODES).map((m) => ({ value: m, label: t(`isl.mode.${m}`) })), on: (v) => islandMode(cfg().islands) === v }),
    a("focus.toggle", "layout", "focus", () => { h.focus.toggle(); }, { keys: ["Alt+F"], on: () => h.focus.isActive }),
    a("library.search", "library", "search", () => { const f = document.querySelector<HTMLInputElement>(".ob-lib input"); f?.focus(); f?.select(); }, { available: () => !!document.querySelector(".ob-lib input") }),

    a("home.edit", "home", "edit", () => h.home.edit()),
    a("home.header", "home", "homePage", () => up({ dashboardHeader: { ...cfg().dashboardHeader, hidden: !cfg().dashboardHeader.hidden } }), { on: () => !cfg().dashboardHeader.hidden }),
    a("home.preset", "home", "homePage", (v) => h.home.preset(v), { values: () => BUILTIN_DASHBOARD_PRESETS.filter((id) => id !== "custom").map((id) => ({ value: id, label: t(`home.preset.${id}`) })) }),
    a("home.layout", "home", "homePage", (v) => h.home.layout(v), { values: () => Object.values(cfg().dashboardLayouts).filter((l) => !l.id.startsWith("preset-")).map((l) => ({ value: l.id, label: l.name })) }),
    a("home.add", "home", "add", (v) => h.home.add(v), { values: () => h.home.types().map((x) => ({ value: x, label: t(`mod.${x}`) })) }),

    a("open.insights", "insights", "insights", () => h.workspace("insights"), { keys: ["Alt+I"], on: () => h.workspaceOpen() === "insights" }),
    a("open.history", "insights", "history", () => h.workspace("history"), { keys: ["Alt+H"], on: () => h.workspaceOpen() === "history" }),
    a("insights.playlist", "insights", "playlist", () => h.playlistIntel()),

    a("video.toggle", "video", "video", () => void video.toggle(), { available: () => { const s = video.get(); return s.canVideo || s.canAudio; }, on: () => video.get().playing }),
    a("video.cinematic", "video", "cinematic", () => { if (video.get().canVideo) void video.to("video"); if (cfg().cine.scene !== "video") up(switchScene(cfg(), "video")); if (!h.cinematic.isOpen()) h.cinematic.toggle(); }, { available: () => { const s = video.get(); return s.canVideo || s.playing; } }),
    a("video.fit", "video", "fullscreen", () => up({ video: { ...cfg().video, fit: cfg().video.fit === "contain" ? "cover" : "contain" } }), { on: () => cfg().video.fit === "cover" }),
    a("cinematic.toggle", "cinematic", "cinematic", () => h.cinematic.toggle(), { keys: ["Alt+L"], on: () => h.cinematic.isOpen() }),
    a("cinematic.preset", "cinematic", "cinematic", (v) => { const own = cfg().cineCustomPresets[v], to = OLD_CINE[v] ?? v; if (own) up({ cine: { ...own } }); else if (CINE_PRESETS[to]) up(switchScene(cfg(), to as CineScene)); }, { values: () => [...CINE_SCENES.map((n) => ({ value: n as string, label: sceneLabel(n) })), ...Object.keys(cfg().cineCustomPresets).map((n) => ({ value: n, label: n }))] }),

    a("theme.set", "appearance", "presets", (v) => up({ preset: v, appearanceMode: "manual" }), { values: () => themes(cfg()), on: (v) => cfg().preset === v }),
    a("theme.next", "appearance", "presets", () => { const l = themes(cfg()).map((x) => x.value); up({ preset: l[(l.indexOf(cfg().preset) + 1) % l.length], appearanceMode: "manual" }); }),
    a("theme.studio", "appearance", "colors", () => h.open.studio()),
    a("performance.mode", "appearance", "performance", (v) => up({ performanceMode: v as Config["performanceMode"] }), { values: () => ENUMS.performanceMode.map((m) => ({ value: m, label: t(`opt_perf_${m}`) })), on: (v) => cfg().performanceMode === v }),
    a("profile.apply", "settings", "profiles", (v) => { const x = cfg().uiProfiles[v]; if (x) { store.update(applyProfile(cfg(), x)); p.notify(t("prof.applied", { name: v })); } }, { values: () => Object.keys(cfg().uiProfiles).map((n) => ({ value: n, label: n })) }),
    a("profile.menu", "settings", "profiles", (_, f) => h.open.profiles(f)),

    a("open.settings", "settings", "settings", () => h.workspace("settings"), { keys: ["Alt+O"], on: () => h.workspaceOpen() === "settings" }),
    a("settings.section", "settings", "settings", (v) => h.workspace("settings", v), { values: h.settingsSections }),
    a("open.spotifySettings", "settings", "tune", () => h.open.spotify()),
    a("downloads.open", "downloads", "download", (_, f) => h.open.downloads(f)),
    a("downloads.current", "downloads", "offline", () => h.downloadCurrent(), { available: h.canDownloadCurrent }),
    a("account.menu", "account", "account", (_, f) => h.open.account(f)),
    a("account.notifications", "account", "bell", (_, f) => h.open.notifications(f)),
    a("account.friends", "account", "friends", (_, f) => h.open.friends(f)),
    a("account.private", "account", "privacy", () => h.privateSession.toggle(), { available: () => h.privateSession.get() !== null, on: () => !!h.privateSession.get() }),
    a("account.logout", "account", "logout", () => h.logout()),
  );
  const macros = () => { reg.remove("macro."); reg.add(...cfg().macros.map((m): Action => ({ id: `macro.${m.id}`, label: () => m.name, category: "macros", icon: "sparkle", run: () => reg.sequence(m.steps) }))); };
  macros();
  store.events.on("change", ({ keys }) => { if (keys.includes("macros")) macros(); });
}

/** A row that stands for a track and has a context menu. */
export const TRACK_ROW = ".ob-tl [data-i], .ob-queue-row";

/** Actions behind the player's modules and the buttons of the top bar. */
export const MODULE_ACTION: Record<string, string> = {
  like: "playback.like", add: "player.add", details: "player.details", shuffle: "playback.shuffle", prev: "playback.prev", next: "playback.next", repeat: "playback.repeat", back15: "playback.seekBack", fwd15: "playback.seekForward",
  lyrics: "player.lyrics", queue: "player.queue", video: "video.toggle", cinematic: "cinematic.toggle", mini: "player.mini", connect: "player.connect", focus: "focus.toggle", download: "downloads.current", radio: "playback.radio", share: "player.share",
};
export const TOPBAR_ACTION: Record<string, string> = {
  back: "nav.back", forward: "nav.forward", home: "nav.home", browse: "nav.search", marketplace: "nav.marketplace", library: "layout.left", panel: "layout.right", palette: "palette.toggle", insights: "open.insights", history: "open.history",
  downloads: "downloads.open", cinematic: "cinematic.toggle", profiles: "profile.menu", theme: "theme.studio", settings: "open.settings", notifications: "account.notifications", friends: "account.friends", account: "account.menu",
};
