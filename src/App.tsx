import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Backpack,
  Bomb,
  Clock,
  Crosshair,
  Droplets,
  Eye,
  Flame,
  Footprints,
  Hammer,
  Hand,
  Orbit,
  Radio,
  Rocket,
  RotateCcw,
  Scissors,
  Settings,
  Snowflake,
  Sparkles,
  Sword,
  Target,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { sound } from './game/audio';
import { BloxImpactEngine, ViewMode } from './game/engine';
import { SkyPreset } from './game/textures';
import {
  CHARACTER_PRESETS,
  CharacterPresetId,
  GameStats,
  GoreLevel,
  TOOLS,
  ToolId,
  TRANSFORMS,
  TransformId,
} from './game/types';

type BagTab = 'all' | 'melee' | 'firearm' | 'power' | 'heavy' | 'transform';

const TOOL_ICON: Record<ToolId, typeof Hand> = {
  grab: Hand,
  punch: Hammer,
  axe: Hammer,
  sword: Sword,
  chainsaw: Scissors,
  pistol: Target,
  smg: Radio,
  rifle: Crosshair,
  shotgun: Crosshair,
  sniper: Target,
  minigun: Zap,
  laser: Sparkles,
  flamethrower: Flame,
  rpg: Rocket,
  grenade: Bomb,
  bomb: Bomb,
  anvil: ArrowDownToLine,
  barrel: Flame,
  lightning: Zap,
  tornado: Wind,
  shockwave: Sparkles,
  freeze: Snowflake,
  meteor: Flame,
  blackhole: Orbit,
  gravity: Wind,
};

const GORE_LABELS: Record<GoreLevel, string> = {
  soft: 'Suave',
  normal: 'Normal',
  extreme: 'Extremo',
};

const BAG_TABS: Array<{ id: BagTab; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'melee', label: 'Cuerpo a cuerpo' },
  { id: 'firearm', label: 'Subfusiles y rifles' },
  { id: 'power', label: 'Poderes' },
  { id: 'heavy', label: 'Objetos' },
  { id: 'transform', label: 'Transformaciones' },
];

const QUICK_SLOTS: ToolId[] = ['grab', 'sword', 'smg', 'shotgun', 'sniper', 'lightning'];

const BLOOD_SWATCHES: Array<{ label: string; value: string | null; preview: string }> = [
  { label: 'Auto', value: null, preview: 'linear-gradient(135deg,#b90d17 50%,#7b0f1b 50%)' },
  { label: 'Rojo', value: '#c8101c', preview: '#c8101c' },
  { label: 'Oscuro', value: '#6b0a12', preview: '#6b0a12' },
  { label: 'Zombi', value: '#22c55e', preview: '#22c55e' },
  { label: 'Cian', value: '#06b6d4', preview: '#06b6d4' },
  { label: 'Morado', value: '#9333ea', preview: '#9333ea' },
  { label: 'Negro', value: '#14171a', preview: '#14171a' },
];

const TIME_OPTIONS: Array<{ id: SkyPreset; label: string }> = [
  { id: 'morning', label: 'Mañana' },
  { id: 'day', label: 'Tarde' },
  { id: 'sunset', label: 'Atardecer' },
  { id: 'night', label: 'Noche' },
];

