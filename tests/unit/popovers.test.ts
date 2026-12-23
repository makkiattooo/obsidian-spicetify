import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ToastDock } from "../../src/navigation/toasts.ts";

const css = readFileSync(join(import.meta.dirname, "..", "..", "styles", "04-menus-controls.css"), "utf8");
const rule = (sel: string): string => {
  const i = css.indexOf(sel);
  assert.ok(i >= 0, `missing rule ${sel}`);
  return css.slice(i, css.indexOf("}", i) + 1);
};

describe("native popovers & toasts (regressions found in the real client)", () => {
  it("the generic context-menu card never wraps a list that sits directly in a form (Add to playlist drew a 2nd bordered card)", () => {
    const generic = css.slice(css.indexOf(".main-contextMenu-menu,"), css.indexOf("{", css.indexOf(".main-contextMenu-menu,")));
    assert.ok(generic.includes("#context-menu ul:not(form > ul)"));
    assert.ok(generic.includes('#context-menu [role="menu"]'), "Encore menus (track/album/playlist/sort) share the same surface");
  });

  it("Add to playlist is ONE surface: the form carries border/radius/shadow, the list is transparent and full width", () => {
    const form = rule('#context-menu form:has(> ul[role="menu"]) {');
    assert.ok(/border:\s*1px solid var\(--ob-border-strong\)/.test(form) && /border-radius:\s*var\(--ob-radius-lg\)/.test(form) && /overflow:\s*hidden/.test(form));
    const ul = rule('#context-menu form > ul[role="menu"] {');
    assert.ok(/background:\s*transparent/.test(ul) && /border:\s*0/.test(ul) && /width:\s*100%/.test(ul));
    assert.ok(/overflow-y:\s*auto/.test(ul), "single internal scroll region");
    assert.ok(/border-top:\s*1px solid/.test(rule('#context-menu form:has(> ul[role="menu"]) > div:last-child {')), "footer is part of the surface");
  });

  it("popover-hosted menus: the popover is the surface, the inner menu is not a second card", () => {
    assert.ok(/background-color:\s*var\(--ob-surface-2\)/.test(rule('#context-menu [class*="-popover"] {')));
    const pop = rule('#context-menu [class*="-popover"] {'), menu = rule('#context-menu [role="menu"]:not(form [role="menu"]) {');
    assert.ok(/--ob-menu-bg:\s*transparent/.test(pop) && /--ob-menu-bd:\s*0/.test(pop));
    assert.ok(/background-color:\s*var\(--ob-menu-bg,/.test(menu) && /border:\s*var\(--ob-menu-bd,/.test(menu), "the menu takes its surface from the popover");
  });

  it("popover/menu CSS uses semantic tokens only: no spacing token as a color, no !important in the popover rules", () => {
    const block = css.slice(css.indexOf("#context-menu [class*=\"-popover\"] {"), css.indexOf(".GenericModal,"));
    assert.ok(!/!important/.test(block));
    assert.ok(!/(background|color|border)[^;]*var\(--ob-s[1-8]\)/.test(block.replace(/padding[^;]*;/g, "")));
  });

  it("toasts are positioned from the measured player height only and centred on the whole window (no sidebar-dependent offset), with reduced-motion respected", () => {
    const c = rule(".notistack-SnackbarContainer {");
    assert.ok(c.includes("var(--ob-toast-bottom"));
    const blk = c.slice(c.indexOf(".notistack-SnackbarContainer {"), c.indexOf("}", c.indexOf(".notistack-SnackbarContainer {")));
    assert.ok(/left: 0 !important/.test(blk) && /right: 0 !important/.test(blk) && !/--ob-toast-left|--ob-toast-width/.test(blk), "toast container must span the window");
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce) { .notistack-Snackbar { animation: none; } }"));
  });

  it("ToastDock.barTop uses the highest real player element, ignoring hidden/zero-size ones", () => {
    const els: Record<string, { top: number; width: number; height: number } | null> = {
      ".Root__now-playing-bar": { top: 1098, width: 1900, height: 112 },
      ".main-nowPlayingBar-nowPlayingBar": { top: 1052, width: 1880, height: 80 },
      ".main-nowPlayingBar-container": { top: 0, width: 0, height: 0 },
      ".ob-dock": null,
    };
    const doc = { querySelector: (s: string) => (els[s] ? { getBoundingClientRect: () => els[s] } : null) } as unknown as Document;
    assert.equal(ToastDock.barTop(doc), 1052);
    assert.equal(ToastDock.barTop({ querySelector: () => null } as unknown as Document), null);
  });
});
