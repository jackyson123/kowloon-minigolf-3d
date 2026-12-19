import { HOLES, TOTAL_PAR } from "@/lib/game/holes";
import {
  BALL_R,
  SIM_DT,
  createSimState,
  powerToSpeed,
  simulateShot,
  stepSim,
  type SimEvent,
  type SimState,
} from "@/lib/game/physics";
import { clamp } from "@/lib/game/geometry";
import {
  mergeHoleResult,
  mergeRoundTotal,
  scoreHole,
  starsFor,
  type HoleResult,
  type Progress,
  type ScoreKey,
} from "@/lib/game/scoring";
import { readProgress, writeProgress } from "@/lib/game/storage";
import { MiniGolfWorld, type Quality, type WorldDiagnostics } from "@/lib/scene/world";
import { GameAudio } from "@/lib/scene/audio";

export type Phase = "aiming" | "rolling" | "oob" | "sinking" | "complete";

export interface HudState {
  phase: Phase;
  holeIndex: number;
  holeId: number;
  name: string;
  nameEn: string;
  par: number;
  blurb: string;
  accentCss: string;
  strokes: number;
  totalStrokes: number;
  totalPar: number;
  completed: number;
  results: (HoleResult | null)[];
  aimActive: boolean;
  aimPower: number;
  aimCancel: boolean;
  aimDirX: number;
  aimDirZ: number;
  muted: boolean;
  progress: Progress;
  starsCollected: number;
  roundComplete: boolean;
  lastResult: HoleResult | null;
  ballSpeed: number;
  ready: boolean;
  fps: number;
}

export type UiEvent =
  | { kind: "toast"; text: string; sub?: string; color?: string }
  | { kind: "holeDone"; index: number; result: HoleResult; heat: number; newBest: boolean; newStars: boolean }
  | { kind: "roundDone"; total: number; par: number; newRecord: boolean; progress: Progress };

export interface EngineOptions {
  onHud?: (hud: HudState) => void;
  onEvent?: (event: UiEvent) => void;
  reducedMotion?: boolean;
  quality?: Quality;
}

export interface StateSnapshot {
  ready: boolean;
  phase: Phase;
  holeIndex: number;
  holeId: number;
  strokes: number;
  par: number;
  totalStrokes: number;
  results: (HoleResult | null)[];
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
    /** Position of the actually rendered ball mesh (follows the physics ball every frame while rolling). */
    visX: number;
    visY: number;
    visZ: number;
  };
  visual: {
    /** Live Three.js ball mesh position + wake / spin diagnostics (what the player sees on screen). */
    ball: { x: number; y: number; z: number };
    visible: boolean;
    trail: number;
    trailInstances: number;
    spin: number;
  };
  aim: { active: boolean; power: number; dirX: number; dirZ: number; cancel: boolean };
  simTime: number;
  diagnostics: WorldDiagnostics;
  progress: Progress;
  camera: { el: number; az: number; dist: number; fov: number; x: number; y: number; z: number };
  fans: { x: number; z: number; angle: number; omega: number }[];
}

type AimState = {
  active: boolean;
  pointerId: number;
  startX: number;
  startY: number;
  startGround: { x: number; z: number } | null;
  dirX: number;
  dirZ: number;
  power: number;
  cancel: boolean;
};

export class MiniGolfEngine {
  private readonly world: MiniGolfWorld;
  private readonly audio = new GameAudio();

  private holeIndex = 0;
  private sim: SimState = createSimState(HOLES[0]);
  private phase: Phase = "aiming";
  private phaseTimer = 0;
  private strokes = 0;
  private results: (HoleResult | null)[] = Array.from({ length: HOLES.length }, () => null);
  private progress: Progress;
  private muted = false;
  private lastResult: HoleResult | null = null;

  private aim: AimState = {
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    startGround: null,
    dirX: 0,
    dirZ: -1,
    power: 0,
    cancel: false,
  };

  private ballY: number = BALL_R;
  private ballVisX = HOLES[0].tee.x;
  private ballVisZ = HOLES[0].tee.z;
  private fallVx = 0;
  private fallVz = 0;
  private fallVy = 0;
  private sinkFromX = 0;
  private sinkFromZ = 0;
  private prevVx = 0;
  private prevVz = 0;

  private accum = 0;
  private elapsed = 0;
  private last = 0;
  private raf = 0;
  private frames = 0;
  private fpsAccum = 0;
  private fps = 60;
  private hudDirty = true;
  private hudTimer = 0;
  private disposed = false;
  private readonly opts: EngineOptions;

