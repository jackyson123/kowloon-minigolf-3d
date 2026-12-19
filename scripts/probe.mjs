import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";

const PORT = process.env.PW_PORT ?? "3444";
const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", PORT], {
  cwd: process.cwd(),
  stdio: "ignore",
  env: { ...process.env, NODE_ENV: "production" },
});
const base = `http://127.0.0.1:${PORT}`;
try {
  for (let i = 0; i < 80; i += 1) {
    try {
      const r = await fetch(base);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("console", (m) => console.log("[console]", m.type(), m.text().slice(0, 300)));
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  if (process.env.HOLE) {
    const hole = Number(process.env.HOLE);
    await page.evaluate((n) => window.__minigolf.goToHole(n), hole);
    await page.waitForTimeout(2500);
    await page.addStyleTag({ content: ".hole-intro,.drag-hint{display:none !important}" });
  }
  const s = await page.evaluate(() => window.__minigolf.getState());
  console.log(JSON.stringify({ camera: s.camera, diag: s.diagnostics, phase: s.phase, holeId: s.holeId }, null, 2));
  console.log("scripts:", await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean).join("\n")));
  await page.screenshot({ path: process.env.OUT ?? "downloads/probe.png" });
  const st2 = await page.evaluate(() => window.__minigolf.getState());
  console.log("STATE", JSON.stringify({ holeId: st2.holeId, calls: st2.diagnostics.calls, tris: st2.diagnostics.triangles, geo: st2.diagnostics.geometries, tex: st2.diagnostics.textures, camera: st2.camera }));
  await browser.close();
} finally {
  server.kill("SIGKILL");
}
