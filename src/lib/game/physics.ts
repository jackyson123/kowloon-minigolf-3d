import { closestOnSegment, inBoostPad, pointInPoly, clamp } from "./geometry";
import type { FanDef, HoleDef, ShotDef, WallKind, Vec2 } from "./types";

/* ------------------------------------------------------------------ constants */

export const BALL_R = 0.32;
export const WALL_HALF = 0.18;
export const MIN_PUTT_SPEED = 4.6;
export const MAX_PUTT_SPEED = 19.5;
export const SPEED_CAP = 24;
export const STOP_SPEED = 0.16;
export const CAPTURE_SPEED = 9.0;
export const DEFAULT_FRICTION = 2.9;
export const WOOD_FRICTION = 1.7;
export const CONCRETE_FRICTION = 3.6;
export const CUP_FUNNEL_PULL = 11.5;
export const CUP_FUNNEL_RADIUS = 2.2; // multiplier of cup.r
export const FAN_BLADE_R = 0.22;
export const SIM_DT = 1 / 180;

export const RESTITUTION: Record<WallKind, number> = {
  parapet: 0.82,
  brick: 0.78,
  ac: 1.06,
  wood: 0.86,
  neon: 0.92,
};

export function powerToSpeed(power: number): number {
  const p = clamp(power, 0, 1);
  return MIN_PUTT_SPEED + p * (MAX_PUTT_SPEED - MIN_PUTT_SPEED);
}

/* ------------------------------------------------------------------ state */

export interface SimState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** World physics time in seconds — rotating fans are posed from this. */
  t: number;
  slow: number;
  resting: boolean;
  holed: boolean;
  oob: "water" | "void" | null;
  lastSafeX: number;
  lastSafeZ: number;
  latched: string[];
  onWood: boolean;
}

export type SimEvent =
  | { type: "wall"; kind: WallKind; x: number; z: number; speed: number }
  | { type: "circle"; index: number; kind: string; x: number; z: number; speed: number }
  | { type: "fan"; id: string; x: number; z: number; speed: number }
  | { type: "boost"; id: string; x: number; z: number }
  | { type: "wood"; on: boolean }
  | { type: "holed"; x: number; z: number }
  | { type: "oob"; kind: "water" | "void"; x: number; z: number }
  | { type: "rest"; x: number; z: number };

export function createSimState(hole: HoleDef): SimState {
  return {
    x: hole.tee.x,
    z: hole.tee.z,
    vx: 0,
    vz: 0,
    t: 0,
    slow: 0,
    resting: true,
    holed: false,
    oob: null,
    lastSafeX: hole.tee.x,
    lastSafeZ: hole.tee.z,
    latched: [],
    onWood: false,
  };
}

export function cloneSimState(s: SimState): SimState {
  return { ...s, latched: [...s.latched] };
}

/* ------------------------------------------------------------------ queries */

export function floorAt(hole: HoleDef, x: number, z: number) {
  for (const f of hole.floors) {
    if (pointInPoly(f.poly, x, z)) return f;
  }
  return null;
}

export function hazardAt(hole: HoleDef, x: number, z: number) {
  for (const h of hole.hazards) {
    if (pointInPoly(h.poly, x, z)) return h;
  }
  return null;
}

function edgeClearance(poly: Vec2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = closestOnSegment(a.x, a.z, b.x, b.z, x, z).dist;
    if (d < best) best = d;
  }
  return best;
}

