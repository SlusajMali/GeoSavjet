// Throwaway driver (copied from the controller's scratchpad cdp.mjs and extended): runs steps in
// headless Chrome over the DevTools protocol and saves screenshots.
// usage: node tools/cdp.mjs steps.json outDir
// env: MOTION=1 (no reduced-motion emulation), NOGL=1 (launch without WebGL), PROFILE (profile folder)
// extra steps: {"media": {...}}, {"mouse": [x, y]}, {"saveEval": "expr -> dataURL", "file": "path"},
//              {"touch": true}, {"log": "expr"}
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

const [stepsFile, outDir] = process.argv.slice(2);
const steps = JSON.parse(readFileSync(stepsFile, "utf-8"));
mkdirSync(outDir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 500);
const profile = process.env.PROFILE ?? resolve(tmpdir(), "geosavjet-spike-cdp-" + port);
const flags = [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-first-run",
  "--hide-scrollbars",
];
if (process.env.NOGL) flags.push("--disable-webgl", "--disable-3d-apis");
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [...flags, "about:blank"], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 100; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const logs = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type))
    logs.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  if (msg.method === "Runtime.exceptionThrown") logs.push(`EXCEPTION: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) logs.push(`HTTP ${msg.params.response.status} ${msg.params.response.url}`);
};
const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return "EVAL ERROR: " + (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
await send("Network.setCacheDisabled", { cacheDisabled: false });
if (!process.env.MOTION) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
try {
for (const step of steps) {
  if (step.viewport) await send("Emulation.setDeviceMetricsOverride", { width: step.viewport[0], height: step.viewport[1], deviceScaleFactor: step.dpr ?? 1, mobile: step.viewport[0] < 600 });
  if (step.touch !== undefined) await send("Emulation.setTouchEmulationEnabled", { enabled: !!step.touch, maxTouchPoints: step.touch ? 5 : 1 });
  if (step.media) await send("Emulation.setEmulatedMedia", { features: Object.entries(step.media).map(([name, value]) => ({ name, value })) });
  if (step.goto) { await send("Page.navigate", { url: step.goto }); await sleep(step.wait ?? 2500); }
  else if (step.wait) await sleep(step.wait);
  if (step.eval) console.log("eval ->", JSON.stringify(await evalJs(step.eval)));
  if (step.log) console.log(step.label ?? "log", JSON.stringify(await evalJs(step.log)));
  if (step.click) console.log("click", step.click, "->", await evalJs(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(step.click)})].find(x=>!${JSON.stringify(step.text ?? "")}||x.textContent.trim()===${JSON.stringify(step.text ?? "")});if(!e)return 'NOT FOUND';e.click();return 'ok'})()`));
  if (step.mouse) {
    const pts = Array.isArray(step.mouse[0]) ? step.mouse : [step.mouse];
    for (const [x, y] of pts) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 }); await sleep(step.mouseGap ?? 30); }
  }
  if (step.clickAt) {
    const [x, y] = step.clickAt;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
  }
  if (step.after) await sleep(step.after);
  if (step.saveEval) {
    const url = await evalJs(step.saveEval);
    if (typeof url === "string" && url.startsWith("data:")) {
      writeFileSync(step.file, Buffer.from(url.split(",")[1], "base64"));
      console.log("saved", step.file);
    } else console.log("saveEval failed:", String(url).slice(0, 300));
  }
  if (step.shot) {
    const r = await send("Page.captureScreenshot", { format: "png", ...(step.full ? { captureBeyondViewport: true } : {}) });
    writeFileSync(`${outDir}/${step.shot}.png`, Buffer.from(r.result.data, "base64"));
    console.log("saved", step.shot);
  }
}
} catch (e) { console.log("STEP ERROR:", e.message); }
finally {
  console.log("console problems:", logs.length ? "\n" + [...new Set(logs)].join("\n") : "none");
  ws.close(); chrome.kill();
}
process.exit(0);
