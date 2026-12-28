/** Pieces shared by Radar's sections. */
import { h, replace, type Child } from "../../core/dom.ts";
import type { Scope } from "../../core/lifecycle.ts";
import { formatRelative } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import type { IconName } from "../../icons/map.ts";
import { locale, t } from "../../i18n/index.ts";
import { Button } from "../../components/ui.ts";
import type { PageContext } from "../../pages/view.ts";
import { errorKind, type RadarService } from "../service.ts";
import type { ExternalSources } from "../providers.ts";
import type { RadarOverview } from "../types.ts";
import type { ConcertFilter, MerchSort } from "../logic.ts";
import type { MerchCategory, ReleaseKind } from "../types.ts";

export const RADAR_SECTIONS = ["overview", "upcoming", "live", "merch", "analytics", "history", "activity", "dna", "external", "changes"] as const;
export type RadarSection = (typeof RADAR_SECTIONS)[number];

/** What the user chose in the sections, kept per artist so going back finds it again. */
export interface ViewState {
  concerts: ConcertFilter & { shown: number; open: string[] };
  merch: { sort: MerchSort; category: MerchCategory | "all"; releases: number; shown: number };
  history: { kind: ReleaseKind | "all"; order: "new" | "old" | "name"; pages: number };
}
const states = new Map<string, ViewState>();
export function viewState(uri: string): ViewState {
  let s = states.get(uri);
  if (!s) {
    s = { concerts: { text: "", kind: "all", city: "", desc: false, shown: 20, open: [] }, merch: { sort: "featured", category: "all", releases: 0, shown: 24 }, history: { kind: "all", order: "new", pages: 1 } };
    states.set(uri, s);
    if (states.size > 12) states.delete(states.keys().next().value!);
  }
  return s;
}

export interface RadarView {
  page: PageContext;
  service: RadarService;
  external: ExternalSources;
  uri: string;
  data: RadarOverview;
  /** Lives as long as the section on screen. */
  scope: Scope;
  state: ViewState;
  open: (section: RadarSection) => void;
  /** Draws the current section again. */
  repaint: () => void;
}

export const go = (v: RadarView, uri: string): void => { const p = v.page.platform.uriToPath(uri); if (p) v.page.platform.navigate(p); };
export const pre = (v: RadarView, uri: string): void => v.page.platform.navigate(`/prerelease/${uri.split(":")[2]}`);
export const concertPath = (uri: string): string => `/concert/${uri.split(":")[2]}`;

export const when = (ms: number): string => formatRelative(ms, Date.now(), locale());
export function dateText(iso: string, time = false): string {
  if (!iso) return "";
  const loc = locale();
  if (/^\d{4}$/.test(iso)) return iso;
  if (/^\d{4}-\d\d$/.test(iso)) return new Intl.DateTimeFormat(loc, { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${iso}-01T12:00:00Z`));
  // a plain date is a calendar day, not an instant: it must not move with the viewer's zone
  if (/^\d{4}-\d\d-\d\d$/.test(iso)) return new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeZone: "UTC" }).format(Date.parse(`${iso}T12:00:00Z`));
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Intl.DateTimeFormat(loc, time ? { dateStyle: "long", timeStyle: "short" } : { dateStyle: "long" }).format(ms) : "";
}
export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return code;
  try { return new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code; } catch { return code; }
}

export const panel = (title: string, body: Child | Child[], action?: Child, cls = ""): HTMLElement =>
  h("section", { class: `obr-panel ${cls}`, "aria-label": title }, h("header", { class: "obr-panel-head" }, h("h2", null, title), action ?? null), ...(Array.isArray(body) ? body : [body]));
export const badge = (label: string, cls = ""): HTMLElement => h("span", { class: `obr-badge ${cls}` }, label);
export const note = (text: string): HTMLElement => h("p", { class: "obr-note" }, text);
export const empty = (ic: IconName, title: string, hint = ""): HTMLElement => h("div", { class: "obr-empty" }, icon(ic, { size: 28 }), h("strong", null, title), hint ? h("span", null, hint) : null);
export const skeleton = (rows = 3): HTMLElement => h("div", { class: "obr-wait", "aria-busy": "true", "aria-label": t("loading") }, ...Array.from({ length: rows }, () => h("span", { class: "ob-sk obr-sk" })));
export const art = (src: string, ic: IconName, cls = "obr-art"): HTMLElement => h("span", { class: cls }, src ? h("img", { src, alt: "", loading: "lazy", decoding: "async" }) : icon(ic, { size: 24 }));
export const extLink = (label: string, url: string, cls = "ob-btn"): HTMLElement => h("a", { class: cls, href: url, target: "_blank", rel: "noopener noreferrer" }, icon("openNew", { size: 16 }), label);
export const chips = <T extends string>(label: string, value: T, options: [T, string][], pick: (v: T) => void): HTMLElement =>
  h("div", { class: "ob-page-chips obr-chips", role: "group", "aria-label": label }, ...options.map(([k, text]) => h("button", { type: "button", class: `ob-chip2${k === value ? " is-on" : ""}`, "aria-pressed": String(k === value), onClick: () => pick(k) }, text)));

export const problem = (e: unknown, retry: () => void): HTMLElement => {
  const kind = errorKind(e);
  return h("div", { class: "obr-empty is-error", role: "alert" }, icon("warning", { size: 28 }), h("strong", null, t(`radar.err.${kind === "offline" ? "offline" : kind === "unsupported" ? "unsupported" : "failed"}`)),
    h("span", null, t(kind === "unsupported" ? "radar.err.unsupportedHint" : "radar.err.hint")), Button(t("retry"), retry, { iconName: "refresh" }));
};

/** A part that loads on its own: skeleton, then content, or an error with a retry. Failing never affects its neighbours. */
export function block<T>(v: RadarView, load: () => Promise<T>, render: (value: T) => Child, rows = 3): HTMLElement {
  const box = h("div", { class: "obr-block", "aria-live": "polite" });
  const scope = v.scope;
  const run = () => {
    replace(box, skeleton(rows));
    load().then(
      (value) => { if (!scope.isDisposed) replace(box, render(value)); },
      (e) => { if (!scope.isDisposed) replace(box, problem(e, () => { v.service.refresh(v.uri); run(); })); },
    );
  };
  run();
  return box;
}
