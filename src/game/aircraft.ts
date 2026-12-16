import * as THREE from "three";
import { box, contact, joint, oval, piece, segment, skin, type Vec } from "./forms";
import { glassMat, matte, wheel } from "./vehicles";
import { getTextures } from "./textures";
import { cloneGltfScene, normalizeModel, type LoadedModels } from "./assets3d";

const pi = Math.PI;
const along: Vec = [pi / 2, 0, 0];

function cabin(group: THREE.Group, base: Vec, radius: Vec, rows: [number, number][], divisions: number) {
  const glass = glassMat().clone();
  glass.side = THREE.DoubleSide;
  const frame = matte(0x35393a, 0.58, 0.48);
  const point = (u: number, v: number): Vec => [
    base[0] + Math.sin(u) * Math.cos(v) * radius[0],
    base[1] + Math.sin(v) * radius[1],
    base[2] + Math.cos(u) * Math.cos(v) * radius[2],
  ];
  for (const [bottom, top] of rows) {
    for (let i = 0; i < divisions; i++) {
      const left = (i / divisions - 0.5) * 2.53 + 0.016;
      const right = left + 2.53 / divisions - 0.032;
      const coords: number[] = [];
      const faces: number[] = [];
      const uv: number[] = [];
      for (let v = 0; v <= 4; v++) {
        for (let u = 0; u <= 5; u++) {
          coords.push(...point(left + ((right - left) * u) / 5, bottom + ((top - bottom) * v) / 4));
          uv.push(u / 5, v / 4);
          const k = v * 6 + u;
          if (v < 4 && u < 5) faces.push(k, k + 1, k + 6, k + 6, k + 1, k + 7);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(faces);
      geo.computeVertexNormals();
      piece(group, glass, geo, [0, 0, 0]);
      segment(group, frame, point(left, bottom), point(left, top), radius[0] * 0.012);
    }
  }
}

function navLight(parent: THREE.Object3D, pos: Vec, color: number, radius: number, glowSize = 8) {
  const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const bulb = oval(parent as THREE.Group, material, pos, [radius, radius, radius]);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getTextures().softDot,
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.72,
    }),
  );
  glow.scale.setScalar(glowSize);
  bulb.add(glow);
  return bulb;
}

function rotorDisc() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.translate(256, 256);
  for (let j = 0; j < 5; j++) {
    ctx.rotate((2 * pi) / 5);
    for (let k = 0; k < 55; k++) {
      ctx.rotate(0.008);
      ctx.fillStyle = `rgba(28,32,34,${0.016 + k * 0.003})`;
      ctx.fillRect(5, -1, 249, 2.55);
    }
    ctx.rotate(-0.44);
  }
  return new THREE.CanvasTexture(c);
}

export interface Helicopter {
  group: THREE.Group;
  mainRotor: THREE.Object3D;
  tailRotor: THREE.Object3D;
  beacons: THREE.Mesh[];
  rocketPods: THREE.Vector3[];
}

