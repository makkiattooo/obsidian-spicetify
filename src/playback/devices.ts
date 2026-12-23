/** The device list, shared by the player, Home and the panel. It renders ConnectService state and never guesses. */
import { h, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { morph } from "../dashboard/morph.ts";
import { openPanel } from "../components/ui.ts";
import { deviceIcon, type ConnectService, type Device } from "./connect.ts";

function row(d: Device, c: ConnectService): HTMLElement {
  const s = c.get();
  const pending = s.pendingId === d.id || (d.connecting && !d.active);
  const failed = s.failedId === d.id;
  const note = d.active ? t("dev.playing") : pending ? t("dev.connecting") : failed ? t("dev.failed") : d.disabled ? t("dev.unavailable") : d.local ? t("dock_this_device") : d.model || t(`dev.${d.kind}`);
  return h("button", {
    type: "button", "data-nav": true, "data-key": d.id, disabled: d.disabled,
    class: `ob-dev${d.active ? " is-active" : ""}${pending ? " is-pending" : ""}${failed ? " is-failed" : ""}`,
    "aria-current": d.active ? "true" : undefined, "aria-busy": pending ? "true" : undefined,
    onClick: () => { void c.transfer(d.id); },
  },
    h("span", { class: "ob-dev-ic" }, icon(deviceIcon(d.kind), { size: 20 })),
    h("span", { class: "ob-dev-txt" }, h("strong", null, d.name), h("small", null, note)),
    pending ? h("span", { class: "ob-spin", "aria-hidden": "true" }) : d.active ? icon("volume", { size: 16 }) : failed ? h("span", { class: "ob-dev-retry" }, t("retry")) : null);
}

/** A list that follows the client. Rows are matched by device id, so focus survives an update. */
export function deviceList(c: ConnectService, scope: Scope): HTMLElement {
  const list = h("div", { class: "ob-dev-list", role: "group", "aria-label": t("dock_connect") });
  const live = h("span", { class: "ob-sr", role: "status" });
  const paint = () => {
    const s = c.get();
    const next = h("div", null, ...(s.devices.length ? s.devices.map((d) => row(d, c)) : [h("p", { class: "ob-dev-empty" }, t(s.available ? "dock_no_devices" : "dev.noApi"))]));
    morph(list, [...next.childNodes]);
    const p = s.devices.find((d) => d.id === s.pendingId), f = s.devices.find((d) => d.id === s.failedId);
    live.textContent = p ? `${t("dev.connecting")} ${p.name}` : f ? `${f.name}: ${t("dev.failed")}` : "";
  };
  paint();
  scope.add(c.events.on("change", paint));
  return h("div", { class: "ob-dev-wrap" }, list, live);
}

export function openDevicePanel(anchor: HTMLElement, c: ConnectService): void {
  const scope = new Scope("device-panel");
  const refresh = h("button", { type: "button", class: "ob-icon-btn", title: t("dev.refresh"), "aria-label": t("dev.refresh"), onClick: () => void look() }, icon("refresh", { size: 16 }));
  const look = async () => {
    setAttr(refresh, "aria-busy", "true");
    await c.discover();
    setAttr(refresh, "aria-busy", null);
  };
  openPanel(anchor, h("div", { class: "ob-dev-panel" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("dock_connect")), refresh), deviceList(c, scope)), { label: t("dock_connect"), onClose: () => scope.dispose() });
}
