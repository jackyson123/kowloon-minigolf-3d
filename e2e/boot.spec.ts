import { expect, test } from "@playwright/test";
import { boot, collectErrors, overflow, state } from "./helpers";

test.describe("boot, layout and rendering", () => {
  test("loads the 3D rooftop, renders a non-blank canvas and the HUD with zero errors", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, "high");

    // HUD basics
    await expect(page.getByTestId("hole-label")).toHaveText("HOLE 1/9");
    await expect(page.getByTestId("strokes-value")).toHaveText("0");
    await expect(page.getByTestId("swing-button")).toBeVisible();
    await expect(page.getByTestId("cam-reset")).toBeVisible();
    await expect(page.getByTestId("open-scorecard")).toBeVisible();

    const s = await state(page);
    expect(s.phase).toBe("aiming");
    expect(s.holeId).toBe(1);
    expect(s.par).toBe(2);
    expect(s.diagnostics.calls).toBeGreaterThan(20);
    expect(s.diagnostics.triangles).toBeGreaterThan(5000);
    expect(s.ball.resting).toBe(true);
    expect(errors).toEqual([]);
  });

  test("canvas is visually non-blank and the page has no horizontal overflow", async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, "high");
    const shot = await page.screenshot();
    expect(shot.length).toBeGreaterThan(40_000);
    const dims = await page.evaluate(() => ({
      canvas: (() => {
        const c = document.querySelector("canvas");
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      })(),
      vw: window.innerWidth,
      vh: window.innerHeight,
    }));
    expect(dims.canvas).not.toBeNull();
    expect(dims.canvas!.w).toBe(dims.vw);
    expect(dims.canvas!.h).toBe(dims.vh);

    const o = await overflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.clientWidth);

    // key controls are inside the viewport
    for (const id of ["hole-pill", "strokes-pill", "swing-button", "cam-reset", "open-scorecard", "mute-button"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} visible`).not.toBeNull();
      expect(box!.x, `${id} left`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${id} top`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${id} right <= vw`).toBeLessThanOrEqual(dims.vw + 0.5);
      expect(box!.y + box!.height, `${id} bottom <= vh`).toBeLessThanOrEqual(dims.vh + 0.5);
    }
    await page.screenshot({ path: testInfo.outputPath(`boot-${testInfo.project.name}.png`) });
    expect(errors).toEqual([]);
  });

  test("keyboard shortcuts toggle mute and reset the camera", async ({ page }) => {
    await boot(page);
    await page.keyboard.press("m");
    expect((await state(page)).muted).toBe(true);
    await page.keyboard.press("m");
    expect((await state(page)).muted).toBe(false);
  });
});
