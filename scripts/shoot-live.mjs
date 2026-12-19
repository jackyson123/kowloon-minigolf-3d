import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

/**
 * Live verification of https://kowloon-minigolf-3d.vercel.app across the three target viewports:
 *  - zero console / page errors and zero failed requests
 *  - WebGL canvas renders (draw calls, triangles)
 *  - real drag-to-putt moves the ball AND the rendered ball mesh visibly travels across animated frames
 *  - scorecard + hole select works
 *  - desktop also plays a full nine-hole round with the reference solutions
 *  - saves the required screenshots into /workspace/downloads:
 *      kowloon-minigolf-3d-live-{desktop,tablet,mobile}.png
 *      kowloon-minigolf-3d-fix-rolling.png  (desktop, ball mid-roll with wake trail)
 *      kowloon-minigolf-3d-fix-mobile.png   (mobile, ball mid-roll with wake trail)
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

const ALL_TARGETS = [
  { name: "desktop", width: 1440, height: 900, mobile: false, shot: "kowloon-minigolf-3d-live-desktop.png" },
  { name: "tablet", width: 980, height: 1400, mobile: false, shot: "kowloon-minigolf-3d-live-tablet.png" },
  { name: "mobile", width: 390, height: 844, mobile: true, shot: "kowloon-minigolf-3d-live-mobile.png" },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const targets = ALL_TARGETS.filter((t) => !ONLY || ONLY.includes(t.name));

/** Screenshot with a short retry — SwiftShader occasionally drops a capture under heavy load. */
async function shot(page, path, attempts = 3) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await page.screenshot({ path, timeout: 60_000 });
      return;
    } catch (err) {
      if (i === attempts - 1) throw err;
      await page.waitForTimeout(500);
    }
  }
}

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

/** Pull back on the ball (mouse, or real CDP touch events on the mobile profile) and release for a putt. */
async function dragPutt(page, cdp, ball, cup, pull, useTouch) {
  const dx = cup.x - ball.x;
  const dy = cup.y - ball.y;
  const len = Math.hypot(dx, dy) || 1;
  const points = [];
  for (let i = 1; i <= 6; i += 1) {
    points.push({ x: ball.x - (dx / len) * ((pull * i) / 6), y: ball.y - (dy / len) * ((pull * i) / 6) });
  }
  if (useTouch && cdp) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: ball.x, y: ball.y, id: 1 }] });
    for (const p of points) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await page.waitForTimeout(12);
    }
  } else {
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    for (const p of points) await page.mouse.move(p.x, p.y);
  }
}
async function releasePutt(page, cdp, useTouch) {
  if (useTouch && cdp) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.up();
  }
}

