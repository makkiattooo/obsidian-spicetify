/**
 * Playback modules (11): now-playing (hero), compact-now-playing, large-artwork, playback-controls,
 * playback-progress, queue, up-next, lyrics, connect-devices, sleep-timer, focus-session.
 */
import { deviceList } from "../../playback/devices.ts";
import { replace, h, safeImageUrl, setAttr, setText } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtClock, fmtDuration, formatClock } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import { t, tp } from "../../i18n/index.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";
import { artwork, emptyBlock, mediaRow, setArtwork, skeleton } from "../kit.ts";
import { morph } from "../morph.ts";
import { iconBtn, onPlayer, progressBar, transport, type TransportKey } from "../player.ts";
import { activeLineIndex, isInstrumental, markLines, ProgressClock } from "../../playback/lyricsSync.ts";
import type { LyricsResult } from "../../platform/spotify.ts";
import type { Track } from "../../platform/track.ts";
import { openEntityMenu } from "../../components/entityMenu.ts";
import { cap, artistNames, chosen, defineModule, flag, limitField, multiField, refreshPaused, selectField, whenVisible } from "./shared.ts";

const BUTTONS: TransportKey[] = ["shuffle", "prev", "play", "next", "repeat"];

/** Switches a module between its persistent content and an empty state; the content nodes are never rebuilt. */
function swapper(root: HTMLElement, content: Node[], empty: () => HTMLElement): (hasContent: boolean) => void {
  let shown: boolean | null = null;
  return (has) => {
    if (shown === has) return;
    shown = has;
    root.classList.toggle("is-empty", !has);
    replace(root, ...(has ? content : [empty()]));
  };
}

const trackMenu = (ctx: ModuleRenderContext, el: HTMLElement, track: () => Track | null) =>
  el.addEventListener("contextmenu", (e) => {
    const tr = track();
    if (!tr) return;
    e.preventDefault();
    openEntityMenu(ctx.deps, tr.uri, e, tr);
  });

