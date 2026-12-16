import * as THREE from "three";
import { cloneGltfScene, type LoadedModels } from "./assets3d";
import { box, contact, joint, oval, piece, segment, skin, sleeve, type Vec } from "./forms";
import { cloneTex, getTextures } from "./textures";

export type Side = "ru" | "ua";
export type HitRegion = "head" | "torso" | "legs" | "blast";

interface Leg {
  thigh: THREE.Group;
  lower: THREE.Group;
  foot: THREE.Group;
}
interface ArmRig {
  upper: THREE.Group;
  fore: THREE.Group;
}

export interface Rig {
  group: THREE.Group;
  close: THREE.Group;
  distant: THREE.Group;
  hips: THREE.Group;
  upper: THREE.Group;
  arms: THREE.Group;
  head: THREE.Group;
  left: Leg;
  right: Leg;
  leftArm: ArmRig;
  rightArm: ArmRig;
  carried: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Sprite;
  hasRpg: boolean;
  seed: number;
  side: Side;
  isGlb?: boolean;
  hipRestY?: number;
  upperRestY?: number;
}

export interface RagdollState {
  active: boolean;
  time: number;
  region: HitRegion;
  hitDir: THREE.Vector3;
  // Center of mass (hips) kinematics
  hipPos: THREE.Vector3;
  hipVel: THREE.Vector3;
  hipYTarget: number;
  hipRot: THREE.Vector3;
  hipAngVel: THREE.Vector3;
  // Independent limb angles & angular velocities (local Euler x, y, z)
  upperRot: THREE.Vector3;
  upperAng: THREE.Vector3;
  headRot: THREE.Vector3;
  headAng: THREE.Vector3;
  lThigh: THREE.Vector3;
  lThighAng: THREE.Vector3;
  lShin: number;
  lShinAng: number;
  rThigh: THREE.Vector3;
  rThighAng: THREE.Vector3;
  rShin: number;
  rShinAng: number;
  armsRot: THREE.Vector3;
  armsAng: THREE.Vector3;
  lArm: THREE.Vector3;
  lArmAng: THREE.Vector3;
  rArm: THREE.Vector3;
  rArmAng: THREE.Vector3;
  // Dropped weapon physics in world space
  weaponDropped: boolean;
  weaponObj?: THREE.Object3D;
  weaponPos: THREE.Vector3;
  weaponVel: THREE.Vector3;
  weaponRot: THREE.Vector3;
  weaponAng: THREE.Vector3;
  settled: boolean;
  // Ground blood decal spawn trigger
  bloodSpawned: boolean;
}

function buildCarryRifle(parent: THREE.Group, gunMat: THREE.Material, polyMat: THREE.Material, magMat: THREE.Material, edgeMat: THREE.Material) {
  const w = joint(parent, [0.095, -0.06, -0.34], "carried");
  w.rotation.y = 0.08;
  // Receiver & dust cover
  box(w, gunMat, [0, 0, 0], [0.045, 0.062, 0.3], 0.008);
  box(w, edgeMat, [0, 0.036, 0.01], [0.036, 0.018, 0.24], 0.005);
  // Polymer folding stock
  box(w, polyMat, [0, -0.016, 0.25], [0.038, 0.078, 0.23], 0.008, [-0.08, 0, 0]);
  // Handguard & gas tube
  box(w, polyMat, [0, 0.002, -0.22], [0.044, 0.056, 0.17], 0.008);
  // Barrel & AK-74M muzzle brake
  segment(w, gunMat, [0, 0.006, -0.29], [0, 0.006, -0.58], 0.012, 0.011, 10);
  segment(w, edgeMat, [0, 0.006, -0.54], [0, 0.006, -0.61], 0.016, 0.015, 10);
  // Front sight tower
  box(w, gunMat, [0, 0.032, -0.52], [0.018, 0.055, 0.02], 0.003);
  // Collimator red-dot optic
  box(w, edgeMat, [0, 0.064, 0.02], [0.038, 0.044, 0.072], 0.004);
  // Curved bakelite/plum magazine & pistol grip
  box(w, magMat, [0, -0.108, -0.06], [0.032, 0.185, 0.068], 0.008, [0.28, 0, 0]);
  box(w, polyMat, [0, -0.082, 0.105], [0.03, 0.1, 0.046], 0.006, [-0.24, 0, 0]);
  const muzzle = joint(w, [0, 0.006, -0.64], "muzzle");
  return { carried: w, muzzle };
}

function buildCarryRpg(parent: THREE.Group, oliveMat: THREE.Material, woodMat: THREE.Material, gunMat: THREE.Material, copperMat: THREE.Material) {
  const w = joint(parent, [0.16, 0.09, -0.12], "carried");
  w.rotation.y = 0.04;
  // Launch tube + venturi bell
  segment(w, oliveMat, [0, 0, 0.48], [0, 0, -0.44], 0.032, 0.028, 12);
  segment(w, gunMat, [0, 0, 0.42], [0, 0, 0.56], 0.03, 0.048, 12);
  segment(w, woodMat, [0, 0, -0.08], [0, 0, 0.24], 0.04, 0.04, 12);
  // Grips & PGO-7 scope
  box(w, woodMat, [0, -0.08, -0.24], [0.03, 0.11, 0.045], 0.006);
  box(w, gunMat, [-0.048, 0.058, -0.06], [0.035, 0.04, 0.12], 0.005);
  // PG-7V warhead sticking forward
  segment(w, oliveMat, [0, 0, -0.44], [0, 0, -0.62], 0.025, 0.054, 12);
  segment(w, copperMat, [0, 0, -0.62], [0, 0, -0.78], 0.054, 0.012, 12);
  const muzzle = joint(w, [0, 0, -0.84], "muzzle");
  return { carried: w, muzzle };
}

