/** Account menu, notifications and friend activity: Obsidian's own panels over the client's own data. */
import { h, replace } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import type { ClientServices, FeedItem } from "../platform/client.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { Button, confirmDialog, EmptyState, IconButton, menuLine, openMenu, openPanel, type MenuItem } from "../components/ui.ts";
import { artwork, skeleton } from "../dashboard/kit.ts";
import { openEntityMenu } from "../components/entityMenu.ts";

export interface PeopleDeps { platform: SpotifyPlatform; store: ConfigStore; client: ClientServices; registry: ActionRegistry; keys: KeyService; onSeen: () => void }

export async function openAccountMenu(anchor: HTMLElement, d: PeopleDeps): Promise<void> {
  const { client, registry: reg, platform } = d;
  const me = await client.me().catch(() => null);
  const act = (ref: string, extra: Partial<MenuItem> = {}): MenuItem => ({ label: reg.label(ref), iconName: reg.get(ref)?.icon, shortcut: d.keys.hint(ref), disabled: !reg.available(ref), onSelect: () => void reg.run(ref, anchor), ...extra });
  const web = (label: string, url: string, iconName: MenuItem["iconName"]): MenuItem => ({ label, iconName, hint: t("acc.browser"), onSelect: () => { window.open(url); } });
  const priv = client.privateSession();
  openMenu([
    ...(me ? [{ label: me.name || me.id, hint: t(me.product === "premium" ? "acc.premium" : "acc.free"), image: me.image || undefined, iconName: "person" as const, onSelect: () => platform.navigate(`/user/${encodeURIComponent(me.id)}`) }, menuLine] : []),
    { label: t("acc.profile"), iconName: "person", onSelect: () => void reg.run("nav.profile") },
    web(t("acc.manage"), "https://www.spotify.com/account/overview/", "account"),
    web(t("acc.subscription"), "https://www.spotify.com/account/subscription/", "star"),
    menuLine,
    act("open.settings"), act("open.spotifySettings"), act("settings.section:shortcuts", { label: t("acc.shortcuts"), iconName: "keyboard" }), act("profile.menu"),
    menuLine,
    ...(priv === null ? [] : [{ label: t("acc.private"), hint: t("acc.privateHint"), iconName: "privacy" as const, active: priv, onSelect: () => void reg.run("account.private") }]),
    act("account.friends"), act("downloads.open"),
    web(t("acc.help"), "https://support.spotify.com/", "help"),
    ...(client.canLogout() ? [menuLine, { label: t("acc.logout"), iconName: "logout" as const, danger: true, onSelect: () => void confirmDialog(t("acc.logout"), t("acc.logoutAsk"), true).then((ok) => { if (ok) client.logout(); }) }] : []),
  ], { anchor, align: "end", label: t("top.item.account") });
}

const day = (iso: string): number => { const x = new Date(iso); x.setHours(0, 0, 0, 0); return x.getTime(); };
/** Group of a date: today, yesterday, this week, this month, or its month. */
export function dateGroup(iso: string, now = Date.now()): string {
  const at = day(iso);
  if (!Number.isFinite(at)) return t("feed.other");
  const today = day(new Date(now).toISOString()), n = Math.round((today - at) / 86_400_000);
  if (n <= 0) return t("feed.today");
  if (n === 1) return t("feed.yesterday");
  if (n < 7) return t("feed.week");
  if (n < 31) return t("feed.month");
  return new Date(at).toLocaleDateString(locale(), { month: "long", year: "numeric" });
}

