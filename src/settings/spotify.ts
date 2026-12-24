/**
 * Spotify's own preferences inside Obsidian's settings. Every control reads the client's real value and writes through the client's own
 * setting object; what this version of Spotify does not offer is not shown. Nothing is changed unless the user moves a control.
 */
import { h, replace } from "../core/dom.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, Segmented, Select, Slider, Switch, confirmDialog } from "../components/ui.ts";
import type { ClientServices } from "../platform/client.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";

export interface SpotifyDeps { client: ClientServices; platform: SpotifyPlatform; openDownloads: () => void }
type Kind = { kind: "switch"; invert?: boolean } | { kind: "select"; options: (d: SpotifyDeps, max: number) => [string, string][]; num?: boolean } | { kind: "slider"; min: number; max: number; step: number; unit: string; scale?: number };
interface Item { cat: string; id: string; path: string; ui: Kind; restart?: boolean; hint?: boolean; needs?: string }

const S = (): any => (globalThis as any).Spicetify?.Platform?.SettingsAPI;
const at = (path: string): any => path.split(".").reduce((o, k) => o?.[k], S());
export const hasSetting = (path: string): boolean => { const e = at(path); return typeof e?.getValue === "function" && typeof e?.setValue === "function"; };

const quality = (from: number) => (_: SpotifyDeps, max: number): [string, string][] => [[...(from === 0 ? [0] : []), 1, 2, 3, 4, 5].filter((n) => n <= 4 || max >= 5)].flat().map((n) => [String(n), t(`spq.${n}`)]);
const LANGS = ["en", "en-GB", "pl", "de", "fr", "es", "es-419", "it", "pt-BR", "pt-PT", "nl", "sv", "da", "nb", "fi", "cs", "sk", "hu", "ro", "uk", "ru", "tr", "el", "ja", "ko", "zh-CN", "zh-TW", "ar", "he", "hi", "id", "vi", "th"];
const langs = (): [string, string][] => LANGS.map((l) => { let n = l; try { n = new Intl.DisplayNames([l], { type: "language" }).of(l) ?? l; } catch { /* unknown to this engine */ } return [l, n.charAt(0).toUpperCase() + n.slice(1)]; });

export const SPOTIFY_ITEMS: Item[] = [
  { cat: "spAudio", id: "streaming", path: "quality.streamingQuality", ui: { kind: "select", options: quality(0), num: true }, hint: true },
  { cat: "spAudio", id: "download", path: "quality.downloadAudioQuality", ui: { kind: "select", options: quality(1), num: true }, hint: true },
  { cat: "spAudio", id: "autoAdjust", path: "quality.autoAdjustQuality", ui: { kind: "switch" }, hint: true },
  { cat: "spAudio", id: "normalize", path: "quality.normalizeVolume", ui: { kind: "switch" }, hint: true },
  { cat: "spAudio", id: "level", path: "quality.volumeLevel", needs: "quality.normalizeVolume", ui: { kind: "select", num: true, options: () => [["0", t("spv.quiet")], ["1", t("spv.normal")], ["2", t("spv.loud")]] }, hint: true },
  { cat: "spAudio", id: "mono", path: "playback.monoAudio", ui: { kind: "switch" }, hint: true },
  { cat: "spAudio", id: "podcastLevel", path: "playback.loudnessBalancePodcasts", ui: { kind: "switch" } },
  { cat: "spPlayback", id: "autoplay", path: "autoPlay", ui: { kind: "switch" }, hint: true },
  { cat: "spPlayback", id: "crossfade", path: "playback.audioCrossfade", ui: { kind: "switch" } },
  { cat: "spPlayback", id: "crossfadeMs", path: "playback.audioCrossfadeMs", needs: "playback.audioCrossfade", ui: { kind: "slider", min: 0, max: 12, step: 1, unit: "s", scale: 1000 } },
  { cat: "spPlayback", id: "gapless", path: "playback.gapless", ui: { kind: "switch" } },
  { cat: "spPlayback", id: "automix", path: "playback.autoMix", ui: { kind: "switch" }, hint: true },
  { cat: "spPlayback", id: "smartShuffle", path: "playback.smartShuffle", ui: { kind: "switch" }, hint: true },
  { cat: "spPlayback", id: "shuffle", path: "shuffle.shuffleAlgorithm", ui: { kind: "select", options: () => [["FRESH", t("spv.fresh")], ["RANDOM", t("spv.random")]] }, hint: true },
  { cat: "spPlayback", id: "explicit", path: "contentPreferences.allowExplicitContent", ui: { kind: "switch" } },
  { cat: "spSocial", id: "private", path: "social.privateSession", ui: { kind: "switch" }, hint: true },
  { cat: "spSocial", id: "activity", path: "social.shareListeningActivity", ui: { kind: "switch" }, hint: true },
  { cat: "spSocial", id: "activityChats", path: "social.shareListeningActivityInChats", ui: { kind: "switch" } },
  { cat: "spSocial", id: "topArtists", path: "social.showMyTopArtists", ui: { kind: "switch" } },
  { cat: "spSocial", id: "publicPlaylists", path: "social.autoPublishPlaylist", ui: { kind: "switch" }, hint: true },
  { cat: "spSocial", id: "newPlaylists", path: "social.listPrivateByDefault", ui: { kind: "switch" } },
  { cat: "spApp", id: "language", path: "language", ui: { kind: "select", options: langs }, restart: true },
  { cat: "spApp", id: "autostart", path: "startupBehaviour.autoStartMode", ui: { kind: "select", options: () => [["off", t("spv.off")], ["minimized", t("spv.minimized")], ["normal", t("spv.on")]] } },
  { cat: "spApp", id: "tray", path: "startupBehaviour.closeToTray", ui: { kind: "switch" } },
  { cat: "spApp", id: "songNotice", path: "display.nativeNotificationOnPlayerTransition", ui: { kind: "switch" } },
  { cat: "spApp", id: "mediaOverlay", path: "display.nativeOverlayOnMediaKeys", ui: { kind: "switch" } },
  { cat: "spApp", id: "releases", path: "display.newReleasesAnnoucements", ui: { kind: "switch" } },
  { cat: "spApp", id: "miniplayer", path: "display.miniplayerAutoOpen", ui: { kind: "switch" } },
  { cat: "spApp", id: "hardware", path: "hardwareAcceleration", ui: { kind: "switch" }, restart: true },
];
export const spotifyRows = (d: SpotifyDeps) => SPOTIFY_ITEMS.filter((i) => hasSetting(i.path)).map((i) => ({ cat: i.cat, label: t(`sp.${i.id}`), desc: [i.hint ? t(`sp.${i.id}_desc`) : "", i.restart ? t("sp.restart") : ""].filter(Boolean).join(" "), render: () => control(d, i) }));

