import * as THREE from "three";
import { canvasMap } from "./maps";
import { surfaceAt } from "./surface";
import { shadeLayer } from "./shade";
import type { Collider } from "./world";

interface Patch {
  vertices: number[];
  uv: number[];
  colors: number[];
  bend: number[];
  indices: number[];
}

function atlas(name: "forest" | "verge", time: { value: number }) {
  const trees = name === "forest";
  const texture = new THREE.CanvasTexture(canvasMap(name));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: texture, vertexColors: true, alphaTest: trees ? .19 : .34,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = time;
    shader.vertexShader = `uniform float windTime; attribute float bend;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       float flow = windTime * 1.5 + position.x * 0.39 + position.z * 0.22;
       transformed.x += (sin(flow) + .34 * sin(flow * 2.3)) * bend;
       transformed.z += cos(flow * .77) * bend * .5;`,
    );
  };
  return material;
}

export function buildFoliage(root: THREE.Group, density: number, blockers: Collider[], rnd: () => number, fullLight: boolean) {
  const time = { value: 0 };
  const stamp = shadeLayer(root,blockers,fullLight);
  const woods = atlas("forest", time);
  const grasses = atlas("verge", time);
  const chunks = new Map<string, Patch>();
  const blocked = (x: number, z: number, r: number) => blockers.some(c =>
    x >= c.minX - r && x <= c.maxX + r && z >= c.minZ - r && z <= c.maxZ + r);

  // Batch by cell, not by the entire airport, so frustum culling still works.
  function add(x: number, z: number, w: number, h: number, index: number, tree = false) {
    // Include the furthest tip of the foliage, even at maximum wind displacement.
    const radius = w / 2 + (tree ? .2 : .065);
    if (surfaceAt(x, z, radius) !== "grass" || blocked(x, z, radius)) return;
    if (z > -240 && z < -219 && x > -44 && x < -10) return;
    stamp(x,z,w,h,tree);
    const key = `${tree ? "T" : "G"}:${Math.floor(x / 80)}:${Math.floor(z / 80)}`;
    let cell = chunks.get(key);
    if (!cell) {
      cell = { vertices: [], colors: [], uv: [], indices: [], bend: [] };
      chunks.set(key, cell);
    }
    const cols = tree ? 4 : 3;
    const row = tree || index > 2 ? 0 : .5;
    const lo = (index % cols) / cols;
    const hi = lo + 1 / cols;
    const angle = rnd() * Math.PI;
    const count = tree ? 3 : 2;
    const brightness = (.7 + rnd() * .45) * (tree ? .92 : .65);
    for (let j = 0; j < count; j++) {
      const phi = angle + j * Math.PI / count;
      const dx = Math.cos(phi) * w / 2;
      const dz = Math.sin(phi) * w / 2;
      const base = cell.vertices.length / 3;
      const y = tree ? -.16 : -h * .09;
      const top = y + h * (1 - j * .012);
      cell.vertices.push(x-dx,y,z-dz, x+dx,y,z+dz, x-dx,top,z-dz, x+dx,top,z+dz);
      const uv0 = lo + .0015, uv1 = hi - .0015, low = row + .004, high = row + (tree ? .997 : .494);
      cell.uv.push(uv0,low, uv1,low, uv0,high, uv1,high);
      const strength = tree ? .09 : Math.min(.035, h * .058);
      cell.bend.push(0,0,strength,strength);
      for (const k of [.37,.41,1.18,1.06]) {
        const v = brightness * k;
        cell.colors.push(v, v * .99, v * .92);
      }
      cell.indices.push(base,base+1,base+2, base+1,base+3,base+2);
    }
  }

  for (let i = 0; i < 3300 * density; i++) {
    const side = rnd() < .21;
    const x = side ? (rnd() < .5 ? -1 : 1) * (335 + rnd() * 146) : rnd() * 920 - 460;
    const z = side ? -245 + rnd() * 490 : -244 - rnd() * 300;
    if (Math.hypot(x+28,z+297) < 35 || (Math.abs(x+28) < 15 && z > -429)) continue;
    if (Math.abs(x+54) < 14 && z > -350 && z < -301) continue;
    const type = Math.floor(rnd() * 4);
    const h = 8 + rnd() * 11;
    add(x, z, h * [.60,.48,.51,.79][type] * (.87 + rnd() * .25), h, type, true);
  }

  for (let i = 0; i < 1050 * density; i++) {
    const h = .4 + rnd() * 1.6;
    add(-315 + rnd() * 630, -243 - rnd() * 200, h * 1.34, h, 3 + Math.floor(rnd() * 3));
  }
  for (const side of [-1,1]) {
    for (let i = 0; i < 112; i++) {
      const x = -28 + side * (15 + rnd()*67);
      const z = -244 - rnd()*42;
      if (Math.abs(x+28) < 23 && z < -278) continue;
      const h = 7+rnd()*11;
      add(x,z,h*.61,h,Math.floor(rnd()*4),true);
    }
    for(let i=0;i<2800*density;i++) {
      const z = -326 + rnd()*86;
      const x = -28 + side * (3.44 + rnd()**2 * 10);
      const size = .18 + rnd()**1.5 * .7;
      add(x,z,size,size*(.37+rnd()*.44),Math.floor(rnd()*3));
    }
  }
  for (let i = 0; i < 4400 * density; i++) {
    const near = i < 2600 * density;
    const x = near ? -28 + (rnd() > .5 ? -1 : 1) * (3.7 + rnd() ** 2 * 64) : rnd() * 610 - 305;
    const z = near ? -360 + rnd() * 162 : -255 + rnd() * 420;
    const w = .21 + rnd() * .55;
    for (let j = 0; j < 4; j++) {
      const size = w * (.62 + rnd() * .74);
      add(x + rnd() * 1.6 - .8, z + rnd() * 1.6 - .8, size, size * (.52 + rnd() * .42), Math.floor(rnd() * 3));
    }
  }
  for (const [key, c] of chunks) {
    const tree = key.startsWith("T");
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(c.vertices, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(c.colors, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(c.uv, 2));
    geo.setAttribute("bend", new THREE.Float32BufferAttribute(c.bend, 1));
    geo.setIndex(c.indices);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, tree ? woods : grasses);
    m.castShadow = false; // huge FPS win: no alpha-discard shadow map pass!
    m.name = tree ? "Forest" : "Verge";
    root.add(m);
  }
  return (t: number) => { time.value = t; };
}