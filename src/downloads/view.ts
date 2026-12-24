/** Obsidian Downloads: what Spotify keeps offline on this computer. Only Spotify's own mechanism is used; no audio file passes through here. */
import { h, replace } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, EmptyState, IconButton, Select, openContextMenu } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { artwork, skeleton } from "../dashboard/kit.ts";
import { change } from "../pages/actions.ts";
import { fold } from "../pages/model.ts";
import type { ClientServices, DownloadEntry, Offline } from "../platform/client.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";

export interface DownloadDeps { platform: SpotifyPlatform; store: ConfigStore; client: ClientServices }
export const OFFLINE_ICON: Record<Offline, IconName> = { no: "download", waiting: "clock", downloading: "download", yes: "offlineDone" };

/** Download button of a page; follows Spotify's state while it is shown. */
export function downloadButton(d: DownloadDeps, uri: string, scope: Scope): HTMLElement | null {
  if (!d.client.canDownload(uri)) return null;
  d.client.watch(uri);
  const b = h("button", { type: "button", class: "ob-page-ic ob-dl-btn" });
  let shown = "";
  const paint = () => {
    const s = d.client.offline(uri), bad = s === "no" && d.client.hasFailed(uri), key = s + bad;
    if (key === shown) return;
    shown = key;
    const label = t(bad ? "dl.retry" : s === "no" ? "dl.add" : s === "yes" ? "dl.remove" : "dl.stop");
    b.className = `ob-page-ic ob-dl-btn is-${bad ? "failed" : s}`;
    b.setAttribute("aria-label", label); b.title = `${label}${s === "waiting" || s === "downloading" ? ` (${t(`dl.${s}`)})` : ""}`;
    replace(b, icon(bad ? "error" : s === "yes" ? "offline" : "download", { size: 24, fill: s === "yes" }));
  };
  b.addEventListener("click", () => void change(d, () => d.client[d.client.offline(uri) === "no" ? "download" : "undownload"](uri), "").then(paint));
  scope.add(d.client.events.on("downloads", (e) => { if (!e || e.uri === uri) paint(); }));
  scope.add(d.client.events.on("downloadError", (u) => { if (u === uri) { paint(); d.platform.notify(t("dl.failedOne"), true); } }));
  paint();
  return b;
}