/** Sample rendered rAF frames while the ball rolls; returns evidence of visible motion on screen. */
async function motionSample(page, maxMs = 3200) {
  return page.evaluate((limit) => {
    return new Promise((resolve) => {
      const frames = [];
      const started = performance.now();
      const tick = () => {
        const api = window.__minigolf;
        const s = api.getState();
        const scr = api.ballVisualScreen();
        frames.push({
          phase: s.phase,
          vis: s.visual.ball,
          sim: { x: s.ball.x, z: s.ball.z },
          scr,
          trail: s.visual.trailInstances,
          spin: s.visual.spin,
        });
        const done = frames.length >= 2 && s.phase !== "rolling";
        if (done || performance.now() - started > limit) {
          const rolling = frames.filter((f) => f.phase === "rolling");
          const positions = new Set(rolling.map((f) => `${f.vis.x.toFixed(2)},${f.vis.z.toFixed(2)}`));
          const screenPos = new Set(rolling.map((f) => `${f.scr.x.toFixed(1)},${f.scr.y.toFixed(1)}`));
          let maxLag = 0;
          for (const f of rolling) maxLag = Math.max(maxLag, Math.abs(f.vis.x - f.sim.x), Math.abs(f.vis.z - f.sim.z));
          const v0 = rolling[0]?.vis ?? { x: 0, z: 0 };
          let travel = 0;
          for (const f of rolling) travel = Math.max(travel, Math.hypot(f.vis.x - v0.x, f.vis.z - v0.z));
          resolve({
            sampledFrames: frames.length,
            rollingFrames: rolling.length,
            distinctRenderedPositions: positions.size,
            distinctScreenPositions: screenPos.size,
            travelWorldUnits: Number(travel.toFixed(2)),
            maxMeshSimLag: Number(maxLag.toFixed(2)),
            maxTrailInstances: Math.max(0, ...rolling.map((f) => f.trail)),
            maxSpin: Number(Math.max(0, ...rolling.map((f) => f.spin)).toFixed(2)),
            endPhase: frames[frames.length - 1].phase,
          });
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });
  }, maxMs);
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
  const cdp = t.mobile ? await context.newCDPSession(page) : null;
  if (cdp) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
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
  await shot(page, `${OUT}/${t.shot}`);

  // --- drag-to-putt on the live build: start on the ball, pull back toward the tee-side, release
  const ball = await page.evaluate(() => window.__minigolf.ballScreen());
  const cup = await page.evaluate(() => window.__minigolf.worldToScreen(-2, -8, 0.1));
  const pull = t.width < 500 ? 110 : 130;
  await dragPutt(page, cdp, ball, cup, pull, t.mobile);
  const during = await state(page);
  await shot(page, `${OUT}/kowloon-minigolf-3d-live-${t.name}-aim.png`);
  await releasePutt(page, cdp, t.mobile);
  const afterUp = await state(page);
  // real animated frames: is the rendered ball mesh moving on screen?
  const motion = await motionSample(page, 3200);
  const rolled = await advance(page, 1.5);
  const moved = Math.hypot(rolled.ball.x - first.ball.x, rolled.ball.z - first.ball.z);

  // --- dedicated mid-roll screenshot with the wake trail visible (desktop + mobile)
  let midRollShot = null;
  if (t.name === "desktop" || t.name === "mobile") {
    await page.evaluate(() => window.__minigolf.goToHole(0));
    await page.waitForTimeout(500);
    await page.addStyleTag({ content: ".hole-intro,.drag-hint{display:none !important}" });
    const b2 = await page.evaluate(() => window.__minigolf.ballScreen());
    const c2 = await page.evaluate(() => window.__minigolf.worldToScreen(-2, -8, 0.1));
    const ref = Math.min(Math.max(Math.min(t.width, t.height) * 0.34, 130), 330);
    await dragPutt(page, cdp, b2, c2, Math.round(ref * 0.47), t.mobile);
    await releasePutt(page, cdp, t.mobile);
    await advance(page, 0.42);
    // let the renderer draw the mid-roll frame (ball + wake trail)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const mid = await state(page);
    const filename = t.name === "desktop" ? "kowloon-minigolf-3d-fix-rolling.png" : "kowloon-minigolf-3d-fix-mobile.png";
    await shot(page, `${OUT}/${filename}`);
    midRollShot = {
      file: `${OUT}/${filename}`,
      phase: mid.phase,
      meshAt: { x: Number(mid.visual.ball.x.toFixed(2)), z: Number(mid.visual.ball.z.toFixed(2)) },
      simAt: { x: Number(mid.ball.x.toFixed(2)), z: Number(mid.ball.z.toFixed(2)) },
      teeAt: { x: 3.9, z: 8.4 },
      trailInstances: mid.visual.trailInstances,
      trailSamples: mid.visual.trail,
      spin: Number(mid.visual.spin.toFixed(2)),
    };
  }

  // --- scorecard + hole select
  await page.getByTestId("open-scorecard").click();
  const rows = await page.locator('[data-testid^="score-row-"]').count();
  await shot(page, `${OUT}/kowloon-minigolf-3d-live-${t.name}-scorecard.png`);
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
    await shot(page, `${OUT}/kowloon-minigolf-3d-live-desktop-complete.png`);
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
      renderedMotion: motion,
    },
    midRollShot,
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
const failed = report.some(
  (r) =>
    r.httpStatus !== 200 ||
    r.problems.length > 0 ||
    r.badResponses.length > 0 ||
    r.drag.phaseAfter !== "rolling" ||
    r.drag.renderedMotion.distinctRenderedPositions < 3 ||
    r.drag.renderedMotion.maxMeshSimLag > 0.8 ||
    r.overflow > 0,
);
if (failed) {
  console.error("LIVE VERIFICATION FAILED");
  process.exitCode = 1;
}
