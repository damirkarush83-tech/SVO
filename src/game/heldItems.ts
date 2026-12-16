import * as THREE from "three";
import { box, joint, oval, piece, segment, skin, sleeve, type Vec } from "./forms";
import { getTextures, cloneTex } from "./textures";
import { canvasMap } from "./maps";
import { cloneGltfScene, type LoadedModels } from "./assets3d";
import type { Equipment } from "./types";

export interface HandModel {
  group: THREE.Group;
  flash: THREE.Sprite;
  muzzleLight: THREE.PointLight;
  muzzleNode: THREE.Object3D;
  ejectNode?: THREE.Object3D;
  hip: THREE.Vector3;
  raised: THREE.Vector3;
  hipRot: THREE.Euler;
  raisedRot: THREE.Euler;
  lens?: THREE.Group;
  pgoReticle?: THREE.Group;
  rocketHead?: THREE.Object3D;
  thrown?: THREE.Group;
  mixer?: THREE.AnimationMixer;
  actions?: Record<string, THREE.AnimationAction>;
  playAnim?: (name: string, opts?: { once?: boolean; speed?: number }) => void;
  stopAnims?: () => void;
}

function palette() {
  const t = getTextures();
  const wear = new THREE.CanvasTexture(canvasMap("scuff"));
  wear.colorSpace = THREE.SRGBColorSpace;
  wear.wrapS = wear.wrapT = THREE.RepeatWrapping;
  wear.anisotropy = 8;
  const material = (color: number, metalness: number, roughness: number, map = wear) =>
    new THREE.MeshStandardMaterial({
      color,
      map,
      roughness,
      metalness,
      roughnessMap: wear,
      envMapIntensity: 0.95,
    });
  return {
    charcoal: material(0x2f3336, 0.65, 0.56),
    gunmetal: material(0x202428, 0.82, 0.36),
    edge: material(0x6e7678, 0.85, 0.34),
    black: material(0x16191d, 0.32, 0.72),
    composite: material(0x28292c, 0.14, 0.84),
    bakelite: material(0x5a2f1d, 0.08, 0.62),
    wood: material(0x6f4324, 0.04, 0.66),
    drab: material(0x4b5340, 0.2, 0.78),
    oliveMetal: material(0x3f4938, 0.45, 0.62),
    copper: material(0x9d6435, 0.85, 0.35),
    trim: material(0xb5ac8b, 0.28, 0.82),
    amber: material(0xe39d42, 0.16, 0.74),
    glove: material(0x30312b, 0.02, 0.94, t.fabric),
    suede: material(0x5f5946, 0.01, 1, t.fabric),
    cloth: new THREE.MeshStandardMaterial({ map: cloneTex(t.camoRu, 1.5, 1), roughness: 0.96 }),
    cuff: new THREE.MeshStandardMaterial({ map: t.fabric, color: 0x5c5c4a, roughness: 0.95 }),
    tape: new THREE.MeshStandardMaterial({ color: 0xdcd7c2, roughness: 0.88 }),
  };
}

type Surface = ReturnType<typeof palette>;
const halfPi = Math.PI / 2;

function arm(g: THREE.Group, p: Surface, a: Vec, b: Vec, right: boolean, palm: Vec) {
  const end = new THREE.Vector3(...b);
  const start = new THREE.Vector3(...a);
  const at = (d: number) => end.clone().lerp(start, d).toArray() as Vec;
  sleeve(g, p.cloth, a, b, 0.082, 22);
  // White tactical ID band on left sleeve upper cuff
  if (!right) segment(g, p.tape, at(0.45), at(0.37), 0.086, 0.084, 20);
  segment(g, p.cuff, at(0.14), b, 0.062, 0.048, 18);
  const wristEnd = new THREE.Vector3(...palm);
  const fromPalm = (t: number) => wristEnd.clone().lerp(end, t).toArray() as Vec;
  segment(g, p.glove, at(0.095), palm, 0.054, 0.032, 20);
  segment(g, p.black, at(0.06), fromPalm(0.8), 0.058, 0.048, 20);
  segment(g, p.suede, fromPalm(0.83), fromPalm(0.78), 0.05, 0.049, 18);
  oval(g, p.glove, palm, [0.041, 0.044, 0.039], undefined, 16);
  const wrist = joint(g, at(0.082));
  wrist.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), start.clone().sub(end).normalize());
  if (right) return;
  // Tactical G-Shock style wrist watch
  segment(wrist, p.black, [0, -0.015, 0], [0, 0.015, 0], 0.06, 0.063, 20);
  segment(wrist, p.charcoal, [0, 0, 0.042], [0, 0, 0.066], 0.022, 0.022, 24);
  segment(wrist, p.black, [0, 0, 0.066], [0, 0, 0.067], 0.018, 0.018, 24);
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI) / 6;
    box(wrist, p.trim, [0.015 * Math.sin(ang), 0.015 * Math.cos(ang), 0.0675], [0.001, 0.003, 0.0008], 0, [0, 0, -ang]);
  }
  segment(wrist, p.trim, [0, 0, 0.068], [0.008, -0.003, 0.068], 0.001);
  segment(wrist, p.trim, [0, 0, 0.068], [-0.003, 0.011, 0.068], 0.0008);
}

