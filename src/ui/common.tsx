import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check, ChevronsRight, Maximize, Minimize, Play, RotateCcw, TreePine, Volume2, VolumeX, X,
  type LucideIcon,
} from "lucide-react";
import { DEFAULT_SETTINGS, MISSION_META, QUALITY, type GameSettings, type MissionId, type Quality } from "../game/types";
import { getSound, hasSound } from "../game/audio";
import runway from "../assets/hero.jpg";

export function Emblem() {
  return (
    <svg viewBox="0 0 96 48" fill="currentColor" className="emblem" aria-hidden="true">
      <path d="M3 13h23l3 6H10zm10 9h17l3 6H20zm10 9h12l4 6h-8zM93 13H70l-3 6h19zm-10 9H66l-3 6h13zm-10 9H61l-4 6h8z" />
      <path d="M28 18A20 20 0 0 1 43 2c-5.5 4.6-7 10-7.6 14.5-2.5-.8-5.3-.5-7.4 1.5ZM68 18A20 20 0 0 0 53 2c5.5 4.6 7 10 7.6 14.5 2.5-.8 5.3-.5 7.4 1.5ZM38 17c.7-7.6 5.5-14.8 10-16 4.5 1.2 9.3 8.4 10 16-6-2.4-14-2.4-20 0Z" />
      <path d="M30 20l12 17M66 20 54 37M40 19l5 15M56 19l-5 15" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="m48 31 6 9-6 7-6-7z" />
    </svg>
  );
}

type ValueProps = { value: GameSettings; onChange: (s: GameSettings) => void };

export function SystemTools({ value, onChange }: ValueProps) {
  const [expanded, setExpanded] = useState(Boolean(document.fullscreenElement));
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    const update = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  useEffect(() => {
    if (!problem) return;
    const id = setTimeout(() => setProblem(false), 3500);
    return () => clearTimeout(id);
  }, [problem]);

  const silent = value.muted || value.volume === 0;
  const audioTitle = silent ? "Включить звук" : "Выключить звук";
  const displayTitle = expanded ? "Выйти из полноэкранного режима" : "На весь экран";
  async function expand() {
    try {
      if (expanded) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setProblem(true); }
  }

  return (
    <div className="system-tools">
      <button type="button" title={audioTitle} aria-label={audioTitle} aria-pressed={!silent}
        onClick={() => onChange({ ...value, muted: !silent, volume: value.volume || DEFAULT_SETTINGS.volume })}>
        {silent ? <VolumeX /> : <Volume2 />}
      </button>
      <span />
      <button type="button" title={displayTitle} aria-label={displayTitle} aria-pressed={expanded} onClick={expand}>
        {expanded ? <Minimize /> : <Maximize />}
      </button>
      {problem && <p role="status">Браузер не разрешил полный экран. Нажмите F11.</p>}
    </div>
  );
}

interface Command { label: string; icon: LucideIcon; run: () => void }

export function Commands({ entries, enabled, ariaLabel }: { entries: Command[]; enabled: boolean; ariaLabel: string }) {
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!enabled) return;
    function key(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      const inside = list.current?.contains(document.activeElement);
      if (e.key === "Enter" && !e.repeat && (inside || document.activeElement === document.body)) {
        e.preventDefault();
        list.current?.querySelectorAll("button")[selected].click();
      } else if (e.code === "ArrowUp" || e.code === "ArrowDown") {
        e.preventDefault();
        const next = (selected + (e.code === "ArrowUp" ? -1 : 1) + entries.length) % entries.length;
        list.current?.querySelectorAll("button")[next].focus();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [enabled, selected, entries.length]);

  function choose(i: number) {
    if (i !== selected && hasSound()) getSound().ui("hover");
    setSelected(i);
  }
  return (
    <nav ref={list} className="commands" aria-label={ariaLabel}>
      {entries.map(({ icon: Icon, run, label }, i) => (
        <button type="button" key={label} className={selected === i ? "selected" : ""}
          onMouseEnter={() => choose(i)} onFocus={() => choose(i)}
          onClick={() => { if (hasSound()) getSound().ui("click"); run(); }}>
          <Icon aria-hidden="true" className="entry-icon" fill={Icon === Play ? "currentColor" : "none"} />
          {label}
          <ChevronsRight className="confirm" aria-hidden="true" />
        </button>
      ))}
    </nav>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = panel.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={panel} aria-label={title} className="panel" onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === panel.current) onClose(); }}>
      <section>
        <header className="panel-heading">
          <h2><i className="slashes" />{title}</h2>
          <button type="button" className="close-panel" onClick={onClose} aria-label="Закрыть"><kbd>Esc</kbd><X size={21} /></button>
        </header>
        <div className="panel-body">{children}</div>
      </section>
    </dialog>
  );
}

