import { pavement } from "./surface";
import { FOREST_BELTS, FOREST_CRATERS } from "./forestWorld";
import type { MissionId } from "./types";

type Position = { x: number; z: number };

export function mapBase(mission: MissionId = "airfield") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1460;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);

  if (mission === "forest") {
    ctx.translate(365, 365);
    // Field patchwork background
    ctx.fillStyle = "#3e4632";
    ctx.fillRect(-365, -365, 730, 730);
    for (let fx = -4; fx <= 4; fx++) {
      for (let fz = -4; fz <= 4; fz++) {
        const c = Math.abs(fx * 3 + fz * 5) % 4;
        ctx.fillStyle = c === 0 ? "#5a5436" : c === 1 ? "#383226" : c === 2 ? "#3f4b32" : "#4c4a35";
        ctx.fillRect(fx * 95 - 40, fz * 88 - 40, 95, 88);
      }
    }
    // Dirt crossroads tracks
    ctx.strokeStyle = "#766549";
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let z = -220; z <= 160; z += 10) {
      const x = -4 - Math.sin(z * 0.012) * 8;
      if (z === -220) ctx.moveTo(x, z);
      else ctx.lineTo(x, z);
    }
    ctx.stroke();
    ctx.beginPath();
    for (let x = -180; x <= 180; x += 10) {
      const z = 8 + Math.sin(x * 0.014) * 6;
      if (x === -180) ctx.moveTo(x, z);
      else ctx.lineTo(x, z);
    }
    ctx.stroke();

    // Dense tree belts (лесопосадки)
    ctx.strokeStyle = "#1d2f22";
    ctx.lineCap = "round";
    for (const b of FOREST_BELTS) {
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.z0);
      ctx.lineTo(b.x1, b.z1);
      ctx.stroke();
    }
    // Craters
    ctx.fillStyle = "#2b241c";
    for (const [cx, cz, cr] of FOREST_CRATERS) {
      ctx.beginPath();
      ctx.arc(cx, cz, cr * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fortified trench lines & ruined buildings
    ctx.fillStyle = "#c2b69d";
    ctx.fillRect(-34, -27, 11, 9);
    ctx.fillRect(26, -57, 11, 9);
    ctx.strokeStyle = "#d9c28a";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-26, -98); ctx.lineTo(30, -96);
    ctx.moveTo(-26, 22); ctx.lineTo(-10, 22);
    ctx.moveTo(96, -2); ctx.lineTo(96, 46);
    ctx.stroke();

    // Grid lines
    ctx.fillStyle = "#ffffff22";
    for (let i = -350; i < 350; i += 50) {
      ctx.fillRect(-365, i, 730, 0.5);
      ctx.fillRect(i, -365, 0.5, 730);
    }
    ctx.fillStyle = "#edf0e2";
    ctx.textAlign = "center";
    ctx.font = "600 10px Inter, sans-serif";
    for (const [label, x, z] of [
      ["СТАРТ", -4, -196],
      ["БЛОКПОСТ «СЕВЕР»", -4, -120],
      ["ПЕРЕКРЁСТОК", 6, -24],
      ["ХУТОР", -38, -42],
      ["ВОСТОЧНАЯ ОПУШКА", 108, 62],
    ] as const) {
      ctx.fillText(label, x, z);
    }
    return canvas;
  }

  // Airfield (Gostomel)
  ctx.translate(340, 445);
  ctx.fillStyle = "#363f39";
  ctx.fillRect(-340, -445, 730, 730);
  ctx.fillStyle = "#23332e";
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 750 - 340;
    const z = -258 - Math.random() * 220;
    if (Math.hypot(x + 28, z + 295) < 38 || Math.abs(x + 28) < 15) continue;
    ctx.beginPath();
    ctx.arc(x, z, 4 + Math.random() * 12, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const a of pavement) {
    ctx.fillStyle = a.cover === "slab" ? "#6a716c" : a.cover === "tar" ? "#262f2f" : "#716f5d";
    ctx.fillRect(a.x - a.width / 2, a.z - a.depth / 2, a.width, a.depth);
  }
  ctx.fillStyle = "#b9b8ab9e";
  for (let i = -400; i < 400; i += 25) ctx.fillRect(i, -151, 11, 1.2);
  ctx.fillRect(-400, -179, 800, 0.8);
  ctx.fillRect(-400, -123, 800, 0.8);
  ctx.fillStyle = "#b1b3a6";
  for (const [x, z, w, h] of [
    [10, 82, 140, 36], [-154, 58, 98, 40], [171, 48, 50, 28], [-211, 140, 30, 20],
    [-8, 94, 12, 12], [-43, -234, 30, 10], [38, -291, 15, 10], [80, -275, 14, 9],
    [124, -297, 14, 10], [-128, -305, 13, 10],
  ]) {
    ctx.fillRect(x, z, w, h);
  }
  ctx.fillStyle = "#ffffff26";
  for (let i = -400; i < 400; i += 50) {
    ctx.fillRect(-340, i, 730, 0.45);
    ctx.fillRect(i, -445, 0.45, 730);
  }
  ctx.fillStyle = "#e1e5da";
  ctx.textAlign = "center";
  ctx.font = "500 9px Inter, sans-serif";
  for (const [label, x, z] of [
    ["ЛЕСОПОЛОСА", -129, -334],
    ["КПП", -10, -216],
    ["ВПП", 60, -144],
    ["ПЕРРОН", 0, 6],
    ["ТЕРМИНАЛ", 80, 132],
    ["АНГАР", -104, 112],
  ] as const) {
    ctx.fillText(label, x, z);
  }
  return canvas;
}

