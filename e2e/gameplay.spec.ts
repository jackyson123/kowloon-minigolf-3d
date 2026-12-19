import { expect, test } from "@playwright/test";
import { advance, advanceUntil, boot, collectErrors, state } from "./helpers";

/** Reference solutions frozen in src/lib/game/holes.ts (angle rad, power 0..1). */
const SOLUTIONS: [number, number][] = [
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

/** Hole 1 cup at (-2, -8); tee at (3.9, 8.4). */
const HOLE1_CUP = { x: -2, z: -8 };
const HOLE1_TEE = { x: 3.9, z: 8.4 };

test.describe("drag-to-putt", () => {
  test("dragging back from the ball shows the aim state, then releases a putt that moves the ball", async ({ page }) => {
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

    // press on the ball and pull back
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) {
      await page.mouse.move(ball.x - (ux * pull * i) / 6, ball.y - (uy * pull * i) / 6);
    }
    const during = await state(page);
    expect(during.aim.active).toBe(true);
    expect(during.aim.power).toBeGreaterThan(0.2);
    expect(during.aim.cancel).toBe(false);
    // aiming direction points from the ball toward the cup (screen-projected ground direction)
    expect(during.aim.dirX * (HOLE1_CUP.x - HOLE1_TEE.x) + during.aim.dirZ * (HOLE1_CUP.z - HOLE1_TEE.z)).toBeGreaterThan(0);
    expect(during.strokes).toBe(0);

    await page.mouse.up();
    const after = await state(page);
    expect(after.phase).toBe("rolling");
    expect(after.strokes).toBe(1);
    expect(after.aim.active).toBe(false);
    await expect(page.getByTestId("strokes-value")).toHaveText("1");

    // let physics run deterministically and confirm the ball really travelled
    const moved = await advance(page, 2.0);
    const dist = Math.hypot(moved.ball.x - HOLE1_TEE.x, moved.ball.z - HOLE1_TEE.z);
    expect(dist).toBeGreaterThan(1.5);
    expect(errors).toEqual([]);
  });

  test("releasing with a tiny drag cancels the shot (no stroke is spent)", async ({ page }) => {
    await boot(page);
    const ball = await page.evaluate(() => window.__minigolf!.ballScreen());
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    await page.mouse.move(ball.x + 3, ball.y + 3);
    const during = await state(page);
    expect(during.aim.cancel).toBe(true);
    await page.mouse.up();
    const after = await state(page);
    expect(after.strokes).toBe(0);
    expect(after.phase).toBe("aiming");
    expect(after.aim.active).toBe(false);
  });

  test("the round SWING button is also a working drag handle", async ({ page }) => {
    await boot(page);
    const box = await page.getByTestId("swing-button").boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 60, cy - 90, { steps: 5 });
    const during = await state(page);
    expect(during.aim.active).toBe(true);
    expect(during.aim.power).toBeGreaterThan(0.2);
    await page.mouse.up();
    const after = await state(page);
    expect(after.strokes).toBe(1);
    expect(after.phase).toBe("rolling");
  });

  test("Escape cancels an in-progress aim", async ({ page }) => {
    await boot(page);
    const ball = await page.evaluate(() => window.__minigolf!.ballScreen());
    await page.mouse.move(ball.x, ball.y);
    await page.mouse.down();
    await page.mouse.move(ball.x - 20, ball.y + 90, { steps: 4 });
    expect((await state(page)).aim.active).toBe(true);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    const after = await state(page);
    expect(after.strokes).toBe(0);
    expect(after.phase).toBe("aiming");
    expect(after.aim.active).toBe(false);
  });
});

