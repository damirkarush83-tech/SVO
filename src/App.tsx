import { useCallback, useEffect, useRef, useState } from "react";
import { getSound, hasSound } from "./game/audio";
import { DEFAULT_SETTINGS, QUALITY, type GameSettings, type MissionId } from "./game/types";
import { Menu } from "./ui/Menu";
import { GameScreen } from "./ui/GameScreen";

const STORAGE = "hostomel.settings.v1";

function savedSettings(): GameSettings {
  const s = { ...DEFAULT_SETTINGS };
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE) || "{}") ?? {};
    if (Object.prototype.hasOwnProperty.call(QUALITY, data.quality)) s.quality = data.quality;
    for (const name of ["volume", "environment", "effects", "music", "sensitivity", "fov"] as const) {
      const [low, high] = name === "fov" ? [70, 100] : name === "sensitivity" ? [0.3, 2.5] : [0, 1];
      if (Number.isFinite(data[name])) s[name] = Math.min(high, Math.max(low, data[name]));
    }
    for (const name of ["muted", "invertY", "hud", "subtitles"] as const) {
      if (typeof data[name] === "boolean") s[name] = data[name];
    }
  } catch { /* Private browsing can disable storage. */ }
  return s;
}

export default function App() {
  const [settings, setSettings] = useState(savedSettings);
  const [mission, setMission] = useState(0);
  const [scenario, setScenario] = useState<MissionId>("airfield");
  const saved = useRef(settings);
  saved.current = settings;
  const playing = mission !== 0;

  useEffect(() => {
    if (playing) return;
    const enableSound = () => {
      const sound = getSound();
      sound.setMix(saved.current);
      sound.resume();
      sound.playMusic("menu");
    };
    if (hasSound()) enableSound();
    window.addEventListener("pointerdown", enableSound, { once: true });
    window.addEventListener("keydown", enableSound, { once: true });
    return () => {
      window.removeEventListener("pointerdown", enableSound);
      window.removeEventListener("keydown", enableSound);
    };
  }, [playing]);

  const change = useCallback((next: GameSettings) => {
    saved.current = next;
    setSettings(next);
    try { localStorage.setItem(STORAGE, JSON.stringify(next)); } catch { /* Session only. */ }
    if (hasSound()) getSound().setMix(next);
  }, []);
  const start = useCallback((choice?: MissionId) => {
    setScenario(choice === "forest" ? "forest" : "airfield");
    const sound = getSound();
    sound.resume();
    sound.setMix(saved.current);
    sound.stopMusic();
    setMission(n => n + 1);
  }, []);
  const exit = useCallback(() => setMission(0), []);

  return playing ? (
    <GameScreen key={mission} settings={settings} onSettings={change} mission={scenario} onRestart={() => start(scenario)} onExit={exit} />
  ) : (
    <Menu settings={settings} onSettings={change} onStart={start} />
  );
}