import * as THREE from "three";
import type { Vec2 } from "@/lib/game/types";
import type { MaterialLibrary } from "@/lib/scene/materials";

/**
 * Pooled gameplay visuals: ball + glow + shadow, rolling trail, the glowing dotted
 * predicted-trajectory aim line, and a celebration confetti burst.
 * Everything is allocated once — no per-frame geometry or material creation.
 */

const TRAIL_N = 26;
const AIM_N = 180;
const CONFETTI_N = 44;
const DUST_N = 14;

interface Dust {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
}

interface Confetti {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  spin: number;
}

export class WorldFx {
  readonly ball: THREE.Mesh;
  readonly ballGlow: THREE.Sprite;
  readonly ballShadow: THREE.Mesh;
  private readonly trail: THREE.InstancedMesh;
  private readonly trailPos: { x: number; y: number; z: number; age: number }[] = [];
  private trailTimer = 0;
  private trailRendered = 0;

  /* strike feedback (shock ring + flash + dust puff at the tee) */
  private readonly strikeRing: THREE.Mesh;
  private readonly strikeRingMat: THREE.MeshBasicMaterial;
  private strikeT = -1;
  private readonly strikeFlash: THREE.Sprite;
  private strikeFlashMat: THREE.SpriteMaterial;
  private flashT = -1;
  private flashPower = 0;
  private readonly dust: THREE.InstancedMesh;
  private readonly dustData: Dust[] = [];

  /** Accumulated rolling angle of the ball mesh (radians) — exposed for tests / diagnostics. */
  spinAngle = 0;

  private readonly aimDots: THREE.InstancedMesh;
  private aimPath: Vec2[] = [];
  private aimVisible = false;
  private aimOutcome: "rest" | "holed" | "oob" | null = null;
  private aimPower = 0;
  private aimDir = { x: 0, z: 1 };
  private readonly aimEnd: THREE.Mesh;
  private readonly aimBounce: THREE.Mesh;
  private readonly aimRing: THREE.Mesh;
  private readonly aimArrow: THREE.Mesh;
  private readonly aimMat: THREE.MeshBasicMaterial;
  private readonly aimEndMat: THREE.MeshBasicMaterial;
  private readonly aimBounceMat: THREE.MeshBasicMaterial;
  private readonly aimRingMat: THREE.MeshBasicMaterial;
  private readonly aimArrowMat: THREE.MeshBasicMaterial;

