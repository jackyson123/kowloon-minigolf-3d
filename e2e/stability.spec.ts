import { expect, test } from "@playwright/test";
import { advance, boot, collectErrors, state } from "./helpers";

test.describe("stability & resource budget", () => {
  test("cycling through every hole twice keeps GPU resources bounded", async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    const cycle = async (): Promise<{ geometries: number; textures: number; triangles: number; calls: number }> => {
      let last = { geometries: 0, textures: 0, triangles: 0, calls: 0 };
      for (let i = 0; i < 9; i += 1) {
        await page.evaluate((n) => window.__minigolf!.goToHole(n), i);
        const s = await advance(page, 0.5);
        expect(s.phase).toBe("aiming");
        await page.waitForTimeout(250);
        const cur = await state(page);
        last = {
          geometries: cur.diagnostics.geometries,
          textures: cur.diagnostics.textures,
          triangles: cur.diagnostics.triangles,
          calls: cur.diagnostics.calls,
        };
      }
      return last;
    };
    await cycle();
    const first = await cycle();
    expect(first.geometries).toBeLessThan(150);
    expect(first.textures).toBeLessThan(140);
    expect(first.triangles).toBeLessThan(80_000);
    expect(errors).toEqual([]);
  });
});
