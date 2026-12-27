/**
 * What an update really takes. A theme cannot write files from inside Spotify, so a manual install is updated by the script of the
 * release, run by the user; only a Marketplace install is updated by loading Spotify again.
 */
import { h } from "../core/dom.ts";
import { t } from "../i18n/index.ts";
import { VERSION } from "../state/config.ts";
import { installMode, stylesheetVersion, UPDATE_COMMAND, ROLLBACK_COMMAND, type ReleaseInfo } from "../core/updater.ts";
import { Button, openModal } from "./ui.ts";

export function openUpdateDialog(latest: ReleaseInfo, notify: (message: string, error?: boolean) => void): void {
  const css = stylesheetVersion(), marketplace = installMode() === "marketplace";
  const url = !marketplace && /Win/i.test(navigator.platform) ? latest.updaterUrl : null;
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => notify(t("copied")), () => notify(t("unavailable"), true));
  const body = h("div", { class: "ob-update" },
    h("p", null, t("update_step_found", { v: latest.version, cur: VERSION })),
    css !== null && css !== VERSION ? h("p", null, t("update_mismatch", { css: css || "< 7.1.1", v: VERSION })) : null,
    h("p", null, t(marketplace ? "update_market" : url ? "update_manual_intro" : "update_other_os")),
    url ? h("ol", null, h("li", null, t("update_step_download")), h("li", null, t("update_step_install")), h("li", null, t("update_step_restart"))) : null,
    url ? h("pre", { class: "ob-update-cmd", tabindex: "0" }, UPDATE_COMMAND) : null,
    url ? h("p", { class: "ob-muted" }, t("update_retry", { cmd: ROLLBACK_COMMAND })) : null);
  openModal({
    title: t("update_how"), body, wide: true,
    actions: [
      Button(t("update_open_release"), () => { window.open(latest.htmlUrl, "_blank", "noopener,noreferrer"); }, { variant: "ghost" }),
      ...(marketplace ? [Button(t("update_reload"), () => window.location.reload(), { variant: "primary", iconName: "refresh" })] : []),
      ...(url ? [Button(t("update_copy_cmd"), () => copy(UPDATE_COMMAND), { variant: "primary", iconName: "copy" })] : []),
    ],
  });
}
