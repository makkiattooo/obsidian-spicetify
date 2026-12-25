/**
 * Video: Spotify draws every picture (music videos, video podcasts) into one element and moves it between its own surfaces. Obsidian hides
 * those surfaces, so this service hands the same element to whichever Obsidian surface wants it most. There is never a second player, and
 * the picture, sound and position are the client's own.
 */
import { Emitter, Scope } from "../core/lifecycle.ts";
import type { ConnectService } from "./connect.ts";

export type VideoSurface = "cinematic" | "panel" | "mini" | "home";
/** The biggest open surface wins; the others show the cover meanwhile. */
const RANK: Record<VideoSurface, number> = { cinematic: 4, home: 1, panel: 2, mini: 3 };
export interface VideoState { uri: string; /** This item can be switched to its video. */ canVideo: boolean; /** The video that plays can be switched to audio. */ canAudio: boolean; /** Pictures are playing. */ playing: boolean; surface: VideoSurface | null; switching: boolean; /** Another device plays: the picture is on that device and cannot be shown here. */ remote: boolean }

const P = (): any => (globalThis as any).Spicetify?.Platform;

export class VideoService {
  readonly events = new Emitter<{ change: VideoState; failed: undefined; /** Asked for while another device plays. */ remote: undefined; /** The user switched to the picture. */ shown: undefined }>();
  private scope = new Scope("video");
  private hosts = new Map<VideoSurface, HTMLElement>();
  private box: HTMLElement | null = null;
  private watch: MutationObserver | null = null;
  private last = "";
  private pending = "";
  private wanted = 0;
  private lastTake = 0;
  private item = "";
  private since = 0;
  private misses = 0;
  private triedAt = 0;
  /** The track that was switched back to sound: nothing may start its video on its own. */
  declined = "";
  /** The current item has shown a picture. */
  private seen = false;
  private devices: () => ConnectService | null;
  constructor(devices: () => ConnectService | null = () => null) { this.devices = devices; }

  init(): void {
    const ev = P()?.PlayerAPI?.getEvents?.() ?? P()?.PlayerAPI?._events;
    if (typeof ev?.addListener === "function") {
      const fn = () => this.sync();
      ev.addListener("update", fn);
      this.scope.add(() => ev.removeListener?.("update", fn));
    }
    this.scope.on(document, "visibilitychange", () => this.visible());
    const dev = this.devices();
    if (dev) this.scope.add(dev.events.on("change", () => this.sync()));
    this.sync();
  }

  private raw(): { signals: string[]; media: string; uri: string; name: string } {
    const s = P()?.PlayerAPI?.getState?.() ?? P()?.PlayerAPI?._state;
    return { signals: Array.isArray(s?.signals) ? s.signals : [], media: String(s?.item?.mediaType ?? ""), uri: String(s?.item?.uri ?? ""), name: String(s?.item?.name ?? "") };
  }
  private get remote(): boolean { return !!this.devices()?.get().devices.some((d) => d.active && !d.local); }
  get(): VideoState {
    const r = this.raw(), remote = this.remote;
    return { uri: r.uri, canVideo: r.signals.includes("switch-to-video"), canAudio: r.signals.includes("switch-to-audio"), playing: !remote && (r.media === "video" || (r.media === "mixed" && !!this.element())), surface: this.owner(), switching: !!this.pending, remote };
  }

  /** Spotify's own switch; the position is kept by the client. */
  async to(kind: "video" | "audio"): Promise<boolean> {
    if (this.remote) { this.events.emit("remote", undefined); return false; } // the signal would reach the other device
    const signal = `switch-to-${kind}`;
    if (!this.raw().signals.includes(signal)) return false;
    this.pending = signal;
    this.triedAt = kind === "video" ? Date.now() : 0;
    if (kind === "audio") this.since = 0;
    this.sync(true);
    const n = ++this.wanted;
    try { await P().PlayerAPI.sendSignal(signal); } catch (e) { console.warn("[Obsidian] video switch failed", e); }
    for (let i = 0; i < 30 && n === this.wanted && this.raw().signals.includes(signal); i++) await new Promise((r) => setTimeout(r, 100));
    if (kind === "audio") this.declined = this.raw().uri;
    if (n === this.wanted) this.pending = "";
    this.sync(true);
    return !this.raw().signals.includes(signal);
  }
  async toggle(): Promise<boolean> {
    const kind = this.get().canAudio ? "audio" : "video", ok = await this.to(kind);
    if (ok && kind === "video") this.events.emit("shown", undefined);
    return ok;
  }
  /** Moves playback to this computer and then shows the picture. Only ever called from the user's own click. */
  async here(): Promise<boolean> {
    const dev = this.devices(), own = dev?.get().devices.find((d) => d.local);
    if (!dev || !own) return false;
    if (this.remote && (await dev.transfer(own.id)) !== "ok") return false;
    for (let i = 0; i < 50 && !this.get().canVideo && !this.get().canAudio; i++) await new Promise((r) => setTimeout(r, 100));
    return this.get().canAudio || this.to("video");
  }

