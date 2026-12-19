export type Vec2 = { x: number; z: number };

export type WallKind = "parapet" | "brick" | "ac" | "wood" | "neon";

export interface WallDef {
  a: Vec2;
  b: Vec2;
  kind: WallKind;
}

export type SurfaceKind = "turf" | "wood" | "concrete";

export interface FloorZone {
  id: string;
  poly: Vec2[];
  surface: SurfaceKind;
  /** Rendering hint: should the extruded slab cast a shadow / render a building below. */
  raised?: boolean;
}

export interface SlopeZone {
  id: string;
  poly: Vec2[];
  /** Constant acceleration vector in world units / s² (downhill direction). */
  ax: number;
  az: number;
}

export interface BoostPad {
  id: string;
  cx: number;
  cz: number;
  /** Full width (local x) and length (local z) before rotation. */
  w: number;
  d: number;
  /** Rotation about Y in radians. */
  angle: number;
  /** Unit direction the pad launches the ball. */
  dir: Vec2;
  speed: number;
}

export interface CircleObstacle {
  x: number;
  z: number;
  r: number;
  kind: "pole" | "bumper" | "tank";
  restitution?: number;
}

export interface FanDef {
  id: string;
  x: number;
  z: number;
  radius: number;
  blades: number;
  /** Angular velocity in radians / second (sign = spin direction). */
  omega: number;
  phase: number;
  hubRadius: number;
}

export interface HazardZone {
  id: string;
  poly: Vec2[];
  kind: "water" | "void";
}

export interface CupDef {
  x: number;
  z: number;
  r: number;
}

export interface ShotDef {
  /** Aim direction angle in radians: dir = (cos a, sin a) on the XZ plane. */
  angle: number;
  /** Normalised power 0..1. */
  power: number;
}

export interface HoleDef {
  id: number;
  name: string;
  nameEn: string;
  par: number;
  blurb: string;
  tee: Vec2;
  cup: CupDef;
  floors: FloorZone[];
  walls: WallDef[];
  slopes: SlopeZone[];
  boosts: BoostPad[];
  circles: CircleObstacle[];
  fans: FanDef[];
  hazards: HazardZone[];
  /** Verified reference solution (strokes in order) — used by unit tests to prove solvability. */
  solution: ShotDef[];
  /** Neon accent colour for UI + scene highlights. */
  accent: number;
  /** Optional decor hints (prop kind at world x/z, relative to hole origin). */
  props?: { kind: string; x: number; z: number; rot?: number }[];
}