function Slider({ label, current, set, min = 0, max = 1, step = 0.01, format = `${Math.round(current * 100)}%` }: {
  label: string; current: number; set: (n: number) => void; min?: number; max?: number; step?: number; format?: string;
}) {
  const ratio = (current - min) / (max - min) * 100;
  return (
    <label className="preference">
      <span>{label}</span>
      <span className="flex items-center gap-5">
        <input type="range" aria-label={label} value={current} min={min} max={max} step={step}
          style={{ background: `linear-gradient(to right, var(--amber) ${ratio}%, #424849 ${ratio}%)` }}
          onChange={e => set(Number(e.target.value))} />
        <output>{format}</output>
      </span>
    </label>
  );
}

function Switch({ label, state, onChange }: { label: string; state: boolean; onChange: () => void }) {
  return (
    <button type="button" className="preference" role="switch" aria-checked={state} onClick={onChange}>
      <span>{label}</span>
      <span className="flex items-center justify-end gap-3 text-xs text-zinc-400" aria-hidden="true">
        {state ? "Вкл." : "Выкл."}<i className="switch-track" />
      </span>
    </button>
  );
}

export function SettingsPanel({ value: s, onChange, inGame }: ValueProps & { inGame?: boolean }) {
  const [tab, setTab] = useState("Экран");
  const update = (changes: Partial<GameSettings>) => onChange({ ...s, ...changes });
  return (
    <div className="preferences">
      <nav className="settings-tabs" aria-label="Категории настроек">
        {["Экран", "Звук", "Мышь", "Интерфейс"].map(name => (
          <button type="button" key={name} onClick={() => setTab(name)} aria-pressed={tab === name}>{name}</button>
        ))}
      </nav>
      <div key={tab} className="tab-content">
        {tab === "Экран" && <>
          <div className="quality-options">
            <h3>Качество графики</h3>
            <div className="flex gap-2">
              {(Object.keys(QUALITY) as Quality[]).map(quality => (
                <button key={quality} type="button" onClick={() => update({ quality })} aria-pressed={quality === s.quality}>
                  {QUALITY[quality].label}
                </button>
              ))}
            </div>
            <p>{QUALITY[s.quality].hint}. {inGame && "Изменится после перезапуска операции."}</p>
          </div>
          <Slider label="Угол обзора" current={s.fov} set={fov => update({ fov })} min={70} max={100} step={1} format={`${s.fov}\u00b0`} />
        </>}
        {tab === "Звук" && <>
          <Slider label="Общая громкость" current={s.volume} set={volume => update({ volume, muted: false })} />
          <Slider label="Эффекты" current={s.effects} set={effects => update({ effects })} />
          <Slider label="Окружение" current={s.environment} set={environment => update({ environment })} />
          <Slider label="Музыка меню" current={s.music} set={music => update({ music })} />
          <Switch label="Звук" state={!s.muted} onChange={() => update({ muted: !s.muted })} />
        </>}
        {tab === "Мышь" && <>
          <Slider label="Чувствительность" current={s.sensitivity} set={sensitivity => update({ sensitivity })}
            min={0.3} max={2.5} step={0.05} format={s.sensitivity.toFixed(2)} />
          <Switch label="Инверсия по вертикали" state={s.invertY} onChange={() => update({ invertY: !s.invertY })} />
        </>}
        {tab === "Интерфейс" && <>
          <Switch label="Игровой интерфейс" state={s.hud} onChange={() => update({ hud: !s.hud })} />
          <Switch label="Субтитры радиообмена" state={s.subtitles} onChange={() => update({ subtitles: !s.subtitles })} />
          <p className="my-5 text-sm text-zinc-400">В игре клавиша H показывает или скрывает интерфейс. Карта доступна по клавише M.</p>
        </>}
      </div>
      <div className="prefs-footer">
        <button type="button" onClick={() => onChange({ ...DEFAULT_SETTINGS })}><RotateCcw size={15} />По умолчанию</button>
        <span><Check size={16} />Автосохранение</span>
      </div>
    </div>
  );
}

