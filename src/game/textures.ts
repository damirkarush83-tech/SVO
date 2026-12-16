import { canvasMap } from "./maps";
import * as THREE from "three";

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function cv(w: number, h: number, draw: DrawFn): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx, w, h);
  return c;
}

function tex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = repeatX, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function cloneTex(t: THREE.CanvasTexture, rx: number, ry: number): THREE.CanvasTexture {
  const c = t.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

function speckle(ctx: CanvasRenderingContext2D, rnd: () => number, n: number, palette: string[], minS: number, maxS: number, alpha = 1) {
  const prev = ctx.globalAlpha;
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alpha * (0.35 + rnd() * 0.65);
    ctx.fillStyle = palette[(rnd() * palette.length) | 0];
    const s = minS + rnd() * (maxS - minS);
    ctx.fillRect(rnd() * 520 - 4, rnd() * 520 - 4, s, s);
  }
  ctx.globalAlpha = prev;
}

function softBlots(ctx: CanvasRenderingContext2D, rnd: () => number, w: number, h: number, n: number, colors: string[], minR: number, maxR: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = minR + rnd() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, colors[(rnd() * colors.length) | 0]);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha * (0.5 + rnd() * 0.5);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
}

export interface TextureSet {
  concrete: THREE.CanvasTexture;
  gravel: THREE.CanvasTexture;
  facade: THREE.CanvasTexture;
  facadeEmissive: THREE.CanvasTexture;
  corrugated: THREE.CanvasTexture;
  roof: THREE.CanvasTexture;
  chainlink: THREE.CanvasTexture;
  camoRu: THREE.CanvasTexture;
  camoUa: THREE.CanvasTexture;
  fabric: THREE.CanvasTexture;
  metal: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  flash: THREE.CanvasTexture;
  softDot: THREE.CanvasTexture;
  hole: THREE.CanvasTexture;
  mriya: THREE.CanvasTexture;
  all: THREE.CanvasTexture[];
}

let cache: TextureSet | null = null;

export function setAnisotropy(n: number) {
  if (!cache) return;
  for (const t of cache.all) t.anisotropy = Math.min(8, n);
}