export const PLAYBACK_MODULES: ModuleDefinition[] = [
  defineModule({
    type: "now-playing", category: "playback", pattern: "playback", name: "Now Playing", icon: "play",
    size: [7, 4, 4, 3, 12, 6], config: [flag("showAlbum"), flag("showProgress"), flag("showActions"), flag("backdrop")], defaults: { showAlbum: true, showProgress: true, showActions: true, backdrop: true }, deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:now-playing");
      const p = ctx.deps.platform;
      const c = ctx.instance.config;
      const root = h("div", { className: `oh-hero${c.backdrop === false ? " is-plain" : ""}` });
      replace(ctx.container, root);
      const art = artwork("", "oh-art-hero", "album");
      const kicker = h("span", { className: "oh-hero-kicker" });
      const title = h("h2", { className: "oh-hero-title oh-clamp2" });
      const artist = h("p", { className: "oh-hero-artist oh-trunc" });
      const album = h("p", { className: "oh-hero-album oh-trunc" });
      const next = h("p", { className: "oh-hero-next oh-trunc" });
      const albumBtn = h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => {
        const path = p.uriToPath(p.snapshot().track?.albumUri ?? "");
        if (path) p.navigate(path);
      } }, icon("album", { size: 16 }), h("span", {}, t("home.action.openAlbum")));
      const body = h("div", { className: "oh-hero-body" }, kicker, title, artist, album, next, c.showProgress === false ? null : progressBar(p, scope),
        h("div", { className: "oh-hero-controls" },
          h("div", { className: "oh-hero-transport" }, ...transport(p, scope, ["shuffle", "prev", "play", "next", "repeat"], true)),
          h("span", { className: "oh-spacer" }),
          c.showActions === false ? null : h("div", { className: "oh-hero-actions" }, albumBtn,
            h("button", { className: "oh-btn oh-btn-ghost", type: "button", onClick: () => ctx.deps.openCinematic() }, icon("cinematic", { size: 16 }), h("span", {}, t("home.action.cinematic"))))));
      const show = swapper(root, [art, body], () => emptyBlock(t("home.mod.nothingPlaying"), "album"));
      trackMenu(ctx, root, () => p.snapshot().track);
      const upNext = () => { const n = p.queue().model.next; setText(next, n ? `${t("home.mod.upNext")}: ${n.title} · ${artistNames(n)}` : ""); };
      upNext();
      scope.add(p.events.on("queue", upNext));
      onPlayer(p, scope, (snap) => {
        const tr = snap.track;
        const url = safeImageUrl(tr?.image);
        if (url) root.style.setProperty("--oh-hero-art", `url("${url}")`); else root.style.removeProperty("--oh-hero-art");
        show(!!tr);
        if (!tr) return;
        setArtwork(art, url);
        setText(kicker, t(snap.isPaused ? "home.mod.paused" : "home.mod.nowPlaying"));
        setText(title, tr.title || t("unknown_track"));
        setAttr(title, "title", tr.title);
        setText(artist, artistNames(tr) || t("unknown_artist"));
        setText(album, tr.album);
        album.hidden = ctx.instance.config.showAlbum === false || !tr.album;
        albumBtn.hidden = !tr.albumUri || !p.uriToPath(tr.albumUri);
      });
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "compact-now-playing", category: "playback", pattern: "playback", name: "Compact Now Playing", icon: "dock",
    size: [4, 1, 3, 1, 12, 2], config: [multiField("buttons", "cfg.buttons", "cfg.btn", ...BUTTONS)], defaults: { buttons: ["play", "next"] }, deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:compact-now");
      const p = ctx.deps.platform;
      const root = h("div", { className: "oh-compact" });
      replace(ctx.container, root);
      const art = artwork("", "oh-art-row", "album");
      const title = h("span", { className: "oh-row-title oh-trunc" }), sub = h("span", { className: "oh-row-sub oh-trunc" });
      const show = swapper(root, [art, h("span", { className: "oh-row-meta" }, title, sub), ...transport(p, scope, chosen(ctx, "buttons", BUTTONS) as TransportKey[])], () => h("span", { className: "oh-muted" }, t("home.mod.nothingPlaying")));
      trackMenu(ctx, root, () => p.snapshot().track);
      onPlayer(p, scope, ({ track: tr }) => {
        show(!!tr);
        if (!tr) return;
        setArtwork(art, tr.image);
        setText(title, tr.title);
        setText(sub, artistNames(tr));
      });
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
      const art = artwork("", "oh-art-fill", "album");
      const title = h("strong", { className: "oh-trunc" }), sub = h("span", { className: "oh-trunc" });
      const cap = h("div", { className: "oh-bigart-cap" }, title, sub);
      const show = swapper(root, ctx.instance.config.showCaption !== false ? [art, cap] : [art], () => emptyBlock(t("home.mod.noArtwork"), "album"));
      trackMenu(ctx, root, () => ctx.deps.platform.snapshot().track);
      onPlayer(ctx.deps.platform, scope, ({ track: tr }) => {
        show(!!tr);
        if (!tr) return;
        setArtwork(art, tr.image);
        setText(title, tr.title);
        setText(sub, artistNames(tr));
      });
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "playback-controls", category: "playback", pattern: "playback", name: "Playback Controls", icon: "audio",
    size: [4, 1, 2, 1, 8, 2], config: [multiField("buttons", "cfg.buttons", "cfg.btn", ...BUTTONS)], defaults: { buttons: [...BUTTONS] }, deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:controls");
      replace(ctx.container, h("div", { className: "oh-controls" }, ...transport(ctx.deps.platform, scope, chosen(ctx, "buttons", BUTTONS) as TransportKey[])));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "playback-progress", category: "playback", pattern: "playback", name: "Playback Progress", icon: "clock",
    size: [6, 1, 3, 1, 12, 2], deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:progress");
      replace(ctx.container, progressBar(ctx.deps.platform, scope, true));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "queue", category: "playback", pattern: "tracks", name: "Queue", icon: "queue",
    size: [5, 4, 3, 2, 12, 8], config: [flag("showRank"), flag("showDuration"), flag("showTotal"), limitField(3, 50)], defaults: { limit: 0, showRank: true, showDuration: true, showTotal: true }, deps: ["queue"],
    render(ctx) {
      const scope = new Scope("mod:queue");
      const list = h("div", { className: "oh-list" });
      replace(ctx.container, list);
      const p = ctx.deps.platform;
      const draw = whenVisible(scope, () => {
        const c = ctx.instance.config, next = p.queue().next, items = next.slice(0, cap(ctx));
        const sum = c.showTotal !== false && next.length ? h("p", { className: "oh-muted", "data-key": "sum" }, `${tp("home.unit.tracks", next.length)} · ${fmtDuration(next.reduce((n, x) => n + x.durationMs, 0))}`) : null;
        const seen = new Map<string, number>();
        morph(list, items.length ? [...(sum ? [sum] : []), ...items.map((tr, i) => {
          const id = tr.uid || tr.uri, nth = (seen.get(id) ?? 0) + 1;
          seen.set(id, nth);
          return mediaRow({ key: `${id}#${nth}`, rank: c.showRank === false ? undefined : i + 1, title: tr.title, subtitle: artistNames(tr), trailing: c.showDuration === false ? undefined : fmtClock(tr.durationMs), image: tr.image, onOpen: () => p.play(tr.uri), onPlay: () => p.play(tr.uri), menu: (ev) => openEntityMenu(ctx.deps, tr.uri, ev, tr) });
        })] : [emptyBlock(t("home.mod.queueEmpty"), "queue")]);
      });
      draw();
      scope.add(p.events.on("queue", draw));
      scope.add(p.events.on("song", draw));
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
      const p = ctx.deps.platform;
      const art = artwork("", "oh-art-row", "queue");
      const title = h("span", { className: "oh-row-title oh-trunc" }), sub = h("span", { className: "oh-row-sub oh-trunc" });
      const show = swapper(root, [art, h("span", { className: "oh-row-meta" }, h("span", { className: "oh-row-sub" }, t("home.mod.upNext")), title, sub), iconBtn(t("home.action.next"), "next", () => p.next())], () => h("span", { className: "oh-muted" }, t("home.mod.noUpcoming")));
      trackMenu(ctx, root, () => p.queue().model.next);
      const draw = () => {
        const next = p.queue().model.next;
        show(!!next);
        if (!next) return;
        setArtwork(art, next.image, "queue");
        setText(title, next.title);
        setText(sub, artistNames(next));
      };
      draw();
      scope.add(p.events.on("queue", draw));
      scope.add(p.events.on("song", draw));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "lyrics", category: "playback", pattern: "lyrics", name: "Lyrics", icon: "lyrics",
    size: [4, 5, 3, 3, 12, 10], config: [selectField("size", "cfg.textSize", "cfg.size", "small", "normal", "large"), selectField("align", "cfg.align", "cfg.align", "start", "center")], defaults: { size: "normal", align: "start" }, deps: ["playback", "lyrics"],
    render(ctx) {
      const scope = new Scope("mod:lyrics");
      const root = h("div", { className: `oh-lyrics is-${ctx.instance.config.size ?? "normal"}${ctx.instance.config.align === "center" ? " is-center" : ""}` });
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
        markLines(lineEls, lastActiveIdx, idx, "is-active", "is-past");
        lastActiveIdx = idx;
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

        const res = await ctx.deps.platform.lyrics(tr.uri, tr).catch((e): LyricsResult => { console.warn("[Obsidian] lyrics failed", e); return { status: "error" } as LyricsResult; });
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
          syncTimer = scope.interval(() => { if (!refreshPaused()) tick(); }, 200);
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
      const devices = ctx.deps.platform.devices;
      replace(ctx.container, deviceList(devices, scope));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "sleep-timer", category: "playback", pattern: "timer", name: "Sleep Timer", icon: "timer",
    size: [4, 3, 3, 2, 6, 4], config: [{ key: "minutes", label: "cfg.minutes", type: "text", placeholder: "15, 30, 45, 60" }], defaults: { minutes: "15, 30, 45, 60" }, deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:sleep");
      const times = [...new Set(String(ctx.instance.config.minutes ?? "").split(/[^0-9]+/).map(Number).filter((n) => n >= 1 && n <= 600))].slice(0, 8);
      const timer = ctx.deps.timer;
      const value = h("span", { className: "oh-timer-value" });
      const chip = (label: string, fn: () => void, cls = "") => h("button", { className: `oh-chip${cls}`, type: "button", onClick: fn }, label);
      const endTrack = chip(t("sleep_end_track"), () => timer.startEndOfTrack());
      const cancel = chip(t("home.action.cancel"), () => timer.cancel(), " is-danger");
      replace(ctx.container, h("div", { className: "oh-timer" }, value,
        h("div", { className: "oh-chips" }, ...(times.length ? times : [15, 30, 45, 60]).map((min) => chip(`${min} ${t("home.unit.min")}`, () => timer.startMinutes(min))), endTrack, cancel)));
      const draw = () => {
        const { mode } = timer.get();
        setText(value, mode === "duration" ? formatClock(timer.remainingMs()) : mode === "end_track" ? t("sleep_end_track") : mode === "end_queue" ? t("sleep_end_queue") : t("home.mod.off"));
        value.classList.toggle("is-text", mode === "end_track" || mode === "end_queue");
        endTrack.classList.toggle("is-active", mode === "end_track");
        cancel.hidden = mode === "off";
      };
      draw();
      scope.add(timer.events.on("change", draw));
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "video", category: "playback", pattern: "playback", name: "Video", icon: "video",
    size: [6, 5, 3, 3, 12, 8], deps: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:video"), { platform: p, video } = ctx.deps;
      const stage = h("div", { className: "oh-video" }), cover = artwork("", "oh-video-cover", "album"), hint = h("p", { className: "oh-muted" });
      const sw = h("button", { className: "oh-chip", type: "button", onClick: () => { void video?.toggle(); } });
      const full = h("button", { className: "oh-chip", type: "button", onClick: () => ctx.deps.openCinematic() }, icon("fullscreen", { size: 16 }), t("home.action.cinematic"));
      stage.append(cover);
      replace(ctx.container, h("div", { className: "oh-video-wrap" }, stage, h("div", { className: "oh-chips" }, sw, full, hint)));
      const draw = () => {
        const v = video?.get(), here = !!v?.playing && v.surface === "home";
        setArtwork(cover, p.snapshot().track?.image ?? "");
        stage.classList.toggle("has-video", here);
        sw.hidden = !v?.canVideo && !v?.canAudio;
        sw.disabled = !!v?.switching;
        setText(sw, t(v?.canAudio ? "video.toAudio" : "video.toVideo"));
        setText(hint, here ? "" : v?.playing ? t("video.elsewhere") : v?.canVideo ? "" : t("video.none"));
      };
      if (video) { scope.add(video.offer("home", stage)); scope.add(video.events.on("change", draw)); }
      scope.add(p.events.on("song", draw));
      draw();
      return () => scope.dispose();
    },
  }),

  defineModule({
    type: "focus-session", category: "playback", pattern: "timer", name: "Focus Session", icon: "focus",
    size: [4, 3, 3, 2, 6, 4], deps: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:focus");
      const focus = ctx.deps.focus;
      const value = h("span", { className: "oh-timer-value" }), info = h("span", { className: "oh-muted" });
      const btn = h("button", { className: "oh-btn", type: "button", onClick: () => { focus.toggle(); draw(); } });
      replace(ctx.container, h("div", { className: "oh-timer" }, value, info, btn));
      const draw = () => {
        const v = focus.view(), cfg = ctx.deps.store.get();
        setText(value, v ? formatClock(v.shownMs) : t("home.mod.ready"));
        setText(info, v ? t(v.phase === "break" ? "focus_phase_break" : "focus_phase_focus")
          : cfg.focusTimer === "pomodoro" ? t("home.mod.focusCycle", { focus: cfg.focusLength, brk: cfg.focusBreak })
          : cfg.focusTimer === "custom" ? `${cfg.focusLength} ${t("home.unit.min")}` : t("opt_focus_free"));
        setText(btn, t(v ? "home.mod.endFocus" : "home.mod.startFocus"));
        btn.classList.toggle("oh-btn-primary", !!v);
        btn.classList.toggle("oh-btn-secondary", !v);
      };
      draw();
      scope.interval(() => { if (!refreshPaused()) draw(); }, 1000);
      return () => scope.dispose();
    },
  }),
];
