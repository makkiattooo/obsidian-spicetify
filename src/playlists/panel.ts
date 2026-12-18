/**
 * Intelligent Shuffle Preview & Apply modal + Playlist Intelligence read-only modal.
 * Never modifies playlists automatically; queue changes only happen on explicit user click.
 */
import { clear, h } from "../core/dom.ts";
import { formatClock, formatDuration, formatPercent } from "../core/format.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import { artistLine, type Track } from "../platform/track.ts";
import type { HistoryService } from "../history/service.ts";
import type { ConfigStore } from "../state/store.ts";
import { intelligentShuffle, type Candidate, type ShuffleMode } from "../shuffle/engine.ts";
import { analyzePlaylist } from "./intelligence.ts";
import { ENUMS } from "../state/config.ts";
import { Button, EmptyState, openModal, Select } from "../components/ui.ts";

function resolveContextUri(platform: SpotifyPlatform): string {
  const route = platform.route();
  const m = /^\/playlist\/([A-Za-z0-9]+)/.exec(route);
  if (m) return `spotify:playlist:${m[1]}`;
  if (route.startsWith("/collection/tracks")) return "spotify:user:me:collection";
  return platform.snapshot().contextUri;
}

export async function openShufflePreviewModal(platform: SpotifyPlatform, store: ConfigStore, history: HistoryService): Promise<void> {
  const ctx = resolveContextUri(platform);
  const body = h("div", { style: "display:flex;flex-direction:column;gap:14px" }, h("div", null, t("loading")));
  let generated: Candidate[] = [];
  let applyBtn: HTMLButtonElement | null = null;
  let closeFn: (() => void) | null = null;

  const rebuild = async (tracks: Track[]) => {
    const cfg = store.get();
    const mode: ShuffleMode = cfg.shuffleMode === "native" ? "balanced" : cfg.shuffleMode;
    const signals = await history.getSignals();
    const candidates: Candidate[] = tracks.map((tr, index) => ({
      uri: tr.uri,
      title: tr.title,
      artistKey: tr.artists[0]?.uri || tr.artists[0]?.name || tr.uri,
      albumKey: tr.albumUri || tr.album || tr.uri,
      durationMs: tr.durationMs,
      index,
    }));
    const recentArtists = platform.queue().prev.slice(0, 4).map((x) => x.artists[0]?.uri || x.artists[0]?.name || "");
    const res = intelligentShuffle({
      mode,
      candidates,
      signals,
      weights: cfg.shuffleWeights,
      now: Date.now(),
      recentArtists,
      limit: cfg.shuffleWeights.queueLength,
    });
    generated = res.order;
    if (applyBtn) {
      applyBtn.textContent = t("shuffle_apply_queue", { n: generated.length });
      applyBtn.disabled = generated.length === 0 || !platform.capabilities().queueAdd;
    }

    const byUri = new Map(tracks.map((tr) => [tr.uri, tr]));
    clear(body);

    const modeSelect = Select(
      mode,
      ENUMS.shuffleMode.filter((m) => m !== "native").map((m) => [m, t(`shuffle_mode_${m}`)] as [ShuffleMode, string]),
      t("s_shuffleMode"),
      (next) => {
        store.update({ shuffleMode: next });
        rebuild(tracks);
      },
    );

    body.append(
      h("p", { style: "margin:0;color:var(--ob-subtext)" }, t("shuffle_preview_desc")),
      h("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap" },
        modeSelect,
        Button(t("shuffle_regenerate"), () => rebuild(tracks), { iconName: "refresh" }),
      ),
      h("div", { class: "ob-card", style: "font-size:12.5px" }, t(res.explanation), res.relaxed ? h("div", { style: "margin-top:6px;color:var(--ob-warning)" }, t("shuffle_relaxed_note")) : null),
      h("div", { class: "ob-rank-list" },
        ...generated.map((c, idx) => {
          const tr = byUri.get(c.uri);
          return h("div", { class: "ob-queue-row" },
            h("span", { class: "ob-rank-num" }, String(idx + 1)),
            h("div", { class: "ob-queue-meta" },
              h("div", { class: "ob-queue-title" }, tr?.title || c.title),
              h("div", { class: "ob-queue-artist" }, tr ? artistLine(tr) : ""),
            ),
            tr?.durationMs ? h("span", { class: "ob-queue-dur" }, formatClock(tr.durationMs)) : null,
          );
        }),
      ),
    );
  };

  applyBtn = Button(t("shuffle_apply_queue", { n: 0 }), async () => {
    if (!generated.length) return;
    const ok = await platform.addToQueue(generated.map((g) => g.uri));
    if (ok) {
      platform.notify(t("shuffle_applied", { n: generated.length }));
      closeFn?.();
    }
  }, { variant: "primary", iconName: "queue", disabled: true });

  closeFn = openModal({
    title: t("shuffle_preview_title"),
    body,
    actions: [Button(t("close"), () => closeFn?.()), applyBtn],
  });

  const tracks = ctx ? await platform.contextTracks(ctx) : null;
  if (!tracks || tracks.length === 0) {
    clear(body);
    body.append(EmptyState("smartShuffle", t("shuffle_no_context")));
    return;
  }
  await rebuild(tracks);
}