function hand(g: THREE.Group, p: Surface, pos: Vec, orientation: Vec, side: number) {
  const h = joint(g, pos);
  h.rotation.set(...orientation);
  oval(h, p.glove, [side * 0.028, -0.013, 0.017], [0.036, 0.058, 0.049], [0.2, 0, 0], 16);
  box(h, p.suede, [side * 0.044, 0.001, 0.017], [0.03, 0.074, 0.068], 0.015, [0.16, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const y = 0.034 - i * 0.021;
    const r = 0.0115 - i * 0.0005;
    const a: Vec = [side * 0.043, y, -0.02];
    const b: Vec = [side * 0.02, y - 0.003, -0.045];
    const c: Vec = [-side * (0.02 - i * 0.002), y - 0.006, -0.042];
    segment(h, p.glove, a, b, r, r, 10);
    segment(h, p.glove, b, c, r, r * 0.85, 10);
    oval(h, p.composite, [side * 0.051, y, -0.013], [0.012, 0.008, 0.013]);
  }
  oval(h, p.glove, [-side * 0.025, 0.021, 0.021], [0.018, 0.022, 0.04], [0.48, side * 0.24, 0]);
  return h;
}

/** Realistic 1P87 / EOTech-inspired closed holographic collimator red-dot optic */
function createCollimator(p: Surface): { group: THREE.Group; lens: THREE.Group } {
  const optic = new THREE.Group();
  optic.name = "collimator_1p87";

  // Dovetail base clamp + Picatinny rail bridge
  box(optic, p.gunmetal, [0, -0.016, 0], [0.032, 0.012, 0.145], 0.002);
  for (let i = 0; i < 11; i++) {
    box(optic, p.charcoal, [0, -0.009, -0.062 + i * 0.0124], [0.031, 0.005, 0.007], 0.001);
  }
  // Side dovetail mount arm (authentic Russian AK-74M side rail look!)
  box(optic, p.black, [-0.021, -0.042, 0.015], [0.008, 0.058, 0.055], 0.002);
  box(optic, p.edge, [-0.026, -0.05, 0.015], [0.006, 0.016, 0.022], 0.002);

  // Protective armored hood (hollow frame so the real glass sight picture stays open!)
  const w = 0.044;
  const h = 0.042;
  const d = 0.072;
  const y0 = 0.024;
  // Base deck
  box(optic, p.black, [0, 0.002, 0], [w, 0.014, d + 0.008], 0.003);
  // Left & Right armored walls
  for (const s of [-1, 1]) {
    box(optic, p.charcoal, [s * (w / 2 - 0.0035), y0, 0], [0.007, h, d], 0.002);
    // Protective outer bevel ribs
    box(optic, p.gunmetal, [s * (w / 2 + 0.001), y0 + 0.002, -0.006], [0.003, h - 0.01, 0.036], 0.001);
  }
  // Top protective hood
  box(optic, p.charcoal, [0, y0 + h / 2 - 0.0035, 0], [w + 0.002, 0.007, d], 0.002);
  // Subtle rounded chamfer trim at front/rear lip
  for (const z of [-d / 2, d / 2]) {
    box(optic, p.edge, [0, y0 + h / 2 - 0.001, z], [w - 0.004, 0.0022, 0.003], 0.0008);
  }
  // Brightness / windage / elevation turrets on right side
  segment(optic, p.black, [w / 2, y0 - 0.002, 0.012], [w / 2 + 0.011, y0 - 0.002, 0.012], 0.009, 0.0085, 16);
  segment(optic, p.edge, [w / 2 + 0.011, y0 - 0.002, 0.012], [w / 2 + 0.013, y0 - 0.002, 0.012], 0.007, 0.0065, 12);
  segment(optic, p.black, [w / 2, y0 + 0.012, -0.014], [w / 2 + 0.009, y0 + 0.012, -0.014], 0.007, 0.007, 14);
  // Rear brightness buttons
  box(optic, p.composite, [-0.01, 0.006, d / 2 + 0.004], [0.008, 0.005, 0.004], 0.001);
  box(optic, p.composite, [0.01, 0.006, d / 2 + 0.004], [0.008, 0.005, 0.004], 0.001);

  // Tinted anti-reflective glass lens
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x3b9aa0,
    roughness: 0.08,
    opacity: 0.14,
    transparent: true,
    depthWrite: false,
    metalness: 0.25,
    clearcoat: 1,
    envMapIntensity: 1.9,
  });
  const glassPane = piece(optic, glass, new THREE.PlaneGeometry(w - 0.014, h - 0.014), [0, y0, -0.01]);
  glassPane.renderOrder = 8;

  // Holographic red-dot reticle group (center dot + segmented outer tactical ring)
  const lens = joint(optic, [0, y0, -0.006], "holo-reticle");
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff2c1a, toneMapped: false, transparent: true, opacity: 0.98, depthTest: false });
  const center = new THREE.Mesh(new THREE.CircleGeometry(0.00105, 20), dotMat);
  center.renderOrder = 12;
  lens.add(center);

  // Outer circle ring (4 broken arcs with crisp ticks)
  for (let i = 0; i < 4; i++) {
    const start = i * (Math.PI / 2) + 0.22;
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.0068, 0.0076, 20, 1, start, Math.PI / 2 - 0.44), dotMat);
    arc.renderOrder = 12;
    lens.add(arc);
    // Cardinal hash ticks
    const ang = i * Math.PI / 2;
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.0008, 0.0032), dotMat);
    tick.position.set(Math.sin(ang) * 0.009, Math.cos(ang) * 0.009, 0);
    tick.rotation.z = -ang;
    tick.renderOrder = 12;
    lens.add(tick);
  }
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getTextures().softDot,
      color: 0xff1e0e,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.55,
    }),
  );
  glow.scale.setScalar(0.011);
  glow.renderOrder = 11;
  lens.add(glow);

  // Always subtly visible even hip-firing, crisp when ADS
  lens.visible = true;
  return { group: optic, lens };
}