export function drawMap(
  canvas: HTMLCanvasElement,
  base: HTMLCanvasElement,
  player: Position,
  yaw: number,
  squad: { pos: Position; state: string }[],
  enemies: { pos: Position; alive: boolean; alert: boolean }[],
  vehicles: { pos: Position; faction: "ru" | "ua"; alive: boolean }[],
  destination: Position | null,
  mission: MissionId = "airfield",
) {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const ratio = mission === "forest" ? w / 440 : w / 550;
  const cx = mission === "forest" ? Math.min(80, Math.max(-70, player.x)) : Math.min(115, Math.max(-65, player.x));
  const cz = mission === "forest" ? Math.min(40, Math.max(-130, player.z)) : Math.min(9, Math.max(-170, player.z));
  const ox = mission === "forest" ? -365 : -340;
  const oz = mission === "forest" ? -365 : -445;

  const x = (n: number) => w / 2 + (n - cx) * ratio;
  const z = (n: number) => w / 2 + (n - cz) * ratio;
  ctx.clearRect(0, 0, w, w);
  ctx.fillStyle = "#1c241f";
  ctx.fillRect(0, 0, w, w);
  ctx.drawImage(base, x(ox), z(oz), 730 * ratio, 730 * ratio);
  ctx.lineWidth = 2.5;

  // Armored vehicles
  for (const v of vehicles) {
    if (!v.alive) continue;
    ctx.fillStyle = v.faction === "ru" ? "#60b0f4" : "#f05a47";
    ctx.fillRect(x(v.pos.x) - 6, z(v.pos.z) - 6, 12, 12);
    ctx.strokeStyle = "#111";
    ctx.strokeRect(x(v.pos.x) - 6, z(v.pos.z) - 6, 12, 12);
  }

  // Known/alerted enemy contacts
  for (const e of enemies) {
    if (!e.alive || !e.alert) continue;
    ctx.fillStyle = "#ef5340";
    ctx.beginPath();
    ctx.arc(x(e.pos.x), z(e.pos.z), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (destination) {
    ctx.save();
    ctx.translate(x(destination.x), z(destination.z));
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = ctx.strokeStyle = "#ffb143";
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeRect(-14, -14, 28, 28);
    ctx.restore();
  }
  for (const a of squad) {
    ctx.fillStyle = a.state === "down" ? "#c57f62" : "#67c1f5";
    ctx.beginPath();
    ctx.arc(x(a.pos.x), z(a.pos.z), 5.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(x(player.x), z(player.z));
  ctx.rotate(-yaw);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#121a1c";
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 5);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#f1efe3";
  ctx.font = "600 22px Inter, sans-serif";
  ctx.fillText("С", w - 44, 43);
  ctx.fillRect(25, w - 27, 50 * ratio, 3);
  ctx.font = "500 18px Inter, sans-serif";
  ctx.fillText("50 м", 27, w - 36);
}
