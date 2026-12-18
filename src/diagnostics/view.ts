/** Diagnostics & Profiling view + redacted report builder. */
import { h } from "../core/dom.ts";
import { counters } from "../core/lifecycle.ts";
import { t } from "../i18n/index.ts";
import { SELECTORS, probe, type SelectorKey } from "../platform/selectors.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";
import type { ThemeEngine } from "../design-system/theme.ts";
import type { Profiler } from "../performance/profiler.ts";
import { SCHEMA_VERSION, VERSION, type Config } from "../state/config.ts";
import { Button } from "../components/ui.ts";

export interface DiagnosticsDeps {
  cfg: Config;
  platform: SpotifyPlatform;
  history: HistoryService;
  theme: ThemeEngine;
  profiler: Profiler;
}

export async function buildSanitizedReport(d: DiagnosticsDeps): Promise<Record<string, unknown>> {
  const vers = d.platform.versions();
  const caps = d.platform.capabilities();
  const selectors: Record<string, string | null> = {};
  for (const k of Object.keys(SELECTORS) as SelectorKey[]) selectors[k] = probe(k);
  const recordCount = d.history.db.supported ? await d.history.db.count().catch(() => null) : null;
  let storageMB: number | null = null;
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage !== undefined) storageMB = Math.round((est.usage / 1048576) * 100) / 100;
  } catch {
    /* unsupported */
  }
  return {
    obsidianVersion: VERSION,
    schemaVersion: SCHEMA_VERSION,
    spicetifyVersion: vers.spicetify,
    spotifyVersion: vers.spotify,
    preset: d.cfg.preset,
    performanceMode: d.cfg.performanceMode,
    language: d.cfg.language,
    modules: [...d.profiler.modules.values()],
    capabilities: caps,
    selectors,
    counters: { ...counters },
    caches: { lyrics: d.platform.lyricsCacheSize(), artworkColors: d.theme.cacheSize() },
    historyRecords: recordCount,
    storageMB,
    profiling: d.cfg.profiling
      ? { longTasks: d.profiler.longTasks, avgFrameMs: d.profiler.avgFrameMs, memoryMB: d.profiler.memoryMB(), timings: Object.fromEntries(d.profiler.timings) }
      : "disabled",
    recentErrors: d.profiler.errors,
  };
}

export function renderDiagnosticsPanel(d: DiagnosticsDeps): HTMLElement {
  const wrap = h("div", { style: "display:flex;flex-direction:column;gap:16px" });
  const vers = d.platform.versions();
  const caps = d.platform.capabilities();
  const mem = d.profiler.memoryMB();

  const row = (label: string, value: string) =>
    h("div", { class: "ob-setting-row" }, h("span", { class: "ob-setting-label" }, label), h("span", { class: "ob-setting-desc" }, value));

  const copyBtn = Button(t("diag_copy_report"), async () => {
    const report = await buildSanitizedReport(d);
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      d.platform.notify(t("copied"));
    } catch {
      d.platform.notify(t("unavailable"), true);
    }
  }, { variant: "primary", iconName: "copy" });

  wrap.append(
    h("div", { style: "display:flex;justify-content:flex-end" }, copyBtn),
    h("div", { class: "ob-section" },
      row(t("diag_version"), VERSION),
      row(t("diag_schema"), `v${SCHEMA_VERSION}`),
      row(t("diag_spicetify"), vers.spicetify ?? t("unavailable")),
      row(t("diag_spotify"), vers.spotify ?? t("unavailable")),
      row(t("diag_preset"), d.cfg.preset),
      row(t("diag_perf"), t(`opt_perf_${d.cfg.performanceMode}`)),
      row(t("diag_listeners"), String(counters.listeners)),
      row(t("diag_timers"), String(counters.timers)),
      row(t("diag_observers"), String(counters.observers)),
      row(t("diag_caches"), `${d.platform.lyricsCacheSize()} / ${d.theme.cacheSize()}`),
      row(t("diag_memory"), mem ? `${mem.used} MB / ${mem.limit} MB` : t("unavailable")),
    ),
    h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("diag_modules")),
      ...[...d.profiler.modules.values()].map((m) =>
        h("div", { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" },
          h("span", null, m.name),
          h("span", { class: `ob-badge${m.status === "failed" ? " is-warn" : ""}` }, `${m.status} (${m.initMs} ms)`),
        ),
      ),
    ),
    h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("diag_caps")),
      ...Object.entries(caps).map(([k, ok]) =>
        h("div", { style: "display:flex;justify-content:space-between;padding:3px 0;font-size:12.5px" },
          h("span", null, k),
          h("span", { class: `ob-badge${ok ? " is-accent" : ""}` }, ok ? t("supported") : t("unsupported")),
        ),
      ),
    ),
    h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("diag_timings")),
      !d.cfg.profiling
        ? h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, t("diag_profiling_off"))
        : h("div", null,
            h("div", { style: "font-size:13px;padding:3px 0" }, `${t("diag_longtasks")}: ${d.profiler.longTasks}`),
            ...[...d.profiler.timings.entries()].map(([k, ms]) => h("div", { style: "font-size:12.5px;padding:2px 0;color:var(--ob-subtext)" }, `${k}: ${ms} ms`)),
          ),
    ),
    h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("diag_errors")),
      d.profiler.errors.length === 0
        ? h("div", { style: "font-size:12.5px;color:var(--ob-subtext)" }, t("diag_no_errors"))
        : h("div", null, ...d.profiler.errors.map((e) => h("div", { style: "font-size:12px;color:#fca5a5;padding:3px 0" }, `[${e.where}] ${e.msg}`))),
    ),
  );
  return wrap;
}
