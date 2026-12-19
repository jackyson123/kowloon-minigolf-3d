import * as THREE from "three";
import type { FanDef, HoleDef, Vec2, WallDef } from "@/lib/game/types";
import { polysBounds, pointInPoly } from "@/lib/game/geometry";
import { mulberry32, type Rng } from "@/lib/game/rng";
import type { MaterialLibrary } from "@/lib/scene/materials";
import { mergeStatic } from "@/lib/scene/merge";
import { flatPolyGeometry, worldUV } from "@/lib/scene/geo";
import {
  makeAcUnit,
  makeAntenna,
  makeBambooPole,
  makeBulkhead,
  makeBumper,
  makeCupAndFlag,
  makeDryingRack,
  makeFan,
  makePlant,
  makeSatellite,
  makeStool,
  makeWaterTank,
  updateFlag,
  type FanVisual,
  type FlagVisual,
} from "@/lib/scene/props";

export interface HoleBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  width: number;
  depth: number;
}

export interface HoleHandle {
  hole: HoleDef;
  group: THREE.Group;
  bounds: HoleBounds;
  fans: FanVisual[];
  flag: FlagVisual;
  update: (t: number) => void;
  dispose: () => void;
}

function shapeFromPoly(poly: Vec2[]): THREE.Shape {
  const s = new THREE.Shape();
  poly.forEach((p, i) => {
    if (i === 0) s.moveTo(p.x, p.z);
    else s.lineTo(p.x, p.z);
  });
  s.closePath();
  return s;
}

const APRON_M = 2.7;

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

function rectOf(poly: Vec2[]): Rect {
  const b = polysBounds([poly]);
  return { x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ };
}

/** Apron (surrounding roof deck) for each turf platform, skipping sides that border another platform or the pool. */
function computeAprons(hole: HoleDef): { floorId: string; rect: Rect }[] {
  const out: { floorId: string; rect: Rect }[] = [];
  const turf = hole.floors.filter((f) => f.surface !== "wood");
  for (const f of turf) {
    const b = rectOf(f.poly);
    const blocks: Rect[] = [];
    for (const g of hole.floors) if (g.id !== f.id) blocks.push(rectOf(g.poly));
    for (const hz of hole.hazards) blocks.push(rectOf(hz.poly));
    const clear = (strip: Rect): boolean => !blocks.some((bl) => overlap(strip, bl));
    const left = clear({ x0: b.x0 - APRON_M, x1: b.x0, z0: b.z0 - 0.4, z1: b.z1 + 0.4 });
    const right = clear({ x0: b.x1, x1: b.x1 + APRON_M, z0: b.z0 - 0.4, z1: b.z1 + 0.4 });
    const top = clear({ x0: b.x0 - 0.4, x1: b.x1 + 0.4, z0: b.z0 - APRON_M, z1: b.z0 });
    const bottom = clear({ x0: b.x0 - 0.4, x1: b.x1 + 0.4, z0: b.z1, z1: b.z1 + APRON_M });
    out.push({
      floorId: f.id,
      rect: {
        x0: b.x0 - (left ? APRON_M : 0),
        x1: b.x1 + (right ? APRON_M : 0),
        z0: b.z0 - (top ? APRON_M : 0),
        z1: b.z1 + (bottom ? APRON_M : 0),
      },
    });
  }
  return out;
}

