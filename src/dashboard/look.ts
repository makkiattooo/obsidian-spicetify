/** The appearance options every module shares, applied to the card. The same function serves the grid and the preview. */
import { setAttr } from "../core/dom.ts";

export type Config = Record<string, unknown>;
const one = (c: Config, key: string, ...allowed: string[]): string | null => (allowed.includes(String(c[key])) ? String(c[key]) : null);
export const overflowOf = (c: Config): string => one(c, "overflow", "scroll", "carousel") ?? "fit";

export function applyLook(card: HTMLElement, c: Config): void {
  card.classList.toggle("is-plain", c.surface === "plain");
  card.classList.toggle("is-tinted", c.surface === "tinted");
  card.classList.toggle("no-meta", c.showMeta === false);
  setAttr(card, "data-pad", one(c, "density", "compact", "spacious"));
  setAttr(card, "data-text", one(c, "textSize", "small", "large"));
  setAttr(card, "data-cover", one(c, "coverSize", "small", "medium", "large"));
  setAttr(card, "data-format", one(c, "cardFormat", "square", "wide", "compact"));
  setAttr(card, "data-align", one(c, "contentAlign", "center"));
  setAttr(card, "data-overflow", overflowOf(c));
  const cols = Math.round(Number(c.columns));
  setAttr(card, "data-cols", cols >= 1 && cols <= 8 ? String(cols) : null);
  if (cols >= 1 && cols <= 8) card.style.setProperty("--oh-item-cols", String(cols));
  else card.style.removeProperty("--oh-item-cols");
}
