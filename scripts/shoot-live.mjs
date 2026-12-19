import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

/**
 * Live verification of https://kowloon-minigolf-3d.vercel.app across the three target viewports:
 *  - zero console / page errors and zero failed requests
 *  - WebGL canvas renders (draw calls, triangles)
 *  - real drag-to-putt moves the ball and increments strokes
 *  - scorecard + hole select works
 *  - desktop also plays a full nine-hole round with the reference solutions
 *  - saves the two required screenshots into /workspace/downloads
 */
const BASE = process.env.BASE ?? "https://kowloon-minigolf-3d.vercel.app";
const OUT = process.env.OUT ?? "/workspace/downloads";
mkdirSync(OUT, { recursive: true });

const SOLUTIONS = [
  [4.3782, 0.435],
  [4.6077, 0.9],
  [1.0472, 1.0],
  [1.6755, 0.78],
  [0.5883, 0.645],
  [3.6652, 1.0],
  [1.6555, 0.765],
  [0.3142, 1.0],
  [1.0572, 0.9],
];

const targets = [
  { name: "desktop", width: 1440, height: 900, mobile: false, shot: "kowloon-minigolf-3d-live-desktop.png" },
  { name: "tablet", width: 980, height: 1400, mobile: false, shot: "kowloon-minigolf-3d-live-tablet.png" },
  { name: "mobile", width: 390, height: 844, mobile: true, shot: "kowloon-minigolf-3d-live-mobile.png" },
];

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-lcd-text"],
});
const report = [];

async function state(page) {
  return page.evaluate(() => window.__minigolf.getState());
}
async function advance(page, s) {
  return page.evaluate((sec) => window.__minigolf.advance(sec), s);
}
async function advanceUntil(page, checkSrc, maxSeconds, step = 0.1) {
  let s = await state(page);
  let t = 0;
  const check = new Function("s", `return (${checkSrc})(s);`);
  while (!check(s) && t < maxSeconds) {
    s = await advance(page, step);
    t += step;
  }
  return s;
}

for (const t of targets) {
  const context = await browser.newContext({
    viewport: { width: t.width, height: t.height },
    locale: "zh-HK",
    timezoneId: "Asia/Hong_Kong",
    deviceScaleFactor: 1,
    isMobile: t.mobile,
    hasTouch: t.mobile,
  });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
    if (m.type() === "warning" && /hydrat|did not match/i.test(m.text())) problems.push(`hydration: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e)}`));
  page.on("requestfailed", (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`));
  const badResponses = [];
  page.on("response", (r) => {
    if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
  });

  const started = Date.now();
  const res = await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 120_000 });
  await page.waitForTimeout(1300);
  const first = await state(page);
  // required live screenshot (fresh visit, hole intro chip + HUD visible)
  await page.screenshot({ path: `${OUT}/${t.shot}` });

  // --- drag-to-putt on the live build: start on the ball, pull back toward the tee-side, release
  const ball = await page.evaluate(() => window.__minigolf.ballScreen());
  const cup = await page.evaluate(() => window.__minigolf.worldToScreen(-2, -8, 0.1));
  const dx = cup.x - ball.x;
  const dy = cup.y - ball.y;
  const len = Math.hypot(dx, dy);
  const pull = t.width < 500 ? 110 : 130;
  await page.mouse.move(ball.x, ball.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i += 1) {
    await page.mouse.move(ball.x - (dx / len) * (pull * i) / 6, ball.y - (dy / len) * (pull * i) / 6);
  }
  const during = await state(page);
  await page.screenshot({ path: `${OUT}/kowloon-minigolf-3d-live-${t.name}-aim.png` });
  await page.mouse.up();
  const afterUp = await state(page);
  const rolled = await advance(page, 1.5);
  const moved = Math.hypot(rolled.ball.x - first.ball.x, rolled.ball.z - first.ball.z);

  // --- scorecard + hole select
  await page.getByTestId("open-scorecard").click();
  const rows = await page.locator('[data-testid^="score-row-"]').count();
  await page.screenshot({ path: `${OUT}/kowloon-minigolf-3d-live-${t.name}-scorecard.png` });
  await page.getByTestId("play-hole-4").click();
  await page.waitForTimeout(200);
  const jumped = await state(page);
  const holeLabel = await page.getByTestId("hole-label").textContent();

  // --- overflow check
  const overflow = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));

  let round = null;
  if (t.name === "desktop") {
    // full nine-hole round with the reference solutions, then replay
    await page.evaluate(() => window.__minigolf.restartRound());
    for (let i = 0; i < 9; i += 1) {
      await page.evaluate(
        ({ n, sol }) => {
          window.__minigolf.goToHole(n);
          return window.__minigolf.fire(sol[0], sol[1]);
        },
        { n: i, sol: SOLUTIONS[i] },
      );
      const r = await advanceUntil(page, `s => Boolean(s.results[${i}]) || (${i} === 8 && s.phase === "complete")`, 6.5, 0.1);
      if (!r.results[i]) throw new Error(`live hole ${i + 1} was not recorded`);
      if (i < 8) {
        await advanceUntil(page, `s => s.holeIndex === ${i + 1}`, 2.5, 0.1);
      } else {
        await advanceUntil(page, `s => s.phase === "complete"`, 2.5, 0.1);
      }
    }
    await page.waitForTimeout(300);
    const done = await state(page);
    const modalVisible = await page.getByTestId("complete-modal").isVisible();
    await page.screenshot({ path: `${OUT}/kowloon-minigolf-3d-live-desktop-complete.png` });
    await page.getByTestId("play-again").click();
    await page.waitForTimeout(200);
    const fresh = await state(page);
    round = {
      phase: done.phase,
      total: done.totalStrokes,
      results: done.results.map((r) => r && r.strokes),
      bestTotal: done.progress.bestTotal,
      modalVisible,
      afterReplayHole: fresh.holeIndex,
      afterReplayCleared: fresh.results.every((r) => r === null),
    };
  }

  report.push({
    viewport: `${t.width}x${t.height}`,
    httpStatus: res?.status(),
    loadMs: Date.now() - started,
    phase: first.phase,
    diagnostics: first.diagnostics,
    camera: { el: Number(first.camera.el.toFixed(3)), dist: Number(first.camera.dist.toFixed(1)), fov: first.camera.fov },
    drag: {
      aimActiveDuring: during.aim.active,
      aimPowerDuring: Number(during.aim.power.toFixed(2)),
      strokesBefore: first.strokes,
      strokesAfter: afterUp.strokes,
      phaseAfter: afterUp.phase,
      movedWorldUnits: Number(moved.toFixed(2)),
    },
    scorecard: { rows, jumpedHoleId: jumped.holeId, holeLabel: holeLabel?.trim() },
    overflow: overflow.sw - overflow.cw,
    badResponses,
    problems,
    round,
  });
  await context.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
