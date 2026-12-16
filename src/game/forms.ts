import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Vec = [number, number, number];
type Ring = [y: number, radiusX: number, radiusZ: number, offsetX?: number, offsetZ?: number];
const yAxis = new THREE.Vector3(0, 1, 0);

// A smooth skin through elliptical sections. Small angular offsets break up
// the highlight across gathered cloth without making the silhouette faceted.
export function skin(rings: Ring[], sides = 14, wrinkles = 0) {
  const positions: number[] = [], uvs: number[] = [], faces: number[] = [];
  rings.forEach(([y, rx, rz, x0 = 0, z0 = 0], j) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i % sides) * (Math.PI * 2 / sides);
      const fold = 1 + wrinkles * (Math.sin(5*a + 1.4*j) * .48 + Math.sin(3*a - .72*j) * .52);
      positions.push(x0 + Math.sin(a) * rx * fold, y, z0 + Math.cos(a) * rz * fold);
      uvs.push(i / sides, j / (rings.length - 1));
      if (i < sides && j > 0) {
        const p = (j - 1) * (sides + 1) + i;
        const q = p + sides + 1;
        faces.push(p,p+1,q, q,p+1,q+1);
      }
    }
  });
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(faces);
  geom.computeVertexNormals();
  const normals = geom.getAttribute("normal");
  for (let i = 0; i < rings.length; i++) {
    const j = i * (sides + 1);
    const a = new THREE.Vector3().fromBufferAttribute(normals, j);
    const b = new THREE.Vector3().fromBufferAttribute(normals, j+sides);
    a.add(b).normalize();
    normals.setXYZ(j, a.x, a.y, a.z);
    normals.setXYZ(j+sides, a.x, a.y, a.z);
  }
  return geom;
}

export function joint(parent: THREE.Object3D, pos: Vec, name = "") {
  const group = new THREE.Group();
  group.position.set(...pos);
  group.name = name;
  parent.add(group);
  return group;
}

export function piece(parent: THREE.Object3D, mat: THREE.Material, shape: THREE.BufferGeometry, pos: Vec, rot?: Vec) {
  const m = new THREE.Mesh(shape, mat);
  m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function box(parent: THREE.Object3D, mat: THREE.Material, pos: Vec, size: Vec, fillet = 0, rot?: Vec) {
  const shape = fillet ? new RoundedBoxGeometry(...size, 1, fillet) : new THREE.BoxGeometry(...size);
  return piece(parent, mat, shape, pos, rot);
}

export function oval(parent: THREE.Object3D, mat: THREE.Material, pos: Vec, shape: Vec, rot?: Vec, detail = 12) {
  const m = piece(parent, mat, new THREE.SphereGeometry(1, detail, Math.max(6, detail >> 1)), pos, rot);
  m.scale.set(...shape);
  return m;
}

export function segment(parent: THREE.Object3D, mat: THREE.Material, a: Vec, b: Vec, r1: number, r2 = r1, sides = 10) {
  const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const shape = new THREE.CylinderGeometry(r2, r1, v.length(), sides);
  const m = piece(parent, mat, shape, a);
  m.position.addScaledVector(v, .5);
  m.quaternion.setFromUnitVectors(yAxis, v.normalize());
  return m;
}

export function sleeve(parent: THREE.Object3D, mat: THREE.Material, a: Vec, b: Vec, radius: number, detail = 12) {
  const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const length = axis.length();
  const profile = [.65,.96,1.02,.92,1.04,1,.98,.85,.91,.94,.76,.89,.85,.73,.78,.68];
  const skinGeo = skin(profile.map((k,i) => [length*i/(profile.length-1), radius*k, radius*k*.93]), detail, .11);
  const m = piece(parent, mat, skinGeo, a);
  m.quaternion.setFromUnitVectors(yAxis, axis.normalize());
}

let shadowTexture: THREE.CanvasTexture | undefined;
export function contact(parent: THREE.Object3D, width: number, length: number, strength: number, y = .047) {
  if (!shadowTexture) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
    gradient.addColorStop(0,"#000");
    gradient.addColorStop(.43,"#000c");
    gradient.addColorStop(1,"#0000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,128,128);
    shadowTexture = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.MeshBasicMaterial({map: shadowTexture, transparent: true, opacity: strength, depthWrite: false});
  const shadow = piece(parent, mat, new THREE.PlaneGeometry(width, length), [0,y,0], [-Math.PI/2,0,0]);
  shadow.castShadow = shadow.receiveShadow = false;
  shadow.raycast = () => {};
  return shadow;
}