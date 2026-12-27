/**
 * Built-in GitHub Releases update checker for Obsidian.
 * Compares semantic versions (including prerelease channels like -beta.3),
 * fetches release notes on demand, and never claims automatic in-place installation.
 */
import { VERSION } from "../state/config.ts";

export const REPO_OWNER = "makkiattooo";
export const REPO_NAME = "obsidian-spicetify";
export const RELEASES_API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=15`;
export const RELEASES_PAGE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;

export type UpdateChannel = "stable" | "beta";

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: (number | string)[];
}

export interface ReleaseInfo {
  version: string;
  tag: string;
  name: string;
  prerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  downloadUrl: string | null;
  updaterUrl: string | null;
  notes: string;
}

export type UpdateCheckResult =
  | { status: "update-available"; current: string; latest: ReleaseInfo }
  | { status: "up-to-date"; current: string; latest: ReleaseInfo | null }
  | { status: "error"; current: string; message: string };

/** Parses a SemVer string (with optional leading "v"). Returns null if invalid. */
export function parseSemver(raw: string): ParsedSemver | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(raw || "").trim());
  if (!m) return null;
  const prerelease = m[4]
    ? m[4].split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease };
}

/**
 * Standard SemVer 2.0.0 comparison.
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) return 0;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  // Release without prerelease has higher precedence than one with prerelease
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const len = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ai = a.prerelease[i];
    const bi = b.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;
    if (typeof ai === "number" && typeof bi === "number") return ai - bi;
    if (typeof ai === "number") return -1;
    if (typeof bi === "number") return 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

/** Default update channel: beta builds track beta by default; stable builds track stable. */
export function defaultChannelFor(version: string = VERSION): UpdateChannel {
  const parsed = parseSemver(version);
  return parsed && parsed.prerelease.length > 0 ? "beta" : "stable";
}

/** Selects the highest eligible release for the given channel from raw GitHub Releases JSON. */
export function pickLatestRelease(releases: any[], channel: UpdateChannel): ReleaseInfo | null {
  if (!Array.isArray(releases)) return null;
  let best: ReleaseInfo | null = null;
  for (const r of releases) {
    if (!r || r.draft) continue;
    const isPre = !!r.prerelease || (parseSemver(String(r.tag_name ?? ""))?.prerelease.length ?? 0) > 0;
    if (channel === "stable" && isPre) continue;
    const tag = String(r.tag_name ?? "").trim();
    const version = tag.replace(/^v/i, "");
    if (!parseSemver(version)) continue;
    const zipAsset = Array.isArray(r.assets)
      ? r.assets.find((a: any) => typeof a?.browser_download_url === "string" && /\.zip$/i.test(String(a.name ?? "")))
      : null;
    const info: ReleaseInfo = {
      version,
      tag,
      name: String(r.name || tag),
      prerelease: isPre,
      publishedAt: String(r.published_at || ""),
      htmlUrl: String(r.html_url || RELEASES_PAGE_URL),
      downloadUrl: zipAsset?.browser_download_url ? String(zipAsset.browser_download_url) : null,
      updaterUrl: String((Array.isArray(r.assets) ? r.assets.find((a: any) => a?.name === "update.ps1") : null)?.browser_download_url ?? "") || null,
      notes: String(r.body || "").trim(),
    };
    if (!best || compareSemver(info.version, best.version) > 0) best = info;
  }
  return best;
}

/** Queries GitHub Releases API and compares against `currentVersion`. */
export async function checkForUpdates(
  channel: UpdateChannel = defaultChannelFor(VERSION),
  currentVersion: string = VERSION,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<UpdateCheckResult> {
  if (typeof fetcher !== "function") {
    return { status: "error", current: currentVersion, message: "Fetch API unavailable" };
  }
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const res = await fetcher(RELEASES_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) {
      return { status: "error", current: currentVersion, message: `GitHub API HTTP ${res.status}` };
    }
    const raw: any = await res.json();
    const latest = pickLatestRelease(raw, channel);
    if (!latest) return { status: "up-to-date", current: currentVersion, latest: null };
    if (compareSemver(latest.version, currentVersion) > 0) {
      return { status: "update-available", current: currentVersion, latest };
    }
    return { status: "up-to-date", current: currentVersion, latest };
  } catch (e: any) {
    return { status: "error", current: currentVersion, message: String(e?.message || "Network error") };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type InstallMode = "manual" | "marketplace";
export const installMode = (doc: Document = document): InstallMode => (doc.querySelector('script.marketplaceScript[src*="obsidian-spicetify"]') ? "marketplace" : "manual");
/** The version the loaded stylesheet declares: "" for one older than 7.1.1, null where it cannot be read. */
export function stylesheetVersion(doc: Document = document): string | null {
  const read = doc.defaultView?.getComputedStyle;
  return read ? read.call(doc.defaultView, doc.documentElement).getPropertyValue("--ob-build").replace(/["'\s]/g, "") : null;
}
/** An update is pending until the running code is at least the latest release and the stylesheet is of the same version. */
export const updatePending = (latest: string | null, running: string, css: string | null): boolean =>
  (!!latest && compareSemver(latest, running) > 0) || (css !== null && css !== running);
/** One PowerShell line: fetch the update script of that release and run it. */
export const updateCommand = (url: string, rollback = false): string =>
  `$f="$env:TEMP\\obsidian-update.ps1"; iwr -UseBasicParsing "${url}" -OutFile $f; powershell -ExecutionPolicy Bypass -File $f${rollback ? " -Rollback" : ""}`;