const SPAWN_PRESETS: CharacterPresetId[] = ['noob', 'dummy', 'knight', 'zombie', 'bacon'];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BloxImpactEngine | null>(null);

  // Virtual joystick state (left)
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  const [activeTool, setActiveTool] = useState<ToolId>('pistol');
  const [activeTransform, setActiveTransform] = useState<TransformId>('normal');
  const [viewMode, setViewMode] = useState<ViewMode>('street');
  const [goreLevel, setGoreLevel] = useState<GoreLevel>('normal');
  const [timeOfDay, setTimeOfDay] = useState<SkyPreset>('day');
  const [slowMo, setSlowMo] = useState(false);
  const [orbitMode, setOrbitMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [bagTab, setBagTab] = useState<BagTab>('firearm');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [spawnMenuOpen, setSpawnMenuOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Configurable settings
  const [bloodColor, setBloodColor] = useState<string | null>(null);
  const [fov, setFov] = useState(62);
  const [moveSpeed, setMoveSpeed] = useState(1.0);
  const [lookSens, setLookSens] = useState(1.0);
  const [exposure, setExposure] = useState(1.12);
  const [shadowsEnabled, setShadowsEnabled] = useState(true);
  const [targetFps, setTargetFps] = useState<30 | 60 | 120>(() => {
    if (typeof window === 'undefined') return 60;
    const isAndroid = /Android/i.test(navigator.userAgent);
    const minSide = Math.min(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight);
    if (isAndroid && minSide < 600) return 30;
    return 60;
  });
  const [showCircles, setShowCircles] = useState(true);

  const [stats, setStats] = useState<GameStats>({
    dolls: 12,
    hits: 0,
    dismemberments: 0,
    koCount: 0,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new BloxImpactEngine(
      container,
      (nextStats) => setStats(nextStats),
      () => setContextLost(true),
    );
    engine.setTargetFps(targetFps);
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setSettingsOpen(false);
        setBagOpen(false);
        setSpawnMenuOpen(false);
        return;
      }
      if (key === 'b') {
        setBagOpen((prev) => !prev);
        setSettingsOpen(false);
        return;
      }
      const matched = TOOLS.find((t) => t.key === key);
      if (matched) {
        engine.setOrbitMode(false);
        setOrbitMode(false);
        engine.setTool(matched.id);
        setActiveTool(matched.id);
        return;
      }
      if (key === 'q') {
        setSlowMo((prev) => {
          const next = !prev;
          engine.setSlowMo(next);
          return next;
        });
      } else if (key === 'f') {
        setViewMode((prev) => {
          const next = prev === 'street' ? 'aerial' : 'street';
          engine.setViewMode(next);
          return next;
        });
      } else if (key === 'r') {
        engine.resetArena();
      } else if (key === 'c') {
        engine.clearBlood();
      } else if (key === 'v') {
        setOrbitMode((prev) => {
          const next = !prev;
          engine.setOrbitMode(next);
          return next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const selectTool = (id: ToolId) => {
    setOrbitMode(false);
    engineRef.current?.setOrbitMode(false);
    setActiveTool(id);
    engineRef.current?.setTool(id);
  };

  const selectTransform = (id: TransformId) => {
    setActiveTransform(id);
    engineRef.current?.setTransform(id);
  };

  const toggleViewMode = () => {
    const next: ViewMode = viewMode === 'street' ? 'aerial' : 'street';
    setViewMode(next);
    engineRef.current?.setViewMode(next);
  };

  const toggleOrbitMode = () => {
    const next = !orbitMode;
    setOrbitMode(next);
    engineRef.current?.setOrbitMode(next);
  };

  const applyGoreLevel = (next: GoreLevel) => {
    setGoreLevel(next);
    engineRef.current?.setGoreLevel(next);
  };

  const cycleGore = () => {
    const order: GoreLevel[] = ['soft', 'normal', 'extreme'];
    applyGoreLevel(order[(order.indexOf(goreLevel) + 1) % order.length]);
  };

  const applyBloodColor = (next: string | null) => {
    setBloodColor(next);
    engineRef.current?.setBloodColor(next);
  };

  const applyFov = (val: number) => {
    setFov(val);
    engineRef.current?.setFov(val);
  };

  const applyMoveSpeed = (val: number) => {
    setMoveSpeed(val);
    engineRef.current?.setMoveSpeedScale(val);
  };

  const applyLookSens = (val: number) => {
    setLookSens(val);
    engineRef.current?.setLookSensitivity(val);
  };

  const applyExposure = (val: number) => {
    setExposure(val);
    engineRef.current?.setExposure(val);
  };

  const toggleShadows = () => {
    const next = !shadowsEnabled;
    setShadowsEnabled(next);
    engineRef.current?.setShadowsEnabled(next);
  };

  const toggleSlowMo = () => {
    const next = !slowMo;
    setSlowMo(next);
    engineRef.current?.setSlowMo(next);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
  };

  const applyTimeOfDay = (preset: SkyPreset) => {
    setTimeOfDay(preset);
    engineRef.current?.setTimeOfDay(preset);
  };

  const applyTargetFps = (fps: 30 | 60 | 120) => {
    setTargetFps(fps);
    engineRef.current?.setTargetFps(fps);
  };

  const resetSettings = () => {
    applyBloodColor(null);
    applyGoreLevel('normal');
    applyTimeOfDay('day');
    applyFov(62);
    applyMoveSpeed(1.0);
    applyLookSens(1.0);
    applyExposure(1.12);
    applyTargetFps(60);
    setShadowsEnabled(true);
    engineRef.current?.setShadowsEnabled(true);
    setShowCircles(true);
    setSlowMo(false);
    engineRef.current?.setSlowMo(false);
  };

  // Left Circular Movement Joystick handlers
  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    engineRef.current?.setVirtualMove(dx / maxR, -dy / maxR);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setVirtualMove(0, 0);
  };

  const activeInfo = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
  const ActiveIcon = TOOL_ICON[activeInfo.id];
  const activeTransformInfo = TRANSFORMS.find((t) => t.id === activeTransform) ?? TRANSFORMS[0];

  const visibleBagTools = TOOLS.filter((t) => {
    if (bagTab === 'all') return true;
    if (bagTab === 'melee') return t.group === 'melee' || t.group === 'control';
    return t.group === bagTab;
  });

  const showReticle =
    viewMode === 'street' &&
    !orbitMode &&
    activeTool !== 'grab' &&
    !bagOpen &&
    !settingsOpen;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#161c24] select-none">
      {/* Isolated Full-Viewport 3D WebGL Mount (touch-none allows smooth finger drag-to-look) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full touch-none" />

      {/* Minimal center crosshair reticle in street mode */}
      {showReticle && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[8]"
        >
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
            <line x1="13" y1="3" x2="13" y2="8.5" stroke="rgba(255,255,255,0.86)" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="13" y1="17.5" x2="13" y2="23" stroke="rgba(255,255,255,0.86)" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="3" y1="13" x2="8.5" y2="13" stroke="rgba(255,255,255,0.86)" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="17.5" y1="13" x2="23" y2="13" stroke="rgba(255,255,255,0.86)" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Subtle edge aura when transformed */}
      {activeTransform !== 'normal' && (
        <div
          className="pointer-events-none absolute inset-0 z-[5]"
          style={{
            boxShadow: `inset 0 0 70px ${
              activeTransform === 'zombie_form'
                ? 'rgba(34,197,94,0.28)'
                : activeTransform === 'super'
                  ? 'rgba(234,179,8,0.24)'
                  : activeTransform === 'giant'
                    ? 'rgba(249,115,22,0.22)'
                    : activeTransform === 'titan'
                      ? 'rgba(220,38,38,0.26)'
                      : activeTransform === 'ninja'
                        ? 'rgba(168,85,247,0.24)'
                        : activeTransform === 'cyber'
                          ? 'rgba(6,182,212,0.26)'
                          : 'rgba(56,189,248,0.22)'
            }`,
          }}
        />
      )}

      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#141920] text-white">
          <div className="text-center px-6">
            <h2 className="font-display text-2xl font-bold mb-2">Contexto gráfico interrumpido</h2>
            <p className="text-sm text-slate-300 mb-4">Recarga la página para restaurar la arena 3D.</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold cursor-pointer"
            >
              Recargar
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Brand + Quiet Inline Counters */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-1">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]">
          BloxImpact
        </h1>
        <div className="flex items-center gap-2 text-xs font-medium text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
          <span className="font-mono-num">{stats.dolls} personas</span>
          <span aria-hidden="true" className="text-white/60">·</span>
          <span className="font-mono-num">{stats.hits} impactos</span>
          <span aria-hidden="true" className="text-white/60">·</span>
          <span className="font-mono-num">{stats.dismemberments} cortes</span>
          <span aria-hidden="true" className="text-white/60">·</span>
          <span className="font-mono-num">{stats.koCount} KO</span>
          {activeTransform !== 'normal' && (
            <>
              <span aria-hidden="true" className="text-white/60">·</span>
              <span style={{ color: activeTransformInfo.accent }} className="font-semibold">
                {activeTransformInfo.label}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Top-Right Controls Hint, View Toggle, Ajustes & Audio */}
      <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
        <button
          onClick={toggleViewMode}
          title="Cambiar vista: En el piso / Aérea (F)"
          className="h-9 px-3 flex items-center gap-1.5 rounded-lg bg-[#12161c]/88 hover:bg-[#1e2530] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {viewMode === 'street' ? (
            <>
              <Footprints className="w-3.5 h-3.5 text-emerald-400" />
              <span>En el piso</span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>Vista aérea</span>
            </>
          )}
        </button>

        <button
          onClick={() => {
            setSettingsOpen((v) => !v);
            setBagOpen(false);
          }}
          title="Ajustes"
          className={`h-9 px-3 flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            settingsOpen
              ? 'bg-red-600 border-red-500 text-white'
              : 'bg-[#12161c]/88 hover:bg-[#1e2530] border-white/15 text-white'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Ajustes</span>
        </button>

        <button
          onClick={toggleMute}
          title={muted ? 'Activar sonido' : 'Silenciar'}
          aria-label={muted ? 'Activar sonido' : 'Silenciar'}
          className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#12161c]/86 hover:bg-[#1e2530] border border-white/15 text-slate-100 transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Settings Popover Panel */}
      {settingsOpen && (
        <div
          className="fixed top-16 right-4 z-40 w-[300px] max-h-[calc(100vh-140px)] overflow-y-auto rounded-xl bg-[#12161c]/95 border border-white/15 shadow-[0_18px_42px_rgba(0,0,0,0.6)] p-4 text-slate-100"
          role="dialog"
          aria-label="Ajustes del juego"
        >
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/10">
            <h2 className="font-display text-sm font-bold tracking-wide text-white">Ajustes</h2>
            <button
              onClick={() => setSettingsOpen(false)}
              aria-label="Cerrar ajustes"
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/12 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col gap-4 text-xs">
            {/* Blood color */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-slate-200">Color de la sangre</span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                  <span>Personalizado</span>
                  <input
                    type="color"
                    value={bloodColor ?? '#c8101c'}
                    onChange={(e) => applyBloodColor(e.target.value)}
                    className="w-5 h-5 rounded border border-white/20 bg-transparent cursor-pointer p-0"
                  />
                </label>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {BLOOD_SWATCHES.map((sw) => {
                  const active = bloodColor === sw.value;
                  return (
                    <button
                      key={sw.label}
                      type="button"
                      title={sw.label}
                      onClick={() => applyBloodColor(sw.value)}
                      style={{ background: sw.preview }}
                      className={`h-7 rounded-md border transition-transform cursor-pointer ${
                        active
                          ? 'border-white scale-110 ring-2 ring-white/40'
                          : 'border-white/20 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Actual:{' '}
                {bloodColor
                  ? BLOOD_SWATCHES.find((s) => s.value === bloodColor)?.label ?? bloodColor.toUpperCase()
                  : 'Por personaje'}
              </p>
            </div>

            {/* Time of day */}
            <div>
              <span className="block font-semibold text-slate-200 mb-1.5">Hora del día</span>
              <div className="grid grid-cols-4 gap-1">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => applyTimeOfDay(opt.id)}
                    className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      timeOfDay === opt.id
                        ? 'bg-sky-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/16'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* FPS / Performance selector (Android 30 / 60 / 120) */}
            <div>
              <span className="block font-semibold text-slate-200 mb-1.5">Rendimiento (FPS)</span>
              <div className="grid grid-cols-3 gap-1">
                {([30, 60, 120] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => applyTargetFps(fps)}
                    className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      targetFps === fps
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/16'
                    }`}
                  >
                    {fps === 30 ? '30 Android' : fps === 60 ? '60 Tablet' : '120 FPS'}
                  </button>
                ))}
              </div>
            </div>

            {/* Gore level */}
            <div>
              <span className="block font-semibold text-slate-200 mb-1.5">Cantidad de sangre</span>
              <div className="grid grid-cols-3 gap-1">
                {(['soft', 'normal', 'extreme'] as GoreLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => applyGoreLevel(lvl)}
                    className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      goreLevel === lvl
                        ? 'bg-red-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/16'
                    }`}
                  >
                    {GORE_LABELS[lvl]}
                  </button>
                ))}
              </div>
            </div>

            {/* Field of view */}
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-slate-200">Campo de visión (FOV)</span>
                <span className="font-mono-num text-slate-300">{fov}°</span>
              </div>
              <input
                type="range"
                min={40}
                max={110}
                step={1}
                value={fov}
                onChange={(e) => applyFov(Number(e.target.value))}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>

            {/* Movement speed */}
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-slate-200">Velocidad de movimiento</span>
                <span className="font-mono-num text-slate-300">{moveSpeed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.2}
                step={0.1}
                value={moveSpeed}
                onChange={(e) => applyMoveSpeed(Number(e.target.value))}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>

            {/* Look sensitivity */}
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-slate-200">Sensibilidad de cámara</span>
                <span className="font-mono-num text-slate-300">{lookSens.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.1}
                value={lookSens}
                onChange={(e) => applyLookSens(Number(e.target.value))}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>

            {/* Exposure / brightness */}
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-semibold text-slate-200">Brillo</span>
                <span className="font-mono-num text-slate-300">{Math.round(exposure * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.02}
                value={exposure}
                onChange={(e) => applyExposure(Number(e.target.value))}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-200">Sombras realistas</span>
                <input
                  type="checkbox"
                  checked={shadowsEnabled}
                  onChange={toggleShadows}
                  className="w-4 h-4 accent-red-500 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-200">Joystick en pantalla</span>
                <input
                  type="checkbox"
                  checked={showCircles}
                  onChange={() => setShowCircles((v) => !v)}
                  className="w-4 h-4 accent-red-500 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-200">Sonido</span>
                <input
                  type="checkbox"
                  checked={!muted}
                  onChange={toggleMute}
                  className="w-4 h-4 accent-red-500 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-200">Cámara lenta (Q)</span>
                <input
                  type="checkbox"
                  checked={slowMo}
                  onChange={toggleSlowMo}
                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={resetSettings}
              className="w-full py-1.5 rounded-lg bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 font-medium cursor-pointer transition-colors"
            >
              Restablecer ajustes
            </button>
          </div>
        </div>
      )}

      {/* Left Circular Virtual Joystick (Free 360° movement) + Jump */}
      {showCircles && (
        <div className="fixed left-4 bottom-36 xl:bottom-5 z-20 flex items-end gap-2.5 select-none touch-none">
          <div
            ref={joyBaseRef}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            role="application"
            aria-label="Joystick circular de movimiento"
            className="relative w-28 h-28 rounded-full bg-[#12161c]/70 border border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center justify-center cursor-grab active:cursor-grabbing"
          >
            <div className="w-16 h-16 rounded-full border border-white/10 pointer-events-none" />
            <div
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              className="absolute w-11 h-11 rounded-full bg-white/82 border border-white/40 shadow-[0_4px_12px_rgba(0,0,0,0.45)] pointer-events-none"
            />
          </div>

          {viewMode === 'street' && (
            <button
              type="button"
              onPointerDown={() => engineRef.current?.jumpPlayer()}
              className="h-12 px-3.5 rounded-full bg-[#12161c]/78 hover:bg-[#1e2530] active:bg-emerald-600 border border-white/20 text-xs font-semibold text-white shadow-lg cursor-pointer transition-colors"
            >
              Saltar
            </button>
          )}
        </div>
      )}

      {/* Mochila / Backpack Organized Arsenal Popup */}
      {bagOpen && (
        <div
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 w-[min(640px,94vw)] max-h-[60vh] flex flex-col rounded-2xl bg-[#12161c]/96 border border-white/16 shadow-[0_22px_60px_rgba(0,0,0,0.68)] overflow-hidden"
          role="dialog"
          aria-label="Mochila de armas, poderes y transformaciones"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Backpack className="w-4 h-4 text-amber-400" />
              <h2 className="font-display text-sm font-bold text-white">Mochila</h2>
              <span className="text-[11px] text-slate-400">
                {activeInfo.label} · {activeTransformInfo.label}
              </span>
            </div>
            <button
              onClick={() => setBagOpen(false)}
              aria-label="Cerrar mochila"
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/12 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 px-3 py-2 border-b border-white/10 overflow-x-auto">
            {BAG_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBagTab(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  bagTab === tab.id
                    ? 'bg-red-600 text-white'
                    : 'bg-white/6 text-slate-300 hover:bg-white/14'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-3 overflow-y-auto">
            {bagTab === 'transform' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TRANSFORMS.map((tr) => {
                  const selected = activeTransform === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => selectTransform(tr.id)}
                      className={`flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white/14 border-white/55 text-white'
                          : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: tr.accent }}
                      />
                      <span className="font-semibold text-xs text-white">{tr.label}</span>
                      <span className="text-[11px] leading-snug text-slate-400">{tr.hint}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {visibleBagTools.map((tool) => {
                  const Icon = TOOL_ICON[tool.id];
                  const isSelected = !orbitMode && activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        selectTool(tool.id);
                        setBagOpen(false);
                      }}
                      className={`relative flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-red-600 border-red-400 text-white'
                          : 'bg-white/6 border-white/10 text-slate-200 hover:bg-white/14'
                      }`}
                    >
                      {tool.key && (
                        <span
                          className={`absolute top-1.5 left-2 text-[9px] font-mono-num ${
                            isSelected ? 'text-red-100' : 'text-slate-400'
                          }`}
                        >
                          {tool.key}
                        </span>
                      )}
                      <Icon className="w-5 h-5" />
                      <span className="text-xs font-semibold text-center leading-tight">
                        {tool.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Compact Organized Bottom Hotbar */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[96vw]">
        <span className="hidden sm:inline text-xs font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] whitespace-nowrap pointer-events-none">
          {orbitMode
            ? 'Arrastra en la pantalla para mirar libremente'
            : `${activeInfo.hint} · Desliza la pantalla para girar`}
        </span>

        <div className="flex flex-col gap-2 px-2.5 py-2 rounded-xl bg-[#12161c]/92 border border-white/14 shadow-[0_12px_36px_rgba(0,0,0,0.5)] max-w-[96vw] overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {/* Mochila toggle */}
            <button
              type="button"
              onClick={() => {
                setBagOpen((v) => !v);
                setSettingsOpen(false);
              }}
              title="Abrir mochila (B)"
              className={`flex flex-col items-center justify-center min-w-[68px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                bagOpen
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-amber-500/20 border-amber-400/40 text-amber-200 hover:bg-amber-500/30'
              }`}
            >
              <Backpack className="w-4 h-4 mb-0.5" />
              <span>Mochila</span>
            </button>

            <div className="w-px h-8 bg-white/14 mx-0.5 shrink-0" />

            {/* Current active tool if not in quick slots */}
            {!QUICK_SLOTS.includes(activeTool) && (
              <button
                type="button"
                onClick={() => selectTool(activeInfo.id)}
                className="flex flex-col items-center justify-center min-w-[60px] px-2 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                <ActiveIcon className="w-4 h-4 mb-0.5" />
                <span>{activeInfo.label}</span>
              </button>
            )}

            {/* Quick slots */}
            {QUICK_SLOTS.map((id) => {
              const tool = TOOLS.find((t) => t.id === id);
              if (!tool) return null;
              const Icon = TOOL_ICON[id];
              const isSelected = !orbitMode && activeTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectTool(id)}
                  title={`${tool.label} — ${tool.hint}`}
                  className={`flex flex-col items-center justify-center min-w-[58px] px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-red-600 text-white'
                      : 'bg-white/6 text-slate-200 hover:bg-white/14'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  <span>{tool.label}</span>
                </button>
              );
            })}

            <div className="w-px h-8 bg-white/14 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={toggleOrbitMode}
              title="Modo mirar / girar cámara (V)"
              className={`flex flex-col items-center justify-center min-w-[54px] px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                orbitMode ? 'bg-sky-600 text-white' : 'bg-white/6 text-slate-200 hover:bg-white/14'
              }`}
            >
              <Orbit className="w-4 h-4 mb-0.5" />
              <span>Mirar</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
            <div className="relative flex items-center gap-1.5">
              <button
                onClick={() => engineRef.current?.spawnRandomDoll()}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Añadir persona</span>
              </button>

              <button
                onClick={() => setSpawnMenuOpen((v) => !v)}
                className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/16 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Tipo
              </button>

              {spawnMenuOpen && (
                <div className="absolute bottom-9 left-0 flex items-center gap-1 p-1.5 rounded-lg bg-[#12161c]/96 border border-white/16 shadow-xl z-30">
                  {SPAWN_PRESETS.map((presetId) => (
                    <button
                      key={presetId}
                      onClick={() => {
                        engineRef.current?.spawnRandomDoll(presetId);
                        setSpawnMenuOpen(false);
                      }}
                      className="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/20 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                    >
                      {CHARACTER_PRESETS[presetId].label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={cycleGore}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/8 hover:bg-white/16 text-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Droplets className="w-3.5 h-3.5 text-red-400" />
                <span>{GORE_LABELS[goreLevel]}</span>
              </button>

              <button
                onClick={toggleSlowMo}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  slowMo
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-white/8 hover:bg-white/16 text-slate-100'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{slowMo ? 'ON' : 'Slow'}</span>
              </button>

              <button
                onClick={() => engineRef.current?.clearBlood()}
                title="Limpiar sangre (C)"
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/8 hover:bg-white/16 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>

              <button
                onClick={() => engineRef.current?.resetArena()}
                title="Reiniciar ciudad (R)"
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/8 hover:bg-white/16 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