/** True when the ball is comfortably clear of walls, obstacles, fans, open drops and boost pads. */
export function isSafeSpot(hole: HoleDef, x: number, z: number, margin: number): boolean {
  const floor = floorAt(hole, x, z);
  if (!floor) return false;
  if (edgeClearance(floor.poly, x, z) < BALL_R + margin) return false;
  for (const w of hole.walls) {
    const d = closestOnSegment(w.a.x, w.a.z, w.b.x, w.b.z, x, z).dist;
    if (d - WALL_HALF < BALL_R + margin) return false;
  }
  for (const c of hole.circles) {
    if (Math.hypot(x - c.x, z - c.z) - c.r < BALL_R + margin) return false;
  }
  for (const f of hole.fans) {
    if (Math.hypot(x - f.x, z - f.z) - f.radius < BALL_R + margin) return false;
  }
  for (const b of hole.boosts) {
    if (inBoostPad(b, x, z)) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ fans */

export function fanAngle(f: FanDef, t: number): number {
  return f.phase + f.omega * t;
}

/** Blade segments of a fan at time t: each [x1,z1,x2,z2]. */
export function fanBlades(f: FanDef, t: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < f.blades; i += 1) {
    const a = fanAngle(f, t) + (i * Math.PI * 2) / f.blades;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    out.push([f.x + dx * f.hubRadius * 0.6, f.z + dz * f.hubRadius * 0.6, f.x + dx * f.radius, f.z + dz * f.radius]);
  }
  return out;
}

/** Collision check against a fan at the current time (also used by scene animation helpers). */
export function fanBladePose(f: FanDef, t: number): { angle: number }[] {
  return fanBlades(f, t).map(([, , x2, z2]) => ({ angle: Math.atan2(z2 - f.z, x2 - f.x) }));
}

/* ------------------------------------------------------------------ the step */

/**
 * Advance the ball by one fixed substep. Mutates `s`.
 * Emits gameplay events through `emit` (optional; prediction omits it).
 */
export function stepSim(hole: HoleDef, s: SimState, dt: number, emit?: (e: SimEvent) => void): void {
  if (s.holed || s.oob) return;
  s.t += dt;

  /* ---- 1. floor / out-of-bounds */
  const floor = floorAt(hole, s.x, s.z);
  if (!floor) {
    const hz = hazardAt(hole, s.x, s.z);
    s.oob = hz?.kind === "water" ? "water" : "void";
    s.vx = 0;
    s.vz = 0;
    emit?.({ type: "oob", kind: s.oob, x: s.x, z: s.z });
    return;
  }
  const onWood = floor.surface === "wood";
  if (onWood !== s.onWood) {
    s.onWood = onWood;
    emit?.({ type: "wood", on: onWood });
  }

  /* ---- 2. slope acceleration */
  for (const sl of hole.slopes) {
    if (pointInPoly(sl.poly, s.x, s.z)) {
      s.vx += sl.ax * dt;
      s.vz += sl.az * dt;
    }
  }

  /* ---- 3. boost pads */
  for (const b of hole.boosts) {
    const inside = inBoostPad(b, s.x, s.z);
    const latched = s.latched.includes(b.id);
    if (inside && !latched) {
      const along = s.vx * b.dir.x + s.vz * b.dir.z;
      if (along < b.speed) {
        s.vx += b.dir.x * (b.speed - along);
        s.vz += b.dir.z * (b.speed - along);
      }
      s.latched.push(b.id);
      emit?.({ type: "boost", id: b.id, x: s.x, z: s.z });
    } else if (!inside && latched) {
      s.latched = s.latched.filter((id) => id !== b.id);
    }
  }

  /* ---- 4. rolling friction + light quadratic drag */
  const friction =
    floor.surface === "wood" ? WOOD_FRICTION : floor.surface === "concrete" ? CONCRETE_FRICTION : DEFAULT_FRICTION;
  const sp0 = Math.hypot(s.vx, s.vz);
  if (sp0 > 0) {
    const ns = Math.max(0, sp0 - friction * dt - 0.012 * sp0 * sp0 * dt);
    const k = ns / sp0;
    s.vx *= k;
    s.vz *= k;
  }

  /* ---- 5. cup funnel + capture */
  const cup = hole.cup;
  const cdx = cup.x - s.x;
  const cdz = cup.z - s.z;
  const cdist = Math.hypot(cdx, cdz);
  const funnelR = cup.r * CUP_FUNNEL_RADIUS;
  if (cdist < funnelR && cdist > 1e-4) {
    const pull = CUP_FUNNEL_PULL * (1 - cdist / funnelR);
    s.vx += (cdx / cdist) * pull * dt;
    s.vz += (cdz / cdist) * pull * dt;
  }
  if (cdist < cup.r * 0.92 && Math.hypot(s.vx, s.vz) <= CAPTURE_SPEED) {
    s.holed = true;
    s.x = cup.x;
    s.z = cup.z;
    s.vx = 0;
    s.vz = 0;
    emit?.({ type: "holed", x: cup.x, z: cup.z });
    return;
  }

  /* ---- 6. integrate */
  s.x += s.vx * dt;
  s.z += s.vz * dt;

  /* ---- 7. circular obstacles */
  for (let i = 0; i < hole.circles.length; i += 1) {
    const c = hole.circles[i];
    let dx = s.x - c.x;
    let dz = s.z - c.z;
    let d = Math.hypot(dx, dz);
    const minD = c.r + BALL_R;
    if (d < minD) {
      if (d < 1e-5) {
        dx = 1;
        dz = 0;
        d = 1;
      }
      const nx = dx / d;
      const nz = dz / d;
      s.x = c.x + nx * minD;
      s.z = c.z + nz * minD;
      const vn = s.vx * nx + s.vz * nz;
      if (vn < 0) {
        const e = c.restitution ?? 0.92;
        s.vx -= (1 + e) * vn * nx;
        s.vz -= (1 + e) * vn * nz;
        const tx = -nz;
        const tz = nx;
        const vt = (s.vx * tx + s.vz * tz) * 0.97;
        const vnAfter = s.vx * nx + s.vz * nz;
        s.vx = nx * vnAfter + tx * vt;
        s.vz = nz * vnAfter + tz * vt;
        if (-vn > 0.8) emit?.({ type: "circle", index: i, kind: c.kind, x: c.x, z: c.z, speed: -vn });
      }
    }
  }

  /* ---- 8. rotating fan blades (moving capsules) + hubs */
  for (const f of hole.fans) {
    // hub
    {
      let dx = s.x - f.x;
      let dz = s.z - f.z;
      let d = Math.hypot(dx, dz);
      const minD = f.hubRadius + BALL_R;
      if (d < minD) {
        if (d < 1e-5) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        const nx = dx / d;
        const nz = dz / d;
        s.x = f.x + nx * minD;
        s.z = f.z + nz * minD;
        const vn = s.vx * nx + s.vz * nz;
        if (vn < 0) {
          s.vx -= 1.8 * vn * nx;
          s.vz -= 1.8 * vn * nz;
        }
      }
    }
    const blades = fanBlades(f, s.t);
    for (const [x1, z1, x2, z2] of blades) {
      const cp = closestOnSegment(x1, z1, x2, z2, s.x, s.z);
      let dx = s.x - cp.x;
      let dz = s.z - cp.z;
      let d = Math.hypot(dx, dz);
      const minD = FAN_BLADE_R + BALL_R;
      if (d < minD) {
        if (d < 1e-5) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        const nx = dx / d;
        const nz = dz / d;
        s.x = cp.x + nx * minD;
        s.z = cp.z + nz * minD;
        // Blade surface velocity at the contact point: v = ω × r  → (-ω·(z−cz), ω·(x−cx))
        const ox = cp.x - f.x;
        const oz = cp.z - f.z;
        const bvx = -f.omega * oz;
        const bvz = f.omega * ox;
        let rvx = s.vx - bvx;
        let rvz = s.vz - bvz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          const e = 0.88;
          rvx -= (1 + e) * vn * nx;
          rvz -= (1 + e) * vn * nz;
          s.vx = bvx + rvx;
          s.vz = bvz + rvz;
          if (-vn > 0.8) emit?.({ type: "fan", id: f.id, x: cp.x, z: cp.z, speed: -vn });
        }
      }
    }
  }

  /* ---- 9. walls (capsule segments), a few relaxation passes for corners */
  for (let pass = 0; pass < 3; pass += 1) {
    let hit = false;
    for (const w of hole.walls) {
      const cp = closestOnSegment(w.a.x, w.a.z, w.b.x, w.b.z, s.x, s.z);
      let dx = s.x - cp.x;
      let dz = s.z - cp.z;
      let d = Math.hypot(dx, dz);
      const minD = WALL_HALF + BALL_R;
      if (d < minD) {
        hit = true;
        if (d < 1e-5) {
          // Centre exactly on the wall line: push along the wall normal (left of a→b).
          const ex = w.b.x - w.a.x;
          const ez = w.b.z - w.a.z;
          const el = Math.hypot(ex, ez) || 1;
          dx = -ez / el;
          dz = ex / el;
          d = 1;
        }
        const nx = dx / d;
        const nz = dz / d;
        s.x = cp.x + nx * minD;
        s.z = cp.z + nz * minD;
        const vn = s.vx * nx + s.vz * nz;
        if (vn < 0) {
          const e = RESTITUTION[w.kind];
          const impact = -vn;
          s.vx -= (1 + e) * vn * nx;
          s.vz -= (1 + e) * vn * nz;
          // tangential damping
          const tx = -nz;
          const tz = nx;
          const damp = w.kind === "wood" ? 0.985 : 0.96;
          const vt = (s.vx * tx + s.vz * tz) * damp;
          const vnAfter = s.vx * nx + s.vz * nz;
          s.vx = nx * vnAfter + tx * vt;
          s.vz = nz * vnAfter + tz * vt;
          if (w.kind === "ac") {
            const sp = Math.hypot(s.vx, s.vz);
            if (sp > 21) {
              s.vx *= 21 / sp;
              s.vz *= 21 / sp;
            }
          }
          if (impact > 0.8 && pass === 0) emit?.({ type: "wall", kind: w.kind, x: cp.x, z: cp.z, speed: impact });
        }
      }
    }
    if (!hit) break;
  }

  /* ---- 10. speed cap */
  const sp = Math.hypot(s.vx, s.vz);
  if (sp > SPEED_CAP) {
    s.vx *= SPEED_CAP / sp;
    s.vz *= SPEED_CAP / sp;
  }

  /* ---- 11. rest + rolling "last safe position" bookkeeping */
  if (sp < STOP_SPEED) {
    s.slow += dt;
  } else {
    s.slow = 0;
  }
  if (s.slow >= 0.18) {
    s.vx = 0;
    s.vz = 0;
    s.resting = true;
    s.slow = 0;
    if (floorAt(hole, s.x, s.z)) {
      s.lastSafeX = s.x;
      s.lastSafeZ = s.z;
    }
    emit?.({ type: "rest", x: s.x, z: s.z });
    return;
  }
  if (sp > 0.05 && sp < 3.0 && isSafeSpot(hole, s.x, s.z, 0.5)) {
    s.lastSafeX = s.x;
    s.lastSafeZ = s.z;
  }
}

