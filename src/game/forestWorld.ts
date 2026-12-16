import * as THREE from "three";
import { getTextures, cloneTex } from "./textures";
import { groundMaterial } from "./surface";
import { buildWreck, rb } from "./vehicles";
import { canvasMap } from "./maps";
import { box, segment } from "./forms";
import type { QualityPreset } from "./types";
import type { LoadedModels } from "./assets3d";
import type { Collider, World } from "./world";

export const FOREST_POI = {
  start: new THREE.Vector3(-4, 0, -182),
  outpost1: new THREE.Vector3(-12, 0, -96),
  crossroads: new THREE.Vector3(6, 0, 6),
  eastBelt: new THREE.Vector3(106, 0, 26),
  extract: new THREE.Vector3(106, 0, 26),
};

const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Continuous rolling agricultural steppe heightfield — gentle hills, subtle berms, crisp outer ridges */
export function forestHeightAt(x: number, z: number): number {
  const distEdge = Math.max(0, Math.hypot(x * 0.85, z * 0.9) - 210);
  const rim = THREE.MathUtils.smoothstep(distEdge, 0, 320);
  const gentle =
    Math.sin(x * 0.011 + 0.5) * Math.cos(z * 0.009 - 0.3) * 1.45 +
    Math.sin(x * 0.024 - z * 0.019) * 0.45;
  // Flatten main dirt roads slightly so vehicles & wrecks sit flush
  const roadX = Math.abs(x + 4 + Math.sin(z * 0.012) * 8);
  const roadZ = Math.abs(z - 8 - Math.sin(x * 0.014) * 6);
  const flatRoad = Math.min(THREE.MathUtils.smoothstep(roadX, 4, 15), THREE.MathUtils.smoothstep(roadZ, 4, 15));
  const hills =
    rim * (Math.sin(x * 0.006 + 1.2) * Math.cos(z * 0.005) * 26 + Math.sin(x * 0.013 + z * 0.009) * 8 + 14);
  return gentle * flatRoad + hills;
}

/** Shared footprint definitions so minimap & foliage match 1:1 */
export const FOREST_BELTS: { x0: number; z0: number; x1: number; z1: number; width: number }[] = [
  // Entry tree belt behind player
  { x0: -260, z0: -212, x1: 240, z1: -206, width: 22 },
  // Belt 1: Outpost "Север" (split by dirt road around x=-4)
  { x0: -230, z0: -102, x1: -15, z1: -98, width: 18 },
  { x0: 14, z0: -98, x1: 230, z1: -94, width: 18 },
  // Western flank windbreak
  { x0: -115, z0: -180, x1: -108, z1: 110, width: 20 },
  // Central crossroads flanking belts
  { x0: -100, z0: 32, x1: -16, z1: 36, width: 19 },
  { x0: 24, z0: -12, x1: 88, z1: -8, width: 16 },
  // Eastern strongpoint deep treeline ("Опушка")
  { x0: 96, z0: -90, x1: 102, z1: 2, width: 16 },
  { x0: 122, z0: -35, x1: 132, z1: 120, width: 22 },
  { x0: 35, z0: 76, x1: 220, z1: 84, width: 20 },
  // Outer forest rim
  { x0: -260, z0: 150, x1: 260, z1: 156, width: 32 },
  { x0: -240, z0: -180, x1: -232, z1: 155, width: 30 },
  { x0: 235, z0: -180, x1: 245, z1: 155, width: 30 },
];

export const FOREST_CRATERS: [number, number, number][] = [
  [-22, -148, 3.6], [16, -138, 4.4], [-48, -128, 3.2], [38, -120, 5.0],
  [-18, -68, 4.2], [28, -56, 3.5], [-44, -42, 4.8], [52, -32, 3.9],
  [-6, -34, 2.8], [18, 22, 4.5], [-30, 14, 3.8], [64, 18, 4.6],
  [84, 38, 4.1], [116, 48, 3.5], [78, -28, 4.2], [-66, -18, 3.7],
  [44, 54, 4.8], [-2, -162, 3.1], [62, -72, 4.0], [-74, -84, 4.2],
];

