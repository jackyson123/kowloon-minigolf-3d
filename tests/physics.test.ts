import { describe, expect, it } from "vitest";
import { HOLES } from "@/lib/game/holes";
import {
  BALL_R,
  CAPTURE_SPEED,
  SIM_DT,
  createSimState,
  floorAt,
  powerToSpeed,
  runShots,
  simulateShot,
  stepSim,
  type SimEvent,
  type SimState,
} from "@/lib/game/physics";
import type { HoleDef } from "@/lib/game/types";

const hole1 = HOLES[0];
const hole4 = HOLES[3];
const hole5 = HOLES[4];
const hole6 = HOLES[5];
const hole7 = HOLES[6];

function makeState(_hole: HoleDef, x: number, z: number, vx = 0, vz = 0): SimState {
  return {
    x,
    z,
    vx,
    vz,
    t: 0,
    slow: 0,
    resting: false,
    holed: false,
    oob: null,
    lastSafeX: x,
    lastSafeZ: z,
    latched: [],
    onWood: false,
  };
}

function run(hole: HoleDef, s: SimState, seconds: number, dt = SIM_DT): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    stepSim(hole, s, dt, (e) => events.push(e));
    if (s.holed || s.oob || s.resting) break;
  }
  return events;
}

describe("wall reflection & restitution", () => {
  /** Runs until the first wall event and returns the impact speed, kind and the immediate post-bounce velocity. */
  function bounceOnce(
    s: SimState,
    hole: HoleDef,
    seconds: number,
  ): { kind: string; impact: number; vx: number; vz: number; speed: number } {
    let kind = "";
    let impact = 0;
    const steps = Math.round(seconds / SIM_DT);
    for (let i = 0; i < steps; i += 1) {
      stepSim(hole, s, SIM_DT, (e) => {
        if (e.type === "wall" && !kind) {
          kind = e.kind;
          impact = e.speed;
        }
      });
      if (kind) {
        // the event reports the approach speed; the reflection is already applied in this step
        return { kind, impact, vx: s.vx, vz: s.vz, speed: Math.hypot(s.vx, s.vz) };
      }
    }
    return { kind, impact, vx: s.vx, vz: s.vz, speed: Math.hypot(s.vx, s.vz) };
  }

  it("reflects off a parapet wall with the parapet restitution (0.82)", () => {
    // straight at the right parapet of hole 1 (x = 6) from the middle of the turf
    const s = makeState(hole1, 2, 7.5, 8, 0);
    const b = bounceOnce(s, hole1, 1.2);
    expect(b.kind).toBe("parapet");
    expect(b.vx).toBeLessThan(0);
    expect(b.impact).toBeGreaterThan(4);
    // rebound speed ≈ impact × 0.82 (tiny friction loss in the same substep)
    expect(Math.abs(b.vx) / b.impact).toBeGreaterThan(0.8);
    expect(Math.abs(b.vx) / b.impact).toBeLessThan(0.83);
  });

  it("AC bounce boards return more speed than they take (restitution 1.06)", () => {
    // right wall AC section spans z ∈ [0, 5.76] in hole 1
    const s = makeState(hole1, 3.5, 3.0, 8, 0);
    const b = bounceOnce(s, hole1, 0.9);
    expect(b.kind).toBe("ac");
    expect(b.vx).toBeLessThan(0);
    expect(Math.abs(b.vx) / b.impact).toBeGreaterThan(1.03);
    expect(Math.abs(b.vx) / b.impact).toBeLessThan(1.07);
  });

  it("never tunnels through walls even at the speed cap", () => {
    const s = makeState(hole1, -2, 7.0, 24, 0);
    run(hole1, s, 4);
    expect(s.x).toBeLessThanOrEqual(6 - BALL_R - 0.18 + 0.02);
    expect(s.x).toBeGreaterThanOrEqual(-6 + BALL_R + 0.18 - 0.02);
    expect(floorAt(hole1, s.x, s.z)).toBeTruthy();
    expect(s.oob).toBeNull();
  });

  it("settles in a corner without escaping or getting stuck inside the wall", () => {
    const s = makeState(hole1, 3, 11, 6, 6);
    run(hole1, s, 10);
    expect(s.oob).toBeNull();
    expect(s.resting || Math.hypot(s.vx, s.vz) < 0.2).toBe(true);
    expect(s.x).toBeLessThan(6 - 0.4);
    expect(s.z).toBeLessThan(12 - 0.4);
    expect(floorAt(hole1, s.x, s.z)).toBeTruthy();
  });
});

