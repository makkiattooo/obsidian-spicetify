/**
 * Minimal keyed DOM reconciler: updates `root` in place to match `next`, keeping existing nodes whenever tag and
 * `data-key` agree. Used for live refreshes so a statistic that advances does not rebuild the module
 * (no flicker, hover/focus/scroll survive, loaded artwork is never reloaded).
 *
 * Event handlers cannot be copied between nodes, so anything clickable that stands for an item MUST carry a
 * `data-key` that identifies the item (its URI): a different item is then a different node with its own handler.
 */
const keyOf = (n: Node): string | null => (n.nodeType === 1 ? (n as Element).getAttribute("data-key") : null);

function patch(prev: Node, next: Node): Node {
  if (prev.nodeType === 3 && next.nodeType === 3) {
    if (prev.nodeValue !== next.nodeValue) prev.nodeValue = next.nodeValue;
    return prev;
  }
  if (prev.nodeType !== 1 || next.nodeType !== 1) return next;
  const a = prev as Element, b = next as Element;
  if (a.tagName !== b.tagName || keyOf(a) !== keyOf(b)) return next;
  if (a.classList.contains("oh-art")) {
    // Keep a loaded cover; replace it only when the item now has a different, known picture.
    const was = a.getAttribute("data-src"), now = b.getAttribute("data-src");
    return now && was !== now ? next : prev;
  }
  for (const attr of [...b.attributes]) if (a.getAttribute(attr.name) !== attr.value) a.setAttribute(attr.name, attr.value);
  for (const attr of [...a.attributes]) if (!b.hasAttribute(attr.name)) a.removeAttribute(attr.name);
  morph(a, [...b.childNodes]);
  return prev;
}

export function morph(root: Element, next: Node[]): void {
  const olds = [...root.childNodes];
  const keyed = new Map<string, Node>();
  for (const o of olds) { const k = keyOf(o); if (k !== null && !keyed.has(k)) keyed.set(k, o); }
  const free = olds.filter((o) => keyOf(o) === null);
  const result: Node[] = next.map((n) => {
    const k = keyOf(n);
    let old: Node | undefined;
    if (k !== null) { old = keyed.get(k); keyed.delete(k); } else old = free.shift();
    return old ? patch(old, n) : n;
  });
  const keep = new Set(result);
  for (const o of olds) if (!keep.has(o)) (o as ChildNode).remove();
  result.forEach((n, i) => {
    const at = root.childNodes[i] ?? null;
    if (at !== n) at ? root.insertBefore(n, at) : root.append(n);
  });
}
