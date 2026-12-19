import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/** Visits every hole with the debug hook and screenshots it: node scripts/tour.mjs [outDir] [view] */
const PORT = process.env.PW_PORT ?? "3451";
const OUT = process.argv[2] ?? "downloads/tour";
const VIEW = process.argv[3] ?? "desktop";
const VIEWS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 }, tablet: { width: 980, height: 1400 } };
mkdirSync(OUT, { recursive: true });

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
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"] });
  const vp = VIEWS[VIEW];
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, locale: "zh-HK", isMobile: VIEW === "mobile", hasTouch: VIEW === "mobile" });
  const page = await ctx.newPage();
  const problems = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
    if (m.type() === "warning" || /context/i.test(m.text())) console.log("[console:" + m.type() + "]", m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto(base + "/?quality=high", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  // hide the intro chip / drag hint so screenshots show the course clearly
  await page.addStyleTag({ content: ".hole-intro,.drag-hint,.toast-wrap{display:none !important}" });
  for (let i = 0; i < 9; i += 1) {
    await page.evaluate((n) => window.__minigolf.goToHole(n), i);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/hole-${i + 1}-${VIEW}.png` });
    const st = await page.evaluate(() => window.__minigolf.getState());
    console.log(`hole ${i + 1}: phase=${st.phase} calls=${st.diagnostics.calls} tris=${st.diagnostics.triangles} geo=${st.diagnostics.geometries} tex=${st.diagnostics.textures}`);
  }
  console.log("problems:", JSON.stringify(problems));
  await browser.close();
} finally {
  server.kill("SIGKILL");
}