function makeTemplate(side: Side, withRpg: boolean) {
  const t = getTextures();
  const olive = side === "ru";
  const fabric = (color: number, roughness = 0.93) => new THREE.MeshStandardMaterial({ color, roughness, map: t.fabric });
  const pattern = new THREE.MeshStandardMaterial({ map: cloneTex(olive ? t.camoRu : t.camoUa, 1.6, 1.2), roughness: 0.93 });
  const pack = fabric(olive ? 0x565a42 : 0x7b6d52);
  const strap = fabric(olive ? 0x7c7b62 : 0xa09172);
  const trim = fabric(olive ? 0x35372b : 0x4b4232);
  // High-contrast faction ID tape (white/silver for RU, bright yellow/amber for UA)
  const band = new THREE.MeshStandardMaterial({ color: olive ? 0xebe6d2 : 0xdcb43c, roughness: 0.85 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.78, metalness: 0.12 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.42, metalness: 0.78 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x525a5e, roughness: 0.36, metalness: 0.84 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4324, roughness: 0.68 });
  const magMat = new THREE.MeshStandardMaterial({ color: 0x4d2a1b, roughness: 0.55 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0x8e5d32, roughness: 0.38, metalness: 0.82 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x1e2b33, roughness: 0.12, metalness: 0.75 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb69172, roughness: 0.82 });

  const root = new THREE.Group();
  const hips = joint(root, [0, 0.92, 0], "hips");
  const upper = joint(hips, [0, 0.04, 0], "upper");

  // Legs (thigh -> knee/shin -> boot)
  for (const sign of [-1, 1]) {
    const thigh = joint(hips, [sign * 0.098, 0, 0], `thigh${sign}`);
    piece(
      thigh,
      pattern,
      skin(
        [
          [-0.454, 0.075, 0.088],
          [-0.425, 0.09, 0.095],
          [-0.38, 0.088, 0.096],
          [-0.34, 0.098, 0.112],
          [-0.25, 0.102, 0.118],
          [-0.17, 0.105, 0.126],
          [-0.08, 0.108, 0.132],
          [0.038, 0.102, 0.102],
        ],
        14,
        0.08,
      ),
      [0, 0, 0],
    );
    // Cargo thigh pocket & kneepad
    box(thigh, pack, [sign * 0.104, -0.17, -0.004], [0.026, 0.145, 0.13], 0.01);
    oval(thigh, trim, [0, -0.405, -0.064], [0.082, 0.096, 0.058]);
    oval(thigh, rubber, [0, -0.412, -0.105], [0.056, 0.068, 0.024]);
    // White/yellow leg ID tape
    segment(thigh, band, [0, -0.31, 0], [0, -0.265, 0], 0.104, 0.104, 14);

    const lower = joint(thigh, [0, -0.43, 0], `shin${sign}`);
    piece(
      lower,
      pattern,
      skin(
        [
          [-0.356, 0.06, 0.068],
          [-0.32, 0.085, 0.086],
          [-0.26, 0.08, 0.084],
          [-0.19, 0.088, 0.096],
          [-0.12, 0.09, 0.1],
          [-0.05, 0.095, 0.096],
          [0, 0.076, 0.076],
        ],
        13,
        0.08,
      ),
      [0, 0, 0],
    );
    segment(lower, trim, [0, -0.448, 0], [0, -0.31, 0], 0.066, 0.072, 12);
    for (let i = 0; i < 3; i++) box(lower, rubber, [0, -0.322 - i * 0.028, -0.074], [0.105, 0.011, 0.02]);

    const foot = joint(lower, [0, -0.43, 0], `boot${sign}`);
    piece(
      foot,
      rubber,
      skin(
        [
          [-0.08, 0.08, 0.15, 0, -0.052],
          [-0.045, 0.078, 0.152, 0, -0.052],
          [0.004, 0.074, 0.148, 0, -0.049],
          [0.042, 0.072, 0.128, 0, -0.032],
          [0.068, 0.066, 0.084],
          [0.125, 0.066, 0.076],
        ],
        14,
      ),
      [0, 0, 0],
    );
    oval(foot, trim, [0, -0.041, -0.069], [0.078, 0.037, 0.128]);
  }

  // Pelvis / Warbelt / Dumppouch
  oval(hips, pattern, [0, 0, 0], [0.215, 0.158, 0.155]);
  segment(hips, trim, [0, 0.05, 0], [0, 0.135, 0], 0.214, 0.205, 16).scale.z = 0.78;
  box(hips, pack, [0, 0.012, 0.15], [0.26, 0.14, 0.088], 0.032);
  for (const x of [-0.195, 0.195]) box(hips, pack, [x, 0.056, 0.02], [0.082, 0.145, 0.124], 0.028);

  // Torso / 6B45 plate carrier
  piece(
    upper,
    pattern,
    skin(
      [
        [0.0, 0.192, 0.148],
        [0.08, 0.204, 0.162],
        [0.16, 0.198, 0.154],
        [0.34, 0.236, 0.168],
        [0.48, 0.246, 0.17],
        [0.54, 0.22, 0.148],
        [0.6, 0.104, 0.09],
      ],
      18,
      0.04,
    ),
    [0, 0, 0],
  );
  // Plate carrier front & rear armor plates
  box(upper, pack, [0, 0.31, 0], [0.435, 0.41, 0.345], 0.068);
  box(upper, trim, [0, 0.31, -0.152], [0.34, 0.34, 0.068], 0.028);
  // Neck / collar & balaclava
  segment(upper, pattern, [0, 0.51, 0], [0, 0.59, 0], 0.15, 0.12, 14);
  segment(upper, trim, [0, 0.56, 0], [0, 0.67, 0], 0.094, 0.082, 14);

  // Tactical assault backpack + IFAK + radio whip antenna
  const bag = joint(upper, [0, 0.31, 0.2], "bag");
  box(bag, trim, [0, 0.028, 0], [0.385, 0.455, 0.17], 0.065);
  box(bag, pattern, [0, 0.017, 0.046], [0.37, 0.44, 0.195], 0.072);
  box(bag, pack, [0, -0.056, 0.146], [0.318, 0.24, 0.09], 0.032);
  for (let i = 0; i < 4; i++) {
    box(bag, strap, [0, 0.028 - i * 0.052, 0.192], [0.29, 0.023, 0.008]);
  }
  if (withRpg) {
    // Spare PG-7V rockets strapped to backpack!
    for (const rx of [-0.09, 0.09]) {
      segment(bag, olive ? pack : woodMat, [rx, -0.05, 0.22], [rx, 0.36, 0.22], 0.036, 0.036, 12);
      segment(bag, copperMat, [rx, 0.36, 0.22], [rx, 0.52, 0.22], 0.046, 0.012, 12);
    }
  }
  box(bag, trim, [0, 0.155, 0.14], [0.16, 0.058, 0.015], 0.005);
  box(bag, band, [0, 0.155, 0.15], [0.095, 0.03, 0.005]);
  // Radio unit + tall whip antenna
  box(bag, rubber, [0.154, 0.17, -0.015], [0.066, 0.178, 0.066], 0.014);
  segment(bag, rubber, [0.152, 0.21, -0.015], [0.23, 0.58, 0], 0.006, 0.004, 7);

  // Chest magazine pouches + shoulder pads + red tourniquet detail
  for (const x of [-0.125, 0, 0.125]) {
    box(upper, pack, [x, 0.215, -0.198], [0.112, 0.175, 0.078], 0.018);
    box(upper, strap, [x, 0.275, -0.222], [0.11, 0.05, 0.04], 0.009);
  }
  box(upper, new THREE.MeshStandardMaterial({ color: 0x8e2420, roughness: 0.72 }), [0.165, 0.36, -0.18], [0.042, 0.11, 0.038], 0.008); // tourniquet!
  for (const sign of [-1, 1]) {
    segment(upper, strap, [sign * 0.11, 0.17, -0.175], [sign * 0.16, 0.51, -0.135], 0.02);
    box(upper, pack, [sign * 0.166, 0.505, 0.01], [0.068, 0.068, 0.315], 0.028, [0, 0, sign * 0.1]);
  }

  // Head with balaclava, realistic skin strip, tactical goggles & 6B47 high-cut helmet!
  const head = joint(upper, [0, 0.71, -0.032], "head");
  piece(
    head,
    trim,
    skin(
      [
        [-0.145, 0.056, 0.07, 0, -0.022],
        [-0.12, 0.078, 0.092, 0, -0.018],
        [-0.075, 0.098, 0.118, 0, -0.012],
        [0.018, 0.11, 0.124],
        [0.088, 0.098, 0.116],
        [0.138, 0.068, 0.082],
        [0.165, 0, 0],
      ],
      18,
    ),
    [0, 0, 0],
  );
  // Subtle exposed eye bridge behind ballistic goggles
  oval(head, skinMat, [0, 0.002, -0.092], [0.096, 0.034, 0.046]);
  for (const sign of [-1, 1]) {
    oval(head, visor, [sign * 0.048, -0.004, -0.128], [0.052, 0.038, 0.021], [0, -sign * 0.34, 0]);
    oval(head, rubber, [sign * 0.12, -0.02, 0.01], [0.028, 0.064, 0.056]);
    oval(head, pack, [sign * 0.136, -0.02, 0.01], [0.019, 0.052, 0.046]);
    segment(head, trim, [sign * 0.116, -0.048, 0], [sign * 0.08, -0.115, -0.072], 0.009);
  }
  segment(head, rubber, [0.133, -0.046, 0], [0.05, -0.087, -0.139], 0.006); // headset boom mic
  piece(
    head,
    pattern,
    skin(
      [
        [0.018, 0.15, 0.162],
        [0.045, 0.146, 0.162],
        [0.105, 0.138, 0.15],
        [0.148, 0.112, 0.118],
        [0.166, 0.088, 0.084],
        [0.18, 0.046, 0.044],
        [0.184, 0, 0],
      ],
      22,
      0.015,
    ),
    [0, 0, 0],
  );
  segment(head, trim, [0, 0.012, 0], [0, 0.032, 0], 0.148, 0.15, 20).scale.z = 1.12;
  // NVG shroud mount + side ARC rails + helmet ID band
  box(head, rubber, [0, 0.095, -0.152], [0.052, 0.074, 0.034], 0.012, [0.36, 0, 0]);
  box(head, strap, [0, 0.068, 0.152], [0.13, 0.056, 0.026], 0.008);
  for (const sign of [-1, 1]) box(head, trim, [sign * 0.138, 0.072, 0.02], [0.02, 0.032, 0.13], 0.009, [0.04, 0, sign * 0.2]);

  // Articulated Arms (upper -> forearm) so ragdoll splays arms naturally!
  const arms = joint(upper, [0, 0.45, 0], "arms");
  const makeArm = (sign: number) => {
    const sh = joint(arms, [sign * 0.23, 0, 0], `arm${sign}`);
    const elbow: Vec = sign > 0 ? [0.055, -0.224, -0.118] : [0, -0.235, -0.184];
    oval(sh, pattern, [0, 0, 0], [0.102, 0.106, 0.128]);
    sleeve(sh, pattern, [0, 0, 0], elbow, 0.095, 14);
    // High-contrast faction armband!
    const mid = new THREE.Vector3(...elbow).multiplyScalar(0.5);
    segment(sh, band, mid.clone().add(new THREE.Vector3(0, 0.035, 0)).toArray() as Vec, mid.clone().add(new THREE.Vector3(0, -0.035, 0)).toArray() as Vec, 0.1, 0.098, 14);
    const fore = joint(sh, elbow, `fore${sign}`);
    const wristLocal: Vec = sign > 0 ? [-0.151, 0.113, -0.222] : [0.266, 0.129, -0.344];
    oval(fore, pattern, [0, 0, 0], [0.082, 0.09, 0.094]);
    sleeve(fore, pattern, [0, 0, 0], wristLocal, 0.082, 12);
    oval(fore, rubber, wristLocal, [0.056, 0.06, 0.076]);
  };
  makeArm(-1);
  makeArm(1);

  const wpn = withRpg
    ? buildCarryRpg(arms, pack, woodMat, gunMat, copperMat)
    : buildCarryRifle(arms, gunMat, rubber, magMat, edgeMat);

  // Muzzle flash sprite on every soldier!
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: t.flash,
      color: 0xffd194,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  flash.scale.setScalar(withRpg ? 1.15 : 0.62);
  flash.visible = false;
  wpn.muzzle.add(flash);

  contact(root, 1.16, 1.19, 0.68);
  return root;
}

