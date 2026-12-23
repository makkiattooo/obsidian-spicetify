/**
 * Zero-dependency browser driver for the mocked page: static server + headless Chromium (Edge/Chrome) over CDP,
 * with a throw-away profile. Every non-local request is answered here, so nothing ever leaves the machine.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const BROWSERS = [process.env.OBSIDIAN_BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
export const findBrowser = () => BROWSERS.find((p) => p && existsSync(p)) ?? null;

/** Serves the repository; `build` may point theme.js/user.css to another folder (before/after comparisons). */
export function serve({ build = ROOT, port = 0 } = {}) {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[\\/]+/, "");
    const file = path === "" ? join(ROOT, "tests/harness/index.html") : path === "theme.js" || path === "user.css" ? join(build, path) : join(ROOT, path);
    if (path.includes("..") || !existsSync(file) || !TYPES[extname(file)]) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)], "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ port: server.address().port, close: () => server.close() })));
}

const cover = (url) => {
  let n = 0;
  for (const c of url) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const a = n % 360, b = (a + 70) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="hsl(${a} 42% 26%)"/><circle cx="${180 + (n % 280)}" cy="${200 + (n % 220)}" r="210" fill="hsl(${b} 52% 52%)"/><path d="M0 ${420 + (n % 120)}L640 ${300 + (n % 160)}V640H0z" fill="hsl(${a} 48% 14%)"/></svg>`;
};

export async function launch({ width = 1440, height = 900, build } = {}) {
  const exe = findBrowser();
  if (!exe) throw new Error("No Chromium browser found (set OBSIDIAN_BROWSER)");
  const web = await serve({ build });
  const profile = mkdtempSync(join(tmpdir(), "obsidian-harness-"));
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--mute-audio", "--enable-precise-memory-info", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, no) => {
    let buf = "";
    const t = setTimeout(() => no(new Error("browser start timeout")), 20_000);
    proc.stderr.on("data", (d) => { buf += d; const m = /ws:\/\/\S+/.exec(buf); if (m) { clearTimeout(t); ok(m[0]); } });
    proc.on("exit", (c) => no(new Error("browser exited " + c)));
  });
  const port = new URL(wsUrl).port;
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
  let seq = 0;
  const waiting = new Map(), errors = [], external = [];
  const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    if (m.method === "Fetch.requestPaused") {
      const { requestId, request } = m.params;
      if (request.url.startsWith(`http://127.0.0.1:${web.port}/`) || request.url.startsWith("blob:")) return void send("Fetch.continueRequest", { requestId }).catch(() => {});
      external.push(request.url);
      const isImg = request.url.includes("scdn.co");
      const body = Buffer.from(isImg ? cover(request.url) : "{}").toString("base64");
      void send("Fetch.fulfillRequest", { requestId, responseCode: isImg ? 200 : 404, responseHeaders: [{ name: "content-type", value: isImg ? "image/svg+xml" : "application/json" }, { name: "access-control-allow-origin", value: "*" }], body }).catch(() => {});
    }
  });
  await send("Page.enable"); await send("Runtime.enable"); await send("Performance.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const evaluate = async (fn, ...args) => {
    const expression = typeof fn === "string" ? fn : `(${fn})(...${JSON.stringify(args)})`;
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expr, ms = 10_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(`!!(${expr})`).catch(() => false)) return; await sleep(40); } throw new Error("timeout waiting for " + expr); };
  return {
    send, evaluate, waitFor, sleep, errors, external,
    async open(query = "", ready = "document.querySelector('.ob-dock')") { errors.length = 0; await send("Page.navigate", { url: `http://127.0.0.1:${web.port}/${query}` }); await sleep(150); await waitFor(ready, 15_000); },
    async reset() { await send("Storage.clearDataForOrigin", { origin: `http://127.0.0.1:${web.port}`, storageTypes: "all" }); },
    async shot(file) { const { data } = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(file, Buffer.from(data, "base64")); },
    async resize(w, h) { await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(250); },
    async key(key, { code = key, ctrl = false, shift = false, text } = {}) { const p = { key, code, modifiers: (ctrl ? 2 : 0) | (shift ? 8 : 0), windowsVirtualKeyCode: ({ Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, " ": 32 })[key] ?? key.toUpperCase().charCodeAt(0) }; await send("Input.dispatchKeyEvent", { type: "keyDown", ...p, ...(text ? { text } : key === "Enter" ? { text: "\r" } : key === " " ? { text: " " } : {}) }); await send("Input.dispatchKeyEvent", { type: "keyUp", ...p }); },
    async type(text) { await send("Input.insertText", { text }); },
    async click(sel) { const b = await evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel); if (!b) throw new Error("no element " + sel); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...b, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 }); },
    async metrics() { return Object.fromEntries((await send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])); },
    async close() { ws.close(); const gone = new Promise((r) => proc.once("exit", r)); proc.kill(); web.close(); await Promise.race([gone, sleep(3000)]); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still locked: temp folder */ } },
  };
}
