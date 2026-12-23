/**
 * Scope: owns every listener, timer, observer and DOM node a module creates,
 * so that disposal is explicit and leak-free. Counters feed Diagnostics.
 */
export type Disposer = () => void;

export const counters = { listeners: 0, timers: 0, observers: 0, scopes: 0 };

export class Scope {
  private disposers: Disposer[] = [];
  private disposed = false;
  readonly name: string;

  constructor(name: string) {
    this.name = name;
    counters.scopes++;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  add(d: Disposer): Disposer {
    if (this.disposed) {
      d();
      return d;
    }
    this.disposers.push(d);
    return d;
  }

  /** Drops a disposer that has already done its job, so long-lived scopes do not collect finished timers. */
  private forget(d: Disposer): void {
    const i = this.disposers.indexOf(d);
    if (i >= 0) this.disposers.splice(i, 1);
  }

  on<K extends keyof WindowEventMap>(t: Window, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on<K extends keyof DocumentEventMap>(t: Document, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on<K extends keyof HTMLElementEventMap>(t: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on(t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions | boolean): void;
  on(t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions | boolean): void {
    t.addEventListener(type, fn, opts);
    counters.listeners++;
    this.add(() => {
      t.removeEventListener(type, fn, opts);
      counters.listeners--;
    });
  }

  timeout(fn: () => void, ms: number): number {
    let done = false;
    const cancel = () => {
      if (!done) {
        done = true;
        clearTimeout(id);
        counters.timers--;
      }
    };
    const id = setTimeout(() => {
      if (done) return;
      done = true;
      counters.timers--;
      this.forget(cancel);
      fn();
    }, ms) as unknown as number;
    counters.timers++;
    this.add(cancel);
    return id;
  }

  interval(fn: () => void, ms: number): Disposer {
    const id = setInterval(fn, ms);
    counters.timers++;
    let cleared = false;
    const stop = () => {
      if (cleared) return;
      cleared = true;
      clearInterval(id);
      counters.timers--;
      this.forget(stop);
    };
    this.add(stop);
    return stop;
  }

  observe(target: Node, init: MutationObserverInit, cb: MutationCallback): MutationObserver {
    const mo = new MutationObserver(cb);
    mo.observe(target, init);
    counters.observers++;
    this.add(() => {
      mo.disconnect();
      counters.observers--;
    });
    return mo;
  }

  resize(target: Element, cb: ResizeObserverCallback): ResizeObserver | null {
    if (typeof ResizeObserver === "undefined") return null;
    const ro = new ResizeObserver(cb);
    ro.observe(target);
    counters.observers++;
    this.add(() => {
      ro.disconnect();
      counters.observers--;
    });
    return ro;
  }

  child(name: string): Scope {
    const s = new Scope(name);
    this.add(() => s.dispose());
    return s;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    counters.scopes--;
    const list = this.disposers.splice(0).reverse();
    for (const d of list) {
      try {
        d();
      } catch (err) {
        console.warn(`[Obsidian] dispose failed in ${this.name}`, err);
      }
    }
  }
}

/** Typed event emitter with unsubscribe handles. */
export class Emitter<T extends Record<string, unknown>> {
  private map = new Map<keyof T, Set<(p: any) => void>>();
  on<K extends keyof T>(k: K, fn: (p: T[K]) => void): Disposer {
    let set = this.map.get(k);
    if (!set) this.map.set(k, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }
  emit<K extends keyof T>(k: K, p: T[K]): void {
    const set = this.map.get(k);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(p);
      } catch (err) {
        console.warn("[Obsidian] listener error", err);
      }
    }
  }
  count(): number {
    let n = 0;
    for (const s of this.map.values()) n += s.size;
    return n;
  }
}
