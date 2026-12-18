/**
 * Minimal keyed DOM reconciler: updates `root` in place to match `next`, keeping existing nodes whenever tag and
 * `data-key` agree. Used for live refreshes so a statistic that advances once a second does not rebuild the module
 * (no flicker, hover/focus/scroll survive, loaded artwork is never reloaded).
 */
function patch(prev: Node, next: Node): Node {
  if (prev.nodeType === 3 && next.nodeType === 3) {
    if (prev.nodeValue !== next.nodeValue) prev.nodeValue = next.nodeValue;
    return prev;
  }
  if (prev.nodeType !== 1 || next.nodeType !== 1) return next;
  const a = prev as Element, b = next as Element;
  if (a.tagName !== b.tagName || a.getAttribute("data-key") !== b.getAttribute("data-key")) return next;
  if (a.classList.contains("oh-art")) return prev; // keep the already-loaded image of an unchanged item
  for (const attr of [...b.attributes]) if (a.getAttribute(attr.name) !== attr.value) a.setAttribute(attr.name, attr.value);
  for (const attr of [...a.attributes]) if (!b.hasAttribute(attr.name)) a.removeAttribute(attr.name);
  reconcile(a, [...b.childNodes]);
  return prev;
}

function reconcile(parent: Element, next: Node[]): void {
  const olds = [...parent.childNodes];
  next.forEach((n, i) => {
    const o = olds[i];
    if (!o) { parent.append(n); return; }
    const kept = patch(o, n);
    if (kept !== o) o.replaceWith(kept);
  });
  for (let i = next.length; i < olds.length; i++) olds[i].remove();
}

export function morph(root: Element, next: Node[]): void {
  reconcile(root, next);
}