/** Make the loaded GLB AKM/AK-47 look like an authentic modern AK-74M polymer rifle with collimator */
function buildAk74FromGltf(root: THREE.Group, p: Surface, models: LoadedModels): {
  muzzlePos: THREE.Vector3;
  ejectPos: THREE.Vector3;
  lens: THREE.Group;
  hip: Vec;
  raised: Vec;
  mixer?: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
} {
  const actions: Record<string, THREE.AnimationAction> = {};
  let mixer: THREE.AnimationMixer | undefined;

  if (models.ak) {
    const gun = cloneGltfScene(models.ak);
    // Restyle wood/stock/handguard/grip into authentic dark matte plum-black AK-74M polymer + anodized steel
    let tampaMesh: THREE.Object3D | null = null;
    let muzzleMesh: THREE.Object3D | null = null;
    let ferrolhoMesh: THREE.Object3D | null = null;

    gun.traverse((obj) => {
      if (obj.name === "clarao") obj.visible = false; // hide static baked muzzle cone
      if (obj.name === "estojo_ejetado") obj.visible = false; // we spawn real 3D bouncing brass casings!
      if (obj.name === "tampa") tampaMesh = obj;
      if (obj.name === "quebra_chamas") muzzleMesh = obj;
      if (obj.name === "ferrolho") ferrolhoMesh = obj;

      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = true;

      const matName = Array.isArray(obj.material) ? obj.material[0]?.name : obj.material?.name;
      if (obj.material instanceof THREE.MeshStandardMaterial) {
        const cloned = obj.material.clone();
        if (matName === "madeira" || obj.name === "coronha" || obj.name === "guarda_mao_inferior" || obj.name === "guarda_mao_superior") {
          // Black ribbed polymer AK-74M furniture with slight plum sheen
          cloned.map = null;
          cloned.color.setHex(0x1f2224);
          cloned.roughness = 0.78;
          cloned.metalness = 0.1;
          cloned.envMapIntensity = 0.75;
        } else if (matName === "madeira_punho" || obj.name === "punho") {
          cloned.map = null;
          cloned.color.setHex(0x2d1d1c); // dark plum-black AK-74M grip
          cloned.roughness = 0.72;
          cloned.metalness = 0.08;
        } else if (matName === "aco_pente" || obj.name === "pente") {
          cloned.color.setHex(0x3a241b); // iconic dark bakelite-plum 5.45 magazine tint
          cloned.roughness = 0.52;
          cloned.metalness = 0.25;
        } else if (matName === "aco_escuro" || obj.name === "caixa" || obj.name === "tampa" || obj.name === "cano" || obj.name === "quebra_chamas") {
          cloned.color.setHex(0x23272b);
          cloned.roughness = 0.42;
          cloned.metalness = 0.78;
          cloned.envMapIntensity = 1.0;
        } else if (matName === "aco" || obj.name === "ferrolho") {
          cloned.color.setHex(0x7c8388);
          cloned.roughness = 0.34;
          cloned.metalness = 0.88;
        }
        obj.material = cloned;
      }
    });

    // Align gun so +X (muzzle) points to -Z (forward downrange), +Z (bolt handle) points to +X (right)
    const holder = new THREE.Group();
    holder.rotation.y = halfPi;
    holder.add(gun);
    root.add(holder);
    root.updateMatrixWorld(true);

    // Measure exact world positions inside `root` for collimator mount, muzzle brake & ejection port
    const boxOf = (o: THREE.Object3D | null) => {
      if (!o) return null;
      const b = new THREE.Box3().setFromObject(o);
      return b;
    };
    const tampaBox = boxOf(tampaMesh);
    const muzzleBox = boxOf(muzzleMesh);
    const boltBox = boxOf(ferrolhoMesh);

    const col = createCollimator(p);
    // Sit collimator right on top of the receiver dust cover
    const opticY = tampaBox ? tampaBox.max.y + 0.015 : 0.056;
    const opticZ = tampaBox ? (tampaBox.min.z + tampaBox.max.z) / 2 - 0.005 : 0.09;
    col.group.position.set(0, opticY, opticZ);
    root.add(col.group);

    // Replace muzzle tip with crisp AK-74M dual-chamber compensator sleeve
    const muzzlePos = new THREE.Vector3(
      0,
      muzzleBox ? (muzzleBox.min.y + muzzleBox.max.y) / 2 : 0,
      muzzleBox ? muzzleBox.min.z - 0.032 : -0.61,
    );
    segment(root, p.gunmetal, [0, muzzlePos.y, muzzlePos.z + 0.06], [0, muzzlePos.y, muzzlePos.z], 0.0135, 0.013, 18);
    // Side compensator expansion vents
    box(root, p.black, [0, muzzlePos.y, muzzlePos.z + 0.025], [0.029, 0.011, 0.018], 0.001);
    box(root, p.edge, [0, muzzlePos.y + 0.009, muzzlePos.z + 0.012], [0.008, 0.004, 0.01], 0.001);

    const ejectPos = new THREE.Vector3(
      boltBox ? boltBox.max.x + 0.015 : 0.032,
      boltBox ? (boltBox.min.y + boltBox.max.y) / 2 + 0.008 : 0.012,
      boltBox ? (boltBox.min.z + boltBox.max.z) / 2 : 0.03,
    );

    // Tactical laser / flashlight PEQ-style module on right side of handguard for extra detail
    box(root, p.composite, [0.024, 0.006, -0.17], [0.02, 0.024, 0.068], 0.003);
    segment(root, p.gunmetal, [0.032, 0.004, -0.204], [0.032, 0.004, -0.214], 0.008, 0.007, 14);
    piece(root, new THREE.MeshBasicMaterial({ color: 0xdff8ff, toneMapped: false }), new THREE.CircleGeometry(0.006, 12), [0.032, 0.004, -0.2145], [0, Math.PI, 0]);

    // Gloved Russian tactical arms holding the AK-74M
    arm(root, p, [0.27, -0.34, 0.56], [0.042, -0.115, 0.235], true, [0.024, -0.112, 0.2]);
    hand(root, p, [0.004, -0.095, 0.19], [-0.22, -0.14, -0.08], 1);
    arm(root, p, [-0.36, -0.34, 0.34], [-0.048, -0.072, -0.145], false, [-0.034, -0.052, -0.175]);
    hand(root, p, [-0.008, -0.034, -0.18], [1.26, 0.14, -0.1], -1);

    // Setup native Blender animations!
    if (models.ak.animations.length) {
      mixer = new THREE.AnimationMixer(gun);
      for (const clip of models.ak.animations) {
        const act = mixer.clipAction(clip);
        act.clampWhenFinished = false;
        act.loop = THREE.LoopOnce;
        actions[clip.name] = act;
      }
    }

    // Center collimator reticle EXACTLY on camera optical axis when ADS!
    const reticleY = opticY + 0.024;
    return {
      muzzlePos,
      ejectPos,
      lens: col.lens,
      hip: [0.165, -0.115, -0.38],
      raised: [0, -reticleY, -0.29 - opticZ * 0.25],
      mixer,
      actions,
    };
  }

  // Fallback high-detail procedural AK-74M if GLB failed to fetch
  box(root, p.gunmetal, [0, -0.01, 0.04], [0.038, 0.055, 0.27], 0.006);
  box(root, p.charcoal, [0, 0.022, 0.04], [0.036, 0.022, 0.26], 0.008);
  box(root, p.composite, [0, -0.005, -0.18], [0.04, 0.052, 0.18], 0.008);
  box(root, p.composite, [0, -0.028, 0.28], [0.038, 0.075, 0.24], 0.008);
  segment(root, p.gunmetal, [0, 0.004, -0.27], [0, 0.004, -0.58], 0.01, 0.01, 16);
  box(root, p.bakelite, [0, -0.115, -0.06], [0.028, 0.16, 0.068], 0.006, [0.22, 0, 0]);
  box(root, p.composite, [0, -0.095, 0.12], [0.028, 0.1, 0.042], 0.006, [-0.25, 0, 0]);
  const col = createCollimator(p);
  col.group.position.set(0, 0.048, 0.06);
  root.add(col.group);
  arm(root, p, [0.27, -0.34, 0.56], [0.042, -0.115, 0.235], true, [0.024, -0.112, 0.2]);
  hand(root, p, [0.004, -0.095, 0.19], [-0.22, -0.14, -0.08], 1);
  arm(root, p, [-0.36, -0.34, 0.34], [-0.048, -0.072, -0.145], false, [-0.034, -0.052, -0.175]);
  hand(root, p, [-0.008, -0.034, -0.18], [1.26, 0.14, -0.1], -1);
  return {
    muzzlePos: new THREE.Vector3(0, 0.004, -0.59),
    ejectPos: new THREE.Vector3(0.028, 0.014, 0.02),
    lens: col.lens,
    hip: [0.165, -0.115, -0.38],
    raised: [0, -0.072, -0.3],
    actions,
  };
}

