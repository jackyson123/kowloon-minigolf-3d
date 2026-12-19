import * as THREE from "three";
import { mulberry32 } from "@/lib/game/rng";
import type { MaterialLibrary } from "@/lib/scene/materials";
import { worldUV } from "@/lib/scene/geo";
import { mergeStatic } from "@/lib/scene/merge";
import { makeAntenna, makeWaterTank } from "@/lib/scene/props";
import { glowTexture, neonSignTexture } from "@/lib/scene/textures";

const SIGN_TEXTS = [
  "龍樂飯店",
  "旺角冰室",
  "新華茶餐廳",
  "海味乾貨",
  "麻雀館",
  "珠寶金行",
  "大押",
  "藥房",
  "電器維修",
  "桑拿浴室",
  "夜總會",
  "髮廊",
  "士多",
  "燒臘飯店",
  "雲吞麵",
  "海鮮酒家",
  "時鐘酒店",
  "跌打館",
];
const SIGN_COLORS = ["#ff4fd8", "#3fe6ff", "#ffb43c", "#43ffa3", "#ff5d6c", "#c08cff"];

export interface SkylineHandle {
  group: THREE.Group;
  signMaterials: { mat: THREE.MeshBasicMaterial; rate: number; phase: number }[];
  disposeGeometry: () => void;
}

function boxWithFacade(w: number, h: number, d: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  worldUV(geo, 2.4, 3.0);
  return geo;
}

