/**
 * Оптимизация: объединяет однотипные дочерние меши в один (по материалу).
 * Применяется к собранным моделям (солдат, техника, мир) один раз после сборки,
 * чтобы сотни мелких деталей не превращались в сотни draw call'ов.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function mergeDirectMeshes(root: THREE.Object3D): void {
  const targets: THREE.Object3D[] = [];
  root.traverse((o) => targets.push(o));
  for (const parent of targets) {
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of parent.children) {
      const m = child as THREE.Mesh;
      if (!m.isMesh || !m.visible || child.children.length || child.userData.dynamic || (child as THREE.InstancedMesh).isInstancedMesh) continue;
      const mat = m.material;
      if (Array.isArray(mat) || mat.transparent) continue;
      if (!m.geometry.getAttribute("normal") || !m.geometry.getAttribute("uv") || m.geometry.getAttribute("color")) continue;
      const arr = groups.get(mat);
      if (arr) arr.push(m);
      else groups.set(mat, [m]);
    }
    for (const [mat, meshes] of groups) {
      if (meshes.length < 2) continue;
      // RoundedBoxGeometry is non-indexed, unlike most of the other primitives.
      const expand = meshes.some(m => m.geometry.index === null);
      const geos = meshes.map(m => {
        m.updateMatrix();
        const g = expand && m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        return g.applyMatrix4(m.matrix);
      });
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = meshes.some((m) => m.castShadow);
      mesh.receiveShadow = meshes.some((m) => m.receiveShadow);
      mesh.frustumCulled = meshes[0].frustumCulled;
      mesh.renderOrder = meshes[0].renderOrder;
      for (const m of meshes) parent.remove(m);
      parent.add(mesh);
    }
  }
}
