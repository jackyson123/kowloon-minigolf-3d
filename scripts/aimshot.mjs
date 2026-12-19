import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/** Captures the aim line mid-drag (and a mobile default view) for visual review. */
const PORT = process.env.PW_PORT ?? "3475";
const OUT = process.argv[2] ?? "downloads/aim";
const QUALITY = process.argv[3] ?? "high";
const HOLE = process.argv[4] ? Number(process.argv[4]) : null;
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
  for (const view of ["desktop", "mobile"]) {
    const vp = view === "desktop" ? { width: 1440, height: 900 } : { width: 390, height: 844 };
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, locale: "zh-HK", isMobile: view === "mobile", hasTouch: view === "mobile" });
    const page = await ctx.newPage();
    await page.goto(base + (QUALITY === "high" ? "/" : `/?quality=${QUALITY}`), { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    if (HOLE !== null) {
      await page.evaluate((h) => window.__minigolf.goToHole(h), HOLE);
      await page.waitForTimeout(1800);
    }
    await page.addStyleTag({ content: ".hole-intro{display:none !important}" });
    const ball = await page.evaluate(() => window.__minigolf.ballScreen());
    const cup = await page.evaluate(() => window.__minigolf.worldToScreen(-2, -8, 0.1));
    const dx = cup.x - ball.x;
    const dy = cup.y - ball.y;
    const len = Math.hypot(dx, dy);
    const pull = view === "desktop" ? 150 : 110;
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) await page.mouse.move(ball.x - (dx / len) * (pull * i) / 6, ball.y - (dy / len) * (pull * i) / 6);
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => window.__minigolf.getState());
    console.log(view, "aim:", JSON.stringify(st.aim));
    await page.screenshot({ path: `${OUT}/aim-${view}.png` });
    await page.mouse.up();
    await ctx.close();
  }
  await browser.close();
} finally {
  server.kill("SIGKILL");
}