function buildPistolFromGltf(root: THREE.Group, p: Surface, models: LoadedModels): {
  muzzlePos: THREE.Vector3;
  ejectPos: THREE.Vector3;
  hip: Vec;
  raised: Vec;
  mixer?: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
} {
  const actions: Record<string, THREE.AnimationAction> = {};
  let mixer: THREE.AnimationMixer | undefined;

  if (models.pistol) {
    const gun = cloneGltfScene(models.pistol);
    let muzzleMesh: THREE.Object3D | null = null;
    let sightMesh: THREE.Object3D | null = null;

    gun.traverse((obj) => {
      if (obj.name === "clarao" || obj.name === "estojo_ejetado") obj.visible = false;
      if (obj.name === "cano") muzzleMesh = obj;
      if (obj.name === "massa_mira") sightMesh = obj;
      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = true;
      if (obj.material instanceof THREE.MeshStandardMaterial) {
        const cloned = obj.material.clone();
        if (cloned.name === "aco_inox") {
          // Tactical matte dark parkerized steel instead of shiny chrome
          cloned.color.setHex(0x3a4044);
          cloned.roughness = 0.38;
          cloned.metalness = 0.85;
        }
        obj.material = cloned;
      }
    });

    const holder = new THREE.Group();
    holder.rotation.y = halfPi;
    holder.add(gun);
    root.add(holder);
    root.updateMatrixWorld(true);

    const mb = muzzleMesh ? new THREE.Box3().setFromObject(muzzleMesh) : null;
    const sb = sightMesh ? new THREE.Box3().setFromObject(sightMesh) : null;
    const muzzlePos = new THREE.Vector3(0, mb ? (mb.min.y + mb.max.y) / 2 : 0, mb ? mb.min.z - 0.012 : -0.165);
    const sightTop = sb ? sb.max.y : 0.025;

    arm(root, p, [0.22, -0.34, 0.45], [0.055, -0.13, 0.14], true, [0.028, -0.105, 0.09]);
    arm(root, p, [-0.26, -0.34, 0.41], [-0.055, -0.135, 0.09], false, [-0.044, -0.115, 0.06]);
    hand(root, p, [0.004, -0.09, 0.065], [-0.24, -0.1, -0.09], 1);
    hand(root, p, [-0.026, -0.11, 0.04], [-0.16, 0.4, 0.13], -1);

    if (models.pistol.animations.length) {
      mixer = new THREE.AnimationMixer(gun);
      for (const clip of models.pistol.animations) {
        const act = mixer.clipAction(clip);
        act.clampWhenFinished = false;
        act.loop = THREE.LoopOnce;
        actions[clip.name] = act;
      }
    }

    return {
      muzzlePos,
      ejectPos: new THREE.Vector3(0.024, 0.015, 0.02),
      hip: [0.128, -0.125, -0.37],
      raised: [0, -(sightTop - 0.002), -0.3],
      mixer,
      actions,
    };
  }

  // Fallback pistol
  box(root, p.gunmetal, [0, 0, -0.04], [0.03, 0.036, 0.21], 0.005);
  box(root, p.composite, [0, -0.075, 0.035], [0.028, 0.11, 0.048], 0.006, [-0.22, 0, 0]);
  return {
    muzzlePos: new THREE.Vector3(0, 0.01, -0.155),
    ejectPos: new THREE.Vector3(0.02, 0.015, 0.02),
    hip: [0.128, -0.125, -0.37],
    raised: [0, -0.022, -0.3],
    actions,
  };
}

