import { edgeWalls, perimeterWalls, rectPoly, rotRectPoly } from "./geometry";
import type { BoostPad, FanDef, HoleDef, Vec2, WallDef, WallKind } from "./types";

const seg = (x1: number, z1: number, x2: number, z2: number, kind: WallKind = "parapet"): WallDef => ({
  a: { x: x1, z: z1 },
  b: { x: x2, z: z2 },
  kind,
});

const pad = (id: string, cx: number, cz: number, w: number, d: number, angle: number, speed: number): BoostPad => {
  const dx = Math.sin(angle);
  const dz = -Math.cos(angle);
  // Pad's local -z direction is "forward" (up-course), rotated by angle.
  const len = Math.hypot(dx, dz);
  return { id, cx, cz, w, d, angle, dir: { x: dx / len, z: dz / len }, speed };
};

const fan = (id: string, x: number, z: number, radius: number, blades: number, omega: number, phase: number, hubRadius = 0.42): FanDef => ({
  id,
  x,
  z,
  radius,
  blades,
  omega,
  phase,
  hubRadius,
});

/* ------------------------------------------------------------------ Hole 1 */
const h1Floor = rectPoly(-6, -12, 6, 12);
const h1: HoleDef = {
  id: 1,
  name: "天台熱身",
  nameEn: "Rooftop Warm-up",
  par: 2,
  blurb: "一牆之隔，沿右邊上，兜過矮牆搵旗桿。試下拖桿手感先！",
  tee: { x: 3.9, z: 8.4 },
  cup: { x: -2.0, z: -8.0, r: 0.62 },
  floors: [{ id: "roof", poly: h1Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h1Floor, "parapet", {
      overrides: { 1: [{ t0: 0.5, t1: 0.74, kind: "ac" }] },
    }),
    seg(-6, 0.5, 0.2, 0.5, "parapet"),
  ],
  slopes: [],
  boosts: [],
  circles: [],
  fans: [],
  hazards: [],
  solution: [{ angle: 4.3782, power: 0.435 }],
  accent: 0x3fe6ff,
};

/* ------------------------------------------------------------------ Hole 2 */
const h2Floor = rectPoly(-5.2, -13, 5.2, 13);
const h2: HoleDef = {
  id: 2,
  name: "冷氣機反彈牆",
  nameEn: "AC Bounce Alley",
  par: 3,
  blurb: "冷氣機位會將個波彈返出去！借右邊反彈牆轉入中廊，再兜入左邊旗袋。",
  tee: { x: 3.2, z: 10.5 },
  cup: { x: -3.0, z: -10.2, r: 0.62 },
  floors: [{ id: "roof", poly: h2Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h2Floor, "parapet", {
      // right wall AC bank: z from 6 down to -4 → t = (z + 13) / 26
      overrides: {
        1: [{ t0: 0.3462, t1: 0.7308, kind: "ac" }],
        0: [{ t0: 0.28, t1: 0.72, kind: "ac" }],
      },
    }),
    seg(0, 5.5, 0, -1.0, "parapet"),
    seg(-5.2, -5.0, 1.2, -5.0, "parapet"),
  ],
  slopes: [],
  boosts: [],
  circles: [],
  fans: [],
  hazards: [],
  solution: [{ angle: 4.6077, power: 0.9 }],
  accent: 0xffb43c,
};

/* ------------------------------------------------------------------ Hole 3 */
const h3Floor = rectPoly(-6, -13, 6, 13);
const h3: HoleDef = {
  id: 3,
  name: "晾衫竹陣",
  nameEn: "Drying-Rack Slalom",
  par: 3,
  blurb: "五支晾衫竹左穿右插，撞到會彈開。慢慢扭彎，或者借左右冷氣機位反彈。",
  tee: { x: 0, z: 10.6 },
  cup: { x: 0, z: -10.6, r: 0.62 },
  floors: [{ id: "roof", poly: h3Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h3Floor, "parapet", {
      overrides: {
        // left wall z ∈ [2, 6] → t = (z+13)/26
        3: [{ t0: 0.5769, t1: 0.7308, kind: "ac" }],
        // right wall z ∈ [-6, -2]
        1: [{ t0: 0.2692, t1: 0.4231, kind: "ac" }],
      },
    }),
  ],
  slopes: [],
  boosts: [],
  circles: [
    { x: 0.3, z: 5.2, r: 0.5, kind: "pole" },
    { x: -2.9, z: 1.6, r: 0.5, kind: "pole" },
    { x: 2.9, z: -1.2, r: 0.5, kind: "pole" },
    { x: -1.8, z: -5.2, r: 0.5, kind: "pole" },
    { x: 1.8, z: -8.0, r: 0.5, kind: "pole" },
  ],
  fans: [],
  hazards: [],
  solution: [{ angle: 1.0472, power: 1.0 }],
  accent: 0x43ffa3,
};