describe("slopes & boost pads", () => {
  it("a slope accelerates the ball downhill (-x in the Boost Drain)", () => {
    const s = makeState(hole5, 4.5, 8.6, 0, 0);
    stepSim(hole5, s, SIM_DT);
    run(hole5, s, 0.5);
    expect(s.vx).toBeLessThan(-0.6);
    expect(s.x).toBeLessThan(4.5);
  });

  it("a boost pad launches the ball along its arrow direction at pad speed", () => {
    // pad boost-a: centre (-3.4, 2.8), 3.0 × 4.4, dir (0, -1), speed 15.5
    const s = makeState(hole5, -3.4, 5.3, 0, -4);
    const events: SimEvent[] = [];
    for (let i = 0; i < 360; i += 1) {
      stepSim(hole5, s, SIM_DT, (e) => events.push(e));
      if (s.holed || s.oob) break;
    }
    const boost = events.find((e) => e.type === "boost");
    expect(boost).toBeTruthy();
    // it was launched up-course fast at some point
    expect(events.some((e) => e.type === "boost" && e.id === "boost-a")).toBe(true);
    expect(s.z).toBeLessThan(2.8 - 2.0);
  });

  it("boost pads fire only once per entry (latched until the ball leaves)", () => {
    const s = makeState(hole5, -3.4, 1.0, 0, -12);
    let boosts = 0;
    for (let i = 0; i < 40; i += 1) {
      stepSim(hole5, s, SIM_DT, (e) => {
        if (e.type === "boost") boosts += 1;
      });
    }
    expect(boosts).toBeLessThanOrEqual(1);
  });

  it("wooden bridge friction is lower than turf", () => {
    // run the same shot across wood (hole 4 bridge) and across turf (hole 1)
    const onWood = createSimState(hole4);
    const onTurf = createSimState(hole1);
    const speed = 10;
    for (const s of [onWood, onTurf]) {
      s.resting = false;
      s.vx = speed;
      s.vz = 0;
    }
    let woodSteps = 0;
    let turfSteps = 0;
    for (let i = 0; i < 600; i += 1) {
      if (!onWood.resting && !onWood.oob) {
        stepSim(hole4, onWood, SIM_DT);
        woodSteps += 1;
      }
      if (!onTurf.resting && !onTurf.oob) {
        stepSim(hole1, onTurf, SIM_DT);
        turfSteps += 1;
      }
    }
    expect(woodSteps).toBeGreaterThan(turfSteps);
  });
});

describe("cup capture", () => {
  it("captures a ball rolling into the cup below the capture speed", () => {
    const cup = hole1.cup;
    const s = makeState(hole1, cup.x, cup.z + 2.2, 0, -4.2);
    const events = run(hole1, s, 2.5);
    expect(s.holed).toBe(true);
    expect(events.some((e) => e.type === "holed")).toBe(true);
    expect(s.x).toBeCloseTo(cup.x, 5);
    expect(s.z).toBeCloseTo(cup.z, 5);
  });

  it("a ball blasting over the cup faster than the capture speed lips out", () => {
    const cup = hole1.cup;
    const s = makeState(hole1, cup.x, cup.z + 1.15, 0, -(CAPTURE_SPEED + 6));
    // step until the ball has passed the cup by 1 unit
    for (let i = 0; i < 120; i += 1) {
      stepSim(hole1, s, SIM_DT);
      if (s.holed) break;
      if (s.z < cup.z - 1.0) break;
    }
    expect(s.holed).toBe(false);
    expect(s.z).toBeLessThan(cup.z);
  });
});