/** Build authentic Mil Mi-17 / Mi-8MT helicopter from GLB (with optional gunship stub wings & B-8V20 rocket pods!) */
export function buildMi8(models?: LoadedModels, armed = true): Helicopter {
  if (models?.mi17) {
    const g = new THREE.Group();
    const model = cloneGltfScene(models.mi17);
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
        if (o.material instanceof THREE.MeshStandardMaterial) {
          const m = o.material.clone();
          if (m.name === "Body1Mtl") {
            m.color.multiplyScalar(0.84);
            m.roughness = 0.6;
            m.metalness = 0.25;
          }
          o.material = m;
        }
      }
    });
    // Normalize real Mi-17 length to ~18.5 m (excluding rotors)
    model.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(model);
    const sz = fullBox.getSize(new THREE.Vector3());
    const maxHoriz = Math.max(sz.x, sz.z);
    const s = 21.5 / Math.max(0.001, maxHoriz);
    model.scale.setScalar(s);
    // Align nose forward along +Z (mi17.glb tail rotor is at +Z = 4.292 -> rotate 180 deg so nose points +Z!)
    model.rotation.y = pi;
    model.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(model);
    const center = b2.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -b2.min.y, -center.z);
    g.add(model);

    const mainRotor = model.getObjectByName("ROTOR_MAIN") ?? new THREE.Group();
    const tailRotor = model.getObjectByName("ROTOR_TAIL") ?? new THREE.Group();

    // Add translucent spinning rotor disc blur right under the main rotor hub
    const blur = new THREE.MeshBasicMaterial({
      map: rotorDisc(),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.42,
    });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(20.5, 20.5), blur);
    disc.rotation.x = pi / 2;
    disc.position.y = 0.05;
    mainRotor.add(disc);

    // Optional Mi-8AMTSh stub wings + B-8V20 20-tube rocket pods for combat gunship action!
    const rocketPods: THREE.Vector3[] = [];
    if (armed) {
      const podMat = matte(0x3a4337, 0.56, 0.35, true);
      const dark = matte(0x16191c, 0.72, 0.4);
      for (const side of [-1, 1]) {
        box(g, podMat, [side * 2.15, 2.35, 1.2], [1.9, 0.16, 0.7], 0.04, [0, 0, -side * 0.12]);
        segment(g, podMat, [side * 2.65, 1.85, 0.3], [side * 2.65, 1.85, 2.2], 0.28, 0.28, 16);
        segment(g, dark, [side * 2.65, 1.85, 2.2], [side * 2.65, 1.85, 2.3], 0.25, 0.25, 16);
        rocketPods.push(new THREE.Vector3(side * 2.65, 1.85, 2.5));
      }
    }

    const beacons = [
      navLight(g, [0, 4.9, -9.2], 0xff3b1a, 0.11, 7),
      navLight(g, [0, 0.9, 0.2], 0xff5a2c, 0.09, 6),
    ];
    navLight(g, [-1.9, 1.6, 1.0], 0xff4938, 0.08, 6);
    navLight(g, [1.9, 1.6, 1.0], 0x7eff96, 0.08, 6);
    navLight(g, [0, 1.35, 6.2], 0xfff0cc, 0.16, 11);

    return { group: g, mainRotor, tailRotor, beacons, rocketPods };
  }

  // Fallback procedural Mi-8MT
  const g = new THREE.Group();
  const paint = matte(0x6e7b68, 0.62, 0.22, true);
  const panels = matte(0x4b5448, 0.64, 0.25, true);
  const dark = matte(0x252d2f, 0.7, 0.35);
  const tire = matte(0x151719, 0.93, 0);
  const edge = matte(0x454b4b, 0.47, 0.62);
  const stripe = matte(0xbbb6a4, 0.7, 0.21);

  piece(
    g,
    paint,
    skin(
      [
        [-4.91, 0.31, 0.35, 0, -0.43],
        [-4.6, 0.77, 0.72, 0, -0.28],
        [-4.1, 1.12, 1.04, 0, -0.11],
        [-3.33, 1.42, 1.33],
        [-2.59, 1.54, 1.52],
        [-1.32, 1.56, 1.53],
        [0.1, 1.56, 1.53],
        [1.3, 1.54, 1.52],
        [2.08, 1.48, 1.48],
      ],
      30,
    ),
    [0, 0, 0],
    along,
  );
  oval(g, paint, [0, 0, 2.03], [1.51, 1.5, 2.49], undefined, 32);
  cabin(g, [0, 0, 2.03], [1.539, 1.537, 2.54], [[0.033, 0.78], [-0.38, -0.046]], 6);
  oval(g, panels, [0, -0.96, 0.06], [1.29, 0.63, 3.57], undefined, 20);
  box(g, paint, [0, 1.22, -0.2], [2.32, 0.93, 3.86], 0.27);
  box(g, panels, [0, 1.57, -0.26], [1.57, 0.65, 2.55], 0.24);
  segment(g, edge, [0, 1.61, 0], [0, 2.53, 0], 0.29, 0.21, 16);
  const rocketPods: THREE.Vector3[] = [];
  for (const side of [-1, 1]) {
    segment(g, paint, [side * 0.64, 1.54, -1.57], [side * 0.64, 1.54, 2.12], 0.46, 0.494, 20);
    wheel(g, side * 1.94, -1.93, -0.49, 0.481, 0.268, tire, panels);
    wheel(g, side * 0.158, -1.99, 2.91, 0.31, 0.15, tire, edge);
    if (armed) {
      box(g, panels, [side * 2.1, -0.1, 0.2], [1.8, 0.15, 0.6], 0.04);
      segment(g, dark, [side * 2.6, -0.45, -0.6], [side * 2.6, -0.45, 1.2], 0.26, 0.26, 14);
      rocketPods.push(new THREE.Vector3(side * 2.6, -0.45, 1.5));
    }
  }
  segment(g, paint, [0, 0.25, -4], [0, 1.28, -11.34], 0.77, 0.24, 22);
  segment(g, stripe, [0, 1.044, -9.63], [0, 1.09, -9.95], 0.378, 0.352, 16);
  const tailRotor = joint(g, [-0.265, 3.04, -11.77]);
  for (let i = 0; i < 3; i++) {
    const blade = joint(tailRotor, [0, 0, 0]);
    blade.rotation.x = (i * 2 * pi) / 3;
    box(blade, dark, [0, 1.06, 0], [0.038, 2.08, 0.186], 0.01);
  }
  const mainRotor = joint(g, [0, 2.49, 0]);
  const bladeMaterial = new THREE.MeshBasicMaterial({ color: 0x151819, transparent: true, opacity: 0.47, depthWrite: false });
  for (let i = 0; i < 5; i++) {
    const blade = joint(mainRotor, [0, 0, 0]);
    blade.rotation.y = (i * 2 * pi) / 5;
    box(blade, bladeMaterial, [5.24, 0, 0], [8.61, 0.047, 0.364], 0.019).castShadow = false;
  }
  const blur = new THREE.MeshBasicMaterial({ map: rotorDisc(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.52 });
  piece(mainRotor, blur, new THREE.PlaneGeometry(19.18, 19.18), [0, 0.03, 0], along).castShadow = false;
  const beacons = [navLight(g, [0, 3.56, -12.01], 0xff3d1a, 0.074), navLight(g, [0, -1.57, 0.22], 0xff653d, 0.066)];
  return { group: g, mainRotor, tailRotor, beacons, rocketPods };
}