export async function openPlaylistIntelligenceModal(platform: SpotifyPlatform, store: ConfigStore, history: HistoryService): Promise<void> {
  const ctx = resolveContextUri(platform);
  const body = h("div", { style: "display:flex;flex-direction:column;gap:14px" }, h("div", null, t("loading")));
  let closeFn: (() => void) | null = null;

  closeFn = openModal({
    title: t("pl_intel_title"),
    body,
    actions: [
      Button(t("center_queue_smart_btn"), () => {
        closeFn?.();
        openShufflePreviewModal(platform, store, history);
      }, { variant: "primary", iconName: "smartShuffle" }),
      Button(t("close"), () => closeFn?.()),
    ],
  });

  if (!ctx || (!ctx.includes(":playlist:") && !ctx.endsWith(":collection"))) {
    clear(body);
    body.append(EmptyState("insights", t("pl_intel_unavailable")));
    return;
  }
  const [tracks, signals] = await Promise.all([platform.contextTracks(ctx), history.getSignals()]);
  clear(body);
  if (!tracks || tracks.length === 0) {
    body.append(EmptyState("insights", t("pl_intel_unavailable")));
    return;
  }

  const r = analyzePlaylist(tracks, signals, Date.now());
  const loc = locale();
  const kpi = (val: string, lbl: string) => h("div", { class: "ob-kpi" }, h("span", { class: "ob-kpi-val" }, val), h("span", { class: "ob-kpi-lbl" }, lbl));

  body.append(
    h("p", { style: "margin:0;color:var(--ob-subtext)" }, t("pl_intel_desc")),
    h("div", { class: "ob-kpi-grid" },
      kpi(String(r.trackCount), t("pl_intel_tracks")),
      kpi(formatDuration(r.totalMs, loc), t("pl_intel_duration")),
      kpi(formatPercent(r.diversity, loc), t("pl_intel_diversity")),
      kpi(String(r.neverObserved), t("pl_intel_never")),
    ),
    h("div", { class: "ob-card" },
      h("div", { class: "ob-card-title" }, t("pl_intel_duplicates"), h("span", { class: "ob-badge" }, tp("duplicates", r.duplicates.length))),
      r.duplicates.length === 0
        ? h("div", null, t("pl_intel_no_duplicates"))
        : h("div", { class: "ob-rank-list" }, ...r.duplicates.slice(0, 15).map((d) =>
            h("div", { class: "ob-queue-row" },
              h("div", { class: "ob-queue-meta" }, h("div", { class: "ob-queue-title" }, `${d.title} ×${d.count}`), h("div", { class: "ob-queue-artist" }, d.artist)),
              h("span", { class: "ob-badge" }, d.reason === "uri" ? t("pl_intel_dup_uri") : t("pl_intel_dup_name")),
            ),
          )),
    ),
    h("div", { class: "ob-chart-grid" },
      h("div", { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("pl_intel_top_artists")),
        ...r.artists.slice(0, 8).map((a) => h("div", { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" }, h("span", null, a.name), h("span", { style: "color:var(--ob-subtext)" }, tp("tracks", a.count)))),
      ),
      h("div", { class: "ob-card" },
        h("div", { class: "ob-card-title" }, t("pl_intel_most_played")),
        ...(r.mostPlayed.length
          ? r.mostPlayed.slice(0, 8).map((x) => h("div", { style: "display:flex;justify-content:space-between;padding:4px 0;font-size:13px" }, h("span", null, x.track.title), h("span", { style: "color:var(--ob-subtext)" }, tp("plays", x.plays))))
          : [h("div", { style: "color:var(--ob-subtext)" }, t("center_insights_none"))]),
      ),
    ),
  );
}
