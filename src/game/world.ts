import * as THREE from "three";
import { getTextures, cloneTex } from "./textures";
import { buildMriya, buildIl76 } from "./aircraft";
import { buildBmp, buildTank, buildTruck, glassMat, rb } from "./vehicles";
import { buildPavement, groundMaterial } from "./surface";
import { airfieldDetails } from "./airfieldDetails";
import { buildFoliage } from "./foliage";
import { cloneGltfScene, type LoadedModels } from "./assets3d";
import type { QualityPreset } from "./types";

export const POI = {
  lz: new THREE.Vector3(-28, 0, -298),
  checkpoint: new THREE.Vector3(-28, 0, -228),
  apronGate: new THREE.Vector3(-28, 0, -64),
  apron: new THREE.Vector3(0, 0, 8),
  holdCenter: new THREE.Vector3(66, 0, 66),
  terminal: new THREE.Vector3(80, 0, 100),
};

export interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface World {
  root: THREE.Group;
  vehicles: THREE.Vector3[];
  colliders: Collider[];
  shootables: THREE.Object3D[];
  crates: THREE.Vector3[];
  heightAt: (x: number, z: number) => number;
  update: (t: number, dt: number) => void;
  dispose: () => void;
}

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

function addM(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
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

function textTex(text: string, color = "#e9e6dc", size = 96): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 160;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, 1024, 160);
  x.font = `600 ${size}px "Oswald", "Arial Narrow", Arial, sans-serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = color;
  x.fillText(text, 512, 86, 968);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Дуга ангара: полоса между углами t0..t1 (радианы), выдавленная по Z. */
function archStrip(t0: number, t1: number, halfSpan: number, rise: number, depth: number, baseY: number, segs: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = t0 + ((t1 - t0) * i) / segs;
    const x = halfSpan * Math.cos(t);
    const y = baseY + rise * Math.sin(t);
    for (let j = 0; j < 2; j++) {
      pos.push(x, y, j === 0 ? -depth / 2 : depth / 2);
      uv.push(t * 5.0, j === 0 ? 0 : 4.5);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildWorld(quality: QualityPreset, models?: LoadedModels): World {
  const T = getTextures();
  const root = new THREE.Group();
  const solid = new THREE.Group();
  const fx = new THREE.Group();
  root.add(solid, fx);
  const colliders: Collider[] = [];
  const crates: THREE.Vector3[] = [];
  const animators: ((t: number, dt: number) => void)[] = [];

  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

  /* ------------------------------ коллайдеры ----------------------------- */
  const addAabb = (x: number, z: number, w: number, d: number, ry: number, top: number, bottom = 0) => {
    const cs = Math.abs(Math.cos(ry));
    const sn = Math.abs(Math.sin(ry));
    const ex = (w / 2) * cs + (d / 2) * sn;
    const ez = (w / 2) * sn + (d / 2) * cs;
    colliders.push({ minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, minY: bottom, maxY: top });
  };

  /* -------------------------------- земля ------------------------------- */
  const flatRect = { x: 900, zMin: -580, zMax: 314 };
  const outside = (x: number, z: number) => {
    const dx = Math.max(0, Math.abs(x) - flatRect.x);
    const dz = Math.max(0, flatRect.zMin - z, z - flatRect.zMax);
    return Math.hypot(dx, dz);
  };
  const terrainGeo = new THREE.PlaneGeometry(2600, 2600, 170, 170);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const o = outside(x, z);
      const m = THREE.MathUtils.smoothstep(o, 30, 500);
      const h = m * (Math.sin(x * 0.0037 + 0.8) * Math.cos(z * 0.0029 - 0.4) * 32 + Math.sin(x * 0.011 + z * 0.007) * 9 + 15);
      pos.setY(i, h);
      const n = Math.sin(x * 0.013 + z * 0.017) * 0.5 + Math.sin(x * 0.031 - z * 0.023 + 1.7) * 0.33 + Math.sin(z * 0.0071 + x * 0.004) * 0.2;
      const greenZone = z < -238 || z > 180 ? 1 : 0.28;
      const t = THREE.MathUtils.clamp(0.35 + n * 0.65, 0, 1) * greenZone;
      const dry = { r: 1.0, g: 0.9, b: 0.72 };
      const green = { r: 0.74, g: 0.97, b: 0.62 };
      let r = dry.r + (green.r - dry.r) * t;
      let g = dry.g + (green.g - dry.g) * t;
      let b = dry.b + (green.b - dry.b) * t;
      if (z < -236 && z > -340 && Math.abs(x + 28) < 5.5) {
        r *= 0.86;
        g *= 0.78;
        b *= 0.66;
      }
      col.setRGB(r, g, b);
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    terrainGeo.computeVertexNormals();
  }
  const terrainMat = groundMaterial("soil", quality.shadow > 0, 650);
  addM(solid, terrainGeo, terrainMat, 0, 0, 0, 0, 0, 0, false);
  buildPavement(fx, quality.shadow > 0);

  // разметка ВПП
  const paintW = std({ color: 0xd9d6c8, roughness: 0.85, metalness: 0 });
  const paintY = std({ color: 0xc9b14b, roughness: 0.85, metalness: 0 });
  addM(fx, new THREE.BoxGeometry(1720, 0.02, 0.55), paintW, 0, 0.045, -151 - 28.2, 0, 0, 0, false);
  addM(fx, new THREE.BoxGeometry(1720, 0.02, 0.55), paintW, 0, 0.045, -151 + 28.2, 0, 0, 0, false);
  {
    const dashGeo = new THREE.BoxGeometry(26, 0.02, 0.9);
    const dashes = new THREE.InstancedMesh(dashGeo, paintW, 30);
    const d = new THREE.Object3D();
    for (let i = 0; i < 30; i++) {
      d.position.set(-812 + i * 56, 0.046, -151);
      d.updateMatrix();
      dashes.setMatrixAt(i, d.matrix);
    }
    dashes.receiveShadow = true;
    fx.add(dashes);
    // пороговые полосы
    const stripes: [number, number][] = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        stripes.push([side * (836 - k * 7), -151 - 22.5 + ((k * 27) % 45)]);
      }
      for (let k = 0; k < 8; k++) {
        stripes.push([side * 790, -151 - 21 + k * 6]);
      }
    }
    const sg = new THREE.BoxGeometry(26, 0.02, 2.4);
    const sm = new THREE.InstancedMesh(sg, paintW, stripes.length);
    stripes.forEach(([sx, sz], i) => {
      d.position.set(sx, 0.046, sz);
      d.updateMatrix();
      sm.setMatrixAt(i, d.matrix);
    });
    fx.add(sm);
  }
  // осевые линии рулёжек и перрона
  for (const z of [-196, -90]) addM(fx, new THREE.BoxGeometry(1040, 0.02, 0.3), paintY, 0, 0.04, z, 0, 0, 0, false);
  for (const x of [-120, -90, -60, -30, 0, 30, 60, 90, 120]) {
    addM(fx, new THREE.BoxGeometry(0.22, 0.02, 22), paintY, x, 0.04, -73, 0, 0, 0, false);
  }
  for (let i = 0; i < 9; i++) {
    addM(fx, new THREE.BoxGeometry(26, 0.02, 0.3), paintW, -128 + i * 32, 0.04, 26, 0, 0, 0, false);
  }
  addM(fx, new THREE.BoxGeometry(0.35, 0.02, 150), paintY, 8, 0.04, 10, 0, 0, 0, false);
  addM(fx, new THREE.BoxGeometry(0.35, 0.02, 150), paintY, -166, 0.04, 10, 0, 0, 0, false);

  /* ------------------------------ терминал ------------------------------ */
  {
    const g = new THREE.Group();
    g.position.set(80, 0, 100);
    solid.add(g);
    const facadeLong = std({
      map: cloneTex(T.facade, 5.6, 1),
      emissiveMap: cloneTex(T.facadeEmissive, 5.6, 1),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.4,
      metalness: 0.22,
    });
    const facadeShort = std({
      map: cloneTex(T.facade, 1.35, 1),
      emissiveMap: cloneTex(T.facadeEmissive, 1.35, 1),
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.4,
      metalness: 0.22,
    });
    const topMat = std({ color: 0x6a6f72, roughness: 0.9 });
    const bodyMat = std({ color: 0x9a9a95, roughness: 0.9 });
    // цоколь
    addM(g, rb(140, 1.4, 36, 0.2), bodyMat, 0, 0.7, 0);
    // корпус с окнами: материалы по граням (+X,-X,+Y,-Y,+Z,-Z)
    addM(g, new THREE.BoxGeometry(136, 13.4, 32), [facadeShort, facadeShort, topMat, topMat, facadeLong, facadeLong], 0, 1.4 + 6.7, 0);
    // кровля
    addM(g, rb(141, 0.9, 37, 0.25), std({ color: 0x777b7c, roughness: 0.85, metalness: 0.15 }), 0, 15.2, 0);
    for (let i = 0; i < 5; i++) {
      addM(g, rb(4.4, 1.5, 2.8, 0.2), std({ color: 0x9ea3a4, roughness: 0.6, metalness: 0.5 }), -50 + i * 25 + (i % 2) * 4, 16.4, -7 + (i % 3) * 6);
    }
    addM(g, new THREE.CylinderGeometry(0.07, 0.09, 7, 8), std({ color: 0x4a4f52, roughness: 0.5, metalness: 0.7 }), -58, 19.2, 10);
    // козырёк и входная группа (северный фасад, z = -16)
    addM(g, rb(66, 0.55, 9.5, 0.22), std({ color: 0x848a8c, roughness: 0.45, metalness: 0.55 }), 0, 8.2, -20.5);
    for (const cx of [-31, -15, 0, 15, 31]) {
      addM(g, new THREE.CylinderGeometry(0.24, 0.28, 8, 14), std({ color: 0x8d9498, roughness: 0.4, metalness: 0.7 }), cx, 4.0, -24.9);
    }
    addM(g, new THREE.BoxGeometry(48, 5.2, 0.3), glassMat(), 0, 3.9, -16.08, 0, 0, 0, false);
    for (const sx of [-1, 1]) addM(g, rb(2.2, 5.2, 0.5, 0.08), std({ color: 0x4c5254, roughness: 0.5, metalness: 0.4 }), sx * 24, 3.9, -16.1);
    addM(g, rb(58, 0.28, 4.5, 0.1), std({ color: 0xa8a59c, roughness: 0.9 }), 0, 0.15, -27);
    // вывеска
    addM(g, rb(51, 3.15, .18, .07), std({color: 0x283035, roughness: .73}), 0, 13, -16.22);
    const signMat = new THREE.MeshBasicMaterial({ map: textTex("АЕРОПОРТ ГОСТОМЕЛЬ"), transparent: true, depthWrite: false });
    const sign = addM(g, new THREE.PlaneGeometry(42, 3.3), signMat, 0, 13, -16.34, 0, Math.PI, 0, false);
    sign.renderOrder = 2;
    addAabb(80, 100, 141, 37, 0, 15.5);
  }

  /* --------------------------- диспетчерская вышка ---------------------- */
  let radarBar: THREE.Mesh | null = null;
  {
    const g = new THREE.Group();
    g.position.set(-2, 0, 100);
    solid.add(g);
    const conc = std({ color: 0xb7b3a8, roughness: 0.92 });
    addM(g, rb(13, 5.6, 13, 0.35), conc, 0, 2.8, 0);
    addM(g, new THREE.BoxGeometry(30, 0.3, 4, 1), std({ color: 0x3b4245, roughness: 0.55, metalness: 0.5 }), 0, 5.7, 0);
    addM(g, rb(3.6, 2.4, 0.25, 0.08), std({ color: 0x2b3438, roughness: 0.35, metalness: 0.55 }), 0, 2.6, 6.55);
    const shaftMat = std({ color: 0xc4c0b5, roughness: 0.9 });
    addM(g, new THREE.CylinderGeometry(3.3, 4.3, 27, 28, 1), shaftMat, 0, 19.2, 0);
    for (const h of [11, 19, 27]) {
      const rr = 4.3 - ((h - 5.6) / 27) * 1.0 + 0.06;
      addM(g, new THREE.TorusGeometry(rr, 0.1, 6, 28), std({ color: 0x8d8b84, roughness: 0.8 }), 0, h, 0, Math.PI / 2);
    }
    for (let i = 0; i < 5; i++) {
      addM(g, rb(0.55, 1.5, 0.2, 0.08, 2), std({ color: 0x2d393d, roughness: 0.2, metalness: 0.6 }), -1.4 + i * 0.7, 22.5, 3.2, 0, 0, 0, false);
    }
    const glassC = glassMat();
    addM(g, new THREE.CylinderGeometry(6.3, 4.7, 4.6, 30, 1), glassC, 0, 35.4, 0, 0, 0, 0, false);
    addM(g, new THREE.CylinderGeometry(4.75, 5.0, 1.5, 30, 1), shaftMat, 0, 32.4, 0);
    addM(g, new THREE.TorusGeometry(6.25, 0.2, 8, 30), std({ color: 0x5d6568, roughness: 0.45, metalness: 0.6 }), 0, 37.7, 0, Math.PI / 2);
    addM(g, new THREE.TorusGeometry(4.75, 0.2, 8, 30), std({ color: 0x5d6568, roughness: 0.45, metalness: 0.6 }), 0, 33.15, 0, Math.PI / 2);
    addM(g, new THREE.CylinderGeometry(6.9, 6.4, 0.6, 30, 1), std({ color: 0x6c7275, roughness: 0.8, metalness: 0.2 }), 0, 37.95, 0);
    addM(g, new THREE.CylinderGeometry(0.1, 0.16, 10, 10), std({ color: 0xd0d2d2, roughness: 0.5, metalness: 0.5 }), 0, 43.2, 0);
    radarBar = addM(g, rb(3.2, 0.24, 0.35, 0.08, 2), std({ color: 0xd8d8d4, roughness: 0.5, metalness: 0.3 }), 0, 42.5, 0.3);
    const beaconM = new THREE.MeshStandardMaterial({ color: 0x330a06, emissive: 0xff2410, emissiveIntensity: 3, roughness: 0.4 });
    const beacon = addM(g, new THREE.SphereGeometry(0.2, 12, 10), beaconM, 0, 48.3, 0, 0, 0, 0, false);
    animators.push((t) => {
      beaconM.emissiveIntensity = 1.2 + (Math.sin(t * 2.4) > 0.55 ? 3.5 : 0);
      if (radarBar) radarBar.rotation.y = t * 0.55;
      beacon.scale.setScalar(1);
    });
    addAabb(-2, 100, 13, 13, 0, 30);
  }

  /* ------------------------- ангар и «Мрія» ----------------------------- */
  {
    const g = new THREE.Group();
    g.position.set(-105, 0, 78);
    solid.add(g);
    const wallMat = std({ map: cloneTex(T.corrugated, 8, 2.2), roughness: 0.6, metalness: 0.42 });
    const roofMat = std({ map: cloneTex(T.roof, 2.5, 2.5), roughness: 0.68, metalness: 0.35, side: THREE.DoubleSide });
    addM(g, rb(96, 15.5, 40, 0.25), wallMat, 0, 7.75, 0);
    // тёмный проём ворот
    addM(g, new THREE.BoxGeometry(84, 12.6, 0.3), std({ color: 0x07090a, roughness: 1 }), 0, 7.4, -20.05, 0, 0, 0, false);
    // створки ворот
    addM(g, rb(30, 12.4, 0.55, 0.12), std({ map: cloneTex(T.corrugated, 4, 2.4), roughness: 0.6, metalness: 0.45 }), -38, 7.2, -20.7);
    addM(g, rb(30, 12.4, 0.55, 0.12), std({ map: cloneTex(T.corrugated, 4, 2.4), roughness: 0.6, metalness: 0.45 }), 23, 7.0, -21.3, 0.08, 0.18, 0.13);
    addM(g, rb(2.2, 12.4, 0.6, 0.12), std({ color: 0x3a4038, roughness: 0.7, metalness: 0.4 }), -20, 7.2, -20.8);
    addM(g, archStrip(0, Math.PI, 48.5, 11.2, 40.8, 15.4, 48), roofMat);
    const arch = new THREE.Shape();
    arch.absellipse(0,15.4,48.5,11.2,0,Math.PI,false,0);
    arch.closePath();
    const cap = new THREE.ShapeGeometry(arch,32);
    const uv = cap.getAttribute("uv");
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/90,uv.getY(i)/16);
    const plate = wallMat.clone();
    plate.side = THREE.DoubleSide;
    for(const z of [-20.06,20.06]) addM(g,cap,plate,0,0,z);
    const rib = std({color:0x434f55,metalness:.6,roughness:.47});
    for(let x=-45;x<=45;x+=5) {
      const height = Math.sqrt(1 - (x/48.5)**2)*10.9;
      addM(g,new THREE.BoxGeometry(.15,height,.28),rib,x,15.4+height*.5,-20.29);
    }
    addM(g,new THREE.BoxGeometry(96,.36,.41),rib,0,15.4,-20.29);
    addAabb(-105, 78, 98, 42, 0, 26);
  }
  const mriya = buildMriya();
  mriya.position.set(-105, 0, 4);
  solid.add(mriya);
  addAabb(-105, 4, 7.4, 72, 0, 11);

  /* ---------------------- Ил-76 и техника на перроне -------------------- */
  {
    const il = buildIl76();
    il.position.set(100, 0, 0);
    il.rotation.y = Math.PI;
    solid.add(il);
    addAabb(100, 0, 5, 46, 0, 9);
    const put = (obj: THREE.Group, x: number, z: number, ry: number, w: number, d: number, h: number) => {
      obj.position.set(x, 0, z);
      obj.rotation.y = ry;
      solid.add(obj);
      addAabb(x, z, w, d, ry, h);
    };
    put(buildBmp(), -48, 40, 0.5, 4.2, 7.2, 3.0);
    put(buildBmp(), 36, 46, -0.7, 4.2, 7.2, 3.0);
    put(buildTank(), 18, 58, 0.22, 4.6, 8.0, 3.0);
    put(buildTruck(), 24, 38, 1.15, 3.0, 8.0, 3.2);
    put(buildTruck(), -128, -34, 1.3, 3.0, 8.0, 3.2);
  }

  /* ---------------------------- склад и радар --------------------------- */
  {
    const whMat = std({ map: cloneTex(T.corrugated, 7, 2.4), roughness: 0.62, metalness: 0.4 });
    const roofMat = std({ map: cloneTex(T.roof, 5, 2), roughness: 0.72, metalness: 0.3 });
    // ангар-склад на востоке
    addM(solid, rb(48, 11, 26, 0.25), whMat, 196, 5.5, 62);
    addM(solid, rb(52, 0.6, 30, 0.15), roofMat, 196, 11.4, 62, 0, 0, 0);
    for (let i = 0; i < 3; i++) addM(solid, rb(8, 7, 0.35, 0.1), std({ color: 0x2a2f30, roughness: 0.7, metalness: 0.3 }), 182 + i * 14, 3.6, 48.8);
    addAabb(196, 62, 50, 28, 0, 12);
    // склад у топливного депо
    addM(solid, rb(30, 9, 20, 0.22), whMat, -196, 4.5, 150);
    addM(solid, rb(33, 0.5, 23, 0.15), roofMat, -196, 9.2, 150);
    addAabb(-196, 150, 31, 21, 0, 10);
    // радар
    const g = new THREE.Group();
    g.position.set(232, 0, 132);
    solid.add(g);
    addM(g, rb(11, 3.6, 11, 0.25), std({ color: 0x8e8f88, roughness: 0.9 }), 0, 1.8, 0);
    addM(g, new THREE.CylinderGeometry(1.0, 1.4, 11, 16), std({ color: 0x9aa1a3, roughness: 0.5, metalness: 0.55 }), 0, 9, 0);
    const dishM = std({ color: 0xd9dbd6, roughness: 0.42, metalness: 0.3, side: THREE.DoubleSide });
    const dish = new THREE.Group();
    dish.position.set(0, 15.2, 0);
    dish.rotation.set(-0.55, 0, 0);
    g.add(dish);
    addM(dish, new THREE.SphereGeometry(6.4, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.36), dishM, 0, -7.4, 0);
    addM(dish, new THREE.CylinderGeometry(0.1, 0.14, 5.4, 10), std({ color: 0x4f5557, roughness: 0.5, metalness: 0.6 }), 0, 0.2, 0);
    addM(dish, new THREE.SphereGeometry(0.5, 14, 10), std({ color: 0x333b3e, roughness: 0.4, metalness: 0.6 }), 0, 3.0, 0);
    for (let i = 0; i < 3; i++) addM(dish, new THREE.CylinderGeometry(0.06, 0.06, 4.4, 8), std({ color: 0x51585b, roughness: 0.5, metalness: 0.6 }), Math.cos(i * 2.1) * 2.2, -1.9, Math.sin(i * 2.1) * 2.2, Math.cos(i * 2.1) * 0.5, 0, -Math.sin(i * 2.1) * 0.5);
    animators.push((t) => {
      dish.rotation.y = t * 0.22;
    });
    addAabb(232, 132, 12, 12, 0, 9);
  }

  /* ------------------------- топливное депо ----------------------------- */
  {
    const tankMat = std({ color: 0xc9c9c2, roughness: 0.52, metalness: 0.35, map: cloneTex(T.metal, 2, 2) });
    for (let i = 0; i < 3; i++) {
      const x = -202 + i * 17;
      addM(solid, new THREE.CylinderGeometry(6.6, 6.6, 11, 32, 1), tankMat, x, 6.4, -52, 0, 0, Math.PI / 2);
      addM(solid, new THREE.SphereGeometry(6.6, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), tankMat, x + 5.6, 6.4, -52, 0, 0, -Math.PI / 2).scale.set(1, 0.32, 1);
      addM(solid, new THREE.SphereGeometry(6.6, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), tankMat, x - 5.6, 6.4, -52, 0, 0, Math.PI / 2).scale.set(1, 0.32, 1);
      addAabb(x, -52, 13.6, 13.6, 0, 13);
      addM(fx, new THREE.TorusGeometry(6.62, 0.16, 8, 30), std({ color: 0x7c8284, roughness: 0.6, metalness: 0.5 }), x - 2.5, 6.4, -52);
      addM(fx, new THREE.TorusGeometry(6.62, 0.16, 8, 30), std({ color: 0x7c8284, roughness: 0.6, metalness: 0.5 }), x + 2.5, 6.4, -52);
    }
    addM(solid, new THREE.CylinderGeometry(0.22, 0.22, 40, 12), std({ color: 0x6a7072, roughness: 0.5, metalness: 0.6 }), -192, 1.2, -44, 0, 0, Math.PI / 2);
    addM(solid, new THREE.CylinderGeometry(0.22, 0.22, 40, 12), std({ color: 0x6a7072, roughness: 0.5, metalness: 0.6 }), -192, 1.2, -60, 0, 0, Math.PI / 2);
    // обваловка
    addM(solid, rb(58, 1.1, 1.0, 0.15), std({ color: 0x8c8b83, roughness: 0.95 }), -193, 0.55, -42);
    addM(solid, rb(58, 1.1, 1.0, 0.15), std({ color: 0x8c8b83, roughness: 0.95 }), -193, 0.55, -62);
  }

  /* -------------------------------- КПП --------------------------------- */
  {
    // будка охраны
    const g = new THREE.Group();
    g.position.set(-15, 0, -229.5);
    solid.add(g);
    const wallM = std({ color: 0xb9b5a8, roughness: 0.85 });
    addM(g, rb(3.5, 2.9, 3.5, 0.15), wallM, 0, 1.75, 0);
    addM(g, new THREE.BoxGeometry(3.6, 1.1, 3.6), glassMat(), 0, 2.35, 0, 0, 0, 0, false);
    addM(g, rb(4.0, 0.25, 4.0, 0.1), std({ color: 0x555a55, roughness: 0.7, metalness: 0.3 }), 0, 3.3, 0);
    addM(g, rb(0.95, 2.0, 0.1, 0.04), std({ color: 0x3a4c4f, roughness: 0.4, metalness: 0.4 }), 0, 1.5, 1.78);
    addM(g, rb(3.9, 0.35, 3.9, 0.1), std({ color: 0x7f7f78, roughness: 0.95 }), 0, 0.18, 0);
    addAabb(-15, -229.5, 3.7, 3.7, 0, 3.4);
    // навес над въездом
    for (const px of [-41, -15]) {
      for (const pz of [-233, -224.5]) {
        addM(fx, new THREE.CylinderGeometry(0.16, 0.18, 4.6, 12), std({ color: 0x8f9190, roughness: 0.5, metalness: 0.5 }), px, 2.3, pz);
      }
    }
    addM(fx, rb(30, 0.32, 10.5, 0.08), std({ color: 0x8a9092, roughness: 0.5, metalness: 0.45 }), -28, 4.72, -228.8);
    addM(fx, rb(10, 1.12, .14, .06), std({color:0x232e34}), -28,4.24,-234.1);
    const kppSign = new THREE.MeshBasicMaterial({ map: textTex("КПП     /     01", "#dfdacb", 112), transparent: true, depthWrite: false });
    addM(fx, new THREE.PlaneGeometry(7, 1.09), kppSign, -28, 4.24, -234.2, 0, Math.PI, 0, false).renderOrder = 2;
    // шлагбаум
    addM(fx, new THREE.CylinderGeometry(0.11, 0.13, 1.05, 12), std({ color: 0x51595c, roughness: 0.5, metalness: 0.5 }), -31.6, 0.52, -234.6);
    const armM = addM(fx, rb(0.12, 0.12, 6.2, 0.04), std({ color: 0xb2443a, roughness: 0.6, metalness: 0.2 }), -31.6, 2.77, -232.05);
    armM.rotation.x = -0.62;
    for (let i = 0; i < 5; i++) addM(fx, rb(0.16, 0.16, 0.55, 0.04), std({ color: 0xe0dcd0, roughness: 0.7 }), -31.6, 1.25 + i * 0.686, -234.17 + i * 0.96, -0.62);
    // дорожный знак
    addM(fx, new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), std({ color: 0x9aa0a2, roughness: 0.5, metalness: 0.5 }), -36.5, 1.2, -240);
  }

  /* --------------------- барьеры, мешки, ограждения -------------------- */
  const concreteM = std({ color: 0xf4eee0, roughness: 0.93, metalness: 0.02, map: cloneTex(T.concrete, 0.4, 0.4) });
  const dummy = new THREE.Object3D();
  // бетонные барьеры (instanced)
  {
    const items: { x: number; z: number; ry: number }[] = [];
    // у КПП: проезд шириной ~6 м по центру дороги (x=-28)
    for (const x of [-46, -43.2, -40.4, -37.6, -34.8, -25.2, -22.4, -19.6, -16.8, -14]) items.push({ x, z: -233, ry: 0 });
    // вдоль перрона и у терминала
    for (let i = 0; i < 10; i++) items.push({ x: -150 + i * 33, z: -83.5, ry: 0 });
    for (let i = 0; i < 7; i++) items.push({ x: 12 + i * 21, z: 80.5, ry: 0.02 });
    for (const [x, z, ry] of [
      [-20, 20, 1.57],
      [30, 30, 0.3],
      [46, 60, 1.2],
      [74, 58, 0.1],
      [92, 62, -0.4],
      [110, 40, 1.4],
      [-60, -20, 0.2],
      [-150, 20, 1.57],
      [150, 16, 0.4],
    ] as [number, number, number][]) {
      items.push({ x, z, ry });
    }
    const geo = rb(2.5, 0.95, 0.62, 0.09, 2);
    const inst = new THREE.InstancedMesh(geo, concreteM, items.length);
    items.forEach((it, i) => {
      dummy.position.set(it.x, 0.475, it.z);
      dummy.rotation.set(0, it.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      addAabb(it.x, it.z, 2.5, 0.62, it.ry, 0.95);
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    solid.add(inst);
  }
  // мешки с песком
  {
    const bagGeo = rb(0.64, 0.25, 0.36, 0.11, 1);
    const bagMat = std({ map: cloneTex(T.sandbag, 1, 1), roughness: 0.95, metalness: 0 });
    const mats: THREE.Matrix4[] = [];
    const walls: { x: number; z: number; len: number; ry: number; layers: number }[] = [
      { x: -36, z: -225.2, len: 5.4, ry: 0, layers: 4 },
      { x: -19.5, z: -224.4, len: 5.4, ry: 0.08, layers: 4 },
      { x: 40, z: 70, len: 6, ry: 1.15, layers: 5 },
      { x: 60, z: 60, len: 7, ry: 0.05, layers: 5 },
      { x: 84, z: 65, len: 6, ry: -0.55, layers: 5 },
      { x: 102, z: 60, len: 5, ry: 0.1, layers: 4 },
      { x: 66, z: 78, len: 4.5, ry: 0.0, layers: 4 },
      { x: 124, z: 66, len: 5, ry: 1.1, layers: 4 },
    ];
    const r = rng(555);
    for (const w of walls) {
      const n = Math.round(w.len / 0.64);
      for (let layer = 0; layer < w.layers; layer++) {
        const off = layer % 2 === 0 ? 0 : 0.32;
        for (let i = 0; i < n; i++) {
          const lx = -w.len / 2 + 0.33 + i * 0.645 + off;
          const lz = (layer % 2 === 0 ? 0 : 0.2) + (r() - 0.5) * 0.05;
          dummy.position.set(w.x + Math.cos(w.ry) * lx + Math.sin(w.ry) * lz, 0.13 + layer * 0.225, w.z + Math.sin(w.ry) * lx - Math.cos(w.ry) * lz);
          dummy.rotation.set((r() - 0.5) * 0.1, w.ry + (r() - 0.5) * 0.14, (r() - 0.5) * 0.08);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mats.push(dummy.matrix.clone());
        }
      }
      addAabb(w.x, w.z, w.len, 0.95, w.ry, w.layers * 0.225 + 0.08);
    }
    const inst = new THREE.InstancedMesh(bagGeo, bagMat, mats.length);
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    solid.add(inst);
  }

  /* ----------------------- сетчатое ограждение -------------------------- */
  {
    const runs: { x: number; z: number; len: number; ry: number }[] = [
      { x: (-340 + -39) / 2, z: -236, len: 301, ry: 0 },
      { x: (-21 + 340) / 2, z: -236, len: 361, ry: 0 },
      { x: -340, z: (-236 - 520) / 2, len: 284, ry: Math.PI / 2 },
      { x: 340, z: (-236 - 520) / 2, len: 284, ry: Math.PI / 2 },
    ];
    const postGeo = new THREE.CylinderGeometry(0.05, 0.055, 3.3, 8);
    const postMat = std({ color: 0x8f9598, roughness: 0.5, metalness: 0.55 });
    const posts: THREE.Matrix4[] = [];
    for (const run of runs) {
      const c = cloneTex(T.chainlink, run.len / 1.12, 3.3 / 1.12);
      const m = std({ map: c, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.5, color: 0xd9dcdc });
      const plane = addM(solid, new THREE.PlaneGeometry(run.len, 3.3), m, run.x, 1.68, run.z, 0, run.ry, 0, false);
      plane.receiveShadow = false;
      if (run.ry === 0) {
        addM(solid, new THREE.BoxGeometry(run.len, 0.07, 0.07), postMat, run.x, 3.32, run.z, 0, 0, 0, false);
      } else {
        addM(solid, new THREE.BoxGeometry(0.07, 0.07, run.len), postMat, run.x, 3.32, run.z, 0, 0, 0, false);
      }
      const n = Math.floor(run.len / 3.4);
      for (let i = 0; i <= n; i++) {
        const off = -run.len / 2 + (i / n) * run.len;
        dummy.position.set(run.ry === 0 ? run.x + off : run.x, 1.65, run.ry === 0 ? run.z : run.z + off);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.push(dummy.matrix.clone());
      }
      addAabb(run.x, run.z, run.len, .5, run.ry, 3.4);
    }
    const pin = new THREE.InstancedMesh(postGeo, postMat, posts.length);
    posts.forEach((m, i) => pin.setMatrixAt(i, m));
    pin.castShadow = false;
    pin.frustumCulled = false;
    solid.add(pin);
  }

  /* --------------------------- деревня за КПП --------------------------- */
  {
    const wallM = std({ color: 0xc9bda8, roughness: 0.92, map: cloneTex(T.gravel, 2, 2) });
    const roofM = std({ color: 0x6a4b3d, roughness: 0.85, map: cloneTex(T.roof, 3, 2) });
    const winM = std({ color: 0x1d2b30, roughness: 0.12, metalness: 0.6 });
    const houses: [number, number, number][] = [
      [46, -286, 0.2],
      [86, -270, -0.35],
      [130, -292, 0.1],
      [-122, -300, 0.4],
    ];
    for (const [hx, hz, ry] of houses) {
      const g = new THREE.Group();
      g.position.set(hx, 0, hz);
      g.rotation.y = ry;
      solid.add(g);
      addM(g, rb(12, 4.2, 9, 0.15), wallM, 0, 2.1, 0);
      addM(g, rb(13.2, 0.35, 5.3, 0.1), roofM, 0, 5.4, -2.35, 0.52, 0, 0);
      addM(g, rb(13.2, 0.35, 5.3, 0.1), roofM, 0, 5.4, 2.35, -0.52, 0, 0);
      addM(g, rb(0.9, 2.2, 0.9, 0.1), std({ color: 0x8a5b45, roughness: 0.9 }), 3.2, 5.9, 1.4);
      for (const wx of [-3.6, 0, 3.6]) {
        addM(g, rb(1.6, 1.5, 0.12, 0.04), winM, wx, 2.5, 4.52, 0, 0, 0, false);
        addM(g, rb(1.9, 0.12, 0.2, 0.04), std({ color: 0x77675a, roughness: 0.9 }), wx, 1.68, 4.56);
      }
      addAabb(hx, hz, 13.4, 10.4, ry, 6.6);
    }
  }

  /* ------------------------------ ящики --------------------------------- */
  {
    const crateM = std({ color: 0x4a5a40, roughness: 0.72, metalness: 0.18, map: cloneTex(T.metal, 1, 1) });
    const trimM = std({ color: 0x2b2f2a, roughness: 0.6, metalness: 0.4 });
    const medM = std({ color: 0x8e3d34, roughness: 0.6, metalness: 0.1 });
    const whiteM = std({ color: 0xdcd8cc, roughness: 0.6 });
    const spots: [number, number, number][] = [
      [-11.2, -225.6, 0.35],
      [11.5, 70.5, -0.2],
    ];
    for (const [cx, cz, ry] of spots) {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      g.rotation.y = ry;
      solid.add(g);
      addM(g, rb(1.25, 0.62, 0.72, 0.07), crateM, 0, 0.36, 0);
      addM(g, rb(1.3, 0.07, 0.78, 0.03), trimM, 0, 0.69, 0);
      addM(g, rb(1.32, 0.07, 0.78, 0.03), trimM, 0, 0.07, 0);
      for (const sx of [-1, 1]) addM(g, rb(0.07, 0.7, 0.78, 0.03), trimM, sx * 0.6, 0.37, 0);
      addM(g, rb(0.5, 0.3, 0.36, 0.05), medM, 0.2, 0.86, 0);
      addM(g, rb(0.08, 0.22, 0.02, 0.01), whiteM, 0.2, 0.86, 0.19);
      addM(g, rb(0.22, 0.08, 0.02, 0.01), whiteM, 0.2, 0.86, 0.19);
      crates.push(new THREE.Vector3(cx, 0.9, cz));
      addAabb(cx, cz, 1.35, 0.85, ry, 0.72);
    }
  }

  /* --------------------------- фонари и мачты --------------------------- */
  {
    const lampM = std({ color: 0xa9aeb0, roughness: 0.45, metalness: 0.6 });
    const glowM = new THREE.MeshStandardMaterial({ color: 0xdfe6e6, roughness: 0.25, metalness: 0.1, emissive: 0xfff2d8, emissiveIntensity: 1.6 });
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 8; i++) spots.push([-140 + i * 40, -80, Math.PI / 2]);
    for (let i = 0; i < 7; i++) spots.push([-70 + i * 30, 78, 0]);
    for (let i = 0; i < 5; i++) spots.push([-200 + i * 70, -186, 0]);
    for (const [x, z, ry] of spots) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      fx.add(g);
      addM(g, new THREE.CylinderGeometry(0.1, 0.19, 11.5, 10), lampM, 0, 5.75, 0, 0, 0, 0, false);
      addM(g, rb(2.0, 0.1, 0.12, 0.04), lampM, 0.9, 11.4, 0, 0, 0, 0, false);
      addM(g, rb(0.75, 0.16, 0.4, 0.07), lampM, 1.85, 11.32, 0, 0, 0, 0, false);
      addM(g, rb(0.6, 0.05, 0.3, 0.02), glowM, 1.85, 11.22, 0, 0, 0, 0, false);
    }
  }

  /* ------------------ Real CC-BY-4.0 Hangar & Dense Instanced Airfield Clutter ------------------ */
  if (models?.hangar) {
    const h = cloneGltfScene(models.hangar);
    h.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    // hangar.glb raw size: 61.8m wide x 19.3m tall x 89.2m long -> scale 0.65 (~40m x 12.5m x 58m)
    h.scale.setScalar(0.62);
    h.position.set(162, 1.5, -18);
    h.rotation.y = Math.PI / 2;
    solid.add(h);
    addAabb(162, -18, 54, 38, 0, 14);
  }
  {
    const dObj = new THREE.Object3D();
    const colTmp = new THREE.Color();
    const rFill = rng(5150);

    // Shipping containers (instanced tactical cover across KPP, apron, taxiway & terminal yard!)
    const contMat = std({ map: cloneTex(T.corrugated, 3, 2), roughness: 0.72, metalness: 0.3 });
    const contSpots: [number, number, number, number][] = [
      [-52, -214, 0.05, 0x45523b], [-60, -214, 0.05, 0x6f4331], [-2, -206, 1.52, 0x3b4856],
      [-58, -142, 0.22, 0x4b4e49], [14, -158, -0.1, 0x633e2f], [22, -154, -0.1, 0x41503b],
      [-48, -96, 1.55, 0x3e4d5c], [-48, -88, 1.55, 0x6e4230], [34, -92, 0.08, 0x45523b],
      [-68, 18, 1.48, 0x5c4734], [52, -24, 0.14, 0x3d4b58], [94, -46, 0.02, 0x45523b],
      [112, 20, 1.52, 0x6a3e2e], [128, 72, 0.05, 0x41503b], [-118, 14, 0.4, 0x4f554f],
      [18, 42, -0.35, 0x3a4856],
    ];
    const contInst = new THREE.InstancedMesh(rb(6.1, 2.6, 2.45, 0.04, 1), contMat, contSpots.length);
    contSpots.forEach(([x, z, ry, hex], i) => {
      dObj.position.set(x, 1.3, z);
      dObj.rotation.set(0, ry, 0);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      contInst.setMatrixAt(i, dObj.matrix);
      contInst.setColorAt(i, colTmp.setHex(hex));
      addAabb(x, z, 6.1, 2.45, ry, 2.6);
    });
    contInst.castShadow = true;
    contInst.receiveShadow = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    solid.add(contInst);

    // 200L Oil Drums & Fuel Barrels (clustered near KPP, hangars, containers & apron!)
    const drumMat = std({ color: 0xffffff, roughness: 0.62, metalness: 0.55 });
    const drumAnchors = [
      [-18, -220], [-36, -220], [-48, -142], [18, -150], [-44, -84], [36, -84],
      [-58, 18], [50, -18], [98, -40], [116, 24], [62, 62], [86, 66], [24, 38],
      [-18, 22], [10, 68], [132, 68],
    ];
    const drumInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.92, 10), drumMat, drumAnchors.length * 4);
    const pal = [0x6e3a29, 0x3b4938, 0x3a4a5b, 0x52463a, 0x82552b];
    let di = 0;
    for (const [ax, az] of drumAnchors) {
      for (let k = 0; k < 4; k++) {
        const tipped = k === 3 && rFill() < 0.4;
        dObj.position.set(ax + (rFill() - 0.5) * 6.5, tipped ? 0.3 : 0.46, az + (rFill() - 0.5) * 6.5);
        dObj.rotation.set(tipped ? Math.PI / 2 : 0, rFill() * Math.PI * 2, 0);
        dObj.scale.set(1, 1, 1);
        dObj.updateMatrix();
        drumInst.setMatrixAt(di, dObj.matrix);
        drumInst.setColorAt(di, colTmp.setHex(pal[Math.floor(rFill() * pal.length)]));
        di++;
      }
    }
    drumInst.receiveShadow = true;
    if (drumInst.instanceColor) drumInst.instanceColor.needsUpdate = true;
    solid.add(drumInst);

    // Wooden supply pallets & ammo crates scattered at staging zones
    const crateM2 = std({ color: 0x545d42, roughness: 0.78, metalness: 0.14, map: cloneTex(T.metal, 1, 1) });
    const ammoInst = new THREE.InstancedMesh(rb(1.2, 0.56, 0.7, 0.04, 1), crateM2, drumAnchors.length * 3);
    let ai = 0;
    for (const [ax, az] of drumAnchors) {
      for (let k = 0; k < 3; k++) {
        dObj.position.set(ax + (rFill() - 0.5) * 8, 0.28, az + (rFill() - 0.5) * 8);
        dObj.rotation.set(0, rFill() * Math.PI, 0);
        dObj.scale.set(0.85 + rFill() * 0.4, 0.8 + rFill() * 0.5, 0.85 + rFill() * 0.35);
        dObj.updateMatrix();
        ammoInst.setMatrixAt(ai++, dObj.matrix);
      }
    }
    ammoInst.receiveShadow = true;
    solid.add(ammoInst);
  }

  /* ------------------------- дымы и очаги пожаров ------------------------ */
  interface SmokeSet {
    sprites: THREE.Sprite[];
    seeds: { o: number; dx: number; dz: number; r: number; ph: number }[];
    base: THREE.Vector3;
    height: number;
    size: number;
    dark: boolean;
  }
  const smokes: SmokeSet[] = [];
  const fireGlow: { sprite: THREE.Sprite; halo: THREE.Sprite; power: number; ph: number }[] = [];
  const makeSmoke = (x: number, y: number, z: number, count: number, height: number, size: number, color: number, dark = true) => {
    const r = rng(Math.floor(x * 13 + z * 7 + 999));
    const seeds: SmokeSet["seeds"] = [];
    const arr: THREE.Sprite[] = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map: T.smoke, color, transparent: true, opacity: 0, depthWrite: false, fog: true });
      const s = new THREE.Sprite(mat);
      s.renderOrder = 3;
      fx.add(s);
      arr.push(s);
      seeds.push({ o: r(), dx: (r() - 0.5) * 5, dz: (r() - 0.5) * 5, r: 0.55 + r() * 0.8, ph: r() * 6.28 });
    }
    smokes.push({ sprites: arr, seeds, base: new THREE.Vector3(x, y, z), height, size, dark });
  };
  makeSmoke(-137, 20, 78, 16, 95, 13, 0x262422);
  makeSmoke(-146, 19, 84, 9, 70, 11, 0x353331);
  makeSmoke(5, 3.2, 124, 12, 60, 10, 0x242220);
  makeSmoke(386, 3, -206, 10, 80, 17, 0x45423f);
  const makeFire = (x: number, y: number, z: number, power: number) => {
    // ZERO PointLight shader recompiles! Additive flame + warm glow billboard!
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: T.flash, color: 0xffa14a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, toneMapped: false }),
    );
    s.position.set(x, y, z);
    s.scale.setScalar(power * 2.3);
    fx.add(s);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: T.smoke, color: 0xff6b1f, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }),
    );
    halo.position.set(x, y + 1.4, z);
    halo.scale.setScalar(power * 7.5);
    fx.add(halo);
    fireGlow.push({ sprite: s, halo, power, ph: Math.random() * 6 });
  };
  makeFire(-137, 22, 78, 2.4);
  makeFire(5, 2.4, 124, 1.9);
  makeSmoke(560, 40, 420, 8, 130, 28, 0x55514c);

  animators.push((t, dt) => {
    for (const sm of smokes) {
      for (let i = 0; i < sm.sprites.length; i++) {
        const seed = sm.seeds[i];
        const p = (((t * 0.017 + seed.o) % 1) + 1) % 1;
        const y = p * sm.height;
        const sz = sm.size * seed.r * (0.4 + p * 2.3);
        const drift = p * sm.height * 0.36;
        sm.sprites[i].position.set(
          sm.base.x + seed.dx + drift + Math.sin(t * 0.31 + seed.ph) * p * 7,
          sm.base.y + y,
          sm.base.z + seed.dz + drift * 0.35 + Math.cos(t * 0.27 + seed.ph) * p * 5,
        );
        sm.sprites[i].scale.set(sz, sz, 1);
        const a = Math.sin(Math.min(1, p * 5.5) * Math.PI * 0.5) * Math.pow(1 - p, 1.35) * 0.55;
        (sm.sprites[i].material as THREE.SpriteMaterial).opacity = a;
      }
    }
    for (const f of fireGlow) {
      const fl = 0.68 + Math.sin(t * 11 + f.ph) * 0.13 + Math.sin(t * 23.7 + f.ph * 2) * 0.08;
      f.sprite.scale.setScalar(f.power * 2.3 * fl);
      (f.sprite.material as THREE.SpriteMaterial).opacity = 0.58 + fl * 0.35;
      f.halo.scale.setScalar(f.power * (7 + fl * 1.8));
      (f.halo.material as THREE.SpriteMaterial).opacity = 0.2 + fl * 0.1;
    }
    void dt;
  });

  animators.push(airfieldDetails(fx));
  animators.push(buildFoliage(fx, quality.vegetation, colliders, rng(31337), quality.shadow > 0));

  /* ---------------------- колонна за забором (дорога) ------------------- */
  const vehicles: THREE.Vector3[] = [];
  const convoy: { root: THREE.Group; z: number; speed: number; base: number }[] = [];
  {
    const road = std({ color: 0x5c5a51, roughness: 0.95 });
    addM(solid, new THREE.PlaneGeometry(700, 15), road, 0, 0.05, -268, -Math.PI / 2).receiveShadow = true;
    const lanes: [THREE.Group, number, number, number][] = [
      [buildTank(0x525e44, models), -268, 4.1, 0],
      [buildBmp(0x636e55, models), -264.5, 5.3, -150],
      [buildTruck(0x65704f), -271.5, 6.2, -320],
    ];
    for (const [model, z, speed, base] of lanes) {
      const car = new THREE.Group();
      car.add(model);
      car.rotation.y = Math.PI / 2;
      solid.add(car);
      convoy.push({ root: car, z, speed, base });
      vehicles.push(new THREE.Vector3());
    }
  }
  animators.push((t) => {
    const span = 700;
    convoy.forEach((c, i) => {
      const x = -350 + ((((c.base + t * c.speed) % span) + span) % span);
      c.root.position.set(x, 0, c.z);
      vehicles[i].set(x, 0, c.z);
    });
  });

  /* ------------------------------ обновление ----------------------------- */
  const update = (t: number, dt: number) => {
    for (const f of animators) f(t, dt);
  };

  return {
    root,
    colliders,
    shootables: [solid],
    crates,
    vehicles,
    heightAt: () => 0,
    update,
    dispose: () => {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}