function woodTex() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#5c4632";
  ctx.fillRect(0, 0, 256, 256);
  const r = rng(4242);
  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = r() < 0.5 ? "rgba(40,28,18,0.32)" : "rgba(120,96,68,0.2)";
    ctx.fillRect(0, y, 256, 1 + r() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function brickTex() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6e4e3f";
  ctx.fillRect(0, 0, 256, 256);
  const r = rng(9911);
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const shade = 0.72 + r() * 0.45;
      ctx.fillStyle = `rgb(${Math.floor(124 * shade)}, ${Math.floor(66 * shade)}, ${Math.floor(52 * shade)})`;
      ctx.fillRect(col * 32 + off + 1, row * 16 + 1, 30, 14);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function camoNetTex() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  const r = rng(7741);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = ["#3f4c30", "#556039", "#69603e", "#2d3824"][Math.floor(r() * 4)];
    ctx.beginPath();
    ctx.ellipse(r() * 256, r() * 256, 8 + r() * 14, 4 + r() * 8, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildForestWorld(quality: QualityPreset, models?: LoadedModels): World {
  const T = getTextures();
  const root = new THREE.Group();
  const solid = new THREE.Group();
  const fx = new THREE.Group();
  root.add(solid, fx);
  const colliders: Collider[] = [];
  const crates: THREE.Vector3[] = [];
  const animators: ((t: number, dt: number) => void)[] = [];
  const r = rng(20240224);

  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const addAabb = (x: number, z: number, w: number, d: number, ry: number, top: number, bottom = -2) => {
    const cs = Math.abs(Math.cos(ry));
    const sn = Math.abs(Math.sin(ry));
    const ex = (w / 2) * cs + (d / 2) * sn;
    const ez = (w / 2) * sn + (d / 2) * cs;
    colliders.push({ minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, minY: bottom, maxY: top });
  };
  const addM = (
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
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /* --------------------------- rolling steppe terrain --------------------------- */
  const terrainGeo = new THREE.PlaneGeometry(1400, 1400, 150, 150);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let y = forestHeightAt(x, z);

      // Carve subtle concave depressions for shell craters
      let craterDark = 1.0;
      for (const [cx, cz, cr] of FOREST_CRATERS) {
        const d = Math.hypot(x - cx, z - cz);
        if (d < cr * 1.45) {
          const k = d / cr;
          if (k < 1.0) {
            y -= (1 - k * k) * cr * 0.24;
            craterDark = Math.min(craterDark, 0.28 + 0.55 * k);
          } else {
            y += Math.sin(((k - 1) / 0.45) * Math.PI) * 0.22;
            craterDark = Math.min(craterDark, 0.65);
          }
        }
      }
      pos.setY(i, y);

      // Authentic field patchwork: dark plowed chernozem, golden stubble wheat, damp grassy strips!
      const fieldX = Math.floor((x + 600) / 95);
      const fieldZ = Math.floor((z + 600) / 88);
      const checker = (fieldX * 3 + fieldZ * 5) % 4;
      const noise = Math.sin(x * 0.031 + z * 0.023) * 0.5 + Math.cos(x * 0.071 - z * 0.05) * 0.3;

      let crR = 0.72;
      let crG = 0.78;
      let crB = 0.52;
      if (checker === 0) {
        // Golden dry stubble winter field
        crR = 1.02;
        crG = 0.87;
        crB = 0.56;
      } else if (checker === 1) {
        // Dark plowed chernozem soil with furrows
        const furrow = 0.86 + 0.14 * Math.sin(x * 0.9);
        crR = 0.48 * furrow;
        crG = 0.41 * furrow;
        crB = 0.31 * furrow;
      } else if (checker === 2) {
        // Muddy olive meadow
        crR = 0.66;
        crG = 0.74;
        crB = 0.46;
      } else {
        // Late-autumn pale grass
        crR = 0.88;
        crG = 0.81;
        crB = 0.58;
      }

      // Darken under tree belts
      for (const b of FOREST_BELTS) {
        const minX = Math.min(b.x0, b.x1) - b.width * 0.6;
        const maxX = Math.max(b.x0, b.x1) + b.width * 0.6;
        const minZ = Math.min(b.z0, b.z1) - b.width * 0.6;
        const maxZ = Math.max(b.z0, b.z1) + b.width * 0.6;
        if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
          crR *= 0.62;
          crG *= 0.68;
          crB *= 0.58;
          break;
        }
      }

      // Muddy central tractor road tint
      const roadX = Math.abs(x + 4 + Math.sin(z * 0.012) * 8);
      const roadZ = Math.abs(z - 8 - Math.sin(x * 0.014) * 6);
      if (roadX < 4.8 || roadZ < 4.2) {
        const m = roadX < 4.8 ? 1 - roadX / 5.2 : 1 - roadZ / 4.6;
        crR = THREE.MathUtils.lerp(crR, 0.55, m * 0.85);
        crG = THREE.MathUtils.lerp(crG, 0.45, m * 0.85);
        crB = THREE.MathUtils.lerp(crB, 0.34, m * 0.85);
      }

      col.setRGB(
        THREE.MathUtils.clamp((crR + noise * 0.06) * craterDark, 0.1, 1),
        THREE.MathUtils.clamp((crG + noise * 0.06) * craterDark, 0.1, 1),
        THREE.MathUtils.clamp((crB + noise * 0.04) * craterDark, 0.08, 1),
      );
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    terrainGeo.computeVertexNormals();
  }
  const terrainMat = groundMaterial("soil", quality.shadow > 0, 320);
  addM(solid, terrainGeo, terrainMat, 0, 0, 0, 0, 0, 0, false);

  /* -------------------------- dirt track ribbon overlays -------------------------- */
  const trackMat = groundMaterial("track", quality.shadow > 0, 1);
  trackMat.polygonOffset = true;
  trackMat.polygonOffsetFactor = -2;
  const makeRoad = (pts: [number, number][], width: number) => {
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
      const [ox, oz] = pts[Math.max(0, i - 1)];
      const dx = nx - ox;
      const dz = nz - oz;
      const l = Math.hypot(dx, dz) || 1;
      const rx = (-dz / l) * (width / 2);
      const rz = (dx / l) * (width / 2);
      const yL = forestHeightAt(px - rx, pz - rz) + 0.06;
      const yR = forestHeightAt(px + rx, pz + rz) + 0.06;
      verts.push(px - rx, yL, pz - rz, px + rx, yR, pz + rz);
      uvs.push(0, i * 0.9, 1, i * 0.9);
      if (i > 0) {
        const k = i * 2;
        idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    addM(fx, geo, trackMat, 0, 0, 0, 0, 0, 0, false);
  };
  const nsPts: [number, number][] = [];
  for (let z = -220; z <= 160; z += 12) nsPts.push([-4 - Math.sin(z * 0.012) * 8, z]);
  makeRoad(nsPts, 7.6);
  const ewPts: [number, number][] = [];
  for (let x = -180; x <= 180; x += 12) ewPts.push([x, 8 + Math.sin(x * 0.014) * 6]);
  makeRoad(ewPts, 6.4);

  /* -------------------------- materials for fortifications -------------------------- */
  const logMat = std({ map: cloneTex(woodTex(), 2, 1), roughness: 0.92 });
  const plankMat = std({ map: cloneTex(woodTex(), 1, 2), color: 0xbda88e, roughness: 0.9 });
  const bagMat = std({ map: cloneTex(T.sandbag, 1, 1), roughness: 0.96 });
  const brickMat = std({ map: cloneTex(brickTex(), 2, 1.4), roughness: 0.92 });
  const roofMat = std({ map: cloneTex(T.corrugated, 3, 2), color: 0x676b69, roughness: 0.72, metalness: 0.35, side: THREE.DoubleSide });
  const netMat = std({ map: camoNetTex(), alphaTest: 0.3, transparent: true, side: THREE.DoubleSide, roughness: 0.95 });
  const wireMat = std({ color: 0x3b3e3d, roughness: 0.55, metalness: 0.75 });
  const concMat = std({ color: 0xc2bcb0, roughness: 0.92, map: cloneTex(T.concrete, 0.5, 0.5) });
  const crateM = std({ color: 0x45543c, roughness: 0.74, metalness: 0.16, map: cloneTex(T.metal, 1, 1) });
  const medM = std({ color: 0x8f332c, roughness: 0.65 });
  const whiteM = std({ color: 0xe6e2d5, roughness: 0.6 });

  const bagGeo = rb(0.68, 0.27, 0.4, 0.11, 1);
  const bagMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const buildSandbagWall = (x: number, z: number, len: number, ry: number, layers = 4) => {
    const n = Math.max(2, Math.round(len / 0.66));
    const baseY = forestHeightAt(x, z);
    for (let layer = 0; layer < layers; layer++) {
      const off = layer % 2 === 0 ? 0 : 0.33;
      for (let i = 0; i < n; i++) {
        const lx = -len / 2 + 0.33 + i * 0.66 + off;
        const lz = (layer % 2 === 0 ? 0 : 0.16) + (r() - 0.5) * 0.06;
        const wx = x + Math.cos(ry) * lx + Math.sin(ry) * lz;
        const wz = z + Math.sin(ry) * lx - Math.cos(ry) * lz;
        dummy.position.set(wx, baseY + 0.13 + layer * 0.24, wz);
        dummy.rotation.set((r() - 0.5) * 0.08, ry + (r() - 0.5) * 0.12, (r() - 0.5) * 0.06);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bagMats.push(dummy.matrix.clone());
      }
    }
    addAabb(x, z, len, 0.9, ry, baseY + layers * 0.24 + 0.15);
  };

  /* -------------------------- timber dugout bunker (блиндаж) -------------------------- */
  const buildDugout = (x: number, z: number, ry: number) => {
    const y = forestHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    solid.add(g);
    // Floor planks
    addM(g, new THREE.BoxGeometry(6.8, 0.16, 4.4), plankMat, 0, 0.08, 0);
    // Log walls with firing slit facing -Z
    for (let k = 0; k < 5; k++) {
      const ly = 0.28 + k * 0.32;
      addM(g, new THREE.CylinderGeometry(0.18, 0.18, 6.8, 10), logMat, 0, ly, 2.0, 0, 0, Math.PI / 2);
      if (k < 3) addM(g, new THREE.CylinderGeometry(0.18, 0.18, 6.8, 10), logMat, 0, ly, -2.0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) {
        addM(g, new THREE.CylinderGeometry(0.18, 0.18, 4.4, 10), logMat, s * 3.2, ly, 0, Math.PI / 2, 0, 0);
      }
    }
    // Roof log deck + dirt mound + camouflage net overhang
    addM(g, rb(7.6, 0.45, 5.2, 0.15), logMat, 0, 2.05, 0);
    addM(g, rb(8.0, 0.55, 5.6, 0.25), std({ color: 0x4b4230, roughness: 0.98 }), 0, 2.45, 0);
    addM(g, new THREE.PlaneGeometry(9.4, 7.2), netMat, 0, 2.86, -0.5, -Math.PI / 2 + 0.05, 0, 0, false);
    // Side pillars
    for (const sx of [-3.1, -1.2, 1.2, 3.1]) box(g, logMat, [sx, 1.5, -2.0], [0.24, 1.0, 0.24]);
    addAabb(x, z, 6.8, 4.2, ry, y + 2.8);
    // Entrance sandbag wings
    const fxOff = Math.sin(ry) * -3.2;
    const fzOff = Math.cos(ry) * -3.2;
    buildSandbagWall(x + fxOff - Math.cos(ry) * 2.2, z + fzOff + Math.sin(ry) * 2.2, 3.4, ry, 4);
    buildSandbagWall(x + fxOff + Math.cos(ry) * 2.2, z + fzOff - Math.sin(ry) * 2.2, 3.4, ry, 4);
  };

  /* -------------------------- fortified trench lines -------------------------- */
  const buildTrench = (x: number, z: number, len: number, ry: number) => {
    const y = forestHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    solid.add(g);
    // Duckboard wood floor
    addM(g, new THREE.BoxGeometry(len, 0.12, 1.9), plankMat, 0, 0.06, 0, 0, 0, 0, false);
    // Retaining wood walls + barbed wire coil in front
    for (let i = 0; i < Math.floor(len / 2.2); i++) {
      const px = -len / 2 + 1.1 + i * 2.2;
      box(g, logMat, [px, 0.55, -1.1], [0.16, 1.25, 0.16]);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.03, 5, 16), wireMat);
      coil.position.set(px, 0.42, -2.5);
      coil.rotation.set(0.3, i * 0.5, 0);
      fx.add(coil); // decorative
      coil.position.set(
        x + Math.cos(ry) * px + Math.sin(ry) * -2.5,
        y + 0.4,
        z + Math.sin(ry) * px - Math.cos(ry) * -2.5,
      );
    }
    buildSandbagWall(x + Math.sin(ry) * -1.15, z - Math.cos(ry) * -1.15, len, ry, 4);
  };

  /* -------------------- Outpost 1: Блокпост «Север» -------------------- */
  buildDugout(-26, -98, 0.12);
  buildSandbagWall(-12, -104, 8, 0.05, 5);
  buildSandbagWall(8, -103, 7, -0.18, 4);
  buildTrench(26, -96, 14, -0.06);
  // Concrete road blocks (dragons teeth / jersey barriers)
  for (const [bx, bz, ry] of [[-7, -108, 0.15], [3, -108, -0.1], [-1, -112, 0.3], [2, -102, 0]] as const) {
    const by = forestHeightAt(bx, bz);
    addM(solid, rb(2.4, 0.95, 0.65, 0.08), concMat, bx, by + 0.48, bz, 0, ry, 0);
    addAabb(bx, bz, 2.4, 0.65, ry, by + 1.0);
  }

  /* --------------- Outpost 2: Опорник «Перекрёсток» & Ruined Farmstead --------------- */
  buildDugout(22, 16, -0.8);
  buildTrench(-26, 22, 16, 0.2);
  buildSandbagWall(0, -14, 9, 0.04, 5);
  buildSandbagWall(14, -2, 7.5, 1.35, 5);
  buildSandbagWall(-18, -6, 8, -0.5, 4);

  // Ruined brick farmstead walls (разбитый хутор)
  const buildRuin = (hx: number, hz: number, ry: number) => {
    const y = forestHeightAt(hx, hz);
    const g = new THREE.Group();
    g.position.set(hx, y, hz);
    g.rotation.y = ry;
    solid.add(g);
    addM(g, rb(11, 3.6, 0.45, 0.05), brickMat, 0, 1.8, -4);
    addM(g, rb(4.5, 2.8, 0.45, 0.05), brickMat, -3.2, 1.4, 4);
    addM(g, rb(0.45, 3.2, 8.2, 0.05), brickMat, -5.3, 1.6, 0);
    addM(g, rb(0.45, 2.2, 5.2, 0.05), brickMat, 5.3, 1.1, -1.5);
    // Collapsed corrugated roof leaning diagonally
    addM(g, rb(9.5, 0.16, 6.2, 0.04), roofMat, -0.8, 2.1, -0.5, 0.34, 0.05, 0.14);
    // Brick rubble piles
    for (let i = 0; i < 6; i++) {
      addM(g, rb(0.8 + r() * 0.9, 0.4 + r() * 0.4, 0.7 + r() * 0.8, 0.06), brickMat, (r() - 0.5) * 9, 0.25, 2 + r() * 3, r() * 0.3, r() * 3, r() * 0.3);
    }
    addAabb(hx + Math.sin(ry) * -4, hz - Math.cos(ry) * 4, 11, 0.7, ry, y + 3.6);
    addAabb(hx - Math.cos(ry) * 5.3, hz - Math.sin(ry) * 5.3, 0.7, 8.2, ry, y + 3.2);
  };
  buildRuin(-28, -22, 0.22);
  buildRuin(32, -52, -0.35);

  /* ---------------- Outpost 3: Рубеж «Восточная опушка» ---------------- */
  buildDugout(108, 22, 1.45);
  buildDugout(112, 44, 1.75);
  buildTrench(96, 26, 18, 1.52);
  buildTrench(94, 4, 15, 1.42);
  buildSandbagWall(84, 30, 8, 1.5, 5);
  buildSandbagWall(102, 56, 9, 0.3, 4);

  /* ----------------- Burned & Destroyed Armored Column ----------------- */
  const wrecks: { kind: "tank" | "bmp" | "truck"; x: number; z: number; ry: number; fire: boolean }[] = [
    { kind: "tank", x: -6, z: -64, ry: 0.25, fire: true },
    { kind: "bmp", x: 1, z: -38, ry: -0.3, fire: false },
    { kind: "truck", x: -12, z: -12, ry: 0.55, fire: true },
    { kind: "bmp", x: 52, z: 12, ry: 1.75, fire: true },
    { kind: "tank", x: 86, z: 8, ry: -1.4, fire: false },
  ];

  interface SmokePlume { sprites: THREE.Sprite[]; seeds: { o: number; dx: number; dz: number; s: number; ph: number }[]; base: THREE.Vector3; h: number; size: number }
  const smokes: SmokePlume[] = [];
  const fireGlow: { sprite: THREE.Sprite; halo: THREE.Sprite; ph: number }[] = [];

  for (const w of wrecks) {
    const wy = forestHeightAt(w.x, w.z);
    const obj = buildWreck(w.kind, w.kind === "tank", models);
    obj.position.set(w.x, wy, w.z);
    obj.rotation.y = w.ry;
    solid.add(obj);
    addAabb(w.x, w.z, 3.8, 7.2, w.ry, wy + 2.8);

    // Smoke column rising from every wreck (shared lightweight sprites!)
    const count = w.fire ? 12 : 7;
    const arr: THREE.Sprite[] = [];
    const seeds: SmokePlume["seeds"] = [];
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: T.smoke, color: w.fire ? 0x1a1816 : 0x3b3835, transparent: true, opacity: 0, depthWrite: false, fog: true }),
      );
      sp.renderOrder = 3;
      fx.add(sp);
      arr.push(sp);
      seeds.push({ o: r(), dx: (r() - 0.5) * 3, dz: (r() - 0.5) * 3, s: 0.65 + r() * 0.7, ph: r() * 6.28 });
    }
    smokes.push({ sprites: arr, seeds, base: new THREE.Vector3(w.x, wy + 1.8, w.z), h: w.fire ? 54 : 28, size: w.fire ? 7.8 : 4.5 });

    if (w.fire) {
      // ZERO PointLight shader recompiles! Warm additive flame core + soft outer amber halo billboard
      const flame = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: T.flash, color: 0xff8c30, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, toneMapped: false }),
      );
      flame.position.set(w.x, wy + 2.1, w.z);
      flame.scale.setScalar(5.0);
      fx.add(flame);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: T.smoke, color: 0xff6b20, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }),
      );
      halo.position.set(w.x, wy + 2.6, w.z);
      halo.scale.setScalar(16);
      fx.add(halo);
      fireGlow.push({ sprite: flame, halo, ph: r() * 6.28 });
    }
  }

  /* ---------------- Commit all instanced sandbags (no costly per-bag shadow pass!) ---------------- */
  const bagInst = new THREE.InstancedMesh(bagGeo, bagMat, bagMats.length);
  bagMats.forEach((m, i) => bagInst.setMatrixAt(i, m));
  bagInst.castShadow = false;
  bagInst.receiveShadow = true;
  bagInst.frustumCulled = false;
  solid.add(bagInst);

  /* ---------------- Dense Instanced Battlefield Clutter (ONLY 5 draw calls!) ---------------- */
  {
    const m4 = new THREE.Matrix4();
    const dObj = new THREE.Object3D();

    // 1. Shipping containers (real tactical cover at outposts & farmstead!)
    const contMat = std({ map: cloneTex(T.corrugated, 3, 2), roughness: 0.72, metalness: 0.28 });
    const contSpots: [number, number, number, number][] = [
      [-18, -108, 0.08, 0x45523b], [19, -91, -0.14, 0x3b4856],
      [-34, -84, 1.48, 0x6f4331], [28, 22, -0.5, 0x4a4d46],
      [-14, 30, 0.15, 0x6f4331], [-42, 4, 1.52, 0x3e4c36],
      [78, 18, 1.4, 0x47505a], [116, 12, 1.62, 0x5c4734],
      [94, 48, 0.4, 0x41503b], [64, -22, 0.85, 0x633e2f],
    ];
    const contInst = new THREE.InstancedMesh(rb(6.1, 2.6, 2.45, 0.04, 1), contMat, contSpots.length);
    const colTmp = new THREE.Color();
    contSpots.forEach(([x, z, ry, hex], i) => {
      const y = forestHeightAt(x, z);
      dObj.position.set(x, y + 1.3, z);
      dObj.rotation.set(0, ry, 0);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      contInst.setMatrixAt(i, dObj.matrix);
      contInst.setColorAt(i, colTmp.setHex(hex));
      addAabb(x, z, 6.1, 2.45, ry, y + 2.6);
    });
    contInst.castShadow = true;
    contInst.receiveShadow = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    solid.add(contInst);

    // 2. Concrete Dragon's Teeth & Jersey Barriers lining roads/approaches
    const teethMat = std({ color: 0xaba496, roughness: 0.94, map: cloneTex(T.concrete, 0.6, 0.6) });
    const teethPts: [number, number, number][] = [];
    for (const [bx, bz, ry] of [
      [-10, -140, 0.2], [4, -140, -0.1], [-14, -76, 0.4], [12, -74, -0.3],
      [-20, -28, 0.1], [24, -18, 0.25], [38, 0, 1.4], [46, 20, 1.4],
      [72, 22, 1.5], [72, 30, 1.5], [72, 38, 1.5], [88, -14, 0.4],
    ] as const) {
      for (let k = -1; k <= 1; k++) {
        teethPts.push([bx + Math.cos(ry) * k * 2.1, bz + Math.sin(ry) * k * 2.1, ry + (r() - 0.5) * 0.2]);
      }
    }
    const teethInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.68, 1.15, 4), teethMat, teethPts.length);
    teethPts.forEach(([x, z, ry], i) => {
      const y = forestHeightAt(x, z);
      dObj.position.set(x, y + 0.52, z);
      dObj.rotation.set(0, ry + Math.PI / 4, 0);
      dObj.scale.set(1, 0.92 + r() * 0.16, 1);
      dObj.updateMatrix();
      teethInst.setMatrixAt(i, dObj.matrix);
      addAabb(x, z, 1.1, 1.1, ry, y + 1.05);
    });
    teethInst.receiveShadow = true;
    teethInst.castShadow = true;
    solid.add(teethInst);

    // 3. Rusted 200L oil drums clustered around trenches, containers & farmsteads
    const drumMat = std({ color: 0xffffff, roughness: 0.62, metalness: 0.55 });
    const drumAnchor = [
      [-18, -101], [20, -96], [-28, -94], [-22, -20], [28, -48], [18, 14],
      [-24, 18], [52, 8], [86, 26], [104, 24], [108, 42], [-10, -168],
      [-6, -152], [8, -42], [-14, -15], [76, 14],
    ];
    const drumCount = drumAnchor.length * 4;
    const drumInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.92, 10), drumMat, drumCount);
    const drumPalette = [0x6e3a29, 0x3b4938, 0x3a4a5b, 0x4d4339, 0x7c542b];
    let di = 0;
    for (const [ax, az] of drumAnchor) {
      for (let k = 0; k < 4; k++) {
        const dx = ax + (r() - 0.5) * 7.5;
        const dz = az + (r() - 0.5) * 7.5;
        const dy = forestHeightAt(dx, dz);
        const tipped = k === 3 && r() < 0.45;
        dObj.position.set(dx, dy + (tipped ? 0.3 : 0.46), dz);
        dObj.rotation.set(tipped ? Math.PI / 2 : 0, r() * Math.PI * 2, 0);
        dObj.scale.set(1, 1, 1);
        dObj.updateMatrix();
        drumInst.setMatrixAt(di, dObj.matrix);
        drumInst.setColorAt(di, colTmp.setHex(drumPalette[Math.floor(r() * drumPalette.length)]));
        di++;
      }
    }
    drumInst.receiveShadow = true;
    if (drumInst.instanceColor) drumInst.instanceColor.needsUpdate = true;
    solid.add(drumInst);

    // 4. Wooden ammo crates & supply pallets scattered at every position
    const ammoInst = new THREE.InstancedMesh(rb(1.1, 0.52, 0.65, 0.04, 1), crateM, drumAnchor.length * 3);
    let ai = 0;
    for (const [ax, az] of drumAnchor) {
      for (let k = 0; k < 3; k++) {
        const px = ax + (r() - 0.5) * 8.5;
        const pz = az + (r() - 0.5) * 8.5;
        const py = forestHeightAt(px, pz);
        dObj.position.set(px, py + 0.26, pz);
        dObj.rotation.set(0, r() * Math.PI, 0);
        dObj.scale.set(0.85 + r() * 0.4, 0.8 + r() * 0.45, 0.85 + r() * 0.35);
        dObj.updateMatrix();
        ammoInst.setMatrixAt(ai++, dObj.matrix);
      }
    }
    ammoInst.receiveShadow = true;
    solid.add(ammoInst);

    // 5. Field granite boulders & concrete rubble chunks around craters & treelines
    const rockMat = std({ color: 0x6f6c64, roughness: 0.96, metalness: 0.04 });
    const rockCount = 46;
    const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.7, 0), rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const [cx, cz, cr] = FOREST_CRATERS[i % FOREST_CRATERS.length];
      const ang = r() * Math.PI * 2;
      const dist = cr + 0.8 + r() * 8;
      const rx = cx + Math.cos(ang) * dist;
      const rz = cz + Math.sin(ang) * dist;
      const ry = forestHeightAt(rx, rz);
      const s = 0.5 + r() * 1.15;
      dObj.position.set(rx, ry + s * 0.22, rz);
      dObj.rotation.set(r() * 3, r() * 3, r() * 3);
      dObj.scale.set(s * (0.9 + r() * 0.4), s * (0.45 + r() * 0.35), s * (0.8 + r() * 0.5));
      dObj.updateMatrix();
      rockInst.setMatrixAt(i, dObj.matrix);
    }
    rockInst.receiveShadow = true;
    solid.add(rockInst);

    // 6. Rural wooden utility poles & sagging power lines running along the NS dirt road!
    const poleMat = std({ color: 0x4b3b2c, roughness: 0.94 });
    const lineMat = new THREE.LineBasicMaterial({ color: 0x1a1c1e, transparent: true, opacity: 0.6 });
    let prevPoleTop: THREE.Vector3 | null = null;
    for (let z = -196; z <= 130; z += 36) {
      const roadCenter = -4 - Math.sin(z * 0.012) * 8;
      const px = roadCenter + 6.6;
      const py = forestHeightAt(px, z);
      const h = 8.4;
      dObj.position.set(px, py + h / 2, z);
      dObj.rotation.set((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.06);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, h, 7), poleMat);
      pole.applyMatrix4(dObj.matrix);
      fx.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.14), poleMat);
      arm.position.set(px, py + h - 0.6, z);
      fx.add(arm);
      const top = new THREE.Vector3(px, py + h - 0.6, z);
      if (prevPoleTop) {
        for (const off of [-0.9, 0.9]) {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(prevPoleTop.x + off, prevPoleTop.y, prevPoleTop.z),
            new THREE.Vector3((prevPoleTop.x + top.x) / 2 + off, (prevPoleTop.y + top.y) / 2 - 1.35, (prevPoleTop.z + top.z) / 2),
            new THREE.Vector3(top.x + off, top.y, top.z),
          );
          fx.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(8)), lineMat));
        }
      }
      prevPoleTop = top;
    }
    void m4;
  }

  /* ---------------- Supply & Medkit Crates ---------------- */
  const crateSpots: [number, number, number][] = [
    [-11, -175, 0.25],
    [-18, -94, -0.15],
    [4, -8, 0.4],
    [98, 22, 1.3],
  ];
  for (const [cx, cz, ry] of crateSpots) {
    const cy = forestHeightAt(cx, cz);
    const g = new THREE.Group();
    g.position.set(cx, cy, cz);
    g.rotation.y = ry;
    solid.add(g);
    addM(g, rb(1.25, 0.62, 0.72, 0.07), crateM, 0, 0.36, 0);
    addM(g, rb(0.5, 0.3, 0.36, 0.05), medM, 0.2, 0.84, 0);
    addM(g, rb(0.08, 0.22, 0.02, 0.01), whiteM, 0.2, 0.84, 0.19);
    addM(g, rb(0.22, 0.08, 0.02, 0.01), whiteM, 0.2, 0.84, 0.19);
    crates.push(new THREE.Vector3(cx, cy + 0.9, cz));
    addAabb(cx, cz, 1.35, 0.85, ry, cy + 0.72);
  }

  /* ------------- Fallen logs & artillery-shattered trunks ------------- */
  for (let i = 0; i < 18; i++) {
    const [cx, cz, cr] = FOREST_CRATERS[i % FOREST_CRATERS.length];
    const ang = r() * Math.PI * 2;
    const lx = cx + Math.cos(ang) * (cr + 1.8);
    const lz = cz + Math.sin(ang) * (cr + 1.8);
    const ly = forestHeightAt(lx, lz);
    const len = 3.5 + r() * 4.5;
    if (i % 2 === 0) {
      segment(solid, logMat, [lx, ly + 0.22, lz], [lx + Math.cos(ang) * len, ly + 0.22, lz + Math.sin(ang) * len], 0.22, 0.14, 9);
    } else {
      // Splintered upright dead tree stump from shelling!
      segment(solid, logMat, [lx, ly - 0.1, lz], [lx + (r() - 0.5) * 0.6, ly + 2.2 + r() * 3.5, lz + (r() - 0.5) * 0.6], 0.28, 0.12, 8);
    }
  }

  /* ---------------- Dense Windbreak Forest Belts & Tall Field Grass ---------------- */
  const windTime = { value: 0 };
  const treeTex = new THREE.CanvasTexture(canvasMap("forest"));
  treeTex.colorSpace = THREE.SRGBColorSpace;
  treeTex.anisotropy = 4;
  const grassTex = new THREE.CanvasTexture(canvasMap("verge"));
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.anisotropy = 4;

  const makeFoliageMat = (tex: THREE.CanvasTexture, alphaTest: number) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, alphaTest, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = windTime;
      shader.vertexShader = `uniform float windTime; attribute float bend;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float flow = windTime * 1.7 + position.x * 0.35 + position.z * 0.24;
         transformed.x += (sin(flow) + .35 * sin(flow * 2.2)) * bend;
         transformed.z += cos(flow * .8) * bend * .48;`,
      );
    };
    return m;
  };
  const treeMat = makeFoliageMat(treeTex, 0.18);
  const grassMat = makeFoliageMat(grassTex, 0.32);

  interface Patch { v: number[]; c: number[]; uv: number[]; b: number[]; i: number[] }
  const chunks = new Map<string, Patch>();
  const addPlant = (x: number, z: number, w: number, h: number, idx: number, tree: boolean) => {
    // Keep dirt road clear
    const roadX = Math.abs(x + 4 + Math.sin(z * 0.012) * 8);
    const roadZ = Math.abs(z - 8 - Math.sin(x * 0.014) * 6);
    if (roadX < (tree ? 5.6 : 4.2) || roadZ < (tree ? 5.2 : 3.8)) return;
    if (tree && Math.hypot(x - FOREST_POI.start.x, z - FOREST_POI.start.z) < 12) return;
    if (tree && colliders.some((c) => x > c.minX - 1.5 && x < c.maxX + 1.5 && z > c.minZ - 1.5 && z < c.maxZ + 1.5)) return;

    const y = forestHeightAt(x, z);
    const key = `${tree ? "T" : "G"}:${Math.floor(x / 75)}:${Math.floor(z / 75)}`;
    let p = chunks.get(key);
    if (!p) { p = { v: [], c: [], uv: [], b: [], i: [] }; chunks.set(key, p); }
    const cols = tree ? 4 : 3;
    const row = tree || idx > 2 ? 0 : 0.5;
    const lo = (idx % cols) / cols;
    const hi = lo + 1 / cols;
    const ang = r() * Math.PI;
    const count = tree ? 3 : 2;
    const bri = (0.68 + r() * 0.42) * (tree ? 0.9 : 0.72);
    for (let j = 0; j < count; j++) {
      const phi = ang + (j * Math.PI) / count;
      const dx = (Math.cos(phi) * w) / 2;
      const dz = (Math.sin(phi) * w) / 2;
      const base = p.v.length / 3;
      const y0 = y - (tree ? 0.25 : h * 0.08);
      const y1 = y0 + h * (1 - j * 0.014);
      p.v.push(x - dx, y0, z - dz, x + dx, y0, z + dz, x - dx, y1, z - dz, x + dx, y1, z + dz);
      p.uv.push(lo + 0.002, row + 0.004, hi - 0.002, row + 0.004, lo + 0.002, row + (tree ? 0.996 : 0.494), hi - 0.002, row + (tree ? 0.996 : 0.494));
      const str = tree ? 0.14 : Math.min(0.055, h * 0.08);
      p.b.push(0, 0, str, str);
      for (const k of [0.38, 0.42, 1.15, 1.04]) {
        const val = bri * k;
        p.c.push(val * 0.98, val * 1.0, val * 0.86);
      }
      p.i.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  };

  // Populate dense authentic tree belts (лесопосадки)
  for (const b of FOREST_BELTS) {
    const len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0);
    const nx = -(b.z1 - b.z0) / Math.max(1, len);
    const nz = (b.x1 - b.x0) / Math.max(1, len);
    const treesCount = Math.floor((len * b.width) / 14 * quality.vegetation);
    for (let i = 0; i < treesCount; i++) {
      const t = r();
      const side = (r() - 0.5) * b.width;
      const x = b.x0 + (b.x1 - b.x0) * t + nx * side;
      const z = b.z0 + (b.z1 - b.z0) * t + nz * side;
      const type = Math.floor(r() * 4);
      const h = 8.5 + r() * 11.5;
      addPlant(x, z, h * [0.62, 0.5, 0.52, 0.78][type] * (0.85 + r() * 0.3), h, type, true);
    }
    // Dense brush/undergrowth bushes right under tree belts (realistic tactical concealment!)
    const bushCount = Math.floor(treesCount * 1.8);
    for (let i = 0; i < bushCount; i++) {
      const t = r();
      const side = (r() - 0.5) * (b.width + 6);
      const x = b.x0 + (b.x1 - b.x0) * t + nx * side;
      const z = b.z0 + (b.z1 - b.z0) * t + nz * side;
      const h = 0.7 + r() * 1.9;
      addPlant(x, z, h * 1.4, h, 3 + Math.floor(r() * 3), false);
    }
  }

  // Tall field grass & golden weed tufts across the combat fields!
  for (let i = 0; i < 4800 * quality.vegetation; i++) {
    const x = (r() - 0.5) * 440;
    const z = -205 + r() * 355;
    const sz = 0.35 + r() * 0.75;
    addPlant(x, z, sz * 1.25, sz * (0.55 + r() * 0.5), Math.floor(r() * 3), false);
  }

  for (const [key, p] of chunks) {
    const isTree = key.startsWith("T");
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p.v, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(p.c, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(p.uv, 2));
    geo.setAttribute("bend", new THREE.Float32BufferAttribute(p.b, 1));
    geo.setIndex(p.i);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, isTree ? treeMat : grassMat);
    m.castShadow = isTree;
    m.name = isTree ? "ForestBelt" : "FieldGrass";
    fx.add(m);
  }

  // Horizon smoke plumes in the distance (massive artillery/battle atmosphere!)
  for (const [sx, sz, h, size] of [[-190, 120, 110, 24], [185, -100, 130, 28], [40, 210, 140, 32]]) {
    const arr: THREE.Sprite[] = [];
    const seeds: SmokePlume["seeds"] = [];
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: T.smoke, color: 0x3b3835, transparent: true, opacity: 0, depthWrite: false, fog: true }),
      );
      fx.add(sp);
      arr.push(sp);
      seeds.push({ o: r(), dx: (r() - 0.5) * 14, dz: (r() - 0.5) * 14, s: 0.7 + r() * 0.9, ph: r() * 6.28 });
    }
    smokes.push({ sprites: arr, seeds, base: new THREE.Vector3(sx, 2, sz), h, size });
  }

  animators.push((t) => {
    windTime.value = t;
    for (const sm of smokes) {
      for (let i = 0; i < sm.sprites.length; i++) {
        const s = sm.seeds[i];
        const p = (((t * 0.02 + s.o) % 1) + 1) % 1;
        const y = p * sm.h;
        const drift = p * sm.h * 0.4;
        sm.sprites[i].position.set(
          sm.base.x + s.dx + drift + Math.sin(t * 0.35 + s.ph) * p * 8,
          sm.base.y + y,
          sm.base.z + s.dz + drift * 0.25 + Math.cos(t * 0.28 + s.ph) * p * 5,
        );
        const sz = sm.size * s.s * (0.45 + p * 2.4);
        sm.sprites[i].scale.set(sz, sz, 1);
        (sm.sprites[i].material as THREE.SpriteMaterial).opacity = Math.sin(Math.min(1, p * 5) * Math.PI * 0.5) * Math.pow(1 - p, 1.3) * 0.58;
      }
    }
    for (const f of fireGlow) {
      const fl = 0.72 + Math.sin(t * 12 + f.ph) * 0.16 + Math.sin(t * 25 + f.ph * 2) * 0.08;
      f.sprite.scale.setScalar(4.4 * fl);
      (f.sprite.material as THREE.SpriteMaterial).opacity = 0.62 + fl * 0.3;
      f.halo.scale.setScalar(15 + fl * 4);
      (f.halo.material as THREE.SpriteMaterial).opacity = 0.2 + fl * 0.1;
    }
  });

  return {
    root,
    colliders,
    shootables: [solid],
    crates,
    vehicles: [],
    heightAt: forestHeightAt,
    update: (t, dt) => {
      for (const f of animators) f(t, dt);
    },
    dispose: () => {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}
