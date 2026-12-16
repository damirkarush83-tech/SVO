import * as THREE from "three";
import { buildWorld, POI, type World } from "./world";
import { buildForestWorld, FOREST_POI } from "./forestWorld";
import {
  buildSoldier,
  poseRig,
  startRagdoll,
  stepRagdoll,
  type HitRegion,
  type RagdollState,
  type Rig as SoldierRig,
} from "./soldier";
import {
  buildAttackJet,
  buildMi8,
  type Helicopter,
  type JetRig,
} from "./aircraft";
import {
  buildWreck,
  createCombatVehicle,
  type CombatVehicle,
} from "./vehicles";
import {
  handModels,
  type HandModel,
} from "./heldItems";
import { getTextures } from "./textures";
import { preloadMaps, skyTexture } from "./maps";
import { drawMap, mapBase } from "./fieldMap";
import { loadModels3D, type LoadedModels } from "./assets3d";
import { getSound, type VoiceClip } from "./audio";
import { surfaceAt } from "./surface";
import {
  MISSION_META,
  QUALITY,
  type Equipment,
  type FireMode,
  type GameEvent,
  type GameSettings,
  type HudState,
  type MissionId,
  type MissionResult,
  type QualityPreset,
  type SquadInfo,
} from "./types";

const MAG_SIZE = 30;
const PISTOL_MAG = 8;

const EYE = 1.66;
const CROUCH_EYE = 1.05;
const PLAYER_R = 0.42;
const GRAVITY = 22;
const CINE_END = 24;
const HOLD_DURATION = 75;
const STEP_SIZE = 1 / 60;

interface Actor {
  id: string;
  side: "ru" | "ua";
  name: string;
  role: string;
  rig: SoldierRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  withRpg: boolean;
  rpgCooldown: number;
  phase: number;
  speed: number;
  crouch: number;
  fireCd: number;
  burst: number;
  burstCd: number;
  flinch: number;
  aimPitch: number;
  target: THREE.Vector3 | null;
  rethink: number;
  moveMode: "cover" | "flank" | "advance" | "hold";
  zone: number;
  alert: boolean;
  flashT: number;
  ragdoll: RagdollState | null;
  bloodPoolDone: boolean;
}

interface Tracer {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  fromSide: "ru" | "ua" | "player";
  damage: number;
}

interface Rocket {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  smokeT: number;
  fromSide: "ru" | "ua" | "player";
  radius: number;
  damage: number;
  vehDamage: number;
}

interface Grenade {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  fromSide: "ru" | "ua" | "player";
}

interface Casing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  bounced: boolean;
}

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  grow: number;
  baseScale: number;
  gravity: number;
  baseOpacity: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface ActiveHeli {
  heli: Helicopter;
  role: "intro" | "reinforce" | "gunship";
  faction: "ru" | "ua";
  t: number;
  phase: "in" | "hover" | "out" | "run";
  from: THREE.Vector3;
  hoverPos: THREE.Vector3;
  to: THREE.Vector3;
  dropZone: number;
  dropped: boolean;
  fireCd: number;
  salvos: number;
  hp: number;
  alive: boolean;
}

interface ActiveJet {
  jet: JetRig;
  start: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  t: number;
  dur: number;
  bombDropped: boolean;
  bombT: number;
  soundDone: boolean;
}

interface FlyingTurret {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface Callbacks {
  onHud: (s: HudState) => void;
  onEvent: (e: GameEvent) => void;
}

export class Game {
  private mount: HTMLElement;
  private cb: Callbacks;
  private settings: GameSettings;
  private q: QualityPreset;
  private mission: MissionId;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private weaponScene!: THREE.Scene;
  private weaponCam!: THREE.PerspectiveCamera;
  private models: LoadedModels = { ak: null, pistol: null, mi17: null, jet: null, tank: null, humvee: null, armyman: null, hangar: null };
  private world!: World;
  private sunLight!: THREE.DirectionalLight;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapBase!: HTMLCanvasElement;

  private raf = 0;
  private disposed = false;
  private paused = false;
  private ended = false;
  private locked = false;
  private mapOpen = false;
  private cine = true;
  private cineT = 0;
  private cineStage = 0;
  private time = 0;
  private missionTime = 0;
  private lastFrame = 0;
  private acc = 0;
  private hudTimer = 0;
  private endFade = 0;

  // Player state
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private crouch = 0;
  private targetCrouch = 0;
  private health = 100;
  private stamina = 100;
  private regenDelay = 0;
  private hurtTime = 0;
  private suppression = 0;
  private earRingCd = 0;
  private heartbeatT = 0;
  private shake = 0;
  private bob = 0;
  private stepDist = 0;
  private sway = new THREE.Vector2();
  private recoilPitch = 0;
  private recoilYaw = 0;
  private kick = 0;

  // Equipment & ammo
  private equip: Equipment = "primary";
  private fireMode: FireMode = "auto";
  private primaryMag = MAG_SIZE;
  private primaryRes = 240;
  private pistolMag = PISTOL_MAG;
  private pistolRes = 60;
  private rpgAmmo = 1;
  private rpgReserve = 5;
  private grenades = 4;
  private medkits = 3;
  private healing = 0;
  private reloadT = 0;
  private reloadDur = 0;
  private fireCd = 0;
  private ads = 0;
  private adsTarget = false;
  private firing = false;
  private switchT = 0;
  private flashT = 0;
  private muzzleLightT = 0;
  private hands!: Record<Equipment, HandModel>;
  private weaponRoot = new THREE.Group();

  // Input
  private keys = new Set<string>();
  private keyHandler!: (e: KeyboardEvent) => void;
  private keyUpHandler!: (e: KeyboardEvent) => void;
  private mouseMoveHandler!: (e: MouseEvent) => void;
  private mouseDownHandler!: (e: MouseEvent) => void;
  private mouseUpHandler!: (e: MouseEvent) => void;
  private ctxHandler!: (e: MouseEvent) => void;
  private lockHandler!: () => void;
  private resizeHandler!: () => void;

  // Objective progression
  private stage = 0; // 0: obj1, 1: obj2, 2: obj3, 3: hold, 4: won
  private holdRem = -1;
  private kills = 0;
  private headshots = 0;
  private friendlyKills = 0;
  private shadowTick = 0;
  private blastLights: { light: THREE.PointLight; life: number; maxLife: number; baseInt: number }[] = [];
  private dustPoints: THREE.Points | null = null;
  private sharedFlashMat: THREE.SpriteMaterial | null = null;
  private sharedSmokeMat: THREE.SpriteMaterial | null = null;
  private sharedBloodMat: THREE.SpriteMaterial | null = null;
  private shots = 0;
  private hits = 0;
  private damageTaken = 0;
  private vehiclesDestroyed = 0;
  private prompt = "";
  private activeCrate = -1;

  // Entities & VFX
  private squad: Actor[] = [];
  private enemies: Actor[] = [];
  private vehicles: CombatVehicle[] = [];
  private helis: ActiveHeli[] = [];
  private jets: ActiveJet[] = [];
  private tracers: Tracer[] = [];
  private rockets: Rocket[] = [];
  private activeGrenades: Grenade[] = [];
  private casings: Casing[] = [];
  private particles: Particle[] = [];
  private shocks: Shockwave[] = [];
  private decals: THREE.Mesh[] = [];
  private flyingTurrets: FlyingTurret[] = [];
  private fxGroup = new THREE.Group();
  private corpseGroup = new THREE.Group();

  // Shared geometries & materials
  private tracerGeo = new THREE.BoxGeometry(0.032, 0.032, 2.2);
  private ruTracerMat = new THREE.MeshBasicMaterial({ color: 0xffd07a, toneMapped: false });
  private uaTracerMat = new THREE.MeshBasicMaterial({ color: 0xff623b, toneMapped: false });
  private casingGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.048, 6);
  private casingMat = new THREE.MeshStandardMaterial({ color: 0xc8a448, roughness: 0.25, metalness: 0.92 });
  private shockGeo = new THREE.RingGeometry(0.6, 1.0, 28);
  private craterTex!: THREE.CanvasTexture;
  private bloodTex!: THREE.CanvasTexture;

  // Timers for dynamic warfare events
  private artilleryCd = 14;
  private reinforceCd = 24;
  private gunshipCd = 38;
  private jetCd = 30;
  private incomingTimer = 0;
  private incomingLabel = "";
  private radioCd = new Map<string, number>();
  private lastShotSound = 0;

  // Scratch objects
  private tmpV = new THREE.Vector3();

  constructor(mount: HTMLElement, settings: GameSettings, cb: Callbacks, mission: MissionId = "airfield") {
    this.mount = mount;
    this.settings = settings;
    this.q = QUALITY[settings.quality];
    this.cb = cb;
    this.mission = mission;
    this.shockGeo.rotateX(-Math.PI / 2);
  }

  private get startPos(): THREE.Vector3 {
    return this.mission === "forest" ? FOREST_POI.start : POI.lz;
  }

  private getObjPos(): THREE.Vector3 {
    if (this.mission === "forest") {
      if (this.stage === 0) return FOREST_POI.outpost1;
      if (this.stage === 1) return FOREST_POI.crossroads;
      if (this.stage === 2) return FOREST_POI.eastBelt;
      return FOREST_POI.extract;
    }
    if (this.stage === 0) return POI.checkpoint;
    if (this.stage === 1) return POI.apron;
    if (this.stage === 2) return POI.terminal;
    return POI.holdCenter;
  }

  private phaseInfo(): { phase: string; title: string; desc: string; progress: string } {
    if (this.mission === "forest") {
      const aliveZone = (z: number) => this.enemies.filter((e) => e.alive && e.zone === z).length;
      if (this.stage === 0)
        return {
          phase: "ФАЗА 1 · ПРОРЫВ",
          title: "Блокпост «Север»",
          desc: "Подавите охранение первой лесопосадки и прорвитесь по просёлку к блиндажам.",
          progress: `Осталось целей в секторе: ${aliveZone(0)}`,
        };
      if (this.stage === 1)
        return {
          phase: "ФАЗА 2 · ШТУРМ",
          title: "Опорник «Перекрёсток»",
          desc: "Разбейте противника у сгоревшей колонны и хутора. Используйте РПГ-7 (3) против бронетехники!",
          progress: `Противников в секторе: ${aliveZone(1)}`,
        };
      if (this.stage === 2)
        return {
          phase: "ФАЗА 3 · ОХВАТ",
          title: "Восточная опушка",
          desc: "Зачистите окопы и блиндажи на восточной лесопосадке. Берегитесь миномётных обстрелов.",
          progress: `Противников на рубеже: ${aliveZone(2)}`,
        };
      return {
        phase: "ФАЗА 4 · ОБОРОНА",
        title: "Удержите опорный пункт",
        desc: "Отразите контратаку до прибытия подкрепления. Вертолёты работают по передовой.",
        progress: `До подхода сил: ${Math.max(0, Math.ceil(this.holdRem))} с`,
      };
    }

    const aliveZone = (z: number) => this.enemies.filter((e) => e.alive && e.zone === z).length;
    if (this.stage === 0)
      return {
        phase: "ФАЗА 1 · ВЫСАДКА",
        title: "Захват КПП",
        desc: "С ходу подавите заслон у северного КПП. Прикройте отряд и используйте укрытия.",
        progress: `Противников у КПП: ${aliveZone(0)}`,
      };
    if (this.stage === 1)
      return {
        phase: "ФАЗА 2 · ПРОРЫВ",
        title: "Прорыв через ВПП",
        desc: "Пересеките взлётно-посадочную полосу под огнём бронетехники. Уничтожьте технику из РПГ-7 (3)!",
        progress: `Противников на перроне: ${aliveZone(1)}`,
      };
    if (this.stage === 2)
      return {
        phase: "ФАЗА 3 · ШТУРМ",
        title: "Захват терминала",
        desc: "Зачистите площадь перед терминалом и вытесните гарнизон аэродрома.",
        progress: `Противников у терминала: ${aliveZone(2)}`,
      };
    return {
      phase: "ФАЗА 4 · ОБОРОНА",
      title: "Удержите аэродром",
      desc: "Держите периметр до подхода основных сил. В небе работает поддержка Ми-17 и штурмовики L-159.",
      progress: `До подхода сил: ${Math.max(0, Math.ceil(this.holdRem))} с`,
    };
  }

