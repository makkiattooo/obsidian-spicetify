/**
 * Playback modules (11): now-playing (hero), compact-now-playing, large-artwork, playback-controls,
 * playback-progress, queue, up-next, lyrics, connect-devices, sleep-timer, focus-session.
 */
import { replace, h, safeImageUrl } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtClock, fmtDuration } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import { t } from "../../i18n/index.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { artwork, emptyBlock, mediaRow, skeleton } from "../kit.ts";
import { activeLineIndex, isInstrumental, ProgressClock } from "../../playback/lyricsSync.ts";
import type { LyricsResult } from "../../platform/spotify.ts";
import { artistNames, defineModule } from "./shared.ts";

function onSong(ctx: ModuleRenderContext, scope: Scope, draw: () => void, extra: ("playpause" | "queue")[] = ["playpause"]): void {
  scope.add(ctx.deps.platform.events.on("song", draw));
  for (const ev of extra) scope.add(ctx.deps.platform.events.on(ev, draw));
}

function ppButton(ctx: ModuleRenderContext, paused: boolean, big = false): HTMLButtonElement {
  return h("button", { className: `oh-btn-icon oh-btn-play${big ? " is-big" : ""}`, type: "button", "aria-label": paused ? t("home.action.play") : t("home.action.pause"), onClick: () => ctx.deps.platform.togglePlay() },
    icon(paused ? "play" : "pause", { size: big ? 28 : 20, fill: true }));
}

function iconBtn(label: string, ic: Parameters<typeof icon>[0], onClick: () => void, active = false): HTMLButtonElement {
  return h("button", { className: `oh-btn-icon${active ? " is-active" : ""}`, type: "button", "aria-label": label, "aria-pressed": active ? "true" : undefined, title: label, onClick }, icon(ic, { size: 20 }));
}

