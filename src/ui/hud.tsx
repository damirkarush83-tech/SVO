import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Clock, Crosshair, Footprints, HeartPulse, Keyboard, LogOut, Map, Play, RotateCcw, Settings2, ShieldAlert, Skull, Target, Users } from "lucide-react";
import { Commands, Controls, Emblem, Modal, SettingsPanel, SystemTools } from "./common";
import { MISSION_META, fmtTime, kitNames, type HitKind, type HudState, type MissionResult } from "../game/types";
import type { ScreenProps } from "./GameScreen";

export interface Feedback {
  paused?: boolean;
  result?: MissionResult;
  subtitle?: { speaker?: string; text: string };
  notice?: string;
  title?: { text: string; sub: string };
  black?: boolean;
  hurt?: number;
  hit?: { kind: HitKind; at: number };
  newTask?: boolean;
}

type Props = ScreenProps & {
  hud: HudState;
  fx: Feedback;
  registerMap: (node: HTMLCanvasElement | null) => void;
  onResume: () => void;
};

const points = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
function Compass({ heading, bearing }: Pick<HudState, "heading" | "bearing">) {
  const step = Math.floor(heading / 5) * 5;
  const relative = bearing === null ? 0 : (bearing - heading + 540) % 360 - 180;
  return (
    <div className="compass">
      <div className="ruler">
        {Array.from({ length: 33 }, (_, i) => {
          const d = step - 80 + 5 * i;
          const n = (d + 360) % 360;
          return <i key={d} style={{ left: `${50 + (d - heading) / 1.5}%`, height: n % 15 === 0 ? 8 : 4 }}>
            {n % 45 === 0 && <b>{points[n / 45]}</b>}
          </i>;
        })}
      </div>
      {bearing !== null && <span className="compass-point" style={{ left: `${50 + Math.max(-49, Math.min(49, relative / 1.5))}%` }} />}
      <div className="degrees">{String(Math.round(heading) % 360).padStart(3, "0")}°</div>
    </div>
  );
}

function Reticle({ hud, hit }: { hud: HudState; hit?: Feedback["hit"] }) {
  const gap = Math.round(hud.spreadPx);
  return (
    <>
      {hud.adsScope === "pgo" && (
        <div className="pgo-scope" aria-hidden="true">
          <svg viewBox="0 0 600 600" className="pgo-svg">
            <circle cx="300" cy="300" r="245" fill="none" stroke="rgba(10,12,10,0.95)" strokeWidth="260" />
            <circle cx="300" cy="300" r="236" fill="none" stroke="#182018" strokeWidth="6" />
            <line x1="80" y1="300" x2="275" y2="300" stroke="#121412" strokeWidth="2.2" />
            <line x1="325" y1="300" x2="520" y2="300" stroke="#121412" strokeWidth="2.2" />
            <line x1="300" y1="325" x2="300" y2="480" stroke="#121412" strokeWidth="2.2" />
            {/* PGO-7V illuminated range chevrons */}
            <path d="M292 308 L300 298 L308 308" fill="none" stroke="#ff5e3a" strokeWidth="2.4" />
            <path d="M293 336 L300 328 L307 336" fill="none" stroke="#121412" strokeWidth="2" />
            <path d="M293 368 L300 360 L307 368" fill="none" stroke="#121412" strokeWidth="2" />
            <path d="M293 402 L300 394 L307 402" fill="none" stroke="#121412" strokeWidth="2" />
            <text x="316" y="304" fill="#ff5e3a" fontSize="14" fontWeight="700">2</text>
            <text x="316" y="336" fill="#121412" fontSize="13">3</text>
            <text x="316" y="368" fill="#121412" fontSize="13">4</text>
            <text x="316" y="402" fill="#121412" fontSize="13">5</text>
            {/* Stadia curve */}
            <path d="M120 390 Q175 340 230 330" fill="none" stroke="#121412" strokeWidth="1.8" />
            <line x1="120" y1="398" x2="230" y2="398" stroke="#121412" strokeWidth="1.8" />
            <text x="122" y="416" fill="#121412" fontSize="11">2.7м</text>
          </svg>
        </div>
      )}
      {!hud.ads && (
        <div className="reticle" aria-hidden="true">
          <i style={{ transform: `translate(-50%, -${gap + 8}px)` }} className="v" />
          <i style={{ transform: `translate(-50%, ${gap}px)` }} className="v" />
          <i style={{ transform: `translate(-${gap + 8}px, -50%)` }} className="h" />
          <i style={{ transform: `translate(${gap}px, -50%)` }} className="h" />
          <b className="dot" />
        </div>
      )}
      {hit && (
        <div key={hit.at} className={`hitmarker ${hit.kind === "kill" || hit.kind === "head" ? "lethal" : ""}`} aria-hidden="true">
          <i className="a" /><i className="b" /><i className="c" /><i className="d" />
        </div>
      )}
    </>
  );
}