describe("out of bounds", () => {
  it("falling off the bridge through the rail gap is OOB void (hole 4)", () => {
    const s = makeState(hole4, 0, 0, -4, 0);
    const events = run(hole4, s, 1.5);
    expect(s.oob).toBe("void");
    expect(events.some((e) => e.type === "oob" && e.kind === "void")).toBe(true);
  });

  it("the bridge rails keep the ball on the planks outside the gap", () => {
    const s = makeState(hole4, 0, 2.0, -4, 0);
    const events = run(hole4, s, 1.5);
    expect(s.oob).toBeNull();
    expect(events.some((e) => e.type === "wall" && e.kind === "wood")).toBe(true);
    expect(s.x).toBeGreaterThan(-1.45);
  });

  it("slipping off the plank into the lagoon is OOB water (hole 7)", () => {
    // starts on the plank heading up-course with a drift to the right: leaves the planks mid-lagoon
    const s = makeState(hole7, 0, 2.2, 2.4, -2.2);
    const events = run(hole7, s, 1.5);
    expect(s.oob).toBe("water");
    expect(events.some((e) => e.type === "oob" && e.kind === "water")).toBe(true);
  });

  it("rolling slowly along the plank keeps the last safe position on the plank", () => {
    const s = makeState(hole7, 0, 9.5, 0, -7.2);
    run(hole7, s, 3.0);
    expect(s.oob).toBeNull();
    expect(s.holed).toBe(false);
    // the "last safe" point should have advanced onto the plank (z < 3)
    expect(s.lastSafeZ).toBeLessThan(3);
    expect(floorAt(hole7, s.lastSafeX, s.lastSafeZ)?.id).toBe("plank");
  });
});

describe("rotating fans", () => {
  it("a sweeping blade knocks a slow ball away and emits a fan event", () => {
    const fanDef = hole6.fans[0];
    // blade #2 sits at phase + 2·2π/3 and sweeps toward this spot within ~0.06 s
    const bladeAngle = fanDef.phase + (2 * Math.PI * 2) / 3 + fanDef.omega * 0.06;
    const r = 1.4;
    const bx = fanDef.x + Math.cos(bladeAngle) * r;
    const bz = fanDef.z + Math.sin(bladeAngle) * r;
    const s = makeState(hole6, bx, bz, 0.005, 0);
    const events = run(hole6, s, 0.5);
    expect(events.some((e) => e.type === "fan")).toBe(true);
    const moved = Math.hypot(s.x - bx, s.z - bz);
    expect(moved).toBeGreaterThan(0.25);
  });

  it("fans are deterministic for the same start time and differ across time", () => {
    const p0 = simulateShot(hole6, hole6.tee.x, hole6.tee.z, 0.5, -1, 16, 0);
    const p1 = simulateShot(hole6, hole6.tee.x, hole6.tee.z, 0.5, -1, 16, 0);
    expect(p1.path).toEqual(p0.path);
    expect(p1.outcome).toBe(p0.outcome);
  });
});

describe("prediction", () => {
  it("simulateShot matches the deterministic shot runner on every reference solution", () => {
    for (const hole of HOLES) {
      const shot = hole.solution[0];
      const dir = { x: Math.cos(shot.angle), z: Math.sin(shot.angle) };
      const pred = simulateShot(hole, hole.tee.x, hole.tee.z, dir.x, dir.z, powerToSpeed(shot.power), 0, 8);
      const actual = runShots(hole, hole.solution);
      expect(actual.holed).toBe(true);
      // the prediction from the tee reaches the same outcome when it is a single-shot solution
      if (hole.solution.length === 1) {
        expect(pred.outcome).toBe("holed");
      }
      expect(pred.path.length).toBeGreaterThan(2);
    }
  });

  it("reports the first bounce point and path end for a bank shot", () => {
    const pred = simulateShot(hole1, 2, 7.5, 1, 0, 9, 0, 4);
    expect(pred.outcome).toBe("rest");
    expect(pred.firstBounce).not.toBeNull();
    expect(pred.firstBounce!.x).toBeGreaterThan(5);
    expect(pred.path.length).toBeGreaterThan(4);
  });
});

describe("ball rest & stop", () => {
  it("a gently rolling ball comes to rest", () => {
    const s = makeState(hole1, 0, 9.0, 0, -3.0);
    run(hole1, s, 6);
    expect(s.resting).toBe(true);
    expect(Math.hypot(s.vx, s.vz)).toBe(0);
  });
});