function distantTemplate(side: Side) {
  const body = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: side === "ru" ? 0x454d3e : 0x77664e, roughness: 0.94 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x242621, roughness: 0.8 });
  const band = new THREE.MeshStandardMaterial({ color: side === "ru" ? 0xe6e1cc : 0xdcb43c, roughness: 0.85 });
  oval(body, cloth, [0, 1.21, -0.03], [0.26, 0.42, 0.21], undefined, 8);
  oval(body, cloth, [0, 1.66, -0.107], [0.154, 0.186, 0.161], undefined, 8);
  box(body, dark, [0, 1.275, 0.166], [0.37, 0.48, 0.211]);
  box(body, band, [0, 1.4, 0.28], [0.14, 0.08, 0.03]);
  for (const s of [-1, 1]) {
    segment(body, cloth, [0.116 * s, 0.18, 0], [0.108 * s, 1, 0], 0.078, 0.112, 7);
    box(body, dark, [0.116 * s, 0.14, -0.052], [0.158, 0.21, 0.266]);
    segment(body, cloth, [0.212 * s, 1.45, -0.01], [0.18 * s, 1.22, -0.29], 0.096, 0.072, 7);
    segment(body, cloth, [0.18 * s, 1.22, -0.29], [0.046, 1.31, -0.51], 0.07, 0.063, 7);
  }
  box(body, dark, [0.055, 1.34, -0.48], [0.092, 0.104, 0.76]);
  return body;
}