function FieldMap({ hud, registerMap }: Pick<Props, "hud" | "registerMap">) {
  const title = hud.mission === "forest" ? "Схема лесопосадки" : "Схема аэродрома";
  return (
    <section className="field-map">
      <figure>
        <canvas width={860} height={860} ref={registerMap} aria-label={title} />
        <figcaption><span>Вы</span><span>Отряд</span><span>Задача</span><span>Техника / Враг</span></figcaption>
      </figure>
      <aside>
        <div className="caption operation"><i className="slashes" />{hud.phase}</div>
        <h2>{hud.objectiveTitle}</h2>
        <p>{hud.objectiveDesc}</p>
        {hud.objectiveProgress && <strong>{hud.objectiveProgress}</strong>}
        <div className="flex items-center gap-3 mt-8 mb-3"><Users size={17} /> Отделение</div>
        {hud.squad.map(member => (
          <div className="member" key={member.id}>
            <b>{member.name}</b><span>{member.state === "down" ? "Ранен" : member.role}</span>
            <i><b style={{ width: `${member.health}%` }} /></i>
          </div>
        ))}
        <div className="map-tip"><kbd>M</kbd> Закрыть карту</div>
      </aside>
    </section>
  );
}

function Pause({ hud, onResume, onRestart, onExit, settings, onSettings }: Props) {
  const [panel, setPanel] = useState<string | null>(null);
  const close = () => setPanel(null);
  const meta = MISSION_META[hud.mission];
  useEffect(() => {
    if (panel) return;
    function press(e: KeyboardEvent) {
      if (e.code === "Escape" && !e.repeat && !e.defaultPrevented) onResume();
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [onResume, panel]);
  const options = [
    { label: "Продолжить", icon: Play, run: onResume },
    { label: "Настройки", icon: Settings2, run: () => setPanel("Настройки") },
    { label: "Управление", icon: Keyboard, run: () => setPanel("Управление") },
    { label: "Начать заново", icon: RotateCcw, run: () => setPanel("Начать заново") },
    { label: "Выйти в меню", icon: LogOut, run: () => setPanel("Выйти в меню") },
  ];
  return (
    <section className="interruption">
      <header className="flex items-center justify-between">
        <div className="brand"><Emblem /><span>{meta.title}</span></div>
        <SystemTools value={settings} onChange={onSettings} />
      </header>
      <div className="caption operation"><i className="slashes" />Пауза</div>
      <h2>{hud.objectiveTitle}</h2>
      <p>{hud.objectiveDesc}</p>
      <Commands ariaLabel="Пауза" entries={options} enabled={!panel} />
      {panel && <Modal title={panel} onClose={close}>
        {panel === "Настройки" ? <SettingsPanel value={settings} onChange={onSettings} inGame /> :
          panel === "Управление" ? <Controls /> : <>
            <p>Текущий прогресс операции будет потерян.</p>
            <div className="mt-7 flex gap-3">
              <button className="action primary" onClick={panel === "Начать заново" ? onRestart : onExit}>{panel}</button>
              <button className="action" onClick={close}>Отмена</button>
            </div>
          </>}
      </Modal>}
    </section>
  );
}

function Debrief({ result, onExit, onRestart }: ScreenProps & { result: MissionResult }) {
  const accuracy = result.shots > 0 ? Math.min(100, Math.round((result.hits / result.shots) * 100)) : 0;
  return (
    <section className="interruption">
      <div className="caption operation"><i className="slashes" />Итоги операции · {MISSION_META[result.mission].title}</div>
      <h2>{result.victory ? "Задание выполнено" : "Операция прервана"}</h2>
      <p>{result.reason}</p>
      <div className="report">
        <div><Clock size={17} />Время операции <b>{fmtTime(result.time)}</b></div>
        <div><Skull size={17} />Ликвидировано целей <b>{result.kills} ({result.headshots} в голову)</b></div>
        <div><Target size={17} />Уничтожено техники <b>{result.vehiclesDestroyed}</b></div>
        <div><Crosshair size={17} />Точность стрельбы <b>{accuracy}% ({result.hits}/{result.shots})</b></div>
        <div><Users size={17} />В строю <b>{result.squadAlive} / {result.squadTotal}</b></div>
      </div>
      <Commands ariaLabel="Итоги операции" enabled entries={[
        { label: "Повторить операцию", icon: RotateCcw, run: onRestart },
        { label: "В меню", icon: LogOut, run: onExit },
      ]} />
    </section>
  );
}

function Readout({ hud: h, expanded }: { hud: HudState; expanded: boolean }) {
  const item = h.equipment;
  return (
    <div className={`readout ${h.adsScope === "pgo" ? "focused" : ""}`}>
      <div className="task" key={h.objectiveTitle}>
        <div className="caption operation"><i className="slashes" />{h.phase}</div>
        <div className="task-name">{h.objectiveTitle}</div>
        {h.holdRemaining >= 0 ? <div className="timer">{fmtTime(Math.ceil(h.holdRemaining))}</div> :
          <span className="task-range">{h.distance > 0 && `${h.distance} м`}</span>}
        {expanded && <p>{h.objectiveDesc}</p>}
        <div className="kill-strip">
          <span><Skull size={13} />{h.kills}</span>
          <span><ShieldAlert size={13} />{h.vehiclesDestroyed}</span>
          <span><Users size={13} />{h.enemiesActive}</span>
        </div>
      </div>
      <Compass heading={h.heading} bearing={h.bearing} />
      {h.incomingAlert && (
        <div className="incoming-banner"><AlertTriangle size={18} />{h.incomingAlert}</div>
      )}
      <div className="condition">
        <div className="map-tip"><Map size={16} /> Карта <kbd>M</kbd></div>
        <div><Activity size={16} /><i><b style={{ width: `${h.health}%` }} /></i><span>{h.health}</span></div>
        {(h.stamina < 99 || h.stance === "crouch") && (
          <div><Footprints size={16} /><i><b style={{ width: `${h.stamina}%` }} /></i>{h.stance === "crouch" && "Присед"}</div>
        )}
        {h.healing > 0 && (
          <div className="heal-bar"><HeartPulse size={16} /><i><b style={{ width: `${h.healing * 100}%` }} /></i>Перевязка</div>
        )}
      </div>
      <div className="equipment" key={item}>
        <div className="slots">
          <span className={item === "primary" ? "active" : ""}>1 АК</span>
          <span className={item === "sidearm" ? "active" : ""}>2 Пист.</span>
          <span className={item === "rpg" ? "active" : ""}>3 РПГ ({h.rpgAmmo + h.rpgReserve})</span>
          <span className={item === "grenade" ? "active" : ""}>4 Ф-1 ({h.grenades})</span>
          <span className="med">Q +{h.medkits}</span>
        </div>
        <div>
          <span>{kitNames[item]}</span>
          {item === "grenade" ? <b>{h.grenades}</b> : <><b>{h.ammo}</b><small>/ {h.reserve}</small></>}
        </div>
        {h.reload > 0 ? <div className="progress-line"><i style={{ width: `${h.reload * 100}%` }} /></div> : item === "primary" &&
          <div className="mode"><span>{h.fireMode === "auto" ? "Авто" : "Одиночный"}</span><i />Гранаты {h.grenades}</div>}
      </div>
    </div>
  );
}

export function Hud(props: Props) {
  const { hud, fx, settings } = props;
  const map = hud.mapOpen && !fx.paused && !fx.result;
  return (
    <div className="overlay">
      {hud.cine ? (
        <div className="cinema">
          <span className="skip"><kbd>Пробел</kbd> Пропустить</span>
          {fx.title && <div className="movie-title">
            <div className="caption operation"><i className="slashes" />{fx.title.text}</div>
            {fx.title.sub}
          </div>}
        </div>
      ) : !fx.paused && !fx.result && !map && <>
        <div className="edge-shade" />
        {hud.suppression > 0.08 && (
          <div className="suppression-vignette" style={{ opacity: Math.min(0.75, hud.suppression * 0.85) }} />
        )}
        {hud.visible && <Reticle hud={hud} hit={fx.hit} />}
        {hud.visible && <Readout hud={hud} expanded={!!fx.newTask} />}
        {!hud.locked && <div className="grab">Щёлкните, чтобы взять управление</div>}
        {fx.hurt && <div key={fx.hurt} className="damage" />}
        {hud.lowHealth && <div className="damage critical" />}
      </>}
      {!fx.paused && !fx.result && !map && <div className={`radio ${hud.cine ? "on-film" : ""}`}>
        {hud.prompt && <span>{hud.prompt}</span>}
        {fx.notice && <span key={fx.notice}>{fx.notice}</span>}
        {fx.subtitle && settings.subtitles && <p key={fx.subtitle.text}>
          {fx.subtitle.speaker && <b>{fx.subtitle.speaker}</b>}{fx.subtitle.text}
        </p>}
      </div>}
      <div className="cut" style={{ opacity: fx.black ? 1 : 0 }} />
      {map && <FieldMap hud={hud} registerMap={props.registerMap} />}
      {fx.paused && !fx.result && <Pause {...props} />}
      {fx.result && <Debrief {...props} result={fx.result} />}
    </div>
  );
}