/* ------------------------------------------------------------------ Hole 4 */
const h4A = rectPoly(-5, 3.2, 5, 13);
const h4B = rectPoly(-5, -13, 5, -3.2);
const h4Bridge = rectPoly(-1.45, -3.3, 1.45, 3.3);
const h4: HoleDef = {
  id: 4,
  name: "跨樓木橋",
  nameEn: "Footbridge Crossing",
  par: 3,
  blurb: "過窄木橋去隔籬座樓！木橋左邊有個缺口，大力咗或者歪咗就跌落街。",
  tee: { x: 1.3, z: 9.4 },
  cup: { x: 0, z: -9.8, r: 0.62 },
  floors: [
    { id: "near", poly: h4A, surface: "turf" },
    { id: "far", poly: h4B, surface: "turf" },
    { id: "bridge", poly: h4Bridge, surface: "wood" },
  ],
  walls: [
    // Near platform: opening on its far edge (z = 3.2, x ∈ [-1.45, 1.45])
    ...perimeterWalls(h4A, "parapet", { gaps: { 0: [[0.355, 0.645]] } }),
    // Far platform: opening on its near edge (z = -3.2)
    ...perimeterWalls(h4B, "parapet", {
      gaps: { 2: [[0.355, 0.645]] },
      overrides: { 1: [{ t0: 0.35, t1: 0.72, kind: "ac" }] },
    }),
    // Bridge rails with a gap on the left side (x = -1.45, z ∈ [-0.75, 0.75] → t in [0.386, 0.614] of 3.2→-3.2)
    seg(-1.45, 3.2, -1.45, 0.75, "wood"),
    seg(-1.45, -0.75, -1.45, -3.2, "wood"),
    seg(1.45, 3.2, 1.45, -3.2, "wood"),
  ],
  slopes: [],
  boosts: [],
  circles: [],
  fans: [],
  hazards: [],
  solution: [{ angle: 1.6755, power: 0.78 }],
  accent: 0xffc06a,
};

/* ------------------------------------------------------------------ Hole 5 */
const h5Floor = rectPoly(-6, -13, 6, 13);
const h5: HoleDef = {
  id: 5,
  name: "斜渠加速帶",
  nameEn: "Boost Drain",
  par: 3,
  blurb: "右邊斜台會將個波拉向左；踩中發光箭嘴加速帶，一飛衝上左邊旗袋。",
  tee: { x: 3.2, z: 10.4 },
  cup: { x: -3.4, z: -10.0, r: 0.62 },
  floors: [{ id: "roof", poly: h5Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h5Floor, "parapet"),
    seg(-0.6, -4.2, 6, -4.2, "parapet"),
  ],
  slopes: [{ id: "ramp", poly: rectPoly(0.8, -6.5, 6, 9.5), ax: -5.2, az: 0 }],
  boosts: [pad("boost-a", -3.4, 2.8, 3.0, 4.4, 0, 15.5)],
  circles: [],
  fans: [],
  hazards: [],
  solution: [{ angle: 0.5883, power: 0.645 }],
  accent: 0x3fe6ff,
};

/* ------------------------------------------------------------------ Hole 6 */
const h6Floor = rectPoly(-7, -13.5, 7, 13.5);
const h6: HoleDef = {
  id: 6,
  name: "抽氣扇迷宮",
  nameEn: "Extractor Fan Maze",
  par: 4,
  blurb: "兩把大抽氣扇轉住擋路，俾扇葉掃到會飛出界！捉準時機，兜個大彎去左上角。",
  tee: { x: 5.0, z: 10.6 },
  cup: { x: -5.0, z: -10.4, r: 0.62 },
  floors: [{ id: "roof", poly: h6Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h6Floor, "parapet", {
      overrides: {
        // top wall AC bank (z = -13.5, x from -7..7): centre section t 0.25..0.75
        0: [{ t0: 0.25, t1: 0.75, kind: "ac" }],
      },
    }),
    seg(0, 7, 0, -7, "parapet"),
  ],
  slopes: [],
  boosts: [],
  circles: [],
  fans: [fan("fan-r", 3.5, 2.6, 2.5, 3, 2.2, 0.4), fan("fan-l", -3.5, -2.6, 2.5, 3, -2.5, 1.1)],
  hazards: [],
  solution: [{ angle: 3.6652, power: 1.0 }],
  accent: 0xff4fd8,
};

/* ------------------------------------------------------------------ Hole 7 */
const h7Near = rectPoly(-6, 2.6, 6, 13);
const h7Far = rectPoly(-6, -13, 6, -2.6);
const h7Plank: Vec2[] = rectPoly(-1.35, -3.0, 1.35, 3.0);
const h7: HoleDef = {
  id: 7,
  name: "水塔浮島",
  nameEn: "Water Tank Lagoon",
  par: 3,
  blurb: "天台中間係水塔水池，跌咗落水要罰一桿。只有中間條木板橋過到對面。",
  tee: { x: 1.5, z: 9.8 },
  cup: { x: -1.2, z: -9.8, r: 0.62 },
  floors: [
    { id: "near", poly: h7Near, surface: "turf" },
    { id: "far", poly: h7Far, surface: "turf" },
    { id: "plank", poly: h7Plank, surface: "wood" },
  ],
  walls: [
    ...perimeterWalls(h7Near, "parapet", { gaps: { 0: [[0.3875, 0.6125]] } }),
    ...perimeterWalls(h7Far, "parapet", {
      gaps: { 2: [[0.3875, 0.6125]] },
      overrides: { 0: [{ t0: 0.35, t1: 0.65, kind: "ac" }] },
    }),
  ],
  slopes: [],
  boosts: [],
  circles: [],
  fans: [],
  hazards: [{ id: "pool", poly: rectPoly(-6, -2.6, 6, 2.6), kind: "water" }],
  solution: [{ angle: 1.6555, power: 0.765 }],
  accent: 0x5ad8ff,
};