const templates: Record<string, THREE.Group> = {};
const silhouettes: Partial<Record<Side, THREE.Group>> = {};

function buildGlbSoldier(side: Side, seed: number, withRpg: boolean, models: LoadedModels): Rig | null {
  if (!models.armyman) return null;
  const group = new THREE.Group();
  const close = new THREE.Group();
  const src = cloneGltfScene(models.armyman);
  const olive = side === "ru";
  const tint = new THREE.Color(olive ? 0x8ea078 : 0xc0aa78);

  src.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false; // huge FPS boost with zero floating thanks to contact decal!
      o.receiveShadow = true;
      if (o.material instanceof THREE.MeshStandardMaterial) {
        const m = o.material.clone();
        m.color.multiply(tint);
        m.roughness = 0.85;
        m.metalness = 0.05;
        o.material = m;
      }
    }
  });
  close.add(src);
  contact(close, 1.15, 1.18, 0.68);

  const find = (name: string) => src.getObjectByName(name) as THREE.Group | undefined;
  const hips = find("body") ?? new THREE.Group();
  const spine = find("spine") ?? hips;
  const upper = find("upper") ?? spine;
  const head = find("head") ?? new THREE.Group();
  const lThigh = find("Leftleg") ?? new THREE.Group();
  const lShin = find("Leftknee") ?? new THREE.Group();
  const lFoot = find("Leftankle") ?? new THREE.Group();
  const rThigh = find("Rightleg") ?? new THREE.Group();
  const rShin = find("Rightknee") ?? new THREE.Group();
  const rFoot = find("Rightankle") ?? new THREE.Group();
  const lArm = find("Leftarm") ?? new THREE.Group();
  const lFore = find("Leftforearm") ?? new THREE.Group();
  const rArm = find("Rightarm") ?? new THREE.Group();
  const rFore = find("Rightforearm") ?? new THREE.Group();

  // Attach crisp faction ID tape armbands (white for RU, yellow-amber for UA)
  const bandMat = new THREE.MeshStandardMaterial({ color: olive ? 0xede8d4 : 0xe4b838, roughness: 0.8 });
  segment(lArm, bandMat, [0, -0.09, 0], [0, -0.14, 0], 0.068, 0.068, 10);
  segment(rArm, bandMat, [0, -0.09, 0], [0, -0.14, 0], 0.068, 0.068, 10);

  // Mount authentic AK-74M or RPG-7V rig cleanly at shoulder/chest aiming level (-Z forward!)
  const arms = joint(upper, [0, 1.36, -0.18], "arms");
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.42, metalness: 0.78 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x525a5e, roughness: 0.36, metalness: 0.84 });
  const polyMat = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.78, metalness: 0.12 });
  const magMat = new THREE.MeshStandardMaterial({ color: 0x4d2a1b, roughness: 0.55 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4324, roughness: 0.68 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0x8e5d32, roughness: 0.38, metalness: 0.82 });
  const oliveMat = new THREE.MeshStandardMaterial({ color: 0x565a42, roughness: 0.85 });
  const wpn = withRpg
    ? buildCarryRpg(arms, oliveMat, woodMat, gunMat, copperMat)
    : buildCarryRifle(arms, gunMat, polyMat, magMat, edgeMat);

  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getTextures().flash,
      color: 0xffd084,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  flash.scale.setScalar(withRpg ? 1.15 : 0.64);
  flash.visible = false;
  wpn.muzzle.add(flash);

  // Distant low-poly silhouette swaps in cleanly at 42m for silky 60 FPS!
  const distant = (silhouettes[side] ??= distantTemplate(side)).clone(true);
  distant.visible = false;
  group.add(close, distant);

  const build = 1 + Math.sin(seed * 3.73) * 0.055;
  group.scale.set(build, 0.985 + Math.sin(seed * 1.3) * 0.032, build);

  return {
    group,
    close,
    distant,
    hips,
    upper,
    arms,
    head,
    left: { thigh: lThigh, lower: lShin, foot: lFoot },
    right: { thigh: rThigh, lower: rShin, foot: rFoot },
    leftArm: { upper: lArm, fore: lFore },
    rightArm: { upper: rArm, fore: rFore },
    carried: wpn.carried,
    muzzle: wpn.muzzle,
    flash,
    hasRpg: withRpg,
    seed,
    side,
    isGlb: true,
    hipRestY: hips.position.y,
    upperRestY: upper.position.y,
  };
}

