import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { HoleDef, Vec2 } from "@/lib/game/types";
import { clamp } from "@/lib/game/geometry";
import { MaterialLibrary } from "@/lib/scene/materials";
import { buildHoleView, type HoleHandle } from "@/lib/scene/holeView";
import { buildSkyline, updateSkyline, type SkylineHandle } from "@/lib/scene/skyline";
import { WorldFx } from "@/lib/scene/fx";
import { setOutlineMaterial } from "@/lib/scene/props";

export type Quality = "low" | "high";

export interface WorldDiagnostics {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  width: number;
  height: number;
  post: boolean;
}

const EL_MIN = 0.4;
const EL_MAX = 1.0;
const AZ_LIMIT = 0.72;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 1.3;

export class MiniGolfWorld {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly mats: MaterialLibrary;
  readonly fx: WorldFx;
  readonly skyline: SkylineHandle;

  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly quality: Quality;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly lightTarget = new THREE.Object3D();
  private readonly ray = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly tmp = new THREE.Vector3();

  hole: HoleHandle | null = null;
  private holeDef: HoleDef | null = null;
  private width = 1;
  private height = 1;
  private fov = 36;

  /** orbit state (current + target for smoothing) */
  readonly cam = {
    az: 0,
    el: 0.86,
    zoom: 1,
    targetAz: 0,
    targetEl: 0.86,
    targetZoom: 1,
    baseDist: 30,
    defaultEl: 0.86,
    targetY: 0.35,
    targetZ: 0,
  };

  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality === "high",
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = quality === "high";
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.setClearColor(0x2a1748, 1);

