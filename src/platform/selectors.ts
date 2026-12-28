/**
 * Centralized selector registry. Each logical target lists strategies in
 * priority order: stable data-testid / aria first, generated class names last.
 */
export const SELECTORS = {
  mainView: [".Root__main-view", "#main-view", "main"],
  globalNav: [".Root__globalNav", ".main-globalNav-globalNav", "#global-nav-bar"],
  topbarRight: [".main-globalNav-rightSection", ".main-topBar-topbarContentRight"],
  leftSidebar: [".Root__nav-bar", "#Desktop_LeftSidebar_Id", "[data-testid='left-sidebar']"],
  rightSidebar: [".Root__right-sidebar"],
  nowPlayingBar: [".Root__now-playing-bar", "[data-testid='now-playing-bar']", "footer"],
  connectButton: ["[data-testid='control-button-connect']", "[data-testid='devices-button']", ".main-nowPlayingBar-right button[aria-label*='onnect']", ".main-nowPlayingBar-right button[aria-label*='evice']", ".main-nowPlayingBar-right button[aria-label*='urządzeni']", ".main-nowPlayingBar-right button[aria-label*='Podłącz']"],
  fullscreenButton: ["[data-testid='fullscreen-mode-button']", "button[data-testid*='fullscreen']"],
  miniplayerButton: ["[data-testid='pip-toggle-button']", "button[data-testid*='pip']"],
  searchInput: ["[data-testid='search-input']", "input[role='combobox'][type='search']", "form[role='search'] input"],
  artistActions: ["[data-testid='action-bar-row']", ".main-actionBar-ActionBarRow"],
  nativeNpvButton: ["[data-testid='control-button-npv']"],
  nativeQueueButton: ["[data-testid='control-button-queue']"],
} as const;

export type SelectorKey = keyof typeof SELECTORS;

export function q(key: SelectorKey, root: ParentNode = document): HTMLElement | null {
  for (const s of SELECTORS[key]) {
    const el = root.querySelector<HTMLElement>(s);
    if (el) return el;
  }
  return null;
}

/** Reports which strategy matched (diagnostics). */
export function probe(key: SelectorKey): string | null {
  for (const s of SELECTORS[key]) if (document.querySelector(s)) return s;
  return null;
}
