import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { cloneGltfScene, type LoadedModels } from "./assets3d";
import { box, contact, segment } from "./forms";
import { cloneTex, getTextures } from "./textures";

export function rb(w: number, h: number, d: number, r = 0.06, s = 3): THREE.BufferGeometry {
  const rr = Math.max(0.004, Math.min(r, Math.min(w, h, d) / 2 - 0.002));
  return new RoundedBoxGeometry(w, h, d, Math.min(s, 2), rr);
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function matte(color: number, roughness = 0.7, metalness = 0.1, texturized = false): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}:${metalness}:${texturized}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  if (texturized) m.map = cloneTex(getTextures().metal, 3, 3);
  matCache.set(key, m);
  return m;
}

export function glassMat(): THREE.MeshStandardMaterial {
  const key = "glass";
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x0d1a22,
    roughness: 0.06,
    metalness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });
  matCache.set(key, m);
  return m;
}

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  shadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function wheel(parent: THREE.Object3D, x: number, y: number, z: number, r: number, w: number, tire: THREE.Material, hub: THREE.Material) {
  add(parent, new THREE.CylinderGeometry(r, r, w, 20, 1), tire, x, y, z, 0, 0, Math.PI / 2);
  add(parent, new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 16, 1), hub, x, y, z, 0, 0, Math.PI / 2);
  add(parent, new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.06, 10, 1), tire, x, y, z, 0, 0, Math.PI / 2);
}

function undercarriage(g: THREE.Group, wide: boolean) {
  const trim = matte(0x282827, 0.85, 0.14);
  const steel = matte(0x57574e, 0.57, 0.54);
  const olive = matte(0x6c7258, 0.74, 0.23, true);
  const length = wide ? 6.86 : 6.06;
  for (const s of [-1, 1]) {
    const x = s * (wide ? 2.04 : 1.7);
    for (let i = 0; i < 32; i++) {
      const z = (i / 31 - 0.5) * length;
      const end = Math.max(0, Math.abs(z) - length * 0.395);
      box(g, trim, [x, 0.087 + end * 0.71, z], [0.55, 0.148, 0.19], 0, [-Math.sign(z) * (end ? 0.64 : 0), 0, 0]);
    }
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * (wide ? 1.14 : 0.98);
      const cx = x + s * 0.246;
      segment(g, olive, [x, 0.538, z], [cx, 0.538, z], 0.274, 0.25, 14);
      segment(g, steel, [cx, 0.538, z], [cx + s * 0.049, 0.538, z], 0.116, 0.118, 12);
      box(g, olive, [x, 1.27, z], [0.46, 0.493, length * 0.148], 0.027);
    }
    box(g, trim, [x, 1.016, 0], [0.513, 0.11, length]);
    for (const z of [-length * 0.45, length * 0.45]) {
      box(g, trim, [x, 1.11, z], [0.52, 0.466, 0.092], 0.041, [-Math.sign(z) * 0.42, 0, 0]);
    }
  }
}

