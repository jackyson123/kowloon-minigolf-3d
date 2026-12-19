import * as THREE from "three";
import type { FanDef, HoleDef } from "@/lib/game/types";
import type { Rng } from "@/lib/game/rng";
import type { MaterialLibrary } from "@/lib/scene/materials";
import { fanAngle } from "@/lib/game/physics";

/**
 * Rooftop prop kit: every object is a handful of boxes, cylinders and cones with a shared
 * toon material and an inverted-hull outline, so the cel-shaded look reads at a glance.
 */

export function addOutlined(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  outline = 1.045,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  if (outline > 0 && !Array.isArray(mat)) {
    const o = new THREE.Mesh(geo, outlineMaterial());
    o.position.copy(mesh.position);
    o.scale.setScalar(outline);
    o.userData.isOutline = true;
    parent.add(o);
  }
  return mesh;
}

// Set by the world before props are built; avoids threading MaterialLibrary through every helper.
let currentOutline: THREE.Material = new THREE.MeshBasicMaterial({ color: 0x150e26, side: THREE.BackSide });
export function setOutlineMaterial(mat: THREE.Material): void {
  currentOutline = mat;
}
function outlineMaterial(): THREE.Material {
  return currentOutline;
}

/* ------------------------------------------------------------------ water tank */

export function makeWaterTank(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.55, 6);
  for (const [lx, lz] of [
    [-0.7, -0.7],
    [0.7, -0.7],
    [0.7, 0.7],
    [-0.7, 0.7],
  ]) {
    addOutlined(g, legGeo, mats.darkMetal, lx, 0.275, lz, 0);
  }
  const body = new THREE.CylinderGeometry(1.0, 1.0, 1.75, 16);
  addOutlined(g, body, mats.tank, 0, 0.55 + 0.875, 0, 1.03);
  const bandGeo = new THREE.CylinderGeometry(1.035, 1.035, 0.08, 16);
  for (const by of [1.05, 1.55, 2.05]) {
    addOutlined(g, bandGeo, mats.tankRoof, 0, by, 0, 0);
  }
  const roof = new THREE.ConeGeometry(1.16, 0.6, 16);
  addOutlined(g, roof, mats.tankRoof, 0, 2.3 + 0.3, 0, 1.03);
  addOutlined(g, new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8), mats.tankRoof, 0, 2.98, 0, 0);
  // ladder rungs on the front
  const rung = new THREE.BoxGeometry(0.36, 0.05, 0.05);
  for (let i = 0; i < 4; i += 1) addOutlined(g, rung, mats.steel, 0, 0.95 + i * 0.34, 1.02, 0);
  return g;
}

/* ------------------------------------------------------------------ air conditioner */

export function makeAcUnit(mats: MaterialLibrary, w = 1.25, h = 0.72, d = 0.56): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.BoxGeometry(w, h, d);
  const matArr: THREE.Material[] = [mats.acBody, mats.acBody, mats.acBody, mats.acBody, mats.acWall, mats.acWall];
  addOutlined(g, box, matArr, 0, h / 2 + 0.06, 0, 0);
  // outline shell in dark for the whole unit
  const shell = new THREE.Mesh(box, currentOutline);
  shell.scale.setScalar(1.04);
  shell.position.set(0, h / 2 + 0.06, 0);
  shell.userData.isOutline = true;
  g.add(shell);
  const foot = new THREE.BoxGeometry(w * 0.86, 0.08, d * 0.9);
  addOutlined(g, foot, mats.darkMetal, 0, 0.04, 0, 0);
  return g;
}

/* ------------------------------------------------------------------ TV antenna */

export function makeAntenna(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  addOutlined(g, new THREE.CylinderGeometry(0.025, 0.03, 2.7, 6), mats.steel, 0, 1.35, 0, 0);
  const bar = new THREE.BoxGeometry(0.95, 0.035, 0.035);
  for (let i = 0; i < 4; i += 1) addOutlined(g, bar, mats.steel, 0, 1.85 + i * 0.24, 0, 0);
  addOutlined(g, new THREE.BoxGeometry(0.035, 0.035, 0.7), mats.steel, 0, 2.5, 0, 0);
  return g;
}

/* ------------------------------------------------------------------ drying rack with laundry */

export function makeDryingRack(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.CylinderGeometry(0.04, 0.04, 1.55, 6);
  addOutlined(g, pole, mats.bamboo, -0.95, 0.775, 0, 0);
  addOutlined(g, pole, mats.bamboo, 0.95, 0.775, 0, 0);
  const rail = new THREE.CylinderGeometry(0.03, 0.03, 2.05, 6);
  rail.rotateZ(Math.PI / 2);
  addOutlined(g, rail, mats.bamboo, 0, 1.5, 0, 0);
  addOutlined(g, rail, mats.bamboo, 0, 1.14, 0, 0);
  const colors = [0xff7aa8, 0x7fe6ff, 0xffe08a];
  const heights = [0.56, 0.46, 0.5];
  for (let i = 0; i < 3; i += 1) {
    const clothGeo = new THREE.PlaneGeometry(0.42, heights[i], 1, 1);
    const cloth = addOutlined(g, clothGeo, mats.toonDouble(colors[i], colors[i], 0.12), -0.6 + i * 0.55, 1.48 - heights[i] / 2, 0.02, 0);
    cloth.rotation.y = (i - 1) * 0.06;
  }
  return g;
}