  private readonly confetti: THREE.InstancedMesh;
  private readonly confettiData: Confetti[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    /* ---------------- ball ---------------- */
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), mats.ball);
    this.ball.scale.setScalar(0.32);
    this.ball.castShadow = true;
    this.ball.renderOrder = 2;
    scene.add(this.ball);

    this.ballGlow = new THREE.Sprite(mats.glowSprite(0xbdf4ff, 0.55));
    this.ballGlow.scale.setScalar(1.7);
    scene.add(this.ballGlow);

    const shadowGeo = new THREE.CircleGeometry(0.42, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    this.ballShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x0a0616, transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.ballShadow.position.y = 0.022;
    scene.add(this.ballShadow);

    /* ---------------- rolling trail ---------------- */
    const trailGeo = new THREE.SphereGeometry(1, 8, 6);
    this.trail = new THREE.InstancedMesh(trailGeo, mats.ballTrail, TRAIL_N);
    this.trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    scene.add(this.trail);

    /* ---------------- strike ring / flash / dust ---------------- */
    const strikeGeo = new THREE.RingGeometry(0.34, 0.52, 36);
    strikeGeo.rotateX(-Math.PI / 2);
    this.strikeRingMat = new THREE.MeshBasicMaterial({
      color: 0xbdf4ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.strikeRing = new THREE.Mesh(strikeGeo, this.strikeRingMat);
    this.strikeRing.position.y = 0.06;
    this.strikeRing.visible = false;
    this.strikeRing.renderOrder = 3;
    scene.add(this.strikeRing);

    this.strikeFlashMat = new THREE.SpriteMaterial({
      map: mats.glowSprite(0xcafcff, 0.9).map,
      color: 0xcafcff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.strikeFlash = new THREE.Sprite(this.strikeFlashMat);
    this.strikeFlash.scale.setScalar(2.4);
    this.strikeFlash.visible = false;
    scene.add(this.strikeFlash);

    const dustGeo = new THREE.SphereGeometry(1, 6, 5);
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xd9fbff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    this.dust = new THREE.InstancedMesh(dustGeo, dustMat, DUST_N);
    this.dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dust.frustumCulled = false;
    this.dust.count = 0;
    scene.add(this.dust);
    for (let i = 0; i < DUST_N; i += 1) {
      this.dustData.push({ x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.04 });
    }

    /* ---------------- aim line ---------------- */
    const dotGeo = new THREE.SphereGeometry(1, 10, 8);
    this.aimMat = new THREE.MeshBasicMaterial({ color: 0xe6fdff, toneMapped: false });
    this.aimDots = new THREE.InstancedMesh(dotGeo, this.aimMat, AIM_N);
    this.aimDots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.aimDots.frustumCulled = false;
    this.aimDots.count = 0;
    this.aimDots.renderOrder = 3;
    scene.add(this.aimDots);

    const endGeo = new THREE.RingGeometry(0.26, 0.4, 28);
    endGeo.rotateX(-Math.PI / 2);
    this.aimEndMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    this.aimEnd = new THREE.Mesh(endGeo, this.aimEndMat);
    this.aimEnd.visible = false;
    scene.add(this.aimEnd);

    const bounceGeo = new THREE.RingGeometry(0.16, 0.26, 22);
    bounceGeo.rotateX(-Math.PI / 2);
    this.aimBounceMat = new THREE.MeshBasicMaterial({ color: 0xffc861, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    this.aimBounce = new THREE.Mesh(bounceGeo, this.aimBounceMat);
    this.aimBounce.visible = false;
    scene.add(this.aimBounce);

    const ringGeo = new THREE.RingGeometry(0.46, 0.55, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.aimRingMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    this.aimRing = new THREE.Mesh(ringGeo, this.aimRingMat);
    this.aimRing.position.y = 0.05;
    this.aimRing.visible = false;
    scene.add(this.aimRing);

    const arrowGeo = new THREE.ConeGeometry(0.2, 0.52, 10);
    // point along +Z by default
    arrowGeo.rotateX(Math.PI / 2);
    this.aimArrowMat = new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0.95, toneMapped: false });
    this.aimArrow = new THREE.Mesh(arrowGeo, this.aimArrowMat);
    this.aimArrow.visible = false;
    scene.add(this.aimArrow);

    /* ---------------- confetti ---------------- */
    const confGeo = new THREE.BoxGeometry(0.14, 0.02, 0.1);
    this.confetti = new THREE.InstancedMesh(
      confGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      CONFETTI_N,
    );
    this.confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confetti.frustumCulled = false;
    this.confetti.count = 0;
    const palette = [0xff4fd8, 0x3fe6ff, 0xffb43c, 0x43ffa3, 0xffffff, 0xff6b6b];
    for (let i = 0; i < CONFETTI_N; i += 1) {
      this.color.setHex(palette[i % palette.length]);
      this.confetti.setColorAt(i, this.color);
      this.confettiData.push({ x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, rot: 0, spin: 0 });
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
    scene.add(this.confetti);
  }

  /* ---------------- ball ---------------- */

  get trailSampleCount(): number {
    return this.trailPos.length;
  }

  get trailInstanceCount(): number {
    return this.trailRendered;
  }

  syncBall(x: number, y: number, z: number, vx: number, vz: number, dt: number, visible: boolean): void {
    this.ball.visible = visible;
    this.ballGlow.visible = visible && y > -1.2;
    this.ballShadow.visible = visible && y > -0.5;
    this.ball.position.set(x, y, z);
    this.ballGlow.position.set(x, y + 0.02, z);
    this.ballShadow.position.set(x, 0.022, z);
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      const axis = new THREE.Vector3(vz, 0, -vx).normalize();
      const dTheta = (speed * dt) / 0.32;
      this.ball.rotateOnWorldAxis(axis, dTheta);
      this.spinAngle += dTheta;
      this.ballShadow.scale.setScalar(1 + Math.min(0.35, speed * 0.02));
    } else {
      this.ballShadow.scale.setScalar(1);
    }
    // rolling wake: keep dropping a glowing dot behind the ball while it is moving
    this.trailTimer += dt;
    if (visible && y >= -0.05 && speed > 0.7 && this.trailTimer > 0.024) {
      this.trailTimer = 0;
      this.trailPos.push({ x, y: 0.1, z, age: 0 });
      if (this.trailPos.length > TRAIL_N) this.trailPos.shift();
    }
  }

  /** Impact flash + expanding shock ring + dust puff at the tee when a putt is struck. */
  strike(x: number, z: number, dirX: number, dirZ: number, power: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / len;
    const uz = dirZ / len;

    this.strikeRing.position.set(x, 0.06, z);
    this.strikeRing.scale.set(0.7, 1, 0.7);
    this.strikeRing.visible = true;
    this.strikeRingMat.opacity = 0.9;
    this.strikeT = 0;

    this.strikeFlash.position.set(x, 0.34, z);
    this.flashPower = power;
    this.strikeFlash.visible = true;
    this.strikeFlashMat.opacity = 0.9;
    this.flashT = 0;

    const n = Math.min(DUST_N, 6 + Math.round(power * 6));
    for (let i = 0; i < n; i += 1) {
      const d = this.dustData[i];
      const back = 0.5 + Math.random() * 1.9 * (0.4 + power);
      const side = (Math.random() - 0.5) * 1.9;
      d.x = x - ux * 0.14 + (Math.random() - 0.5) * 0.2;
      d.y = 0.07 + Math.random() * 0.12;
      d.z = z - uz * 0.14 + (Math.random() - 0.5) * 0.2;
      d.vx = -ux * back - uz * side + (Math.random() - 0.5) * 0.9;
      d.vz = -uz * back + ux * side + (Math.random() - 0.5) * 0.9;
      d.vy = 0.9 + Math.random() * 1.6 * (0.5 + power);
      d.life = 0;
      d.max = 0.32 + Math.random() * 0.24;
      d.size = 0.035 + Math.random() * 0.05;
    }
    this.dust.count = n;

    // seed the wake at the tee so the trail starts on the very first rolling frame
    this.trailTimer = 10;
    this.trailPos.push({ x, y: 0.1, z, age: 0 });
    if (this.trailPos.length > TRAIL_N) this.trailPos.shift();
  }

  /** Clear motion-only effects when switching holes (keeps the shared pooled meshes). */
  resetMotionFx(): void {
    this.trailPos.length = 0;
    this.trailRendered = 0;
    this.trail.count = 0;
    this.trailTimer = 0;
    this.strikeT = -1;
    this.strikeRing.visible = false;
    this.flashT = -1;
    this.strikeFlash.visible = false;
    this.dust.count = 0;
  }

  /* ---------------- aim ---------------- */

  setAim(dirX: number, dirZ: number, power: number, path: Vec2[] | null, outcome: "rest" | "holed" | "oob" | null, firstBounce: Vec2 | null, accent: number): void {
    this.aimVisible = true;
    this.aimPower = power;
    this.aimDir = { x: dirX, z: dirZ };
    this.aimPath = path ?? [];
    this.aimOutcome = outcome;
    this.aimEndMat.color.setHex(outcome === "holed" ? 0x7dffb0 : outcome === "oob" ? 0xff6b6b : accent);
    if (firstBounce && path && path.length > 2) {
      this.aimBounce.visible = true;
      this.aimBounce.position.set(firstBounce.x, 0.06, firstBounce.z);
    } else {
      this.aimBounce.visible = false;
    }
  }

  clearAim(): void {
    this.aimVisible = false;
    this.aimDots.count = 0;
    this.aimEnd.visible = false;
    this.aimBounce.visible = false;
    this.aimRing.visible = false;
    this.aimArrow.visible = false;
  }

  /* ---------------- confetti ---------------- */

  burst(x: number, z: number, count = CONFETTI_N): void {
    for (let i = 0; i < count && i < CONFETTI_N; i += 1) {
      const c = this.confettiData[i];
      const a = Math.random() * Math.PI * 2;
      const sp = 2.2 + Math.random() * 3.4;
      c.x = x + (Math.random() - 0.5) * 0.3;
      c.y = 0.3 + Math.random() * 0.2;
      c.z = z + (Math.random() - 0.5) * 0.3;
      c.vx = Math.cos(a) * sp * 0.55;
      c.vz = Math.sin(a) * sp * 0.55;
      c.vy = 4.6 + Math.random() * 3.6;
      c.life = 0;
      c.max = 1.1 + Math.random() * 0.7;
      c.size = 0.8 + Math.random() * 1.1;
      c.rot = Math.random() * 6.28;
      c.spin = (Math.random() - 0.5) * 12;
    }
    this.confetti.count = Math.min(count, CONFETTI_N);
  }

  /* ---------------- per-frame ---------------- */

  update(dt: number, t: number): void {
    /* trail */
    let ti = 0;
    for (let i = this.trailPos.length - 1; i >= 0; i -= 1) {
      const p = this.trailPos[i];
      p.age += dt;
      if (p.age > 0.55) {
        this.trailPos.splice(i, 1);
      }
    }
    for (const p of this.trailPos) {
      const k = Math.max(0, 1 - p.age / 0.55);
      const s = 0.05 + 0.14 * k;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(Math.max(0.001, s));
      this.dummy.updateMatrix();
      this.trail.setMatrixAt(ti, this.dummy.matrix);
      ti += 1;
    }
    this.trail.count = ti;
    this.trailRendered = ti;
    if (this.trail.instanceMatrix) this.trail.instanceMatrix.needsUpdate = true;

    /* strike ring / flash / dust */
    if (this.strikeT >= 0) {
      this.strikeT += dt;
      const k = Math.min(1, this.strikeT / 0.42);
      const s = 0.7 + k * 2.2;
      this.strikeRing.scale.set(s, 1, s);
      this.strikeRingMat.opacity = 0.9 * (1 - k) * (1 - k);
      if (k >= 1) {
        this.strikeT = -1;
        this.strikeRing.visible = false;
      }
    }
    if (this.flashT >= 0) {
      this.flashT += dt;
      const k = Math.min(1, this.flashT / 0.22);
      const s = 2.4 * (1 - k * 0.72) * (0.65 + this.flashPower * 0.65);
      this.strikeFlash.scale.setScalar(Math.max(0.01, s));
      this.strikeFlashMat.opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.flashT = -1;
        this.strikeFlash.visible = false;
      }
    }
    if (this.dust.count > 0) {
      let alive = 0;
      for (let i = 0; i < this.dust.count; i += 1) {
        const d = this.dustData[i];
        d.life += dt;
        if (d.life < d.max) {
          d.vy -= 4.5 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          if (d.y < 0.04) {
            d.y = 0.04;
            d.vy *= -0.3;
            d.vx *= 0.5;
            d.vz *= 0.5;
          }
          alive += 1;
          const k = 1 - d.life / d.max;
          this.dummy.position.set(d.x, d.y, d.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.setScalar(Math.max(0.001, d.size * (0.35 + k)));
        } else {
          this.dummy.position.set(0, -100, 0);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.setScalar(0.001);
        }
        this.dummy.updateMatrix();
        this.dust.setMatrixAt(i, this.dummy.matrix);
      }
      this.dust.instanceMatrix.needsUpdate = true;
      if (alive === 0) this.dust.count = 0;
    }

    /* aim line */
    if (this.aimVisible) {
      const path = this.aimPath;
      const n = Math.min(AIM_N, path.length);
      for (let i = 0; i < n; i += 1) {
        const p = path[i];
        const k = i / Math.max(1, n - 1);
        const pulse = 0.8 + 0.2 * Math.sin(t * 7 - i * 0.45);
        const s = (0.118 - 0.036 * k) * pulse * (0.75 + 0.35 * this.aimPower);
        this.dummy.position.set(p.x, 0.14, p.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        this.aimDots.setMatrixAt(i, this.dummy.matrix);
        // fade from white-cyan near the ball to the accent colour further away
        this.color.setRGB(1, 1, 1).lerp(new THREE.Color(0x7fe9ff), k * 0.8);
        this.aimDots.setColorAt(i, this.color);
      }
      this.aimDots.count = n;
      this.aimDots.instanceMatrix.needsUpdate = true;
      if (this.aimDots.instanceColor) this.aimDots.instanceColor.needsUpdate = true;

      const end = path.length > 0 ? path[path.length - 1] : null;
      if (end) {
        this.aimEnd.visible = true;
        this.aimEnd.position.set(end.x, 0.07, end.z);
        const pulse = 1 + 0.12 * Math.sin(t * 6);
        this.aimEnd.scale.setScalar(pulse * (this.aimOutcome === "holed" ? 1.15 : 0.9));
      } else {
        this.aimEnd.visible = false;
      }
      if (this.aimBounce.visible) {
        this.aimBounce.scale.setScalar(1 + 0.15 * Math.sin(t * 8));
      }
      // aiming ring + arrow around the ball
      const start = path.length > 0 ? path[0] : null;
      if (start && this.aimPower > 0.03) {
        this.aimRing.visible = true;
        this.aimRing.position.set(start.x, 0.05, start.z);
        this.aimRing.scale.setScalar(1 + this.aimPower * 0.55 + 0.04 * Math.sin(t * 8));
        this.aimArrow.visible = true;
        const d = 0.85 + this.aimPower * 0.5;
        this.aimArrow.position.set(start.x + this.aimDir.x * d, 0.3, start.z + this.aimDir.z * d);
        this.aimArrow.rotation.set(0, Math.atan2(this.aimDir.x, this.aimDir.z), 0);
        this.aimArrow.scale.setScalar(0.8 + this.aimPower * 0.7);
      } else {
        this.aimRing.visible = false;
        this.aimArrow.visible = false;
      }
    }

    /* confetti */
    if (this.confetti.count > 0) {
      let alive = 0;
      for (let i = 0; i < this.confetti.count; i += 1) {
        const c = this.confettiData[i];
        c.life += dt;
        if (c.life < c.max) {
          c.vy -= 8.5 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          c.rot += c.spin * dt;
          if (c.y < 0.03) {
            c.y = 0.03;
            c.vy *= -0.32;
            c.vx *= 0.6;
            c.vz *= 0.6;
          }
          alive += 1;
        }
        this.dummy.position.set(c.x, c.y, c.z);
        this.dummy.rotation.set(c.rot, c.rot * 0.7, c.rot * 0.4);
        const fade = c.life < c.max ? c.size : 0.001;
        this.dummy.scale.setScalar(fade);
        this.dummy.updateMatrix();
        this.confetti.setMatrixAt(i, this.dummy.matrix);
      }
      this.confetti.instanceMatrix.needsUpdate = true;
      if (alive === 0) this.confetti.count = 0;
    }
  }
}
