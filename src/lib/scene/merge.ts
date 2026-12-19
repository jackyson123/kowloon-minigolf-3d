import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Bakes repeated static props (rails, lanterns, bumpers, rooftop clutter) into
 * one mesh per material. Keeps draw calls inside the mobile budget without
 * touching anything that animates: mark such groups `userData.dynamic = true`.
 */

function isDynamic(obj: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = obj;
  while (node) {
    if (node.userData?.dynamic) return true;
    node = node.parent;
  }
  return false;
}

export function mergeStatic(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  const candidates: THREE.Mesh[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (isDynamic(mesh)) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    if (!geo?.attributes?.position || !geo.attributes.normal) return;
    candidates.push(mesh);
  });

  for (const mesh of candidates) {
    const mat = mesh.material as THREE.Material;
    if (!mat || Array.isArray(mesh.material)) continue;
    // only merge opaque/standard materials; sprites and shader materials stay as-is
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) continue;
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.renderOrder}`;
    const list = groups.get(key) ?? [];
    list.push(mesh);
    groups.set(key, list);
  }

  let merged = 0;
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const mesh of list) {
      let geo = mesh.geometry.clone();
      if (geo.index) geo = geo.toNonIndexed();
      // normalise attributes: strip uv2/color mismatches that break the merge
      for (const name of Object.keys(geo.attributes)) {
        if (!["position", "normal", "uv"].includes(name)) geo.deleteAttribute(name);
      }
      if (!geo.attributes.uv) {
        const count = geo.attributes.position.count;
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      geo.applyMatrix4(m);
      geos.push(geo);
    }
    const combined = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!combined) continue;
    const first = list[0];
    const mesh = new THREE.Mesh(combined, first.material as THREE.Material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.name = `merged:${merged}`;
    root.add(mesh);
    merged += 1;
    for (const old of list) {
      old.removeFromParent();
      old.geometry.dispose();
    }
  }
  return merged;
}
