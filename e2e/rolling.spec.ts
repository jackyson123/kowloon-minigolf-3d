import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { advance, boot, collectErrors, state } from "./helpers";

/** Hole 1 reference solution: angle 4.3782 rad, power 0.435. */
const HOLE1_SOLUTION: [number, number] = [4.3782, 0.435];
const HOLE1_CUP = { x: -2, z: -8 };
const HOLE1_TEE = { x: 3.9, z: 8.4 };

interface FrameSample {
  t: number;
  phase: string;
  simX: number;
  simZ: number;
  visX: number;
  visY: number;
  visZ: number;
  screenX: number;
  screenY: number;
  trail: number;
  trailInstances: number;
  spin: number;
}

/** Sample what is actually rendered on the next animation frames (real rAF, not headless advance). */
async function sampleRenderedFrames(page: Page, maxMs = 3200): Promise<FrameSample[]> {
  return page.evaluate((limit) => {
    return new Promise<FrameSample[]>((resolve) => {
      const out: FrameSample[] = [];
      const started = performance.now();
      const tick = () => {
        const api = window.__minigolf!;
        const s = api.getState();
        const scr = api.ballVisualScreen();
        out.push({
          t: performance.now() - started,
          phase: s.phase,
          simX: s.ball.x,
          simZ: s.ball.z,
          visX: s.visual.ball.x,
          visY: s.visual.ball.y,
          visZ: s.visual.ball.z,
          screenX: scr.x,
          screenY: scr.y,
          trail: s.visual.trail,
          trailInstances: s.visual.trailInstances,
          spin: s.visual.spin,
        });
        const done = out.length >= 2 && s.phase !== "rolling";
        if (done || performance.now() - started > limit) resolve(out);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, maxMs);
}

async function enableTouch(cdp: CDPSession): Promise<void> {
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
}

test.describe("ball rolling visibility", () => {
  test("after a putt, the rendered ball mesh moves through intermediate positions every frame (deterministic)", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);

    const fired = await page.evaluate((sol) => window.__minigolf!.fire(sol[0], sol[1]), HOLE1_SOLUTION);
    expect(fired).toBe(true);
    const start = await state(page);
    expect(start.phase).toBe("rolling");

    const samples = [start];
    for (let i = 0; i < 24; i += 1) {
      const s = await advance(page, 0.12);
      samples.push(s);
      if (s.phase !== "rolling") break;
    }

    const rolling = samples.filter((s) => s.phase === "rolling");
    expect(rolling.length).toBeGreaterThanOrEqual(5);

    // 1. the visible mesh position must track the physics ball within one substep (never frozen on the tee)
    for (const s of rolling) {
      expect(Math.abs(s.visual.ball.x - s.ball.x)).toBeLessThan(0.16);
      expect(Math.abs(s.visual.ball.z - s.ball.z)).toBeLessThan(0.16);
      expect(Math.abs(s.visual.ball.y - 0.32)).toBeLessThan(0.02);
    }

    // 2. multiple distinct intermediate positions on the way to the cup — not a teleport
    const visDist = rolling.map((s) => Math.hypot(s.visual.ball.x - HOLE1_TEE.x, s.visual.ball.z - HOLE1_TEE.z));
    let movingSteps = 0;
    for (let i = 1; i < visDist.length; i += 1) {
      if (visDist[i] - visDist[i - 1] > 0.03) movingSteps += 1;
    }
    expect(movingSteps).toBeGreaterThanOrEqual(4);
    const maxDist = Math.max(...visDist);
    expect(maxDist).toBeGreaterThan(2.0);
    // an intermediate sample exists strictly between tee and the furthest visible point
    expect(visDist.some((d) => d > maxDist * 0.15 && d < maxDist * 0.85)).toBe(true);
    // consecutive rendered frames never jump by the whole shot at once
    for (let i = 1; i < rolling.length; i += 1) {
      const jump = Math.hypot(rolling[i].visual.ball.x - rolling[i - 1].visual.ball.x, rolling[i].visual.ball.z - rolling[i - 1].visual.ball.z);
      expect(jump).toBeLessThan(3.2);
    }

    // 3. the wake trail and the rolling spin are live while the ball moves
    expect(Math.max(...rolling.map((s) => s.visual.trail))).toBeGreaterThan(1);
    expect(Math.max(...rolling.map((s) => s.visual.spin))).toBeGreaterThan(1.0);

    // 4. after any sinking animation finishes, the mesh sits exactly on the physics ball
    let settled = samples[samples.length - 1];
    for (let i = 0; i < 24 && settled.phase !== "aiming" && settled.phase !== "complete"; i += 1) {
      settled = await advance(page, 0.15);
    }
    expect(["aiming", "complete"]).toContain(settled.phase);
    expect(Math.abs(settled.visual.ball.x - settled.ball.x)).toBeLessThan(0.02);
    expect(Math.abs(settled.visual.ball.z - settled.ball.z)).toBeLessThan(0.02);
    expect(errors).toEqual([]);
  });

  test("real animation frames show the ball visibly travelling across the screen after releasing a putt", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);

    const ball = await page.evaluate(() => window.__minigolf!.ballScreen());
    const cupScreen = await page.evaluate((c) => window.__minigolf!.worldToScreen(c.x, c.z, 0.1), HOLE1_CUP);
    const dx = cupScreen.x - ball.x;
    const dy = cupScreen.y - ball.y;
    const len = Math.hypot(dx, dy);
    const pull = 110;
    const ux = dx / len;
    const uy = dy / len;

    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) {
      await page.mouse.move(ball.x - (ux * pull * i) / 6, ball.y - (uy * pull * i) / 6);
    }
    await page.mouse.up();
    expect((await state(page)).phase).toBe("rolling");

    const frames = await sampleRenderedFrames(page, 3200);
    const rolling = frames.filter((f) => f.phase === "rolling");
    const vp = page.viewportSize() ?? { width: 1440, height: 900 };
    expect(rolling.length).toBeGreaterThanOrEqual(3);

    // distinct rendered positions over consecutive frames on screen
    const screenPositions = rolling.map((f) => `${f.screenX.toFixed(1)},${f.screenY.toFixed(1)}`);
    expect(new Set(screenPositions).size).toBeGreaterThanOrEqual(3);

    // the mesh itself travels through intermediate points (not frozen, not teleported)
    const dist = rolling.map((f) => Math.hypot(f.visX - HOLE1_TEE.x, f.visZ - HOLE1_TEE.z));
    const travelled = Math.max(...dist) - Math.min(...dist);
    expect(travelled).toBeGreaterThan(0.8);
    expect(new Set(rolling.map((f) => `${f.visX.toFixed(2)},${f.visZ.toFixed(2)}`)).size).toBeGreaterThanOrEqual(3);

    // the mesh stays in sync with the simulation and inside the viewport while it rolls
    for (const f of rolling) {
      expect(Math.abs(f.visX - f.simX)).toBeLessThan(0.75);
      expect(Math.abs(f.visZ - f.simZ)).toBeLessThan(0.75);
      expect(f.screenX).toBeGreaterThan(0);
      expect(f.screenX).toBeLessThan(vp.width);
      expect(f.screenY).toBeGreaterThan(0);
      expect(f.screenY).toBeLessThan(vp.height);
    }

    // the rolling wake trail was actually drawn on screen during the roll
    expect(Math.max(...rolling.map((f) => f.trailInstances))).toBeGreaterThan(0);
    expect(Math.max(...rolling.map((f) => f.spin))).toBeGreaterThan(0.5);
    expect(errors).toEqual([]);
  });

  test("touch drag on the canvas launches the putt and the rendered ball rolls (Android Chrome pointer path)", async ({ page, context }) => {
    const errors = collectErrors(page);
    await boot(page);
    const cdp = await context.newCDPSession(page);
    await enableTouch(cdp);

    const ball = await page.evaluate(() => window.__minigolf!.ballScreen());
    const cupScreen = await page.evaluate((c) => window.__minigolf!.worldToScreen(c.x, c.z, 0.1), HOLE1_CUP);
    const dx = cupScreen.x - ball.x;
    const dy = cupScreen.y - ball.y;
    const len = Math.hypot(dx, dy);
    const pull = 110;
    const before = await state(page);

    // press on the ball and pull back, then lift the finger
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: ball.x, y: ball.y, id: 1 }] });
    for (let i = 1; i <= 6; i += 1) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: ball.x - (dx / len) * ((pull * i) / 6), y: ball.y - (dy / len) * ((pull * i) / 6), id: 1 }],
      });
      await page.waitForTimeout(16);
    }
    const during = await state(page);
    expect(during.aim.active).toBe(true);
    expect(during.aim.power).toBeGreaterThan(0.2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    const after = await state(page);
    expect(after.phase).toBe("rolling");
    expect(after.strokes).toBe(1);
    expect(after.aim.active).toBe(false);
    // the drag must not be mistaken for a camera orbit
    expect(Math.abs(after.camera.az - before.camera.az)).toBeLessThan(0.02);

    const rolled = await advance(page, 0.4);
    const movedVis = Math.hypot(rolled.visual.ball.x - HOLE1_TEE.x, rolled.visual.ball.z - HOLE1_TEE.z);
    expect(movedVis).toBeGreaterThan(0.4);
    expect(Math.abs(rolled.visual.ball.x - rolled.ball.x)).toBeLessThan(0.16);
    expect(Math.abs(rolled.visual.ball.z - rolled.ball.z)).toBeLessThan(0.16);
    expect(errors).toEqual([]);
  });

  test("touch drag starting on the SWING button also launches the putt", async ({ page, context }) => {
    const errors = collectErrors(page);
    await boot(page);
    const cdp = await context.newCDPSession(page);
    await enableTouch(cdp);
    const box = await page.getByTestId("swing-button").boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy, id: 1 }] });
    for (let i = 1; i <= 6; i += 1) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: cx - 10 * i, y: cy - 15 * i, id: 1 }],
      });
      await page.waitForTimeout(16);
    }
    const during = await state(page);
    expect(during.aim.active).toBe(true);
    expect(during.aim.power).toBeGreaterThan(0.2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    const after = await state(page);
    expect(after.phase).toBe("rolling");
    expect(after.strokes).toBe(1);
    const rolled = await advance(page, 0.4);
    const movedVis = Math.hypot(rolled.visual.ball.x - HOLE1_TEE.x, rolled.visual.ball.z - HOLE1_TEE.z);
    expect(movedVis).toBeGreaterThan(0.4);
    expect(errors).toEqual([]);
  });
});