/* ------------------------------------------------------------------ Hole 8 */
const h8Floor = rectPoly(-7, -13.5, 7, 13.5);
const h8: HoleDef = {
  id: 8,
  name: "霓虹彈板",
  nameEn: "Neon Bumper Board",
  par: 4,
  blurb: "中央霓虹台、三粒發光彈珠、抽氣扇同加速帶一齊嚟！借反彈轉去左上角旗桿。",
  tee: { x: 4.8, z: 10.8 },
  cup: { x: -4.8, z: -10.6, r: 0.62 },
  floors: [{ id: "roof", poly: h8Floor, surface: "turf" }],
  walls: [
    ...perimeterWalls(h8Floor, "parapet", {
      overrides: {
        1: [{ t0: 0.35, t1: 0.65, kind: "ac" }],
        0: [{ t0: 0.3, t1: 0.7, kind: "ac" }],
      },
    }),
    // central neon block
    seg(-1.8, -2.5, 1.8, -2.5, "neon"),
    seg(1.8, -2.5, 1.8, 2.5, "neon"),
    seg(1.8, 2.5, -1.8, 2.5, "neon"),
    seg(-1.8, 2.5, -1.8, -2.5, "neon"),
  ],
  slopes: [],
  boosts: [pad("boost-8", 0.6, 8.8, 3.4, 3.8, -0.62, 14.5)],
  circles: [
    { x: -4.2, z: 3.9, r: 0.62, kind: "bumper" },
    { x: 4.2, z: -3.9, r: 0.62, kind: "bumper" },
    { x: 0.0, z: -7.6, r: 0.62, kind: "bumper" },
  ],
  fans: [fan("fan-8", 4.6, -6.8, 2.2, 3, 2.6, 0.2)],
  hazards: [],
  solution: [{ angle: 0.3142, power: 1.0 }],
  accent: 0xff4fd8,
};

/* ------------------------------------------------------------------ Hole 9 */
const h9A = rectPoly(-4.6, 4.0, 4.6, 12.6);
const h9B = rectPoly(-6.5, -14, 6.5, -4.0);
const h9Bridge = rectPoly(-1.45, -4.2, 1.45, 4.2);
const h9: HoleDef = {
  id: 9,
  name: "九龍之巔",
  nameEn: "Kowloon Summit",
  par: 4,
  blurb: "終極一洞：加速木橋飛去隔籬座樓，避開大抽氣扇同斜台，滑雪咁飄入旗袋！",
  tee: { x: 3.0, z: 9.4 },
  cup: { x: -4.4, z: -11.2, r: 0.62 },
  floors: [
    { id: "near", poly: h9A, surface: "turf" },
    { id: "far", poly: h9B, surface: "turf" },
    { id: "bridge", poly: h9Bridge, surface: "wood" },
  ],
  walls: [
    ...perimeterWalls(h9A, "parapet", { gaps: { 0: [[0.342, 0.658]] } }),
    ...perimeterWalls(h9B, "parapet", {
      gaps: { 2: [[0.388, 0.612]] },
      overrides: {
        // right wall x = 6.5: z from -14 to -6 → t = (z + 14) / 10
        1: [{ t0: 0.0, t1: 0.8, kind: "ac" }],
      },
    }),
    seg(-1.45, 4.0, -1.45, -4.0, "wood"),
    seg(1.45, 4.0, 1.45, -4.0, "wood"),
  ],
  slopes: [{ id: "tilt", poly: rectPoly(2.2, -14, 6.5, -4.0), ax: -4.0, az: 0 }],
  boosts: [pad("boost-9", 0, 0, 2.0, 2.4, 0, 13.5)],
  circles: [],
  fans: [fan("fan-9", 1.0, -8.2, 2.3, 4, 2.1, 0.6)],
  hazards: [],
  solution: [{ angle: 1.0572, power: 0.9 }],
  accent: 0xffb43c,
};

export const HOLES: HoleDef[] = [h1, h2, h3, h4, h5, h6, h7, h8, h9];

export const TOTAL_PAR = HOLES.reduce((sum, h) => sum + h.par, 0);

export function getHole(index: number): HoleDef {
  return HOLES[Math.max(0, Math.min(HOLES.length - 1, index))];
}

/** Geometry helpers exported for tests/scene building. */
export { rotRectPoly, rectPoly, edgeWalls };