/** Dusk sky dome, sun glow, clouds and the Kowloon tenement skyline with neon signboards. */
export function buildSkyline(mats: MaterialLibrary): SkylineHandle {
  const group = new THREE.Group();
  group.name = "skyline";
  const rng = mulberry32(19840203);

  /* ---------------- sky dome ---------------- */
  const skyGeo = new THREE.SphereGeometry(360, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x140d36) },
      uMid: { value: new THREE.Color(0x5a2670) },
      uHorizon: { value: new THREE.Color(0xff7d5c) },
      uGlow: { value: new THREE.Color(0xffc070) },
      uSunDir: { value: new THREE.Vector3(-0.45, -0.05, -1).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop, uMid, uHorizon, uGlow, uSunDir; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uTop, smoothstep(0.2, 0.62, h));
        // below the horizon the backdrop keeps glowing like a dusk city haze
        vec3 low = mix(uHorizon, vec3(0.1, 0.05, 0.18), smoothstep(0.02, -0.34, h));
        col = mix(col, low, smoothstep(0.02, -0.04, h));
        float sun = pow(max(0.0, dot(d, uSunDir)), 10.0);
        float sunCore = pow(max(0.0, dot(d, uSunDir)), 90.0);
        col += uGlow * (sun * 0.34 + sunCore * 0.55);
        // warm band right at the horizon
        float band = pow(max(0.0, 1.0 - abs(h) * 7.0), 3.0);
        col += vec3(1.0, 0.55, 0.32) * band * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  /* ---------------- sun glow + clouds ---------------- */
  const sunSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffd9a8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
  sunSprite.position.set(16, 6, -260);
  sunSprite.scale.set(150, 150, 1);
  group.add(sunSprite);

  // soft cloud streaks (sprites) drifting high above the skyline
  for (let i = 0; i < 7; i += 1) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(128, 32, 4, 128, 32, 120);
      g.addColorStop(0, "rgba(255,170,190,0.55)");
      g.addColorStop(0.5, "rgba(160,90,160,0.28)");
      g.addColorStop(1, "rgba(80,40,110,0)");
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(128, 32);
      ctx.scale(1, 0.28);
      ctx.beginPath();
      ctx.arc(0, 0, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false, fog: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    const ang = -0.9 + rng() * 1.8;
    const r = 190 + rng() * 70;
    sp.position.set(Math.sin(ang) * r, 34 + rng() * 46, -Math.cos(ang) * r);
    sp.scale.set(110 + rng() * 70, 26 + rng() * 12, 1);
    group.add(sp);
  }

  /* ---------------- skyline buildings ---------------- */
  const signs: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; rate: number; phase: number }[] = [];

  const addBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    variant: number,
    opts: { rot?: number; sign?: "front" | "left" | "right" | "none"; signIndex?: number; roofProp?: boolean } = {},
  ): void => {
    const geo = boxWithFacade(w, h, d);
    const mesh = new THREE.Mesh(geo, mats.facades[variant % mats.facades.length].mat);
    mesh.position.set(x, h / 2 - 14, z);
    if (opts.rot) mesh.rotation.y = opts.rot;
    group.add(mesh);

    // roof slab
    const roofGeo = new THREE.BoxGeometry(w + 0.5, 0.5, d + 0.5);
    worldUV(roofGeo, 1, 1);
    const roof = new THREE.Mesh(roofGeo, mats.toonColor(0x4a3d5e));
    roof.position.set(x, h - 14 + 0.25, z);
    if (opts.rot) roof.rotation.y = opts.rot;
    group.add(roof);

    // faint neon rooftop edge strip
    if (rng() < 0.45) {
      const stripGeo = new THREE.BoxGeometry(w * 0.98, 0.12, 0.12);
      const strip = new THREE.Mesh(stripGeo, mats.neon(SIGN_COL_HEX[Math.floor(rng() * SIGN_COL_HEX.length)], 1.6));
      const front = d / 2 + 0.28;
      strip.position.set(x, h - 14 + 0.35, z + front);
      if (opts.rot) strip.rotation.y = opts.rot;
      group.add(strip);
    }

    if (opts.roofProp) {
      const tank = makeWaterTank(mats);
      tank.scale.setScalar(0.82);
      tank.position.set(x - w * 0.18, h - 14 + 0.5, z);
      group.add(tank);
      const ant = makeAntenna(mats);
      ant.scale.setScalar(1.1);
      ant.position.set(x + w * 0.25, h - 14 + 0.5, z - d * 0.15);
      group.add(ant);
    }

    if (opts.sign && opts.sign !== "none") {
      const si = opts.signIndex ?? Math.floor(rng() * SIGN_TEXTS.length);
      const text = SIGN_TEXTS[si % SIGN_TEXTS.length];
      const color = SIGN_COLORS[(si * 2 + variant) % SIGN_COLORS.length];
      const tex = neonSignTexture(text, color, { vertical: true });
      const sw = 1.5 + rng() * 0.5;
      const img = tex.image as { height: number; width: number };
      const sh = (sw * img.height) / img.width;
      const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signMat);
      const top = h - 14 - 1.2;
      const cy = Math.max(-4, top - sh / 2);
      let sx = x;
      let sz = z;
      if (opts.sign === "front") {
        sz = z + d / 2 + 0.35;
        sx = x - w * 0.32 + rng() * w * 0.64;
        plane.rotation.y = 0;
      } else if (opts.sign === "left") {
        sx = x - w / 2 - 0.35;
        sz = z + rng() * d * 0.4;
        plane.rotation.y = Math.PI / 2;
      } else {
        sx = x + w / 2 + 0.35;
        sz = z + rng() * d * 0.4;
        plane.rotation.y = -Math.PI / 2;
      }
      plane.position.set(sx, cy, sz);
      group.add(plane);
      // dark bracket behind
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.9, sh * 0.96, 0.1), mats.toonColor(0x1a1226));
      bracket.position.copy(plane.position);
      bracket.rotation.copy(plane.rotation);
      bracket.translateZ(-0.08);
      group.add(bracket);
      signs.push({ mesh: plane, mat: signMat, rate: 1.5 + rng() * 2.5, phase: rng() * 6.28 });
    }
  };

  // far row (behind the cup)
  let sx = -44;
  let signCounter = 0;
  while (sx < 44) {
    const w = 7 + rng() * 4.5;
    const d = 7 + rng() * 4;
    const h = 12 + rng() * 10;
    const z = -22 - rng() * 9;
    addBuilding(sx + w / 2, z, w, d, h, Math.floor(rng() * 6), {
      sign: rng() < 0.8 ? "front" : "none",
      signIndex: signCounter++,
      roofProp: rng() < 0.55,
    });
    sx += w + 0.6 + rng() * 1.6;
  }
  // second, taller far layer
  sx = -52;
  while (sx < 52) {
    const w = 9 + rng() * 5;
    const d = 8 + rng() * 5;
    const h = 16 + rng() * 11;
    const z = -38 - rng() * 11;
    addBuilding(sx + w / 2, z, w, d, h, Math.floor(rng() * 6), { sign: "none", roofProp: rng() < 0.4 });
    sx += w + 1.5 + rng() * 2.5;
  }
  // left & right columns facing the course
  for (const side of [-1, 1]) {
    let z = -20;
    while (z < 8) {
      const w = 7 + rng() * 4;
      const d = 7 + rng() * 4.5;
      const h = 11 + rng() * 10;
      const x = side * (19 + rng() * 7 + w / 2);
      addBuilding(x, z + d / 2, w, d, h, Math.floor(rng() * 6), {
        sign: rng() < 0.85 ? (side < 0 ? "right" : "left") : "none",
        signIndex: signCounter++,
        roofProp: rng() < 0.5,
      });
      z += d + 0.8 + rng() * 2;
    }
    // near-side blocks, kept wide of the camera's orbit
    for (let k = 0; k < 3; k += 1) {
      const w = 8 + rng() * 4;
      const d = 8 + rng() * 3;
      const h = 9 + rng() * 8;
      const x = side * (26 + k * 9 + rng() * 3);
      const z = 13 + rng() * 14;
      addBuilding(x, z, w, d, h, Math.floor(rng() * 6), {
        sign: rng() < 0.6 ? (side < 0 ? "right" : "left") : "none",
        signIndex: signCounter++,
        roofProp: rng() < 0.5,
      });
    }
  }
  // mid-ring tenements close around the rooftop so the gaps read as Kowloon blocks, not empty floor
  for (const side of [-1, 1]) {
    for (const zc of [-15, -7, 1, 9]) {
      const w = 6.5 + rng() * 2.5;
      const d = 6.5 + rng() * 2.5;
      const h = 9 + rng() * 8;
      const x = side * (13.2 + rng() * 3.2 + w / 2);
      addBuilding(x, zc + (rng() - 0.5) * 1.5, w, d, h, Math.floor(rng() * 6), {
        sign: rng() < 0.35 ? (side < 0 ? "right" : "left") : "none",
        signIndex: signCounter++,
        roofProp: rng() < 0.45,
      });
    }
    // low blocks flanking the near (camera) side, kept below the sight line
    for (const xc of [11.5, 20]) {
      const w = 7 + rng() * 2.5;
      const d = 6 + rng() * 2.5;
      const h = 7 + rng() * 5;
      addBuilding(side * (xc + rng() * 3), 19.5 + rng() * 4.5, w, d, h, Math.floor(rng() * 6), {
        sign: rng() < 0.25 ? (side < 0 ? "right" : "left") : "none",
        signIndex: signCounter++,
        roofProp: rng() < 0.5,
      });
    }
  }

  // distant tall towers poking above the dusk
  const towers: [number, number, number, number, number][] = [
    [-30, -74, 11, 11, 52],
    [-10, -92, 10, 10, 64],
    [14, -82, 12, 11, 50],
    [40, -70, 11, 11, 44],
    [60, -52, 11, 11, 36],
    [-58, -56, 11, 11, 38],
  ];
  for (const [tx, tz, tw, td, th] of towers) {
    addBuilding(tx, tz, tw, td, th, 4, { sign: "none", roofProp: false });
    // crown light
    const crown = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.6, 0.5, td * 0.6), mats.neon(0xff5d8a, 2.2));
    crown.position.set(tx, th - 14 + 0.6, tz);
    group.add(crown);
  }

  const merged = mergeStatic(group);

  return {
    group,
    signMaterials: signs.map((s) => ({ mat: s.mat, rate: s.rate, phase: s.phase })),
    disposeGeometry: () => {
      void merged;
    },
  };
}

const SIGN_COL_HEX = SIGN_COLORS.map((c) => parseInt(c.slice(1), 16));

export function updateSkyline(handle: SkylineHandle, t: number): void {
  for (const s of handle.signMaterials) {
    const flicker = 0.86 + 0.14 * Math.sin(t * s.rate + s.phase) + (Math.sin(t * 23 + s.phase * 3) > 0.97 ? -0.35 : 0);
    s.mat.color.setScalar(Math.max(0.35, flicker));
  }
}