/* ------------------------------------------------------------------ stair bulkhead */

export function makeBulkhead(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  addOutlined(g, new THREE.BoxGeometry(2.5, 2.0, 1.9), mats.toonColor(0x8d8299), 0, 1.0, 0, 1.03);
  addOutlined(g, new THREE.BoxGeometry(2.8, 0.16, 2.2), mats.cap, 0, 2.06, 0, 1.03);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.42, 0.06), mats.door);
  door.position.set(0, 0.72, 0.97);
  g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mats.neon(0xffc06a, 2.4));
  knob.position.set(0.26, 0.76, 1.02);
  g.add(knob);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mats.neon(0xffc06a, 3.2));
  bulb.position.set(0.72, 1.68, 0.99);
  g.add(bulb);
  // little window
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.05), mats.neon(0xffd486, 1.2));
  win.position.set(-0.62, 1.3, 0.96);
  g.add(win);
  return g;
}

/* ------------------------------------------------------------------ satellite dish & plants */

export function makeSatellite(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  addOutlined(g, new THREE.CylinderGeometry(0.03, 0.035, 0.9, 6), mats.steel, 0, 0.45, 0, 0);
  const dish = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), mats.toonColor(0xd8dde8));
  dish.position.set(0, 1.05, 0.08);
  dish.rotation.x = -0.5;
  g.add(dish);
  const feed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mats.darkMetal);
  feed.position.set(0, 1.03, 0.34);
  g.add(feed);
  return g;
}

export function makePlant(mats: MaterialLibrary, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  addOutlined(g, new THREE.CylinderGeometry(0.27, 0.19, 0.34, 10), mats.soil, 0, 0.17, 0, 0);
  const s = 0.3 + rng() * 0.12;
  addOutlined(g, new THREE.IcosahedronGeometry(s, 1), mats.foliage, 0, 0.34 + s * 0.8, 0, 1.05);
  addOutlined(g, new THREE.IcosahedronGeometry(s * 0.7, 1), mats.foliage, 0.2, 0.34 + s * 1.3, 0.06, 1.05);
  return g;
}

export function makeStool(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const red = mats.toonColor(0xd8453e);
  addOutlined(g, new THREE.BoxGeometry(0.44, 0.06, 0.44), red, 0, 0.45, 0, 1.06);
  const leg = new THREE.BoxGeometry(0.05, 0.45, 0.05);
  for (const [lx, lz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [0.17, 0.17],
    [-0.17, 0.17],
  ]) {
    addOutlined(g, leg, red, lx, 0.225, lz, 0);
  }
  return g;
}

/* ------------------------------------------------------------------ hole-specific obstacles */

export function makeBumper(mats: MaterialLibrary, color: number, radius: number): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.CylinderGeometry(radius, radius * 1.04, 0.58, 20);
  addOutlined(g, base, mats.neon(color, 2.4), 0, 0.29, 0, 1.04);
  const cap = new THREE.CylinderGeometry(radius * 0.55, radius * 0.62, 0.5, 16);
  addOutlined(g, cap, mats.toonColor(0xfbf3e2), 0, 0.66, 0, 1.05);
  const ring = new THREE.TorusGeometry(radius * 0.86, 0.05, 8, 28);
  ring.rotateX(Math.PI / 2);
  const ringMesh = new THREE.Mesh(ring, mats.neon(0xffffff, 2.2));
  ringMesh.position.set(0, 0.59, 0);
  g.add(ringMesh);
  return g;
}

/** Bamboo pole cluster that acts as the round "drying rack" obstacle (collision radius ≈ 0.5). */
export function makeBambooPole(mats: MaterialLibrary, rng: Rng): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.CylinderGeometry(0.1, 0.12, 1.25, 8);
  addOutlined(g, pole, mats.bamboo, 0, 0.625, 0, 1.06);
  const thin = new THREE.CylinderGeometry(0.055, 0.055, 1.15, 6);
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + rng() * 0.5;
    const m = addOutlined(g, thin, mats.bamboo, Math.cos(a) * 0.3, 0.56, Math.sin(a) * 0.3, 0);
    m.rotation.z = Math.cos(a) * 0.14;
    m.rotation.x = -Math.sin(a) * 0.14;
  }
  // a little cloth tied to one pole
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.62),
    mats.toonDouble([0x7fe6ff, 0xff7aa8, 0xffe08a][Math.floor(rng() * 3)]),
  );
  cloth.position.set(0.34, 0.86, 0.1);
  cloth.rotation.y = 0.5;
  g.add(cloth);
  // base ring
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.08, 16), mats.darkMetal);
  ring.position.y = 0.04;
  g.add(ring);
  return g;
}