function control(d: SpotifyDeps, i: Item): HTMLElement {
  const box = h("div", { class: "ob-sp-ctl", "aria-busy": "true" }, h("span", { class: "ob-sk", style: "width:44px;height:22px" }));
  const label = t(`sp.${i.id}`), entry = at(i.path);
  let value: unknown, max = 4;
  const paint = () => {
    const off = !!i.needs && needs === false, u = i.ui;
    let c: HTMLElement;
    if (u.kind === "switch") c = Switch(value === true, label, (v) => void write(v));
    else if (u.kind === "slider") { let timer: ReturnType<typeof setTimeout>; c = Slider(Number(value) / (u.scale ?? 1), u.min, u.max, u.step, u.unit, label, (v) => { clearTimeout(timer); timer = setTimeout(() => void write(v * (u.scale ?? 1)), 350); }); }
    else {
      const all = u.options(d, max), cur = String(value), opts = all.some(([v]) => v === cur) ? all : [...all, [cur, cur] as [string, string]];
      c = opts.length <= 3 ? Segmented(cur, opts, (v) => void write(u.num ? Number(v) : v)) : Select(cur, opts, label, (v) => void write(u.num ? Number(v) : v));
    }
    box.toggleAttribute("inert", off);
    box.classList.toggle("is-off", off);
    box.removeAttribute("aria-busy");
    replace(box, c);
  };
  let needs: boolean | null = null;
  /** The value is read back: what is shown is what Spotify kept. */
  const write = async (v: unknown) => {
    const before = value;
    try {
      await entry.setValue(v);
      const now = await settle(entry, v);
      value = now;
      if (now !== v) d.platform.notify(t("sp.refused"), true);
      else if (i.restart) d.platform.notify(t("sp.restart"));
      document.dispatchEvent(new CustomEvent("ob-sp-setting", { detail: i.path }));
      if (now !== v) paint();
    } catch (e) {
      console.warn("[Obsidian] Spotify setting refused", i.path, e);
      value = before;
      paint();
      d.platform.notify(t("sp.refused"), true);
    }
  };
  const read = async () => {
    try {
      value = await entry.getValue();
      if (i.needs) needs = (await at(i.needs).getValue()) === true;
      if (i.cat === "spAudio" && i.ui.kind === "select") max = Number(await S().quality.maxSupportedQuality?.getValue?.()) >= 3 ? 5 : 4;
      paint();
    } catch { replace(box, h("span", { class: "ob-muted" }, t("sp.unavailable"))); }
  };
  // one listener per open page: it goes when the control is no longer in the document
  const onOther = (e: Event) => { if (!box.isConnected) { document.removeEventListener("ob-sp-setting", onOther); return; } if ((e as CustomEvent).detail === i.needs) void read(); };
  if (i.needs) document.addEventListener("ob-sp-setting", onOther);
  void read();
  return box;
}
async function settle(entry: any, want: unknown): Promise<unknown> {
  let v = await entry.getValue();
  for (let n = 0; v !== want && n < 8; n++) { await new Promise((r) => setTimeout(r, 120)); v = await entry.getValue(); }
  return v;
}

