import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseSemver,
  compareSemver,
  defaultChannelFor,
  pickLatestRelease,
  checkForUpdates,
  updatePending } from "../../src/core/updater.ts";

describe("Obsidian SemVer & GitHub Releases updater", () => {
  it("compares semantic versions including prerelease tags accurately", () => {
    assert.ok(compareSemver("6.1.0-beta.3", "6.1.0-beta.2") > 0);
    assert.ok(compareSemver("6.1.0-beta.10", "6.1.0-beta.3") > 0);
    assert.ok(compareSemver("6.1.0", "6.1.0-beta.3") > 0);
    assert.equal(compareSemver("v6.1.0-beta.3", "6.1.0-beta.3"), 0);
    assert.ok(compareSemver("6.1.0-beta.2", "6.1.0-beta.3") < 0);
    assert.equal(parseSemver("invalid"), null);
  });

  it("defaults beta builds to beta channel and stable builds to stable channel", () => {
    assert.equal(defaultChannelFor("6.1.0-beta.3"), "beta");
    assert.equal(defaultChannelFor("6.1.0"), "stable");
  });

  it("respects stable vs beta channel policy and ignores drafts", () => {
    const releases = [
      { tag_name: "v6.2.0-beta.1", prerelease: true, draft: true, html_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/tag/v6.2.0-beta.1", assets: [] },
      { tag_name: "v6.1.0-beta.3", prerelease: true, draft: false, html_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/tag/v6.1.0-beta.3", assets: [{ name: "obsidian-6.1.0-beta.3.zip", browser_download_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/download/v6.1.0-beta.3/obsidian-6.1.0-beta.3.zip" }], body: "Release notes" },
      { tag_name: "v6.0.0", prerelease: false, draft: false, html_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/tag/v6.0.0", assets: [] },
    ];
    const beta = pickLatestRelease(releases, "beta");
    assert.equal(beta?.version, "6.1.0-beta.3");
    assert.ok(beta?.downloadUrl?.endsWith("obsidian-6.1.0-beta.3.zip"));

    const stable = pickLatestRelease(releases, "stable");
    assert.equal(stable?.version, "6.0.0");
  });

  it("reports update-available for beta.2 -> beta.3 and up-to-date when already on beta.3", async () => {
    const mockFetch = (async () =>
      new Response(JSON.stringify([
        { tag_name: "v6.1.0-beta.3", prerelease: true, draft: false, html_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/tag/v6.1.0-beta.3", assets: [], body: "Notes" },
      ]), { status: 200 })) as unknown as typeof fetch;

    const r1 = await checkForUpdates("beta", "6.1.0-beta.2", mockFetch);
    assert.equal(r1.status, "update-available");

    const r2 = await checkForUpdates("beta", "6.1.0-beta.3", mockFetch);
    assert.equal(r2.status, "up-to-date");
  });
});

it("an update stays pending until the code and the stylesheet are the new version", () => {
  assert.equal(updatePending("7.1.1", "7.1.0", "7.1.0"), true);
  assert.equal(updatePending("7.1.1", "7.1.1", "7.1.0"), true);
  assert.equal(updatePending("7.1.1", "7.1.1", ""), true);
  assert.equal(updatePending("7.1.1", "7.1.1", "7.1.1"), false);
  assert.equal(updatePending("7.1.0", "7.1.1", "7.1.1"), false);
  assert.equal(updatePending(null, "7.1.1", null), false);
});