export function buildBmp(paintColor = 0x6f7b5d, models?: LoadedModels): THREE.Group {
  if (models?.humvee) {
    const built = buildGlbHumvee(models, paintColor);
    if (built) return built;
  }
  const g = new THREE.Group();
  undercarriage(g, false);
  const paint = matte(paintColor, 0.55, 0.35, true);
  const paintD = matte(0x4f5845, 0.6, 0.35, true);
  const dark = matte(0x14171a, 0.7, 0.3);
  const metal = matte(0x363b3d, 0.4, 0.85);
  const tire = matte(0x0f1011, 0.95, 0);

  add(g, rb(2.85, 1.15, 6.1, 0.24, 4), paint, 0, 1.05, 0);
  add(g, rb(2.7, 0.72, 2.6, 0.2, 4), paint, 0, 1.28, 2.35, 0.42, 0, 0);
  add(g, rb(2.55, 0.8, 0.9, 0.18, 4), paint, 0, 1.05, -3.2, -0.35, 0, 0);
  add(g, rb(3.05, 0.3, 6.3, 0.1, 2), paintD, 0, 1.62, -0.1);
  for (const sx of [-1, 1]) {
    add(g, rb(0.36, 0.95, 6.4, 0.12, 3), paintD, sx * 1.55, 0.95, 0);
    add(g, rb(0.2, 0.5, 4.3, 0.08, 2), paintD, sx * 1.42, 1.55, 0.3);
    for (let i = 0; i < 6; i++) {
      const z = -2.45 + i * 0.98;
      add(g, new THREE.CylinderGeometry(0.48, 0.48, 0.34, 18, 1), tire, sx * 1.7, 0.48, z, 0, 0, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.25, 0.25, 0.36, 14, 1), paintD, sx * 1.72, 0.48, z, 0, 0, Math.PI / 2);
    }
  }
  const turret = new THREE.Group();
  turret.name = "turret";
  turret.position.set(0, 1.78, 0.35);
  g.add(turret);
  add(turret, new THREE.CylinderGeometry(0.86, 1.0, 0.5, 20, 1, false), paint, 0, 0.2, 0);
  add(turret, new THREE.SphereGeometry(0.9, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), paint, 0, 0.4, 0).scale.set(1, 0.55, 1.1);
  add(turret, rb(0.38, 0.3, 0.55, 0.08), paintD, 0.42, 0.5, -0.2);

  const barrel = new THREE.Group();
  barrel.name = "barrel";
  barrel.position.set(0, 0.42, 0.85);
  turret.add(barrel);
  add(barrel, new THREE.CylinderGeometry(0.055, 0.07, 3.1, 14, 1), metal, 0, 0, 1.25, Math.PI / 2, 0, 0);
  add(barrel, new THREE.CylinderGeometry(0.09, 0.09, 0.5, 12, 1), metal, 0, 0, 2.8, Math.PI / 2, 0, 0);
  add(barrel, new THREE.CylinderGeometry(0.03, 0.03, 1.0, 10, 1), metal, 0.3, 0, 0.45, Math.PI / 2, 0, 0);
  const muzzle = new THREE.Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 0, 3.15);
  barrel.add(muzzle);

  for (let i = 0; i < 4; i++) {
    add(turret, new THREE.CylinderGeometry(0.07, 0.07, 0.34, 8, 1), dark, -0.5 - i * 0.2, 0.36, -0.4 + i * 0.1, 0.5, 0.4, 0.5);
  }
  add(g, new THREE.CylinderGeometry(0.02, 0.02, 2.6, 8, 1), metal, 0.8, 2.7, -0.4, 0.16, 0, 0.1);
  for (const sx of [-1, 1]) {
    add(g, new THREE.CylinderGeometry(0.14, 0.14, 0.14, 12, 1), matte(0xd9d2b4, 0.3, 0.2), sx * 1.0, 1.5, 3.3, Math.PI / 2, 0, 0);
  }
  contact(g, 6, 10, 0.68);
  return g;
}