  constructor(private readonly canvas: HTMLCanvasElement, opts: EngineOptions = {}) {
    this.opts = opts;
    this.progress = readProgress();
    this.muted = this.progress.muted;
    this.audio.setMuted(this.muted);

    const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const forced = params.get("quality");
    const quality: Quality = opts.quality ?? (forced === "low" || forced === "high" ? forced : "high");
    this.world = new MiniGolfWorld(canvas, quality);

    this.bindWorld();
    this.bindListeners();
    this.last = typeof performance !== "undefined" ? performance.now() : 0;
    this.raf = requestAnimationFrame(this.frame);
    this.hudDirty = true;
    this.emitHud();
  }

  /* ------------------------------------------------------------------ lifecycle */

  private bindWorld(): void {
    this.applyHoleView();
    this.resize();
  }

  private onResize = (): void => {
    this.resize();
  };
  private onVisibility = (): void => {
    this.last = performance.now();
  };
  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.world.notifyContextLost();
  };
  private onContextRestored = (): void => {
    this.world.rebuildAfterContextRestore();
  };

  // registered lazily so constructor can call bindWorld first
  private listenersBound = false;
  private bindListeners(): void {
    if (this.listenersBound || typeof window === "undefined") return;
    this.listenersBound = true;
    window.addEventListener("resize", this.onResize);
    window.addEventListener("orientationchange", this.onResize);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.canvas.addEventListener("webglcontextlost", this.onContextLost as EventListener);
    this.canvas.addEventListener("webglcontextrestored", this.onContextRestored as EventListener);
  }

  private resize(): void {
    this.world.resize(window.innerWidth, window.innerHeight);
  }

  private applyHoleView(): void {
    const hole = HOLES[this.holeIndex];
    this.world.setHole(hole);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.listenersBound && typeof window !== "undefined") {
      window.removeEventListener("resize", this.onResize);
      window.removeEventListener("orientationchange", this.onResize);
      document.removeEventListener("visibilitychange", this.onVisibility);
      this.canvas.removeEventListener("webglcontextlost", this.onContextLost as EventListener);
      this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored as EventListener);
    }
    this.audio.woodRoll(0);
    this.world.dispose();
    if (typeof window !== "undefined") {
      const w = window as unknown as { __minigolf?: unknown };
      if (w.__minigolf) delete w.__minigolf;
    }
  }

  /* ------------------------------------------------------------------ holes */

  get hole() {
    return HOLES[this.holeIndex];
  }

  goToHole(index: number, opts: { clearResult?: boolean } = {}): void {
    const i = Math.max(0, Math.min(HOLES.length - 1, index));
    this.holeIndex = i;
    if (opts.clearResult !== false) this.results[i] = null;
    this.sim = createSimState(HOLES[i]);
    // each hole starts its own physics clock so rotating fans always begin from the same phase
    this.strokes = 0;
    this.phase = "aiming";
    this.phaseTimer = 0;
    this.accum = 0;
    this.lastResult = null;
    this.aim.active = false;
    this.world.fx.clearAim();
    this.world.fx.resetMotionFx();
    this.resetBallVisual();
    this.applyHoleView();
    this.audio.woodRoll(0);
    this.audio.holeSwitch();
    this.hudDirty = true;
    this.emitHud();
  }

  restartRound(): void {
    this.results = Array.from({ length: HOLES.length }, () => null);
    this.goToHole(0);
  }

  nextHole(): void {
    if (this.holeIndex < HOLES.length - 1) this.goToHole(this.holeIndex + 1);
  }

  private resetBallVisual(): void {
    this.ballY = BALL_R;
    this.ballVisX = this.sim.x;
    this.ballVisZ = this.sim.z;
    this.fallVx = 0;
    this.fallVz = 0;
    this.fallVy = 0;
  }

  /* ------------------------------------------------------------------ input API (drag-to-putt) */

  pointerDown(clientX: number, clientY: number, pointerId = 1): boolean {
    if (this.phase !== "aiming" || !this.sim.resting) return false;
    this.aim.active = true;
    this.aim.pointerId = pointerId;
    this.aim.startX = clientX;
    this.aim.startY = clientY;
    this.aim.startGround = this.world.screenToGround(clientX, clientY);
    this.aim.power = 0;
    this.aim.cancel = true;
    this.hudDirty = true;
    this.emitHud();
    return true;
  }

  pointerMove(clientX: number, clientY: number, pointerId = 1): void {
    if (!this.aim.active || pointerId !== this.aim.pointerId) return;
    this.updateAim(clientX, clientY);
  }

  pointerUp(clientX?: number, clientY?: number, pointerId = 1): void {
    if (!this.aim.active || pointerId !== this.aim.pointerId) return;
    if (clientX !== undefined && clientY !== undefined) this.updateAim(clientX, clientY);
    const a = this.aim;
    if (a.cancel || a.power < 0.045) {
      this.cancelAim();
      return;
    }
    this.fire(a.dirX, a.dirZ, a.power);
  }

  cancelAim(): void {
    if (!this.aim.active) return;
    this.aim.active = false;
    this.aim.power = 0;
    this.aim.cancel = false;
    this.world.fx.clearAim();
    this.hudDirty = true;
    this.emitHud();
  }

  private updateAim(cx: number, cy: number): void {
    const a = this.aim;
    const cur = this.world.screenToGround(cx, cy);
    if (a.startGround && cur) {
      const dx = a.startGround.x - cur.x;
      const dz = a.startGround.z - cur.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.015) {
        a.dirX = dx / len;
        a.dirZ = dz / len;
      }
    }
    const px = Math.hypot(cx - a.startX, cy - a.startY);
    const ref = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.34, 130, 330);
    const power = clamp(px / ref, 0, 1);
    const cancel = power < 0.045;
    const changed = Math.abs(power - a.power) > 0.005 || a.cancel !== cancel;
    a.power = power;
    a.cancel = cancel;

    if (a.cancel) {
      this.world.fx.clearAim();
    } else {
      const hole = this.hole;
      const pred = simulateShot(hole, this.sim.x, this.sim.z, a.dirX, a.dirZ, powerToSpeed(power), this.sim.t, 6.2);
      this.world.fx.setAim(a.dirX, a.dirZ, power, pred.path, pred.outcome, pred.firstBounce, hole.accent);
    }
    if (changed) {
      this.hudDirty = true;
      this.emitHud();
    }
  }

  /** Launch a putt along (dirX, dirZ) with normalised power 0..1. */
  fire(dirX: number, dirZ: number, power: number): boolean {
    if (this.phase !== "aiming" || !this.sim.resting) return false;
    const len = Math.hypot(dirX, dirZ) || 1;
    const sp = powerToSpeed(power);
    this.strokes += 1;
    this.sim.vx = (dirX / len) * sp;
    this.sim.vz = (dirZ / len) * sp;
    this.sim.resting = false;
    this.sim.slow = 0;
    this.phase = "rolling";
    this.accum = 0;
    this.lastResult = null;
    this.aim.active = false;
    this.aim.power = 0;
    this.aim.cancel = false;
    this.world.fx.clearAim();
    // Kick-off feedback: shock ring + flash + dust puff at the tee, and seed the wake trail
    // so the ball visibly launches and rolls from the very first rendered frame.
    this.world.fx.strike(this.sim.x, this.sim.z, this.sim.vx, this.sim.vz, power);
    this.world.setFocus(this.sim.x, this.sim.z, "rolling");
    this.audio.resume();
    this.audio.putt(power);
    this.hudDirty = true;
    this.emitHud();
    return true;
  }

  /* ------------------------------------------------------------------ misc API */

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.audio.setMuted(muted);
    this.progress = { ...this.progress, muted };
    this.persist();
    this.hudDirty = true;
    this.emitHud();
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  orbit(dAz: number, dEl: number): void {
    this.world.orbit(dAz, dEl);
  }

  zoom(factor: number): void {
    this.world.zoom(factor);
  }

  resetView(): void {
    this.world.resetView();
  }

  uiSound(): void {
    this.audio.resume();
    this.audio.ui();
  }

  private persist(): void {
    writeProgress(this.progress);
  }

  /* ------------------------------------------------------------------ sim events */

  private onSimEvent = (e: SimEvent): void => {
    switch (e.type) {
      case "wall":
        this.audio.wall(e.kind, e.speed);
        break;
      case "circle":
        this.audio.circle(e.speed);
        break;
      case "fan":
        this.audio.fan(e.speed);
        break;
      case "boost":
        this.audio.boost();
        this.emit({ kind: "toast", text: "加速帶！", sub: "BOOST", color: "#4fe3ff" });
        break;
      case "holed":
        this.handleHoled();
        break;
      case "oob":
        this.handleOob(e.kind);
        break;
      case "rest":
        if (this.phase === "rolling") {
          this.phase = "aiming";
          this.audio.woodRoll(0);
          this.resetBallVisualToSim();
          this.hudDirty = true;
          this.emitHud();
        }
        break;
      case "wood":
        break;
    }
  };

  private resetBallVisualToSim(): void {
    this.ballVisX = this.sim.x;
    this.ballVisZ = this.sim.z;
    this.ballY = BALL_R;
  }

  private handleHoled(): void {
    if (this.phase !== "rolling") return;
    const hole = this.hole;
    const strokes = Math.max(1, this.strokes);
    const info = scoreHole(strokes, hole.par);
    const stars = starsFor(strokes, hole.par);
    const result: HoleResult = { strokes, stars, key: info.key as ScoreKey };
    this.results[this.holeIndex] = result;
    this.lastResult = result;
    const merged = mergeHoleResult(this.progress, hole.id, strokes, stars);
    this.progress = merged.progress;
    this.persist();

    this.sinkFromX = this.ballVisX;
    this.sinkFromZ = this.ballVisZ;
    this.phase = "sinking";
    this.phaseTimer = 0;
    this.audio.woodRoll(0);
    this.audio.cup(info.heat);
    if (this.opts.reducedMotion) this.world.fx.burst(hole.cup.x, hole.cup.z, 14);
    else this.world.fx.burst(hole.cup.x, hole.cup.z, 22 + Math.round(info.heat * 22));
    this.emit({
      kind: "holeDone",
      index: this.holeIndex,
      result,
      heat: info.heat,
      newBest: merged.newBest,
      newStars: merged.newStars,
    });
    this.hudDirty = true;
    this.emitHud();
  }

  private handleOob(kind: "water" | "void"): void {
    if (this.phase !== "rolling") return;
    this.phase = "oob";
    this.phaseTimer = 0;
    this.fallVx = this.prevVx * 0.55;
    this.fallVz = this.prevVz * 0.55;
    this.fallVy = 0.6;
    this.ballY = Math.max(-0.05, this.ballY - 0.08);
    this.audio.woodRoll(0);
    this.audio.oob(kind);
    this.emit({
      kind: "toast",
      text: kind === "water" ? "跌落水池！" : "跌落街！",
      sub: "OUT OF BOUNDS",
      color: "#ff6b6b",
    });
    this.hudDirty = true;
    this.emitHud();
  }

  private finishRound(): void {
    this.phase = "complete";
    this.phaseTimer = 0;
    const total = this.results.reduce((sum, r) => sum + (r ? r.strokes : 0), 0);
    const merged = mergeRoundTotal(this.progress, total);
    this.progress = merged.progress;
    this.persist();
    this.emit({ kind: "roundDone", total, par: TOTAL_PAR, newRecord: merged.newRecord, progress: this.progress });
    this.hudDirty = true;
    this.emitHud();
  }

  private fallBackToSafe(): void {
    this.strokes += 1;
    const s = this.sim;
    s.x = s.lastSafeX;
    s.z = s.lastSafeZ;
    s.vx = 0;
    s.vz = 0;
    s.resting = true;
    s.slow = 0;
    s.oob = null;
    s.holed = false;
    this.phase = "aiming";
    this.phaseTimer = 0;
    this.resetBallVisual();
    this.audio.penalty();
    this.emit({ kind: "toast", text: "+1 罰桿 · 返去原位", sub: "PENALTY STROKE", color: "#ffb43c" });
    this.hudDirty = true;
    this.emitHud();
  }

  /* ------------------------------------------------------------------ timing */

  private stepFrame(dt: number): void {
    const hole = this.hole;
    const sim = this.sim;

    if (this.phase === "rolling") {
      this.accum += dt;
      let steps = 0;
      const maxSteps = 16;
      // Remember the physics state just before the newest substep so the rendered ball can be
      // interpolated between the last two substeps (smooth motion at any refresh rate).
      let prevStepX = sim.x;
      let prevStepZ = sim.z;
      while (this.accum >= SIM_DT && steps < maxSteps && this.phase === "rolling") {
        prevStepX = sim.x;
        prevStepZ = sim.z;
        this.prevVx = sim.vx;
        this.prevVz = sim.vz;
        stepSim(hole, sim, SIM_DT, this.onSimEvent);
        this.accum -= SIM_DT;
        steps += 1;
      }
      if (steps >= maxSteps) this.accum = 0;
      if (this.phase === "rolling") {
        // The rendered ball must follow the physics ball every frame while it rolls. Previously
        // ballVisX/Z were only copied in aiming / sinking / oob phases, so the mesh stayed frozen
        // on the tee for the whole roll and then teleported to the resting spot when "rest" fired.
        const alpha = steps > 0 ? Math.min(1, this.accum / SIM_DT) : 1;
        this.ballVisX = prevStepX + (sim.x - prevStepX) * alpha;
        this.ballVisZ = prevStepZ + (sim.z - prevStepZ) * alpha;
        this.ballY = BALL_R;
      }
    } else {
      sim.t += dt;
    }

    // phase timers
    if (this.phase === "sinking") {
      this.phaseTimer += dt;
      // ease the ball into the cup
      const k = Math.min(1, this.phaseTimer / 0.32);
      this.ballVisX = this.sinkFromX + (hole.cup.x - this.sinkFromX) * k;
      this.ballVisZ = this.sinkFromZ + (hole.cup.z - this.sinkFromZ) * k;
      this.ballY = BALL_R - Math.min(1.0, this.phaseTimer * 2.6) * 0.95;
      if (this.phaseTimer >= 1.35) {
        if (this.holeIndex < HOLES.length - 1) {
          this.goToHole(this.holeIndex + 1);
        } else {
          this.finishRound();
        }
      }
    } else if (this.phase === "oob") {
      this.phaseTimer += dt;
      this.fallVy -= 26 * dt;
      this.ballY += this.fallVy * dt;
      this.ballVisX += this.fallVx * dt;
      this.ballVisZ += this.fallVz * dt;
      if (this.phaseTimer >= 0.85) {
        this.fallBackToSafe();
      }
    } else if (this.phase === "aiming") {
      this.ballVisX = sim.x;
      this.ballVisZ = sim.z;
      this.ballY = BALL_R;
    } else if (this.phase === "complete") {
      this.ballVisX = sim.x;
      this.ballVisZ = sim.z;
    }

    // wood roll bed
    if (this.phase === "rolling" && sim.onWood) {
      const sp = Math.hypot(sim.vx, sim.vz);
      this.audio.woodRoll(Math.min(1, sp / 9));
    }

    // sync visuals (the world poses fans & flag from the physics clock when it renders)
    this.world.fx.syncBall(
      this.ballVisX,
      this.ballY,
      this.ballVisZ,
      this.phase === "rolling" ? sim.vx : 0,
      this.phase === "rolling" ? sim.vz : 0,
      dt,
      true,
    );
    // subtle camera follow keeps the ball near the middle of the screen while it rolls
    this.world.setFocus(this.ballVisX, this.ballVisZ, this.phase);
    this.elapsed = Math.max(this.elapsed, sim.t);
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.frames += 1;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsAccum);
      this.frames = 0;
      this.fpsAccum = 0;
    }
    this.stepFrame(dt);
    this.world.render(dt, simElapsed(this.sim));
    this.hudTimer += dt;
    if (this.hudDirty && this.hudTimer > 0.03) {
      this.hudTimer = 0;
      this.emitHud();
    }
  };

  /** Deterministic headless stepping for tests (no rendering). */
  advance(seconds: number): void {
    const step = 1 / 60;
    let left = Math.max(0, seconds);
    while (left > 1e-6) {
      const dt = Math.min(step, left);
      this.stepFrame(dt);
      left -= dt;
    }
    this.hudDirty = true;
    this.emitHud();
  }

  /* ------------------------------------------------------------------ HUD */

  private buildHud(): HudState {
    const hole = this.hole;
    const totalStrokes =
      this.results.reduce((sum, r) => sum + (r ? r.strokes : 0), 0) + (this.results[this.holeIndex] ? 0 : this.strokes);
    const completed = this.results.filter(Boolean).length;
    return {
      phase: this.phase,
      holeIndex: this.holeIndex,
      holeId: hole.id,
      name: hole.name,
      nameEn: hole.nameEn,
      par: hole.par,
      blurb: hole.blurb,
      accentCss: `#${hole.accent.toString(16).padStart(6, "0")}`,
      strokes: this.strokes,
      totalStrokes,
      totalPar: TOTAL_PAR,
      completed,
      results: this.results.map((r) => (r ? { ...r } : null)),
      aimActive: this.aim.active,
      aimPower: this.aim.power,
      aimCancel: this.aim.cancel,
      aimDirX: this.aim.dirX,
      aimDirZ: this.aim.dirZ,
      muted: this.muted,
      progress: this.progress,
      starsCollected: Object.values(this.progress.stars).reduce((a, b) => a + b, 0),
      roundComplete: this.phase === "complete",
      lastResult: this.lastResult ? { ...this.lastResult } : null,
      ballSpeed: Math.hypot(this.sim.vx, this.sim.vz),
      ready: true,
      fps: this.fps,
    };
  }

  private emitHud(): void {
    this.hudDirty = false;
    this.opts.onHud?.(this.buildHud());
  }

  private emit(e: UiEvent): void {
    this.opts.onEvent?.(e);
  }

  /* ------------------------------------------------------------------ test hooks */

  private worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = this.world.screenOf(x, y, z);
    return v;
  }

  mountDebugHooks(): void {
    this.bindListeners();
    const api = {
      ready: true,
      getState: (): StateSnapshot => ({
        ready: true,
        phase: this.phase,
        holeIndex: this.holeIndex,
        holeId: this.hole.id,
        strokes: this.strokes,
        par: this.hole.par,
        totalStrokes: this.buildHud().totalStrokes,
        results: this.results.map((r) => (r ? { ...r } : null)),
        roundComplete: this.phase === "complete",
        muted: this.muted,
        ball: {
          x: this.sim.x,
          z: this.sim.z,
          y: this.ballY,
          vx: this.sim.vx,
          vz: this.sim.vz,
          speed: Math.hypot(this.sim.vx, this.sim.vz),
          resting: this.sim.resting,
          onWood: this.sim.onWood,
          visX: this.ballVisX,
          visY: this.ballY,
          visZ: this.ballVisZ,
        },
        visual: {
          ball: {
            x: this.world.fx.ball.position.x,
            y: this.world.fx.ball.position.y,
            z: this.world.fx.ball.position.z,
          },
          visible: this.world.fx.ball.visible,
          trail: this.world.fx.trailSampleCount,
          trailInstances: this.world.fx.trailInstanceCount,
          spin: this.world.fx.spinAngle,
        },
        aim: { active: this.aim.active, power: this.aim.power, dirX: this.aim.dirX, dirZ: this.aim.dirZ, cancel: this.aim.cancel },
        simTime: this.sim.t,
        diagnostics: this.world.diagnostics,
        progress: this.progress,
        camera: this.world.cameraInfo(),
        fans: this.hole.fans.map((f) => {
          const angle = f.phase + f.omega * this.sim.t;
          return { x: f.x, z: f.z, angle, omega: f.omega };
        }),
      }),
      advance: (seconds: number): StateSnapshot => {
        this.advance(seconds);
        return api.getState();
      },
      goToHole: (index: number): StateSnapshot => {
        this.goToHole(index);
        return api.getState();
      },
      restartRound: (): StateSnapshot => {
        this.restartRound();
        return api.getState();
      },
      fire: (angleRad: number, power: number): boolean => this.fire(Math.cos(angleRad), Math.sin(angleRad), power),
      /** QA seam: drop the ball somewhere on the course with a velocity (used to exercise OOB & hazards). */
      placeBall: (x: number, z: number, vx = 0, vz = 0): StateSnapshot => {
        if (this.phase === "aiming" || this.phase === "rolling") {
          this.sim.x = x;
          this.sim.z = z;
          this.sim.vx = vx;
          this.sim.vz = vz;
          this.sim.resting = false;
          this.sim.slow = 0;
          this.sim.oob = null;
          this.sim.holed = false;
          this.phase = "rolling";
          this.accum = 0;
          this.aim.active = false;
          this.world.fx.clearAim();
          this.ballVisX = x;
          this.ballVisZ = z;
          this.ballY = BALL_R;
          this.hudDirty = true;
          this.emitHud();
        }
        return api.getState();
      },
      cancelAim: (): void => this.cancelAim(),
      setMuted: (m: boolean): void => this.setMuted(m),
      worldToScreen: (x: number, z: number, y = 0.32): { x: number; y: number } => this.worldToScreen(x, y, z),
      ballScreen: (): { x: number; y: number } => this.worldToScreen(this.sim.x, BALL_R, this.sim.z),
      ballVisualScreen: (): { x: number; y: number } => {
        const p = this.world.fx.ball.position;
        return this.world.screenOf(p.x, p.y, p.z);
      },
      sceneStats: (): WorldDiagnostics => this.world.diagnostics,
    };
    (window as unknown as { __minigolf?: typeof api }).__minigolf = api;
  }

  get worldRef(): MiniGolfWorld {
    return this.world;
  }
}

function simElapsed(sim: SimState): number {
  return sim.t;
}

export { HOLES, TOTAL_PAR };
export type { WorldDiagnostics };