  /** Offers a place for the picture. The returned function takes it back and passes the picture on. */
  offer(id: VideoSurface, host: HTMLElement): () => void {
    this.hosts.set(id, host);
    this.sync(true);
    return () => { if (this.hosts.get(id) !== host) return; this.hosts.delete(id); this.sync(true); };
  }
  private owner(): VideoSurface | null { return this.box && [...this.hosts].find(([, el]) => el === this.box!.parentElement)?.[0] || null; }
  private element(): HTMLElement | null { return this.box?.isConnected ? this.box : (this.box = typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".VideoPlayer__container")); }

  /** When Spotify cannot load a video it silently skips to the next one, through the whole list. One miss after a switch, or two in a row, brings the sound back. */
  private guard(): void {
    const r = this.raw(), now = Date.now(), picture = !!this.element()?.querySelector("video");
    if (this.remote) { this.item = r.uri; this.since = now; this.misses = 0; this.wasVideo = this.seen = false; return; } // nothing can be seen here, and nothing may be sent there
    if (r.uri === this.item) { this.seen ||= picture; this.name = r.name || this.name; return; }
    const quick = !!this.item && now - this.since < 8000, seen = this.seen || picture, asked = now - this.triedAt < 8000;
    const was = this.wasVideo;
    this.wasVideo = r.media === "video";
    // the same song without its picture: someone switched it back to sound, with this button or with Spotify's own
    if (was && !this.wasVideo && r.name && r.name === this.name) this.declined = r.uri;
    this.name = r.name;
    // the first step from sound to picture is the switch itself: the video has a uri of its own
    if ((was || (asked && !this.wasVideo)) && quick && !seen) this.misses++; else this.misses = 0;
    this.item = r.uri; this.since = now; this.seen = false;
    if (this.misses < (asked ? 1 : 2)) return;
    this.misses = 0; this.triedAt = 0;
    this.blockedUntil = now + 10 * 60_000;
    this.events.emit("failed", undefined);
    if (r.signals.includes("switch-to-audio")) void this.to("audio");
  }
  private wasVideo = false;
  private name = "";
  private blockedUntil = 0;
  /** Automatic switching rests for ten minutes after a failure; the button still works. */
  get mayAuto(): boolean { return Date.now() > this.blockedUntil; }

  private sync(force = false): void {
    this.guard();
    this.arrange();
    const s = this.get(), sig = JSON.stringify([s, this.raw().uri]);
    if (!force && sig === this.last) return;
    this.last = sig;
    this.events.emit("change", s);
  }

  private arrange(): void {
    const box = this.element();
    if (!box) return;
    const r = this.raw(), on = !this.remote && (r.media === "video" || r.media === "mixed");
    const best = on ? [...this.hosts].filter(([, el]) => el.isConnected).sort((a, b) => RANK[b[0]] - RANK[a[0]])[0]?.[1] : undefined;
    if (best) {
      if (box.parentElement !== best) {
        this.lastTake = Date.now();
        best.insertBefore(box, best.firstChild);
        this.visible();
      }
      if (!this.watch && typeof MutationObserver !== "undefined") this.watch = new MutationObserver(() => this.arrangeLater());
      this.watch?.disconnect();
      this.watch?.observe(best, { childList: true });
    } else if ([...this.hosts.values()].includes(box.parentElement as HTMLElement) || !box.parentElement?.isConnected || this.watch) {
      this.watch?.disconnect();
      this.watch = null;
      this.park();
    }
  }
  /** Spotify put the picture back into one of its hidden surfaces: take it again, at most twice a second. */
  private arrangeLater(): void {
    const wait = Math.max(0, 500 - (Date.now() - this.lastTake));
    this.scope.timeout(() => this.sync(true), wait);
  }
  private park(): void {
    const lot = document.getElementById("video-player-parking-surface");
    if (lot && this.box && this.box.parentElement !== lot) lot.append(this.box);
  }
  /** The client stops decoding pictures nobody can see. */
  private visible(): void { try { P()?.VideoAPI?._player?.setIsVideoVisible?.(!document.hidden && !!this.owner()); } catch { /* not in this version */ } }

  dispose(): void { this.watch?.disconnect(); this.watch = null; this.hosts.clear(); if (typeof document !== "undefined" && this.element()) this.park(); this.scope.dispose(); }
}
