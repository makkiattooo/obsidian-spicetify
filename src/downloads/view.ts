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

const RING_C = 2 * Math.PI * 15.5;
export function progressRing(pct: number | null): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 36 36");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", `ob-dl-ring${pct === null ? " is-indeterminate" : ""}`);
  const bg = document.createElementNS(ns, "circle");
  bg.setAttribute("class", "ob-dl-ring-bg");
  bg.setAttribute("cx", "18"); bg.setAttribute("cy", "18"); bg.setAttribute("r", "15.5");
  const fg = document.createElementNS(ns, "circle");
  fg.setAttribute("class", "ob-dl-ring-fg");
  fg.setAttribute("cx", "18"); fg.setAttribute("cy", "18"); fg.setAttribute("r", "15.5");
  fg.style.strokeDasharray = RING_C.toFixed(2);
  fg.style.strokeDashoffset = ringOffset(pct);
  svg.append(bg, fg);
  return svg;
}
const ringOffset = (pct: number | null): string => (RING_C * (1 - (pct === null ? 28 : Math.max(4, Math.min(100, pct))) / 100)).toFixed(2);

/**
 * The one download indicator: ring and icon share a cell that covers the button, so no state changes the button's size.
 * The ring is kept between paints, which is what lets its progress glide.
 */
export function paintDownload(host: HTMLElement, o: { busy: boolean; pct: number | null; icon: IconName; size: 16 | 20 | 24; fill?: boolean }): void {
  let face = host.querySelector<HTMLElement>(".ob-dl-face");
  if (!face) replace(host, (face = h("span", { class: "ob-dl-face" })));
  face.classList.toggle("is-busy", o.busy);
  let ring = face.querySelector<SVGSVGElement>(".ob-dl-ring");
  if (!o.busy) ring?.remove();
  else if (!ring) face.prepend((ring = progressRing(o.pct)));
  else { ring.classList.toggle("is-indeterminate", o.pct === null); ring.querySelector<SVGElement>(".ob-dl-ring-fg")!.style.strokeDashoffset = ringOffset(o.pct); }
  const want = `${o.icon}|${o.size}|${!!o.fill}`;
  if (face.getAttribute("data-icon") === want) return;
  face.setAttribute("data-icon", want);
  face.querySelector("svg:not(.ob-dl-ring)")?.remove();
  face.append(icon(o.icon, { size: o.size, fill: o.fill }));
}

/** Download button of a page; follows Spotify's real offline state with an animated SVG progress ring. */
export function downloadButton(d: DownloadDeps, uri: string, scope: Scope): HTMLElement | null {
  if (!d.client.canDownload(uri)) return null;
  d.client.watch(uri);
  const b = h("button", { type: "button", class: "ob-page-ic ob-dl-btn" });
  let shown = "";
  const paint = () => {
    const s = d.client.offline(uri), bad = s === "no" && d.client.hasFailed(uri);
    const cp = d.client.contextProgress(uri), pct = cp ? cp.percentage : null;
    const key = `${s}|${bad}|${pct ?? ""}|${cp?.currentItem ?? ""}/${cp?.totalItems ?? ""}`;
    if (key === shown) return;
    shown = key;
    const label = t(bad ? "dl.retry" : s === "no" ? "dl.add" : s === "yes" ? "dl.remove" : "dl.stop");
    const detail = s === "downloading"
      ? [pct !== null ? `${pct}%` : "", cp && cp.totalItems > 0 ? `${cp.currentItem}/${cp.totalItems}` : ""].filter(Boolean).join(" · ")
      : "";
    b.className = `ob-page-ic ob-dl-btn is-${bad ? "failed" : s}`;
    b.setAttribute("aria-label", detail ? `${label} (${detail})` : label);
    b.title = s === "waiting" || s === "downloading" ? `${label} (${t(`dl.${s}`)}${detail ? ` ${detail}` : ""})` : label;
    const busy = s === "downloading" || s === "waiting";
    paintDownload(b, { busy, pct: s === "downloading" ? pct : null, icon: bad ? "error" : s === "yes" ? "offlineDone" : s === "waiting" ? "clock" : "download", size: busy ? 16 : 24, fill: s === "yes" });
  };
  b.addEventListener("click", () => void change(d, () => d.client[d.client.offline(uri) === "no" ? "download" : "undownload"](uri), "").then(paint));
  scope.add(d.client.events.on("downloads", (e) => { if (!e || e.uri === uri) paint(); }));
  scope.add(d.client.events.on("downloadError", (u) => { if (u === uri) { paint(); d.platform.notify(t("dl.failedOne"), true); } }));
  paint();
  return b;
}

const TABS = ["all", "active", "waiting", "yes", "failed"] as const;
type Tab = (typeof TABS)[number];

