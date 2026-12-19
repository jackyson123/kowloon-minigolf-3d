import * as THREE from "three";
import { mulberry32 } from "@/lib/game/rng";

/**
 * Procedural canvas textures for the Kowloon rooftop — zero image files, cached by key.
 */

const CJK_STACK =
  '"Noto Sans HK", "WenQuanYi Zen Hei", "Noto Sans CJK TC", "PingFang HK", "Microsoft JhengHei", "Heiti TC", sans-serif';

const cache = new Map<string, THREE.Texture>();

function canvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unsupported");
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, opts: { repeat?: boolean; srgb?: boolean } = {}): THREE.Texture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.repeat !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, rng: () => number, light = 0.08): void {
  for (let i = 0; i < count; i += 1) {
    const a = rng() * light;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.3})`;
    const x = rng() * w;
    const y = rng() * h;
    const s = 1 + rng() * 2.5;
    ctx.fillRect(x, y, s, s);
  }
}

/* ------------------------------------------------------------------ core helpers */

export function toonGradientMap(steps = 4): THREE.DataTexture {
  const key = `toon:${steps}`;
  const hit = cache.get(key);
  if (hit) return hit as THREE.DataTexture;
  const data = new Uint8Array(steps);
  for (let i = 0; i < steps; i += 1) data[i] = Math.round((255 * (i + 1)) / steps);
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex as THREE.DataTexture;
}

export function glowTexture(): THREE.Texture {
  const key = "glow";
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, ctx } = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.72)");
  g.addColorStop(0.6, "rgba(255,255,255,0.18)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

/* ------------------------------------------------------------------ turf, wood, concrete */

/** One tile = 6 world units of mowing-striped turf. */
export function turfTexture(): THREE.Texture {
  const key = "turf";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 256;
  const { c, ctx } = canvas(S, S);
  const rng = mulberry32(3301);
  // mowing stripes along z (canvas vertical)
  for (let i = 0; i < 8; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? "#3f9d55" : "#4bb062";
    ctx.fillRect((i * S) / 8, 0, S / 8 + 1, S);
  }
  // soft blade noise
  for (let i = 0; i < 1400; i += 1) {
    const x = rng() * S;
    const y = rng() * S;
    ctx.strokeStyle = rng() > 0.5 ? "rgba(180,240,160,0.16)" : "rgba(10,60,30,0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 3);
    ctx.stroke();
  }
  speckle(ctx, S, S, 300, rng, 0.1);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

export function woodTexture(): THREE.Texture {
  const key = "wood";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 128;
  const { c, ctx } = canvas(S, S);
  const rng = mulberry32(8821);
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? "#a86a3a" : "#965c31";
    ctx.fillRect(0, (i * S) / 4, S, S / 4 + 1);
    ctx.fillStyle = "rgba(40,20,8,0.55)";
    ctx.fillRect(0, (i * S) / 4, S, 2);
    // grain streaks
    for (let k = 0; k < 8; k += 1) {
      ctx.fillStyle = `rgba(60,30,12,${0.12 + rng() * 0.14})`;
      ctx.fillRect(rng() * S, (i * S) / 4 + 6 + rng() * (S / 4 - 10), 20 + rng() * 60, 1.5);
    }
    // nail heads
    ctx.fillStyle = "rgba(30,20,15,0.8)";
    ctx.fillRect(8, (i * S) / 4 + S / 8 - 2, 4, 4);
    ctx.fillRect(S - 12, (i * S) / 4 + S / 8 - 2, 4, 4);
  }
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

export function concreteTexture(): THREE.Texture {
  const key = "concrete";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 256;
  const { c, ctx } = canvas(S, S);
  const rng = mulberry32(5512);
  ctx.fillStyle = "#6e6478";
  ctx.fillRect(0, 0, S, S);
  // slab seams
  ctx.strokeStyle = "rgba(30,24,44,0.55)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, S - 4, S - 4);
  ctx.beginPath();
  ctx.moveTo(S / 2, 0);
  ctx.lineTo(S / 2, S);
  ctx.moveTo(0, S / 2);
  ctx.lineTo(S, S / 2);
  ctx.stroke();
  // stains
  for (let i = 0; i < 26; i += 1) {
    const g = ctx.createRadialGradient(rng() * S, rng() * S, 0, rng() * S, rng() * S, 30 + rng() * 50);
    g.addColorStop(0, rng() > 0.5 ? "rgba(40,30,60,0.25)" : "rgba(160,140,170,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  speckle(ctx, S, S, 500, rng, 0.1);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/* ------------------------------------------------------------------ wall kinds (1 tile = 1 world unit tall) */

export function wallTexture(kind: "parapet" | "brick" | "pooldark"): THREE.Texture {
  const key = `wall:${kind}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 128;
  const { c, ctx } = canvas(S, S);
  const rng = mulberry32(1203);
  if (kind === "parapet") {
    // cream / terracotta checkered masonry, like the pitched preview
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const even = (row + col) % 2 === 0;
        const offset = row % 2 === 0 ? 0 : S / 4;
        ctx.fillStyle = even ? "#e9d7bd" : "#b65a41";
        ctx.fillRect(col * (S / 2) - offset, row * (S / 4), S / 2 + 1, S / 4 + 1);
        if (offset > 0) {
          ctx.fillRect(S - offset, row * (S / 4), S / 2 + 1, S / 4 + 1);
        }
      }
    }
    ctx.fillStyle = "rgba(60,32,26,0.35)";
    for (let row = 0; row < 4; row += 1) ctx.fillRect(0, row * (S / 4), S, 2);
  } else if (kind === "brick") {
    ctx.fillStyle = "#8f4a3a";
    ctx.fillRect(0, 0, S, S);
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const off = row % 2 === 0 ? 0 : S / 6;
        ctx.fillStyle = (row + col) % 3 === 0 ? "#a65a45" : "#7f3f32";
        ctx.fillRect(col * (S / 3) - off + 2, row * (S / 5) + 2, S / 3 - 4, S / 5 - 4);
      }
    }
  } else {
    ctx.fillStyle = "#3d4a5f";
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = "rgba(140,220,255,0.5)";
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo((i * S) / 4, 0);
      ctx.lineTo((i * S) / 4, S);
      ctx.moveTo(0, (i * S) / 4);
      ctx.lineTo(S, (i * S) / 4);
      ctx.stroke();
    }
  }
  speckle(ctx, S, S, 120, rng, 0.1);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** AC outdoor-unit face: off-white housing with slats and a round fan grille. */
