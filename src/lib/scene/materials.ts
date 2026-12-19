import * as THREE from "three";
import {
  acGrilleTexture,
  concreteTexture,
  facadeTextures,
  flagTexture,
  glowTexture,
  slopeTexture,
  toonGradientMap,
  turfTexture,
  wallTexture,
  waterTexture,
  woodTexture,
  boostTexture,
} from "@/lib/scene/textures";

/**
 * Shared material kit — every mesh in the rooftop, skyline and props reuses these instances,
 * so the scene stays inside a small draw-call and memory budget.
 */

export class MaterialLibrary {
  readonly toon = toonGradientMap(4);
  readonly outline = new THREE.MeshBasicMaterial({ color: 0x150e26, side: THREE.BackSide });

  readonly turf: THREE.MeshStandardMaterial;
  readonly wood: THREE.MeshStandardMaterial;
  readonly concrete: THREE.MeshStandardMaterial;
  readonly parapet: THREE.MeshStandardMaterial;
  readonly brick: THREE.MeshStandardMaterial;
  readonly woodWall: THREE.MeshStandardMaterial;
  readonly acWall: THREE.MeshStandardMaterial;
  readonly poolWall: THREE.MeshStandardMaterial;
  readonly cap: THREE.MeshToonMaterial;
  readonly slope: THREE.MeshStandardMaterial;
  readonly water: THREE.MeshStandardMaterial;
  readonly boost: THREE.MeshBasicMaterial;
  readonly flag: THREE.MeshStandardMaterial;
  readonly ball: THREE.MeshStandardMaterial;
  readonly ballTrail: THREE.MeshBasicMaterial;
  readonly tank: THREE.MeshToonMaterial;
  readonly tankRoof: THREE.MeshToonMaterial;
  readonly steel: THREE.MeshToonMaterial;
  readonly darkMetal: THREE.MeshStandardMaterial;
  readonly acBody: THREE.MeshToonMaterial;
  readonly bamboo: THREE.MeshToonMaterial;
  readonly soil: THREE.MeshToonMaterial;
  readonly foliage: THREE.MeshToonMaterial;
  readonly door: THREE.MeshToonMaterial;
  readonly cloth: THREE.MeshToonMaterial;
  readonly facades: { map: THREE.Texture; emissive: THREE.Texture; mat: THREE.MeshStandardMaterial }[] = [];
  readonly roofDeck: THREE.MeshStandardMaterial;

  private neonCache = new Map<string, THREE.MeshStandardMaterial>();
  private toonCache = new Map<string, THREE.MeshToonMaterial>();
  private toonDoubleCache = new Map<string, THREE.MeshToonMaterial>();
  private basicCache = new Map<string, THREE.MeshBasicMaterial>();
  private glowCache = new Map<string, THREE.SpriteMaterial>();

