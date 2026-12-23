/** Listening History Workspace: searchable, filterable, session-grouped, exportable. */
import { h } from "../core/dom.ts";
import { morph } from "../dashboard/morph.ts";
import { Scope } from "../core/lifecycle.ts";
import type { ConfigStore } from "../state/store.ts";
import { openEntityMenu } from "../components/entityMenu.ts";

const PAGE = 200;
import { formatClock, formatDate, formatRelative } from "../core/format.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { downloadText, toCSV } from "./utils.ts";
import type { HistoryService } from "./service.ts";
import type { ListenEvent } from "./tracker.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { Button, confirmDialog, EmptyState, IconButton, Select } from "../components/ui.ts";

export function mountHistoryWorkspace(
  host: HTMLElement,
  deps: { history: HistoryService; platform: SpotifyPlatform; store: ConfigStore; onClose: () => void },
): { el: HTMLElement; dispose(): void } {
  const scope = new Scope("history-workspace");
  let shown = PAGE;
  let status: "loading" | "ready" | "error" = "loading";
  let queryStr = "";
  let sourceFilter: "all" | "observed" | "imported" = "all";
  let events: ListenEvent[] = [];

  const body = h("div", { class: "ob-ws-container" });
  const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("hist_search_placeholder"), "aria-label": t("hist_search_placeholder") });
  searchInp.addEventListener("input", () => { queryStr = searchInp.value.trim().toLowerCase(); shown = PAGE; render(); });

  const sourceSel = Select(sourceFilter, [
    ["all", t("hist_source_all")],
    ["observed", t("hist_source_observed")],
    ["imported", t("hist_source_imported")],
  ], t("hist_source_all"), (v) => { sourceFilter = v; shown = PAGE; render(); });

  const header = h("header", { class: "ob-ws-header" },
    h("div", null, h("h1", null, t("hist_title")), h("div", { style: "font-size:12.5px;color:var(--ob-subtext);margin-top:2px" }, t("hist_subtitle"))),
    IconButton("close", t("close"), deps.onClose, { size: 20 }));
  const tools = h("div", { class: "ob-hist-tools" },
      searchInp,
      sourceSel,
      Button(t("export_csv"), () => downloadText("obsidian-history.csv", toCSV(filtered()), "text/csv;charset=utf-8"), { iconName: "export" }),
      Button(t("export_json"), () => downloadText("obsidian-history.json", JSON.stringify(filtered(), null, 2), "application/json"), { iconName: "export" }),
      Button(t("hist_delete_all"), async () => {
        if (await confirmDialog(t("hist_delete_all"), t("hist_delete_confirm"), true)) {
          try {
            await deps.history.deleteHistory("all");
            events = [];
            deps.platform.notify(t("hist_deleted"));
          } catch { deps.platform.notify(t("home.state.error"), true); }
          render();
        }
      }, { variant: "danger", iconName: "delete" }));

  const ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("hist_title") },
    h("div", { class: "ob-ws-main" }, header, tools, h("div", { class: "ob-ws-scroll" }, body)),
  );

  const filtered = () => events.filter((e) => {
    if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
    if (!queryStr) return true;
    const hay = `${e.title} ${e.artists.map((a) => a.name).join(" ")} ${e.album}`.toLowerCase();
    return hay.includes(queryStr);
  });

  const render = () => {
    const list = filtered();
    if (!list.length) {
      morph(body, [status === "error" ? EmptyState("error", t("home.state.error"), undefined, Button(t("home.state.retry"), () => void load(), { iconName: "refresh" }))
        : status === "loading" ? EmptyState("history", t("loading"))
        : EmptyState("history", t("hist_empty"))]);
      return;
    }
    const loc = locale();
    const now = Date.now();
    const rows: HTMLElement[] = [];
    let lastSession = "";

    for (const ev of list.slice(0, shown)) {
      if (ev.sessionId !== lastSession) {
        lastSession = ev.sessionId;
        rows.push(h("tr", { class: "is-session", "data-key": `s:${ev.sessionId}:${ev.id}` },
          h("td", { colSpan: 5 },
            `${t("hist_session_label")} · ${formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" })}`,
          ),
        ));
      }
      const status = ev.completed ? t("hist_status_completed") : ev.skipped ? t("hist_status_skipped") : t("hist_status_partial");
      const title = h("div", { class: "ob-hist-title" }, ev.title || t("unknown_track"));
      const sub = h("div", { class: "ob-hist-sub" }, ev.artists.map((a) => a.name).join(", "));
      // Skipped before Spotify delivered the metadata: look the name up instead of showing an empty row.
      if (!ev.title) void deps.platform.describe(ev.uri).then((d) => { if (d) { title.textContent = d.name; sub.textContent = d.subtitle; } });
      const row = h("tr", { "data-key": ev.id },
        h("td", null, title, sub),
        h("td", { style: "color:var(--ob-subtext)" }, ev.album || "—"),
        h("td", { style: "font-variant-numeric:tabular-nums" }, formatClock(ev.listenedMs)),
        h("td", null, h("span", { class: "ob-badge" }, status), ev.source === "imported" ? h("span", { class: "ob-badge" }, t("imported_data_badge")) : null),
        h("td", { style: "color:var(--ob-subtext)", title: formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" }) }, formatRelative(ev.endTs, now, loc)),
      );
      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openEntityMenu(deps, ev.uri, e);
      });
      rows.push(row);
    }

    morph(body, [
      h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, list.length > shown ? t("hist_showing", { n: shown, total: list.length }) : tp("records", list.length)),
      h("table", { class: "ob-table" },
        h("thead", null, h("tr", null,
          h("th", null, t("hist_col_track")),
          h("th", null, t("hist_col_album")),
          h("th", null, t("hist_col_listened")),
          h("th", null, t("hist_col_status")),
          h("th", null, t("hist_col_when")),
        )),
        h("tbody", null, ...rows),
      ),
      ...(list.length > shown ? [Button(t("show_more"), () => { shown += PAGE; render(); })] : []),
    ]);
  };

  host.append(ws);
  const load = async () => {
    try {
      if (deps.history.db.supported) {
        if (!events.length) { events = await deps.history.db.query({ limit: PAGE }); status = "ready"; render(); } // first screen at once
        events = await deps.history.db.query(); // search, filters and export cover the whole history
      }
      status = "ready";
    } catch { status = "error"; }
    if (!scope.isDisposed) render();
  };
  void load();
  scope.add(deps.history.events.on("recorded", (ev) => { events = [ev, ...events.filter((e) => e.id !== ev.id)]; render(); }));
  return { el: ws, dispose: () => scope.dispose() };
}