export function acGrilleTexture(): THREE.Texture {
  const key = "acgrille";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 128;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = "#d9dde4";
  ctx.fillRect(0, 0, W, H);
  // side slats
  ctx.fillStyle = "#aeb6c2";
  for (let i = 0; i < 9; i += 1) ctx.fillRect(12, 16 + i * 11, 110, 5);
  // round fan grille
  ctx.fillStyle = "#2b3340";
  ctx.beginPath();
  ctx.arc(190, 64, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#c9d2de";
  ctx.lineWidth = 4;
  for (let r = 12; r <= 46; r += 11) {
    ctx.beginPath();
    ctx.arc(190, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(190, 20);
  ctx.lineTo(190, 108);
  ctx.moveTo(146, 64);
  ctx.lineTo(234, 64);
  ctx.stroke();
  // subtle dirt at the bottom
  const g = ctx.createLinearGradient(0, H - 30, 0, H);
  g.addColorStop(0, "rgba(60,50,40,0)");
  g.addColorStop(1, "rgba(60,50,40,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(0, H - 30, W, 30);
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

/** Building facade: 2 windows × 2 floors per tile (tile = 2.4 wide × 3.0 tall world units). */
export function facadeTextures(variant: number): { map: THREE.Texture; emissive: THREE.Texture } {
  const key = `facade:${variant}`;
  const mapHit = cache.get(key);
  if (mapHit) {
    const em = cache.get(`${key}:em`) as THREE.Texture;
    return { map: mapHit, emissive: em };
  }
  const S = 256;
  const baseColors = ["#3d3158", "#2b3558", "#4c3450", "#283f4e", "#463a55", "#322e54"];
  const litColors = ["#ffd486", "#ffbf66", "#ffe3a8", "#9adcff", "#ffcf9a"];
  const rng = mulberry32(700 + variant * 97);
  const { c, ctx } = canvas(S, S);
  const { c: ce, ctx: ceCtx } = canvas(S, S);
  ctx.fillStyle = baseColors[variant % baseColors.length];
  ctx.fillRect(0, 0, S, S);
  ceCtx.fillStyle = "#000";
  ceCtx.fillRect(0, 0, S, S);
  // concrete floor bands
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(0, 0, S, 10);
  ctx.fillRect(0, S / 2, S, 10);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 10, S, 3);
  ctx.fillRect(0, S / 2 + 10, S, 3);
  for (let fy = 0; fy < 2; fy += 1) {
    for (let fx = 0; fx < 2; fx += 1) {
      const x = fx * 128 + 32;
      const y = fy * 128 + 34;
      const w = 64;
      const h = 56;
      // frame
      ctx.fillStyle = "rgba(18,14,28,0.9)";
      ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
      const lit = rng() < 0.36;
      if (lit) {
        const col = litColors[Math.floor(rng() * litColors.length)];
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, col);
        g.addColorStop(1, "rgba(255,170,90,0.75)");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ceCtx.fillStyle = col;
        ceCtx.fillRect(x, y, w, h);
        // mullion
        ctx.fillStyle = "rgba(20,14,26,0.85)";
        ctx.fillRect(x + w / 2 - 2, y, 4, h);
        ceCtx.fillStyle = "#000";
        ceCtx.fillRect(x + w / 2 - 2, y, 4, h);
        ctx.fillRect(x, y + h / 2 - 2, w, 4);
        ceCtx.fillRect(x, y + h / 2 - 2, w, 4);
      } else {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, "#1a2138");
        g.addColorStop(1, "#2c3654");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "rgba(120,170,220,0.18)";
        ctx.fillRect(x + 6, y + 6, w * 0.35, h * 0.3);
      }
      // air-con box under some windows
      if (rng() < 0.45) {
        ctx.fillStyle = "#b9c0cc";
        ctx.fillRect(x + w - 22, y + h + 4, 30, 18);
        ctx.fillStyle = "#6b7482";
        ctx.fillRect(x + w - 18, y + h + 8, 22, 3);
        ctx.fillRect(x + w - 18, y + h + 13, 22, 3);
      }
      // laundry pole on some
      if (rng() < 0.3) {
        ctx.strokeStyle = "#cdd4dd";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 8, y + h + 6);
        ctx.lineTo(x + w * 0.5, y + h + 6);
        ctx.stroke();
        ctx.fillStyle = ["#ff7aa8", "#7fe6ff", "#ffe08a"][Math.floor(rng() * 3)];
        ctx.fillRect(x + 2, y + h + 7, 10, 14);
        ctx.fillRect(x + 16, y + h + 7, 8, 11);
      }
    }
  }
  speckle(ctx, S, S, 260, rng, 0.08);
  const map = finish(c);
  const emissive = finish(ce);
  cache.set(key, map);
  cache.set(`${key}:em`, emissive);
  return { map, emissive };
}

/* ------------------------------------------------------------------ lights, signs, sky */

export function neonSignTexture(text: string, color: string, opts: { vertical?: boolean; seed?: number } = {}): THREE.Texture {
  const key = `sign:${text}:${color}:${opts.vertical ? "v" : "h"}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const vertical = opts.vertical ?? true;
  const chars = Array.from(text);
  const W = vertical ? 128 : 96 * Math.max(2, chars.length) + 64;
  const H = vertical ? 96 * chars.length + 64 : 160;
  const { c, ctx } = canvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // board backing
  ctx.fillStyle = "rgba(12,8,24,0.92)";
  const rr = 14;
  ctx.beginPath();
  ctx.moveTo(rr, 4);
  ctx.arcTo(W - 4, 4, W - 4, H - 4, rr);
  ctx.arcTo(W - 4, H - 4, 4, H - 4, rr);
  ctx.arcTo(4, H - 4, 4, 4, rr);
  ctx.arcTo(4, 4, W - 4, 4, rr);
  ctx.closePath();
  ctx.fill();
  // neon border
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = vertical ? 78 : 78;
  ctx.font = `900 ${size}px ${CJK_STACK}`;
  ctx.lineJoin = "round";
  chars.forEach((ch, i) => {
    const cx = vertical ? W / 2 : 32 + size * 0.55 + i * 96;
    const cy = vertical ? 32 + size * 0.55 + i * 96 : H / 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeText(ch, cx, cy);
    ctx.shadowBlur = 8;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 2.6;
    ctx.strokeText(ch, cx, cy);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.62;
    ctx.fillText(ch, cx, cy);
    ctx.globalAlpha = 1;
  });
  ctx.restore();
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

export function flagTexture(): THREE.Texture {
  const key = "flag";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 160;
  const H = 104;
  const { c, ctx } = canvas(W, H);
  const cell = 16;
  for (let y = 0; y < H / cell; y += 1) {
    for (let x = 0; x < W / cell; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#f6f1e6" : "#e2384a";
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  ctx.strokeStyle = "rgba(30,18,30,0.85)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, W - 4, H - 4);
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

/** Boost pad artwork: dark plate with bright forward chevrons (pointing to -z when mapped on the pad). */
export function boostTexture(): THREE.Texture {
  const key = "boost";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 256;
  const { c, ctx } = canvas(S, S);
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, "#0b3040");
  g.addColorStop(1, "#08202c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // glowing chevrons pointing up (toward the top of the canvas = forward)
  for (let i = 0; i < 3; i += 1) {
    const y = 200 - i * 72;
    ctx.save();
    ctx.strokeStyle = i === 0 ? "#9ff8ff" : i === 1 ? "#4fe3ff" : "#2bb7ff";
    ctx.lineWidth = 18;
    ctx.lineJoin = "miter";
    ctx.lineCap = "round";
    ctx.shadowColor = "#4fe3ff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(44, y);
    ctx.lineTo(S / 2, y - 44);
    ctx.lineTo(S - 44, y);
    ctx.stroke();
    ctx.restore();
  }
  // side rails
  ctx.fillStyle = "rgba(120,240,255,0.85)";
  ctx.fillRect(8, 8, 8, S - 16);
  ctx.fillRect(S - 16, 8, 8, S - 16);
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

/** Slope artwork: ribbed metal ramp with bright chevrons pointing downhill (toward -x); tile = 3 world units. */
export function slopeTexture(): THREE.Texture {
  const key = "slope";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 256;
  const { c, ctx } = canvas(S, S);
  const g = ctx.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0, "#343a63");
  g.addColorStop(0.5, "#434d80");
  g.addColorStop(1, "#343a63");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // ribbed metal grooves
  ctx.strokeStyle = "rgba(20,22,48,0.55)";
  ctx.lineWidth = 5;
  for (let y = 24; y < S; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  // amber chevrons pointing left (downhill)
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const chevrons: [number, number][] = [
    [196, 0.4],
    [136, 0.72],
    [76, 1],
  ];
  for (const [x, alpha] of chevrons) {
    ctx.strokeStyle = `rgba(255, 206, 92, ${alpha})`;
    ctx.lineWidth = 20;
    ctx.shadowColor = "#ffb43c";
    ctx.shadowBlur = alpha > 0.6 ? 16 : 0;
    ctx.beginPath();
    ctx.moveTo(x + 44, 26);
    ctx.lineTo(x, S / 2);
    ctx.lineTo(x + 44, S - 26);
    ctx.stroke();
  }
  ctx.restore();
  // warning edge rails
  ctx.fillStyle = "rgba(255,196,84,0.8)";
  ctx.fillRect(0, 0, 8, S);
  ctx.fillRect(S - 8, 0, 8, S);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** Water surface with ripple rings (tile = 3 world units), scrolled at runtime. */
export function waterTexture(): THREE.Texture {
  const key = "water";
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 256;
  const { c, ctx } = canvas(S, S);
  const rng = mulberry32(4040);
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, "#0d5f7a");
  g.addColorStop(0.5, "#0a4a66");
  g.addColorStop(1, "#0f6b84");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i += 1) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 8 + rng() * 26;
    ctx.strokeStyle = `rgba(160,240,255,${0.16 + rng() * 0.22})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0.4, 2.4);
    ctx.stroke();
  }
  for (let i = 0; i < 10; i += 1) {
    ctx.strokeStyle = "rgba(220,250,255,0.25)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rng() * S, rng() * S);
    ctx.quadraticCurveTo(rng() * S, rng() * S, rng() * S, rng() * S);
    ctx.stroke();
  }
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** Big painted world-space gradient sky texture for the backdrop sphere. */
export function skyTexture(): THREE.Texture {
  const key = "sky";
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 1024;
  const H = 512;
  const { c, ctx } = canvas(W, H);
  // vertical dusk gradient (top → horizon → below)
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, "#160f36");
  g.addColorStop(0.22, "#2a1a55");
  g.addColorStop(0.36, "#57266f");
  g.addColorStop(0.45, "#a13a77");
  g.addColorStop(0.5, "#ff7a5c");
  g.addColorStop(0.535, "#ffb267");
  g.addColorStop(0.57, "#7a3d66");
  g.addColorStop(0.72, "#2a1a44");
  g.addColorStop(1.0, "#140e2a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const rng = mulberry32(1933);
  // warm sun glow sitting on the horizon
  const sun = ctx.createRadialGradient(W * 0.52, H * 0.5, 10, W * 0.52, H * 0.5, 260);
  sun.addColorStop(0, "rgba(255,240,200,0.95)");
  sun.addColorStop(0.16, "rgba(255,200,120,0.75)");
  sun.addColorStop(0.5, "rgba(255,130,90,0.25)");
  sun.addColorStop(1, "rgba(255,120,90,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);
  // streaky purple-pink clouds
  for (let i = 0; i < 46; i += 1) {
    const cx = rng() * W;
    const cy = H * (0.16 + rng() * 0.3);
    const rw = 60 + rng() * 160;
    const rh = 8 + rng() * 20;
    ctx.save();
    ctx.globalAlpha = 0.1 + rng() * 0.22;
    ctx.fillStyle = rng() > 0.45 ? "#ff8aa0" : "#3a2460";
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // a few early stars high up
  for (let i = 0; i < 70; i += 1) {
    ctx.fillStyle = `rgba(255,240,220,${0.25 + rng() * 0.5})`;
    ctx.fillRect(rng() * W, rng() * H * 0.22, 1.6, 1.6);
  }
  const tex = finish(c, { repeat: false });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  cache.set(key, tex);
  return tex;
}

export function textSpriteTexture(text: string, color = "#fff1c9", size = 96): THREE.Texture {
  const key = `sprite:${text}:${color}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 512;
  const H = 160;
  const { c, ctx } = canvas(W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${size}px ${CJK_STACK}`;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, H / 2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = `900 ${size * 0.92}px ${CJK_STACK}`;
  ctx.fillText(text, W / 2, H / 2);
  const tex = finish(c, { repeat: false });
  cache.set(key, tex);
  return tex;
}

export function disposeTextureCache(): void {
  cache.forEach((t) => t.dispose());
  cache.clear();
}