    this.scene.background = new THREE.Color(0x2a1748);
    this.scene.fog = new THREE.FogExp2(0x3d2258, 0.0058);

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.3, 900);
    this.camera.position.set(0, 26, 32);

    setOutlineMaterial(new THREE.MeshBasicMaterial({ color: 0x150e26, side: THREE.BackSide }));

    this.mats = new MaterialLibrary();

    /* ---------------- lights ---------------- */
    this.hemi = new THREE.HemisphereLight(0x9fb4ff, 0x3b2b58, 0.62);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight(0xffd7a6, 2.35);
    this.keyLight.position.set(-14, 26, 14);
    this.keyLight.castShadow = quality === "high";
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 80;
    this.keyLight.shadow.camera.left = -20;
    this.keyLight.shadow.camera.right = 20;
    this.keyLight.shadow.camera.top = 22;
    this.keyLight.shadow.camera.bottom = -20;
    this.keyLight.shadow.bias = -0.0006;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.lightTarget);
    this.lightTarget.position.set(0, 0, 0);
    this.keyLight.target = this.lightTarget;

    this.rimLight = new THREE.DirectionalLight(0x7fb8ff, 0.55);
    this.rimLight.position.set(12, 12, -18);
    this.scene.add(this.rimLight);

    const fill = new THREE.DirectionalLight(0xff7ad9, 0.16);
    fill.position.set(-12, 6, -10);
    this.scene.add(fill);

    /* ---------------- world content ---------------- */
    this.skyline = buildSkyline(this.mats);
    this.scene.add(this.skyline.group);
    this.fx = new WorldFx(this.scene, this.mats);

    if (quality === "high") this.setupComposer();
  }

  private setupComposer(): void {
    const size = this.renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)), 0.42, 0.45, 0.86);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloom = bloom;
  }

  /* ---------------- holes ---------------- */

  setHole(hole: HoleDef): void {
    if (this.hole) {
      this.scene.remove(this.hole.group);
      this.hole.dispose();
      this.hole = null;
    }
    this.holeDef = hole;
    const handle = buildHoleView(hole, this.mats);
    this.hole = handle;
    this.scene.add(handle.group);
    // shadow frustum & light follow the hole centre
    this.lightTarget.position.set(handle.bounds.cx, 0, handle.bounds.cz);
    this.keyLight.position.set(handle.bounds.cx - 14, 26, handle.bounds.cz + 14);
    this.fitCamera();
  }

  get holeDefinition(): HoleDef | null {
    return this.holeDef;
  }

  /* ---------------- camera ---------------- */

  private fitCamera(): void {
    const aspect = this.width / Math.max(1, this.height);
    const portrait = aspect < 0.78;
    this.fov = portrait ? 50 : 44;
    const el0 = portrait ? 0.64 : 0.54;
    this.cam.defaultEl = el0;

    const b = this.hole?.bounds ?? { cx: 0, cz: 0, width: 14, depth: 26 };
    const cupPos = this.holeDef?.cup ?? { x: b.cx, z: b.cz, r: 0.62 };
    this.cam.targetY = portrait ? 2.2 : 1.8;
    this.cam.targetZ = b.cz + (portrait ? 1.4 : 0.6);
    if (!this.userAdjustedEl) {
      this.cam.el = el0;
      this.cam.targetEl = el0;
    }
    this.camera.fov = this.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // binary-search the orbit distance that frames the whole rooftop inside the play-area
    // of the screen (leaving sky at the top and the HUD controls free at the bottom).
    const tanV = Math.tan(((this.fov * Math.PI) / 180) / 2);
    const tanH = tanV * aspect;
    const cx = b.cx;
    const m = portrait ? 1.8 : 2.0;
    const pts: [number, number, number][] = [
      [cx - b.width / 2 - m, 0, b.cz + b.depth / 2 + m],
      [cx + b.width / 2 + m, 0, b.cz + b.depth / 2 + m],
      [cx - b.width / 2 - m, 0, b.cz - b.depth / 2 - m],
      [cx + b.width / 2 + m, 0, b.cz - b.depth / 2 - m],
      [cupPos.x, 2.4, cupPos.z],
    ];
    const topLimit = portrait ? 0.32 : 0.34;
    const bottomLimit = portrait ? -0.6 : -0.9;
    const sideLimit = 0.95;
    const s = Math.sin(this.cam.defaultEl);
    const c = Math.cos(this.cam.defaultEl);
    const ty = this.cam.targetY;
    const tz = this.cam.targetZ;
    const fits = (dist: number): boolean => {
      const py = ty + s * dist;
      const pz = tz + c * dist;
      for (const [px, ptY, ptZ] of pts) {
        const vx = px - cx;
        const vy = ptY - py;
        const vz = ptZ - pz;
        const depth = vy * -s + vz * -c;
        if (depth <= 0.1) return false;
        const xN = vx / (depth * tanH);
        const yN = (vy * c - vz * s) / (depth * tanV);
        if (Math.abs(xN) > sideLimit) return false;
        if (yN > topLimit || yN < bottomLimit) return false;
      }
      return true;
    };
    let lo = 8;
    let hi = 140;
    for (let i = 0; i < 30; i += 1) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    this.cam.baseDist = hi;
    this.updateCamera(1);
  }

  private userAdjustedEl = false;

  orbit(dAz: number, dEl: number): void {
    this.cam.targetAz = clamp(this.cam.targetAz + dAz, -AZ_LIMIT, AZ_LIMIT);
    this.cam.targetEl = clamp(this.cam.targetEl + dEl, EL_MIN, EL_MAX);
    this.userAdjustedEl = true;
  }

  zoom(factor: number): void {
    this.cam.targetZoom = clamp(this.cam.targetZoom * factor, ZOOM_MIN, ZOOM_MAX);
  }

  resetView(): void {
    this.cam.targetAz = 0;
    this.cam.targetEl = this.cam.defaultEl;
    this.cam.targetZoom = 1;
    this.userAdjustedEl = false;
  }

  private updateCamera(alpha: number): void {
    const c = this.cam;
    c.az += (c.targetAz - c.az) * alpha;
    c.el += (c.targetEl - c.el) * alpha;
    c.zoom += (c.targetZoom - c.zoom) * alpha;
    const b = this.hole?.bounds;
    const tx = b ? b.cx : 0;
    const tz = c.targetZ || (b ? b.cz : 0);
    const dist = c.baseDist * c.zoom;
    const ce = Math.cos(c.el);
    this.tmp.set(tx, c.targetY, tz);
    this.camera.position.set(
      tx + Math.sin(c.az) * ce * dist,
      c.targetY + Math.sin(c.el) * dist,
      tz + Math.cos(c.az) * ce * dist,
    );
    this.camera.lookAt(this.tmp);
  }

  /* ---------------- input helpers ---------------- */

  /** Raycast a screen position (clientX/clientY in CSS px) onto the turf plane y = 0. */
  screenToGround(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.groundPlane, this.tmp);
    if (!hit) return null;
    return { x: this.tmp.x, z: this.tmp.z };
  }

  /** Project a world point to client (CSS px) coordinates — used by tests to aim with a real drag. */
  screenOf(x: number, y: number, z: number): { x: number; y: number } {
    this.tmp.set(x, y, z);
    this.tmp.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((this.tmp.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - this.tmp.y) / 2) * rect.height,
    };
  }

  /* ---------------- frame ---------------- */

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === "high" ? 2 : 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.fitCamera();
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(this.width, this.height);
      this.bloom?.resolution.set(this.width, this.height);
    }
  }

  render(dt: number, elapsed: number): void {
    if (this.disposed) return;
    this.updateCamera(Math.min(1, dt * 10));
    this.hole?.update(elapsed);
    updateSkyline(this.skyline, elapsed);
    this.fx.update(dt, elapsed);
    this.renderer.info.reset();
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  cameraInfo(): { el: number; az: number; dist: number; fov: number; x: number; y: number; z: number } {
    return {
      el: this.cam.el,
      az: this.cam.az,
      dist: this.cam.baseDist * this.cam.zoom,
      fov: this.fov,
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };
  }

  get diagnostics(): WorldDiagnostics {
    const info = this.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      dpr: this.renderer.getPixelRatio(),
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
      post: this.composer !== null,
    };
  }

  rebuildAfterContextRestore(): void {
    // Force every shared texture and geometry back onto the GPU, then rebuild the post stack.
    const touch = (tex: unknown): void => {
      const t = tex as THREE.Texture | null;
      if (t && typeof t === "object" && "needsUpdate" in t) t.needsUpdate = true;
    };
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const mat = m as THREE.MeshStandardMaterial;
        if (!mat) continue;
        touch(mat.map);
        touch(mat.emissiveMap);
        touch((mat as unknown as { alphaMap?: THREE.Texture }).alphaMap);
        mat.needsUpdate = true;
      }
    });
    if (this.quality === "high") {
      try {
        this.composer?.dispose();
      } catch {
        /* composer may already be gone after a context loss */
      }
      this.composer = null;
      this.bloom = null;
      this.setupComposer();
      this.resize(this.width, this.height);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.hole) {
      this.scene.remove(this.hole.group);
      this.hole.dispose();
      this.hole = null;
    }
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
    });
    this.mats.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.scene.clear();
  }
}
