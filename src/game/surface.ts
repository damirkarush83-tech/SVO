import * as THREE from "three";
import { canvasMap } from "./maps";

type Cover = "slab" | "tar" | "track";
interface Patch { x: number; z: number; width: number; depth: number; y: number; cover: Cover }

// Rendering, the map, vegetation and footstep audio use the exact same footprints.
export const pavement: Patch[] = [
  { x: 0, z: 10, width: 340, depth: 188, y: .03, cover: "slab" },
  { x: -28, z: -152, width: 7, depth: 152, y: .028, cover: "tar" },
  ...[-330, -28, 250].map(x => ({x, z: -140, width: 19, depth: 120, y: .024, cover: "tar" as const})),
  { x: 0, z: -151, width: 1760, depth: 62, y: .02, cover: "tar" },
  { x: 0, z: -196, width: 1040, depth: 19, y: .02, cover: "tar" },
  { x: 0, z: -90, width: 1040, depth: 17, y: .02, cover: "tar" },
  { x: -28, z: -359, width: 6.5, depth: 262, y: .017, cover: "track" },
];

export function surfaceAt(x: number, z: number, margin = 0) {
  for (const p of pavement) {
    if (Math.abs(x - p.x) <= p.width / 2 + margin && Math.abs(z - p.z) <= p.depth / 2 + margin) {
      return p.cover === "track" ? "dirt" : "concrete";
    }
  }
  return "grass";
}

function map(canvas: HTMLCanvasElement, repeat: number, color = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(repeat);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function groundMaterial(name: Cover | "soil", high: boolean, repeat = 1) {
  const ground = name === "soil";
  const rough = name === "track" || ground;
  const m = new THREE.MeshStandardMaterial({
    map: map(canvasMap(name), repeat, true), vertexColors: ground,
    roughness: rough ? 1 : .78, metalness: rough ? 0 : .035,
    envMapIntensity: .7,
  });
  if (!high) return m;
  // R and G carry the tangent-space normal; B carries local roughness.
  const n = canvasMap(`${name}-pbr`);
  const ctx = n.getContext("2d")!;
  const r = document.createElement("canvas");
  r.width = n.width;
  r.height = n.height;
  const mask = r.getContext("2d")!;
  const normal = ctx.getImageData(0, 0, n.width, n.height);
  const a = normal.data;
  const surface = mask.createImageData(n.width, n.height);
  for (let i = 0; i < a.length; i += 4) {
    surface.data[i + 1] = a[i + 2];
    surface.data[i + 3] = 255;
    const x = (a[i] - 127.5) / 127.5, y = (a[i + 1] - 127.5) / 127.5;
    a[i + 2] = 127.5 * (1 + Math.sqrt(Math.max(0, 1 - x*x - y*y)));
  }
  mask.putImageData(surface, 0, 0);
  ctx.putImageData(normal, 0, 0);
  m.normalMap = map(n, repeat);
  m.roughnessMap = map(r, repeat);
  m.normalScale.setScalar(rough ? 1.14 : .74);
  m.roughness = rough ? 1 : .91;
  return m;
}

export function buildPavement(root: THREE.Group, high: boolean) {
  const layers = {
    slab: groundMaterial("slab", high),
    tar: groundMaterial("tar", high),
    track: groundMaterial("track", high),
  };
  for (const p of pavement) {
    const sheet = new THREE.PlaneGeometry(p.width, p.depth);
    const tile = p.cover === "slab" ? 9 : p.cover === "tar" ? 7.8 : 6.5;
    const uv = sheet.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * p.width / tile, uv.getY(i) * p.depth / tile);
    }
    const mesh = new THREE.Mesh(sheet, layers[p.cover]);
    if (p.cover === "track") {
      // The soft shoulder belongs to the dirt material, not to a layer of
      // plants over the road. The road fades out between the distant trees.
      const fade = document.createElement("canvas");
      fade.width = 128;
      fade.height = 1024;
      const ctx = fade.getContext("2d")!;
      for (let y = 0; y < 1024; y++) {
        const margin = .056 + .018*Math.cos(y*.21) + .014*Math.cos(y*1.21);
        const g = ctx.createLinearGradient(0,0,128,0);
        g.addColorStop(0,"#000");
        g.addColorStop(margin,"#fff");
        g.addColorStop(.92 + .01*Math.cos(y*.75),"#fff");
        g.addColorStop(1,"#000");
        ctx.globalAlpha = Math.min(1, y / 155);
        ctx.fillStyle=g;
        ctx.fillRect(0,y,128,1);
      }
      mesh.material.alphaMap = new THREE.CanvasTexture(fade);
      mesh.material.alphaMap.repeat.set(1,tile / p.depth);
      mesh.material.transparent = true;
      mesh.material.depthWrite = false;
      mesh.renderOrder = -2;
    }
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}