function buildWall(
  hole: HoleDef,
  mats: MaterialLibrary,
  staticGroup: THREE.Group,
  w: WallDef,
): void {
  const dx = w.b.x - w.a.x;
  const dz = w.b.z - w.a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const cx = (w.a.x + w.b.x) / 2;
  const cz = (w.a.z + w.b.z) / 2;
  const ry = -Math.atan2(dz, dx);

  let h = 0.62;
  let thick = 0.36;
  let bodyMat: THREE.Material = mats.parapet;
  let uTile = 1;
  let vTile = 1;
  let capMat: THREE.Material | null = mats.cap;
  let capH = 0.085;
  let posts = false;

  if (w.kind === "brick") {
    bodyMat = mats.brick;
  } else if (w.kind === "wood") {
    h = 0.52;
    thick = 0.26;
    bodyMat = mats.woodWall;
    capMat = null;
    posts = true;
  } else if (w.kind === "ac") {
    h = 0.84;
    thick = 0.52;
    bodyMat = mats.acWall;
    uTile = 1.6;
    vTile = 0.84;
    capMat = mats.neon(hole.accent, 1.7);
    capH = 0.075;
  } else if (w.kind === "neon") {
    h = 0.74;
    thick = 0.34;
    bodyMat = mats.neon(hole.accent, 0.9);
    capMat = mats.neon(hole.accent, 1.1);
    capH = 0.06;
  }

  const bodyGeo = new THREE.BoxGeometry(len + 0.02, h, thick);
  worldUV(bodyGeo, uTile, vTile);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(cx, h / 2, cz);
  body.rotation.y = ry;
  staticGroup.add(body);

  const outline = new THREE.Mesh(bodyGeo, mats.outline);
  outline.position.copy(body.position);
  outline.rotation.y = ry;
  outline.scale.set(1.0, 1.05, 1.07);
  outline.userData.isOutline = true;
  staticGroup.add(outline);

  if (capMat) {
    const capGeo = new THREE.BoxGeometry(len + 0.06, capH, thick + 0.08);
    worldUV(capGeo, 1, 1);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(cx, h + capH / 2, cz);
    cap.rotation.y = ry;
    staticGroup.add(cap);
    if (w.kind !== "neon") {
      const capOutline = new THREE.Mesh(capGeo, mats.outline);
      capOutline.position.copy(cap.position);
      capOutline.rotation.y = ry;
      capOutline.scale.set(1.005, 1.35, 1.12);
      capOutline.userData.isOutline = true;
      staticGroup.add(capOutline);
    }
  }

  if (posts) {
    const n = Math.max(2, Math.round(len / 1.45) + 1);
    const postGeo = new THREE.BoxGeometry(0.17, 0.74, 0.17);
    worldUV(postGeo, 1, 1);
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      const px = w.a.x + dx * t;
      const pz = w.a.z + dz * t;
      const post = new THREE.Mesh(postGeo, mats.toonColor(0x7a4a28));
      post.position.set(px, 0.37, pz);
      post.rotation.y = ry;
      staticGroup.add(post);
      const po = new THREE.Mesh(postGeo, mats.outline);
      po.position.copy(post.position);
      po.rotation.y = ry;
      po.scale.set(1.25, 1.04, 1.25);
      po.userData.isOutline = true;
      staticGroup.add(po);
    }
  }
}

/** Extra glow sprites in the street chasm below a multi-platform hole. */
function addStreetGlow(hole: HoleDef, mats: MaterialLibrary, group: THREE.Group, rng: Rng): void {
  const colors = [0xff4fd8, 0x3fe6ff, 0xffb43c, 0x43ffa3];
  for (let i = 0; i < 6; i += 1) {
    const sp = new THREE.Sprite(mats.glowSprite(colors[i % colors.length], 0.5));
    sp.position.set(-6 + rng() * 12, -11 - rng() * 5, -4.5 + rng() * 9);
    sp.scale.setScalar(5 + rng() * 4);
    group.add(sp);
  }
  void hole;
}

