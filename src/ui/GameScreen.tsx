import { useCallback, useEffect, useRef, useState } from "react";
import { Game } from "../game/engine";
import { MISSION_META, type GameEvent, type GameSettings, type HudState, type MissionId } from "../game/types";
import { Hud, type Feedback } from "./hud";
import { Emblem } from "./common";
import runway from "../assets/hero.jpg";
import "./game.css";

export interface ScreenProps {
  settings: GameSettings;
  onSettings: (s: GameSettings) => void;
  onExit: () => void;
  onRestart: () => void;
  mission?: MissionId;
}

type Progress = { progress: number; text: string };

function Loading({ status, mission, onExit }: { status: Progress; mission: MissionId; onExit: () => void }) {
  const meta = MISSION_META[mission];
  return (
    <section className="loading">
      <img src={runway} alt="" className={mission === "forest" ? "hue-rotate-15 saturate-75 brightness-75" : ""} />
      <div className="flex items-center justify-between">
        <div className="brand"><Emblem /><span>{meta.operation}</span></div>
        <button type="button" className="close-panel" onClick={onExit}><kbd>Esc</kbd>В меню</button>
      </div>
      <div className="relative">
        <div className="caption operation"><i className="slashes" />{meta.subtitle}</div>
        <h1 className="wordmark">{meta.title}</h1>
        <div className="load-info" role="status"><span>{status.text}</span>{status.progress}%</div>
        <div className="progress-line"><i style={{ width: `${status.progress}%` }} /></div>
      </div>
    </section>
  );
}

export function GameScreen(props: ScreenProps) {
  const mission: MissionId = props.mission ?? "airfield";
  const mount = useRef<HTMLDivElement>(null);
  const controller = useRef<Game | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [hud, setHud] = useState<HudState | null>(null);
  const [fx, setFx] = useState<Feedback>({});
  const [loading, setLoading] = useState<Progress | null>({ progress: 2, text: "Запуск графического движка" });
  const [error, setError] = useState(false);

  useEffect(() => {
    let disposed = false;
    let game: Game | undefined;
    const timers = new Map<keyof Feedback, number>();
    function briefly(key: keyof Feedback, duration: number, value: Feedback[keyof Feedback]) {
      window.clearTimeout(timers.get(key));
      setFx(f => ({ ...f, [key]: value }));
      timers.set(key, window.setTimeout(() => setFx(f => ({ ...f, [key]: undefined })), duration * 1000));
    }
    function event(e: GameEvent) {
      if (disposed) return;
      switch (e.type) {
        case "load": setLoading(e); break;
        case "ready": setLoading(null); break;
        case "title": briefly("title", e.dur, e); break;
        case "subtitle": briefly("subtitle", e.dur, e); break;
        case "notice": briefly("notice", 2.1, e.text); break;
        case "hurt": briefly("hurt", .72, performance.now()); break;
        case "hit": briefly("hit", e.kind === "kill" ? .28 : .18, { kind: e.kind, at: performance.now() }); break;
        case "objective": briefly("newTask", 5, true); break;
        case "fade": setFx(f => ({ ...f, black: Boolean(e.to) })); break;
        case "pause":
          game?.setPaused(true);
          setFx(f => ({ ...f, paused: true }));
          break;
        case "toggleHud": {
          const { onSettings, settings } = latest.current;
          onSettings({ ...settings, hud: !settings.hud });
          break;
        }
        case "end": setFx({ result: e.result }); break;
      }
    }

    const frame = requestAnimationFrame(async () => {
      if (!mount.current || disposed) return;
      try {
        game = new Game(mount.current, latest.current.settings, {
          onHud: state => { if (!disposed) setHud(state); }, onEvent: event,
        }, mission);
        controller.current = game;
        if (import.meta.env.DEV) Object.assign(window, { __hostomel: game });
        await game.init();
      } catch (err) {
        if (!disposed) {
          console.error(err);
          game?.dispose();
          setError(true);
        }
      }
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      if (import.meta.env.DEV) Reflect.deleteProperty(window, "__hostomel");
      timers.forEach(id => clearTimeout(id));
      controller.current = null;
      game?.dispose();
    };
  }, [mission]);

  useEffect(() => { controller.current?.applyLiveSettings(props.settings); }, [props.settings]);
  useEffect(() => {
    if (!loading) return;
    const cancel = (e: KeyboardEvent) => { if (e.code === "Escape") props.onExit(); };
    document.addEventListener("keydown", cancel);
    return () => document.removeEventListener("keydown", cancel);
  }, [loading, props.onExit]);

  const registerMap = useCallback((node: HTMLCanvasElement | null) => controller.current?.setMinimap(node), []);
  const resume = useCallback(() => {
    setFx(f => ({ ...f, paused: false }));
    controller.current?.setPaused(false);
    controller.current?.requestLock();
  }, []);

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black">
      <div className="absolute inset-0" ref={mount} />
      {!loading && hud && <Hud {...props} fx={fx} hud={hud} onResume={resume} registerMap={registerMap} />}
      {loading && !error && <Loading status={loading} mission={mission} onExit={props.onExit} />}
      {error && (
        <div className="interruption">
          <div className="caption operation"><i className="slashes" />Ошибка запуска</div>
          <h2>Не удалось открыть 3D-сцену</h2>
          <p>Проверьте, включено ли аппаратное ускорение и доступен ли WebGL 2. Попробуйте другой профиль графики.</p>
          <div className="flex gap-3 mt-7">
            <button className="action primary" onClick={props.onRestart}>Повторить</button>
            <button className="action" onClick={props.onExit}>В меню</button>
          </div>
        </div>
      )}
    </div>
  );
}