test.describe("hazards and resets", () => {
  test("falling off the rooftop bridge costs +1 penalty and resets to the last safe spot", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__minigolf!.goToHole(3)); // hole 4: Footbridge Crossing
    // z = 0 sits in the gap in the bridge's left rail
    const placed = await page.evaluate(() => window.__minigolf!.placeBall(0, 0, -7, 0));
    expect(placed.holeId).toBe(4);
    expect(placed.phase).toBe("rolling");
    const falling = await advanceUntil(page, (s) => s.phase === "oob", 1.2);
    expect(falling.phase).toBe("oob");
    const reset = await advanceUntil(page, (s) => s.phase === "aiming", 1.5);
    expect(reset.phase).toBe("aiming");
    expect(reset.strokes).toBe(1);
    expect(reset.ball.resting).toBe(true);
    expect(Math.hypot(reset.ball.x - 1.3, reset.ball.z - 9.4)).toBeLessThan(0.3);
  });

  test("slipping into the Water Tank Lagoon is a water OOB with a penalty stroke", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.__minigolf!.goToHole(6)); // hole 7
    await page.evaluate(() => window.__minigolf!.placeBall(0, 2.2, 2.4, -2.2));
    const falling = await advanceUntil(page, (s) => s.phase === "oob", 1.5);
    expect(falling.phase).toBe("oob");
    const reset = await advanceUntil(page, (s) => s.phase === "aiming", 1.5);
    expect(reset.phase).toBe("aiming");
    expect(reset.strokes).toBe(1);
    expect(reset.ball.resting).toBe(true);
    // the ball drifted slowly along the plank before slipping off, so the last safe spot is on the plank
    expect(Math.abs(reset.ball.x)).toBeLessThan(1.2);
    expect(Math.abs(reset.ball.z)).toBeLessThan(3.2);
  });
});

test.describe("scorecard, hole select and hole flow", () => {
  test("scorecard lists all nine holes, and jumping to a hole switches the course", async ({ page }) => {
    await boot(page);
    await page.getByTestId("open-scorecard").click();
    await expect(page.getByTestId("scorecard-modal")).toBeVisible();
    for (let i = 0; i < 9; i += 1) await expect(page.getByTestId(`score-row-${i}`)).toBeVisible();
    await page.getByTestId("play-hole-4").click();
    await expect(page.getByTestId("scorecard-modal")).toBeHidden();
    await expect(page.getByTestId("hole-label")).toHaveText("HOLE 5/9");
    const s = await state(page);
    expect(s.holeId).toBe(5);
    expect(s.phase).toBe("aiming");
    await expect(page.getByTestId("strokes-value")).toHaveText("0");
  });

  test("sinking a hole records the score, shows the banner and auto-advances", async ({ page }) => {
    await boot(page);
    await page.evaluate((sol) => window.__minigolf!.fire(sol[0], sol[1]), SOLUTIONS[0]);
    const sunk = await advanceUntil(page, (s) => s.phase === "sinking", 4.5, 0.1);
    expect(sunk.phase).toBe("sinking");
    expect(sunk.results[0]).toEqual({ strokes: 1, stars: 3, key: "ace" });
    expect(sunk.strokes).toBe(1);
    // banner appears after the engine event flushes
    await page.waitForTimeout(400);
    await expect(page.getByTestId("result-banner")).toBeVisible();
    const next = await advanceUntil(page, (s) => s.holeIndex === 1, 2.0, 0.1);
    expect(next.holeIndex).toBe(1);
    expect(next.holeId).toBe(2);
    expect(next.strokes).toBe(0);
    await expect(page.getByTestId("hole-label")).toHaveText("HOLE 2/9");
  });

  test("playing all nine holes completes the round, saves the best score and replay starts over", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    for (let i = 0; i < 9; i += 1) {
      // switch hole and fire the reference solution in the same tick so the fans start at phase 0
      await page.evaluate(
        ({ n, sol }) => {
          window.__minigolf!.goToHole(n);
          return window.__minigolf!.fire(sol[0], sol[1]);
        },
        { n: i, sol: SOLUTIONS[i] },
      );
      const r = await advanceUntil(page, (s) => Boolean(s.results[i]) || (i === 8 && s.phase === "complete"), 6, 0.1);
      expect(r.results[i], `hole ${i + 1} recorded`).toBeTruthy();
      if (i < 8) {
        const n = await advanceUntil(page, (s) => s.holeIndex === i + 1, 2.5, 0.1);
        expect(n.holeIndex).toBe(i + 1);
      } else {
        const done = await advanceUntil(page, (s) => s.phase === "complete", 2.5, 0.1);
        expect(done.phase).toBe("complete");
        expect(done.roundComplete).toBe(true);
        expect(done.results.every(Boolean)).toBe(true);
        expect(done.totalStrokes).toBe(9);
        expect(done.progress.bestTotal).toBe(9);
      }
    }
    await expect(page.getByTestId("complete-modal")).toBeVisible();
    await expect(page.getByTestId("final-total")).toHaveText("9");
    await expect(page.getByTestId("complete-modal")).toContainText("天台球王");

    // scorecard from the complete screen
    await page.getByTestId("complete-scorecard").click();
    await expect(page.getByTestId("scorecard-modal")).toBeVisible();
    await page.getByTestId("close-scorecard").click();
    await expect(page.getByTestId("complete-modal")).toBeVisible();

    // play again
    await page.getByTestId("play-again").click();
    await expect(page.getByTestId("complete-modal")).toBeHidden();
    await expect(page.getByTestId("hole-label")).toHaveText("HOLE 1/9");
    const fresh = await state(page);
    expect(fresh.results.every((r) => r === null)).toBe(true);
    expect(fresh.progress.bestTotal).toBe(9);
    expect(errors).toEqual([]);
  });

  test("restarting from the scorecard clears the round", async ({ page }) => {
    await boot(page);
    await page.evaluate((sol) => window.__minigolf!.fire(sol[0], sol[1]), SOLUTIONS[0]);
    await advanceUntil(page, (s) => s.results[0] !== null, 5, 0.2);
    await advanceUntil(page, (s) => s.holeIndex === 1, 2.5, 0.1);
    await page.getByTestId("open-scorecard").click();
    await page.getByTestId("restart-round").click();
    await expect(page.getByTestId("scorecard-modal")).toBeHidden();
    await expect(page.getByTestId("hole-label")).toHaveText("HOLE 1/9");
    const s = await state(page);
    expect(s.results.every((r) => r === null)).toBe(true);
    expect(s.strokes).toBe(0);
  });
});

