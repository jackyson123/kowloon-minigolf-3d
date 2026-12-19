import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Local visual check: boots `next start`, opens the game at each viewport,
 * waits for the 3D scene, saves screenshots and prints console errors + diagnostics.
 *
 *   node scripts/shoot.mjs [outDir] [viewports] [quality]
 */
const PORT = process.env.PW_PORT ?? "3413";
const OUT = process.argv[2] ?? "downloads";
const VIEWS = (process.argv[3] ?? "desktop,mobile").split(",");
const QUALITY = process.argv[4] ?? "high";
mkdirSync(OUT, { recursive: true });

const TARGETS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 980, height: 1400 },
  mobile: { width: 390, height: 844 },
};

const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", PORT], {
  cwd: process.cwd(),
  stdio: "ignore",
  env: { ...process.env, NODE_ENV: "production" },
});

async function waitForServer(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* keep waiting */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("server did not start");
}

const base = `http://127.0.0.1:${PORT}`;
try {
  await waitForServer(base);
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"],
  });
  for (const name of VIEWS) {
    const t = TARGETS[name];
    if (!t) continue;
    const context = await browser.newContext({
      viewport: t,
      deviceScaleFactor: 1,
      locale: "zh-HK",
      timezoneId: "Asia/Hong_Kong",
      isMobile: name === "mobile",
      hasTouch: name === "mobile",
    });
    const page = await context.newPage();
    const problems = [];
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`console: ${m.text()}`);
      if (m.type() === "warning" && /hydrat|did not match/i.test(m.text())) problems.push(`hydration: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("requestfailed", (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`));

    const url = QUALITY === "high" ? base + "/" : `${base}/?quality=${QUALITY}`;
    const t0 = Date.now();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 90_000 });
    await page.waitForTimeout(2500);
    const state = await page.evaluate(() => window.__minigolf.getState());
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
    }));
    const file = path.join(OUT, `kowloon-minigolf-3d-local-${name}.png`);
    await page.screenshot({ path: file });
    console.log(
      JSON.stringify(
        {
          view: name,
          ms: Date.now() - t0,
          file,
          phase: state.phase,
          diag: state.diagnostics,
          overflow: overflow.scrollWidth - overflow.clientWidth,
          problems,
        },
        null,
        2,
      ),
    );
    await context.close();
  }
  await browser.close();
} finally {
  server.kill("SIGTERM");
}