export interface JetRig {
  group: THREE.Group;
  afterburner: THREE.Sprite;
}

/** Build low-altitude combat attack jet from GLB with properly aligned nose (+Z) & afterburner glow */
export function buildAttackJet(models?: LoadedModels): JetRig {
  const g = new THREE.Group();
  if (models?.jet) {
    const jet = cloneGltfScene(models.jet);
    jet.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
        if (o.material instanceof THREE.MeshStandardMaterial) {
          const m = o.material.clone();
          m.color.multiplyScalar(0.76);
          m.roughness = 0.48;
          m.metalness = 0.35;
          o.material = m;
        }
      }
    });
    // Verified binary node coordinates of l159.glb: Nose is at -X (-4.5), Exhaust is at +X (+4.61)!
    // Rotate +PI/2 around Y so Nose points straight +Z (forward) and Exhaust points straight -Z (rear)!
    jet.rotation.y = pi / 2;
    jet.updateMatrixWorld(true);
    normalizeModel(jet, 14.5, "z");
    g.add(jet);
  } else {
    const body = matte(0x4f5658, 0.52, 0.35, true);
    segment(g, body, [0, 0, -6], [0, 0, 6], 0.45, 0.65, 16);
    box(g, body, [0, 0.1, 0], [11.5, 0.18, 2.8], 0.05);
    box(g, body, [0, 1.3, -4.8], [0.22, 2.8, 2.2], 0.04);
  }
  // Outer orange afterburner + crisp inner diamond glow right behind the tail exhaust (-Z)
  const ab = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getTextures().flash,
      color: 0xffa040,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ab.position.set(0, -0.1, -7.2);
  ab.scale.set(2.8, 2.8, 1);
  g.add(ab);
  return { group: g, afterburner: ab };
}

// Smoothly tapered airfoils, with a narrow trailing edge and upswept tips.
function wings(parent: THREE.Group, mat: THREE.Material, center: Vec, span: number, chord: number, sweep: number) {
  const rings: Parameters<typeof skin>[0] = [];
  for (const fraction of [-1, -0.996, -0.95, -0.58, -0.22, 0, 0.22, 0.58, 0.95, 0.996, 1]) {
    const f = Math.abs(fraction);
    const cap = f === 1 ? 0 : 1;
    const size = chord * (0.5 - 0.32 * f) * cap;
    rings.push([(fraction * span) / 2, size * 0.101, size, -0.013 * span * f, -sweep * f]);
  }
  const geo = skin(rings, 18);
  const attr = geo.getAttribute("position");
  for (let i = 0; i < attr.count; i++) {
    const f = Math.abs((attr.getY(i) * 2) / span);
    const z = (attr.getZ(i) + sweep * f) / chord;
    attr.setX(i, attr.getX(i) * (1 + 0.89 * z));
  }
  geo.computeVertexNormals();
  piece(parent, mat, geo, center, [0, 0, -pi / 2]);
}