export function buildTank(paintColor = 0x5c664a, models?: LoadedModels): THREE.Group {
  if (models?.tank) {
    const built = buildGlbTank(models, paintColor);
    if (built) return built;
  }
  const g = new THREE.Group();
  undercarriage(g, true);
  const paint = matte(paintColor, 0.55, 0.4, true);
  const paintD = matte(0x454d38, 0.62, 0.4, true);
  const era = matte(0x4d5642, 0.66, 0.32, true);
  const dark = matte(0x131516, 0.75, 0.3);
  const metal = matte(0x2e3336, 0.38, 0.85);
  const tire = matte(0x0f1011, 0.95, 0);

  add(g, rb(3.5, 1.0, 6.9, 0.22, 4), paint, 0, 0.95, 0);
  add(g, rb(3.3, 0.6, 2.2, 0.18, 4), paint, 0, 1.02, 3.3, 0.55, 0, 0);
  add(g, rb(3.6, 0.32, 7.1, 0.1, 2), paintD, 0, 1.5, 0.1);
  // Kontakt-5 reactive armor (ERA) bricks on front glacis!
  for (let i = -3; i <= 3; i++) {
    box(g, era, [i * 0.46, 1.28, 3.15], [0.41, 0.16, 0.52], 0.02, [0.55, 0, 0]);
  }
  for (const sx of [-1, 1]) {
    add(g, rb(0.45, 1.0, 7.2, 0.14, 3), paintD, sx * 1.9, 0.9, 0);
    add(g, rb(0.24, 0.55, 5.4, 0.08, 2), paintD, sx * 1.86, 1.62, 0.1);
    // Side ERA skirts
    for (let k = -2; k <= 2; k++) {
      box(g, era, [sx * 2.18, 1.15, k * 1.18], [0.14, 0.55, 1.05], 0.02);
    }
    for (let i = 0; i < 6; i++) {
      const z = -2.85 + i * 1.14;
      add(g, new THREE.CylinderGeometry(0.56, 0.56, 0.4, 20, 1), tire, sx * 2.05, 0.56, z, 0, 0, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.3, 0.3, 0.42, 16, 1), paintD, sx * 2.07, 0.56, z, 0, 0, Math.PI / 2);
    }
  }

  const turret = new THREE.Group();
  turret.name = "turret";
  turret.position.set(0, 1.68, 0.35);
  g.add(turret);
  add(turret, new THREE.CylinderGeometry(1.45, 1.6, 0.55, 22, 1), paint, 0, 0.05, 0);
  add(turret, new THREE.SphereGeometry(1.42, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), paint, 0, 0.2, 0).scale.set(1, 0.55, 1.2);
  // Turret wedge ERA blocks
  for (const s of [-1, 1]) {
    box(turret, era, [s * 0.78, 0.32, 1.22], [0.82, 0.32, 0.42], 0.03, [0.22, s * 0.52, 0]);
  }
  add(turret, rb(0.5, 0.36, 0.7, 0.1), paintD, 0.62, 0.55, -0.3);

  const barrel = new THREE.Group();
  barrel.name = "barrel";
  barrel.position.set(0, 0.36, 1.0);
  turret.add(barrel);
  add(barrel, new THREE.CylinderGeometry(0.09, 0.13, 5.2, 16, 1), metal, 0, 0, 2.2, Math.PI / 2, 0, 0);
  add(barrel, new THREE.CylinderGeometry(0.17, 0.19, 0.9, 16, 1), metal, 0, 0, 1.1, Math.PI / 2, 0, 0); // bore evacuator
  const muzzle = new THREE.Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 0, 4.9);
  barrel.add(muzzle);

  for (let i = 0; i < 5; i++) {
    add(turret, new THREE.CylinderGeometry(0.07, 0.07, 0.32, 8, 1), dark, -0.85 - (i % 2) * 0.18, 0.24, 0.6 - i * 0.2, 0.4, 0.3, 0.4);
  }
  add(turret, new THREE.CylinderGeometry(0.03, 0.03, 1.8, 8), metal, -0.7, 1.4, -0.8, 0.12, 0, -0.08);
  // External fuel drums
  for (const sx of [-1, 1]) {
    add(g, new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16, 1), paintD, sx * 1.55, 1.75, -3.2, Math.PI / 2, 0, 0);
  }
  contact(g, 6, 10, 0.68);
  return g;
}