const bindings = [
  ["W A S D", "Движение"], ["Мышь", "Обзор"], ["Shift", "Бег"], ["C / Ctrl", "Приседание"],
  ["Пробел", "Прыжок"], ["F", "Боеприпасы / ящик"], ["M / Tab", "Карта и отряд"], ["H", "Интерфейс"],
  ["1", "АК-74М (коллиматор)"], ["2", "Пистолет"], ["3", "РПГ-7В (ПГО-7)"], ["4 / G", "Граната Ф-1"],
  ["Q", "Аптечка / перевязка"], ["ЛКМ / ПКМ", "Огонь / Прицел"], ["R / B", "Перезарядка / Режим"], ["Esc", "Пауза"],
];

export function Controls() {
  return (
    <div className="controls">
      {["Персонаж", "Вооружение"].map((group, i) => (
        <div key={group}>
          <h3>{group}</h3>
          {bindings.slice(i * 8, (i + 1) * 8).map(([key, action]) => (
            <div className="binding" key={action}><span>{action}</span><kbd>{key}</kbd></div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function BriefingContent({ onStart }: { onStart: (mission?: MissionId) => void }) {
  return (
    <div className="dossier">
      <img src={runway} alt="Отряд на лётном поле" />
      <h3>{MISSION_META.airfield.title} — {MISSION_META.airfield.subtitle}</h3>
      <p>{MISSION_META.airfield.desc}</p>
      <div className="mt-4 mb-6 flex items-center justify-between gap-4 border-b border-white/10 pb-5">
        <span className="note">{MISSION_META.airfield.date}</span>
        <button type="button" className="action primary" onClick={() => onStart("airfield")}><Play fill="currentColor" size={16} />Аэродром</button>
      </div>
      <h3>{MISSION_META.forest.title} — {MISSION_META.forest.subtitle}</h3>
      <p>{MISSION_META.forest.desc}</p>
      <div className="mt-4 flex items-center justify-between gap-4">
        <span className="note">{MISSION_META.forest.date}</span>
        <button type="button" className="action" onClick={() => onStart("forest")}><TreePine size={16} />Лесопосадка</button>
      </div>
    </div>
  );
}

export function AboutContent() {
  return (
    <div className="dossier credits">
      <h3>Гостомель / Лесопосадка</h3>
      <p>Одиночный тактический симулятор от первого лица с двумя отдельными театрами боевых действий: аэродром Гостомель и укреплённая лесопосадка в полях. План местности, персонажи и ход операции являются художественной интерпретацией.</p>
      <p>Сборка D, версия 2.1.0. Управление с клавиатуры и мыши. Без аркадного прицела — наведение через реальные прицельные приспособления и оптику ПГО-7В.</p>
      <h3>3D-модели и лицензии</h3>
      <p>Автомат AK-47/AK-74M и пистолет: <a href="https://github.com/FelipeWASD83/ak47-3d" target="_blank" rel="noreferrer">FelipeWASD83</a> (MIT License).</p>
      <p>Основной боевой танк (Simple Tank): <b>Haider Al_Asady</b> (Sketchfab, CC-BY-4.0), текстуры оптимизированы для WebGL.</p>
      <p>Бронеавтомобиль (Low poly Humvee): <b>SIpriv (S1Priv)</b> (Sketchfab, CC-BY-4.0).</p>
      <p>Боец (Army Man, скелетная модель): <b>Darksider Crood</b> (Sketchfab, CC-BY-4.0).</p>
      <p>Ангар (j type hanger): <b>ElectricLeo</b> (Sketchfab, CC-BY-4.0).</p>
      <p>Вертолёт Ми-17: <b>42manako</b> (Sketchfab, CC-BY-4.0), через <a href="https://github.com/Martin8O/Website" target="_blank" rel="noreferrer">Martin8O/Website</a>.</p>
      <p>Штурмовик Aero L-159A ALCA: <b>Yo Boy</b> (Sketchfab, CC-BY-4.0), через <a href="https://github.com/Martin8O/Website" target="_blank" rel="noreferrer">Martin8O/Website</a>.</p>
      <h3>Материалы и звук</h3>
      <p>Панорама Belfast Sunset (Pure Sky) и текстуры: Poly Haven, CC0.</p>
      <p>Звуки: Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney, Spring Spring, isaiah658, syncopika, pauliuw, aquinn (OpenGameArt, CC0). Шаги: congusbongus (CC BY 3.0).</p>
      <p>Русская радиосвязь: синтезирована локально для операции.</p>
    </div>
  );
}
