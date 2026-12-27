/**
 * One shared way for every module to use the space it really has. Collections show only the items that fit completely
 * (nothing is cut in half, nothing scrolls sideways), and say how many more there are; the button opens all of them.
 * Reads the module's own box, so it works the same on the grid, in the live preview and after any resize.
 */
import { h } from "../core/dom.ts";
import type { Disposer } from "../core/lifecycle.ts";
import { t } from "../i18n/index.ts";
import { openHomeDialog } from "./dialog.ts";
import { rebuild } from "./kit.ts";

const LISTS = ".oh-media-grid, .oh-list";
const MORE_H = 26;

export function fitBody(body: HTMLElement, o: { title: string; mode: () => string }): Disposer {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  const more = h("button", { className: "oh-more", type: "button", hidden: true });
  let frame = 0, overflow: HTMLElement[] = [];
  more.addEventListener("click", () => {
    openHomeDialog({
      title: o.title, wide: true, className: "oh-all",
      build: (box) => {
        for (const list of body.querySelectorAll<HTMLElement>(LISTS)) {
          box.append(h("div", { className: list.className.replace(" is-fit", "") }, ...[...list.children].flatMap((x) => rebuild(x as HTMLElement) ?? [])));
        }
      },
    });
  });
  const items = () => [...body.querySelectorAll<HTMLElement>(LISTS)].flatMap((l) => [...l.children] as HTMLElement[]);
  const run = () => {
    frame = 0;
    measure();
    content.takeRecords(); // our own "hidden" toggles
  };
  const measure = () => {
    if (!body.isConnected || !body.clientHeight) return; // hidden: keep the last fit
    const all = items();
    for (const x of overflow) x.hidden = false;
    for (const s of body.querySelectorAll<HTMLElement>(".oh-pick-sec")) s.hidden = false;
    overflow = [];
    more.hidden = true;
    const fit = o.mode() === "fit";
    if (!fit || !all.length) return;
    // screen positions divided by the scale, so a scaled preview measures like the real card
    const box = body.getBoundingClientRect(), k = box.height / body.offsetHeight || 1;
    const bottoms = all.map((x) => (x.getBoundingClientRect().bottom - box.top) / k + body.scrollTop);
    const height = body.clientHeight;
    if (Math.max(...bottoms) <= height + 1) return;
    const limit = height - MORE_H;
    // at least one item always stays: an empty card would say less than a tight one
    overflow = all.filter((_, i) => i > 0 && bottoms[i] > limit + 1);
    if (!overflow.length) return;
    for (const x of overflow) x.hidden = true;
    for (const s of body.querySelectorAll<HTMLElement>(".oh-pick-sec")) s.hidden = ![...s.querySelectorAll<HTMLElement>(".oh-list > *")].some((x) => !x.hidden);
    more.textContent = t("home.showAll", { n: all.length });
    more.hidden = false;
    if (more.parentElement !== body) body.append(more);
  };
  const later = () => { if (!frame) frame = requestAnimationFrame(run); };
  const size = new ResizeObserver(later);
  size.observe(body);
  // content that arrives or refreshes; an in-place refresh may also take "hidden" off again
  const content = new MutationObserver((list) => { if (list.some((m) => m.type === "attributes" || [...m.addedNodes, ...m.removedNodes].some((n) => n !== more))) later(); });
  content.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  body.addEventListener("oh-refit", later);
  later();
  return () => { size.disconnect(); content.disconnect(); if (frame) cancelAnimationFrame(frame); more.remove(); };
}