export const PLAYBACK_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "now-playing", category: "playback", pattern: "playback", name: "Now Playing", icon: "play",
    size: [7, 4, 4, 3, 12, 6], config: [{ key: "showAlbum", label: "cfg.showAlbum", type: "boolean" }], defaults: { showAlbum: true }, deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:now-playing");
      const root = h("div", { className: "oh-hero" });
      replace(ctx.container, root);
      let fillEl: HTMLElement | null = null, curEl: HTMLElement | null = null, durEl: HTMLElement | null = null;
      const update = (ms?: number) => {
        const pos = ms ?? ctx.deps.platform.progress();
        const dur = ctx.deps.platform.duration();
        if (fillEl) fillEl.style.width = dur > 0 ? `${Math.min(100, (pos / dur) * 100)}%` : "0%";
        if (curEl) curEl.textContent = fmtClock(pos);
        if (durEl) durEl.textContent = fmtClock(dur);
      };
      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        const tr = snap.track;
        if (!tr) {
          fillEl = curEl = durEl = null;
          root.style.removeProperty("--oh-hero-art");
          replace(root, emptyBlock(t("home.mod.nothingPlaying"), "album"));
          return;
        }
        const url = safeImageUrl(tr.image);
        if (url) root.style.setProperty("--oh-hero-art", `url("${url}")`); else root.style.removeProperty("--oh-hero-art");
        fillEl = h("div", { className: "oh-prog-fill" });
        curEl = h("span", { className: "oh-prog-time" }, "0:00");
        durEl = h("span", { className: "oh-prog-time" }, "0:00");
        const bar = h("div", { className: "oh-prog", role: "slider", "aria-label": t("home.mod.progress"), tabIndex: 0, onClick: (e: Event) => {
          const r = bar.getBoundingClientRect(); const dur = ctx.deps.platform.duration();
          if (r.width > 0 && dur > 0) ctx.deps.platform.seek(Math.round(Math.max(0, Math.min(1, ((e as MouseEvent).clientX - r.left) / r.width)) * dur));
        } }, fillEl);
        const albumPath = tr.albumUri ? ctx.deps.platform.uriToPath(tr.albumUri) : null;
        replace(root,
          artwork(url, "oh-art-hero", "album"),
          h("div", { className: "oh-hero-body" },
            h("span", { className: "oh-hero-kicker" }, snap.isPaused ? t("home.mod.paused") : t("home.mod.nowPlaying")),
            h("h2", { className: "oh-hero-title oh-clamp2" }, tr.title),
            h("p", { className: "oh-hero-artist oh-trunc" }, artistNames(tr)),
            ctx.instance.config.showAlbum !== false && tr.album ? h("p", { className: "oh-hero-album oh-trunc" }, tr.album) : null,
            h("div", { className: "oh-prog-wrap" }, curEl, bar, durEl),
            h("div", { className: "oh-hero-controls" },
              h("div", { className: "oh-hero-transport" },
                iconBtn(t("home.action.shuffle"), "shuffle", () => ctx.deps.platform.toggleShuffle(), snap.shuffle),
                iconBtn(t("home.action.previous"), "prev", () => ctx.deps.platform.prev()),
                ppButton(ctx, snap.isPaused, true),
                iconBtn(t("home.action.next"), "next", () => ctx.deps.platform.next()),
                iconBtn(t("home.action.repeat"), snap.repeat === 2 ? "repeatOne" : "repeat", () => ctx.deps.platform.cycleRepeat(), snap.repeat > 0)),
              h("span", { className: "oh-spacer" }),
              h("div", { className: "oh-hero-actions" },
                albumPath ? h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => ctx.deps.platform.navigate(albumPath) }, icon("album", { size: 16 }), h("span", {}, t("home.action.openAlbum"))) : null,
                h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => ctx.deps.openCinematic() }, icon("cinematic", { size: 16 }), h("span", {}, t("home.action.cinematic")))))));
        update();
        // duration/position can settle a moment after the track-change event: re-sync from the same state the native bar reads
        scope.timeout(() => update(), 350);
        scope.timeout(() => update(), 1500);
      };
      draw();
      onSong(ctx, scope, draw);
      scope.add(ctx.deps.platform.events.on("progress", update));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "compact-now-playing", category: "playback", pattern: "playback", name: "Compact Now Playing", icon: "dock",
    size: [4, 1, 3, 1, 12, 2], deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:compact-now");
      const root = h("div", { className: "oh-compact" });
      replace(ctx.container, root);
      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        const tr = snap.track;
        if (!tr) { replace(root, h("span", { className: "oh-muted" }, t("home.mod.nothingPlaying"))); return; }
        replace(root, artwork(tr.image, "oh-art-row", "album"),
          h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-title oh-trunc" }, tr.title), h("span", { className: "oh-row-sub oh-trunc" }, artistNames(tr))),
          ppButton(ctx, snap.isPaused), iconBtn(t("home.action.next"), "next", () => ctx.deps.platform.next()));
      };
      draw(); onSong(ctx, scope, draw);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "large-artwork", category: "playback", pattern: "playback", name: "Large Artwork", icon: "album",
    size: [4, 4, 2, 2, 8, 8], config: [{ key: "showCaption", label: "cfg.showCaption", type: "boolean" }], defaults: { showCaption: true }, deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:large-art");
      const root = h("div", { className: "oh-bigart" });
      replace(ctx.container, root);
      const draw = () => {
        const tr = ctx.deps.platform.snapshot().track;
        const url = safeImageUrl(tr?.image);
        if (!tr || !url) { replace(root, emptyBlock(t("home.mod.noArtwork"), "album")); return; }
        replace(root, h("img", { src: url, alt: tr.title }),
          ctx.instance.config.showCaption !== false ? h("div", { className: "oh-bigart-cap" }, h("strong", { className: "oh-trunc" }, tr.title), h("span", { className: "oh-trunc" }, artistNames(tr))) : null);
      };
      draw(); onSong(ctx, scope, draw, []);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "playback-controls", category: "playback", pattern: "playback", name: "Playback Controls", icon: "audio",
    size: [4, 1, 3, 1, 8, 2], deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:controls");
      const root = h("div", { className: "oh-controls" });
      replace(ctx.container, root);
      const draw = () => {
        const s = ctx.deps.platform.snapshot();
        replace(root, iconBtn(t("home.action.shuffle"), "shuffle", () => ctx.deps.platform.toggleShuffle(), s.shuffle),
          iconBtn(t("home.action.previous"), "prev", () => ctx.deps.platform.prev()), ppButton(ctx, s.isPaused),
          iconBtn(t("home.action.next"), "next", () => ctx.deps.platform.next()),
          iconBtn(t("home.action.repeat"), s.repeat === 2 ? "repeatOne" : "repeat", () => ctx.deps.platform.cycleRepeat(), s.repeat > 0));
      };
      draw(); onSong(ctx, scope, draw);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "playback-progress", category: "playback", pattern: "playback", name: "Playback Progress", icon: "clock",
    size: [6, 1, 3, 1, 12, 2], deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:progress");
      const cur = h("span", { className: "oh-prog-time" }, "0:00"), dur = h("span", { className: "oh-prog-time" }, "0:00");
      const fill = h("div", { className: "oh-prog-fill" });
      const bar = h("div", { className: "oh-prog", role: "slider", "aria-label": t("home.mod.progress"), tabIndex: 0, onClick: (e: Event) => {
        const r = bar.getBoundingClientRect(); const d = ctx.deps.platform.duration();
        if (r.width > 0 && d > 0) ctx.deps.platform.seek(Math.round(Math.max(0, Math.min(1, ((e as MouseEvent).clientX - r.left) / r.width)) * d));
      } }, fill);
      replace(ctx.container, h("div", { className: "oh-prog-wrap is-solo" }, cur, bar, dur));
      const update = (ms?: number) => {
        const pos = ms ?? ctx.deps.platform.progress(), d = ctx.deps.platform.duration();
        cur.textContent = fmtClock(pos); dur.textContent = fmtClock(d);
        fill.style.width = d > 0 ? `${Math.min(100, (pos / d) * 100)}%` : "0%";
      };
      update();
      scope.add(ctx.deps.platform.events.on("progress", update));
      scope.add(ctx.deps.platform.events.on("song", () => update()));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "queue", category: "playback", pattern: "tracks", name: "Queue", icon: "queue",
    size: [5, 4, 3, 2, 12, 8], config: [{ key: "limit", label: "cfg.limit", type: "number", min: 3, max: 30, step: 1 }], defaults: { limit: 8 }, deps: ["queue"],
    render(ctx) {
      const scope = new Scope("mod:queue");
      const list = h("div", { className: "oh-list" });
      replace(ctx.container, list);
      const draw = () => {
        const items = ctx.deps.platform.queue().next.slice(0, Number(ctx.instance.config.limit) || 8);
        if (!items.length) { replace(list, emptyBlock(t("home.mod.queueEmpty"), "queue")); return; }
        replace(list, ...items.map((tr, i) => mediaRow({ rank: i + 1, title: tr.title, subtitle: artistNames(tr), trailing: fmtClock(tr.durationMs), image: tr.image, onOpen: () => ctx.deps.platform.play(tr.uri), onPlay: () => ctx.deps.platform.play(tr.uri) })));
      };
      draw(); onSong(ctx, scope, draw, ["queue"]);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "up-next", category: "playback", pattern: "playback", name: "Up Next", icon: "next",
    size: [4, 2, 3, 1, 8, 3], deps: ["queue"],
    render(ctx) {
      const scope = new Scope("mod:up-next");
      const root = h("div", { className: "oh-compact" });
      replace(ctx.container, root);
      const draw = () => {
        const next = ctx.deps.platform.queue().model.next;
        if (!next) { replace(root, h("span", { className: "oh-muted" }, t("home.mod.noUpcoming"))); return; }
        replace(root, artwork(next.image, "oh-art-row", "queue"),
          h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-sub" }, t("home.mod.upNext")), h("span", { className: "oh-row-title oh-trunc" }, next.title), h("span", { className: "oh-row-sub oh-trunc" }, artistNames(next))),
          iconBtn(t("home.action.next"), "next", () => ctx.deps.platform.next()));
      };
      draw(); onSong(ctx, scope, draw, ["queue"]);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "lyrics", category: "playback", pattern: "lyrics", name: "Lyrics", icon: "lyrics",
    size: [4, 5, 3, 3, 8, 8], deps: ["playback", "lyrics"],
    render(ctx) {
      const scope = new Scope("mod:lyrics");
      const root = h("div", { className: "oh-lyrics" });
      replace(ctx.container, root);

      const clock = new ProgressClock();
      let req = 0;
      let currentUri = "";
      let currentRes: LyricsResult | null = null;
      let scrollEl: HTMLElement | null = null;
      let resumeBtn: HTMLButtonElement | null = null;
      let lineEls: HTMLButtonElement[] = [];
      let lastActiveIdx = -2;
      let manualScroll = false;
      let syncTimer: (() => void) | null = null;

      const stopSync = () => {
        syncTimer?.();
        syncTimer = null;
      };

      const tick = (forceScroll = false) => {
        if (!currentRes || currentRes.status !== "synced" || !lineEls.length) return;
        const ms = clock.get();
        const offset = ctx.deps.store.get().cinematicOffsetMs ?? 0;
        const idx = activeLineIndex(currentRes.lines, ms, offset);
        if (idx === lastActiveIdx && !forceScroll) return;
        lastActiveIdx = idx;
        for (let i = 0; i < lineEls.length; i++) {
          lineEls[i].classList.toggle("is-active", i === idx);
          lineEls[i].classList.toggle("is-past", idx >= 0 && i < idx);
        }
        if (!manualScroll && scrollEl && idx >= 0 && !isInstrumental(currentRes.lines, idx, ms)) {
          const el = lineEls[idx];
          const target = Math.max(0, el.offsetTop - scrollEl.clientHeight / 2 + el.clientHeight / 2);
          if (typeof scrollEl.scrollTo === "function") {
            scrollEl.scrollTo({ top: target, behavior: forceScroll ? "auto" : "smooth" });
          } else {
            scrollEl.scrollTop = target;
          }
        }
      };

      const load = async (force = false) => {
        const snap = ctx.deps.platform.snapshot();
        const tr = snap.track;
        if (!tr) {
          req++;
          stopSync();
          currentUri = "";
          currentRes = null;
          lineEls = [];
          scrollEl = null;
          resumeBtn = null;
          replace(root, emptyBlock(t("home.mod.lyricsPlay"), "lyrics"));
          return;
        }
        if (!force && tr.uri === currentUri && currentRes && currentRes.status !== "error") {
          clock.set(ctx.deps.platform.progress(), !snap.isPaused);
          tick();
          return;
        }
        const my = ++req;
        stopSync();
        currentUri = tr.uri;
        currentRes = null;
        lineEls = [];
        scrollEl = null;
        resumeBtn = null;
        lastActiveIdx = -2;
        manualScroll = false;

        replace(
          root,
          h(
            "div",
            { className: "oh-lyrics-loading", role: "status", "aria-live": "polite" },
            skeleton(4),
            h("span", { className: "oh-muted" }, t("home.mod.lyricsLoading")),
          ),
        );

        const res = await ctx.deps.platform.lyrics(tr.uri, tr);
        if (my !== req) return;
        currentRes = res;

        if (res.status === "unavailable") {
          replace(root, emptyBlock(t("home.mod.lyricsUnavailable"), "lyrics"));
          return;
        }
        if (res.status === "error") {
          replace(
            root,
            h(
              "div",
              { className: "oh-empty oh-lyrics-error" },
              icon("error", { size: 28 }),
              h("p", {}, t("home.mod.lyricsError")),
              h(
                "button",
                { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => void load(true) },
                icon("refresh", { size: 16 }),
                h("span", {}, t("home.mod.lyricsRetry")),
              ),
            ),
          );
          return;
        }
        if (res.status !== "synced" && res.status !== "unsynced") {
          replace(root, emptyBlock(t("home.mod.lyricsNone"), "lyrics"));
          return;
        }

        const isSynced = res.status === "synced";
        lineEls = res.lines.map((l) =>
          h(
            "button",
            {
              className: `oh-lyric-line${isSynced ? " is-synced" : ""}`,
              type: "button",
              onClick: () => {
                if (!isSynced) return;
                manualScroll = false;
                if (resumeBtn) resumeBtn.hidden = true;
                ctx.deps.platform.seek(l.startMs);
                clock.set(l.startMs, !ctx.deps.platform.snapshot().isPaused);
                tick(true);
              },
            },
            l.text || "♪",
          ),
        );

        scrollEl = h("div", { className: "oh-lyrics-scroll" }, ...lineEls);
        resumeBtn = isSynced
          ? h(
              "button",
              {
                className: "oh-btn oh-btn-ghost oh-lyrics-resume",
                type: "button",
                hidden: true,
                onClick: () => {
                  manualScroll = false;
                  if (resumeBtn) resumeBtn.hidden = true;
                  tick(true);
                },
              },
              icon("refresh", { size: 16 }),
              h("span", {}, t("center_lyrics_resume")),
            )
          : null;

        if (isSynced) {
          const onUserScroll = () => {
            manualScroll = true;
            if (resumeBtn) resumeBtn.hidden = false;
          };
          scrollEl.addEventListener("wheel", onUserScroll, { passive: true });
          scrollEl.addEventListener("touchmove", onUserScroll, { passive: true });
        }

        const header = !isSynced
          ? h("div", { className: "oh-lyrics-bar" }, h("span", { className: "oh-badge" }, t("center_lyrics_unsynced")))
          : resumeBtn
            ? h("div", { className: "oh-lyrics-bar" }, resumeBtn)
            : null;

        replace(root, header, scrollEl);

        if (isSynced) {
          const latest = ctx.deps.platform.snapshot();
          clock.set(ctx.deps.platform.progress(), !latest.isPaused);
          tick(true);
          syncTimer = scope.interval(() => tick(), 200);
        }
      };

      void load();
      scope.add(ctx.deps.platform.events.on("song", () => void load()));
      scope.add(
        ctx.deps.platform.events.on("playpause", (snap) => {
          if (snap.track?.uri && snap.track.uri !== currentUri) {
            void load();
            return;
          }
          clock.set(ctx.deps.platform.progress(), !snap.isPaused);
          tick();
        }),
      );
      scope.add(
        ctx.deps.platform.events.on("progress", (ms) => {
          clock.set(ms, !ctx.deps.platform.snapshot().isPaused);
          tick();
        }),
      );
      return () => {
        req++;
        stopSync();
        scope.dispose();
      };
    },
  }),

  defineModule({
    type: "connect-devices", category: "playback", pattern: "utility", name: "Spotify Connect", icon: "connect",
    size: [4, 3, 3, 2, 6, 6], deps: ["connect"],
    render(ctx) {
      const scope = new Scope("mod:connect");
      const root = h("div", { className: "oh-list" }, skeleton(2));
      replace(ctx.container, root);
      const deviceTypeLabel = (raw: string): string => {
        const key = `device.type.${raw.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        const label = t(key);
        return label !== key ? label : t("device.type.unknown");
      };
      const load = async () => {
        const devices = await ctx.deps.platform.connectDevices();
        if (!devices.length) { replace(root, emptyBlock(t("home.mod.noDevices"), "connect")); return; }
        replace(root, ...devices.map((d) => h("button", { className: `oh-device${d.active ? " is-active" : ""}`, type: "button", disabled: d.disabled, onClick: async () => {
          const ok = await ctx.deps.platform.connectTransfer(d);
          if (!ok) ctx.deps.platform.notify(t("dock_transfer_failed"), true);
          ctx.deps.history.tracker.deviceChanged(Date.now());
          void load();
        } },
          icon("connect", { size: 20 }), h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-title oh-trunc" }, d.name), h("span", { className: "oh-row-sub" }, deviceTypeLabel(d.type))),
          d.active ? h("span", { className: "oh-badge" }, t("home.mod.active")) : null)));
      };
      void load();
      scope.interval(() => void load(), 15_000);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "sleep-timer", category: "playback", pattern: "timer", name: "Sleep Timer", icon: "timer",
    size: [4, 2, 3, 2, 6, 4], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:sleep");
      const root = h("div", { className: "oh-timer" });
      replace(ctx.container, root);
      const draw = () => {
        const rem = ctx.deps.timer.remainingMs(); const active = rem > 0;
        replace(root, h("span", { className: "oh-timer-value" }, active ? fmtDuration(rem) : t("home.mod.off")),
          h("div", { className: "oh-chips" },
            ...[15, 30, 45, 60].map((min) => h("button", { className: "oh-chip", type: "button", onClick: () => { ctx.deps.timer.startMinutes(min); draw(); } }, `${min} ${t("home.unit.min")}`)),
            active ? h("button", { className: "oh-chip is-danger", type: "button", onClick: () => { ctx.deps.timer.cancel(); draw(); } }, t("home.action.cancel")) : null));
      };
      draw(); scope.interval(draw, 1000);
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "focus-session", category: "playback", pattern: "timer", name: "Focus Session", icon: "focus",
    size: [4, 3, 3, 2, 6, 4], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:focus");
      const root = h("div", { className: "oh-timer" });
      replace(ctx.container, root);
      const draw = () => {
        const active = ctx.deps.focus.isActive; const cfg = ctx.deps.store.get();
        replace(root, h("span", { className: "oh-timer-value" }, active ? t("home.mod.active") : t("home.mod.ready")),
          h("span", { className: "oh-muted" }, t("home.mod.focusCycle", { focus: cfg.focusLength, brk: cfg.focusBreak })),
          h("button", { className: `oh-btn ${active ? "oh-btn-primary" : "oh-btn-secondary"}`, type: "button", onClick: () => { ctx.deps.focus.toggle(); draw(); } }, active ? t("home.mod.endFocus") : t("home.mod.startFocus")));
      };
      draw(); scope.interval(draw, 2000);
      return () => scope.dispose();
    },
  }),
];