/** Ultra-detailed RPG-7V anti-tank launcher with wood heat shield, PGO-7V scope & PG-7V warhead */
function buildRpg7(root: THREE.Group, p: Surface): {
  muzzlePos: THREE.Vector3;
  rocketHead: THREE.Group;
  pgoReticle: THREE.Group;
} {
  // Main 40mm steel tube (forward along -Z)
  piece(
    root,
    p.oliveMetal,
    skin(
      [
        [-0.48, 0.021, 0.021],
        [-0.22, 0.022, 0.022],
        [-0.14, 0.033, 0.033], // pressure chamber bulge
        [0.06, 0.033, 0.033],
        [0.14, 0.022, 0.022],
        [0.36, 0.022, 0.022],
        [0.44, 0.036, 0.036], // flared venturi exhaust bell
        [0.52, 0.044, 0.044],
        [0.54, 0.04, 0.04],
      ],
      28,
    ),
    [0, 0, 0],
    [halfPi, 0, 0],
  );
  // Darkened exhaust rim inside bell
  segment(root, p.black, [0, 0, 0.49], [0, 0, 0.542], 0.038, 0.035, 24);
  // Metal collar reinforcing rings
  for (const z of [-0.46, -0.23, 0.14, 0.36]) {
    segment(root, p.gunmetal, [0, 0, z - 0.012], [0, 0, z + 0.012], z === -0.46 ? 0.026 : 0.026, z === -0.46 ? 0.026 : 0.026, 22);
  }
  // Iconic ribbed curved laminated wood heat shields along the midsection
  for (let i = 0; i < 16; i++) {
    const z = -0.1 + i * 0.024;
    const r = z < 0.08 ? 0.0375 : 0.028;
    segment(root, i % 2 === 0 ? p.wood : p.bakelite, [0, 0, z], [0, 0, z + 0.02], r, r, 22);
  }
  // Rear handle clamp & safety rings
  box(root, p.gunmetal, [0, -0.025, 0.1], [0.022, 0.03, 0.08], 0.004);
  // Front pistol grip + trigger housing (authentic forward trigger!)
  box(root, p.gunmetal, [0, -0.042, -0.27], [0.028, 0.042, 0.125], 0.004);
  box(root, p.bakelite, [0, -0.108, -0.255], [0.028, 0.115, 0.046], 0.008, [-0.18, 0, 0]);
  box(root, p.gunmetal, [0, -0.072, -0.302], [0.016, 0.046, 0.056], 0.002); // trigger guard
  // Rear support grip
  box(root, p.bakelite, [0, -0.09, -0.07], [0.026, 0.092, 0.042], 0.007, [0.12, 0, 0]);

  // Tall folding iron sights
  box(root, p.gunmetal, [0, 0.048, -0.445], [0.02, 0.058, 0.014], 0.002);
  box(root, p.edge, [0, 0.075, -0.445], [0.012, 0.008, 0.006], 0.001);
  box(root, p.gunmetal, [0, 0.045, -0.095], [0.026, 0.052, 0.012], 0.002);

  // Side-mounted PGO-7V optical sight assembly (left side of tube!)
  const scope = joint(root, [-0.052, 0.056, -0.08]);
  box(scope, p.gunmetal, [0.028, -0.036, 0.01], [0.018, 0.056, 0.06], 0.002); // bracket
  box(scope, p.oliveMetal, [0, 0.004, 0.0], [0.034, 0.038, 0.13], 0.006); // body
  segment(scope, p.black, [0, 0.006, -0.06], [0, 0.006, -0.105], 0.022, 0.019, 22); // objective bell
  segment(scope, p.black, [0, 0.006, 0.065], [0, 0.006, 0.125], 0.02, 0.025, 22); // rubber eye cup
  segment(scope, p.charcoal, [0, 0.028, -0.01], [0, 0.044, -0.01], 0.013, 0.012, 16); // turret
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x2d6d68, opacity: 0.28, transparent: true, depthWrite: false, roughness: 0.1, metalness: 0.4 });
  piece(scope, lensMat, new THREE.CircleGeometry(0.017, 20), [0, 0.006, 0.126]);

  // PGO-7 stadiametric crosshair reticle (shown when ADS)
  const pgoReticle = joint(scope, [0, 0.006, 0.132], "pgo-reticle");
  const rMat = new THREE.MeshBasicMaterial({ color: 0xffc85a, toneMapped: false, transparent: true, opacity: 0.9, depthTest: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.0155, 24), rMat);
  ring.renderOrder = 12;
  pgoReticle.add(ring);
  const hLine = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.0008), rMat);
  const vLine = new THREE.Mesh(new THREE.PlaneGeometry(0.0008, 0.022), rMat);
  hLine.renderOrder = vLine.renderOrder = 12;
  pgoReticle.add(hLine, vLine);
  for (let i = 1; i <= 3; i++) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.009 - i * 0.0015, 0.0007), rMat);
    t.position.set(0, -i * 0.0032, 0);
    t.renderOrder = 12;
    pgoReticle.add(t);
  }
  pgoReticle.visible = false;

  // Loaded PG-7V HEAT rocket protruding cleanly from the muzzle!
  const rocketHead = joint(root, [0, 0, -0.48], "pg7v-rocket");
  // Tail stem
  segment(rocketHead, p.gunmetal, [0, 0, 0.03], [0, 0, -0.08], 0.019, 0.019, 18);
  // Iconic bulbous shaped-charge warhead
  piece(
    rocketHead,
    p.drab,
    skin(
      [
        [0, 0.02, 0.02],
        [0.05, 0.044, 0.044],
        [0.1, 0.048, 0.048],
        [0.17, 0.035, 0.035],
        [0.24, 0.017, 0.017],
        [0.295, 0.009, 0.009],
      ],
      24,
    ),
    [0, 0, -0.07],
    [-halfPi, 0, 0],
  );
  // Copper crimp band & silver piezo fuze tip
  segment(rocketHead, p.copper, [0, 0, -0.155], [0, 0, -0.168], 0.0485, 0.0485, 22);
  segment(rocketHead, p.edge, [0, 0, -0.345], [0, 0, -0.39], 0.012, 0.005, 16);
  // Black marker stencil band
  segment(rocketHead, p.black, [0, 0, -0.18], [0, 0, -0.205], 0.047, 0.044, 22);

  // Arms gripping RPG-7V cleanly
  arm(root, p, [0.24, -0.32, 0.2], [0.05, -0.115, -0.22], true, [0.028, -0.105, -0.25]);
  hand(root, p, [0.005, -0.095, -0.255], [-0.22, -0.14, -0.08], 1);
  arm(root, p, [-0.24, -0.34, 0.25], [-0.045, -0.095, -0.05], false, [-0.032, -0.082, -0.075]);
  hand(root, p, [-0.01, -0.08, -0.075], [0.85, 0.14, -0.1], -1);

  return {
    muzzlePos: new THREE.Vector3(0, 0, -0.88),
    rocketHead,
    pgoReticle,
  };
}