export function buildHoleView(hole: HoleDef, mats: MaterialLibrary): HoleHandle {
  const group = new THREE.Group();
  group.name = `hole-${hole.id}`;
  const staticGroup = new THREE.Group();
  const dynamicGroup = new THREE.Group();
  group.add(staticGroup, dynamicGroup);

  const rng = mulberry32(hole.id * 7919 + 17);
  const localMats: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];

  const boundsAll = polysBounds(hole.floors.map((f) => f.poly));
  const bounds: HoleBounds = {
    ...boundsAll,
    cx: (boundsAll.minX + boundsAll.maxX) / 2,
    cz: (boundsAll.minZ + boundsAll.maxZ) / 2,
    width: boundsAll.maxX - boundsAll.minX,
    depth: boundsAll.maxZ - boundsAll.minZ,
  };

  /* ---------------- floor slabs ---------------- */
  for (const f of hole.floors) {
    const geo = new THREE.ExtrudeGeometry(shapeFromPoly(f.poly), { depth: 0.9, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(Math.PI / 2);
    const topMat = f.surface === "wood" ? mats.wood : mats.turf;
    const sideMat = f.surface === "wood" ? mats.woodWall : mats.brick;
    const mesh = new THREE.Mesh(geo, [topMat, sideMat]);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    group.add(mesh);
  }

  /* ---------------- aprons + building bodies ---------------- */
  const aprons = computeAprons(hole);
  const apronRects: Rect[] = [];
  aprons.forEach((ap, idx) => {
    apronRects.push(ap.rect);
    const { x0, x1, z0, z1 } = ap.rect;
    const aw = x1 - x0;
    const ad = z1 - z0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;

    const apronGeo = new THREE.BoxGeometry(aw, 0.8, ad);
    worldUV(apronGeo, 1, 1);
    const apron = new THREE.Mesh(apronGeo, mats.roofDeck);
    apron.position.set(cx, -0.6, cz);
    apron.receiveShadow = true;
    staticGroup.add(apron);

    // low deco lip around the apron edge
    const lipH = 0.22;
    const lipMat = mats.brick;
    const mkLip = (lx: number, lz: number, lw: number, ld: number) => {
      const g = new THREE.BoxGeometry(lw, lipH, ld);
      worldUV(g, 1, 1);
      const m = new THREE.Mesh(g, lipMat);
      m.position.set(lx, -0.2 + lipH / 2, lz);
      staticGroup.add(m);
      const o = new THREE.Mesh(g, mats.outline);
      o.position.copy(m.position);
      o.scale.set(1.0, 1.15, 1.02);
      o.userData.isOutline = true;
      staticGroup.add(o);
    };
    // only outer lip edges (skip sides touching a chasm when apron is expanded there)
    mkLip(cx, z0 + 0.07, aw, 0.14);
    mkLip(cx, z1 - 0.07, aw, 0.14);
    mkLip(x0 + 0.07, cz, 0.14, ad);
    mkLip(x1 - 0.07, cz, 0.14, ad);

    // building body dropping down to the street
    const bw = Math.max(2, aw - 1.1);
    const bd = Math.max(2, ad - 1.1);
    const bodyGeo = new THREE.BoxGeometry(bw, 36, bd);
    worldUV(bodyGeo, 2.4, 3.0);
    const body = new THREE.Mesh(bodyGeo, mats.facades[(hole.id + idx) % mats.facades.length].mat);
    body.position.set(cx, -1.0 - 18, cz);
    staticGroup.add(body);
  });

  /* ---------------- water hazards ---------------- */
  for (const hz of hole.hazards) {
    const b = rectOf(hz.poly);
    const w = b.x1 - b.x0;
    const d = b.z1 - b.z0;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;

    const waterGeo = new THREE.PlaneGeometry(w - 0.5, d - 0.5, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    // uv scaled so the ripple texture tiles ~3.2 world units
    const uv = waterGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, (uv.getX(i) * (w - 0.5)) / 3.2, (uv.getY(i) * (d - 0.5)) / 3.2);
    }
    uv.needsUpdate = true;
    const water = new THREE.Mesh(waterGeo, mats.water);
    water.position.set(cx, -0.95, cz);
    staticGroup.add(water);

    const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mats.toonColor(0x0a2c3c));
    bottom.position.set(cx, -1.4, cz);
    staticGroup.add(bottom);

    // tiled pool walls
    const wallH = 1.5;
    const mkPoolWall = (px: number, pz: number, pw: number, pd: number) => {
      const g = new THREE.BoxGeometry(pw, wallH, pd);
      worldUV(g, 1, 1);
      const m = new THREE.Mesh(g, mats.poolWall);
      m.position.set(px, -wallH / 2 + 0.02, pz);
      staticGroup.add(m);
    };
    mkPoolWall(cx, b.z0 - 0.16, w + 0.64, 0.32);
    mkPoolWall(cx, b.z1 + 0.16, w + 0.64, 0.32);
    mkPoolWall(b.x0 - 0.16, cz, 0.32, d + 0.2);
    mkPoolWall(b.x1 + 0.16, cz, 0.32, d + 0.2);

    // glowing warning rim
    const rimMat = mats.neon(hole.accent, 2.2);
    const mkRim = (px: number, pz: number, pw: number, pd: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.07, pd), rimMat);
      m.position.set(px, 0.06, pz);
      staticGroup.add(m);
    };
    mkRim(cx, b.z0 - 0.16, w + 0.64, 0.14);
    mkRim(cx, b.z1 + 0.16, w + 0.64, 0.14);
    mkRim(b.x0 - 0.16, cz, 0.14, d + 0.2);
    mkRim(b.x1 + 0.16, cz, 0.14, d + 0.2);
  }

  /* ---------------- slopes ---------------- */
  for (const sl of hole.slopes) {
    const geo = flatPolyGeometry(sl.poly);
    const mesh = new THREE.Mesh(geo, mats.slope);
    mesh.position.y = 0.03;
    group.add(mesh);
  }

  /* ---------------- boost pads ---------------- */
  for (const pad of hole.boosts) {
    const baseGeo = new THREE.BoxGeometry(pad.w + 0.34, 0.08, pad.d + 0.34);
    const base = new THREE.Mesh(baseGeo, mats.darkMetal);
    base.position.set(pad.cx, 0.04, pad.cz);
    base.rotation.y = -pad.angle;
    group.add(base);

    const planeGeo = new THREE.PlaneGeometry(pad.w, pad.d);
    planeGeo.rotateX(-Math.PI / 2);
    const plane = new THREE.Mesh(planeGeo, mats.boost);
    plane.position.set(pad.cx, 0.09, pad.cz);
    plane.rotation.y = -pad.angle;
    group.add(plane);

    const rimMat = mats.neon(0x4fe3ff, 2.4);
    // thin glowing frame around the pad
    const bar = new THREE.BoxGeometry(pad.w + 0.4, 0.06, 0.1);
    for (const s of [-1, 1]) {
      const off = s * (pad.d / 2 + 0.17);
      const b1 = new THREE.Mesh(bar, rimMat);
      b1.position.set(pad.cx + Math.sin(pad.angle) * off, 0.085, pad.cz - Math.cos(pad.angle) * off);
      b1.rotation.y = -pad.angle;
      group.add(b1);
    }
    const bar2 = new THREE.BoxGeometry(0.1, 0.06, pad.d + 0.4);
    for (const s of [-1, 1]) {
      const b2 = new THREE.Mesh(bar2, rimMat);
      const lx = s * (pad.w / 2 + 0.17);
      b2.position.set(pad.cx + Math.cos(pad.angle) * lx, 0.085, pad.cz + Math.sin(pad.angle) * lx);
      b2.rotation.y = -pad.angle;
      group.add(b2);
    }
  }

  /* ---------------- walls ---------------- */
  for (const w of hole.walls) buildWall(hole, mats, staticGroup, w);

  /* ---------------- circular obstacles ---------------- */
  for (const c of hole.circles) {
    let g: THREE.Group;
    if (c.kind === "bumper") g = makeBumper(mats, hole.id === 8 ? 0xff4fd8 : hole.accent, c.r);
    else g = makeBambooPole(mats, rng);
    g.position.set(c.x, 0, c.z);
    g.rotation.y = rng() * Math.PI * 2;
    staticGroup.add(g);
  }

  /* ---------------- tee marker ---------------- */
  const teeRingGeo = new THREE.RingGeometry(0.44, 0.58, 36);
  teeRingGeo.rotateX(-Math.PI / 2);
  const teeMat = new THREE.MeshBasicMaterial({ color: 0xf6f1e6, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  localMats.push(teeMat);
  const teeRing = new THREE.Mesh(teeRingGeo, teeMat);
  teeRing.position.set(hole.tee.x, 0.035, hole.tee.z);
  group.add(teeRing);

  /* ---------------- fans (dynamic) ---------------- */
  const fans: FanVisual[] = [];
  for (const f of hole.fans) {
    const fv = makeFan(mats, f, hole.accent);
    fv.group.userData.dynamic = true;
    dynamicGroup.add(fv.group);
    fans.push(fv);
  }

  /* ---------------- flag + cup (dynamic) ---------------- */
  const flag = makeCupAndFlag(mats, hole);
  flag.group.userData.dynamic = true;
  dynamicGroup.add(flag.group);

  /* ---------------- rooftop props on the apron ---------------- */
  const spots: Vec2[] = [];
  for (const r of apronRects) {
    for (let x = r.x0 + 1.0; x <= r.x1 - 1.0; x += 1.55) {
      for (let z = r.z0 + 1.0; z <= r.z1 - 1.0; z += 1.55) {
        const insideFloor = hole.floors.some((f) => {
          const b = rectOf(f.poly);
          return x > b.x0 - 1.0 && x < b.x1 + 1.0 && z > b.z0 - 1.0 && z < b.z1 + 1.0;
        });
        if (insideFloor) continue;
        if (hole.hazards.some((hz) => pointInPoly(hz.poly, x, z))) continue;
        spots.push({ x, z });
      }
    }
  }
  // shuffle deterministically
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  interface Placed {
    x: number;
    z: number;
    r: number;
  }
  const placed: Placed[] = [];
  const tryPlace = (footprint: number, make: () => THREE.Object3D): boolean => {
    for (const s of spots) {
      if (placed.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < p.r + footprint + 0.25)) continue;
      const obj = make();
      obj.position.set(s.x, -0.2, s.z);
      obj.rotation.y = rng() * Math.PI * 2;
      staticGroup.add(obj);
      placed.push({ x: s.x, z: s.z, r: footprint });
      return true;
    }
    return false;
  };
  // priority list per hole id (deterministic)
  const plan: { fp: number; make: () => THREE.Object3D }[] = [
    { fp: 1.0, make: () => makeWaterTank(mats) },
    { fp: 1.3, make: () => makeBulkhead(mats) },
    { fp: 1.0, make: () => makeDryingRack(mats) },
    { fp: 0.7, make: () => makeAcUnit(mats) },
    { fp: 0.7, make: () => makeAcUnit(mats) },
    { fp: 0.4, make: () => makeAntenna(mats) },
    { fp: 0.4, make: () => makePlant(mats, rng) },
    { fp: 0.4, make: () => makeSatellite(mats) },
    { fp: 0.35, make: () => makeStool(mats) },
    { fp: 0.4, make: () => makePlant(mats, rng) },
  ];
  for (const p of plan) {
    if (spots.length === 0) break;
    tryPlace(p.fp, p.make);
  }

  /* ---------------- street glow in chasms ---------------- */
  if (hole.floors.length > 1) addStreetGlow(hole, mats, group, rng);

  /* ---------------- merge all static geometry ---------------- */
  mergeStatic(staticGroup);

  /* ---------------- dispose ---------------- */
  const dispose = (): void => {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
    });
    localMats.forEach((m) => m.dispose());
    localTextures.forEach((t) => t.dispose());
  };

  const update = (t: number): void => {
    for (const fv of fans) {
      fv.blades.rotation.y = -(fv.def.phase + fv.def.omega * t);
    }
    updateFlag(flag.flag, flag.base, t, 1);
    // pulsing cup glow
    flag.glow.material.opacity = 0.45 + 0.18 * Math.sin(t * 2.4);
    teeMat.opacity = 0.6 + 0.25 * Math.sin(t * 2.0);
    // scroll water & boost pads
    const waterMap = mats.water.map;
    if (waterMap) {
      waterMap.offset.x = (t * 0.018) % 1;
      waterMap.offset.y = (t * 0.05) % 1;
    }
    const boostMap = mats.boost.map;
    if (boostMap) {
      boostMap.offset.y = (-t * 1.4) % 1;
    }
  };

  return { hole, group, bounds, fans, flag, update, dispose };
}

export type { FanDef };