export function openNotifications(anchor: HTMLElement, d: PeopleDeps): void {
  let kind: "all" | "album" | "episode" = "all", items: FeedItem[] | null = null, bad = false;
  const list = h("div", { class: "ob-feed", "aria-live": "polite" });
  const tabs = h("div", { class: "ob-chips", role: "radiogroup", "aria-label": t("top.item.notifications") });
  const go = (i: FeedItem) => { close(); if (i.kind === "episode") d.platform.navigate(`/episode/${i.uri.split(":")[2]}`); else d.platform.navigate(d.platform.uriToPath(i.uri) ?? "/"); };
  const paint = () => {
    replace(tabs, ...(["all", "album", "episode"] as const).map((k) => h("button", { type: "button", role: "radio", class: `ob-chip${kind === k ? " is-active" : ""}`, "aria-checked": String(kind === k), onClick: () => { kind = k; paint(); } }, t(`feed.${k}`))));
    if (bad) { replace(list, EmptyState("error", t("feed.failed"), "", Button(t("retry"), load))); return; }
    if (!items) { replace(list, skeleton(5)); return; }
    const shown = items.filter((i) => kind === "all" || i.kind === kind);
    if (!shown.length) { replace(list, EmptyState("bell", t("feed.empty"), t("feed.emptyHint"))); return; }
    const out: HTMLElement[] = [];
    let group = "";
    for (const i of shown) {
      const g = i.isNew ? t("feed.new") : dateGroup(i.date);
      if (g !== group) { group = g; out.push(h("h3", null, g)); }
      out.push(h("div", { class: `ob-feed-row${i.isNew ? " is-new" : ""}`, onContextmenu: ((e: MouseEvent) => { e.preventDefault(); openEntityMenu(d, i.uri, e); }) as unknown as EventListener },
        h("button", { type: "button", class: "ob-feed-main", onClick: () => go(i) }, artwork(i.image, "ob-feed-art", i.kind === "episode" ? "play" : "album"),
          h("span", null, h("strong", null, i.name), h("small", null, i.by), h("small", { class: "ob-muted" }, [t(`home.kind.${i.kind}`), i.date ? new Date(i.date).toLocaleDateString(locale(), { day: "numeric", month: "short" }) : ""].filter(Boolean).join(" · ")))),
        IconButton("play", `${t("home.action.play")}: ${i.name}`, () => d.platform.play(i.uri), { size: 20 })));
    }
    replace(list, ...out);
  };
  const load = () => {
    bad = false; items = null; paint();
    d.client.feed().then((l) => { items = l; paint(); void d.client.markSeen(l).then(d.onSeen); }, () => { bad = true; d.platform.remote.allowRetry("client:feed"); paint(); });
  };
  const close = openPanel(anchor, h("div", { class: "ob-feed-wrap" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("top.item.notifications")), IconButton("refresh", t("home.action.refresh"), () => { d.platform.remote.invalidate("client:feed"); load(); }, { size: 16 })), tabs, list), { label: t("top.item.notifications"), width: 420, maxHeight: 720 });
  load();
}

const ago = (ms: number): string => {
  const f = new Intl.RelativeTimeFormat(locale(), { numeric: "auto", style: "short" }), m = Math.round((Date.now() - ms) / 60_000);
  return m < 60 ? f.format(-m, "minute") : m < 1440 ? f.format(-Math.round(m / 60), "hour") : f.format(-Math.round(m / 1440), "day");
};
export function openFriends(anchor: HTMLElement, d: PeopleDeps): void {
  const list = h("div", { class: "ob-feed" }, skeleton(4));
  const load = () => d.client.friends().then((l) => {
    const live = (at: number) => Date.now() - at < 15 * 60_000;
    replace(list, ...(l.length ? l.map((f) => h("div", { class: `ob-feed-row${live(f.at) ? " is-new" : ""}` },
      h("button", { type: "button", class: "ob-feed-main", onClick: () => { close(); d.platform.navigate(`/user/${f.uri.split(":")[2]}`); } }, artwork(f.image, "ob-feed-art is-round", "person", true),
        h("span", null, h("strong", null, f.name), h("small", null, [f.track, f.artist].filter(Boolean).join(" — ")), h("small", { class: "ob-muted" }, [f.context, live(f.at) ? t("friends.now") : ago(f.at)].filter(Boolean).join(" · ")))),
      f.trackUri ? IconButton("play", `${t("home.action.play")}: ${f.track}`, () => d.platform.play(f.trackUri), { size: 20 }) : null)) : [EmptyState("friends", t("friends.empty"), t("friends.emptyHint"))]));
  }, () => { d.platform.remote.allowRetry("client:friends"); replace(list, EmptyState("error", t("friends.failed"), "", Button(t("retry"), load))); });
  const close = openPanel(anchor, h("div", { class: "ob-feed-wrap" }, h("header", { class: "ob-panel-head" }, h("h2", null, t("top.item.friends"))), list), { label: t("top.item.friends"), width: 380, maxHeight: 680 });
  void load();
}
