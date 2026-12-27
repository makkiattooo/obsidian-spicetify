/**
 * Playlist editor and people. Everything is written through Spotify's own APIs (details, cover upload, permissions, profile);
 * nothing is kept in Obsidian, and every switch shows what Spotify answers, not what was clicked.
 */
import { h, replace, safeImageUrl, sanitizeText } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t, tp } from "../i18n/index.ts";
import { Button, Switch, confirmDialog, openModal } from "../components/ui.ts";
import { platformService } from "../platform/services.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
/** The largest cover Spotify stores, and the size it accepts. */
const SIDE = 640, MAX_BYTES = 256 * 1024, MAX_FILE = 20 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const decode = (v: unknown): string => String(v ?? "").replace(/&(amp|quot|#39|#x27);/g, (_, e) => ({ amp: "&", quot: '"', "#39": "'", "#x27": "'" } as Record<string, string>)[e]);

export interface Member { username: string; name: string; image: string; owner: boolean; contributor: boolean; songs: number }
export interface Members { list: Member[]; base: string; canAdminister: boolean }

export async function playlistMembers(uri: string): Promise<Members | null> {
  const api = platformService("PlaylistPermissionsAPI");
  if (typeof api?.getMembers !== "function") return null;
  const r = await api.getMembers(uri);
  const list: Member[] = (r?.members ?? []).map((m: any) => {
    const u = m?.user ?? {}, username = String(u.username ?? String(u.uri ?? "").split(":").pop() ?? "");
    return { username, name: sanitizeText(u.displayName ?? u.name ?? username, 100), image: safeImageUrl(u.images?.[0]?.url ?? u.image?.url ?? ""), owner: m.isOwner === true, contributor: m.permissionLevel === "CONTRIBUTOR", songs: Number(m.songsAdded) || 0 };
  });
  return { list, base: String(r?.basePermissionLevel ?? "UNKNOWN"), canAdminister: r?.capabilities?.canAdministratePermissions === true };
}

export async function inviteLink(uri: string): Promise<string> {
  const token = (await platformService("PlaylistPermissionsAPI").getPermissionGrant(uri, "CONTRIBUTOR"))?.token;
  if (!token) throw new Error("no invite token");
  return `https://open.spotify.com/playlist/${uri.split(":")[2]}?pt=${encodeURIComponent(token)}`;
}

export const roleOf = (m: Member): string => t(m.owner ? "people.owner" : m.contributor ? "people.contributor" : "people.listener");

/** Who is on the playlist, and what the signed-in user may do about it. */
export function openPeople(platform: SpotifyPlatform, uri: string, onChange: () => void = () => {}): void {
  const body = h("div", { class: "ob-people" }, h("p", { class: "ob-muted" }, t("loading")));
  const close = openModal({ title: t("people.title"), body });
  const paint = async () => {
    const got = await playlistMembers(uri);
    if (!got) { replace(body, h("p", { class: "ob-muted" }, t("menu.unsupported"))); return; }
    const invite = got.canAdminister ? Button(t("menu.invite"), () => void inviteLink(uri).then(async (url) => { await P().ClipboardAPI.copy(url); platform.notify(t("people.linkCopied")); }).catch(() => platform.notify(t("page.changeFailed"), true)), { iconName: "friends", variant: "primary" }) : null;
    replace(body,
      ...got.list.map((m) => h("div", { class: "ob-person" },
        m.image ? h("img", { src: m.image, alt: "" }) : h("span", { class: "ob-person-none" }, icon("account", { size: 20 })),
        h("span", { class: "ob-person-txt" }, h("strong", null, m.name), h("small", null, [roleOf(m), m.songs ? tp("tracks", m.songs) : ""].filter(Boolean).join(" · "))),
        got.canAdminister && !m.owner && m.contributor ? Button(t("people.remove"), () => void confirmDialog(t("people.remove"), t("people.removeAsk", { name: m.name }), true).then(async (yes) => {
          if (!yes) return;
          try { await platformService("PlaylistPermissionsAPI").removeMember(uri, m.username); onChange(); openPeople(platform, uri, onChange); }
          catch { platform.notify(t("page.changeFailed"), true); }
        }), { variant: "danger" }) : null)),
      got.list.length ? null : h("p", { class: "ob-muted" }, t("people.none")),
      invite,
      h("p", { class: "ob-hint" }, t(got.canAdminister ? "people.hint" : "people.readOnly")));
    // the confirmation above replaces this dialog's layer: keep a single people dialog
  };
  void paint().catch(() => replace(body, h("p", { class: "ob-muted" }, t("page.changeFailed"))));
  body.addEventListener("click", (e) => { if ((e.target as Element).closest(".ob-person button")) close(); });
}

/** A square crop of the chosen picture: drag to move, slider to zoom. The canvas is exactly what gets uploaded. */
function cropper(img: HTMLImageElement): { el: HTMLElement; blob: () => Promise<Blob> } {
  const canvas = h("canvas", { class: "ob-crop", width: String(SIDE), height: String(SIDE), tabindex: "0", "aria-label": t("cover.crop") }) as HTMLCanvasElement;
  let zoom = 1, x = 0.5, y = 0.5;
  const draw = () => {
    const side = Math.min(img.naturalWidth, img.naturalHeight) / zoom;
    canvas.getContext("2d")?.drawImage(img, (img.naturalWidth - side) * x, (img.naturalHeight - side) * y, side, side, 0, 0, SIDE, SIDE);
  };
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const pan = (dx: number, dy: number) => {
    const side = Math.min(img.naturalWidth, img.naturalHeight) / zoom, scale = side / (canvas.clientWidth || SIDE);
    if (img.naturalWidth > side) x = clamp(x - (dx * scale) / (img.naturalWidth - side));
    if (img.naturalHeight > side) y = clamp(y - (dy * scale) / (img.naturalHeight - side));
    draw();
  };
  let last: { x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (!last) return; pan(e.clientX - last.x, e.clientY - last.y); last = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", () => { last = null; });
  canvas.addEventListener("keydown", (e) => {
    const step = ({ ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] } as Record<string, [number, number]>)[e.key];
    if (step) { e.preventDefault(); pan(...step); }
  });
  const range = h("input", { type: "range", min: "1", max: "4", step: "0.01", value: "1", "aria-label": t("cover.zoom"), onInput: (e: Event) => { zoom = Number((e.target as HTMLInputElement).value) || 1; draw(); } });
  draw();
  return {
    el: h("div", { class: "ob-crop-wrap" }, canvas, h("label", { class: "ob-inline" }, t("cover.zoom"), range), h("p", { class: "ob-hint" }, t("cover.cropHint"))),
    blob: async () => {
      // the best quality that still fits what Spotify accepts
      for (let q = 0.92; q > 0.3; q -= 0.1) {
        const b = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", q));
        if (b && b.size <= MAX_BYTES) return b;
      }
      throw new Error("picture cannot be made small enough");
    },
  };
}

export function openPlaylistEditor(platform: SpotifyPlatform, uri: string, now: { name: string; description: string; image?: string }, done: () => void): void {
  const api = P()?.PlaylistAPI;
  const name = h("input", { type: "text", class: "ob-input", maxlength: "100", value: now.name, "aria-label": t("page.name") }) as HTMLInputElement;
  const desc = h("textarea", { class: "ob-input", rows: "4", maxlength: "300", "aria-label": t("page.description") }, now.description) as HTMLTextAreaElement;
  const status = h("p", { class: "ob-muted", role: "status" });
  const art = h("div", { class: "ob-cover" });
  const access = h("div", { class: "ob-form" });
  let crop: ReturnType<typeof cropper> | null = null, removeCover = false, image = safeImageUrl(now.image ?? ""), busy = false;
  const canUpload = typeof api?.uploadImage === "function" && typeof api?.updateDetails === "function";

  const file = h("input", { type: "file", accept: TYPES.join(","), hidden: true, onChange: () => void take((file as HTMLInputElement).files?.[0]) }) as HTMLInputElement;
  const paintArt = () => {
    replace(art,
      crop ? crop.el : h("div", { class: "ob-cover-now" }, image && !removeCover ? h("img", { src: image, alt: t("cover.current") }) : icon("playlist", { size: 40 })),
      canUpload ? h("div", { class: "ob-inline ob-cover-tools" },
        Button(t("cover.choose"), () => file.click(), { iconName: "edit" }),
        crop || removeCover ? Button(t("cover.keep"), () => { crop = null; removeCover = false; paintArt(); }) : Button(t("cover.auto"), () => { removeCover = true; paintArt(); }, { iconName: "reset" })) : h("p", { class: "ob-hint" }, t("menu.unsupported")),
      removeCover ? h("p", { class: "ob-hint" }, t("cover.autoHint")) : canUpload && !crop ? h("p", { class: "ob-hint" }, t("cover.drop")) : null,
      file);
  };
  async function take(f: File | undefined | null): Promise<void> {
    file.value = "";
    if (!f) return;
    if (!TYPES.includes(f.type)) { status.textContent = t("cover.badType"); return; }
    if (f.size > MAX_FILE) { status.textContent = t("cover.tooBig"); return; }
    const img = new Image(), url = URL.createObjectURL(f);
    try {
      img.src = url;
      await img.decode();
      if (Math.min(img.naturalWidth, img.naturalHeight) < 200) { status.textContent = t("cover.tooSmall"); return; }
      crop = cropper(img); removeCover = false; status.textContent = "";
      paintArt();
    } catch { status.textContent = t("cover.badType"); }
    finally { URL.revokeObjectURL(url); }
  }
  art.addEventListener("dragover", (e) => { if (!canUpload) return; e.preventDefault(); art.classList.add("is-over"); });
  art.addEventListener("dragleave", () => art.classList.remove("is-over"));
  art.addEventListener("drop", (e) => { e.preventDefault(); art.classList.remove("is-over"); if (canUpload) void take(e.dataTransfer?.files?.[0]); });

  /* who can open it, and whether it is on the profile: each is applied at once and re-read from Spotify */
  const paintAccess = async (): Promise<void> => {
    const [meta, members] = await Promise.all([api?.getMetadata?.(uri), playlistMembers(uri).catch(() => null)]);
    const rows: HTMLElement[] = [];
    const toggle = (label: string, on: boolean, write: (v: boolean) => Promise<unknown>) => {
      rows.push(h("div", { class: "ob-inline ob-access-row" }, h("span", null, label), Switch(on, label, (v) => { void write(v).catch(() => platform.notify(t("page.changeFailed"), true)).then(() => setTimeout(() => void paintAccess(), 600)); })));
    };
    const perms = platformService("PlaylistPermissionsAPI");
    if (members?.canAdminister && typeof perms?.setBasePermission === "function" && (members.base === "BLOCKED" || members.base === "VIEWER")) toggle(t("edit.public"), members.base === "VIEWER", (v) => perms.setBasePermission(uri, v ? "VIEWER" : "BLOCKED"));
    if (meta?.isOwnedBySelf && typeof meta.isPublished === "boolean" && typeof api?.setPublishedState === "function") toggle(t("edit.profile"), meta.isPublished, (v) => api.setPublishedState(uri, v));
    replace(access, ...rows);
  };

  const save = async (): Promise<void> => {
    if (busy) return;
    const n = name.value.trim(), d = desc.value.trim();
    if (!n) { status.textContent = t("edit.needName"); name.focus(); return; }
    busy = true;
    try {
      if (crop) {
        status.textContent = t("cover.uploading");
        const token = await api.uploadImage(await crop.blob());
        status.textContent = t("edit.saving");
        await api.updateDetails(uri, { name: n, description: d, imageUploadToken: token });
      } else {
        status.textContent = t("edit.saving");
        if (removeCover) await api.updateDetails(uri, { name: n, description: d, imageUploadToken: null });
        else if (typeof api.updateDetails === "function") await api.updateDetails(uri, { name: n, description: d });
        else await api.setAttributes(uri, { name: n, description: d });
      }
      close();
      platform.notify(t("page.detailsSaved"));
      done();
    } catch (e) {
      console.warn("[Obsidian] playlist details refused", e);
      status.textContent = t("page.changeFailed");
    } finally { busy = false; }
  };

  const close = openModal({
    title: t("page.edit"), wide: true,
    body: h("div", { class: "ob-edit" }, art, h("div", { class: "ob-form" }, h("label", null, t("page.name"), name), h("label", null, t("page.description"), desc), access, status)),
    actions: [Button(t("cancel"), () => close()), Button(t("save"), () => void save(), { variant: "primary" })],
  });
  paintArt();
  void paintAccess().catch(() => undefined);
  if (!image) void api?.getMetadata?.(uri).then((m: any) => { image = safeImageUrl(m?.images?.find((x: any) => x?.label === "large")?.url ?? m?.images?.[0]?.url ?? ""); if (m?.description && !now.description) desc.value = decode(m.description); paintArt(); }).catch(() => undefined);
}

/** Blend: the invitation and the playlist are Spotify's; Obsidian only asks for the link and offers Spotify's own page. */
export function openBlend(platform: SpotifyPlatform): void {
  const out = h("div", { class: "ob-form" });
  const create = async () => {
    replace(out, h("p", { class: "ob-muted", role: "status" }, t("loading")));
    try {
      const res: any = await (globalThis as any).Spicetify.CosmosAsync.post("https://spclient.wg.spotify.com/blend-invitation/v1/generate");
      const link = String((res?.body ?? res)?.invite ?? "");
      if (!/^https:\/\//.test(link)) throw new Error("no invite link");
      const field = h("input", { type: "text", class: "ob-input", readonly: true, value: link, "aria-label": t("blend.link"), onFocus: (e: Event) => (e.target as HTMLInputElement).select() });
      const copy = () => void P().ClipboardAPI.copy(link).then(() => platform.notify(t("people.linkCopied"))).catch(() => platform.notify(t("page.changeFailed"), true));
      replace(out, field, Button(t("blend.copy"), copy, { variant: "primary" }), h("p", { class: "ob-hint" }, t("blend.after")));
    } catch (e) {
      console.warn("[Obsidian] Blend invitation refused", e);
      replace(out, h("p", { class: "ob-muted" }, t("blend.failed")));
    }
  };
  const close = openModal({
    title: "Blend",
    body: h("div", { class: "ob-form ob-blend" }, h("p", null, t("blend.about")), out),
    actions: [Button(t("blend.native"), () => { close(); platform.navigate("/blend/invitation"); }), Button(t("blend.invite"), () => void create(), { variant: "primary", iconName: "friends" })],
  });
}