function transport(big: boolean) {
  const g = new THREE.Group();
  const paint = matte(big ? 0xd9dada : 0xb8bdb9, 0.54, 0.21, true);
  const lining = matte(big ? 0xbec2c7 : 0x929da1, 0.51, 0.33, true);
  const accent = matte(big ? 0x386792 : 0x62746d, 0.64, 0.22);
  const dark = matte(0x161d21, 0.74, 0.35);
  const hub = matte(0x636a70, 0.51, 0.56);
  const tire = matte(0x131619, 0.92, 0.05);
  const radius = big ? 3.46 : 2.45;
  const half = big ? 35 : 22;
  const span = big ? 79 : 48;
  const height = radius + 1.98;
  const nose = half - 1.83 * radius;
  const aft = -half + 0.86 * radius;
  const wy = height + radius * 0.81;
  const sweep = span * 0.119;
  const wingZ = big ? 4.27 : 2;
  const body = skin(
    [
      [-half, 0.018, 0.018, 0, -1.03],
      [aft, 0.26, 0.25, 0, -0.91],
      [-half * 0.74, 0.57, 0.53, 0, -0.54],
      [-half * 0.53, 0.89, 0.86, 0, -0.18],
      [-half * 0.4, 1, 0.992],
      [-half * 0.18, 1, 1],
      [0, 1, 1],
      [half * 0.27, 1, 1],
      [nose, 1, 1],
    ],
    44,
  );
  body.scale(radius, 1, radius);
  piece(g, paint, body, [0, height, 0], along);
  oval(g, paint, [0, height, nose], [radius, radius, 1.83 * radius], undefined, 40);
  cabin(g, [0, height, nose], [radius * 1.016, radius * 1.012, 1.862 * radius], [[0.25, 0.56]], 8);
  wings(g, paint, [0, wy, wingZ], span, radius * 3.16, sweep);
  for (const sign of [-1, 1]) {
    const length = nose + half * 0.4;
    const cx = sign * radius;
    box(g, accent, [cx, height - 0.08 * radius, nose - length / 2], [0.028, 0.17 * radius, length]);
    box(g, hub, [cx * 0.997, height + 0.072 * radius, nose - length / 2], [0.024, 0.028 * radius, length]);
    if (big) {
      const decal = new THREE.MeshBasicMaterial({ map: getTextures().mriya, transparent: true, depthWrite: false });
      piece(g, decal, new THREE.PlaneGeometry(10, 1.9), [cx * 1.004, height + radius * 0.31, nose - 5.1], [0, (sign * pi) / 2, 0]).castShadow = false;
    }
    const x = sign * (big ? span * 0.146 : 0);
    if (big || sign === 1) {
      const finHeight = big ? 10.13 : 7.65;
      const tailY = height + radius * 0.78;
      const tailZ = aft + radius * 0.84;
      piece(
        g,
        paint,
        skin(
          [
            [0, 0.42, 3.9],
            [1, 0.31, 3.4, 0, -0.5],
            [finHeight * 0.87, 0.17, 1.72, 0, -3.14],
            [finHeight, 0.12, 1.51, 0, -3.61],
            [finHeight + 0.04, 0, 0, 0, -3.61],
          ],
          16,
        ),
        [x, tailY, tailZ],
      );
      if (sign === 1) wings(g, paint, [0, tailY + (big ? 1.16 : finHeight - 0.62), tailZ - (big ? 0.55 : 3.4)], span * 0.369, 4.3, 1.61);
    }
    oval(g, lining, [cx * 0.858, height - radius * 0.72, 0], [1.16, 1.1, half * 0.38], undefined, 20);
    navLight(g, [sign * span * 0.494, wy + span * 0.012, wingZ - sweep], sign === 1 ? 0x78f696 : 0xff5745, 0.13);
    const engines = big ? [0.177, 0.284, 0.393] : [0.176, 0.338];
    for (const frac of engines) {
      const ex = sign * frac * span;
      const r = big ? 1.18 : 1.024;
      const z = wingZ - 2 * frac * sweep + radius * 0.87;
      const y = wy - 1.75 * r;
      box(g, paint, [ex, y + r * 1.272, z - 1.02], [r * 0.566, r * 1.56, 3.65], 0.24, [0.22, 0, 0]);
      piece(g, lining, skin([[-2.17, 0.72, 0.72], [-1.39, 0.93, 0.93], [0.34, 1, 1], [1.82, 0.99, 0.99], [2.16, 0.93, 0.93]], 20).scale(r, 1, r), [ex, y, z], along);
      segment(g, dark, [ex, y, z - 2.59], [ex, y, z - 2.02], 0.51 * r, 0.73 * r, 16);
      segment(g, dark, [ex, y, z + 1.98], [ex, y, z + 2.14], r * 0.93, r * 0.91, 24);
    }
    const rows = big ? 6 : 4;
    for (let j = 0; j < rows; j++) {
      const z = (j - (rows - 1) * 0.5) * 1.18;
      const lx = sign * (radius + 0.31);
      segment(g, hub, [lx, 0.49, z], [lx * 0.92, 2.22, z], 0.102, 0.141);
      for (const d of [-1, 1]) wheel(g, lx + d * 0.225, 0.546, z, 0.533, 0.321, tire, hub);
    }
    wheel(g, sign * 0.252, 0.478, nose - 1.19, 0.47, 0.34, tire, hub);
    contact(g, 3, rows * 1.6, 0.66).position.x = sign * (radius + 0.31);
  }
  contact(g, radius * 5, half * 2.1, 0.52);
  contact(g, span * 1.09, 12, 0.27).position.z = wingZ;
  return g;
}

export function buildMriya() { return transport(true); }
export function buildIl76() { return transport(false); }
