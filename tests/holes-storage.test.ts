import { describe, expect, it } from "vitest";
import { HOLES, TOTAL_PAR, getHole } from "@/lib/game/holes";
import { BALL_R, WALL_HALF, floorAt } from "@/lib/game/physics";
import { readProgress, writeProgress, STORAGE_KEY } from "@/lib/game/storage";
import { EMPTY_PROGRESS, type Progress } from "@/lib/game/scoring";
import { closestOnSegment as closest } from "@/lib/game/geometry";

describe("nine rooftop hole definitions", () => {
  it("defines exactly nine distinct holes with par 2–4 and total par 29", () => {
    expect(HOLES).toHaveLength(9);
    expect(new Set(HOLES.map((h) => h.id)).size).toBe(9);
    expect(new Set(HOLES.map((h) => h.name)).size).toBe(9);
    expect(new Set(HOLES.map((h) => h.nameEn)).size).toBe(9);
    expect(HOLES.map((h) => h.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const h of HOLES) {
      expect(h.par).toBeGreaterThanOrEqual(2);
      expect(h.par).toBeLessThanOrEqual(4);
      expect(h.name.length).toBeGreaterThan(1);
      expect(h.blurb.length).toBeGreaterThan(6);
    }
    expect(TOTAL_PAR).toBe(29);
    expect(getHole(99).id).toBe(9);
    expect(getHole(-3).id).toBe(1);
  });

  it("places every tee and cup on a floor with clearance from walls and obstacles", () => {
    for (const h of HOLES) {
      const teeFloor = floorAt(h, h.tee.x, h.tee.z);
      const cupFloor = floorAt(h, h.cup.x, h.cup.z);
      expect(teeFloor, `hole ${h.id} tee on floor`).toBeTruthy();
      expect(cupFloor, `hole ${h.id} cup on floor`).toBeTruthy();
      expect(h.cup.r).toBeGreaterThan(BALL_R);
      for (const w of h.walls) {
        const dTee = closest(w.a.x, w.a.z, w.b.x, w.b.z, h.tee.x, h.tee.z).dist;
        expect(dTee, `hole ${h.id} tee clear of wall`).toBeGreaterThan(WALL_HALF + BALL_R + 0.2);
        const dCup = closest(w.a.x, w.a.z, w.b.x, w.b.z, h.cup.x, h.cup.z).dist;
        expect(dCup, `hole ${h.id} cup clear of wall`).toBeGreaterThan(WALL_HALF + h.cup.r * 0.5);
      }
      for (const c of h.circles) {
        expect(Math.hypot(c.x - h.cup.x, c.z - h.cup.z)).toBeGreaterThan(c.r + h.cup.r + 0.3);
      }
      for (const f of h.fans) {
        expect(f.radius).toBeGreaterThan(f.hubRadius);
        expect(Math.abs(f.omega)).toBeGreaterThan(0.5);
        expect(Math.hypot(f.x - h.cup.x, f.z - h.cup.z)).toBeGreaterThan(f.radius);
      }
      void teeFloor;
      void cupFloor;
    }
  });

  it("has valid walls, unit boost directions and every promised HK rooftop mechanic", () => {
    const kinds = new Set<string>();
    let ac = 0;
    let boosts = 0;
    let slopes = 0;
    let fans = 0;
    let water = 0;
    let woodFloors = 0;
    let poles = 0;
    let bumpers = 0;
    for (const h of HOLES) {
      for (const w of h.walls) {
        expect(Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z)).toBeGreaterThan(0.05);
        kinds.add(w.kind);
        if (w.kind === "ac") ac += 1;
      }
      for (const b of h.boosts) {
        boosts += 1;
        expect(Math.hypot(b.dir.x, b.dir.z)).toBeCloseTo(1, 5);
        expect(b.speed).toBeGreaterThan(8);
        expect(floorAt(h, b.cx, b.cz)).toBeTruthy();
      }
      slopes += h.slopes.length;
      fans += h.fans.length;
      for (const hz of h.hazards) if (hz.kind === "water") water += 1;
      for (const f of h.floors) if (f.surface === "wood") woodFloors += 1;
      for (const c of h.circles) {
        if (c.kind === "pole") poles += 1;
        if (c.kind === "bumper") bumpers += 1;
      }
    }
    expect(ac).toBeGreaterThanOrEqual(5);
    expect(boosts).toBeGreaterThanOrEqual(3);
    expect(slopes).toBeGreaterThanOrEqual(2);
    expect(fans).toBeGreaterThanOrEqual(4);
    expect(water).toBeGreaterThanOrEqual(1);
    expect(woodFloors).toBeGreaterThanOrEqual(3);
    expect(poles).toBeGreaterThanOrEqual(5);
    expect(bumpers).toBeGreaterThanOrEqual(3);
    expect(kinds.has("parapet")).toBe(true);
    expect(kinds.has("wood")).toBe(true);
    expect(kinds.has("ac")).toBe(true);
    expect(kinds.has("neon")).toBe(true);
  });

  it("every hole has a reference solution no longer than its par", () => {
    for (const h of HOLES) {
      expect(h.solution.length).toBeGreaterThan(0);
      expect(h.solution.length).toBeLessThanOrEqual(h.par);
      for (const s of h.solution) {
        expect(s.power).toBeGreaterThan(0);
        expect(s.power).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("localStorage progress", () => {
  it("round-trips progress through storage", () => {
    const p: Progress = { bestTotal: 31, bestHole: { 1: 2, 3: 4 }, stars: { 1: 2, 3: 2 }, muted: true };
    writeProgress(p);
    expect(readProgress()).toEqual(p);
  });

  it("falls back to an empty profile when stored JSON is corrupt or hostile", () => {
    const g = globalThis as unknown as { window?: { localStorage?: unknown } };
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    g.window = { localStorage: fake };
    try {
      store.set(STORAGE_KEY, "{not valid json");
      expect(readProgress()).toEqual({ ...EMPTY_PROGRESS, bestHole: {}, stars: {} });

      store.set(STORAGE_KEY, JSON.stringify({ bestTotal: -5, bestHole: { 0: 3, 2: 999, 4: 3, x: 1 }, stars: { 1: 9, 2: 2 }, muted: "yes" }));
      const cleaned = readProgress();
      expect(cleaned.bestTotal).toBeNull();
      expect(cleaned.bestHole).toEqual({ 4: 3 });
      expect(cleaned.stars).toEqual({ 2: 2 });
      expect(cleaned.muted).toBe(false);
    } finally {
      delete g.window;
    }
  });
});