/** Reads real track-level offline states for a downloading playlist/album via Spotify's APIs. */
async function activeTracksOf(uri: string, client: ClientServices, platform: SpotifyPlatform): Promise<{ name: string; artist: string; state: Offline }[]> {
  const list = await platform.contextTracks(uri).catch(() => null);
  if (!list?.length) return [];
  const out: { name: string; artist: string; state: Offline }[] = [];
  for (const tr of list) {
    const st = client.trackOffline(tr.uri);
    if (st === "downloading" || st === "waiting") {
      out.push({ name: tr.title, artist: tr.artists.map((a) => a.name).join(", "), state: st });
    }
  }
  return out;
}

export function mountDownloads(host: HTMLElement, d: DownloadDeps & { onClose: () => void; openSettings: (cat: string) => void }): { el: HTMLElement; dispose: () => void } {
  const scope = new Scope("downloads"), { client, platform } = d;
  let all: DownloadEntry[] | null = null, tab: Tab = "all", q = "", sort: "name" | "kind" | "state" = "state", bad = false;
  let progress: { done: number; total: number; percent: number } | null = (() => {
    const tp = client.totalProgress();
    return tp ? { done: tp.currentItem, total: tp.totalItems, percent: tp.percentage } : null;
  })();
  const expanded = new Set<string>();
  const trackCache = new Map<string, { name: string; artist: string; state: Offline }[]>();

  const stateOf = (e: DownloadEntry): Offline | "failed" => { const s = client.offline(e.uri); return s === "no" && client.hasFailed(e.uri) ? "failed" : s === "no" ? e.state : s; };
  const inTab = (e: DownloadEntry, k: Tab) => { const s = stateOf(e); return k === "all" || (k === "active" ? s === "downloading" : s === k); };
  const head = h("div", { class: "ob-dl-stats" }), tabs = h("div", { class: "ob-chips", role: "tablist", "aria-label": t("dl.title") }), list = h("div", { class: "ob-dl-list", role: "list" }), sorter = h("div");
  const input = h("input", { type: "search", class: "ob-input", placeholder: t("dl.find"), "aria-label": t("dl.find"), onInput: () => { q = fold(input.value.trim()); paint(); } });
  const mb = (n: number) => (n >= 1024 ? `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(n / 1024)} GB` : `${Math.round(n)} MB`);

  const paintHead = () => void client.storage().then((s) => {
    if (scope.isDisposed) return;
    const sum = client.downloadSummary();
    replace(head,
      ...(s ? [
        h("div", null, h("strong", null, mb(s.downloads)), h("small", null, t("dl.space"))),
        h("div", null, h("strong", null, mb(Math.max(0, s.used - s.downloads))), h("small", null, t("dl.cache"))),
      ] : []),
      h("div", null, h("strong", null, String(sum.done)), h("small", null, t("dl.t.yes"))),
      sum.active || sum.waiting ? h("div", null, h("strong", null, String(sum.active + sum.waiting)), h("small", null, t("dl.t.active"))) : null,
      sum.failed ? h("div", null, h("strong", { class: "is-danger" }, String(sum.failed)), h("small", null, t("dl.t.failed"))) : null,
      progress ? h("div", { class: "is-wide" },
        h("div", { class: "ob-dl-bar", role: "progressbar", "aria-valuenow": String(progress.percent), "aria-valuemax": "100", "aria-label": t("dl.active") },
          h("i", { style: `width:${Math.max(0, Math.min(100, progress.percent))}%` })),
        h("small", null, progress.total > 0 ? `${progress.percent}% · ${progress.done} / ${progress.total}` : `${progress.percent}%`),
      ) : null);
  });

  const toggleExpand = (uri: string) => {
    if (expanded.has(uri)) { expanded.delete(uri); paint(); return; }
    expanded.add(uri);
    paint();
    void activeTracksOf(uri, client, platform).then((tracks) => {
      if (scope.isDisposed) return;
      trackCache.set(uri, tracks);
      paint();
    });
  };

  const paint = () => {
    replace(tabs, ...TABS.map((k) => { const n = all?.filter((e) => inTab(e, k)).length ?? 0; return h("button", { type: "button", role: "tab", "aria-selected": String(k === tab), class: `ob-chip${k === tab ? " is-active" : ""}`, onClick: () => { tab = k; paint(); } }, t(`dl.t.${k}`), n ? ` ${n}` : ""); }));
    if (bad) { replace(list, EmptyState("error", t("dl.loadFailed"), "", Button(t("retry"), load))); return; }
    if (!all) { replace(list, skeleton(6)); return; }
    const rank = { failed: 0, downloading: 1, waiting: 2, yes: 3, no: 4 };
    const rows = all.filter((e) => inTab(e, tab) && (!q || fold(`${e.name} ${e.by}`).includes(q))).sort((a, b) => (sort === "state" ? rank[stateOf(a)] - rank[stateOf(b)] : sort === "kind" ? a.kind.localeCompare(b.kind) : 0) || a.name.localeCompare(b.name, locale()));
    if (!rows.length) { replace(list, EmptyState("offline", t(all.length ? "dl.none" : client.canDownload() ? "dl.empty" : "dl.premium"), all.length || !client.canDownload() ? "" : t("dl.emptyHint"))); return; }
    replace(list, ...rows.map((e) => {
      const s = stateOf(e), go = () => { const p = platform.uriToPath(e.uri); if (p) platform.navigate(p); };
      const cp = client.contextProgress(e.uri);
      const pct = cp ? cp.percentage : null;
      const counts = cp && cp.totalItems > 0 ? `${cp.currentItem} / ${cp.totalItems}` : "";
      const stateText = [t(`dl.${s}`), pct !== null ? `${pct}%` : "", counts].filter(Boolean).join(" · ");
      const isOpen = expanded.has(e.uri);
      const canInspect = (s === "downloading" || s === "waiting") && (e.kind === "playlist" || e.kind === "album");
      const subTracks = isOpen ? trackCache.get(e.uri) : undefined;

      return h("div", { class: `ob-dl-item is-${s}` },
        h("div", { class: `ob-dl-row is-${s}`, role: "listitem", onContextmenu: ((ev: MouseEvent) => { ev.preventDefault(); openContextMenu(ev, entityMenuItems(d, e.uri, undefined, { name: e.name, subtitle: e.by, image: e.image })); }) as unknown as EventListener },
          h("button", { type: "button", class: "ob-feed-main", onClick: go },
            artwork(e.image, "ob-feed-art", e.kind === "show" || e.kind === "episode" ? "audio" : "album"),
            h("span", null,
              h("strong", null, e.name),
              h("small", null, [t(`home.kind.${e.kind}`), e.by].filter(Boolean).join(" · ")),
              s === "downloading" && pct !== null ? h("div", { class: "ob-dl-bar is-row", role: "progressbar", "aria-valuenow": String(pct), "aria-valuemax": "100" }, h("i", { style: `width:${Math.max(0, Math.min(100, pct))}%` })) : null)),
          h("span", { class: "ob-dl-state" }, icon(s === "failed" ? "error" : OFFLINE_ICON[s], { size: 16, fill: s === "yes" }), stateText),
          canInspect ? IconButton(isOpen ? "collapse" : "expand", t("dl.tracks"), () => toggleExpand(e.uri), { size: 20 }) : null,
          s === "failed" ? IconButton("refresh", t("dl.retry"), () => void change(d, () => client.download(e.uri), ""), { size: 20 }) : null,
          IconButton("play", `${t("home.action.play")}: ${e.name}`, () => platform.play(e.uri), { size: 20 }),
          IconButton(s === "yes" ? "delete" : "close", `${t(s === "yes" ? "dl.remove" : "dl.stop")}: ${e.name}`, () => void change(d, () => client.undownload(e.uri), t("dl.removed")).then(load), { size: 20 })),
        isOpen ? h("div", { class: "ob-dl-tracks" },
          !subTracks ? h("p", { class: "ob-muted" }, t("loading"))
            : !subTracks.length ? h("p", { class: "ob-muted" }, t("dl.noActiveTracks"))
            : h("ul", null, ...subTracks.slice(0, 40).map((tr) => h("li", { class: `is-${tr.state}` },
              icon(OFFLINE_ICON[tr.state], { size: 16 }),
              h("strong", null, tr.name),
              tr.artist ? h("span", null, tr.artist) : null,
              h("small", null, t(`dl.${tr.state}`)))))) : null);
    }));
  };
  let timer = 0;
  const load = () => { void client.downloads().then((l) => { if (scope.isDisposed) return; all = l; bad = false; for (const u of expanded) void activeTracksOf(u, client, platform).then((tr) => { if (!scope.isDisposed) { trackCache.set(u, tr); paint(); } }); paint(); paintHead(); }, () => { if (scope.isDisposed) return; bad = true; paint(); }); };
  // changes come in bursts, one for every track
  scope.add(client.events.on("downloads", () => { if (!timer) timer = scope.timeout(() => { timer = 0; load(); }, 400) as unknown as number; }));
  scope.add(client.events.on("downloadError", () => { paint(); paintHead(); }));
  scope.add(client.events.on("progress", (p) => { progress = p; paintHead(); }));
  replace(sorter, Select(sort, (["state", "name", "kind"] as const).map((k) => [k, t(`dl.s.${k}`)]), t("sort.by"), (v) => { sort = v; paint(); }));
  const el = h("section", { class: "ob-workspace ob-dl", "aria-label": t("dl.title"), tabindex: "-1" },
    h("header", { class: "ob-dl-head" }, h("h1", null, t("dl.title")), h("span", { class: "ob-grow" }), Button(t("dl.quality"), () => d.openSettings("spAudio"), { iconName: "audio" }), Button(t("dl.storage"), () => d.openSettings("spStorage"), { iconName: "storage" }), IconButton("close", t("close"), d.onClose, { size: 24 })),
    head, h("div", { class: "ob-dl-tools" }, tabs, h("span", { class: "ob-grow" }), input, sorter), list);
  host.append(el);
  paint(); load(); paintHead();
  return { el, dispose: () => { scope.dispose(); el.remove(); } };
}