/** Realistic F-1 "Limonka" fragmentation grenade */
function throwable(p: Surface) {
  const prop = new THREE.Group();
  piece(
    prop,
    p.drab,
    skin(
      [
        [-0.068, 0, 0],
        [-0.06, 0.032, 0.032],
        [-0.04, 0.043, 0.043],
        [-0.015, 0.048, 0.048],
        [0.015, 0.047, 0.047],
        [0.04, 0.038, 0.038],
        [0.056, 0.024, 0.024],
        [0.062, 0, 0],
      ],
      24,
    ),
    [0, 0, 0],
  );
  // Pineapple waffle segmentation ridges
  for (const y of [-0.032, -0.014, 0.004, 0.022]) {
    segment(prop, p.oliveMetal, [0, y, 0], [0, y + 0.006, 0], 0.0485, 0.047, 22);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    box(prop, p.oliveMetal, [Math.sin(a) * 0.044, -0.005, Math.cos(a) * 0.044], [0.007, 0.072, 0.008], 0.002, [0, a, 0]);
  }
  // UZRGM metallic fuze assembly & lever & ring pin
  segment(prop, p.gunmetal, [0, 0.056, 0], [0, 0.088, 0], 0.02, 0.017, 18);
  segment(prop, p.amber, [0, 0.044, 0], [0, 0.05, 0], 0.032, 0.03, 20);
  box(prop, p.charcoal, [0.012, 0.085, 0], [0.068, 0.018, 0.028], 0.005);
  box(prop, p.charcoal, [0.046, 0.036, 0], [0.012, 0.092, 0.026], 0.003, [0, 0, 0.2]);
  const loop = piece(prop, p.edge, new THREE.TorusGeometry(0.022, 0.0026, 8, 28), [-0.031, 0.07, 0.014]);
  loop.rotation.y = 0.65;
  return prop;
}