/* ------------------------------------------------------------------ reference-solution runner */

export interface ShotsResult {
  holed: boolean;
  /** 1-based stroke number that sank the ball (0 if never). */
  holeAt: number;
  strokes: number;
  oob: boolean;
  x: number;
  z: number;
}

/**
 * Run a sequence of putts from the tee using the same fixed timestep as the live game.
 * Used by unit tests to prove every hole is solvable within par.
 */
export function runShots(hole: HoleDef, shots: ShotDef[], dt = SIM_DT): ShotsResult {
  const s = createSimState(hole);
  const maxSteps = Math.ceil(12 / dt);
  for (let i = 0; i < shots.length; i += 1) {
    if (s.oob || s.holed) break;
    if (!s.resting) return { holed: false, holeAt: 0, strokes: i, oob: false, x: s.x, z: s.z };
    const sh = shots[i];
    const sp = powerToSpeed(sh.power);
    s.vx = Math.cos(sh.angle) * sp;
    s.vz = Math.sin(sh.angle) * sp;
    s.resting = false;
    s.slow = 0;
    let steps = 0;
    while (steps < maxSteps) {
      stepSim(hole, s, dt);
      steps += 1;
      if (s.holed || s.oob || s.resting) break;
    }
    if (s.holed) return { holed: true, holeAt: i + 1, strokes: i + 1, oob: false, x: s.x, z: s.z };
    if (s.oob) return { holed: false, holeAt: 0, strokes: i + 1, oob: true, x: s.x, z: s.z };
  }
  return { holed: s.holed, holeAt: s.holed ? shots.length : 0, strokes: shots.length, oob: Boolean(s.oob), x: s.x, z: s.z };
}

