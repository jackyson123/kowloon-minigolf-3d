import { expect, type Page } from "@playwright/test";

export interface Snapshot {
  ready: boolean;
  phase: string;
  holeIndex: number;
  holeId: number;
  strokes: number;
  par: number;
  totalStrokes: number;
  results: ({ strokes: number; stars: number; key: string } | null)[];
  roundComplete: boolean;
  muted: boolean;
  ball: {
    x: number;
    z: number;
    y: number;
    vx: number;
    vz: number;
    speed: number;
    resting: boolean;
    onWood: boolean;
    visX: number;
    visY: number;
    visZ: number;
  };
  visual: {
    ball: { x: number; y: number; z: number };
    visible: boolean;
    trail: number;
    trailInstances: number;
    spin: number;
  };
  aim: { active: boolean; power: number; dirX: number; dirZ: number; cancel: boolean };
  simTime: number;
  diagnostics: { calls: number; triangles: number; geometries: number; textures: number; post: boolean };
  progress: { bestTotal: number | null; bestHole: Record<string, number>; stars: Record<string, number>; muted: boolean };
  camera: { el: number; az: number; dist: number; fov: number; x: number; y: number; z: number };
}

declare global {
  interface Window {
    __minigolf?: {
      ready: boolean;
      getState: () => Snapshot;
      advance: (seconds: number) => Snapshot;
      goToHole: (index: number) => Snapshot;
      restartRound: () => Snapshot;
      fire: (angleRad: number, power: number) => boolean;
      placeBall: (x: number, z: number, vx?: number, vz?: number) => Snapshot;
      cancelAim: () => void;
      setMuted: (m: boolean) => void;
      worldToScreen: (x: number, z: number, y?: number) => { x: number; y: number };
      ballScreen: () => { x: number; y: number };
      ballVisualScreen: () => { x: number; y: number };
      sceneStats: () => Snapshot["diagnostics"];
    };
  }
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    if (msg.type() === "warning" && /hydrat|did not match/i.test(msg.text())) errors.push(`hydration: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${String(err)}`));
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ""}`));
  return errors;
}

export async function boot(page: Page, quality: "low" | "high" = "low"): Promise<void> {
  await page.goto(quality === "high" ? "/" : "/?quality=low", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForFunction(() => Boolean(window.__minigolf?.ready), null, { timeout: 90_000 });
  await expect(page.getByTestId("hud")).toBeVisible();
  await page.waitForTimeout(600);
}

export async function state(page: Page): Promise<Snapshot> {
  return page.evaluate(() => window.__minigolf!.getState());
}

export async function advance(page: Page, seconds: number): Promise<Snapshot> {
  return page.evaluate((s) => window.__minigolf!.advance(s), seconds);
}

export async function overflow(page: Page): Promise<{ scrollWidth: number; clientWidth: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

/** Drag from a screen point in the direction opposite to `toward` (screen px) by `pull` pixels. */
export async function dragPutt(
  page: Page,
  from: { x: number; y: number },
  awayFrom: { x: number; y: number },
  pull: number,
): Promise<void> {
  const dx = awayFrom.x - from.x;
  const dy = awayFrom.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // start on the ball, pull backwards (away from the target), then release
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i += 1) {
    await page.mouse.move(from.x - ux * (pull * i) / 6, from.y - uy * (pull * i) / 6);
  }
  await page.mouse.up();
}

/** Repeatedly advances the deterministic simulation until `check` passes (or maxSeconds elapses). */
export async function advanceUntil(
  page: Page,
  check: (s: Snapshot) => boolean,
  maxSeconds: number,
  step = 0.25,
): Promise<Snapshot> {
  let s = await state(page);
  let t = 0;
  while (!check(s) && t < maxSeconds) {
    s = await advance(page, step);
    t += step;
  }
  return s;
}
