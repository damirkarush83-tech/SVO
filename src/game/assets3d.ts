import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

export interface LoadedModels {
  ak: GLTF | null;
  pistol: GLTF | null;
  mi17: GLTF | null;
  jet: GLTF | null;
  tank: GLTF | null;
  humvee: GLTF | null;
  armyman: GLTF | null;
  hangar: GLTF | null;
}

const loader = new GLTFLoader();
let cachePromise: Promise<LoadedModels> | null = null;

async function safeLoad(url: string): Promise<GLTF | null> {
  try {
    return await loader.loadAsync(url);
  } catch (err) {
    console.warn(`Failed to load GLB model: ${url}`, err);
    return null;
  }
}

export function loadModels3D(): Promise<LoadedModels> {
  if (!cachePromise) {
    cachePromise = Promise.all([
      safeLoad("./models/ak47.glb"),
      safeLoad("./models/deagle.glb"),
      safeLoad("./models/mi17.glb"),
      safeLoad("./models/l159.glb"),
      safeLoad("./models/tank.glb"),
      safeLoad("./models/humvee.glb"),
      safeLoad("./models/armyman.glb"),
      safeLoad("./models/hangar.glb"),
    ]).then(([ak, pistol, mi17, jet, tank, humvee, armyman, hangar]) => ({
      ak,
      pistol,
      mi17,
      jet,
      tank,
      humvee,
      armyman,
      hangar,
    }));
  }
  return cachePromise;
}

export function cloneGltfScene(gltf: GLTF): THREE.Group {
  return SkeletonUtils.clone(gltf.scene) as THREE.Group;
}

export function normalizeModel(root: THREE.Object3D, targetLength: number, axis: "x" | "y" | "z" = "z") {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const len = Math.max(0.001, size[axis]);
  const s = targetLength / len;
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(root);
  const center = b2.getCenter(new THREE.Vector3());
  root.position.sub(center);
  return { scale: s, size: b2.getSize(new THREE.Vector3()) };
}