const TABS = ["all", "active", "waiting", "yes", "failed"] as const;
type Tab = (typeof TABS)[number];
export function mountDownloads(host: HTMLElement, d: DownloadDeps & { onClose: () => void; openSettings: (cat: string) => void }): { el: HTMLElement; dispose: () => void } {
  const scope = new Scope("downloads"), { client, platform } = d;
  let all: DownloadEntry[] | null = null, tab: Tab = "all", q = "", sort: "name" | "kind" | "state" = "state", bad = false, progress: { done: number; total: number } | null = null;
  const stateOf = (e: DownloadEntry): Offline | "failed" => { const s = client.offline(e.uri); return s === "no" && client.hasFailed(e.uri) ? "failed" : s === "no" ? e.state : s; };
  const inTab = (e: DownloadEntry, k: Tab) => { const s = stateOf(e); return k === "all" || (k === "active" ? s === "downloading" : s === k); };
  const head = h("div", { class: "ob-dl-stats" }), tabs = h("div", { class: "ob-chips", role: "tablist", "aria-label": t("dl.title") }), list = h("div", { class: "ob-dl-list", role: "list" }), sorter = h("div");
  const input = h("input", { type: "search", class: "ob-input", placeholder: t("dl.find"), "aria-label": t("dl.find"), onInput: () => { q = fold(input.value.trim()); paint(); } });
  const mb = (n: number) => (n >= 1024 ? `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(n / 1024)} GB` : `${Math.round(n)} MB`);
  const paintHead = () => void client.storage().then((s) => { if (scope.isDisposed) return; replace(head, ...(s ? [h("div", null, h("strong", null, mb(s.downloads)), h("small", null, t("dl.space"))), h("div", null, h("strong", null, mb(Math.max(0, s.used - s.downloads))), h("small", null, t("dl.cache")))] : []), progress && progress.done < progress.total ? h("div", { class: "is-wide" }, h("div", { class: "ob-dl-bar", role: "progressbar", "aria-valuenow": String(progress.done), "aria-valuemax": String(progress.total), "aria-label": t("dl.active") }, h("i", { style: `width:${(progress.done / Math.max(1, progress.total)) * 100}%` })), h("small", null, `${progress.done} / ${progress.total}`)) : null); });
  const paint = () => {
    replace(tabs, ...TABS.map((k) => { const n = all?.filter((e) => inTab(e, k)).length ?? 0; return h("button", { type: "button", role: "tab", "aria-selected": String(k === tab), class: `ob-chip${k === tab ? " is-active" : ""}`, onClick: () => { tab = k; paint(); } }, t(`dl.t.${k}`), n ? ` ${n}` : ""); }));
    if (bad) { replace(list, EmptyState("error", t("dl.loadFailed"), "", Button(t("retry"), load))); return; }
    if (!all) { replace(list, skeleton(6)); return; }
    const rank = { failed: 0, downloading: 1, waiting: 2, yes: 3, no: 4 };
    const rows = all.filter((e) => inTab(e, tab) && (!q || fold(`${e.name} ${e.by}`).includes(q))).sort((a, b) => (sort === "state" ? rank[stateOf(a)] - rank[stateOf(b)] : sort === "kind" ? a.kind.localeCompare(b.kind) : 0) || a.name.localeCompare(b.name, locale()));
    if (!rows.length) { replace(list, EmptyState("offline", t(all.length ? "dl.none" : client.canDownload() ? "dl.empty" : "dl.premium"), all.length || !client.canDownload() ? "" : t("dl.emptyHint"))); return; }
    replace(list, ...rows.map((e) => {
      const s = stateOf(e), go = () => { const p = platform.uriToPath(e.uri); if (p) platform.navigate(p); };
      return h("div", { class: `ob-dl-row is-${s}`, role: "listitem", onContextmenu: ((ev: MouseEvent) => { ev.preventDefault(); openContextMenu(ev, entityMenuItems(d, e.uri, undefined, { name: e.name, subtitle: e.by, image: e.image })); }) as unknown as EventListener },
        h("button", { type: "button", class: "ob-feed-main", onClick: go }, artwork(e.image, "ob-feed-art", e.kind === "show" || e.kind === "episode" ? "audio" : "album"), h("span", null, h("strong", null, e.name), h("small", null, [t(`home.kind.${e.kind}`), e.by].filter(Boolean).join(" · ")))),
        h("span", { class: "ob-dl-state" }, icon(s === "failed" ? "error" : OFFLINE_ICON[s], { size: 16 }), client.percent(e.uri) !== null ? `${t(`dl.${s}`)} ${client.percent(e.uri)}%` : t(`dl.${s}`)),
        s === "failed" ? IconButton("refresh", t("dl.retry"), () => void change(d, () => client.download(e.uri), ""), { size: 20 }) : null,
        IconButton("play", `${t("home.action.play")}: ${e.name}`, () => platform.play(e.uri), { size: 20 }),
        IconButton(s === "yes" ? "delete" : "close", `${t(s === "yes" ? "dl.remove" : "dl.stop")}: ${e.name}`, () => void change(d, () => client.undownload(e.uri), t("dl.removed")).then(load), { size: 20 }));
    }));
  };
  let timer = 0;
  const load = () => { void client.downloads().then((l) => { if (scope.isDisposed) return; all = l; bad = false; paint(); paintHead(); }, () => { if (scope.isDisposed) return; bad = true; paint(); }); };
  // changes come in bursts, one for every track
  scope.add(client.events.on("downloads", () => { if (!timer) timer = scope.timeout(() => { timer = 0; load(); }, 400) as unknown as number; }));
  scope.add(client.events.on("downloadError", () => paint()));
  scope.add(client.events.on("progress", (p) => { progress = p; paintHead(); }));
  replace(sorter, Select(sort, (["state", "name", "kind"] as const).map((k) => [k, t(`dl.s.${k}`)]), t("sort.by"), (v) => { sort = v; paint(); }));
  const el = h("section", { class: "ob-workspace ob-dl", "aria-label": t("dl.title"), tabindex: "-1" },
    h("header", { class: "ob-dl-head" }, h("h1", null, t("dl.title")), h("span", { class: "ob-grow" }), Button(t("dl.quality"), () => d.openSettings("spAudio"), { iconName: "audio" }), Button(t("dl.storage"), () => d.openSettings("spStorage"), { iconName: "storage" }), IconButton("close", t("close"), d.onClose, { size: 24 })),
    head, h("div", { class: "ob-dl-tools" }, tabs, h("span", { class: "ob-grow" }), input, sorter), list);
  host.append(el);
  paint(); load(); paintHead();
  return { el, dispose: () => { scope.dispose(); el.remove(); } };
}