export function buildSoldier(side: Side, seed: number, withRpg = false, models?: LoadedModels): Rig {
  if (models?.armyman) {
    const glb = buildGlbSoldier(side, seed, withRpg, models);
    if (glb) return glb;
  }
  const key = `${side}:${withRpg ? "rpg" : "ak"}`;
  const group = new THREE.Group();
  const close = (templates[key] ??= makeTemplate(side, withRpg)).clone(true);
  const distant = (silhouettes[side] ??= distantTemplate(side)).clone(true);
  distant.visible = false;
  group.add(close, distant);

  const part = (name: string) => close.getObjectByName(name) as THREE.Group;
  const leg = (n: number): Leg => ({ thigh: part(`thigh${n}`), lower: part(`shin${n}`), foot: part(`boot${n}`) });
  const armPart = (n: number): ArmRig => ({ upper: part(`arm${n}`), fore: part(`fore${n}`) });
  const muzzle = close.getObjectByName("muzzle")!;
  // Clone sprite material so flashing one soldier doesn't flash everyone!
  const flash = muzzle.children.find((c) => c instanceof THREE.Sprite) as THREE.Sprite;
  flash.material = flash.material.clone();
  flash.visible = false;

  const build = 1 + Math.sin(seed * 3.73) * 0.062;
  group.scale.set(build, 0.992 + Math.sin(seed * 1.3) * 0.032, build);
  const bag = close.getObjectByName("bag");
  if (bag) bag.scale.setScalar(0.84 + (seed % 4) * 0.07);

  return {
    group,
    close,
    distant,
    hips: part("hips"),
    upper: part("upper"),
    head: part("head"),
    arms: part("arms"),
    left: leg(-1),
    right: leg(1),
    leftArm: armPart(-1),
    rightArm: armPart(1),
    carried: part("carried"),
    muzzle,
    flash,
    hasRpg: withRpg,
    seed,
    side,
  };
}

function placeLeg(leg: Leg, side: number, phase: number, moving: number, crouch: number, height: number) {
  const swing = Math.sin(phase);
  const lift = Math.max(0, Math.cos(phase));
  const forward = moving * swing * 0.296 + side * 0.083 * (1 - moving) - 0.053 * crouch;
  const drop = height - 0.115 - moving * lift * (0.125 + 0.048 * moving);
  const bend = Math.acos(Math.min(1, Math.hypot(drop, forward) / 0.86));
  const tilt = Math.atan2(forward, drop);
  leg.thigh.rotation.set(tilt + bend, 0, side * (0.075 + 0.11 * crouch));
  leg.lower.rotation.x = -2 * bend;
  leg.foot.rotation.set(bend - tilt - lift * moving * 0.28, -side * 0.1, -leg.thigh.rotation.z);
}

export function poseRig(
  r: Rig,
  motion: number,
  phase: number,
  crouch: number,
  focus: number,
  time: number,
  distance: number,
  flinch = 0,
  aimPitch = 0,
) {
  r.distant.visible = distance > (r.distant.visible ? 40 : 46);
  r.close.visible = !r.distant.visible;
  if (r.distant.visible) {
    r.distant.scale.y = 1 - 0.22 * crouch;
    r.distant.position.y = Math.abs(Math.cos(phase)) * motion * 0.06;
    r.distant.rotation.z = Math.sin(phase) * motion * 0.024;
    return;
  }
  const lift = Math.abs(Math.cos(phase));
  const breath = Math.sin(time * 2.0 + r.seed) * 0.005;
  const swing = Math.sin(phase) * motion;
  const sway = Math.cos(phase) * motion;

  if (r.isGlb) {
    const baseHip = r.hipRestY ?? 0;
    const baseUpper = r.upperRestY ?? -1.01;
    r.hips.position.set(sway * 0.028, baseHip - crouch * 0.28 + motion * (lift * 0.032 - 0.03), 0);
    r.hips.rotation.set(0, swing * 0.075, 0);
    r.left.thigh.rotation.set(swing * 0.62 + crouch * 0.65, 0, -0.04);
    r.left.lower.rotation.set(-Math.max(0, -swing * 0.55) - crouch * 1.15, 0, 0);
    r.right.thigh.rotation.set(-swing * 0.62 + crouch * 0.65, 0, 0.04);
    r.right.lower.rotation.set(-Math.max(0, swing * 0.55) - crouch * 1.15, 0, 0);
    r.upper.position.set(0, baseUpper + breath, 0);
    const lean = -0.08 - 0.1 * motion - crouch * 0.16 + flinch * 0.3;
    r.upper.rotation.set(lean, -0.1 * focus - swing * 0.06 + flinch * 0.16, -0.03 * sway);
    r.head.rotation.set(-lean * 0.6 - flinch * 0.22, (1 - focus) * Math.sin(time * 0.66 + r.seed) * 0.24, 0);
    r.arms.rotation.set(aimPitch - lean * 0.5 + breath * 1.5, 0.04, 0);
    // Raise armyman's real skeletal arms toward rifle
    r.leftArm.upper.rotation.set(-1.12 - aimPitch * 0.6, 0.32, -0.14);
    r.leftArm.fore.rotation.set(-0.52, 0.18, 0);
    r.rightArm.upper.rotation.set(-1.05 - aimPitch * 0.6, -0.22, 0.12);
    r.rightArm.fore.rotation.set(-0.62, -0.12, 0);
    return;
  }

  const height = 0.924 - 0.295 * crouch + motion * (lift * 0.043 - 0.048);
  r.hips.position.set(sway * 0.032, height, 0);
  r.hips.rotation.set(0, swing * 0.086, 0);
  placeLeg(r.left, -1, phase, motion, crouch, height);
  placeLeg(r.right, 1, phase + Math.PI, motion, crouch, height);

  r.upper.position.set(0, 0.04 + breath, 0);
  const lean = -0.105 - 0.136 * motion - crouch * 0.18 + flinch * 0.34;
  r.upper.rotation.set(lean, -0.13 - swing * 0.083 + flinch * 0.18, -0.043 * sway + flinch * 0.08);
  r.head.rotation.set(-lean + breath * 3 - flinch * 0.25, 0.13 + (1 - focus) * Math.sin(time * 0.66 + r.seed) * 0.29, 0.017 * sway);
  r.arms.rotation.set(-0.285 - lean + focus * 0.31 - motion * 0.16 + breath * 2 + aimPitch, 0.19 + swing * 0.068, -0.04 + sway * 0.041);
  r.leftArm.upper.rotation.set(0, 0, 0);
  r.rightArm.upper.rotation.set(0, 0, 0);
}

