import * as THREE from "three";

/**
 * Rewrites a geometry's UVs from its local positions & normals so textures tile in world units
 * (no stretching on long walls and tall buildings). `uTile`/`vTile` = world units per texture tile.
 */
export function worldUV(geo: THREE.BufferGeometry, uTile = 1, vTile = uTile): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  if (!pos || !nor) return geo;
  let uv = geo.attributes.uv;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute("uv", uv);
  }
  const uvAttr = uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = z;
      v = y;
    } else if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    uvAttr.setXY(i, u / uTile, v / vTile);
  }
  uvAttr.needsUpdate = true;
  return geo;
}

/** Box geometry with world-unit UVs. */
export function worldBox(w: number, h: number, d: number, uTile = 1, vTile = uTile): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  return worldUV(geo, uTile, vTile) as THREE.BoxGeometry;
}

/** Flat shape geometry from XZ polygon, lying on y = 0 facing +Y with UVs = world XZ. */
export function flatPolyGeometry(poly: { x: number; z: number }[]): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  poly.forEach((p, i) => {
    if (i === 0) shape.moveTo(p.x, p.z);
    else shape.lineTo(p.x, p.z);
  });
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  // Shape lies in XY; rotate about X by +90° so shape y → world z, and normal faces -Y... flip to face +Y.
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  // after rotateX(+π/2): (x, y, 0) → (x, 0, y) with normal (0,0,1) → (0,-1,0)? fix by flipping normal & winding.
  for (let i = 0; i < nor.count; i += 1) {
    nor.setXYZ(i, 0, 1, 0);
  }
  nor.needsUpdate = true;
  // ensure front side faces up: reverse index order
  if (geo.index) {
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    geo.index.needsUpdate = true;
  }
  void pos;
  return geo;
}
