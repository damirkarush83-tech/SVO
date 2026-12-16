import * as THREE from "three";
import { box, joint, segment, type Vec } from "./forms";
import { matte } from "./vehicles";
import { getTextures } from "./textures";

function stripes() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#242627";
  ctx.fillRect(0,0,256,128);
  ctx.transform(1,0,-.7,1,0,0);
  ctx.fillStyle = "#ce9d47";
  for(let x=0;x<400;x+=62) ctx.fillRect(x,0,31,128);
  for(let i=0;i<1300;i++) {
    ctx.fillStyle = i%2 ? "#fff6db5c" : "#14161940";
    ctx.fillRect(Math.random()*360, Math.random()*128,Math.random()*7,1+Math.random()*3);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({map:t, roughness:.74});
}

export function airfieldDetails(group: THREE.Group) {
  const steel = matte(0x596369,.61,.49,true);
  const dark = matte(0x1b262a,.72,.29);
  const white = matte(0xc1c4b8,.58,.33,true);
  const ochre = matte(0xbf9144,.8,.13,true);
  const hazard = stripes();
  const warm = new THREE.MeshStandardMaterial({color:0xfdf9e6,emissive:0xffd094,emissiveIntensity:1.9});
  const red = matte(0xb74b32,.68,.16,true);
  const flap = new THREE.Group();
  group.add(flap);

  // Entrance and light wells of the terminal.
  for(let i=0;i<=24;i++) box(group,steel,[56+i*2,3.68,83.56],[.098,5.6,.12]);
  for (const y of [1.51,4.7,6.28]) box(group,steel,[80,y,83.6],[49,.085,.16]);
  for (let i=0;i<4;i++) {
    const x=62+i*12;
    box(group,dark,[x,2.5,83.44],[4.35,4.63,.18]);
    box(group,white,[x,2.5,83.32],[.055,4.63,.08]);
    box(group,warm,[x,4.86,83.41],[4.16,.072,.08]);
    for(const side of [-1,1]) box(group,steel,[x+side*.34,2,83.29],[.07,1.31,.072]);
  }
  for (let i=0;i<13;i++) {
    const x=49+i*5.16;
    box(group,steel,[x,7.82,79.6],[.13,.21,9.16]);
    box(group,warm,[x,7.68,78.55],[.18,.06,1.71]);
    box(group,dark,[x,8.19,74.74],[5.12,.145,.08]);
  }
  for (const x of [15,44,116,145]) {
    box(group,steel,[x,7.84,83.72],[.45,14.4,.69]);
    box(group,steel,[x,16,97],[.38,1.36,3.7]);
  }
  for (let i=0; i<20; i++) {
    const a=i*Math.PI/10;
    segment(group,steel,[-2+4.7*Math.cos(a),33,100+4.7*Math.sin(a)],
      [-2+6.42*Math.cos(a),37.78,100+6.42*Math.sin(a)],.094);
    segment(group,steel,[-2+6.6*Math.cos(a),38.1,100+6.6*Math.sin(a)],
      [-2+6.6*Math.cos(a),39.57,100+6.6*Math.sin(a)],.05,.05,6);
  }
  for(const h of [38.78,39.56]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(6.6,.056,5,40),steel);
    rail.position.set(-2,h,100);
    rail.rotation.x=Math.PI/2;
    group.add(rail);
  }

  // Checkpoint canopy, fixtures, lane dividers and alternating paint.
  for(const x of [-41,-15]) {
    for(const z of [-233,-224.5]) {
      box(group,dark,[x,.46,z],[.62,.92,.62],.04);
      box(group,hazard,[x,1.1,z],[.37,1.65,.37]);
      segment(group,steel,[x,2.96,z],[x+(x<-28?1.25:-1.25),4.53,z],.081);
    }
  }
  for (const z of [-233.8,-229,-224]) box(group,steel,[-28,4.47,z],[29.48,.195,.16]);
  for(let i=0;i<7;i++) {
    const x=-41+i*4.3;
    box(group,dark,[x,4.39,-228.7],[.11,.23,9.6]);
    box(group,warm,[x,4.24,-230.6],[.165,.061,1.48]);
  }
  for(const x of [-46,-43.2,-40.4,-37.6,-34.8,-25.2,-22.4,-19.6,-16.8,-14]) {
    box(group,hazard,[x,.593,-233.326],[2.21,.22,.018]);
  }
  for (const x of [-31.28,-24.5]) {
    for(let j=0;j<7;j++) {
      const z=-214+j*2.2;
      box(group,white,[x,.11,z],[.18,.18,2.19],.018);
      box(group,dark,[x,.124,z+.48],[.184,.18,.62]);
    }
  }
  for(const x of [-41,-15]) {
    for(let k=0;k<4;k++) box(group,white,[x,.8,-236.12-k*1.68],[.058,1.5,.058]);
    for(const y of [.4,.86,1.36]) box(group,steel,[x,y,-238.6],[.067,.059,5.23]);
  }

  // A wind indicator viewed from the runway.
  const pole = new THREE.Vector3(-57,0,-211);
  segment(group,steel,[pole.x,0,pole.z],[pole.x,8.54,pole.z],.082,.049);
  flap.position.set(pole.x,8.05,pole.z);
  for(let i=0;i<6;i++) {
    const r = .48 - i*.052;
    segment(flap,i%2 ? white : red,[i*.72,-i*.095,0],[(i+1)*.72,-(i+1)*.095,0],r,r-.052,18);
  }
  const lamps: Vec[] = [];
  for(let x=-280;x<=280;x+=20) {
    for (const z of [-183,-119,-101]) {
      if (Math.abs(x+28) < 11 || Math.abs(x-250)<11) continue;
      lamps.push([x,.204,z]);
    }
  }
  const blue = new THREE.MeshBasicMaterial({color:0x9ddffe,toneMapped:false});
  const glow = new THREE.MeshBasicMaterial({color:0x85d2ff,map:getTextures().softDot,blending:THREE.AdditiveBlending,
    transparent:true,depthWrite:false,opacity:.52,side:THREE.DoubleSide});
  const lens = new THREE.InstancedMesh(new THREE.SphereGeometry(.093,7,5),blue,lamps.length);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(.95,.95),glow,lamps.length);
  const matrix = new THREE.Matrix4();
  lamps.forEach(([x,y,z],i)=>{
    matrix.makeTranslation(x,y,z);
    lens.setMatrixAt(i,matrix);
    halo.setMatrixAt(i,matrix);
    box(group,ochre,[x,.095,z],[.15,.18,.15]);
  });
  group.add(lens,halo);
  for (const [x,z] of [[-29,-33],[64,42],[-102,29]]) {
    for(let i=0;i<3;i++) {
      const stand = joint(group,[x+i*2.6,0,z]);
      box(stand,dark,[0,.079,0],[.49,.096,.49]);
      segment(stand,red,[0,.094,0],[0,.784,0],.2,.039,12);
      segment(stand,white,[0,.415,0],[0,.564,0],.128,.094,12);
    }
  }
  return (t: number) => {
    flap.rotation.z = Math.sin(t*2.13)*.063 + Math.cos(t*3.43)*.038;
    flap.rotation.y = .31 + Math.sin(t*.76)*.111;
  };
}