export function buildTruck(paintColor = 0x626f55): THREE.Group {
  const g = new THREE.Group();
  const paint = matte(paintColor, 0.6, 0.3, true);
  const paintD = matte(0x48513f, 0.68, 0.3, true);
  const canvasM = matte(0x555c44, 0.93, 0.02);
  const dark = matte(0x141618, 0.8, 0.2);
  const metal = matte(0x34393c, 0.45, 0.8);
  const tire = matte(0x0f1011, 0.95, 0);

  add(g, rb(0.95, 0.22, 7.0, 0.06, 2), dark, 0, 0.86, 0);
  add(g, rb(2.35, 1.75, 2.1, 0.24, 4), paint, 0, 1.72, 2.35);
  add(g, rb(2.2, 0.62, 1.1, 0.2, 3), paint, 0, 1.55, 3.55, 0.16, 0, 0);
  add(g, rb(2.0, 0.72, 0.12, 0.06), glassMat(), 0, 2.12, 3.38, -0.12, 0, 0, false);
  for (const sx of [-1, 1]) {
    add(g, rb(0.1, 0.64, 1.0, 0.05), glassMat(), sx * 1.16, 2.05, 2.7, 0, 0, 0, false);
    add(g, rb(0.1, 0.5, 0.22, 0.03, 2), dark, sx * 1.2, 1.5, 2.95);
    add(g, new THREE.CylinderGeometry(0.2, 0.2, 0.2, 14, 1), matte(0xd8d2b8, 0.3, 0.2), sx * 0.8, 1.62, 4.05, Math.PI / 2, 0, 0);
    add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6), metal, sx * 1.2, 2.2, 3.05);
  }
  add(g, rb(2.35, 0.2, 0.28, 0.07), metal, 0, 0.98, 4.3);
  for (let i = 0; i < 5; i++) add(g, rb(2.2, 0.07, 0.05, 0.02, 2), dark, 0, 1.1 + i * 0.1, 4.45);
  add(g, rb(2.5, 0.28, 4.5, 0.07, 2), paintD, 0, 1.24, -1.6);
  for (const sx of [-1, 1]) add(g, rb(0.12, 0.66, 4.5, 0.05, 2), paintD, sx * 1.21, 1.62, -1.6);
  add(g, rb(2.45, 0.66, 0.12, 0.05, 2), paintD, 0, 1.62, -3.82);
  add(g, rb(2.5, 1.57, 4.3, 0.3, 4), canvasM, 0, 2.16, -1.65);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -3.66 + i * 0.8;
      box(g, paintD, [side * 1.245, 2.1, z], [0.028, 1.38, 0.046]);
    }
    box(g, dark, [side * 1.5, 2.26, 3.1], [0.15, 0.32, 0.08], 0.032);
    box(g, matte(0x8f3932), [side * 1.1, 1.13, -3.85], [0.21, 0.14, 0.07]);
  }
  for (const z of [2.85, -1.6, -3.0]) {
    for (const sx of [-1, 1]) wheel(g, sx * 1.15, 0.55, z, 0.55, 0.36, tire, paintD);
  }
  wheel(g, 0, 1.35, -0.4, 0.5, 0.3, tire, metal);
  contact(g, 6, 10, 0.68);
  return g;
}

/** Build a blackened destroyed armor hulk (for forest road ambush & battlefield ruins) */
const WRECK_SOOT = new THREE.MeshStandardMaterial({ color: 0x1b1917, roughness: 0.96, metalness: 0.14 });
const WRECK_RUST = new THREE.MeshStandardMaterial({ color: 0x4c2f1d, roughness: 0.92, metalness: 0.24 });

export function buildWreck(kind: "tank" | "bmp" | "truck", blownTurret = true, models?: LoadedModels): THREE.Group {
  const g =
    kind === "tank"
      ? buildTank(0x282624, models)
      : kind === "bmp"
        ? buildBmp(0x2c2926, models)
        : buildTruck(0x2f2b27);
  let idx = 0;
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && o.castShadow) {
      o.material = idx++ % 3 === 0 ? WRECK_RUST : WRECK_SOOT;
    }
  });
  if (blownTurret) {
    const t = g.getObjectByName("turret");
    if (t) {
      t.position.set(2.4, 0.35, 3.8);
      t.rotation.set(0.45, 1.2, 2.75);
    }
  }
  return g;
}

/** Active moving & fighting armored combat unit */
export interface CombatVehicle {
  group: THREE.Group;
  turret?: THREE.Object3D;
  barrel?: THREE.Object3D;
  muzzle?: THREE.Object3D;
  kind: "tank" | "bmp" | "truck";
  faction: "ru" | "ua";
  waypoints: THREE.Vector3[];
  wpIndex: number;
  speed: number;
  yaw: number;
  turretYaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  recoil: number;
  smokeTimer: number;
  poppedTurret?: { obj: THREE.Object3D; vel: THREE.Vector3; ang: THREE.Vector3; landed: boolean };
  flashSprite?: THREE.Sprite;
  flashT: number;
  radius: number;
}