  constructor() {
    const turfTex = turfTexture();
    turfTex.repeat.set(1 / 6, 1 / 6);
    this.turf = new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.94, metalness: 0.0 });

    const woodTex = woodTexture();
    woodTex.repeat.set(1 / 2.0, 1 / 2.0);
    this.wood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82, metalness: 0.02 });

    const concreteTex = concreteTexture();
    concreteTex.repeat.set(1 / 4, 1 / 4);
    this.concrete = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.95, metalness: 0.02 });
    this.roofDeck = new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xcfc4dd, roughness: 0.95, metalness: 0.02 });

    const parapetTex = wallTexture("parapet");
    this.parapet = new THREE.MeshStandardMaterial({ map: parapetTex, roughness: 0.86, metalness: 0.02 });

    const brickTex = wallTexture("brick");
    this.brick = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.9 });

    this.woodWall = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xd8b48a, roughness: 0.8 });

    this.acWall = new THREE.MeshStandardMaterial({ map: acGrilleTexture(), color: 0xb4bcc9, roughness: 0.55, metalness: 0.3 });

    this.poolWall = new THREE.MeshStandardMaterial({ map: wallTexture("pooldark"), roughness: 0.8, metalness: 0.1 });

    this.cap = new THREE.MeshToonMaterial({ color: 0xf4e7cf, gradientMap: this.toon });

    const slopeTex = slopeTexture();
    slopeTex.repeat.set(1 / 3, 1 / 3);
    this.slope = new THREE.MeshStandardMaterial({
      map: slopeTex,
      roughness: 0.62,
      metalness: 0.25,
      emissive: 0x1c2140,
      emissiveIntensity: 0.35,
    });

    const waterTex = waterTexture();
    this.water = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xc8f4ff,
      roughness: 0.12,
      metalness: 0.45,
      transparent: true,
      opacity: 0.94,
      emissive: 0x0f6b84,
      emissiveIntensity: 0.5,
    });

    this.boost = new THREE.MeshBasicMaterial({ map: boostTexture(), toneMapped: false });

    this.flag = new THREE.MeshStandardMaterial({
      map: flagTexture(),
      side: THREE.DoubleSide,
      roughness: 0.8,
      emissive: 0x552222,
      emissiveIntensity: 0.4,
    });

    this.ball = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      roughness: 0.32,
      metalness: 0.05,
      emissive: 0x7fd8ff,
      emissiveIntensity: 0.28,
    });
    this.ballTrail = new THREE.MeshBasicMaterial({ color: 0x8ff0ff, transparent: true, opacity: 0.7, toneMapped: false });

    this.tank = new THREE.MeshToonMaterial({ color: 0x9fb0c4, gradientMap: this.toon });
    this.tankRoof = new THREE.MeshToonMaterial({ color: 0x6b7a92, gradientMap: this.toon });
    this.steel = new THREE.MeshToonMaterial({ color: 0x8f9bb0, gradientMap: this.toon });
    this.darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a2f3d, roughness: 0.42, metalness: 0.8 });
    this.acBody = new THREE.MeshToonMaterial({ color: 0xe4e6ea, gradientMap: this.toon });
    this.bamboo = new THREE.MeshToonMaterial({ color: 0xdcb468, gradientMap: this.toon });
    this.soil = new THREE.MeshToonMaterial({ color: 0x7a4a35, gradientMap: this.toon });
    this.foliage = new THREE.MeshToonMaterial({ color: 0x3f9d55, gradientMap: this.toon });
    this.door = new THREE.MeshToonMaterial({ color: 0x2a6a78, gradientMap: this.toon });
    this.cloth = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.toon });

    for (let v = 0; v < 6; v += 1) {
      const { map, emissive } = facadeTextures(v);
      const mat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap: emissive,
        emissive: 0xffffff,
        emissiveIntensity: 0.95,
        roughness: 0.88,
        metalness: 0.02,
      });
      this.facades.push({ map, emissive, mat });
    }
  }

  /** HDR-ish emissive neon (bloom picks it up). */
  neon(color: THREE.ColorRepresentation, intensity = 2.6): THREE.MeshStandardMaterial {
    const c = new THREE.Color(color);
    const key = `${c.getHex()}:${intensity}`;
    const hit = this.neonCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x121018,
      emissive: c,
      emissiveIntensity: intensity,
      roughness: 0.35,
      metalness: 0.1,
    });
    this.neonCache.set(key, mat);
    return mat;
  }

  toonColor(color: THREE.ColorRepresentation, emissive?: THREE.ColorRepresentation, emissiveIntensity = 0): THREE.MeshToonMaterial {
    const c = new THREE.Color(color);
    const e = emissive ? new THREE.Color(emissive) : new THREE.Color(0);
    const key = `${c.getHex()}:${e.getHex()}:${emissiveIntensity}`;
    const hit = this.toonCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshToonMaterial({ color: c, gradientMap: this.toon, emissive: e, emissiveIntensity });
    this.toonCache.set(key, mat);
    return mat;
  }

  /** Double-sided toon colour for cloth and thin planes. */
  toonDouble(color: THREE.ColorRepresentation, emissive?: THREE.ColorRepresentation, emissiveIntensity = 0): THREE.MeshToonMaterial {
    const c = new THREE.Color(color);
    const e = emissive ? new THREE.Color(emissive) : new THREE.Color(0);
    const key = `${c.getHex()}:${e.getHex()}:${emissiveIntensity}`;
    const hit = this.toonDoubleCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshToonMaterial({ color: c, gradientMap: this.toon, side: THREE.DoubleSide, emissive: e, emissiveIntensity });
    this.toonDoubleCache.set(key, mat);
    return mat;
  }

  /** Unlit bright material for signs / glows. */
  basic(color: THREE.ColorRepresentation, map?: THREE.Texture, transparent = false): THREE.MeshBasicMaterial {
    const c = new THREE.Color(color);
    const key = `${c.getHex()}:${map?.uuid ?? "none"}:${transparent}`;
    const hit = this.basicCache.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshBasicMaterial({ color: c, map, transparent, toneMapped: false, side: transparent ? THREE.DoubleSide : THREE.FrontSide });
    this.basicCache.set(key, mat);
    return mat;
  }

  glowSprite(color: THREE.ColorRepresentation, opacity = 0.6): THREE.SpriteMaterial {
    const c = new THREE.Color(color);
    const key = `${c.getHex()}:${opacity}`;
    const hit = this.glowCache.get(key);
    if (hit) return hit;
    const mat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: c,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowCache.set(key, mat);
    return mat;
  }

  dispose(): void {
    this.neonCache.forEach((m) => m.dispose());
    this.toonCache.forEach((m) => m.dispose());
    this.toonDoubleCache.forEach((m) => m.dispose());
    this.basicCache.forEach((m) => m.dispose());
    this.glowCache.forEach((m) => m.dispose());
    this.neonCache.clear();
    this.toonCache.clear();
    this.toonDoubleCache.clear();
    this.basicCache.clear();
    this.glowCache.clear();
    this.toon.dispose();
  }
}
