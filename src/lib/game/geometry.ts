import type { BoostPad, Vec2, WallDef, WallKind } from "./types";

/** Axis-aligned rectangle polygon, points ordered: top-left, top-right, bottom-right, bottom-left. */
export function rectPoly(x0: number, z0: number, x1: number, z1: number): Vec2[] {
  return [
    { x: x0, z: z0 },
    { x: x1, z: z0 },
    { x: x1, z: z1 },
    { x: x0, z: z1 },
  ];
}

/** Rotated rectangle polygon centred at (cx, cz): w along local x, d along local z, then rotated by angle. */
export function rotRectPoly(cx: number, cz: number, w: number, d: number, angle: number): Vec2[] {
  const hw = w / 2;
  const hd = d / 2;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const local: Vec2[] = [
    { x: -hw, z: -hd },
    { x: hw, z: -hd },
    { x: hw, z: hd },
    { x: -hw, z: hd },
  ];
  return local.map((p) => ({ x: cx + p.x * c - p.z * s, z: cz + p.x * s + p.z * c }));
}

/** Point in polygon (ray cast). Works for convex and concave simple polygons. */
export function pointInPoly(poly: Vec2[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Closest point on segment a→b to point p, with the distance and parameter t. */
export function closestOnSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  px: number,
  pz: number,
): { x: number; z: number; dist: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t;
  const z = az + dz * t;
  const ex = px - x;
  const ez = pz - z;
  return { x, z, dist: Math.hypot(ex, ez), t };
}

/** Is a point inside a rotated boost pad rectangle? */
export function inBoostPad(pad: BoostPad, x: number, z: number): boolean {
  const dx = x - pad.cx;
  const dz = z - pad.cz;
  const c = Math.cos(-pad.angle);
  const s = Math.sin(-pad.angle);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= pad.w / 2 && Math.abs(lz) <= pad.d / 2;
}

/**
 * Turn one edge of a polygon (by index) into wall segments.
 * `gaps` are [t0, t1] intervals along the edge (0 = a, 1 = b) left open.
 * `overrides` replace the kind on a sub-interval (e.g. an AC bounce board along a parapet).
 */
export function edgeWalls(
  poly: Vec2[],
  edge: number,
  kind: WallKind,
  gaps: [number, number][] = [],
  overrides: { t0: number; t1: number; kind: WallKind }[] = [],
): WallDef[] {
  const a = poly[edge];
  const b = poly[(edge + 1) % poly.length];
  const cuts = new Set<number>([0, 1]);
  for (const [g0, g1] of gaps) {
    cuts.add(Math.max(0, Math.min(1, g0)));
    cuts.add(Math.max(0, Math.min(1, g1)));
  }
  for (const o of overrides) {
    cuts.add(Math.max(0, Math.min(1, o.t0)));
    cuts.add(Math.max(0, Math.min(1, o.t1)));
  }
  const sorted = [...cuts].sort((p, q) => p - q);
  const out: WallDef[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const t0 = sorted[i];
    const t1 = sorted[i + 1];
    if (t1 - t0 < 1e-6) continue;
    const mid = (t0 + t1) / 2;
    if (gaps.some(([g0, g1]) => mid >= g0 && mid <= g1)) continue;
    let k: WallKind = kind;
    for (const o of overrides) {
      if (mid >= o.t0 && mid <= o.t1) k = o.kind;
    }
    out.push({
      a: { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 },
      b: { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 },
      kind: k,
    });
  }
  return out;
}

export interface PerimeterOptions {
  gaps?: Record<number, [number, number][]>;
  overrides?: Record<number, { t0: number; t1: number; kind: WallKind }[]>;
  skipEdges?: number[];
}

/** Walls around a whole polygon, edge by edge. */
export function perimeterWalls(poly: Vec2[], kind: WallKind, opts: PerimeterOptions = {}): WallDef[] {
  const out: WallDef[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    if (opts.skipEdges?.includes(i)) continue;
    out.push(...edgeWalls(poly, i, kind, opts.gaps?.[i] ?? [], opts.overrides?.[i] ?? []));
  }
  return out;
}

/** Bounding box of a set of polygons. */
export function polysBounds(polys: Vec2[][]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const poly of polys) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
  }
  return { minX, maxX, minZ, maxZ };
}

export function wallLength(w: WallDef): number {
  return Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
