import { describe, expect, it } from "vitest";
import { HOLES } from "@/lib/game/holes";
import {
  SIM_DT,
  cloneSimState,
  createSimState,
  powerToSpeed,
  runShots,
  stepSim,
  type SimState,
} from "@/lib/game/physics";
import type { HoleDef, ShotDef } from "@/lib/game/types";

/**
 * Two modes:
 *  - default `npm test`: asserts every hole's frozen `solution` sinks the ball within par.
 *  - `SOLVE=1 npm test -- -t solver`: brute-force searches for a solution per hole and prints JSON.
 */

function simulateOne(hole: HoleDef, from: SimState, shot: ShotDef) {
  const s = cloneSimState(from);
  const sp = powerToSpeed(shot.power);
  s.vx = Math.cos(shot.angle) * sp;
  s.vz = Math.sin(shot.angle) * sp;
  s.resting = false;
  s.slow = 0;
  const maxSteps = Math.ceil(11 / SIM_DT);
  for (let i = 0; i < maxSteps; i += 1) {
    stepSim(hole, s, SIM_DT);
    if (s.holed || s.oob || s.resting) break;
  }
  return s;
}

interface Node {
  state: SimState;
  shots: ShotDef[];
}

const POWERS = [0.18, 0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1.0];

function solveHole(hole: HoleDef): ShotDef[] | null {
  let frontier: Node[] = [{ state: createSimState(hole), shots: [] }];
  for (let depth = 1; depth <= hole.par; depth += 1) {
    const found: ShotDef[] = [];
    const next: Node[] = [];
    for (const node of frontier) {
      for (let a = 0; a < 360; a += 6) {
        const angle = (a * Math.PI) / 180;
        for (const power of POWERS) {
          const s = simulateOne(hole, node.state, { angle, power });
          if (s.holed) {
            found.push(...node.shots, { angle, power });
            break;
          }
          if (s.oob || !s.resting) continue;
          // skip shots that didn't move meaningfully
          if (Math.hypot(s.x - node.state.x, s.z - node.state.z) < 0.8) continue;
          next.push({ state: s, shots: [...node.shots, { angle, power }] });
        }
        if (found.length) break;
      }
      if (found.length) break;
    }
    if (found.length) {
      // refine for robustness
      let best = found;
      let bestScore = robustness(hole, best);
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < best.length; i += 1) {
          for (const da of [-0.02, -0.01, 0, 0.01, 0.02]) {
            for (const dp of [-0.03, -0.015, 0, 0.015, 0.03]) {
              const cand = best.map((s, idx) => (idx === i ? { angle: s.angle + da, power: Math.min(1, Math.max(0.05, s.power + dp)) } : s));
              if (cand[i].power === best[i].power && da === 0) continue;
              const r = runShots(hole, cand);
              if (r.holed && r.holeAt <= hole.par) {
                const sc = robustness(hole, cand);
                if (sc > bestScore) {
                  best = cand;
                  bestScore = sc;
                }
              }
            }
          }
        }
      }
      return best;
    }
    // de-duplicate by 1.3 grid, keep closest to cup (+ distinct time buckets)
    const cells = new Map<string, Node>();
    for (const n of next) {
      const key = `${Math.round(n.state.x / 1.3)}:${Math.round(n.state.z / 1.3)}`;
      const prev = cells.get(key);
      const d = Math.hypot(n.state.x - hole.cup.x, n.state.z - hole.cup.z);
      const pd = prev ? Math.hypot(prev.state.x - hole.cup.x, prev.state.z - hole.cup.z) : Infinity;
      if (d < pd) cells.set(key, n);
    }
    frontier = [...cells.values()]
      .sort((p, q) => Math.hypot(p.state.x - hole.cup.x, p.state.z - hole.cup.z) - Math.hypot(q.state.x - hole.cup.x, q.state.z - hole.cup.z))
      .slice(0, 18);
  }
  return null;
}

/** Count how many small perturbations around the solution still score within par. */
function robustness(hole: HoleDef, shots: ShotDef[]): number {
  let ok = 0;
  for (const da of [-0.012, 0, 0.012]) {
    for (const dp of [-0.015, 0, 0.015]) {
      const cand = shots.map((s) => ({ angle: s.angle + da, power: Math.min(1, Math.max(0.05, s.power + dp)) }));
      const r = runShots(hole, cand);
      if (r.holed && r.holeAt <= hole.par) ok += 1;
    }
  }
  return ok;
}

describe("solver", () => {
  const enabled = process.env.SOLVE === "1";
  it.skipIf(!enabled)(
    "searches every hole",
    () => {
      const out: Record<number, ShotDef[]> = {};
      for (const hole of HOLES) {
        const t0 = Date.now();
        const sol = solveHole(hole);
        out[hole.id] = sol ?? [];
        console.log(`HOLE ${hole.id} par ${hole.par} → ${sol ? `${sol.length} shots (${Date.now() - t0}ms)` : "NOT FOUND"}`);
        if (sol) console.log(JSON.stringify(sol.map((s) => ({ angle: Number(s.angle.toFixed(4)), power: Number(s.power.toFixed(3)) }))));
      }
      expect(Object.keys(out).length).toBe(9);
    },
    1_800_000,
  );
});

describe("hole solutions", () => {
  for (const hole of HOLES) {
    it(`hole ${hole.id} ${hole.nameEn} is solvable within par ${hole.par}`, () => {
      expect(hole.solution.length).toBeGreaterThan(0);
      const r = runShots(hole, hole.solution);
      expect(r.holed).toBe(true);
      expect(r.holeAt).toBeLessThanOrEqual(hole.par);
      expect(r.strokes).toBeLessThanOrEqual(hole.par);
    });
  }
});
