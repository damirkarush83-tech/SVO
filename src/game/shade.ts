import * as THREE from "three";
import type { Collider } from "./world";

// Paint the diffuse contact under vegetation and architecture into one
// ground-aligned sheet. It also covers the area beyond the dynamic shadow map.
export function shadeLayer(parent: THREE.Group, solid: Collider[], fullLight: boolean) {
  const canvas = document.createElement("canvas");
  const scale = fullLight ? 3 : 2;
  canvas.width = 1024 * scale;
  canvas.height = 800 * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.translate(512, 550);

  const brush = document.createElement("canvas");
  brush.width = brush.height = 96;
  const brushCtx = brush.getContext("2d")!;
  const gradient = brushCtx.createRadialGradient(48,48,1,48,48,48);
  gradient.addColorStop(0,"#040b12f0");
  gradient.addColorStop(.51,"#040b1294");
  gradient.addColorStop(1,"#03080c00");
  brushCtx.fillStyle = gradient;
  brushCtx.fillRect(0,0,96,96);
  function stamp(x: number, z: number, w: number, d: number, opacity: number) {
    ctx.globalAlpha = opacity;
    ctx.drawImage(brush,x - w/2,z - d/2,w,d);
  }
  for (const c of solid) {
    const w = c.maxX-c.minX, h = c.maxZ-c.minZ;
    if (w>170 || h>170) continue;
    const x = (c.minX+c.maxX)/2, z = (c.minZ+c.maxZ)/2;
    stamp(x,z,w*1.6+1,h*1.6+1,.7);
    if (c.maxY>9 && w>11) {
      ctx.fillStyle="#05090e";
      for (let i=0;i<10;i++) {
        ctx.globalAlpha=.026;
        ctx.fillRect(c.minX-i*.65, c.minZ-i*.46, w,h);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1024,800), new THREE.MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
  }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(0,.032,-150);
  shade.renderOrder=-1;
  parent.add(shade);

  return (x: number,z: number,w: number,h: number,tree: boolean) => {
    if (!tree) {
      stamp(x,z,w*1.7,h*1.3,.25);
      return;
    }
    stamp(x,z,w*1.18,w,.43);
    ctx.save();
    ctx.translate(x,z);
    ctx.rotate(-.9);
    stamp(0,-h*.92,w*1.08,h*1.86,fullLight ? .13 : .32);
    stamp(0,-h*.46,w*.21,h,fullLight ? .14 : .26);
    ctx.restore();
  };
}