/**
 * Create realistic multi-joint articulated ragdoll state for authentic death physics!
 * Replaces the rigid "plank falling flat" rotation with collapsing knees, snapping spine/head,
 * splaying arms, blast knockback, bouncing settle, and a tumbling dropped weapon.
 */
export function startRagdoll(rig: Rig, actorPos: THREE.Vector3, actorYaw: number, region: HitRegion, hitDir: THREE.Vector3, groundY: number, scene: THREE.Scene): RagdollState {
  // Always switch to close detailed articulated rig so ragdoll bends cleanly!
  rig.distant.visible = false;
  rig.close.visible = true;

  const rnd = () => Math.random() * 2 - 1;
  // Convert world hit direction into actor local space
  const cos = Math.cos(-actorYaw);
  const sin = Math.sin(-actorYaw);
  const localHitX = hitDir.x * cos - hitDir.z * sin;
  const localHitZ = hitDir.x * sin + hitDir.z * cos;

  const backward = region === "blast" ? true : Math.sign(localHitZ || -1) > 0 || Math.random() < 0.72;
  const signBack = backward ? 1 : -1;
  const twistSide = Math.sign(localHitX || rnd()) || 1;

  // Determine natural final rest orientation (either crumpled on back/side or curled forward on knees)
  const fallBack = region === "head" ? Math.random() < 0.7 : region === "blast" ? true : Math.random() < 0.6;
  const hipTargetX = fallBack ? -Math.PI / 2 : Math.PI / 2;

  const hipVel = new THREE.Vector3();
  const hipAng = new THREE.Vector3();
  const upperAng = new THREE.Vector3();
  const headAng = new THREE.Vector3();
  let lThighAng = new THREE.Vector3();
  let rThighAng = new THREE.Vector3();
  let lShinAng = -2.0;
  let rShinAng = -1.6;

  if (region === "blast") {
    hipVel.copy(hitDir).normalize().multiplyScalar(5.5 + Math.random() * 4.5);
    hipVel.y = 3.8 + Math.random() * 2.8;
    hipAng.set(rnd() * 5.2, rnd() * 4.2, rnd() * 4.8);
    upperAng.set(-3.2 + rnd() * 2, rnd() * 3, rnd() * 2);
    headAng.set(rnd() * 5, rnd() * 4, rnd() * 3);
    lThighAng.set(rnd() * 3.5, rnd() * 1.2, -1.8 + rnd());
    rThighAng.set(rnd() * 3.5, rnd() * 1.2, 1.8 + rnd());
  } else if (region === "head") {
    // Instant drop: knees buckle immediately, head snaps hard backward, body collapses limp!
    hipVel.set(hitDir.x * 1.1 + rnd() * 0.3, -1.2, hitDir.z * 1.1 + rnd() * 0.3);
    hipAng.set(fallBack ? -3.1 : 2.8, twistSide * 0.6, twistSide * 1.4);
    headAng.set(-7.5 * signBack, twistSide * 3.5, rnd() * 3.5);
    upperAng.set(fallBack ? -2.8 : 3.4, twistSide * 1.8, rnd() * 1.5);
    lThighAng.set(fallBack ? 2.1 : -2.6, -0.3, -0.8);
    rThighAng.set(fallBack ? 1.8 : -2.1, 0.3, 0.9);
    lShinAng = -4.2;
    rShinAng = -3.8;
  } else if (region === "legs") {
    // Legs swept out from under them
    hipVel.set(hitDir.x * 1.5, -0.4, hitDir.z * 1.5);
    hipAng.set(fallBack ? -2.8 : 2.6, twistSide * 1.8, twistSide * 1.9);
    upperAng.set(1.2, twistSide * 1.2, rnd());
    headAng.set(2.0, rnd() * 2, rnd());
    lThighAng.set(-2.5, -0.5, -1.2);
    rThighAng.set(1.4, 0.4, 1.1);
  } else {
    // Torso shot: upper body snaps away from bullet, brief crumble onto hip/back
    hipVel.set(hitDir.x * 1.8, 0.25, hitDir.z * 1.8);
    hipAng.set(fallBack ? -2.1 : 2.2, twistSide * 1.1, twistSide * (0.9 + Math.random() * 0.9));
    upperAng.set(fallBack ? -3.6 : 2.6, twistSide * 2.2, twistSide * 1.1);
    headAng.set(fallBack ? -4.2 : 3.0, rnd() * 2.2, rnd() * 1.6);
    lThighAng.set(fallBack ? 1.4 : -2.0, rnd() * 0.4, -0.6 + rnd() * 0.4);
    rThighAng.set(fallBack ? 0.9 : -1.5, rnd() * 0.4, 0.6 + rnd() * 0.4);
    lShinAng = -2.8 - Math.random() * 1.8;
    rShinAng = -2.0 - Math.random() * 1.8;
  }

  // Detach rifle/RPG so it tumbles independently to the ground beside the fallen soldier!
  const weaponObj = rig.carried.clone(true);
  const wWorldPos = new THREE.Vector3();
  const wWorldQuat = new THREE.Quaternion();
  rig.carried.getWorldPosition(wWorldPos);
  rig.carried.getWorldQuaternion(wWorldQuat);
  rig.carried.visible = false;
  weaponObj.position.copy(wWorldPos);
  weaponObj.quaternion.copy(wWorldQuat);
  weaponObj.scale.copy(rig.group.scale);
  scene.add(weaponObj);

  const weaponEuler = new THREE.Euler().setFromQuaternion(wWorldQuat);
  const weaponVel = new THREE.Vector3(hitDir.x * 1.6 + rnd() * 1.2, 1.6 + Math.random() * 1.8, hitDir.z * 1.6 + rnd() * 1.2);

  return {
    active: true,
    time: 0,
    region,
    hitDir: hitDir.clone(),
    hipPos: new THREE.Vector3(actorPos.x, groundY + (rig.isGlb ? 0.2 : 0.92), actorPos.z),
    hipVel,
    hipYTarget: groundY + (hipTargetX < 0 ? 0.17 : 0.19),
    hipRot: new THREE.Vector3(rig.hips.rotation.x, actorYaw, rig.hips.rotation.z),
    hipAngVel: hipAng,
    upperRot: new THREE.Vector3(rig.upper.rotation.x, rig.upper.rotation.y, rig.upper.rotation.z),
    upperAng,
    headRot: new THREE.Vector3(rig.head.rotation.x, rig.head.rotation.y, rig.head.rotation.z),
    headAng,
    lThigh: new THREE.Vector3(rig.left.thigh.rotation.x, rig.left.thigh.rotation.y, rig.left.thigh.rotation.z),
    lThighAng,
    lShin: rig.left.lower.rotation.x,
    lShinAng,
    rThigh: new THREE.Vector3(rig.right.thigh.rotation.x, rig.right.thigh.rotation.y, rig.right.thigh.rotation.z),
    rThighAng,
    rShin: rig.right.lower.rotation.x,
    rShinAng,
    armsRot: new THREE.Vector3(rig.arms.rotation.x, rig.arms.rotation.y, rig.arms.rotation.z),
    armsAng: new THREE.Vector3(rnd() * 3, rnd() * 2, rnd() * 2),
    lArm: new THREE.Vector3(0, 0, 0),
    lArmAng: new THREE.Vector3(-2.6 + rnd() * 2, rnd() * 2, -2.5 - Math.random() * 2),
    rArm: new THREE.Vector3(0, 0, 0),
    rArmAng: new THREE.Vector3(-2.2 + rnd() * 2, rnd() * 2, 2.5 + Math.random() * 2),
    weaponDropped: true,
    weaponObj,
    weaponPos: wWorldPos,
    weaponVel,
    weaponRot: new THREE.Vector3(weaponEuler.x, weaponEuler.y, weaponEuler.z),
    weaponAng: new THREE.Vector3(rnd() * 8, rnd() * 6, rnd() * 9),
    settled: false,
    bloodSpawned: false,
  };
}

