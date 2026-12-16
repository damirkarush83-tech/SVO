import type { GameSettings } from "./types";

const clips = import.meta.glob<string>("../assets/audio/*.mp3", { eager: true, query: "?url", import: "default" });

const VOICE_FILES = [
  "orlov_intro_airfield",
  "orlov_intro_forest",
  "orlov_contact",
  "orlov_rpg",
  "orlov_hold",
  "pilot_approach",
  "pilot_gunship",
  "soldier_grenade",
  "soldier_armor",
  "soldier_down",
] as const;
export type VoiceClip = (typeof VOICE_FILES)[number];

type Surface = "concrete" | "dirt" | "grass";
type Source = "player" | "ally" | "enemy";
type Track = { source: AudioBufferSourceNode; level: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode };
const random = (low: number, high: number) => low + Math.random() * (high - low);
const limit = (n: number) => Math.min(1, Math.max(0, n));

function tween(param: AudioParam, value: number, time: number, fade = 0.08) {
  param.setTargetAtTime(value, time, fade);
}

function makeDistortionCurve(amount: number) {
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return curve;
}

class Mixer {
  private ctx = new AudioContext({ latencyHint: "interactive" });
  private master = this.ctx.createGain();
  private room = this.ctx.createGain();
  private environment = this.ctx.createGain();
  private effects = this.ctx.createGain();
  private radioBus = this.ctx.createGain();
  private music = this.ctx.createGain();
  private recordings = new Map<string, AudioBuffer>();
  private voiceBank = new Map<string, AudioBuffer>();
  private noise: AudioBuffer;
  private radioCurve = makeDistortionCurve(3.5);
  private voices: AudioScheduledSourceNode[] = [];
  private active = new Set<AudioScheduledSourceNode>();
  private activeRadio: AudioBufferSourceNode | null = null;
  private lastRadioAt = -10;
  private rotor?: Track;
  private trees?: Track;
  private wind?: Track;
  private field?: Track;
  private lastShot = -1;
  private lastStep = -1;
  private nextGust = 0;
  private roll = 0;
  private nextDistantFight = 0;
  private hardscape = 0;
  readonly ready: Promise<void>;

  constructor() {
    const ctx = this.ctx;
    this.environment.connect(this.room);
    this.effects.connect(this.room);
    this.radioBus.connect(this.room);
    this.room.connect(this.master);
    this.music.connect(this.master);
    const ceiling = ctx.createDynamicsCompressor();
    ceiling.threshold.value = -9;
    ceiling.ratio.value = 9;
    ceiling.knee.value = 10;
    ceiling.attack.value = 0.003;
    ceiling.release.value = 0.2;
    this.master.connect(ceiling).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const loadSfx = Promise.all(
      Object.entries(clips).map(async ([name, url]) => {
        try {
          const bytes = await (await fetch(url)).arrayBuffer();
          const buffer = await ctx.decodeAudioData(bytes);
          this.recordings.set(name.split("/").pop()!.split(".")[0], buffer);
        } catch { /* ignore */ }
      }),
    );

    const loadVoices = Promise.all(
      VOICE_FILES.map(async (key) => {
        try {
          const resp = await fetch(`./audio/voice/${key}.mp3`);
          if (!resp.ok) return;
          const bytes = await resp.arrayBuffer();
          const buffer = await ctx.decodeAudioData(bytes);
          this.voiceBank.set(key, buffer);
        } catch { /* missing voice should not fail game */ }
      }),
    );

    this.ready = Promise.all([loadSfx, loadVoices]).then(() => undefined);
  }

  resume() {
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  }

  setMix(s: GameSettings) {
    const now = this.ctx.currentTime;
    tween(this.master.gain, s.muted ? 0 : s.volume, now, 0.026);
    tween(this.effects.gain, s.effects, now);
    tween(this.radioBus.gain, Math.min(1, s.effects * 1.15), now);
    tween(this.environment.gain, s.environment, now);
    tween(this.music.gain, s.music, now);
  }