/* ------------------------------------------------------------------ rotating extractor fan */

export interface FanVisual {
  group: THREE.Group;
  blades: THREE.Group;
  def: FanDef;
}

export function makeFan(mats: MaterialLibrary, def: FanDef, accent: number): FanVisual {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  // motor hub
  const hub = new THREE.CylinderGeometry(def.hubRadius, def.hubRadius * 1.12, 0.62, 16);
  addOutlined(group, hub, mats.darkMetal, 0, 0.31, 0, 1.05);
  const hubCap = new THREE.CylinderGeometry(def.hubRadius * 0.7, def.hubRadius * 0.85, 0.14, 14);
  addOutlined(group, hubCap, mats.neon(accent, 2.2), 0, 0.7, 0, 0);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mats.neon(0xff3d5a, 3.2));
  beacon.position.set(0, 0.82, 0);
  group.add(beacon);

  // spinning blades
  const blades = new THREE.Group();
  blades.position.set(0, 0.46, 0);
  blades.userData.dynamic = true;
  const bladeLen = Math.max(0.4, def.radius - def.hubRadius * 0.6);
  const bladeGeo = new THREE.BoxGeometry(bladeLen, 0.1, 0.46);
  bladeGeo.translate(bladeLen / 2 + def.hubRadius * 0.6, 0, 0);
  const tipGeo = new THREE.BoxGeometry(0.2, 0.12, 0.5);
  tipGeo.translate(def.radius - 0.1, 0, 0);
  for (let i = 0; i < def.blades; i += 1) {
    const arm = new THREE.Group();
    arm.rotation.y = -(i * Math.PI * 2) / def.blades;
    const blade = new THREE.Mesh(bladeGeo, mats.toonColor(0xc7d4e6));
    blade.castShadow = false;
    arm.add(blade);
    const outline = new THREE.Mesh(bladeGeo, currentOutline);
    outline.scale.set(1.01, 1.5, 1.12);
    outline.userData.isOutline = true;
    arm.add(outline);
    const tip = new THREE.Mesh(tipGeo, mats.neon(0xff3d5a, 2.0));
    arm.add(tip);
    blades.add(arm);
  }
  group.add(blades);

  // danger sweep ring on the turf
  const ringGeo = new THREE.RingGeometry(def.radius - 0.09, def.radius, 56);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.42, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.035;
  group.add(ring);

  group.rotation.y = 0;
  blades.rotation.y = -fanAngle(def, 0);
  return { group, blades, def };
}

/* ------------------------------------------------------------------ flag + cup */

export interface FlagVisual {
  group: THREE.Group;
  flag: THREE.Mesh;
  base: Float32Array;
  glow: THREE.Sprite;
}

export function makeCupAndFlag(mats: MaterialLibrary, hole: HoleDef): FlagVisual {
  const group = new THREE.Group();
  const cup = hole.cup;

  // dark cup well + glowing rim
  const holeMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(cup.r * 0.94, cup.r * 0.86, 0.5, 24),
    new THREE.MeshBasicMaterial({ color: 0x0a0d16 }),
  );
  holeMesh.position.set(cup.x, -0.2, cup.z);
  group.add(holeMesh);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(cup.r, 0.055, 10, 32), mats.neon(0xf4e7cf, 1.6));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(cup.x, 0.035, cup.z);
  group.add(rim);

  // flag pole
  const poleH = 1.95;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, poleH, 8), mats.toonColor(0xf4e7cf, 0xffc06a, 0.2));
  pole.position.set(cup.x, poleH / 2, cup.z);
  group.add(pole);
  const topper = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mats.neon(hole.accent, 2.8));
  topper.position.set(cup.x, poleH + 0.05, cup.z);
  group.add(topper);

  const flagGeo = new THREE.PlaneGeometry(0.86, 0.55, 10, 4);
  flagGeo.translate(0.43, 0, 0);
  const flag = new THREE.Mesh(flagGeo, mats.flag);
  flag.position.set(cup.x + 0.02, poleH - 0.36, cup.z);
  flag.castShadow = false;
  group.add(flag);
  const base = new Float32Array(flagGeo.attributes.position.array as Float32Array);

  const glow = new THREE.Sprite(mats.glowSprite(hole.accent, 0.55));
  glow.scale.setScalar(2.4);
  glow.position.set(cup.x, 0.35, cup.z);
  group.add(glow);

  return { group, flag, base, glow };
}

/** Waving cloth update for the flag. */
export function updateFlag(flag: THREE.Mesh, base: Float32Array, t: number, strength = 1): void {
  const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  for (let i = 0; i < arr.length; i += 3) {
    const x = base[i];
    const y = base[i + 1];
    const k = Math.max(0, x) / 0.86;
    arr[i + 2] = Math.sin(x * 7.5 - t * 6.2) * 0.07 * k * strength + Math.sin(y * 4 + t * 3) * 0.012 * k;
  }
  pos.needsUpdate = true;
  flag.geometry.computeVertexNormals();
}