/** Step articulated ragdoll physics with gravity, joint damping, anatomical limits, bounce & ground friction */
export function stepRagdoll(rig: Rig, rd: RagdollState, dt: number, groundHeight: (x: number, z: number) => number) {
  rd.time += dt;
  const damping = Math.exp(-3.6 * dt);
  const limbDamp = Math.exp(-4.2 * dt);

  // Animate dropped weapon independently with bounce
  if (rd.weaponObj) {
    const wy = groundHeight(rd.weaponPos.x, rd.weaponPos.z) + 0.06;
    if (rd.weaponPos.y > wy || rd.weaponVel.y > 0.05) {
      rd.weaponVel.y -= 13.5 * dt;
      rd.weaponPos.addScaledVector(rd.weaponVel, dt);
      rd.weaponRot.addScaledVector(rd.weaponAng, dt);
      if (rd.weaponPos.y <= wy) {
        rd.weaponPos.y = wy;
        rd.weaponVel.y = Math.abs(rd.weaponVel.y) > 0.8 ? -rd.weaponVel.y * 0.25 : 0;
        rd.weaponVel.x *= 0.45;
        rd.weaponVel.z *= 0.45;
        rd.weaponAng.multiplyScalar(0.3);
        // Settle gun flat on its side
        rd.weaponRot.z = Math.PI * 0.48;
      }
      rd.weaponObj.position.copy(rd.weaponPos);
      rd.weaponObj.rotation.set(rd.weaponRot.x, rd.weaponRot.y, rd.weaponRot.z);
    }
  }

  if (rd.settled) return;

  const gY = groundHeight(rd.hipPos.x, rd.hipPos.z);
  const minHipY = gY + 0.16;

  // Gravity & body drop
  rd.hipVel.y -= 14.5 * dt;
  rd.hipPos.addScaledVector(rd.hipVel, dt);
  rd.hipVel.x *= Math.exp(-2.8 * dt);
  rd.hipVel.z *= Math.exp(-2.8 * dt);

  if (rd.hipPos.y <= minHipY) {
    rd.hipPos.y = minHipY;
    if (Math.abs(rd.hipVel.y) > 1.2) {
      rd.hipVel.y = -rd.hipVel.y * 0.18;
      rd.hipVel.x *= 0.5;
      rd.hipVel.z *= 0.5;
      rd.hipAngVel.multiplyScalar(0.55);
    } else {
      rd.hipVel.set(0, 0, 0);
    }
  }

  // Rotate hips into crumpled floor resting pose (clamp around +-PI/2 X so torso lies on ground naturally)
  rd.hipRot.addScaledVector(rd.hipAngVel, dt);
  rd.hipAngVel.multiplyScalar(damping);
  if (rd.hipPos.y <= minHipY + 0.15) {
    // Gently pull hip tilt toward lying on back or face-down/side
    const targetTilt = rd.hipRot.x < 0 ? -Math.PI * 0.49 : Math.PI * 0.49;
    rd.hipRot.x += (targetTilt - rd.hipRot.x) * Math.min(1, dt * 6.5);
    rd.hipRot.z = THREE.MathUtils.clamp(rd.hipRot.z, -0.75, 0.75);
  }
  rd.hipRot.x = THREE.MathUtils.clamp(rd.hipRot.x, -Math.PI * 0.54, Math.PI * 0.54);

  // Spine bends & twists naturally under anatomical limits
  rd.upperRot.addScaledVector(rd.upperAng, dt);
  rd.upperAng.multiplyScalar(limbDamp);
  rd.upperRot.x = THREE.MathUtils.clamp(rd.upperRot.x, -0.45, 0.65);
  rd.upperRot.y = THREE.MathUtils.clamp(rd.upperRot.y, -0.65, 0.65);
  rd.upperRot.z = THREE.MathUtils.clamp(rd.upperRot.z, -0.4, 0.4);

  // Head lolls sideways & back
  rd.headRot.addScaledVector(rd.headAng, dt);
  rd.headAng.multiplyScalar(limbDamp);
  rd.headRot.x = THREE.MathUtils.clamp(rd.headRot.x, -0.7, 0.65);
  rd.headRot.y = THREE.MathUtils.clamp(rd.headRot.y, -0.9, 0.9);
  rd.headRot.z = THREE.MathUtils.clamp(rd.headRot.z, -0.5, 0.5);

  // Legs buckle & splay organically
  rd.lThigh.addScaledVector(rd.lThighAng, dt);
  rd.lThighAng.multiplyScalar(limbDamp);
  rd.lThigh.x = THREE.MathUtils.clamp(rd.lThigh.x, -1.2, 0.9);
  rd.lThigh.z = THREE.MathUtils.clamp(rd.lThigh.z, -0.55, 0.15);

  rd.rThigh.addScaledVector(rd.rThighAng, dt);
  rd.rThighAng.multiplyScalar(limbDamp);
  rd.rThigh.x = THREE.MathUtils.clamp(rd.rThigh.x, -1.2, 0.9);
  rd.rThigh.z = THREE.MathUtils.clamp(rd.rThigh.z, -0.15, 0.55);

  rd.lShin = THREE.MathUtils.clamp(rd.lShin + rd.lShinAng * dt, -2.05, -0.08);
  rd.lShinAng *= limbDamp;
  rd.rShin = THREE.MathUtils.clamp(rd.rShin + rd.rShinAng * dt, -2.05, -0.08);
  rd.rShinAng *= limbDamp;

  // Arms fly out awkwardly to sides / above head
  rd.armsRot.addScaledVector(rd.armsAng, dt);
  rd.armsAng.multiplyScalar(limbDamp);
  rd.armsRot.x = THREE.MathUtils.clamp(rd.armsRot.x, -0.65, 0.55);
  rd.lArm.addScaledVector(rd.lArmAng, dt);
  rd.lArmAng.multiplyScalar(limbDamp);
  rd.lArm.z = THREE.MathUtils.clamp(rd.lArm.z, -1.4, 0.25);
  rd.lArm.x = THREE.MathUtils.clamp(rd.lArm.x, -1.1, 0.6);
  rd.rArm.addScaledVector(rd.rArmAng, dt);
  rd.rArmAng.multiplyScalar(limbDamp);
  rd.rArm.z = THREE.MathUtils.clamp(rd.rArm.z, -0.25, 1.4);
  rd.rArm.x = THREE.MathUtils.clamp(rd.rArm.x, -1.1, 0.6);

  // Apply solved joint poses directly onto rig skeleton!
  rig.group.position.set(rd.hipPos.x, 0, rd.hipPos.z);
  rig.group.rotation.set(0, 0, 0);
  rig.hips.position.set(0, rd.hipPos.y, 0);
  rig.hips.rotation.set(rd.hipRot.x, rd.hipRot.y, rd.hipRot.z);
  rig.upper.rotation.set(rd.upperRot.x, rd.upperRot.y, rd.upperRot.z);
  rig.head.rotation.set(rd.headRot.x, rd.headRot.y, rd.headRot.z);
  rig.left.thigh.rotation.set(rd.lThigh.x, rd.lThigh.y, rd.lThigh.z);
  rig.left.lower.rotation.x = rd.lShin;
  rig.right.thigh.rotation.set(rd.rThigh.x, rd.rThigh.y, rd.rThigh.z);
  rig.right.lower.rotation.x = rd.rShin;
  rig.arms.rotation.set(rd.armsRot.x, rd.armsRot.y, rd.armsRot.z);
  rig.leftArm.upper.rotation.set(rd.lArm.x, rd.lArm.y, rd.lArm.z);
  rig.rightArm.upper.rotation.set(rd.rArm.x, rd.rArm.y, rd.rArm.z);

  if (rd.time > 2.4 && rd.hipPos.y <= minHipY + 0.02) rd.settled = true;
}