  private makeCraterTex() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, "rgba(12,10,8,0.92)");
    g.addColorStop(0.55, "rgba(28,24,18,0.7)");
    g.addColorStop(0.85, "rgba(55,46,35,0.28)");
    g.addColorStop(1, "rgba(55,46,35,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeBloodTex() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * 26;
      const rad = 8 + Math.random() * 22;
      const g = ctx.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad);
      g.addColorStop(0, "rgba(88, 6, 8, 0.88)");
      g.addColorStop(0.6, "rgba(62, 5, 7, 0.52)");
      g.addColorStop(1, "rgba(42, 4, 5, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  async init() {
    this.cb.onEvent({ type: "load", progress: 6, text: "Инициализация WebGL 2" });
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.q.pixelRatio));
    this.renderer.setSize(this.mount.clientWidth || window.innerWidth, this.mount.clientHeight || window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.mission === "forest" ? 1.12 : 1.14;
    this.renderer.shadowMap.enabled = this.q.shadow > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // faster & crisper than PCFSoft
    this.renderer.shadowMap.autoUpdate = false; // updated every 2nd frame for 2x FPS!
    this.renderer.autoClear = false;
    this.mount.appendChild(this.renderer.domElement);

    const w = this.mount.clientWidth || window.innerWidth;
    const h = this.mount.clientHeight || window.innerHeight;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.mission === "forest" ? 0xa3a594 : 0xa5a298, this.mission === "forest" ? 0.0028 : 0.0019);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, w / h, 0.08, 1200);

    this.weaponScene = new THREE.Scene();
    this.weaponCam = new THREE.PerspectiveCamera(62, w / h, 0.02, 20);
    const wHemi = new THREE.HemisphereLight(0xcdd6d8, 0x454135, 1.45);
    const wKey = new THREE.DirectionalLight(0xffe9c8, 1.6);
    wKey.position.set(1.8, 3.0, 2.2);
    const wRim = new THREE.DirectionalLight(0x7ca2c4, 0.7);
    wRim.position.set(-2.5, 1.2, -2.0);
    this.weaponScene.add(wHemi, wKey, wRim, this.weaponRoot);

    this.cb.onEvent({ type: "load", progress: 18, text: "Подготовка освещения и неба" });
    await preloadMaps();
    const sky = await skyTexture(this.q.envSize);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(sky).texture;
    this.scene.background = sky;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(
      this.mission === "forest" ? 0xcad8e6 : 0xd2dce6,
      this.mission === "forest" ? 0x524b33 : 0x595142,
      this.mission === "forest" ? 0.92 : 0.85,
    );
    this.scene.add(hemi);
    // Low warm golden-hour key sunlight for cinematic shadow contrast!
    this.sunLight = new THREE.DirectionalLight(0xffd699, this.mission === "forest" ? 2.95 : 3.2);
    this.sunLight.position.set(-160, 82, -110);
    if (this.q.shadow > 0) {
      const sSize = Math.min(2048, this.q.shadow);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(sSize, sSize);
      this.sunLight.shadow.camera.near = 25;
      this.sunLight.shadow.camera.far = 380;
      const ext = 90;
      this.sunLight.shadow.camera.left = -ext;
      this.sunLight.shadow.camera.right = ext;
      this.sunLight.shadow.camera.top = ext;
      this.sunLight.shadow.camera.bottom = -ext;
      this.sunLight.shadow.bias = -0.0005;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.scene.add(this.sunLight, this.sunLight.target);

    // Pre-allocate 2 permanent blast flash PointLights so explosions NEVER recompile WebGL shaders!
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight(0xff8e2c, 0, 58, 2);
      this.scene.add(pl);
      this.blastLights.push({ light: pl, life: 0, maxLife: 0.45, baseInt: 0 });
    }

    // Drifting sunlit dust/ash embers around the player (1 draw call = instant atmosphere!)
    {
      const cnt = 180;
      const posArr = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) {
        posArr[i * 3] = (Math.random() - 0.5) * 60;
        posArr[i * 3 + 1] = Math.random() * 14;
        posArr[i * 3 + 2] = (Math.random() - 0.5) * 60;
      }
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      const dMat = new THREE.PointsMaterial({ color: 0xffd7a3, size: 0.14, transparent: true, opacity: 0.48, depthWrite: false, blending: THREE.AdditiveBlending });
      this.dustPoints = new THREE.Points(dGeo, dMat);
      this.dustPoints.frustumCulled = false;
      this.scene.add(this.dustPoints);
    }

    const T0 = getTextures();
    this.sharedFlashMat = new THREE.SpriteMaterial({ map: T0.flash, color: 0xffb347, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sharedSmokeMat = new THREE.SpriteMaterial({ map: T0.smoke, color: 0x3b3835, transparent: true, opacity: 0.72, depthWrite: false });
    this.sharedBloodMat = new THREE.SpriteMaterial({ map: T0.smoke, color: 0x7c080a, transparent: true, opacity: 0.85, depthWrite: false });

    this.craterTex = this.makeCraterTex();
    this.bloodTex = this.makeBloodTex();
    this.scene.add(this.fxGroup, this.corpseGroup);

    this.cb.onEvent({ type: "load", progress: 34, text: "Загрузка 3D-моделей вооружения, техники и авиации" });
    this.models = await loadModels3D();

    this.cb.onEvent({
      type: "load",
      progress: 56,
      text: this.mission === "forest" ? "Построение лесопосадки и укреплений" : "Построение аэродрома Гостомель",
    });
    this.world = this.mission === "forest" ? buildForestWorld(this.q, this.models) : buildWorld(this.q, this.models);
    this.scene.add(this.world.root);
    this.minimapBase = mapBase(this.mission);

    this.cb.onEvent({ type: "load", progress: 74, text: "Подготовка оружия и экипировки" });
    this.hands = handModels(this.models);
    for (const key of Object.keys(this.hands) as Equipment[]) {
      const hm = this.hands[key];
      hm.group.visible = key === this.equip;
      this.weaponRoot.add(hm.group);
    }

    this.cb.onEvent({ type: "load", progress: 84, text: "Развёртывание бойцов и бронетехники" });
    this.spawnForces();
    this.bindInput();

    this.cb.onEvent({ type: "load", progress: 94, text: "Запуск радиосвязи и звука" });
    const snd = getSound();
    snd.resume();
    snd.setMix(this.settings);
    await snd.ready;
    snd.ambientStart();

    this.lastFrame = performance.now();
    this.cb.onEvent({ type: "ready" });
    this.cb.onEvent({ type: "fade", to: 0 });
    this.cb.onEvent({
      type: "title",
      text: MISSION_META[this.mission].operation,
      sub: MISSION_META[this.mission].title,
      dur: 5.5,
    });
    this.radio("orlov_intro", this.mission === "forest" ? "orlov_intro_forest" : "orlov_intro_airfield", 5, true);
    this.emitHud();
    this.loop(this.lastFrame);
  }

  private spawnForces() {
    this.squad.forEach((a) => this.scene.remove(a.rig.group));
    this.enemies.forEach((a) => this.scene.remove(a.rig.group));
    this.vehicles.forEach((v) => this.scene.remove(v.group));
    this.helis.forEach((h) => this.scene.remove(h.heli.group));
    this.jets.forEach((j) => this.scene.remove(j.jet.group));
    this.squad = [];
    this.enemies = [];
    this.vehicles = [];
    this.helis = [];
    this.jets = [];

    const start = this.startPos;
    this.pos.set(start.x, this.groundY(start.x, start.z) + EYE, start.z);
    this.yaw = Math.PI; // looking towards +Z
    this.pitch = 0;

    // Friendly squad (4 active AI fighters with distinct roles)
    const sqDefs: [string, string, number, number, boolean][] = [
      ["Орлов", "Командир", -4.5, -2.5, false],
      ["Ворон", "Пулемётчик", 4.2, -1.8, false],
      ["Гром", "Гранатомётчик", -2.2, -5.5, true],
      ["Сокол", "Стрелок", 3.6, -5.0, false],
    ];
    sqDefs.forEach(([name, role, ox, oz, withRpg], i) => {
      const rig = buildSoldier("ru", 100 + i * 37, withRpg, this.models);
      const sx = start.x + ox;
      const sz = start.z + oz;
      const p = new THREE.Vector3(sx, this.groundY(sx, sz), sz);
      rig.group.position.copy(p);
      this.scene.add(rig.group);
      this.squad.push({
        id: `sq-${i}`,
        side: "ru",
        name,
        role,
        rig,
        pos: p,
        vel: new THREE.Vector3(),
        yaw: 0,
        hp: 150,
        maxHp: 150,
        alive: true,
        withRpg,
        rpgCooldown: 5 + i * 2,
        phase: Math.random() * 6.28,
        speed: 4.5,
        crouch: 0,
        fireCd: 0.4 + Math.random() * 0.5,
        burst: 0,
        burstCd: 0,
        flinch: 0,
        aimPitch: 0,
        target: null,
        rethink: 0.5 + Math.random(),
        moveMode: "advance",
        zone: 0,
        alert: true,
        flashT: 0,
        ragdoll: null,
        bloodPoolDone: false,
      });
    });

    if (this.mission === "forest") {
      // Forest battlefield: Outpost 1 (-12, -96), Crossroads (6, 6), East Belt (106, 26)
      const eDefs: [number, number, number, boolean][] = [
        // Zone 0: Outpost "Север"
        [-22, -95, 0, false], [-10, -101, 0, false], [4, -100, 0, false],
        [18, -94, 0, true], [28, -98, 0, false], [-32, -104, 0, false],
        [-2, -92, 0, false], [12, -88, 0, false],
        // Zone 1: Crossroads & Farmstead
        [-26, -18, 1, false], [-14, -10, 1, false], [2, -12, 1, true],
        [16, -2, 1, false], [22, 14, 1, false], [-22, 20, 1, false],
        [30, -48, 1, false], [8, 22, 1, false], [38, 14, 1, true],
        // Zone 2: East Belt Strongpoint
        [86, 28, 2, false], [96, 22, 2, false], [94, 4, 2, true],
        [106, 18, 2, false], [112, 38, 2, false], [100, 52, 2, false],
        [80, -4, 2, false], [118, 12, 2, true], [90, 44, 2, false],
      ];
      eDefs.forEach(([x, z, zone, rpg], i) => this.spawnEnemy(x, z, zone, rpg, 300 + i * 29));

      // Live Moving Combat Vehicles!
      this.spawnVehicle("tank", "ru", [
        new THREE.Vector3(-4, 0, -172),
        new THREE.Vector3(-6, 0, -122),
        new THREE.Vector3(-8, 0, -78),
        new THREE.Vector3(-6, 0, -135),
      ], 4.2);
      this.spawnVehicle("bmp", "ru", [
        new THREE.Vector3(10, 0, -166),
        new THREE.Vector3(12, 0, -112),
        new THREE.Vector3(4, 0, -68),
        new THREE.Vector3(16, 0, -128),
      ], 5.4);
      this.spawnVehicle("bmp", "ua", [
        new THREE.Vector3(-12, 0, -10),
        new THREE.Vector3(36, 0, 12),
        new THREE.Vector3(62, 0, 14),
        new THREE.Vector3(8, 0, 6),
      ], 5.0);
      this.spawnVehicle("tank", "ua", [
        new THREE.Vector3(88, 0, 26),
        new THREE.Vector3(70, 0, -8),
        new THREE.Vector3(76, 0, 44),
      ], 4.0);
    } else {
      // Gostomel Airfield: Checkpoint (-16,-220), Runway/Apron (0,-90..+20), Terminal (10,58)
      const eDefs: [number, number, number, boolean][] = [
        // Zone 0: KPP
        [-28, -220, 0, false], [-14, -224, 0, false], [-4, -214, 0, false],
        [8, -218, 0, true], [-22, -206, 0, false], [18, -208, 0, false],
        [-34, -204, 0, false], [2, -230, 0, false],
        // Zone 1: Runway & Apron
        [-42, -135, 1, false], [-12, -142, 1, false], [22, -138, 1, true],
        [48, -126, 1, false], [-58, -96, 1, false], [-22, -78, 1, false],
        [18, -82, 1, false], [54, -74, 1, true], [-18, -44, 1, false],
        [36, -42, 1, false],
        // Zone 2: Terminal Square
        [-48, 22, 2, false], [-20, 32, 2, false], [8, 26, 2, true],
        [38, 24, 2, false], [64, 30, 2, false], [-8, 52, 2, false],
        [24, 52, 2, false], [52, 54, 2, true], [-38, 48, 2, false],
        [14, 16, 2, false],
      ];
      eDefs.forEach(([x, z, zone, rpg], i) => this.spawnEnemy(x, z, zone, rpg, 500 + i * 31));

      // Live Moving Tanks & BMPs on Gostomel runway & apron!
      this.spawnVehicle("tank", "ru", [
        new THREE.Vector3(-42, 0, -242),
        new THREE.Vector3(-12, 0, -196),
        new THREE.Vector3(-28, 0, -148),
        new THREE.Vector3(24, 0, -146),
        new THREE.Vector3(-34, 0, -158),
      ], 4.8);
      this.spawnVehicle("bmp", "ru", [
        new THREE.Vector3(16, 0, -248),
        new THREE.Vector3(8, 0, -184),
        new THREE.Vector3(38, 0, -132),
        new THREE.Vector3(-8, 0, -118),
      ], 5.8);
      this.spawnVehicle("bmp", "ua", [
        new THREE.Vector3(-36, 0, -98),
        new THREE.Vector3(48, 0, -98),
        new THREE.Vector3(64, 0, -56),
        new THREE.Vector3(-24, 0, -58),
      ], 5.2);
      this.spawnVehicle("tank", "ua", [
        new THREE.Vector3(54, 0, -14),
        new THREE.Vector3(-16, 0, -12),
        new THREE.Vector3(-32, 0, -28),
        new THREE.Vector3(66, 0, -26),
      ], 4.2);
    }

    // Spawn dramatic opening assault helicopters!
    this.spawnHeli("intro", "ru", new THREE.Vector3(start.x - 160, 56, start.z - 220), new THREE.Vector3(start.x - 12, 16, start.z - 12), new THREE.Vector3(start.x + 190, 62, start.z + 240), 0, true);
    this.spawnHeli("intro", "ru", new THREE.Vector3(start.x + 140, 64, start.z - 190), new THREE.Vector3(start.x + 28, 22, start.z + 8), new THREE.Vector3(start.x - 170, 58, start.z + 250), 0, true);

    // Kick off first jet flyby early for jaw-dropping entrance!
    this.jetCd = 16;
    this.gunshipCd = 28;
    this.artilleryCd = 14;
    this.reinforceCd = 24;
  }

  private spawnEnemy(x: number, z: number, zone: number, withRpg: boolean, seed: number) {
    const rig = buildSoldier("ua", seed, withRpg, this.models);
    const p = new THREE.Vector3(x, this.groundY(x, z), z);
    rig.group.position.copy(p);
    this.scene.add(rig.group);
    this.enemies.push({
      id: `en-${seed}-${this.enemies.length}`,
      side: "ua",
      name: withRpg ? "Гранатомётчик" : "Стрелок",
      role: withRpg ? "РПГ-7" : "Пехота",
      rig,
      pos: p,
      vel: new THREE.Vector3(),
      yaw: Math.PI,
      hp: withRpg ? 95 : 85,
      maxHp: withRpg ? 95 : 85,
      alive: true,
      withRpg,
      rpgCooldown: 6 + Math.random() * 6,
      phase: Math.random() * 6.28,
      speed: 3.8 + Math.random() * 1.1,
      crouch: 0,
      fireCd: 0.7 + Math.random() * 1.4,
      burst: 0,
      burstCd: 0,
      flinch: 0,
      aimPitch: 0,
      target: null,
      rethink: 0.4 + Math.random() * 1.4,
      moveMode: Math.random() < 0.45 ? "flank" : Math.random() < 0.75 ? "cover" : "advance",
      zone,
      alert: zone === 0,
      flashT: 0,
      ragdoll: null,
      bloodPoolDone: false,
    });
  }

  private spawnVehicle(kind: "tank" | "bmp", faction: "ru" | "ua", waypoints: THREE.Vector3[], speed: number) {
    for (const wp of waypoints) wp.y = this.groundY(wp.x, wp.z);
    const v = createCombatVehicle(kind, faction, waypoints, speed, this.models);
    v.group.position.copy(waypoints[0]);
    this.scene.add(v.group);
    this.vehicles.push(v);
  }

  private spawnHeli(
    role: ActiveHeli["role"],
    faction: "ru" | "ua",
    from: THREE.Vector3,
    hoverPos: THREE.Vector3,
    to: THREE.Vector3,
    dropZone: number,
    armed: boolean,
  ) {
    const heli = buildMi8(this.models, armed);
    heli.group.position.copy(from);
    this.scene.add(heli.group);
    this.helis.push({
      heli,
      role,
      faction,
      t: 0,
      phase: role === "gunship" ? "run" : "in",
      from,
      hoverPos,
      to,
      dropZone,
      dropped: false,
      fireCd: 0.6,
      salvos: armed ? 6 : 0,
      hp: 260,
      alive: true,
    });
  }

  private spawnJet() {
    const jet = buildAttackJet(this.models);
    const target = this.getObjPos();
    const ang = Math.random() * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)).normalize();
    const alt = 48 + Math.random() * 18;
    const start = target.clone().addScaledVector(dir, -480);
    start.y = alt;
    jet.group.position.copy(start);
    jet.group.lookAt(target.x + dir.x * 100, alt, target.z + dir.z * 100);
    this.scene.add(jet.group);
    this.jets.push({
      jet,
      start,
      dir,
      speed: 148,
      t: 0,
      dur: 7.5,
      bombDropped: false,
      bombT: 2.9,
      soundDone: false,
    });
  }

  private groundY(x: number, z: number): number {
    return this.world ? this.world.heightAt(x, z) : 0;
  }

  private radio(id: string, clip: VoiceClip, cooldown = 10, urgent = false) {
    const now = this.time;
    const last = this.radioCd.get(id) ?? -999;
    if (now - last < cooldown) return;
    this.radioCd.set(id, now);
    getSound().radioVoice(clip, urgent);
    const textMap: Record<VoiceClip, [string, string, number]> = {
      orlov_intro_airfield: ["Орлов", "Борты на подходе! Заходим на Гостомель, работаем чётко и быстро — за мной к КПП!", 5.2],
      orlov_intro_forest: ["Орлов", "Вышли к лесопосадке! Впереди окопы и колонна. Прикрывайте фланги, держим дистанцию!", 5.4],
      orlov_contact: ["Орлов", "Контакт! Вражеская пехота по фронту — подавляем огнём, расходимся по укрытиям!", 3.8],
      orlov_rpg: ["Орлов", "Берегись! Гранатомётчик! РПГ работает!", 3.4],
      orlov_hold: ["Орлов", "Рубеж взят! Закрепляемся и держим круговую оборону до подхода основных сил!", 4.8],
      pilot_approach: ["Борт-02", "Выходим на курс выброски. Вижу разрывы на земле, держитесь!", 3.6],
      pilot_gunship: ["Борт-04", "Захожу на боевой, работаю НАРами по передовой! Прикройте головы!", 3.9],
      soldier_grenade: ["Ворон", "Граната! В укрытие!", 2.4],
      soldier_armor: ["Гром", "Вижу бронетехнику противника! Нужен выстрел из РПГ!", 3.5],
      soldier_down: ["Сокол", "У нас раненый! Прикрываю!", 3.0],
    };
    const [speaker, text, dur] = textMap[clip];
    this.cb.onEvent({ type: "subtitle", speaker, text, dur });
  }

  private bindInput() {
    this.keyHandler = (e) => {
      if (e.repeat && e.code !== "Space") return;
      this.keys.add(e.code);
      if (this.cine) {
        if (e.code === "Space" || e.code === "Escape") this.skipCine();
        return;
      }
      if (this.ended) return;
      if (e.code === "Escape") {
        if (this.mapOpen) {
          this.mapOpen = false;
          this.requestLock();
        } else {
          this.cb.onEvent({ type: "pause" });
        }
        return;
      }
      if (e.code === "KeyM" || e.code === "Tab") {
        e.preventDefault();
        this.mapOpen = !this.mapOpen;
        if (this.mapOpen) document.exitPointerLock?.();
        else this.requestLock();
        return;
      }
      if (e.code === "KeyH") {
        this.cb.onEvent({ type: "toggleHud" });
        return;
      }
      if (this.paused || this.mapOpen) return;

      if (e.code === "Digit1") this.switchEquip("primary");
      else if (e.code === "Digit2") this.switchEquip("sidearm");
      else if (e.code === "Digit3") this.switchEquip("rpg");
      else if (e.code === "Digit4" || e.code === "KeyG") this.switchEquip("grenade");
      else if (e.code === "KeyQ") this.startHeal();
      else if (e.code === "KeyR") this.startReload();
      else if (e.code === "KeyB" || e.code === "KeyX") {
        if (this.equip === "primary") {
          this.fireMode = this.fireMode === "auto" ? "single" : "auto";
          this.cb.onEvent({ type: "notice", text: this.fireMode === "auto" ? "АВТОМАТИЧЕСКИЙ ОГОНЬ" : "ОДИНОЧНЫЙ ОГОНЬ" });
        }
      } else if (e.code === "KeyC" || e.code === "ControlLeft") {
        this.targetCrouch = this.targetCrouch > 0.5 ? 0 : 1;
      } else if (e.code === "KeyF" && this.activeCrate >= 0) {
        this.resupply();
      } else if (e.code === "Space" && this.grounded && !this.cine) {
        this.vel.y = 7.4;
        this.grounded = false;
        this.targetCrouch = 0;
      }
    };
    this.keyUpHandler = (e) => {
      this.keys.delete(e.code);
    };
    this.mouseMoveHandler = (e) => {
      if (!this.locked || this.paused || this.cine || this.mapOpen || this.ended) return;
      const adsMul = this.ads > 0.5 ? (this.equip === "rpg" ? 0.36 : 0.58) : 1;
      const sens = 0.0021 * this.settings.sensitivity * adsMul;
      const dy = this.settings.invertY ? -e.movementY : e.movementY;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.42, 1.42);
      this.sway.x = THREE.MathUtils.clamp(this.sway.x + e.movementX * 0.0005, -0.025, 0.025);
      this.sway.y = THREE.MathUtils.clamp(this.sway.y + dy * 0.0005, -0.022, 0.022);
    };
    this.mouseDownHandler = (e) => {
      if (this.paused || this.cine || this.mapOpen || this.ended) return;
      getSound().resume();
      if (!this.locked) {
        this.requestLock();
        return;
      }
      if (e.button === 0) {
        this.firing = true;
        this.tryFire();
      } else if (e.button === 2) {
        this.adsTarget = true;
      }
    };
    this.mouseUpHandler = (e) => {
      if (e.button === 0) this.firing = false;
      else if (e.button === 2) this.adsTarget = false;
    };
    this.ctxHandler = (e) => e.preventDefault();
    this.lockHandler = () => {
      this.locked = document.pointerLockElement === this.renderer.domElement;
      if (!this.locked && !this.paused && !this.cine && !this.mapOpen && !this.ended) {
        this.firing = false;
        this.adsTarget = false;
      }
    };
    this.resizeHandler = () => {
      const w = this.mount.clientWidth || window.innerWidth;
      const h = this.mount.clientHeight || window.innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.weaponCam.aspect = w / h;
      this.weaponCam.updateProjectionMatrix();
    };

    window.addEventListener("keydown", this.keyHandler);
    window.addEventListener("keyup", this.keyUpHandler);
    window.addEventListener("mousemove", this.mouseMoveHandler);
    this.renderer.domElement.addEventListener("mousedown", this.mouseDownHandler);
    window.addEventListener("mouseup", this.mouseUpHandler);
    this.renderer.domElement.addEventListener("contextmenu", this.ctxHandler);
    document.addEventListener("pointerlockchange", this.lockHandler);
    window.addEventListener("resize", this.resizeHandler);
  }

  public requestLock() {
    this.renderer?.domElement?.requestPointerLock?.();
  }

  public setMinimap(node: HTMLCanvasElement | null) {
    this.minimapCanvas = node;
  }

  public setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.firing = false;
      this.adsTarget = false;
      this.keys.clear();
      document.exitPointerLock?.();
    }
    this.lastFrame = performance.now();
  }

  public applyLiveSettings(s: GameSettings) {
    this.settings = s;
    getSound().setMix(s);
    if (this.camera) {
      this.camera.fov = s.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** DEV testing helper for headless screenshot verification */
  public debugFastForward(seconds: number) {
    const steps = Math.min(2000, Math.floor(seconds / STEP_SIZE));
    for (let i = 0; i < steps; i++) this.step(STEP_SIZE);
    this.render();
    this.emitHud();
  }

  private skipCine() {
    if (!this.cine) return;
    this.cine = false;
    this.cineT = CINE_END;
    this.pos.y = this.groundY(this.pos.x, this.pos.z) + EYE;
    this.requestLock();
    this.cb.onEvent({ type: "objective" });
  }

  private switchEquip(next: Equipment) {
    if (next === this.equip || this.switchT > 0.08) return;
    this.hands[this.equip].stopAnims?.();
    this.equip = next;
    this.reloadT = 0;
    this.healing = 0;
    this.switchT = 0.28;
    for (const k of Object.keys(this.hands) as Equipment[]) {
      this.hands[k].group.visible = k === next;
    }
    getSound().ui("click");
  }

  private startHeal() {
    if (this.healing > 0 || this.medkits <= 0 || this.health >= 99) return;
    this.healing = 2.0;
    this.reloadT = 0;
    this.adsTarget = false;
    getSound().heal();
    this.cb.onEvent({ type: "notice", text: "ПЕРЕВЯЗКА..." });
  }

  private resupply() {
    this.primaryRes = 240;
    this.pistolRes = 60;
    this.rpgReserve = Math.max(this.rpgReserve, 5);
    this.grenades = Math.max(this.grenades, 4);
    this.medkits = Math.max(this.medkits, 3);
    this.health = Math.min(100, this.health + 30);
    getSound().reload();
    this.cb.onEvent({ type: "notice", text: "БОЕКОМПЛЕКТ И АПТЕЧКИ ПОПОЛНЕНЫ" });
  }

  private startReload() {
    if (this.reloadT > 0 || this.healing > 0) return;
    if (this.equip === "primary" && this.primaryMag < MAG_SIZE && this.primaryRes > 0) {
      this.reloadT = this.reloadDur = 2.15;
      this.hands.primary.playAnim?.("recarregar", { once: true });
      getSound().reload();
    } else if (this.equip === "sidearm" && this.pistolMag < PISTOL_MAG && this.pistolRes > 0) {
      this.reloadT = this.reloadDur = 1.65;
      this.hands.sidearm.playAnim?.(this.pistolMag === 0 ? "recarregar_vazia" : "recarregar", { once: true });
      getSound().reload();
    } else if (this.equip === "rpg" && this.rpgAmmo === 0 && this.rpgReserve > 0) {
      this.reloadT = this.reloadDur = 2.6;
      getSound().reload();
      this.cb.onEvent({ type: "notice", text: "ЗАРЯЖАЮ ПГ-7В..." });
    }
  }

  private tryFire() {
    if (this.fireCd > 0 || this.reloadT > 0 || this.switchT > 0 || this.healing > 0) return;

    if (this.equip === "grenade") {
      if (this.grenades <= 0) return;
      this.grenades--;
      this.fireCd = 0.7;
      const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
      const origin = this.camera.position.clone().addScaledVector(fwd, 0.5);
      this.throwGrenade(origin, fwd.multiplyScalar(20).add(new THREE.Vector3(0, 4.5, 0)), "player");
      this.radio("pl_gren", "soldier_grenade", 9, true);
      return;
    }

    if (this.equip === "rpg") {
      if (this.rpgAmmo <= 0) {
        this.startReload();
        return;
      }
      this.rpgAmmo--;
      this.fireCd = 1.0;
      const hm = this.hands.rpg;
      if (hm.rocketHead) hm.rocketHead.visible = false;
      const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
      const origin = this.camera.position.clone().addScaledVector(fwd, 1.0);
      this.spawnRocket(origin, fwd.multiplyScalar(58), "player", 12, 240, 260);
      // Backblast dust cloud behind player!
      this.spawnBurst(this.camera.position.clone().addScaledVector(fwd.normalize(), -1.5), 14, 0x9c927d, 5.5, 0.9, 1.8);
      this.recoilPitch += 0.085;
      this.kick = 1.35;
      this.shake = Math.max(this.shake, 0.48);
      this.shots++;
      getSound().rpgFire();
      return;
    }

    const isPrimary = this.equip === "primary";
    if (isPrimary && this.primaryMag <= 0) {
      getSound().ui("click");
      this.startReload();
      return;
    }
    if (!isPrimary && this.pistolMag <= 0) {
      this.hands.sidearm.playAnim?.("seco", { once: true });
      getSound().ui("click");
      this.startReload();
      return;
    }

    if (isPrimary) {
      this.primaryMag--;
      this.fireCd = 0.092;
      this.hands.primary.playAnim?.("tiro", { once: true });
      getSound().shot("player", 0, 0, false);
    } else {
      this.pistolMag--;
      this.fireCd = 0.21;
      this.hands.sidearm.playAnim?.(this.pistolMag === 0 ? "tiro_ultimo" : "tiro", { once: true });
      getSound().shot("player", 0, 0, true);
    }

    this.shots++;
    this.flashT = 0.055;
    this.muzzleLightT = 0.06;
    this.kick = isPrimary ? 0.6 : 0.85;
    this.recoilPitch += (isPrimary ? 0.017 : 0.032) * (this.ads > 0.5 ? 0.58 : 1);
    this.recoilYaw += (Math.random() - 0.5) * (isPrimary ? 0.011 : 0.018);

    // Eject spinning brass casing!
    this.spawnShellCasing(isPrimary);

    // Compute accurate raycast with ADS tightening + recoil spread
    const spread = (isPrimary ? 0.012 : 0.018) * (this.ads > 0.5 ? 0.2 : 1) + (this.suppression * 0.018);
    const dir = new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1).normalize();
    dir.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
    this.spawnTracer(this.camera.position.clone().addScaledVector(dir, 0.7), dir, "player", isPrimary ? 34 : 28);
    this.fireBulletRay(this.camera.position, dir, "player", isPrimary ? 34 : 28);

    // Alert nearby enemies on gunfire!
    for (const e of this.enemies) {
      if (e.alive && e.pos.distanceTo(this.pos) < 120) e.alert = true;
    }
  }

  private spawnShellCasing(isPrimary: boolean) {
    const hm = isPrimary ? this.hands.primary : this.hands.sidearm;
    const localPos = new THREE.Vector3();
    hm.ejectNode?.getWorldPosition(localPos);
    // Transform from weaponCam local space into world space
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
    const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
    const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
    const spawn = this.camera.position.clone().addScaledVector(right, 0.16).addScaledVector(up, -0.07).addScaledVector(fwd, 0.26);

    const mesh = new THREE.Mesh(this.casingGeo, this.casingMat);
    mesh.position.copy(spawn);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.fxGroup.add(mesh);
    const vel = right.multiplyScalar(2.2 + Math.random() * 1.1).addScaledVector(up, 1.3 + Math.random() * 0.6).addScaledVector(fwd, -0.2);
    this.casings.push({
      mesh,
      vel,
      rotVel: new THREE.Vector3(14, 10, 18),
      life: 2.8,
      bounced: false,
    });
    if (this.casings.length > 40) {
      const old = this.casings.shift()!;
      this.fxGroup.remove(old.mesh);
    }
  }

  /** Blazing-fast analytical AABB slab + heightfield ray march (~25x faster than Three.Raycaster on 20k+ tris!) */
  private hitWorldFast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { dist: number; point: THREE.Vector3 } | null {
    let best = maxDist;
    let hit = false;
    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;
    for (const c of this.world.colliders) {
      if (c.maxY - c.minY < 0.35) continue;
      let t1 = (c.minX - origin.x) * invX;
      let t2 = (c.maxX - origin.x) * invX;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      let ty1 = (c.minY - origin.y) * invY;
      let ty2 = (c.maxY - origin.y) * invY;
      if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
      let tmin = Math.max(t1, ty1);
      let tmax = Math.min(t2, ty2);
      let tz1 = (c.minZ - origin.z) * invZ;
      let tz2 = (c.maxZ - origin.z) * invZ;
      if (tz1 > tz2) { const tmp = tz1; tz1 = tz2; tz2 = tmp; }
      tmin = Math.max(tmin, tz1);
      tmax = Math.min(tmax, tz2);
      if (tmax >= Math.max(0.25, tmin) && tmin < best && tmax > 0.25) {
        const d = tmin > 0.25 ? tmin : tmax;
        if (d < best) { best = d; hit = true; }
      }
    }
    // Check terrain heightfield intersections via coarse ray march
    const step = 3.2;
    const limit = Math.min(best, 180);
    for (let t = 1.5; t < limit; t += step) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      if (y <= this.groundY(x, z)) {
        best = t;
        hit = true;
        break;
      }
    }
    if (!hit) return null;
    return { dist: best, point: new THREE.Vector3(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best) };
  }

  private hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1.0) return true;
    const dir = this.tmpV.set(dx / dist, dy / dist, dz / dist);
    return this.hitWorldFast(a, dir, dist - 0.65) === null;
  }

  private findCoverSpot(pos: THREE.Vector3, threat: THREE.Vector3, maxRange = 28): THREE.Vector3 | null {
    let bestPos: THREE.Vector3 | null = null;
    let bestScore = Infinity;
    for (const c of this.world.colliders) {
      if (c.maxY - c.minY < 0.85 || c.maxY - c.minY > 8) continue;
      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const d = Math.hypot(cx - pos.x, cz - pos.z);
      if (d > maxRange || d < 2.5) continue;
      const tdx = cx - threat.x;
      const tdz = cz - threat.z;
      const tl = Math.hypot(tdx, tdz) || 1;
      const hx = (c.maxX - c.minX) * 0.5 + 1.0;
      const hz = (c.maxZ - c.minZ) * 0.5 + 1.0;
      const spotX = cx + (tdx / tl) * hx;
      const spotZ = cz + (tdz / tl) * hz;
      const score = d + Math.abs(Math.hypot(spotX - threat.x, spotZ - threat.z) - 24) * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestPos = new THREE.Vector3(spotX, this.groundY(spotX, spotZ), spotZ);
      }
    }
    return bestPos;
  }

  private fireBulletRay(origin: THREE.Vector3, dir: THREE.Vector3, fromSide: "ru" | "ua" | "player", damage: number) {
    // Full FRIENDLY FIRE: player bullets hit BOTH enemies AND allied squadmates!
    const targets = fromSide === "player" ? [...this.enemies, ...this.squad] : fromSide === "ua" ? this.squad : this.enemies;
    let bestT = 220;
    let hitActor: Actor | null = null;
    let hitRegion: HitRegion = "torso";
    const hitPoint = new THREE.Vector3();

    for (const a of targets) {
      if (!a.alive) continue;
      const dx = a.pos.x - origin.x;
      const dz = a.pos.z - origin.z;
      if (dx * dx + dz * dz > bestT * bestT) continue;
      const height = a.crouch > 0.5 ? 1.25 : 1.78;
      const tProj = dx * dir.x + dz * dir.z;
      const horizLenSq = dir.x * dir.x + dir.z * dir.z;
      if (horizLenSq < 1e-5 || tProj < 0) continue;
      const t = tProj / horizLenSq;
      if (t <= 0.35 || t >= bestT) continue;
      const px = origin.x + dir.x * t;
      const py = origin.y + dir.y * t;
      const pz = origin.z + dir.z * t;
      const dHoriz = Math.hypot(px - a.pos.x, pz - a.pos.z);
      const localY = py - a.pos.y;
      if (dHoriz < 0.38 && localY >= 0 && localY <= height + 0.14) {
        bestT = t;
        hitActor = a;
        hitPoint.set(px, py, pz);
        if (localY > height - 0.32) hitRegion = "head";
        else if (localY < 0.72) hitRegion = "legs";
        else hitRegion = "torso";
      }
    }

    // Check vehicles (player small-arms sparks on ALL armor, including friendly!)
    let hitVeh: CombatVehicle | null = null;
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      if (fromSide !== "player" && v.faction === fromSide) continue;
      const vp = v.group.position;
      const t = this.tmpV.subVectors(vp, origin).dot(dir);
      if (t > 0.5 && t < bestT) {
        const px = origin.x + dir.x * t;
        const py = origin.y + dir.y * t;
        const pz = origin.z + dir.z * t;
        if (Math.hypot(px - vp.x, pz - vp.z) < 2.6 && py >= vp.y && py <= vp.y + 2.8) {
          bestT = t;
          hitActor = null;
          hitVeh = v;
          hitPoint.set(px, py, pz);
        }
      }
    }

    // Blazing-fast analytical wall/terrain stop check (replaces 45k-tri Raycaster!)
    const wHit = this.hitWorldFast(origin, dir, bestT);
    if (wHit && wHit.dist < bestT) {
      this.spawnBurst(wHit.point, 3, 0xa89f8d, 2.5, 0.32, 3.0);
      return;
    }

    if (hitVeh) {
      this.spawnBurst(hitPoint, 4, 0xffd066, 4.2, 0.25, 3.5, true);
      vDamage(hitVeh, damage * 0.14);
      if (fromSide === "player") {
        this.hits++;
        if (hitVeh.faction === "ru") {
          this.cb.onEvent({ type: "notice", text: "ПРЕКРАТИТЬ ОГОНЬ! СВОЯ ТЕХНИКА!" });
        }
      }
      if (hitVeh.hp <= 0) this.destroyVehicle(hitVeh);
      return;
    }

    if (hitActor) {
      this.damageActor(hitActor, damage, hitRegion, hitPoint, dir, fromSide === "player");
    }
  }

  private damageActor(
    a: Actor,
    rawDmg: number,
    region: HitRegion,
    hitPos: THREE.Vector3,
    hitDir: THREE.Vector3,
    byPlayer: boolean,
  ) {
    if (!a.alive) return;
    const mult = region === "head" ? 3.5 : region === "legs" ? 0.7 : 1.0;
    const dmg = rawDmg * mult;
    a.hp -= dmg;
    a.flinch = 1.0;
    a.alert = true;

    // Rich directional blood mist & splatter (shared material = zero GC!)
    this.spawnBlood(hitPos, hitDir, region === "head" ? 10 : 6);

    if (byPlayer) {
      if (a.side === "ru") {
        this.cb.onEvent({ type: "notice", text: `ОСТОРОЖНО! ОГОНЬ ПО СВОИМ (${a.name})!` });
      } else {
        this.hits++;
      }
      getSound().hitFlesh(region === "head");
    }

    if (a.hp <= 0) {
      a.alive = false;
      a.hp = 0;
      if (byPlayer) {
        if (a.side === "ru") {
          this.friendlyKills++;
          this.cb.onEvent({ type: "notice", text: `СВОЙ БОЕЦ УБИТ: ${a.name.toUpperCase()}!` });
          this.radio("sq_ff", "soldier_down", 2, true);
          if (this.friendlyKills >= 3 && !this.ended) {
            this.finish(false, "Операция прервана: трибунал за огонь по своим.");
          }
        } else {
          this.kills++;
          if (region === "head") this.headshots++;
        }
      }
      if (a.side === "ru" && !byPlayer) this.radio("sq_down", "soldier_down", 8, true);
      // Launch multi-joint anatomical ragdoll collapse!
      a.ragdoll = startRagdoll(a.rig, a.pos, a.yaw, region, hitDir, this.groundY(a.pos.x, a.pos.z), this.scene);
      this.spawnBlood(hitPos, hitDir, 8);
    }
  }

  private spawnBlood(pos: THREE.Vector3, dir: THREE.Vector3, count: number) {
    const mat = this.sharedBloodMat;
    if (!mat) return;
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(mat.clone());
      sp.position.copy(pos);
      const sz = 0.16 + Math.random() * 0.28;
      sp.scale.setScalar(sz);
      this.fxGroup.add(sp);
      const vel = dir
        .clone()
        .multiplyScalar(1.6 + Math.random() * 3.5)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.0, 0.4 + Math.random() * 1.6, (Math.random() - 0.5) * 2.0));
      this.particles.push({ sprite: sp, vel, life: 0.36 + Math.random() * 0.3, maxLife: 0.65, grow: 0.8, baseScale: sz, gravity: 7.5, baseOpacity: 0.82 });
    }
    const decPos = pos.clone().addScaledVector(dir, 0.42);
    decPos.y = this.groundY(decPos.x, decPos.z) + 0.04;
    this.addDecal(decPos, this.bloodTex, 0.72 + Math.random() * 0.5);
  }

  private addDecal(pos: THREE.Vector3, tex: THREE.Texture, size: number) {
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
    );
    m.position.set(pos.x, this.groundY(pos.x, pos.z) + 0.045, pos.z);
    m.rotation.y = Math.random() * Math.PI * 2;
    this.fxGroup.add(m);
    this.decals.push(m);
    if (this.decals.length > 36) {
      const old = this.decals.shift()!;
      this.fxGroup.remove(old);
      old.geometry.dispose();
      (old.material as THREE.Material).dispose();
    }
  }

  private spawnTracer(origin: THREE.Vector3, dir: THREE.Vector3, fromSide: "ru" | "ua" | "player", damage: number) {
    const mesh = new THREE.Mesh(this.tracerGeo, fromSide === "ua" ? this.uaTracerMat : this.ruTracerMat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + dir.x * 10, origin.y + dir.y * 10, origin.z + dir.z * 10);
    this.fxGroup.add(mesh);
    this.tracers.push({ mesh, vel: dir.clone().multiplyScalar(175), life: 0.42, maxLife: 0.42, fromSide, damage });
  }

  private spawnRocket(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    fromSide: "ru" | "ua" | "player",
    radius: number,
    damage: number,
    vehDamage: number,
  ) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0x3b482e }));
    body.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x993424 }));
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.35;
    g.add(body, tip);
    g.position.copy(origin);
    g.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);
    // Bright exhaust glow sprite instead of runtime PointLight (zero WebGL shader recompiles!)
    const ex = new THREE.Sprite(this.sharedFlashMat ?? undefined);
    ex.scale.setScalar(1.1);
    ex.position.z = -0.35;
    g.add(ex);
    this.fxGroup.add(g);
    this.rockets.push({ mesh: g, pos: origin.clone(), vel: vel.clone(), life: 6.5, smokeT: 0, fromSide, radius, damage, vehDamage });
  }

  private throwGrenade(origin: THREE.Vector3, vel: THREE.Vector3, fromSide: "ru" | "ua" | "player") {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f4c36, roughness: 0.72 }),
    );
    mesh.position.copy(origin);
    this.fxGroup.add(mesh);
    this.activeGrenades.push({ mesh, pos: origin.clone(), vel: vel.clone(), fuse: 2.35, fromSide });
  }

  private explode(pos: THREE.Vector3, radius: number, damage: number, vehDamage: number, fromSide: "ru" | "ua" | "player" | "artillery") {
    const y = Math.max(pos.y, this.groundY(pos.x, pos.z));
    const p = new THREE.Vector3(pos.x, y, pos.z);
    const distToPlayer = p.distanceTo(this.pos);
    getSound().explosion(0, distToPlayer, Math.min(1.6, radius / 10));

    // Reuse pre-allocated blast flash PointLight pool (ZERO shader recompiles / ZERO freezes!)
    const slot = this.blastLights.find((b) => b.life <= 0) ?? this.blastLights[0];
    if (slot) {
      slot.light.position.set(p.x, p.y + 3.2, p.z);
      slot.baseInt = Math.min(180, radius * 16);
      slot.light.intensity = slot.baseInt;
      slot.maxLife = 0.45;
      slot.life = 0.45;
    }

    // Expanding shockwave ring!
    const shock = new THREE.Mesh(
      this.shockGeo,
      new THREE.MeshBasicMaterial({ color: 0xf4e4c4, transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide }),
    );
    shock.position.set(p.x, p.y + 0.3, p.z);
    this.fxGroup.add(shock);
    this.shocks.push({ mesh: shock, life: 0.55, maxLife: 0.55, maxScale: radius * 1.9 });

    // Scorch crater decal
    this.addDecal(p, this.craterTex, radius * 0.95);

    // Dense crisp fireball + towering dark smoke + flying dirt/debris (lean particle budget for smooth 60 FPS!)
    this.spawnBurst(p, 9, 0xffaa38, radius * 1.15, 0.5, -2.5, true);
    this.spawnBurst(p, 12, 0x2a2724, radius * 1.0, 2.0, -1.8);
    this.spawnBurst(p, 8, 0x4d4332, radius * 1.45, 1.15, 14.0);

    // Screen shake, suppression & ear ring for nearby player!
    if (distToPlayer < radius * 4.5) {
      const k = 1 - distToPlayer / (radius * 4.5);
      this.shake = Math.max(this.shake, k * 1.15);
      this.suppression = Math.min(1, this.suppression + k * 0.9);
      if (distToPlayer < radius * 2.0 && this.earRingCd <= 0) {
        getSound().earRing();
        this.earRingCd = 6;
      }
      if (distToPlayer < radius) {
        const dmg = damage * (1 - distToPlayer / radius) * 0.72;
        this.hurtPlayer(dmg);
      }
    }

    // Blast damage & LAUNCH ragdolls on soldiers!
    for (const a of [...this.enemies, ...this.squad]) {
      if (!a.alive) continue;
      if (fromSide === "ru" && a.side === "ru") continue;
      const d = a.pos.distanceTo(p);
      if (d < radius) {
        const dir = a.pos.clone().sub(p).normalize();
        dir.y = 0.65;
        const dmg = damage * (1 - d / radius) * 1.3;
        this.damageActor(a, dmg, "blast", a.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), dir, fromSide === "player");
      }
    }

    // Damage armored combat vehicles!
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      if (fromSide === "ru" && v.faction === "ru") continue;
      const d = v.group.position.distanceTo(p);
      if (d < radius + 2.8) {
        const dmg = vehDamage * Math.max(0.25, 1 - d / (radius + 3.2));
        vDamage(v, dmg);
        if (v.hp <= 0) this.destroyVehicle(v);
      }
    }

    // Damage hovering helicopters with lucky RPG hits!
    for (const h of this.helis) {
      if (!h.alive) continue;
      if (fromSide === "ru" && h.faction === "ru") continue;
      if (h.heli.group.position.distanceTo(p) < radius + 6.5) {
        h.hp -= vehDamage;
        if (h.hp <= 0) {
          h.alive = false;
          this.scene.remove(h.heli.group);
          this.spawnBurst(h.heli.group.position, 28, 0xff7722, 18, 2.2, 6, true);
        }
      }
    }
  }

  private destroyVehicle(v: CombatVehicle) {
    if (!v.alive) return;
    v.alive = false;
    this.vehiclesDestroyed++;
    const p = v.group.position.clone();
    const ry = v.group.rotation.y;
    const isTank = v.kind === "tank";
    this.scene.remove(v.group);

    // Replace with charred burning wreck (using real CC-BY-4.0 tank/humvee GLB)!
    const wreck = buildWreck(v.kind, isTank, this.models);
    wreck.position.copy(p);
    wreck.rotation.y = ry;
    this.scene.add(wreck);

    // Massive cook-off explosion!
    this.explode(p, isTank ? 15 : 11, 140, 80, "artillery");

    // Launch spinning blown-off turret flying sky-high on T-72s!
    if (isTank && v.turret) {
      const tMesh = v.turret.clone();
      tMesh.position.set(p.x, p.y + 2.2, p.z);
      this.fxGroup.add(tMesh);
      this.flyingTurrets.push({
        mesh: tMesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 14, 22 + Math.random() * 10, (Math.random() - 0.5) * 14),
        rotVel: new THREE.Vector3(3.2, 4.5, 2.7),
        life: 6.5,
      });
    }
    this.cb.onEvent({ type: "notice", text: isTank ? "ТАНК УНИЧТОЖЕН!" : "БМП УНИЧТОЖЕНА!" });
  }

  private spawnBurst(pos: THREE.Vector3, count: number, color: number, speed: number, life: number, gravity: number, additive = false) {
    const baseMat = additive ? this.sharedFlashMat : this.sharedSmokeMat;
    if (!baseMat) return;
    for (let i = 0; i < count; i++) {
      const mat = baseMat.clone();
      mat.color.setHex(color);
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos);
      const sz = (additive ? 1.8 : 1.1) + Math.random() * (additive ? 2.6 : 1.9);
      sp.scale.setScalar(sz);
      this.fxGroup.add(sp);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 + 0.3, (Math.random() - 0.5) * 2)
        .normalize()
        .multiplyScalar(speed * (0.35 + Math.random() * 0.85));
      this.particles.push({ sprite: sp, vel, life: life * (0.65 + Math.random() * 0.65), maxLife: life, grow: additive ? 2.0 : 3.0, baseScale: sz, gravity, baseOpacity: additive ? 0.92 : 0.72 });
    }
    while (this.particles.length > 130) {
      const old = this.particles.shift()!;
      this.fxGroup.remove(old.sprite);
      (old.sprite.material as THREE.Material).dispose();
    }
  }

  private hurtPlayer(dmg: number) {
    if (this.ended || this.cine) return;
    this.health = Math.max(0, this.health - dmg);
    this.damageTaken += dmg;
    this.regenDelay = 4.5;
    this.hurtTime = 0.55;
    this.suppression = Math.min(1, this.suppression + 0.35);
    this.shake = Math.max(this.shake, 0.25);
    this.cb.onEvent({ type: "hurt" });
    if (this.health <= 0) this.finish(false, "Вы погибли в бою.");
  }

  private finish(victory: boolean, reason: string) {
    if (this.ended) return;
    this.ended = true;
    this.endFade = 0;
    document.exitPointerLock?.();
    const res: MissionResult = {
      victory,
      reason,
      time: this.missionTime,
      kills: this.kills,
      headshots: this.headshots,
      friendlyKills: this.friendlyKills,
      shots: this.shots,
      hits: this.hits,
      damageTaken: Math.round(this.damageTaken),
      squadAlive: this.squad.filter((a) => a.alive).length,
      squadTotal: this.squad.length,
      vehiclesDestroyed: this.vehiclesDestroyed,
      mission: this.mission,
    };
    this.cb.onEvent({ type: "end", result: res });
  }

  private resolveCollisions(p: THREE.Vector3, radius: number) {
    const py = p.y - 0.1;
    for (const c of this.world.colliders) {
      if (py > c.maxY || py + 1.6 < c.minY) continue;
      const cx = THREE.MathUtils.clamp(p.x, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(p.z, c.minZ, c.maxZ);
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.0001) {
        const push = radius - d;
        p.x += (dx / d) * push;
        p.z += (dz / d) * push;
      }
    }
    // Keep inside map perimeter
    const lim = this.mission === "forest" ? 205 : 265;
    p.x = THREE.MathUtils.clamp(p.x, -lim, lim);
    p.z = THREE.MathUtils.clamp(p.z, -260, lim);
  }

  private step(dt: number) {
    if (this.paused) return;
    this.time += dt;
    this.world.update(this.time, dt);

    if (this.cine) {
      this.stepCine(dt);
    } else if (!this.ended) {
      this.missionTime += dt;
      this.stepPlayer(dt);
      this.stepObjectives(dt);
    }

    this.stepWarfareEvents(dt);
    this.stepVehicles(dt);
    this.stepHelis(dt);
    this.stepJets(dt);
    this.stepActors(dt);
    this.stepProjectiles(dt);
    this.stepVfx(dt);

    // Scenery audio
    const snd = getSound();
    const obj = this.getObjPos();
    const pace = this.grounded ? Math.hypot(this.vel.x, this.vel.z) / 5.5 : 0;
    snd.scenery(this.time, this.pos.z, Math.sin(this.yaw) * 0.4, pace, this.mission === "forest");
    const closestHeliDist = this.helis.reduce((m, h) => Math.min(m, h.heli.group.position.distanceTo(this.pos)), 999);
    snd.rotorSet(closestHeliDist < 220 ? Math.pow(1 - closestHeliDist / 220, 1.5) : 0);

    // Heartbeat when low health
    if (this.health < 35 && !this.ended && !this.cine) {
      this.heartbeatT -= dt;
      if (this.heartbeatT <= 0) {
        snd.heartbeat();
        this.heartbeatT = 0.85 + (this.health / 35) * 0.45;
      }
    }

    this.sunLight.target.position.copy(this.pos);
    this.sunLight.position.set(this.pos.x - 140, this.pos.y + 82, this.pos.z - 95);
    if (this.q.shadow > 0) {
      this.shadowTick = (this.shadowTick + 1) & 1;
      if (this.shadowTick === 0) this.renderer.shadowMap.needsUpdate = true;
    }
    // Gently drift sunlit ash/dust embers around the player
    if (this.dustPoints) {
      this.dustPoints.position.set(
        this.pos.x + Math.sin(this.time * 0.25) * 4,
        this.groundY(this.pos.x, this.pos.z) + 1.5,
        this.pos.z + Math.cos(this.time * 0.2) * 4,
      );
      this.dustPoints.rotation.y += dt * 0.03;
    }
    if (this.incomingTimer > 0) this.incomingTimer -= dt;
    if (this.earRingCd > 0) this.earRingCd -= dt;
    this.suppression = Math.max(0, this.suppression - dt * 0.28);
    if (this.hurtTime > 0) this.hurtTime -= dt;
    this.shake = Math.max(0, this.shake - dt * 1.9);

    // Check distance to nearest objective for audio cues
    void obj;
  }

  private stepCine(dt: number) {
    this.cineT += dt;
    const start = this.startPos;
    const obj = this.getObjPos();
    const k = THREE.MathUtils.clamp(this.cineT / CINE_END, 0, 1);

    if (k < 0.55) {
      const s = k / 0.55;
      this.camera.position.set(
        start.x + Math.sin(s * 2.1) * 44,
        this.groundY(start.x, start.z) + THREE.MathUtils.lerp(42, 16, s),
        start.z - THREE.MathUtils.lerp(48, 8, s) + s * 22,
      );
      this.camera.lookAt(obj.x, this.groundY(obj.x, obj.z) + 4, obj.z);
    } else {
      const s = (k - 0.55) / 0.45;
      this.camera.position.lerpVectors(
        new THREE.Vector3(start.x + 26, this.groundY(start.x, start.z) + 12, start.z - 14),
        new THREE.Vector3(start.x, this.groundY(start.x, start.z) + EYE, start.z),
        THREE.MathUtils.smoothstep(s, 0, 1),
      );
      this.camera.lookAt(obj.x, this.groundY(obj.x, obj.z) + 2, obj.z);
    }
    this.weaponRoot.visible = false;

    if (this.cineStage === 0 && this.cineT > 3.2) {
      this.cineStage = 1;
      this.radio("pilot_app", "pilot_approach", 25, true);
    }
    if (this.cineStage === 1 && this.cineT > 12.0) {
      this.cineStage = 2;
      // Trigger dramatic background explosion right during fly-in!
      const bx = (start.x + obj.x) * 0.5 + 14;
      const bz = (start.z + obj.z) * 0.5;
      this.explode(new THREE.Vector3(bx, this.groundY(bx, bz), bz), 12, 0, 0, "artillery");
    }
    if (this.cineT >= CINE_END) this.skipCine();
  }

  private stepPlayer(dt: number) {
    this.weaponRoot.visible = true;
    // Movement input
    const move = new THREE.Vector3();
    if (this.keys.has("KeyW")) move.z -= 1;
    if (this.keys.has("KeyS")) move.z += 1;
    if (this.keys.has("KeyA")) move.x -= 1;
    if (this.keys.has("KeyD")) move.x += 1;
    const sprinting = this.keys.has("ShiftLeft") && move.z < 0 && this.stamina > 8 && !this.adsTarget && this.healing <= 0;
    if (sprinting) {
      this.targetCrouch = 0;
      this.stamina = Math.max(0, this.stamina - dt * 18);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 15);
    }

    this.crouch = THREE.MathUtils.lerp(this.crouch, this.targetCrouch, dt * 10);
    const maxSpeed = sprinting ? 8.2 : this.crouch > 0.5 ? 2.8 : this.ads > 0.5 ? 3.2 : 5.2;
    if (move.lengthSq() > 0) {
      move.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, move.x * maxSpeed, dt * 11);
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, move.z * maxSpeed, dt * 11);
    } else {
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, 0, dt * 12);
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, 0, dt * 12);
    }

    const eyeH = THREE.MathUtils.lerp(EYE, CROUCH_EYE, this.crouch);
    this.vel.y -= GRAVITY * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.resolveCollisions(this.pos, PLAYER_R);

    const floorY = this.groundY(this.pos.x, this.pos.z) + eyeH;
    if (this.pos.y <= floorY) {
      this.pos.y = floorY;
      this.vel.y = 0;
      this.grounded = true;
    }

    // Footsteps & head bob
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hSpeed > 0.5) {
      this.bob += dt * hSpeed * 2.1;
      this.stepDist += dt * hSpeed;
      if (this.stepDist > (sprinting ? 2.6 : 2.1)) {
        this.stepDist = 0;
        const surf = this.mission === "forest" ? "dirt" : surfaceAt(this.pos.x, this.pos.z);
        getSound().footstep(surf === "concrete" ? "concrete" : surf === "grass" ? "grass" : "dirt", hSpeed);
      }
    }

    // Health regeneration only after delay (harder realistic combat!)
    if (this.regenDelay > 0) this.regenDelay -= dt;
    else if (this.health < 40 && this.health > 0) this.health = Math.min(40, this.health + dt * 2.5);

    // Healing medkit timer
    if (this.healing > 0) {
      this.healing -= dt;
      if (this.healing <= 0 && this.medkits > 0) {
        this.medkits--;
        this.health = Math.min(100, this.health + 60);
        this.cb.onEvent({ type: "notice", text: "РАНЫ ПЕРЕВЯЗАНЫ (+60 HP)" });
      }
    }

    // Reload timer
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        if (this.equip === "primary") {
          const need = MAG_SIZE - this.primaryMag;
          const take = Math.min(need, this.primaryRes);
          this.primaryMag += take;
          this.primaryRes -= take;
        } else if (this.equip === "sidearm") {
          const need = PISTOL_MAG - this.pistolMag;
          const take = Math.min(need, this.pistolRes);
          this.pistolMag += take;
          this.pistolRes -= take;
        } else if (this.equip === "rpg" && this.rpgReserve > 0) {
          this.rpgReserve--;
          this.rpgAmmo = 1;
          if (this.hands.rpg.rocketHead) this.hands.rpg.rocketHead.visible = true;
        }
      }
    }

    // Weapons timers & automatic fire
    if (this.fireCd > 0) this.fireCd -= dt;
    if (this.switchT > 0) this.switchT -= dt;
    if (this.firing && this.equip === "primary" && this.fireMode === "auto") this.tryFire();

    // Recoil recovery
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch * dt * 8, -1.42, 1.42);
    this.yaw += this.recoilYaw * dt * 8;
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, dt * 11);
    this.recoilYaw = THREE.MathUtils.lerp(this.recoilYaw, 0, dt * 11);
    this.kick = THREE.MathUtils.lerp(this.kick, 0, dt * 14);
    this.sway.lerp(new THREE.Vector2(0, 0), dt * 10);

    // ADS interpolation & FOV zoom (optical PGO-7V scope magnification for RPG!)
    this.ads = THREE.MathUtils.lerp(this.ads, this.adsTarget && this.reloadT <= 0 && this.healing <= 0 ? 1 : 0, dt * 13);
    const targetFov = THREE.MathUtils.lerp(this.settings.fov, this.equip === "rpg" ? 36 : this.equip === "primary" ? 56 : 64, this.ads);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 14);
    this.camera.updateProjectionMatrix();

    // Position camera with subtle shake & bob
    const sx = (Math.random() - 0.5) * this.shake * 0.25;
    const sy = (Math.random() - 0.5) * this.shake * 0.25;
    this.camera.position.set(this.pos.x, this.pos.y + Math.sin(this.bob) * (hSpeed > 0.5 ? 0.032 : 0), this.pos.z);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.set(this.pitch + sy, this.yaw + sx, (Math.random() - 0.5) * this.shake * 0.05);

    // Update held weapon model & animations
    const hm = this.hands[this.equip];
    hm.mixer?.update(dt);
    hm.group.position.lerpVectors(hm.hip, hm.raised, this.ads);
    hm.group.position.x += this.sway.x + Math.cos(this.bob * 0.5) * (hSpeed > 0.5 ? 0.008 : 0.001) * (1 - this.ads * 0.7);
    hm.group.position.y += -this.sway.y - Math.abs(Math.sin(this.bob * 0.5)) * (hSpeed > 0.5 ? 0.011 : 0.002) * (1 - this.ads * 0.7) - this.switchT * 0.45;
    hm.group.position.z += this.kick * 0.045;
    hm.group.rotation.set(
      THREE.MathUtils.lerp(hm.hipRot.x, hm.raisedRot.x, this.ads) + this.kick * 0.065,
      THREE.MathUtils.lerp(hm.hipRot.y, hm.raisedRot.y, this.ads),
      THREE.MathUtils.lerp(hm.hipRot.z, hm.raisedRot.z, this.ads),
    );
    // Hide RPG 3D viewmodel when zoomed cleanly into optical PGO-7V scope overlay
    if (this.equip === "rpg") hm.group.visible = this.ads < 0.72;

    if (this.flashT > 0) {
      this.flashT -= dt;
      hm.flash.visible = true;
      hm.flash.material.opacity = 0.88;
      hm.flash.scale.setScalar(0.18 + Math.random() * 0.14);
    } else {
      hm.flash.visible = false;
    }
    if (this.muzzleLightT > 0) {
      this.muzzleLightT -= dt;
      hm.muzzleLight.intensity = 6.5 * (this.muzzleLightT / 0.06);
    } else {
      hm.muzzleLight.intensity = 0;
    }

    // Crate proximity prompt
    this.activeCrate = -1;
    this.prompt = "";
    for (let i = 0; i < this.world.crates.length; i++) {
      if (this.world.crates[i].distanceTo(this.pos) < 3.8) {
        this.activeCrate = i;
        this.prompt = "[F] Пополнить боекомплект и аптечки";
        break;
      }
    }
  }

  private stepObjectives(dt: number) {
    const aliveInZone = (z: number) => this.enemies.filter((e) => e.alive && e.zone === z).length;
    const obj = this.getObjPos();
    const dist = Math.hypot(this.pos.x - obj.x, this.pos.z - obj.z);

    if (this.stage === 0 && (aliveInZone(0) <= 1 || (aliveInZone(0) <= 3 && dist < 16))) {
      this.stage = 1;
      this.cb.onEvent({ type: "objective" });
      this.radio("orlov_c1", "orlov_contact", 8, true);
      // Wake up zone 1 enemies & call in gunship!
      this.enemies.forEach((e) => { if (e.zone === 1) e.alert = true; });
      this.spawnGunshipRun();
    } else if (this.stage === 1 && (aliveInZone(1) <= 2 || (aliveInZone(1) <= 4 && dist < 18))) {
      this.stage = 2;
      this.cb.onEvent({ type: "objective" });
      this.enemies.forEach((e) => { if (e.zone === 2) e.alert = true; });
      this.radio("sq_arm", "soldier_armor", 12, true);
    } else if (this.stage === 2 && aliveInZone(2) <= 2 && dist < 42) {
      this.stage = 3;
      this.holdRem = HOLD_DURATION;
      this.cb.onEvent({ type: "objective" });
      this.radio("orlov_hold", "orlov_hold", 30, true);
    } else if (this.stage === 3) {
      this.holdRem -= dt;
      if (this.holdRem <= 0) {
        this.stage = 4;
        this.finish(true, this.mission === "forest" ? "Опорный пункт «Восточная опушка» удержан. Подразделение соединилось с основными силами." : "Аэродром Гостомель удержан до подхода главных сил ВДВ.");
      }
    }
  }

  private spawnGunshipRun() {
    const obj = this.getObjPos();
    const start = new THREE.Vector3(obj.x - 220, 42, obj.z - 160);
    const end = new THREE.Vector3(obj.x + 220, 48, obj.z + 180);
    this.spawnHeli("gunship", "ru", start, obj.clone().add(new THREE.Vector3(0, 26, 0)), end, 0, true);
    this.radio("pilot_gs", "pilot_gunship", 18, true);
  }

  private stepWarfareEvents(dt: number) {
    if (this.ended) return;

    // Frequent intense artillery / mortar barrages!
    this.artilleryCd -= dt;
    if (this.artilleryCd <= 0) {
      this.artilleryCd = this.stage === 3 ? 11 + Math.random() * 6 : 16 + Math.random() * 11;
      const obj = this.getObjPos();
      const center = this.cine
        ? new THREE.Vector3(obj.x + (Math.random() - 0.5) * 40, 0, obj.z + (Math.random() - 0.5) * 40)
        : this.pos.clone().lerp(obj, 0.45).add(new THREE.Vector3((Math.random() - 0.5) * 46, 0, (Math.random() - 0.5) * 46));
      getSound().mortarWhistle();
      this.incomingTimer = 2.6;
      this.incomingLabel = "АРТОБСТРЕЛ!";
      // Cluster of 3 staggered mortar shells!
      for (let i = 0; i < 3; i++) {
        const delay = 0.65 + i * 0.52;
        const p = new THREE.Vector3(
          center.x + (Math.random() - 0.5) * 26,
          this.groundY(center.x, center.z),
          center.z + (Math.random() - 0.5) * 26,
        );
        window.setTimeout(() => {
          if (!this.disposed && !this.paused && !this.ended) {
            this.explode(p, 11, 88, 70, "artillery");
          }
        }, delay * 1000);
      }
    }

    // Periodic helicopter reinforcements dropping enemy squads!
    this.reinforceCd -= dt;
    const aliveEnemies = this.enemies.filter((e) => e.alive).length;
    if (this.reinforceCd <= 0 && aliveEnemies < 22 && !this.cine) {
      this.reinforceCd = this.stage === 3 ? 22 : 34;
      const obj = this.getObjPos();
      const dz = this.stage === 3 ? 2 : Math.min(2, this.stage + 1);
      const hover = obj.clone().add(new THREE.Vector3((Math.random() - 0.5) * 48, 22, 26 + (Math.random() - 0.5) * 24));
      this.spawnHeli(
        "reinforce",
        "ua",
        hover.clone().add(new THREE.Vector3(-220, 48, 170)),
        hover,
        hover.clone().add(new THREE.Vector3(240, 52, 160)),
        dz,
        false,
      );
    }

    // Friendly Mi-17 gunship rocket passes!
    this.gunshipCd -= dt;
    if (this.gunshipCd <= 0 && !this.cine) {
      this.gunshipCd = 38 + Math.random() * 14;
      this.spawnGunshipRun();
    }

    // Roaring Aero L-159 CAS jet flybys!
    this.jetCd -= dt;
    if (this.jetCd <= 0) {
      this.jetCd = 32 + Math.random() * 18;
      this.spawnJet();
    }
  }

  private stepVehicles(dt: number) {
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      // Follow waypoints loop continuously!
      const wp = v.waypoints[v.wpIndex];
      const dx = wp.x - v.group.position.x;
      const dz = wp.z - v.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.0) {
        v.wpIndex = (v.wpIndex + 1) % v.waypoints.length;
      } else {
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - v.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.group.rotation.y += THREE.MathUtils.clamp(diff, -dt * 1.1, dt * 1.1);
        const spd = v.speed * (Math.abs(diff) > 0.7 ? 0.35 : 1);
        v.group.position.x += Math.sin(v.group.rotation.y) * spd * dt;
        v.group.position.z += Math.cos(v.group.rotation.y) * spd * dt;
        v.group.position.y = this.groundY(v.group.position.x, v.group.position.z);
        // Dust cloud behind tracks!
        if (Math.random() < dt * 8) {
          this.spawnBurst(v.group.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 1, 0x8b8370, 1.4, 0.9, -0.8);
        }
      }

      // Smoke plume when damaged below 50%
      if (v.hp < v.maxHp * 0.5 && Math.random() < dt * 12) {
        this.spawnBurst(v.group.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 1, 0x22201d, 1.8, 1.8, -2.5);
      }

      // Acquire hostile infantry / vehicle / player target & aim turret!
      let targetPos: THREE.Vector3 | null = null;
      let bestDist = 170;
      const hostiles = v.faction === "ru" ? this.enemies : this.squad;
      for (const a of hostiles) {
        if (!a.alive) continue;
        const d = a.pos.distanceTo(v.group.position);
        if (d < bestDist) {
          bestDist = d;
          targetPos = a.pos;
        }
      }
      if (v.faction === "ua" && !this.cine && !this.ended) {
        const dp = this.pos.distanceTo(v.group.position);
        if (dp < bestDist && dp < 120) targetPos = this.pos;
      }

      if (targetPos && v.turret && v.muzzle) {
        const worldAng = Math.atan2(targetPos.x - v.group.position.x, targetPos.z - v.group.position.z);
        const rel = worldAng - v.group.rotation.y;
        let diff = rel - v.turret.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.turret.rotation.y += THREE.MathUtils.clamp(diff, -dt * 1.4, dt * 1.4);

        v.fireCooldown -= dt;
        if (v.fireCooldown <= 0 && Math.abs(diff) < 0.25) {
          const muzzlePos = new THREE.Vector3();
          v.muzzle.getWorldPosition(muzzlePos);
          if (!this.hasLineOfSight(muzzlePos, targetPos.clone().add(new THREE.Vector3(0, 1.2, 0)))) {
            v.fireCooldown = 0.6;
            continue;
          }
          const dir = targetPos.clone().sub(muzzlePos).normalize();
          if (v.kind === "tank") {
            v.fireCooldown = 4.2 + Math.random() * 1.8;
            v.recoil = 1.0;
            v.flashT = 0.14;
            getSound().tankCannon(0, muzzlePos.distanceTo(this.pos));
            this.spawnBurst(muzzlePos, 10, 0xffb347, 5.5, 0.45, -1.0, true);
            this.spawnRocket(muzzlePos, dir.multiplyScalar(72), v.faction, 8.5, 95, 110);
          } else {
            // 30mm BMP autocannon burst!
            v.fireCooldown = 0.34;
            v.recoil = 0.4;
            v.flashT = 0.08;
            getSound().shot(v.faction === "ru" ? "ally" : "enemy", 0, muzzlePos.distanceTo(this.pos), false);
            this.spawnTracer(muzzlePos, dir, v.faction, 34);
            this.fireBulletRay(muzzlePos, dir, v.faction, 32);
          }
        }
      }

      // Recoil & muzzle flash animation
      v.recoil = THREE.MathUtils.lerp(v.recoil, 0, dt * 9);
      if (v.barrel) {
        if (v.barrel.userData.baseZ === undefined) v.barrel.userData.baseZ = v.barrel.position.z;
        v.barrel.position.z = (v.barrel.userData.baseZ as number) - v.recoil * 0.42;
      }
      if (v.flashSprite) {
        if (v.flashT > 0) {
          v.flashT -= dt;
          v.flashSprite.visible = true;
          v.flashSprite.scale.setScalar((v.kind === "tank" ? 4.8 : 2.1) * (0.8 + Math.random() * 0.4));
        } else {
          v.flashSprite.visible = false;
        }
      }
    }
  }

  private stepHelis(dt: number) {
    for (let i = this.helis.length - 1; i >= 0; i--) {
      const h = this.helis[i];
      if (!h.alive) {
        this.helis.splice(i, 1);
        continue;
      }
      h.heli.mainRotor.rotation.y += dt * 28;
      h.heli.tailRotor.rotation.x += dt * 42;
      h.t += dt;

      if (h.role === "gunship") {
        const k = THREE.MathUtils.clamp(h.t / 11, 0, 1);
        h.heli.group.position.lerpVectors(h.from, h.to, k);
        h.heli.group.lookAt(h.to);
        h.heli.group.rotateX(0.14);
        h.fireCd -= dt;
        if (k > 0.25 && k < 0.72 && h.salvos > 0 && h.fireCd <= 0) {
          h.fireCd = 0.36;
          h.salvos--;
          const target = this.getObjPos().clone().add(new THREE.Vector3((Math.random() - 0.5) * 32, 0, (Math.random() - 0.5) * 32));
          const podOff = h.heli.rocketPods[h.salvos % Math.max(1, h.heli.rocketPods.length)] ?? new THREE.Vector3(0, -1, 0);
          const origin = h.heli.group.localToWorld(podOff.clone());
          const dir = target.sub(origin).normalize();
          this.spawnRocket(origin, dir.multiplyScalar(78), "ru", 9.5, 95, 110);
          getSound().rpgFire();
        }
        if (k >= 1) {
          this.scene.remove(h.heli.group);
          this.helis.splice(i, 1);
        }
      } else {
        if (h.phase === "in") {
          const k = THREE.MathUtils.clamp(h.t / 8.5, 0, 1);
          h.heli.group.position.lerpVectors(h.from, h.hoverPos, THREE.MathUtils.smoothstep(k, 0, 1));
          h.heli.group.lookAt(h.hoverPos.x, h.heli.group.position.y, h.hoverPos.z);
          if (k >= 1) {
            h.phase = "hover";
            h.t = 0;
          }
        } else if (h.phase === "hover") {
          h.heli.group.position.y = h.hoverPos.y + Math.sin(this.time * 2.1) * 0.6;
          if (!h.dropped && h.role === "reinforce" && h.t > 1.8) {
            h.dropped = true;
            for (let s = 0; s < 4; s++) {
              const rx = h.hoverPos.x + (Math.random() - 0.5) * 14;
              const rz = h.hoverPos.z + (Math.random() - 0.5) * 14;
              this.spawnEnemy(rx, rz, h.dropZone, s === 0, 900 + Math.floor(Math.random() * 9999));
            }
            this.cb.onEvent({ type: "notice", text: "ВЫСАДКА ДЕСАНТА ПРОТИВНИКА!" });
          }
          if (h.t > 4.2) {
            h.phase = "out";
            h.t = 0;
          }
        } else {
          const k = THREE.MathUtils.clamp(h.t / 9.5, 0, 1);
          h.heli.group.position.lerpVectors(h.hoverPos, h.to, k * k);
          h.heli.group.lookAt(h.to);
          if (k >= 1) {
            this.scene.remove(h.heli.group);
            this.helis.splice(i, 1);
          }
        }
      }
    }
  }

  private stepJets(dt: number) {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      j.t += dt;
      j.jet.group.position.copy(j.start).addScaledVector(j.dir, j.speed * j.t);
      j.jet.afterburner.scale.setScalar(2.6 + Math.random() * 1.4);
      if (!j.soundDone && j.t > 1.6) {
        j.soundDone = true;
        getSound().jetFlyby();
      }
      if (!j.bombDropped && j.t > j.bombT) {
        j.bombDropped = true;
        const drop = this.getObjPos().clone().add(new THREE.Vector3((Math.random() - 0.5) * 24, 0, (Math.random() - 0.5) * 24));
        this.explode(drop, 16, 130, 160, "ru");
      }
      if (j.t >= j.dur) {
        this.scene.remove(j.jet.group);
        this.jets.splice(i, 1);
      }
    }
  }

  private stepActors(dt: number) {
    const obj = this.getObjPos();
    const all = [...this.squad, ...this.enemies];

    for (const a of all) {
      if (!a.alive) {
        if (a.ragdoll) {
          stepRagdoll(a.rig, a.ragdoll, dt, (x, z) => this.groundY(x, z));
          if (a.ragdoll.bloodSpawned && !a.bloodPoolDone) {
            a.bloodPoolDone = true;
            this.addDecal(a.pos, this.bloodTex, 1.45);
          }
        }
        continue;
      }

      a.flinch = Math.max(0, a.flinch - dt * 4.5);
      if (a.flashT > 0) {
        a.flashT -= dt;
        a.rig.flash.visible = true;
      } else {
        a.rig.flash.visible = false;
      }

      // Find nearest hostile target!
      let targetActor: Actor | null = null;
      let targetVeh: CombatVehicle | null = null;
      let bestDist = 140;
      const hostiles = a.side === "ru" ? this.enemies : this.squad;
      for (const h of hostiles) {
        if (!h.alive) continue;
        const d = h.pos.distanceTo(a.pos);
        if (d < bestDist) {
          bestDist = d;
          targetActor = h;
        }
      }
      // Enemy AI also targets the player directly!
      let targetPlayer = false;
      if (a.side === "ua" && !this.cine && !this.ended) {
        const dp = this.pos.distanceTo(a.pos);
        if (dp < bestDist && dp < 95) {
          bestDist = dp;
          targetActor = null;
          targetPlayer = true;
        }
      }
      // RPG gunners prioritize enemy armored vehicles!
      if (a.withRpg) {
        for (const v of this.vehicles) {
          if (!v.alive || v.faction === a.side) continue;
          const dv = v.group.position.distanceTo(a.pos);
          if (dv < 130) {
            targetVeh = v;
            targetActor = null;
            targetPlayer = false;
            bestDist = dv;
            break;
          }
        }
      }

      // Smart tactical AI: grenade evasion, cover-seeking behind real colliders, flank spread & LOS check!
      let dodgeTarget: THREE.Vector3 | null = null;
      for (const gr of this.activeGrenades) {
        const gd = Math.hypot(gr.pos.x - a.pos.x, gr.pos.z - a.pos.z);
        if (gd < 9.5) {
          const rx = a.pos.x - gr.pos.x;
          const rz = a.pos.z - gr.pos.z;
          const rl = Math.hypot(rx, rz) || 1;
          dodgeTarget = new THREE.Vector3(a.pos.x + (rx / rl) * 12, a.pos.y, a.pos.z + (rz / rl) * 12);
          a.crouch = 0;
          break;
        }
      }

      a.rethink -= dt;
      if (dodgeTarget) {
        a.target = dodgeTarget;
        a.rethink = 0.8;
      } else if (a.rethink <= 0 || !a.target || a.target.distanceTo(a.pos) < 2.0) {
        a.rethink = 2.0 + Math.random() * 2.2;
        if (a.side === "ru") {
          // Friendly squad holds clean bounding overwatch spacing around player & objective
          const anchor = this.cine ? obj : this.pos.clone().lerp(obj, 0.35);
          const idx = this.squad.indexOf(a);
          const fanAng = (idx - 1.5) * 0.65;
          const baseX = anchor.x + Math.cos(fanAng) * 7.5 + (Math.random() - 0.5) * 6;
          const baseZ = anchor.z + Math.sin(fanAng) * 7.5 + (Math.random() - 0.5) * 6;
          const threat = targetActor?.pos ?? targetVeh?.group.position;
          const cover = threat && Math.random() < 0.65 ? this.findCoverSpot(new THREE.Vector3(baseX, a.pos.y, baseZ), threat, 16) : null;
          a.target = cover ?? new THREE.Vector3(baseX, this.groundY(baseX, baseZ), baseZ);
          a.crouch = cover ? (Math.random() < 0.65 ? 1 : 0) : Math.random() < 0.2 ? 1 : 0;
        } else {
          // Enemy bots seek real cover shielded from player/squad OR flank at wide angles!
          const threatPos = targetPlayer ? this.pos : targetActor?.pos ?? obj;
          if (a.alert && Math.random() < 0.68) {
            const cover = this.findCoverSpot(a.pos, threatPos, 28);
            if (cover) {
              a.target = cover;
              a.crouch = 1;
            } else {
              const ang = Math.atan2(a.pos.z - threatPos.z, a.pos.x - threatPos.x) + (Math.random() < 0.5 ? 0.8 : -0.8);
              const rad = 18 + Math.random() * 14;
              a.target = new THREE.Vector3(threatPos.x + Math.cos(ang) * rad, 0, threatPos.z + Math.sin(ang) * rad);
              a.crouch = Math.random() < 0.3 ? 1 : 0;
            }
          } else {
            const ang = Math.random() * Math.PI * 2;
            const rad = 8 + Math.random() * 12;
            a.target = new THREE.Vector3(a.pos.x + Math.cos(ang) * rad, 0, a.pos.z + Math.sin(ang) * rad);
            a.crouch = Math.random() < 0.25 ? 1 : 0;
          }
        }
      }

      let motion = 0;
      if (a.target) {
        const dx = a.target.x - a.pos.x;
        const dz = a.target.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.6) {
          const spd = a.speed * (a.crouch > 0.5 ? 0.6 : 1);
          a.pos.x += (dx / d) * spd * dt;
          a.pos.z += (dz / d) * spd * dt;
          this.resolveCollisions(a.pos, 0.48);
          a.pos.y = this.groundY(a.pos.x, a.pos.z);
          motion = 1;
          a.phase += dt * spd * 1.9;
        }
      }

      const aimPos = targetVeh
        ? targetVeh.group.position.clone().add(new THREE.Vector3(0, 1.5, 0))
        : targetPlayer
          ? this.pos
          : targetActor
            ? targetActor.pos.clone().add(new THREE.Vector3(0, 1.25, 0))
            : null;

      if (aimPos && (a.alert || a.side === "ru")) {
        const desiredYaw = Math.atan2(aimPos.x - a.pos.x, aimPos.z - a.pos.z);
        // Smooth realistic turning instead of instant robotic snapping!
        let yDiff = desiredYaw - a.yaw;
        while (yDiff > Math.PI) yDiff -= Math.PI * 2;
        while (yDiff < -Math.PI) yDiff += Math.PI * 2;
        a.yaw += THREE.MathUtils.clamp(yDiff, -dt * 5.2, dt * 5.2);
        a.aimPitch = THREE.MathUtils.clamp((aimPos.y - (a.pos.y + 1.4)) / Math.max(1, bestDist), -0.5, 0.5);

        const eyePos = new THREE.Vector3(a.pos.x, a.pos.y + (a.crouch > 0.5 ? 1.05 : 1.44), a.pos.z);
        const clearLos = bestDist < 120 && Math.abs(yDiff) < 0.35 && this.hasLineOfSight(eyePos, aimPos);

        // Fire RPG rocket only with clear LOS (no blowing up own face on a brick wall!)
        if (a.withRpg && clearLos && bestDist > 18) {
          a.rpgCooldown -= dt;
          if (a.rpgCooldown <= 0) {
            a.rpgCooldown = 9 + Math.random() * 5;
            const origin = eyePos.clone();
            const dir = aimPos.clone().sub(origin).normalize();
            this.spawnRocket(origin, dir.multiplyScalar(48), a.side, 9.5, 85, 130);
            getSound().rpgFire();
            if (a.side === "ua") {
              this.incomingTimer = 1.6;
              this.incomingLabel = "ПУСК РПГ!";
              this.radio("orlov_rpg", "orlov_rpg", 14, true);
            }
          }
        } else {
          // Disciplined small-arms fire bursts — only when LOS is clear!
          a.fireCd -= dt;
          if (a.fireCd <= 0 && clearLos && bestDist < 95) {
            a.fireCd = (a.side === "ru" ? 0.28 : 0.42) + Math.random() * 0.45;
            a.flashT = 0.06;
            const origin = eyePos.clone();
            const spread = a.side === "ua" ? 0.078 : 0.05;
            const dir = aimPos
              .clone()
              .sub(origin)
              .normalize()
              .add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread))
              .normalize();
            this.spawnTracer(origin, dir, a.side, a.side === "ru" ? 26 : 12);
            if (this.time - this.lastShotSound > 0.09 && origin.distanceTo(this.pos) < 85) {
              this.lastShotSound = this.time;
              getSound().shot(a.side === "ru" ? "ally" : "enemy", 0, origin.distanceTo(this.pos), false);
            }
            if (targetPlayer && !this.cine && !this.ended) {
              if (Math.random() < (this.crouch > 0.5 ? 0.14 : 0.24)) {
                this.hurtPlayer(6 + Math.random() * 5);
              } else {
                this.suppression = Math.min(1, this.suppression + 0.12);
              }
            } else if (targetActor && Math.random() < (a.side === "ru" ? 0.44 : 0.22)) {
              this.damageActor(targetActor, a.side === "ru" ? 28 : 11, Math.random() < 0.14 ? "head" : "torso", targetActor.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), dir, false);
            }
          } else if (!clearLos && a.crouch > 0.5 && Math.random() < dt * 0.8) {
            a.crouch = 0; // peek up from behind cover when blocked!
          }
        }
      } else if (a.target) {
        a.yaw = Math.atan2(a.target.x - a.pos.x, a.target.z - a.pos.z);
      }

      a.rig.group.position.copy(a.pos);
      a.rig.group.rotation.y = a.yaw;
      poseRig(a.rig, motion, a.phase, a.crouch, a.alert ? 1 : 0.2, this.time, a.pos.distanceTo(this.pos), a.flinch, a.aimPitch);
    }
  }

  private stepProjectiles(dt: number) {
    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      t.mesh.position.addScaledVector(t.vel, dt);
      if (t.life <= 0) {
        this.fxGroup.remove(t.mesh);
        this.tracers.splice(i, 1);
      }
    }

    // RPG & S-8 Rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      const stepV = this.tmpV.copy(r.vel).multiplyScalar(dt);
      r.pos.add(stepV);
      r.mesh.position.copy(r.pos);
      r.smokeT -= dt;
      if (r.smokeT <= 0) {
        r.smokeT = 0.025;
        this.spawnBurst(r.pos, 1, 0xcac6bc, 0.7, 0.9, -1.2);
      }
      let hit = r.life <= 0 || r.pos.y <= this.groundY(r.pos.x, r.pos.z);
      if (!hit) {
        for (const v of this.vehicles) {
          if (v.alive && (r.fromSide === "player" || v.faction !== r.fromSide) && v.group.position.distanceTo(r.pos) < 3.5) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (const c of this.world.colliders) {
          if (r.pos.x > c.minX && r.pos.x < c.maxX && r.pos.z > c.minZ && r.pos.z < c.maxZ && r.pos.y < c.maxY && r.pos.y > c.minY) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        this.explode(r.pos, r.radius, r.damage, r.vehDamage, r.fromSide);
        this.fxGroup.remove(r.mesh);
        this.rockets.splice(i, 1);
      }
    }

    // Grenades
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= GRAVITY * dt;
      g.pos.addScaledVector(g.vel, dt);
      const fy = this.groundY(g.pos.x, g.pos.z) + 0.08;
      if (g.pos.y < fy) {
        g.pos.y = fy;
        g.vel.y *= -0.4;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
      }
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 7;
      if (g.fuse <= 0) {
        this.explode(g.pos, 10.5, 130, 95, g.fromSide);
        this.fxGroup.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
      }
    }

    // Brass shell casings
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      c.vel.y -= 16 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.z += c.rotVel.z * dt;
      const gy = this.groundY(c.mesh.position.x, c.mesh.position.z) + 0.02;
      if (c.mesh.position.y < gy) {
        c.mesh.position.y = gy;
        c.vel.y *= -0.35;
        c.vel.x *= 0.55;
        c.vel.z *= 0.55;
        c.rotVel.multiplyScalar(0.5);
        if (!c.bounced) {
          c.bounced = true;
          getSound().shellCasing(this.mission === "forest" ? "dirt" : "concrete");
        }
      }
      if (c.life <= 0) {
        this.fxGroup.remove(c.mesh);
        this.casings.splice(i, 1);
      }
    }
  }

  private stepVfx(dt: number) {
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxGroup.remove(p.sprite);
        (p.sprite.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      p.sprite.scale.setScalar(p.baseScale + p.grow * t);
      (p.sprite.material as THREE.SpriteMaterial).opacity = p.baseOpacity * (1 - t);
    }

    // Shockwave rings
    for (let i = this.shocks.length - 1; i >= 0; i--) {
      const s = this.shocks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.fxGroup.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shocks.splice(i, 1);
        continue;
      }
      const k = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(0.8 + s.maxScale * Math.pow(k, 0.55));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }

    // Pre-allocated blast flash PointLight pool (ZERO add/remove!)
    for (const b of this.blastLights) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.light.intensity = b.life > 0 ? b.baseInt * (b.life / b.maxLife) : 0;
    }

    // Spinning flying tank turrets after cook-off!
    for (let i = this.flyingTurrets.length - 1; i >= 0; i--) {
      const ft = this.flyingTurrets[i];
      ft.life -= dt;
      ft.vel.y -= GRAVITY * dt;
      ft.mesh.position.addScaledVector(ft.vel, dt);
      ft.mesh.rotation.x += ft.rotVel.x * dt;
      ft.mesh.rotation.y += ft.rotVel.y * dt;
      const gy = this.groundY(ft.mesh.position.x, ft.mesh.position.z) + 0.5;
      if (ft.mesh.position.y < gy) {
        ft.mesh.position.y = gy;
        ft.vel.multiplyScalar(0.25);
        ft.rotVel.multiplyScalar(0.3);
      }
      if (ft.life <= 0) {
        this.fxGroup.remove(ft.mesh);
        this.flyingTurrets.splice(i, 1);
      }
    }
  }

  private render() {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (!this.cine && !this.ended && this.weaponRoot.visible) {
      this.renderer.clearDepth();
      this.renderer.render(this.weaponScene, this.weaponCam);
    }
  }

  private emitHud() {
    const info = this.phaseInfo();
    const obj = this.getObjPos();
    const dx = obj.x - this.pos.x;
    const dz = obj.z - this.pos.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const heading = ((-this.yaw * 180) / Math.PI + 360) % 360;
    const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;

    const ammo = this.equip === "primary" ? this.primaryMag : this.equip === "sidearm" ? this.pistolMag : this.equip === "rpg" ? this.rpgAmmo : this.grenades;
    const reserve = this.equip === "primary" ? this.primaryRes : this.equip === "sidearm" ? this.pistolRes : this.equip === "rpg" ? this.rpgReserve : 0;

    const sqHud: SquadInfo[] = this.squad.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      health: Math.round((a.hp / a.maxHp) * 100),
      state: a.alive ? "ok" : "down",
    }));

    const state: HudState = {
      visible: this.settings.hud,
      cine: this.cine,
      locked: this.locked,
      mapOpen: this.mapOpen,
      mission: this.mission,
      health: Math.round(this.health),
      lowHealth: this.health < 35,
      stamina: Math.round(this.stamina),
      stance: !this.grounded ? "air" : this.crouch > 0.5 ? "crouch" : this.keys.has("ShiftLeft") && this.stamina > 8 ? "sprint" : "stand",
      equipment: this.equip,
      ammo,
      reserve,
      grenades: this.grenades,
      rpgAmmo: this.rpgAmmo,
      rpgReserve: this.rpgReserve,
      medkits: this.medkits,
      healing: this.healing > 0 ? 1 - this.healing / 2.0 : 0,
      fireMode: this.fireMode,
      reload: this.reloadT > 0 ? 1 - this.reloadT / this.reloadDur : 0,
      ads: this.ads > 0.5,
      adsScope: this.ads > 0.72 ? (this.equip === "rpg" ? "pgo" : this.equip === "primary" ? "holo" : "none") : "none",
      spreadPx: (this.equip === "primary" ? 12 : 16) * (1 - this.ads * 0.72) + this.kick * 14 + this.suppression * 18,
      suppression: this.suppression,
      heading,
      bearing,
      distance: dist,
      phase: info.phase,
      objectiveTitle: info.title,
      objectiveDesc: info.desc,
      objectiveProgress: info.progress,
      holdRemaining: this.holdRem,
      squad: sqHud,
      prompt: this.prompt,
      kills: this.kills,
      vehiclesDestroyed: this.vehiclesDestroyed,
      enemiesActive: this.enemies.filter((e) => e.alive).length,
      incomingAlert: this.incomingTimer > 0 ? this.incomingLabel : "",
    };
    this.cb.onHud(state);

    if (this.mapOpen && this.minimapCanvas) {
      drawMap(
        this.minimapCanvas,
        this.minimapBase,
        this.pos,
        this.yaw,
        this.squad.map((a) => ({ pos: a.pos, state: a.alive ? "advance" : "down" })),
        this.enemies.map((e) => ({ pos: e.pos, alive: e.alive, alert: e.alert })),
        this.vehicles.map((v) => ({ pos: v.group.position, faction: v.faction, alive: v.alive })),
        obj,
        this.mission,
      );
    }
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.paused) {
      this.acc += dt;
      while (this.acc >= STEP_SIZE) {
        this.step(STEP_SIZE);
        this.acc -= STEP_SIZE;
      }
      if (this.ended) this.endFade = Math.min(1, this.endFade + dt);
      this.render();
    }
    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitHud();
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.keyHandler);
    window.removeEventListener("keyup", this.keyUpHandler);
    window.removeEventListener("mousemove", this.mouseMoveHandler);
    this.renderer?.domElement?.removeEventListener("mousedown", this.mouseDownHandler);
    window.removeEventListener("mouseup", this.mouseUpHandler);
    this.renderer?.domElement?.removeEventListener("contextmenu", this.ctxHandler);
    document.removeEventListener("pointerlockchange", this.lockHandler);
    window.removeEventListener("resize", this.resizeHandler);
    this.world?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}

function vDamage(v: CombatVehicle, dmg: number) {
  v.hp = Math.max(0, v.hp - dmg);
}