/** Build authentic CC-BY-4.0 main battle tank from public/models/tank.glb (Haider Al_Asady) with rotating turret + cannon */
function buildGlbTank(models: LoadedModels, tint: number): THREE.Group | null {
  if (!models.tank) return null;
  const root = new THREE.Group();
  const src = cloneGltfScene(models.tank);
  // Binary inspection proved tank.glb world bounds: X[-215..215], Y[-0.3..424], Z[-506..507] (cannon +Z!)
  const sc = 0.0086; // ~3.7m wide x 8.7m full length
  const hullGroup = new THREE.Group();
  const turretPivot = new THREE.Group();
  turretPivot.name = "turret";
  turretPivot.position.set(0, 1.55, -0.55); // turret ring center in scaled world meters
  const barrelPivot = new THREE.Group();
  barrelPivot.name = "barrel";
  turretPivot.add(barrelPivot);

  const tintColor = new THREE.Color(tint);
  const meshes: THREE.Mesh[] = [];
  src.updateMatrixWorld(true);
  src.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });

  for (const m of meshes) {
    const cloned = m.clone();
    // Preserve world transform relative to src root, scaled cleanly
    m.updateWorldMatrix(true, false);
    cloned.matrixAutoUpdate = true;
    cloned.applyMatrix4(m.matrixWorld);
    cloned.position.multiplyScalar(sc);
    cloned.scale.multiplyScalar(sc);
    if (cloned.material instanceof THREE.MeshStandardMaterial) {
      const mat = cloned.material.clone();
      mat.color.lerp(tintColor, 0.34);
      mat.roughness = Math.min(0.95, Math.max(0.42, mat.roughness));
      cloned.material = mat;
    }
    const mn = (cloned.material instanceof THREE.Material ? cloned.material.name : "") || m.name;
    const isCannon = /Cannon/i.test(mn);
    const isTurret = /Turret|Gear_24/i.test(mn);
    cloned.castShadow = !/Tracks|Wheels|Glass/i.test(mn);
    cloned.receiveShadow = true;

    if (isCannon) {
      // Shift into barrelPivot inside turretPivot so recoil slides along -Z cleanly
      cloned.position.sub(turretPivot.position);
      barrelPivot.add(cloned);
    } else if (isTurret) {
      cloned.position.sub(turretPivot.position);
      turretPivot.add(cloned);
    } else {
      hullGroup.add(cloned);
    }
  }

  // Barrel muzzle tip in turret space (cannon max Z is 507.3 * 0.0086 = 4.36m -> minus turretPivot.z)
  const muzzle = new THREE.Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 1.73 - turretPivot.position.y, 4.45 - turretPivot.position.z);
  barrelPivot.add(muzzle);

  root.add(hullGroup);
  root.add(turretPivot);
  contact(root, 4.8, 8.8, 0.72);
  return root;
}