  private track(buffer: AudioBuffer, gain: number, pan: number, hz: number, bus: AudioNode, rate = 1): Track {
    const c = this.ctx;
    const source = c.createBufferSource();
    const level = c.createGain();
    const filter = c.createBiquadFilter();
    const stereo = c.createStereoPanner();
    level.gain.value = gain;
    stereo.pan.value = Math.max(-1, Math.min(1, pan));
    source.buffer = buffer;
    source.playbackRate.value = rate;
    filter.frequency.value = hz;
    filter.Q.value = 0.7;
    source.connect(filter).connect(stereo).connect(level).connect(bus);
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
      filter.disconnect();
      stereo.disconnect();
      level.disconnect();
    };
    return { source, level, filter, pan: stereo };
  }

  private loop(name: string, hz: number, rate = 1) {
    const buffer = this.recordings.get(name);
    const track = this.track(buffer ?? this.noise, 0, 0, buffer ? hz : Math.min(900, hz), this.environment, rate);
    track.source.loop = true;
    track.source.start(this.ctx.currentTime, random(0, 0.25));
    return track;
  }

  private texture(delay: number, duration: number, hz: number, power: number, pan = 0, bus: AudioNode = this.effects) {
    const t = this.ctx.currentTime + delay;
    const a = this.track(this.noise, 0, pan, hz, bus);
    a.filter.type = "bandpass";
    a.filter.Q.value = 1.15;
    a.level.gain.setValueAtTime(0, t);
    a.level.gain.linearRampToValueAtTime(power, t + Math.min(0.012, duration / 4));
    a.level.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    a.source.start(t, random(0, 1.8), duration);
  }

  /** Play a real Russian soldier radio clip through authentic VHF military walkie-talkie filtering */
  radioVoice(key: VoiceClip, priority = false) {
    const buf = this.voiceBank.get(key);
    const now = this.ctx.currentTime;
    if (!priority && (this.activeRadio || now - this.lastRadioAt < 2.1)) {
      this.radio();
      return;
    }
    if (this.activeRadio) {
      try { this.activeRadio.stop(); } catch { /* ignore */ }
      this.activeRadio = null;
    }
    this.lastRadioAt = now;
    this.radio(); // squelch open click
    if (!buf) return;

    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;

    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 340;
    hp.Q.value = 0.8;

    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3150;
    lp.Q.value = 0.85;

    const shaper = c.createWaveShaper();
    shaper.curve = this.radioCurve;

    const gain = c.createGain();
    gain.gain.value = 0.92;

    const pan = c.createStereoPanner();
    pan.pan.value = -0.14;

    src.connect(hp).connect(lp).connect(shaper).connect(gain).connect(pan).connect(this.radioBus);
    this.activeRadio = src;
    this.active.add(src);
    // Light radio hiss underneath voice
    this.texture(0.02, buf.duration, 1900, 0.022, -0.14, this.radioBus);
    // Duck ambience slightly while speaking
    tween(this.environment.gain, 0.45, now, 0.08);
    src.onended = () => {
      this.active.delete(src);
      if (this.activeRadio === src) {
        this.activeRadio = null;
        this.radioClose();
      }
      tween(this.environment.gain, 0.82, c.currentTime, 0.25);
      src.disconnect();
      hp.disconnect();
      lp.disconnect();
      shaper.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
    src.start(now + 0.06);
  }

  private radioClose() {
    this.texture(0, 0.045, 2200, 0.032, -0.14, this.radioBus);
  }

  shot(source: Source, pan = 0, distance = 0, sidearm = false) {
    const buffer = this.recordings.get("exterior");
    const close = source === "player";
    const far = !close && distance > 24;
    const group = close ? (sidearm ? 4 : 0) : far ? 8 : 6;
    const takeCount = group === 0 || group === 8 ? 4 : 2;
    let take = group + Math.floor(Math.random() * takeCount);
    if (this.lastShot === take) take = group + ((take - group + 1) % takeCount);
    this.lastShot = take;
    const gain = close ? (sidearm ? 1.05 : 1.15) : 0.65 / (1 + distance / 24);
    const cutoff = close ? 17500 : 880 + 12000 / (1 + distance / 22);
    if (!buffer) {
      this.texture(0, 0.13, 1750, gain, pan);
      this.texture(0.01, 0.58, 185, gain, pan);
      return;
    }
    const now = this.ctx.currentTime;
    const dry = this.track(buffer, gain, pan, cutoff, this.effects, random(0.94, 1.03));
    dry.source.start(now, take * 2, 1.97);
    if (close) {
      const reflections = this.track(buffer, 0.15 + this.hardscape * 0.13, random(-0.6, 0.6), 2700, this.effects, 0.92);
      reflections.source.start(now + 0.052 + 0.06 * (1 - this.hardscape), (8 + (take % 4)) * 2, 1.97);
    }
  }

  rpgFire(pan = 0, distance = 0) {
    const gain = distance < 2 ? 1.35 : 1.0 / (1 + distance / 30);
    // Deep pneumatic launch punch + rocket motor whoosh
    this.texture(0, 0.25, 110, 1.5 * gain, pan);
    this.texture(0.01, 0.95, 780, 0.85 * gain, pan);
    this.texture(0.04, 1.3, 1650, 0.42 * gain, pan);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.28);
    g.gain.setValueAtTime(0.32 * gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(g).connect(this.effects);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  mortarWhistle(pan = 0, duration = 1.15) {
    const c = this.ctx;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const bp = c.createBiquadFilter();
    const g = c.createGain();
    const p = c.createStereoPanner();
    osc.type = "sine";
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + duration);
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(850, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + duration);
    bp.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + duration * 0.72);
    g.gain.linearRampToValueAtTime(0.24, t + duration * 0.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    p.pan.value = Math.max(-1, Math.min(1, pan));
    osc.connect(bp).connect(g).connect(p).connect(this.effects);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    // Air rush layer
    this.texture(0, duration, 1200, 0.12, pan, this.effects);
  }

  jetFlyby(pan = 0) {
    const c = this.ctx;
    const t = c.currentTime;
    const dur = 4.4;
    const src = this.track(this.noise, 0, pan, 420, this.environment);
    src.filter.type = "bandpass";
    src.filter.Q.value = 0.75;
    src.filter.frequency.setValueAtTime(1600, t);
    src.filter.frequency.exponentialRampToValueAtTime(260, t + dur);
    src.pan.pan.setValueAtTime(-0.95, t);
    src.pan.pan.linearRampToValueAtTime(0.95, t + dur);
    src.level.gain.setValueAtTime(0.01, t);
    src.level.gain.linearRampToValueAtTime(0.62, t + dur * 0.42);
    src.level.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.source.start(t, 0, dur);
    // Deep turbine rumble
    this.texture(0.3, dur * 0.85, 95, 0.55, 0, this.environment);
  }

  tankCannon(pan: number, distance: number) {
    const gain = 1.25 / (1 + distance / 34);
    this.texture(0, 0.85, 78, 1.55 * gain, pan);
    this.texture(0.005, 0.24, 1100, 0.9 * gain, pan);
    this.texture(0.08, 1.6, 210, 0.5 * gain, pan);
    const buffer = this.recordings.get("exterior");
    if (buffer) this.track(buffer, gain * 0.95, pan, 2200, this.effects, 0.44).source.start(0, 18, 1.94);
  }

  hitFlesh(headshot: boolean) {
    // Crisp meaty impact thump + metallic helmet/bone snap on headshot
    this.texture(0, 0.06, 260, 0.36, 0, this.effects);
    if (headshot) {
      const c = this.ctx;
      const t = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1450, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.08);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g).connect(this.effects);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  shellCasing(surface: Surface) {
    const c = this.ctx;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    const hz = surface === "concrete" ? random(4200, 5600) : random(1800, 2600);
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, t);
    g.gain.setValueAtTime(surface === "concrete" ? 0.025 : 0.008, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(g).connect(this.effects);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  earRing(intensity = 0.7) {
    const c = this.ctx;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.value = 3950;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.055 * limit(intensity), t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 3.3);
  }

  heal() {
    this.texture(0, 0.25, 1300, 0.14, 0, this.effects);
    this.texture(0.35, 0.35, 950, 0.11, 0.1, this.effects);
    this.texture(0.9, 0.22, 1650, 0.12, -0.1, this.effects);
  }

  heartbeat() {
    const c = this.ctx;
    const t = c.currentTime;
    for (const [dt, f, a] of [[0, 58, 0.22], [0.19, 49, 0.14]] as const) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t + dt);
      osc.frequency.exponentialRampToValueAtTime(30, t + dt + 0.12);
      g.gain.setValueAtTime(a, t + dt);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.15);
      osc.connect(g).connect(this.master);
      osc.start(t + dt);
      osc.stop(t + dt + 0.16);
    }
  }

  footstep(surface: Surface, speed: number, pan = 0, distance = 0) {
    const index = surface === "grass" ? 12 : surface === "dirt" ? 6 : 0;
    const stride = (this.lastStep + 1 + Math.floor(Math.random() * 5)) % 6;
    this.lastStep = stride;
    const gain = (0.11 + Math.min(speed, 7) * 0.024) / (1 + distance * 0.7);
    const buffer = this.recordings.get("walk");
    if (buffer) {
      const a = this.track(buffer, gain, pan, 8500 / (1 + distance * 0.08), this.effects, random(0.81, 1.06));
      a.source.start(this.ctx.currentTime, (index + stride) * 0.5, 0.45);
    }
    if (!distance) {
      this.texture(0.024, 0.18, 150, gain * 0.75);
      this.texture(0.055, 0.21, 1230, gain * 0.2, random(-0.28, 0.28));
    }
  }

  crack(pan: number, proximity: number) {
    const power = Math.min(1, Math.max(0, proximity)) * 1.05;
    if (power < 0.02) return;
    this.texture(0, 0.022, 4400, power, pan);
    this.texture(0.012, 0.16, 1550, power * 0.45, pan * 0.6);
  }

  vehicle(pan: number, distance: number) {
    const power = Math.max(0, 1 - distance / 180) * 0.28;
    if (power > 0.01) this.texture(0, 0.44, 92, power, pan, this.environment);
  }

  dress() {
    this.texture(0, 0.31, 920, 0.072, -0.14);
    this.texture(0.08, 0.19, 440, 0.095, 0.17);
  }

  reload() {
    this.dress();
    this.texture(0.28, 0.11, 2120, 0.16, 0.21);
    this.texture(1.05, 0.15, 640, 0.18, -0.19);
    this.texture(1.85, 0.085, 1300, 0.175, 0.22);
    this.texture(1.94, 0.09, 820, 0.18, 0.21);
  }

  radio() {
    this.texture(0, 0.055, 1550, 0.048, -0.16, this.radioBus);
    this.texture(0.04, 0.16, 2600, 0.022, -0.16, this.radioBus);
  }

  explosion(pan: number, distance: number, scale = 1) {
    const gain = (1.15 * scale) / (1 + distance / 24);
    this.texture(0, 1.4, 92, 1.6 * gain, pan);
    this.texture(0.03, 2.7, 195, 0.9 * gain, pan);
    this.texture(0.004, 0.3, 980, 0.72 * gain, pan);
    const buffer = this.recordings.get("exterior");
    if (buffer) this.track(buffer, gain, pan, 3200, this.effects, 0.44).source.start(0, 18, 1.94);
    if (distance < 13 && scale >= 0.9) this.earRing((1 - distance / 13) * 0.8);
  }

  ambientStart() {
    this.stopMission();
    this.trees = this.loop("canopy", 11800);
    this.wind = this.loop("wind", 460);
    this.rotor = this.loop("rotor", 3600, 0.9);
    this.field = this.loop("rotor", 150, 0.57);
    this.nextGust = 0;
    this.roll = 3;
    this.nextDistantFight = 2.5;
    this.paused(false);
  }

  scenery(t: number, z: number, pan: number, pace: number, isForest = false) {
    if (!this.wind || !this.field || !this.trees || t < this.nextGust) return;
    this.nextGust = t + 0.16;
    const now = this.ctx.currentTime;
    const gust = 0.5 + 0.22 * Math.sin(t * 0.61) + 0.28 * Math.sin(t * 0.193 + 4);
    this.hardscape = isForest ? 0 : limit((z + 258) / 128);
    const pass = Math.sin(t * 0.102 - 2);
    tween(this.wind.level.gain, 0.14 + gust * 0.24 + pace * 0.009, now, 0.45);
    tween(this.wind.filter.frequency, 280 + gust * 460 + pace * 24, now, 0.45);
    tween(this.wind.pan.pan, Math.sin(t * 0.17) * 0.47, now, 0.6);
    tween(this.trees.level.gain, (0.2 + gust * 0.13) * (isForest ? 1.1 : 1 - this.hardscape * 0.82), now, 0.9);
    tween(this.trees.pan.pan, -0.34 * pan, now, 0.45);
    tween(this.field.level.gain, 0.045 + 0.08 * this.hardscape + 0.11 * Math.max(0, pass) ** 6, now, 0.5);
    tween(this.field.filter.frequency, 140 + Math.max(0, pass) * 105, now, 0.6);
    tween(this.field.pan.pan, pan * 0.58, now, 0.23);
    tween(this.field.source.playbackRate, 0.5 + 0.05 * Math.cos(t * 0.105), now, 0.3);

    // Distant rolling artillery thunder
    if (t >= this.roll) {
      this.roll = t + random(5.5, 13);
      this.texture(0.1, 2.8, random(75, 135), random(0.18, 0.34), random(-0.85, 0.85), this.environment);
    }
    // Distant background firefight bursts so warzone NEVER goes quiet
    if (t >= this.nextDistantFight) {
      this.nextDistantFight = t + random(2.4, 6.2);
      const dPan = random(-0.9, 0.9);
      const bursts = 2 + Math.floor(Math.random() * 4);
      const buf = this.recordings.get("exterior");
      for (let i = 0; i < bursts; i++) {
        if (buf) {
          const tr = this.track(buf, random(0.06, 0.14), dPan, random(650, 1400), this.environment, random(0.9, 1.05));
          tr.source.start(now + i * random(0.09, 0.14), (8 + (i % 4)) * 2, 1.2);
        }
      }
    }
  }

  rotorSet(v: number, pan = 0) {
    if (!this.rotor) return;
    const t = this.ctx.currentTime;
    tween(this.rotor.level.gain, limit(v) * 0.58, t, 0.17);
    tween(this.rotor.filter.frequency, 350 + 4900 * v, t, 0.2);
    tween(this.rotor.source.playbackRate, 0.82 + 0.11 * v, t, 0.2);
    tween(this.rotor.pan.pan, pan * 0.7, t, 0.18);
  }

  paused(state: boolean) {
    tween(this.room.gain, state ? 0.035 : 1, this.ctx.currentTime, 0.09);
  }

  stopMission() {
    for (const voice of this.active) {
      try { voice.stop(); } catch { /* ignore */ }
    }
    this.active.clear();
    this.activeRadio = null;
    this.trees = this.rotor = this.wind = this.field = undefined;
    this.roll = 3;
    this.nextDistantFight = 2.5;
  }

  ui(kind: "click" | "hover") {
    this.texture(0, kind === "click" ? 0.11 : 0.047, kind === "click" ? 700 : 1200, kind === "click" ? 0.18 : 0.04, 0, this.master);
  }

  private note(frequency: number, gain: number, attack: number, length?: number) {
    const o = this.ctx.createOscillator();
    const t = this.ctx.currentTime;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(gain, t + attack);
    o.frequency.value = frequency;
    o.type = frequency < 100 ? "sine" : "triangle";
    o.connect(amp).connect(this.music);
    o.start();
    if (length) {
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.stop(t + length);
    }
    this.voices.push(o);
  }

  playMusic(_scene: "menu") {
    if (this.voices.length) return;
    for (const f of [55, 55.18, 82.4, 110, 164.81, 220.3]) this.note(f, f < 82 ? 0.06 : 0.015, 2 + f / 40);
  }

  stopMusic() {
    this.voices.forEach((voice) => {
      try { voice.stop(); voice.disconnect(); } catch { /* ignore */ }
    });
    this.voices.length = 0;
  }

  sting(victory: boolean) {
    this.stopMusic();
    for (const f of victory ? [73.42, 110, 146.8, 220.1] : [55, 65.41, 110.1]) this.note(f, 0.07, 0.8, 5);
  }
}

export type SoundEngine = Pick<Mixer, keyof Mixer>;
let current: SoundEngine | undefined;
export function hasSound() { return current !== undefined; }
export function getSound(): SoundEngine {
  if (!current) {
    try {
      current = new Mixer();
    } catch {
      const skip = () => {};
      current = {
        ready: Promise.resolve(), resume: skip, setMix: skip, shot: skip, footstep: skip, dress: skip,
        crack: skip, vehicle: skip, reload: skip, radio: skip, radioVoice: skip, explosion: skip,
        rpgFire: skip, mortarWhistle: skip, jetFlyby: skip, tankCannon: skip, hitFlesh: skip,
        shellCasing: skip, earRing: skip, heal: skip, heartbeat: skip, ambientStart: skip,
        scenery: skip, rotorSet: skip, paused: skip, stopMission: skip, ui: skip, playMusic: skip,
        stopMusic: skip, sting: skip,
      };
    }
  }
  return current;
}
