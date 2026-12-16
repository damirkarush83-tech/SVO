import { useState } from "react";
import { ArrowDown, ArrowUp, CornerDownLeft, FileText, Info, Keyboard, Play, Settings2, TreePine } from "lucide-react";
import arrival from "../assets/arrival.jpg";
import type { GameSettings, MissionId } from "../game/types";
import { AboutContent, BriefingContent, Commands, Controls, Emblem, Modal, SettingsPanel, SystemTools } from "./common";

type Panel = "Брифинг" | "Настройки" | "Управление" | "Об игре";

interface MenuProps {
  settings: GameSettings;
  onSettings: (s: GameSettings) => void;
  onStart: (mission?: MissionId) => void;
}

function Atmosphere() {
  return (
    <div className="landscape" aria-hidden="true">
      <img src={arrival} alt="" draggable={false} fetchPriority="high" />
      <div className="sunlight" />
      <div className="falloff" />
      <div className="dust">
        {Array.from({ length: 36 }, (_, i) => (
          <i key={i} style={{
            left: `${(i * 37.4) % 100}%`, top: `${35 + (i * 21.6) % 70}%`,
            animationDuration: `${14 + (i % 10)}s`, animationDelay: `${-(i * 3.72) % 21}s`,
          }} />
        ))}
      </div>
    </div>
  );
}

export function Menu({ settings, onSettings, onStart }: MenuProps) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);
  const items = [
    { label: "Начать операцию", icon: Play, run: () => onStart("airfield") },
    { label: "Лесопосадка", icon: TreePine, run: () => onStart("forest") },
    { label: "Брифинг", icon: FileText, run: () => setPanel("Брифинг") },
    { label: "Настройки", icon: Settings2, run: () => setPanel("Настройки") },
    { label: "Управление", icon: Keyboard, run: () => setPanel("Управление") },
    { label: "Об игре", icon: Info, run: () => setPanel("Об игре") },
  ];

  return (
    <div className="front fixed inset-0 isolate overflow-hidden select-none">
      <Atmosphere />
      <div className="shell">
        <header className="top-line flex items-center justify-between">
          <div className="brand"><Emblem /><span>Главное меню</span></div>
          <SystemTools value={settings} onChange={onSettings} />
        </header>

        <main className="splash">
          <div className="splash-content">
            <div className="caption operation"><i className="slashes" />Операция «Северный ветер»</div>
            <h1 className="wordmark">Гостомель</h1>
            <div className="dateline">24 февраля 2022 <i /> Киевская область</div>
            <Commands entries={items} ariaLabel="Главное меню" enabled={!panel} />
          </div>
        </main>

        <footer className="menu-foot">
          <div className="keyboard-legend">
            <span><kbd><ArrowUp /></kbd><kbd><ArrowDown /></kbd>Навигация</span>
            <span><kbd>Enter<CornerDownLeft /></kbd>Выбрать</span>
          </div>
          <div className="release">Версия 1.1.0 <i /> Сборка B</div>
        </footer>
      </div>
      {panel && (
        <Modal title={panel} onClose={close}>
          {panel === "Брифинг" && <BriefingContent onStart={onStart} />}
          {panel === "Настройки" && <SettingsPanel value={settings} onChange={onSettings} />}
          {panel === "Управление" && <Controls />}
          {panel === "Об игре" && <AboutContent />}
        </Modal>
      )}
    </div>
  );
}