/** Build authentic CC-BY-4.0 armored tactical Humvee from public/models/humvee.glb (SIpriv) with roof gun turret */
function buildGlbHumvee(models: LoadedModels, tint: number): THREE.Group | null {
  if (!models.humvee) return null;
  const root = new THREE.Group();
  const src = cloneGltfScene(models.humvee);
  const tintColor = new THREE.Color(tint);
  src.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material instanceof THREE.MeshStandardMaterial) {
        const mat = o.material.clone();
        mat.color.lerp(tintColor, 0.25);
        mat.roughness = Math.min(0.92, Math.max(0.42, mat.roughness));
        o.material = mat;
      }
    }
  });
  // Exact scale matching M1151 footprint (2.31m wide x 4.93m long)
  src.scale.set(2.31 / 6.862, 0.385, 4.93 / 12.815);
  src.rotation.y = Math.PI; // face forward +Z
  src.updateMatrixWorld(true);
  const box3 = new THREE.Box3().setFromObject(src);
  const center = box3.getCenter(new THREE.Vector3());
  src.position.set(-center.x, -box3.min.y, -center.z);
  root.add(src);

  // Add roof gunner turret ring + heavy machine gun (.50 cal / Kord silhouette)
  const turret = new THREE.Group();
  turret.name = "turret";
  turret.position.set(0, 2.02, -0.05);
  const ringMat = matte(tint, 0.65, 0.3, true);
  const gunMat = matte(0x1f2220, 0.45, 0.72);
  add(turret, new THREE.CylinderGeometry(0.42, 0.46, 0.16, 12), ringMat, 0, 0.08, 0, 0, 0, 0, false);
  add(turret, rb(0.66, 0.34, 0.07, 0.02, 1), ringMat, 0, 0.28, 0.38, -0.15, 0, 0, false);
  const barrel = new THREE.Group();
  barrel.name = "barrel";
  add(barrel, rb(0.14, 0.14, 0.56, 0.02, 1), gunMat, 0, 0.34, 0.32, 0, 0, 0, false);
  add(barrel, new THREE.CylinderGeometry(0.028, 0.036, 1.05, 8), gunMat, 0, 0.34, 0.92, Math.PI / 2, 0, 0, false);
  const muzzle = new THREE.Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 0.34, 1.48);
  barrel.add(muzzle);
  turret.add(barrel);
  root.add(turret);
  contact(root, 3.2, 5.8, 0.68);
  return root;
}

export function createCombatVehicle(
  kind: "tank" | "bmp" | "truck",
  faction: "ru" | "ua",
  waypoints: THREE.Vector3[],
  speed: number,
  models?: LoadedModels,
): CombatVehicle {
  const color =
    faction === "ru"
      ? kind === "tank"
        ? 0x4b583d
        : 0x525f43
      : kind === "tank"
        ? 0x6b684b
        : 0x767050;
  const group =
    (kind === "tank" && models ? buildGlbTank(models, color) : null) ||
    (kind === "bmp" && models ? buildGlbHumvee(models, color) : null) ||
    (kind === "tank" ? buildTank(color) : kind === "bmp" ? buildBmp(color) : buildTruck(color));

  // Crisp faction ID stripe/tape (white for RU, yellow-amber for UA)
  const bandMat = new THREE.MeshStandardMaterial({ color: faction === "ru" ? 0xeae6d4 : 0xe2b638, roughness: 0.78 });
  box(group, bandMat, [0, kind === "truck" ? 2.15 : kind === "bmp" ? 1.55 : 1.32, kind === "truck" ? 3.44 : kind === "bmp" ? 1.8 : 2.9], [0.85, 0.16, 0.14], 0.01);

  const turret = group.getObjectByName("turret");
  const barrel = group.getObjectByName("barrel");
  const muzzle = group.getObjectByName("muzzle");
  let flashSprite: THREE.Sprite | undefined;
  if (muzzle) {
    flashSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getTextures().flash,
        color: 0xffd188,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
      }),
    );
    flashSprite.scale.setScalar(kind === "tank" ? 5.2 : 2.2);
    flashSprite.visible = false;
    muzzle.add(flashSprite);
  }

  group.position.copy(waypoints[0]);
  const next = waypoints[1] ?? waypoints[0];
  const yaw = Math.atan2(next.x - waypoints[0].x, next.z - waypoints[0].z);
  group.rotation.y = yaw;

  return {
    group,
    turret,
    barrel,
    muzzle,
    kind,
    faction,
    waypoints,
    wpIndex: 1 % waypoints.length,
    speed,
    yaw,
    turretYaw: 0,
    hp: kind === "tank" ? 260 : kind === "bmp" ? 160 : 90,
    maxHp: kind === "tank" ? 260 : kind === "bmp" ? 160 : 90,
    alive: true,
    fireCooldown: 2 + Math.random() * 3,
    recoil: 0,
    smokeTimer: 0,
    flashSprite,
    flashT: 0,
    radius: kind === "tank" ? 3.4 : 2.6,
  };
}
