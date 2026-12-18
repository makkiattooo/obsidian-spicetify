/**
 * Safe DOM builder. Text is always assigned via textContent; the only raw
 * markup ever inserted is SVG from the compiled icon registry (trusted, build-time).
 */
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener> & {
  class?: string;
  style?: string;
};

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on") && typeof v === "function") {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === "class" || k === "className") {
        el.className = String(v);
      } else if (v === true) {
        el.setAttribute(k, "");
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function replace(el: Element, ...children: Child[]): void {
  clear(el);
  append(el, children);
}

/** Escape-free text setter that only touches the DOM when the value changes. */
export function setText(el: Element, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

export function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Strip control characters and cap length for untrusted metadata. */
export function sanitizeText(v: unknown, max = 500): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);
}

/** Only allow https/spotify image URLs into src attributes. */
export function safeImageUrl(v: unknown): string {
  if (typeof v !== "string") return "";
  if (v.startsWith("spotify:image:")) return `https://i.scdn.co/image/${v.slice(14).replace(/[^a-zA-Z0-9]/g, "")}`;
  if (/^https:\/\/[a-z0-9.-]+\.(scdn\.co|spotifycdn\.com|spotify\.com)\//i.test(v)) return v;
  return "";
}

/** Batched DOM write scheduler: coalesces writes into one rAF. */
const queue = new Map<string, () => void>();
let rafId = 0;
export function scheduleWrite(key: string, fn: () => void): void {
  queue.set(key, fn);
  if (rafId) return;
  const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16) as unknown as number;
  rafId = raf(() => {
    rafId = 0;
    const jobs = [...queue.values()];
    queue.clear();
    for (const j of jobs) {
      try {
        j();
      } catch (e) {
        console.warn("[Obsidian] write failed", e);
      }
    }
  });
}
