// Frame-by-frame capture of a web page in Chrome, over the DevTools protocol.
// No dependencies (Node 24 has WebSocket). Usage:
//
//   node capture.mjs url=<file path or http url> out=<dir> [w=1920 h=1080 fps=30 dur=4]
//        [ready="document.title==='ready'"] [settle=800] [wall=2026-12-12T10:00:00]
//        [actions=<shot.json>] [gpu=1] [from=0] [preview=1] [jpeg=0]
//
// The page gets timeshim.js before its own scripts. Once `ready` is true (and
// `settle` real ms later) time is frozen, and each frame is: run the actions due,
// step virtual time by 1/fps, screenshot. Frames already on disk are stepped
// through but not shot again, so a stopped capture resumes where it stopped.
// `actions` is a JSON list run on the shot's clock (see README.md):
//   {"t":0.5,"do":"move","to":"#sel" | [x,y],"dur":0.6}   drawn cursor glides there
//   {"t":1.2,"do":"click"}                                  press at the cursor
//   {"t":1.5,"do":"type","text":"IGT{...}","cps":14}        types into the focus
//   {"t":2.0,"do":"key","key":"Enter"}
//   {"t":0,"do":"eval","js":"..."}                           run JS in the page
//   {"t":0,"do":"cursor","show":false}
//   {"t":3,"do":"speed","v":0.5}                            slow motion from here (page time per film time)
//   {"t":0,"do":"scroll","to":".keeper-card"}                jump the page so it sits near the top
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const A = Object.fromEntries(process.argv.slice(2).map((s) => {
  const i = s.indexOf("=");
  return i < 0 ? [s, "1"] : [s.slice(0, i), s.slice(i + 1)];
}));
const W = +(A.w || 1920), H = +(A.h || 1080), FPS = +(A.fps || 30);
const FRAMES = A.frames ? +A.frames : Math.round(+(A.dur || 4) * FPS);
const OUT = path.resolve(A.out || "frames");
const FROM = +(A.from || 0);
const CHROME = A.chrome || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 500);
const url = /^(https?|file):/.test(A.url) ? A.url : pathToFileURL(path.resolve(A.url)).href;
const actions = A.actions ? JSON.parse(fs.readFileSync(A.actions, "utf8")) : [];
fs.mkdirSync(OUT, { recursive: true });