/** Parts that are more than one value: storage, local files, account links. */
export function spotifyExtras(d: SpotifyDeps, group: string, out: HTMLElement): void {
  const P = (globalThis as any).Spicetify?.Platform, line = (label: string, desc: string, ...ctl: (HTMLElement | null)[]) => h("div", { class: "ob-setting-row" }, h("div", { class: "ob-setting-info" }, h("span", { class: "ob-setting-label" }, label), desc ? h("span", { class: "ob-setting-desc" }, desc) : null), h("div", { class: "ob-inline" }, ...ctl));
  const mb = (n: number) => (n >= 1024 ? `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(n / 1024)} GB` : `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(n)} MB`);
  if (group === "spStorage") {
    const use = h("div");
    const paint = () => void d.client.storage().then((s) => replace(use, s ? line(t("sp.cache"), t("sp.cache_desc", { cache: mb(Math.max(0, s.used - s.downloads)), downloads: mb(s.downloads) }), Button(t("sp.clearCache"), () => void confirmDialog(t("sp.clearCache"), t("sp.clearCacheAsk"), true).then(async (ok) => { if (!ok) return; try { await d.client.clearCache(); d.platform.notify(t("sp.cleared")); } catch { d.platform.notify(t("sp.refused"), true); } paint(); }))) : null));
    paint();
    out.append(line(t("dl.title"), t("sp.downloads_desc"), Button(t("dl.open"), d.openDownloads, { iconName: "offline" })), use);
    if (hasSetting("storage.storageLocation")) { const where = h("code", { class: "ob-sp-path" }, "…"); void at("storage.storageLocation").getValue().then((v: string) => { where.textContent = v; where.title = v; }); out.append(line(t("sp.location"), t("sp.location_desc"), where, Button(t("sp.native"), () => d.platform.navigate("/preferences")))); }
    const F = P?.LocalFilesAPI;
    if (typeof F?.getIsEnabled === "function") {
      const box = h("div");
      const show = async () => {
        const on = !!(await F.getIsEnabled()), src = on ? ((await F.getSources().catch(() => null)) ?? []) : [];
        replace(box, line(t("sp.local"), t("sp.local_desc"), Switch(on, t("sp.local"), (v) => void Promise.resolve(F.setIsEnabled(v)).then(() => show(), () => d.platform.notify(t("sp.refused"), true)))),
          ...src.map((x: any) => line(String(x?.name ?? x?.path ?? x?.uri ?? ""), String(x?.path ?? ""), x?.path && !x.isDefault ? Button(t("remove"), () => void Promise.resolve(F.removeFolder(x.path)).then(show, () => d.platform.notify(t("sp.refused"), true))) : null)),
          on ? Button(t("sp.addFolder"), () => void Promise.resolve(F.browseForFolder()).then((p: any) => (p ? F.addFolder(typeof p === "string" ? p : p.path) : null)).then(show, () => d.platform.notify(t("sp.refused"), true)), { iconName: "add" }) : null);
      };
      out.append(box);
      void show().catch(() => box.remove());
    }
  }
  if (group === "spAccount") {
    const web = (id: string, url: string) => line(t(`acc.${id}`), "", Button(t("acc.browser"), () => { window.open(url); }, { iconName: "openNew" }));
    const who = h("div");
    void d.client.me().then((m) => replace(who, line(m.name || m.id, t(m.product === "premium" ? "acc.premium" : "acc.free"), Button(t("acc.profile"), () => d.platform.navigate(`/user/${encodeURIComponent(m.id)}`)))), () => undefined);
    out.append(who, web("manage", "https://www.spotify.com/account/overview/"), web("subscription", "https://www.spotify.com/account/subscription/"), web("privacyWeb", "https://www.spotify.com/account/privacy/"), web("help", "https://support.spotify.com/"),
      line(t("sp.nativeAll"), t("sp.nativeAll_desc"), Button(t("sp.native"), () => d.platform.navigate("/preferences"), { iconName: "swap" })));
    if (d.client.canLogout()) out.append(line(t("acc.logout"), "", Button(t("acc.logout"), () => void confirmDialog(t("acc.logout"), t("acc.logoutAsk"), true).then((ok) => { if (ok) d.client.logout(); }), { variant: "danger" })));
  }
}
