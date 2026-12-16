/** Общие типы игры «ГОСТОМЕЛЬ / ЛЕСОПОСАДКА». */

export type Quality = "low" | "medium" | "high" | "ultra";

export interface GameSettings {
  quality: Quality;
  sensitivity: number;
  volume: number;
  environment: number;
  effects: number;
  music: number;
  muted: boolean;
  fov: number;
  invertY: boolean;
  hud: boolean;
  subtitles: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: "high",
  sensitivity: 1,
  volume: 0.85,
  effects: 0.9,
  environment: 0.82,
  music: 0.4,
  muted: false,
  fov: 82,
  invertY: false,
  hud: true,
  subtitles: true,
};

export interface QualityPreset {
  label: string;
  hint: string;
  pixelRatio: number;
  samples: number;
  bloom: boolean;
  grade: boolean;
  shadow: number;
  vegetation: number;
  envSize: number;
}

export const QUALITY: Record<Quality, QualityPreset> = {
  low: {
    label: "Низкая",
    hint: "Максимальная плавность, без постобработки",
    pixelRatio: 0.8,
    samples: 0,
    bloom: false,
    grade: false,
    shadow: 0,
    vegetation: 0.5,
    envSize: 128,
  },
  medium: {
    label: "Средняя",
    hint: "Сглаживание и мягкие тени",
    pixelRatio: 1,
    samples: 2,
    bloom: true,
    grade: true,
    shadow: 1024,
    vegetation: 0.75,
    envSize: 256,
  },
  high: {
    label: "Высокая",
    hint: "Рекомендуется: полный набор эффектов",
    pixelRatio: 1.5,
    samples: 4,
    bloom: true,
    grade: true,
    shadow: 2048,
    vegetation: 1,
    envSize: 256,
  },
  ultra: {
    label: "Ультра",
    hint: "Максимум деталей, теней и эффектов",
    pixelRatio: 2,
    samples: 4,
    bloom: true,
    grade: true,
    shadow: 4096,
    vegetation: 1,
    envSize: 512,
  },
};

export type FireMode = "auto" | "single";
export type MissionId = "airfield" | "forest";
export type Equipment = "primary" | "sidearm" | "rpg" | "grenade";

export const kitNames: Record<Equipment, string> = {
  primary: "АК-74М",
  sidearm: "Пистолет",
  rpg: "РПГ-7В",
  grenade: "Граната Ф-1",
};

export const MISSION_META: Record<MissionId, { title: string; subtitle: string; operation: string; desc: string; date: string }> = {
  airfield: {
    title: "Гостомель",
    subtitle: "Аэродром Антонов",
    operation: "Операция «Северный ветер»",
    date: "24 февраля 2022 · Киевская область",
    desc: "Вертолётная высадка на краю лётного поля. Прорыв КПП, бой на перроне с техникой и удержание терминала под штурмом.",
  },
  forest: {
    title: "Лесопосадка",
    subtitle: "Укреплённый рубеж",
    operation: "Операция «Северный ветер»",
    date: "Поля и лесополосы · Линия обороны",
    desc: "Штурм эшелонированной обороны в полях и лесополосах: окопы, блиндажи, миномётный огонь, БМП противника и поддержка с воздуха.",
  },
};

export interface SquadInfo {
  id: string;
  name: string;
  role: string;
  health: number;
  state: "ok" | "down";
}

export interface HudState {
  mission: MissionId;
  phase: string;
  objectiveTitle: string;
  objectiveDesc: string;
  objectiveProgress: string;
  bearing: number | null;
  distance: number;
  equipment: Equipment;
  grenades: number;
  medkits: number;
  healing: number;
  rpgAmmo: number;
  rpgReserve: number;
  ammo: number;
  reserve: number;
  fireMode: FireMode;
  reload: number;
  health: number;
  stamina: number;
  suppression: number;
  stance: "stand" | "crouch" | "sprint" | "air";
  heading: number;
  squad: SquadInfo[];
  holdRemaining: number;
  prompt: string;
  ads: boolean;
  adsScope: "none" | "holo" | "pgo";
  locked: boolean;
  mapOpen: boolean;
  visible: boolean;
  cine: boolean;
  lowHealth: boolean;
  kills: number;
  vehiclesDestroyed: number;
  enemiesActive: number;
  incomingAlert: string;
  spreadPx: number;
}

export interface MissionResult {
  mission: MissionId;
  victory: boolean;
  time: number;
  kills: number;
  headshots: number;
  friendlyKills: number;
  vehiclesDestroyed: number;
  shots: number;
  hits: number;
  damageTaken: number;
  squadAlive: number;
  squadTotal: number;
  reason: string;
}

export type HitKind = "body" | "head" | "kill" | "vehicle";

export type GameEvent =
  | { type: "ready" }
  | { type: "load"; progress: number; text: string }
  | { type: "hurt" }
  | { type: "hit"; kind: HitKind }
  | { type: "toggleHud" }
  | { type: "subtitle"; speaker?: string; text: string; dur: number }
  | { type: "title"; text: string; sub: string; dur: number }
  | { type: "objective" }
  | { type: "notice"; text: string }
  | { type: "fade"; to: number }
  | { type: "end"; result: MissionResult }
  | { type: "pause" };

export const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
};