test.describe("HUD controls", () => {
  test("mute button toggles the sound state and persists it", async ({ page }) => {
    await boot(page);
    await page.getByTestId("mute-button").click();
    expect((await state(page)).muted).toBe(true);
    expect((await state(page)).progress.muted).toBe(true);
    await page.getByTestId("mute-button").click();
    expect((await state(page)).muted).toBe(false);
  });

  test("camera orbit buttons and reset move the view", async ({ page }) => {
    await boot(page);
    const before = await state(page);
    await page.getByTestId("cam-right").click();
    // the orbit smooths toward its target over rendered frames (slow under software WebGL)
    await page.waitForFunction(
      (az) => window.__minigolf!.getState().camera.az > az + 0.03,
      before.camera.az,
      { timeout: 15_000 },
    );
    const turned = await state(page);
    expect(turned.camera.az).toBeGreaterThan(before.camera.az + 0.03);
    await page.getByTestId("cam-up").click();
    await page.waitForFunction(
      (el) => window.__minigolf!.getState().camera.el > el + 0.01,
      turned.camera.el,
      { timeout: 15_000 },
    );
    const tilted = await state(page);
    expect(tilted.camera.el).toBeGreaterThan(turned.camera.el + 0.01);
    await page.getByTestId("cam-reset").click();
    await page.waitForFunction(() => Math.abs(window.__minigolf!.getState().camera.az) < 0.05, null, { timeout: 15_000 });
    const reset = await state(page);
    expect(Math.abs(reset.camera.az)).toBeLessThan(0.05);
  });

  test("first-time drag hint shows on a fresh visit and disappears after the first stroke", async ({ page }) => {
    await boot(page);
    await expect(page.getByTestId("drag-hint")).toBeVisible();
    await page.evaluate((sol) => window.__minigolf!.fire(sol[0], sol[1]), SOLUTIONS[0]);
    await advance(page, 0.2);
    await expect(page.getByTestId("drag-hint")).toBeHidden();
  });
});