export function getTextures(): TextureSet {
  if (cache) return cache;
  const all: THREE.CanvasTexture[] = [];
  const reg = <T extends THREE.CanvasTexture>(t: T): T => {
    t.anisotropy = 8;
    all.push(t);
    return t;
  };

  const gravel = reg(
    tex(
      cv(256, 256, (c, w, h) => {
        const r = mulberry(31);
        c.fillStyle = "#5d5c56";
        c.fillRect(0, 0, w, h);
        speckle(c, r, 9000, ["#8e8c82", "#3e3d38", "#6f6e66", "#a9a699", "#4b4a45"], 1.5, 4, 0.8);
      }),
      1,
      1,
    ),
  );

  const concrete = reg(tex(canvasMap("slab", 512)));

  /* -------------------- фасад терминала + свет окон ------------------- */
  const lit: boolean[] = [];
  {
    const r = mulberry(77);
    for (let i = 0; i < 48; i++) lit.push(r() < 0.22);
  }
  const drawFacade = (emissive: boolean) =>
    cv(512, 512, (c, w, h) => {
      c.fillStyle = emissive ? "#000" : "#7e8287";
      c.fillRect(0, 0, w, h);
      if (!emissive) {
        softBlots(c, mulberry(78), w, h, 16, ["rgba(60,62,66,0.35)", "rgba(150,150,150,0.25)"], 20, 90, 0.6);
      }
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 8; col++) {
          const x = col * 64 + 9;
          const y = row * 64 + 12;
          const ww = 46;
          const hh = 40;
          const isLit = lit[row * 8 + col];
          if (emissive) {
            if (isLit) {
              const g = c.createLinearGradient(x, y, x, y + hh);
              g.addColorStop(0, "#ffd394");
              g.addColorStop(1, "#ff9e45");
              c.fillStyle = g;
              c.fillRect(x, y, ww, hh);
            }
            continue;
          }
          const g = c.createLinearGradient(x, y, x + ww * 0.4, y + hh);
          if (isLit) {
            g.addColorStop(0, "#e8c48e");
            g.addColorStop(1, "#b98b52");
          } else {
            g.addColorStop(0, "#5d7787");
            g.addColorStop(0.5, "#263843");
            g.addColorStop(1, "#16232c");
          }
          c.fillStyle = g;
          c.fillRect(x, y, ww, hh);
          c.fillStyle = emissive ? "#000" : "#6e7378";
          c.fillRect(x + ww / 2 - 1.5, y, 3, hh);
          c.fillRect(x, y + hh / 2 - 1.5, ww, 3);
          c.fillStyle = emissive ? "#000" : "rgba(20,22,24,0.7)";
          c.fillRect(x - 3, y + hh, ww + 6, 4);
          c.fillStyle = emissive ? "#000" : "rgba(255,255,255,0.10)";
          c.fillRect(x, y, ww, 3);
        }
      }
      if (!emissive) {
        c.fillStyle = "rgba(26,28,30,0.45)";
        c.fillRect(0, 0, w, 8);
      }
    });
  const facade = reg(tex(drawFacade(false), 1, 1));
  const facadeEmissive = reg(tex(drawFacade(true), 1, 1));

  /* --------------------------- профнастил ---------------------------- */
  const drawCorrugated = (base: string, rust: number) =>
    cv(256, 256, (c, w, h) => {
      const r = mulberry(91 + rust);
      c.fillStyle = base;
      c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) {
        const g = c.createLinearGradient(x, 0, x + 12, 0);
        g.addColorStop(0, "rgba(255,255,255,0.16)");
        g.addColorStop(0.35, "rgba(255,255,255,0.02)");
        g.addColorStop(0.7, "rgba(0,0,0,0.22)");
        g.addColorStop(1, "rgba(0,0,0,0.05)");
        c.fillStyle = g;
        c.fillRect(x, 0, 12, h);
        c.fillStyle = "rgba(0,0,0,0.25)";
        c.fillRect(x + 11, 0, 1, h);
      }
      softBlots(c, r, w, h, 12, ["rgba(120,72,40,0.35)", "rgba(20,22,24,0.35)", "rgba(90,96,100,0.3)"], 12, 70, 0.7);
      speckle(c, r, 2600, ["#8b7a66", "#2f3133", "#7d8488"], 1, 2.4, 0.35);
    });
  const corrugated = reg(tex(drawCorrugated("#7d858a", 1), 1, 1));
  const roof = reg(tex(drawCorrugated("#565b5f", 2), 1, 1));

  /* --------------------------- сетка-рабица --------------------------- */
  const chainlink = reg(
    tex(
      cv(128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.strokeStyle = "rgba(196,202,205,0.95)";
        c.lineWidth = 1.25;
        const step = 16;
        for (let k = -w; k < w * 2; k += step) {
          c.beginPath();
          c.moveTo(k, 0);
          c.lineTo(k + h, h);
          c.stroke();
          c.beginPath();
          c.moveTo(k, 0);
          c.lineTo(k - h, h);
          c.stroke();
        }
        c.lineWidth = 5;
        c.strokeStyle = "rgba(170,176,180,1)";
        c.beginPath();
        c.moveTo(0, 2.5);
        c.lineTo(w, 2.5);
        c.stroke();
      }),
      1,
      1,
    ),
  );

  /* ----------------------------- камуфляж ----------------------------- */
  const camoRu = reg(tex(canvasMap("spruce")));
  const camoUa = reg(tex(canvasMap("sand")));
  const fabric = reg(tex(canvasMap("weave")));

  /* --------------------------- металл и краска ------------------------ */
  const metal = reg(
    tex(
      cv(512, 512, (c, w, h) => {
        const r = mulberry(404);
        c.drawImage(canvasMap("alloy"), 0, 0, w, h);
        c.fillStyle = "rgba(255,255,251,.36)";
        c.fillRect(0, 0, w, h);
        softBlots(c, r, w, h, 26, ["rgba(255,255,255,0.16)", "rgba(60,64,68,0.25)", "rgba(120,110,96,0.2)"], 30, 160, 0.6);
        for (let i = 0; i < 520; i++) {
          c.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.09)";
          c.fillRect(r() * w, r() * h, r() * 90 + 8, 1);
        }
        // панели и заклёпки
        c.fillStyle = "rgba(40,44,48,0.35)";
        c.fillRect(0, 255, w, 2);
        c.fillRect(255, 0, 2, h);
        for (let y = 24; y < h; y += 48) {
          for (let x = 24; x < w; x += 48) {
            c.fillStyle = "rgba(40,44,48,0.32)";
            c.beginPath();
            c.arc(x, y, 2.4, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = "rgba(255,255,255,0.35)";
            c.beginPath();
            c.arc(x - 0.8, y - 0.8, 1.1, 0, Math.PI * 2);
            c.fill();
          }
        }
        for (let i = 0; i < 40; i++) {
          c.strokeStyle = "rgba(52,52,52,0.25)";
          c.lineWidth = 0.7;
          c.beginPath();
          const x = r() * w;
          const y = r() * h;
          c.moveTo(x, y);
          c.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 16);
          c.stroke();
        }
      }),
      1,
      1,
    ),
  );

  const sandbag = reg(
    tex(
      cv(128, 128, (c, w, h) => {
        const r = mulberry(707);
        c.fillStyle = "#9a8b69";
        c.fillRect(0, 0, w, h);
        softBlots(c, r, w, h, 14, ["rgba(70,60,44,0.4)", "rgba(170,154,118,0.4)"], 8, 40, 0.7);
        for (let y = 0; y < h; y += 4) {
          c.fillStyle = "rgba(60,50,36,0.16)";
          c.fillRect(0, y, w, 1);
        }
        for (let x = 0; x < w; x += 4) {
          c.fillStyle = "rgba(230,214,170,0.09)";
          c.fillRect(x, 0, 1, h);
        }
        speckle(c, r, 1800, ["#6c5f47", "#c1b087", "#4a4132"], 1, 2, 0.4);
      }),
      1,
      1,
    ),
  );

  /* ------------------------------ частицы ----------------------------- */
  const smoke = reg(
    tex(
      cv(128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        const r = mulberry(808);
        for (let i = 0; i < 16; i++) {
          const x = 64 + (r() - 0.5) * 62;
          const y = 64 + (r() - 0.5) * 62;
          const rad = 16 + r() * 30;
          const g = c.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, "rgba(255,255,255,0.20)");
          g.addColorStop(0.6, "rgba(255,255,255,0.07)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
        }
      }),
      1,
      1,
      false,
    ),
  );

  const softDot = reg(
    tex(
      cv(64, 64, (c, w, h) => {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.35, "rgba(255,255,255,0.55)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.clearRect(0, 0, w, h);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }),
      1,
      1,
      false,
    ),
  );

  const flash = reg(
    tex(
      cv(128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        const r = mulberry(909);
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 40);
        g.addColorStop(0, "rgba(255,255,236,1)");
        g.addColorStop(0.3, "rgba(255,214,140,0.8)");
        g.addColorStop(0.7, "rgba(255,140,50,0.25)");
        g.addColorStop(1, "rgba(255,120,30,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + r();
          const len = 34 + r() * 26;
          const lg = c.createLinearGradient(64, 64, 64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
          lg.addColorStop(0, "rgba(255,240,200,0.85)");
          lg.addColorStop(1, "rgba(255,170,80,0)");
          c.strokeStyle = lg;
          c.lineWidth = 3 + r() * 3;
          c.beginPath();
          c.moveTo(64, 64);
          c.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
          c.stroke();
        }
      }),
      1,
      1,
    ),
  );

  const hole = reg(
    tex(
      cv(64, 64, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 26);
        g.addColorStop(0, "rgba(8,8,8,1)");
        g.addColorStop(0.3, "rgba(20,18,16,0.95)");
        g.addColorStop(0.52, "rgba(120,114,102,0.5)");
        g.addColorStop(1, "rgba(120,114,102,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.strokeStyle = "rgba(30,28,24,0.5)";
        c.lineWidth = 1;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.3;
          c.beginPath();
          c.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8);
          c.lineTo(32 + Math.cos(a) * (16 + (i % 3) * 4), 32 + Math.sin(a) * (16 + (i % 3) * 4));
          c.stroke();
        }
      }),
      1,
      1,
    ),
  );

  /* --------------------- бортовая надпись «МРІЯ» ---------------------- */
  const mriya = reg(
    tex(
      cv(1024, 192, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.font = `900 150px "Arial Narrow", "Arial", "DejaVu Sans", sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = "rgba(24,56,103,0.97)";
        c.fillText("МРІЯ", w / 2, h / 2 + 6);
        c.strokeStyle = "rgba(30,36,40,0.5)";
        c.lineWidth = 3;
        c.strokeText("МРІЯ", w / 2, h / 2 + 6);
      }),
      1,
      1,
    ),
  );

  const set: TextureSet = {
    concrete,
    gravel,
    facade,
    facadeEmissive,
    corrugated,
    roof,
    chainlink,
    camoRu,
    camoUa,
    fabric,
    metal,
    sandbag,
    smoke,
    flash,
    softDot,
    hole,
    mriya,
    all,
  };
  cache = set;
  return set;
}
