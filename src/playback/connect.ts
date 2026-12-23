/**
 * Spotify Connect: one live list of devices for every surface that shows them.
 *
 * The client reports the whole state with each ConnectAPI "update". A device counts as active only when that state says so.
 * A transfer is therefore shown in three steps: requested (at once), confirmed by the client, or failed (error or no answer).
 */
import { Emitter, Scope } from "../core/lifecycle.ts";
import { sanitizeText } from "../core/dom.ts";
import type { IconName } from "../icons/map.ts";

export type DeviceKind = "computer" | "phone" | "tablet" | "tv" | "speaker" | "group" | "car" | "watch" | "headphones" | "console" | "web" | "other";
export interface Device { id: string; name: string; kind: DeviceKind; model: string; active: boolean; local: boolean; disabled: boolean; connecting: boolean }
export type TransferResult = "ok" | "failed" | "timeout" | "replaced";

const KINDS: [RegExp, DeviceKind][] = [
  [/tablet/, "tablet"], [/phone|mobile/, "phone"], [/tv|stb|video/, "tv"], [/car|automobile/, "car"], [/watch|wearable/, "watch"],
  [/headphone|headset|earbud/, "headphones"], [/console|game/, "console"], [/speaker|avr|audio|dongle|assistant/, "speaker"], [/web/, "web"], [/computer|laptop|desktop/, "computer"],
];
const ICONS: Record<DeviceKind, IconName> = {
  computer: "deviceComputer", phone: "devicePhone", tablet: "deviceTablet", tv: "deviceTv", speaker: "deviceSpeaker", group: "deviceGroup",
  car: "deviceCar", watch: "deviceWatch", headphones: "deviceHeadphones", console: "deviceConsole", web: "deviceComputer", other: "connect",
};
export const deviceIcon = (k: DeviceKind): IconName => ICONS[k];

export function toDevice(d: any): Device | null {
  const id = String(d?.connectStateId || d?.id || "");
  if (!id) return null;
  const type = String(d.type ?? "").toLowerCase();
  return {
    id,
    name: sanitizeText(d.name ?? "", 80) || "—",
    kind: d.isGroup ? "group" : KINDS.find(([re]) => re.test(type))?.[1] ?? "other",
    model: sanitizeText(d.modelDisplayName ?? "", 60),
    active: !!d.isActive,
    local: !!d.isLocal,
    disabled: !!d.isDisabled,
    connecting: !!d.isConnecting,
  };
}

export interface ConnectState { devices: Device[]; pendingId: string; failedId: string; available: boolean }

/** A television that has to wake up first was measured at 13 s. */
const CONFIRM_MS = 30_000;
export class ConnectService {
  readonly events = new Emitter<{ change: ConnectState }>();
  private scope = new Scope("connect");
  private api: () => any;
  private transferApi: () => any;
  private pendingId = "";
  private failedId = "";
  private settle: ((r: TransferResult) => void) | null = null;
  private key = "";

  constructor(platform: () => any = () => (globalThis as any).Spicetify?.Platform) {
    this.api = () => platform()?.ConnectAPI;
    this.transferApi = () => platform()?.ConnectTransferAPI;
  }

  private listening = false;

  /** Subscribes to the client. Repeated by discover(): at start-up the API can appear later than the theme. */
  init(): void {
    const ev = this.api()?.getEvents?.();
    if (this.listening || this.scope.isDisposed || typeof ev?.addListener !== "function") return;
    this.listening = true;
    const on = () => this.changed();
    ev.addListener("update", on);
    this.scope.add(() => ev.removeListener?.("update", on));
  }

  get(): ConnectState {
    this.init();
    const st = this.api()?.state;
    const devices = (Array.isArray(st?.devices) ? st.devices : []).map(toDevice).filter((d: Device | null): d is Device => !!d);
    // this computer first, then by name: a transfer must not move the rows of an open list
    devices.sort((a: Device, b: Device) => Number(b.local) - Number(a.local) || a.name.localeCompare(b.name));
    return { devices, pendingId: this.pendingId, failedId: this.failedId, available: !!st };
  }

  /**
   * Looks for devices on the network. This can WAKE sleeping devices such as televisions, so it runs only when the user presses
   * "Look for devices": never on a timer, on start-up or because a list was opened. Without it the list still follows the client.
   */
  async discover(): Promise<void> {
    this.init();
    try { await this.api()?.updateListOfDevices?.(); } catch (e) { console.warn("[Obsidian] device discovery failed", e); }
    this.changed();
  }

  /** Moves playback. Resolves "ok" only after the client reports the device as active. */
  transfer(id: string): Promise<TransferResult> {
    const dev = this.get().devices.find((d) => d.id === id);
    if (!dev) return Promise.resolve("failed");
    if (dev.active) return Promise.resolve("ok");
    this.init();
    this.settle?.("replaced");
    this.pendingId = id;
    this.failedId = "";
    const result = new Promise<TransferResult>((resolve) => {
      const timer = this.scope.timeout(() => finish("timeout"), CONFIRM_MS);
      const finish = (r: TransferResult) => {
        if (this.settle !== finish) return;
        this.settle = null;
        clearTimeout(timer);
        this.pendingId = "";
        if (r === "failed" || r === "timeout") this.failedId = id;
        if (r !== "replaced") this.emit();
        resolve(r);
      };
      this.settle = finish;
      const T = this.transferApi();
      const run = dev.local && typeof T?.pullToLocalDevice === "function" ? () => T.pullToLocalDevice(undefined, 0)
        : typeof T?.transferPlayback === "function" ? () => T.transferPlayback(id, undefined)
        : typeof this.api()?.transferPlayback === "function" ? () => this.api().transferPlayback(id, undefined) : null;
      if (!run) finish("failed");
      else Promise.resolve().then(run).then(() => this.changed(), (e) => { console.warn("[Obsidian] transfer failed", e); finish("failed"); });
    });
    this.emit();
    return result;
  }

  private changed(): void {
    const s = this.get();
    if (this.pendingId && s.devices.some((d) => d.id === this.pendingId && d.active)) { this.settle?.("ok"); return; }
    if (this.failedId && s.devices.some((d) => d.id === this.failedId && (d.active || d.connecting))) { this.failedId = s.failedId = ""; }
    // The client sends an update for every volume step of any device: only what the list shows counts.
    const key = JSON.stringify(s);
    if (key !== this.key) this.emit(s, key);
  }

  private emit(s = this.get(), key = JSON.stringify(s)): void {
    this.key = key;
    this.events.emit("change", s);
  }

  dispose(): void {
    this.settle?.("replaced");
    this.scope.dispose();
  }
}