/* ------------------------------------------------------------------ shot prediction */

export interface ShotOutcome {
  path: Vec2[];
  outcome: "rest" | "holed" | "oob";
  x: number;
  z: number;
  oobKind: "water" | "void" | null;
  /** First wall/obstacle bounce position (for aim feedback), if any. */
  firstBounce: Vec2 | null;
}

/**
 * Deterministically simulate a putt from (startX, startZ) at world time t0.
 * Pure: never mutates the hole or any shared state. Used for the live aim line,
 * tests and the offline hole solver.
 */
export function simulateShot(
  hole: HoleDef,
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  speed: number,
  t0 = 0,
  maxTime = 7,
): ShotOutcome {
  const len = Math.hypot(dirX, dirZ) || 1;
  const s: SimState = {
    x: startX,
    z: startZ,
    vx: (dirX / len) * speed,
    vz: (dirZ / len) * speed,
    t: t0,
    slow: 0,
    resting: false,
    holed: false,
    oob: null,
    lastSafeX: startX,
    lastSafeZ: startZ,
    latched: [],
    onWood: false,
  };
  const dt = SIM_DT;
  const path: Vec2[] = [{ x: startX, z: startZ }];
  let lastX = startX;
  let lastZ = startZ;
  let firstBounce: Vec2 | null = null;
  let outcome: ShotOutcome["outcome"] = "rest";

  const steps = Math.ceil(maxTime / dt);
  for (let i = 0; i < steps; i += 1) {
    stepSim(hole, s, dt, (e) => {
      if (!firstBounce && (e.type === "wall" || e.type === "circle" || e.type === "fan")) {
        firstBounce = { x: e.x, z: e.z };
      }
    });
    if (Math.hypot(s.x - lastX, s.z - lastZ) >= 0.24) {
      path.push({ x: s.x, z: s.z });
      lastX = s.x;
      lastZ = s.z;
      if (path.length >= 220) break;
    }
    if (s.holed) {
      outcome = "holed";
      path.push({ x: s.x, z: s.z });
      break;
    }
    if (s.oob) {
      outcome = "oob";
      path.push({ x: s.x, z: s.z });
      break;
    }
    if (s.resting) {
      outcome = "rest";
      path.push({ x: s.x, z: s.z });
      break;
    }
  }
  if (outcome === "rest" && (path[path.length - 1].x !== lastX || path[path.length - 1].z !== lastZ)) {
    path.push({ x: s.x, z: s.z });
  }
  return { path, outcome, x: s.x, z: s.z, oobKind: s.oob, firstBounce };
}