const profile = path.resolve(A.profile || path.join(os.tmpdir(), `igt-capture-${PORT}`)); // one per run: captures can run side by side
const flags = [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--headless=new", "--hide-scrollbars", "--mute-audio", "--no-first-run",
  "--no-default-browser-check", "--allow-file-access-from-files",
  "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
  `--window-size=${W},${H}`, "--force-device-scale-factor=1", "--font-render-hinting=none",
  ...(A.gpu === "1" ? ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist"]
                    : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
  "about:blank",
];
const chrome = spawn(CHROME, flags, { stdio: "ignore" });
const quit = () => { try { chrome.kill(); } catch (e) {} };
process.on("exit", quit);
process.on("SIGINT", () => { quit(); process.exit(130); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(u) {
  for (let i = 0; i < 100; i++) {
    try { return await (await fetch(u)).json(); } catch (e) { await sleep(150); }
  }
  throw new Error("chrome did not start");
}

// --- minimal CDP client (flat sessions) ---
const { webSocketDebuggerUrl } = await json(`http://127.0.0.1:${PORT}/json/version`);
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 1;
const pending = new Map();
const listeners = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) {
    const p = pending.get(d.id); pending.delete(d.id);
    d.error ? p.j(new Error(d.error.message + " " + (d.error.data || ""))) : p.r(d.result);
  } else if (d.method) listeners.forEach((f) => f(d));
};
const send = (method, params = {}, sessionId) => new Promise((r, j) => {
  const id = seq++;
  pending.set(id, { r, j });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
const cdp = (m, p) => send(m, p, S);
listeners.push((d) => {
  if (d.sessionId !== S) return;
  if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type))
    console.log(`  [page ${d.params.type}]`, d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300));
  if (d.method === "Runtime.exceptionThrown")
    console.log("  [page exception]", d.params.exceptionDetails.exception?.description?.slice(0, 300) || d.params.exceptionDetails.text);
});
await cdp("Page.enable");
await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync(path.join(here, "timeshim.js"), "utf8") });
if (A.pre) await cdp("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync(A.pre, "utf8") });

const evaluate = async (expression) => {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

console.log(`capture ${url}\n  ${W}x${H} @${FPS} fps, ${FRAMES} frames → ${OUT}`);
// login=<file with name= and password= lines>: sign the film player in on the
// local film server first (test account, never a real one).
if (A.login) {
  const kv = Object.fromEntries(fs.readFileSync(A.login, "utf8").split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  await cdp("Page.navigate", { url: new URL("/login", url).href });
  for (let i = 0; i < 100 && !(await evaluate("!!document.querySelector('input[name=password]')").catch(() => false)); i++) await sleep(100);
  await evaluate(`(() => { const f = document.querySelector('input[name=password]').form;
    f.querySelector('input[name=name]').value = ${JSON.stringify(kv.name)};
    f.querySelector('input[name=password]').value = ${JSON.stringify(kv.password)};
    f.submit(); })()`);
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    const loc = await evaluate("location.pathname + '|' + document.readyState").catch(() => "");
    if (loc && !loc.startsWith("/login") && loc.endsWith("complete")) break;
  }
}
await cdp("Page.navigate", { url });
const ready = A.ready || "document.readyState === 'complete'";
const t0 = Date.now();
while (!(await evaluate(`!!(${ready})`).catch(() => false))) {
  if (Date.now() - t0 > +(A.timeout || 60000)) {
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, "_not-ready.png"), Buffer.from(data, "base64"));
    console.log("  at", await evaluate("location.href").catch(() => "?"), "(screenshot: _not-ready.png)");
    quit();
    throw new Error("page never became ready: " + ready);
  }
  await sleep(100);
}
await sleep(+(A.settle || 800));
if (A.gpu) console.log("  renderer:", await evaluate(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'; })()`));
// wall=<ISO time>, or wall=end-4:52:10 (that long before the film server's end, from the login file)
let wall = 0;
if (A.wall && A.wall.startsWith("end-") && A.login) {
  const end = +fs.readFileSync(A.login, "utf8").match(/^end=(\d+)/m)[1] * 1000;
  const [h, m, s] = A.wall.slice(4).split(":").map(Number);
  wall = end - ((h * 60 + (m || 0)) * 60 + (s || 0)) * 1000;
} else if (A.wall) wall = new Date(A.wall).getTime();
await evaluate(`__vt.freeze(${wall})`);

// --- drawn cursor (site style: cream arrow, ink outline) ---
await evaluate(`(() => {
  const c = document.createElement('div');
  c.id = '__cursor';
  c.innerHTML = '<svg width="34" height="40" viewBox="0 0 34 40"><path d="M4 3 L4 32 L12 25 L17.5 37 L23 34.5 L17.5 23 L28 23 Z" fill="#fff7e6" stroke="#1b1630" stroke-width="3" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none',
    transformOrigin: '4px 3px', filter: 'drop-shadow(3px 3px 0 rgba(27,22,48,.9))', display: 'none' });
  document.documentElement.appendChild(c);
  window.__cursorAt = (x, y, s, show) => { c.style.display = show ? 'block' : 'none';
    c.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 3) + 'px) scale(' + s + ')'; };
})()`);
const cur = { x: W * 0.62, y: H * 0.7, show: false, press: -1, from: null, to: null, t0: 0, dur: 0 };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function targetOf(to) {
  if (Array.isArray(to)) return { x: to[0], y: to[1] };
  // "#sel", or {"sel": ".site", "text": "Handshake", "dx": 0, "dy": 0}: the first match containing the text
  const o = typeof to === "string" ? { sel: to } : to;
  const r = await evaluate(`(() => { const o = ${JSON.stringify(o)};
    const e = [...document.querySelectorAll(o.sel)].find((n) => !o.text || n.textContent.includes(o.text)); if (!e) return null;
    const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2 + (o.dx || 0), y: b.top + b.height / 2 + (o.dy || 0) }; })()`);
  if (!r) throw new Error("no element for " + to);
  return r;
}
async function runAction(a, t) {
  if (a.do === "move") { cur.from = { x: cur.x, y: cur.y }; cur.to = await targetOf(a.to); cur.t0 = t; cur.dur = a.dur ?? 0.6; cur.show = true; }
  else if (a.do === "cursor") { cur.show = a.show !== false; if (a.at) Object.assign(cur, { x: a.at[0], y: a.at[1] }); }
  else if (a.do === "click") {
    cur.press = t;
    const p = { x: cur.x, y: cur.y, button: "left", clickCount: 1 };
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...p });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...p });
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...p });
  } else if (a.do === "type") { a._left = [...a.text]; a._next = t; }
  else if (a.do === "key") {
    const k = { Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
                Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 } }[a.key] || { key: a.key };
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...k });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...k });
  } else if (a.do === "eval") await evaluate(a.js);
  else if (a.do === "speed") speed = a.v;
  else if (a.do === "scroll") await evaluate(`(() => { const o = ${JSON.stringify(typeof a.to === "string" ? { sel: a.to } : a.to)};
    const e = [...document.querySelectorAll(o.sel)].find((n) => !o.text || n.textContent.includes(o.text));
    if (e) { const r = e.getBoundingClientRect(); window.scrollTo(0, window.scrollY + r.top - (o.top ?? 120)); } })()`);
}
let speed = +(A.speed || 1); // page seconds per film second: 0.5 = half-speed slow motion
const typing = [];

