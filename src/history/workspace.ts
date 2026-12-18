/** Listening History Workspace: searchable, filterable, session-grouped, exportable. */
import { clear, h } from "../core/dom.ts";
import { formatClock, formatDate, formatRelative } from "../core/format.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { toCSV } from "../analytics/aggregate.ts";
import { downloadText } from "../analytics/workspace.ts";
import type { HistoryService } from "./service.ts";
import type { ListenEvent } from "./tracker.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { Button, confirmDialog, EmptyState, IconButton, Select } from "../components/ui.ts";

export function mountHistoryWorkspace(
  host: HTMLElement,
  deps: { history: HistoryService; platform: SpotifyPlatform; onClose: () => void },
): HTMLElement {
  let queryStr = "";
  let sourceFilter: "all" | "observed" | "imported" = "all";
  let events: ListenEvent[] = [];

  const body = h("div", { class: "ob-ws-container" });
  const searchInp = h("input", { type: "search", class: "ob-input", placeholder: t("hist_search_placeholder"), style: "min-width:240px" });
  searchInp.addEventListener("input", () => { queryStr = searchInp.value.trim().toLowerCase(); render(); });

  const sourceSel = Select(sourceFilter, [
    ["all", t("hist_source_all")],
    ["observed", t("hist_source_observed")],
    ["imported", t("hist_source_imported")],
  ], t("hist_source_all"), (v) => { sourceFilter = v; render(); });

  const header = h("header", { class: "ob-ws-header" },
    h("div", null, h("h1", null, t("hist_title")), h("div", { style: "font-size:12.5px;color:var(--ob-subtext);margin-top:2px" }, t("hist_subtitle"))),
    h("div", { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap" },
      searchInp,
      sourceSel,
      Button(t("an_export_csv"), () => downloadText("obsidian-history.csv", toCSV(filtered()), "text/csv;charset=utf-8"), { iconName: "export" }),
      Button(t("an_export_json"), () => downloadText("obsidian-history.json", JSON.stringify(filtered(), null, 2), "application/json"), { iconName: "export" }),
      Button(t("hist_delete_all"), async () => {
        if (await confirmDialog(t("hist_delete_all"), t("hist_delete_confirm"), true)) {
          await deps.history.db.deleteSource("all");
          deps.history.invalidateSignals();
          events = [];
          deps.platform.notify(t("hist_deleted"));
          render();
        }
      }, { variant: "danger", iconName: "delete" }),
      IconButton("close", t("close"), deps.onClose, { size: 20 }),
    ),
  );

  const ws = h("section", { class: "ob-workspace", role: "region", "aria-label": t("hist_title") },
    h("div", { class: "ob-ws-main" }, header, h("div", { class: "ob-ws-scroll" }, body)),
  );

  const filtered = () => events.filter((e) => {
    if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
    if (!queryStr) return true;
    const hay = `${e.title} ${e.artists.map((a) => a.name).join(" ")} ${e.album}`.toLowerCase();
    return hay.includes(queryStr);
  });

  const render = () => {
    clear(body);
    const list = filtered();
    if (!list.length) {
      body.append(EmptyState("history", t("hist_empty")));
      return;
    }
    const loc = locale();
    const now = Date.now();
    const rows: HTMLElement[] = [];
    let lastSession = "";

    // Cap rendered DOM rows to 250 for smooth performance
    for (const ev of list.slice(0, 250)) {
      if (ev.sessionId !== lastSession) {
        lastSession = ev.sessionId;
        rows.push(h("tr", null,
          h("td", { colSpan: 5, style: "background:var(--ob-surface-2);font-size:11.5px;font-weight:600;color:var(--ob-muted)" },
            `${t("hist_session_label")} · ${formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" })}`,
          ),
        ));
      }
      const status = ev.completed ? t("hist_status_completed") : ev.skipped ? t("hist_status_skipped") : t("hist_status_partial");
      rows.push(h("tr", null,
        h("td", null, h("div", { style: "font-weight:500" }, ev.title), h("div", { style: "font-size:12px;color:var(--ob-subtext)" }, ev.artists.map((a) => a.name).join(", "))),
        h("td", { style: "color:var(--ob-subtext)" }, ev.album || "—"),
        h("td", { style: "font-variant-numeric:tabular-nums" }, formatClock(ev.listenedMs)),
        h("td", null, h("span", { class: "ob-badge" }, status), " ", h("span", { class: "ob-badge" }, ev.source === "imported" ? t("imported_data_badge") : t("observed_data_badge"))),
        h("td", { style: "color:var(--ob-subtext)", title: formatDate(ev.endTs, loc, { dateStyle: "medium", timeStyle: "short" }) }, formatRelative(ev.endTs, now, loc)),
      ));
    }

    body.append(
      h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, tp("records", list.length)),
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
    );
  };

  host.append(ws);
  (async () => {
    if (deps.history.db.supported) events = await deps.history.db.query({ limit: 2000 });
    render();
  })();
  return ws;
}