export function handModels(models: LoadedModels): Record<Equipment, HandModel> {
  const p = palette();

  function attachFlashAndLight(g: THREE.Group, end: THREE.Vector3) {
    const muzzleNode = joint(g, [end.x, end.y, end.z], "muzzle");
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getTextures().flash,
        color: 0xffd194,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
      }),
    );
    flash.visible = false;
    muzzleNode.add(flash);
    const muzzleLight = new THREE.PointLight(0xffa94f, 0, 9, 2);
    muzzleLight.position.set(0, 0.02, -0.1);
    muzzleNode.add(muzzleLight);
    return { muzzleNode, flash, muzzleLight };
  }

  // PRIMARY: AK-74M with holographic collimator sight
  const akGroup = new THREE.Group();
  const ak = buildAk74FromGltf(akGroup, p, models);
  const akFx = attachFlashAndLight(akGroup, ak.muzzlePos);
  const ejectNode = joint(akGroup, [ak.ejectPos.x, ak.ejectPos.y, ak.ejectPos.z], "eject");
  akGroup.traverse((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
  });
  akGroup.visible = false;

  const playFactory = (mixer?: THREE.AnimationMixer, actions?: Record<string, THREE.AnimationAction>) => ({
    playAnim: (name: string, opts?: { once?: boolean; speed?: number }) => {
      if (!mixer || !actions) return;
      const act = actions[name];
      if (!act) return;
      if (opts?.once) {
        Object.values(actions).forEach((a) => {
          if (a !== act) a.stop();
        });
      }
      act.reset();
      act.setEffectiveTimeScale(opts?.speed ?? 1);
      act.setLoop(THREE.LoopOnce, 1);
      act.play();
    },
    stopAnims: () => {
      if (actions) Object.values(actions).forEach((a) => a.stop());
    },
  });

  const primary: HandModel = {
    group: akGroup,
    flash: akFx.flash,
    muzzleLight: akFx.muzzleLight,
    muzzleNode: akFx.muzzleNode,
    ejectNode,
    lens: ak.lens,
    hip: new THREE.Vector3(...ak.hip),
    raised: new THREE.Vector3(...ak.raised),
    hipRot: new THREE.Euler(0.035, 0.075, 0.03),
    raisedRot: new THREE.Euler(0, 0, 0),
    mixer: ak.mixer,
    actions: ak.actions,
    ...playFactory(ak.mixer, ak.actions),
  };

  // SIDEARM: tactical gunmetal heavy pistol
  const pistolGroup = new THREE.Group();
  const pistol = buildPistolFromGltf(pistolGroup, p, models);
  const pFx = attachFlashAndLight(pistolGroup, pistol.muzzlePos);
  const pEject = joint(pistolGroup, [pistol.ejectPos.x, pistol.ejectPos.y, pistol.ejectPos.z], "eject");
  pistolGroup.traverse((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
  });
  pistolGroup.visible = false;
  const sidearm: HandModel = {
    group: pistolGroup,
    flash: pFx.flash,
    muzzleLight: pFx.muzzleLight,
    muzzleNode: pFx.muzzleNode,
    ejectNode: pEject,
    hip: new THREE.Vector3(...pistol.hip),
    raised: new THREE.Vector3(...pistol.raised),
    hipRot: new THREE.Euler(0.04, 0.07, 0.025),
    raisedRot: new THREE.Euler(0, 0, 0),
    mixer: pistol.mixer,
    actions: pistol.actions,
    ...playFactory(pistol.mixer, pistol.actions),
  };

  // RPG-7V anti-tank launcher!
  const rpgGroup = new THREE.Group();
  const rpgData = buildRpg7(rpgGroup, p);
  const rFx = attachFlashAndLight(rpgGroup, rpgData.muzzlePos);
  rpgGroup.traverse((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
  });
  rpgGroup.visible = false;
  const rpg: HandModel = {
    group: rpgGroup,
    flash: rFx.flash,
    muzzleLight: rFx.muzzleLight,
    muzzleNode: rFx.muzzleNode,
    pgoReticle: rpgData.pgoReticle,
    rocketHead: rpgData.rocketHead,
    hip: new THREE.Vector3(0.22, -0.11, -0.22),
    raised: new THREE.Vector3(0.052, -0.062, -0.19), // Aligns PGO-7 eyepiece to center!
    hipRot: new THREE.Euler(0.04, 0.08, 0.03),
    raisedRot: new THREE.Euler(0, 0, 0),
  };

  // GRENADE: F-1 fragmentation
  const grenGroup = new THREE.Group();
  const gFx = attachFlashAndLight(grenGroup, new THREE.Vector3(0, 0, 0));
  const thrown = throwable(p);
  thrown.position.set(0, -0.022, -0.032);
  thrown.rotation.z = 0.26;
  grenGroup.add(thrown);
  arm(grenGroup, p, [0.29, -0.36, 0.262], [0.067, -0.098, 0.054], true, [0.037, -0.067, 0.018]);
  hand(grenGroup, p, [0.004, -0.04, -0.016], [0.22, -0.57, 0.15], 1);
  grenGroup.traverse((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
  });
  grenGroup.visible = false;
  const grenade: HandModel = {
    group: grenGroup,
    flash: gFx.flash,
    muzzleLight: gFx.muzzleLight,
    muzzleNode: gFx.muzzleNode,
    thrown,
    hip: new THREE.Vector3(0.157, -0.147, -0.358),
    raised: new THREE.Vector3(0, 0, -0.39),
    hipRot: new THREE.Euler(0.03, 0.05, 0.03),
    raisedRot: new THREE.Euler(0, 0, 0),
  };

  return { primary, sidearm, rpg, grenade };
}