let shot = 0, skipped = 0;
const tStart = Date.now();
for (let f = 0; f < FRAMES; f++) {
  const t = f / FPS;
  for (const a of actions) if (!a._done && a.t <= t + 1e-6) { a._done = true; await runAction(a, t); if (a._left) typing.push(a); }
  for (const a of typing) {
    while (a._left.length && a._next <= t + 1e-6) {
      await cdp("Input.insertText", { text: a._left.shift() });
      a._next += 1 / (a.cps || 14);
    }
  }
  if (cur.to) {
    const k = Math.min(1, (t - cur.t0) / Math.max(cur.dur, 1e-3)), e = ease(k);
    // a slight arc so the glide reads as a hand, not a robot
    const arc = Math.sin(Math.PI * k) * Math.min(60, Math.hypot(cur.to.x - cur.from.x, cur.to.y - cur.from.y) * 0.12);
    cur.x = cur.from.x + (cur.to.x - cur.from.x) * e;
    cur.y = cur.from.y + (cur.to.y - cur.from.y) * e - arc;
    if (k >= 1) cur.to = null;
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: cur.x, y: cur.y });
  }
  const pk = cur.press >= 0 ? (t - cur.press) / 0.22 : 1;
  const s = pk < 1 ? 1 - 0.18 * Math.sin(Math.PI * Math.min(1, pk)) : 1;
  await evaluate(`__cursorAt(${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}, ${s.toFixed(3)}, ${cur.show})`);

  await evaluate(`__vt.step(${(1000 / FPS) * speed})`);
  // A page may ask to finish loading this frame's images first.
  await evaluate("window.__frameReady ? window.__frameReady() : 0");
  const name = path.join(OUT, String(f + FROM).padStart(5, "0") + (A.jpeg ? ".jpg" : ".png"));
  if (fs.existsSync(name)) { skipped++; continue; }
  const { data } = await cdp("Page.captureScreenshot", A.jpeg ? { format: "jpeg", quality: +A.jpeg } : { format: "png" });
  fs.writeFileSync(name + ".tmp", Buffer.from(data, "base64"));
  // Windows: a virus scan or the indexer can hold a new file for a moment; retry.
  for (let i = 0; ; i++) {
    try { fs.renameSync(name + ".tmp", name); break; }
    catch (e) {
      if (!["EBUSY", "EPERM", "EACCES"].includes(e.code) || i >= 60) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  shot++;
  if (A.preview || f % 30 === 29 || f === FRAMES - 1) {
    const el = (Date.now() - tStart) / 1000;
    console.log(`  frame ${f + 1}/${FRAMES}  ${(el / Math.max(1, shot)).toFixed(2)} s/frame`);
  }
}
console.log(`done: ${shot} shot, ${skipped} already there, ${((Date.now() - tStart) / 1000).toFixed(1)} s`);
ws.close();
quit();
process.exit(0);
