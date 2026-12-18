/**
 * Font catalog + Google Fonts link handling.
 * Installed (Windows) fonts need nothing; Google fonts are loaded from fonts.googleapis.com ONLY when the user
 * selects one or pastes a Google Fonts link (the only allowed hosts), so nothing is requested by default.
 */
export interface FontDef {
  id: string;
  label: string;
  /** CSS family name. */
  family: string;
  google?: boolean;
}

export const FONT_SYSTEM = '"Segoe UI Variable Text", "Segoe UI", sans-serif';

export const INSTALLED_FONTS: FontDef[] = [
  "Segoe UI", "Arial", "Verdana", "Tahoma", "Trebuchet MS", "Calibri", "Candara", "Corbel",
  "Georgia", "Cambria", "Times New Roman", "Palatino Linotype", "Consolas", "Cascadia Code", "Courier New",
].map((f) => ({ id: f, label: f, family: f }));

export const GOOGLE_FONTS: FontDef[] = [
  "Inter", "Roboto", "Open Sans", "Lato", "Montserrat", "Poppins", "Nunito", "Outfit", "DM Sans", "Manrope",
  "Plus Jakarta Sans", "Space Grotesk", "Raleway", "Work Sans", "IBM Plex Sans", "Source Sans 3",
  "Playfair Display", "Merriweather", "JetBrains Mono", "Fira Code",
].map((f) => ({ id: f, label: f, family: f, google: true }));

export const CSS_URL_RE = /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=&:;@+,.%_-]{1,2000}$/;

const enc = (f: string) => encodeURIComponent(f).replace(/%20/g, "+");

/** One stylesheet URL for several families (regular + bold). */
export function googleCssUrl(families: string[]): string {
  return `https://fonts.googleapis.com/css2?${families.map((f) => `family=${enc(f)}:wght@400;700`).join("&")}&display=swap`;
}

export function cleanFamily(v: string): string {
  return v.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80);
}

/**
 * Accepts a Google Fonts page link (https://fonts.google.com/specimen/Poppins), a css2 link, or a plain font name.
 * Returns null for anything else (other hosts are rejected).
 */
export function parseFontInput(input: string): { family: string; cssUrl: string } | null {
  const raw = input.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    let u: URL;
    try { u = new URL(raw); } catch { return null; }
    if (u.protocol !== "https:") return null;
    if (u.hostname === "fonts.google.com") {
      const m = /\/specimen\/([^/?#]+)/.exec(u.pathname);
      const fam = m ? cleanFamily(decodeURIComponent(m[1]).replace(/\+/g, " ")) : "";
      return fam ? { family: fam, cssUrl: googleCssUrl([fam]) } : null;
    }
    if (u.hostname === "fonts.googleapis.com") {
      const first = u.searchParams.get("family");
      const fam = first ? cleanFamily(first.split(":")[0].replace(/\+/g, " ")) : "";
      return fam ? { family: fam, cssUrl: googleCssUrl([fam]) } : null;
    }
    return null;
  }
  const fam = cleanFamily(raw);
  return fam ? { family: fam, cssUrl: "" } : null;
}

/** Adds/removes a single managed <link> (id) for a validated stylesheet URL. */
export function setManagedCss(id: string, url: string): void {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return;
  let el = (document.getElementById?.(id) ?? document.querySelector?.(`#${id}`) ?? null) as HTMLLinkElement | null;
  if (!url || !CSS_URL_RE.test(url)) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.id = id;
    el.rel = "stylesheet";
    document.head?.append(el);
  }
  if (el.getAttribute("href") !== url) el.setAttribute("href", url);
}

/** Loads every Google font once so the picker can render real previews. */
export function loadGooglePreviews(): void {
  setManagedCss("ob-font-previews", googleCssUrl(GOOGLE_FONTS.map((f) => f.family)));
}
