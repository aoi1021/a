import { useEffect, useRef, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { computeAIInput } from '../../shared/ai.ts';
import { ARENAS } from '../../shared/arenas.ts';
import { formatKeyCode, GRID_COLS, GRID_ROWS, MASTER_PRESETS, WEAPON_CATALOG } from '../../shared/catalog.ts';
import {
  computeVehicleStats,
  createInitialZone,
  createVehicleEntity,
  stepSimulation,
} from '../../shared/physics.ts';
import { pickLocalBotOpponent } from '../localBackend.ts';
import type {
  ArenaId,
  CombatEvent,
  EnemyArchetype,
  GameMode,
  InputState,
  KeyBindings,
  MatchSnapshot,
  PlayerProfile,
  VehicleEntity,
  VehicleLoadout,
} from '../../shared/types.ts';
import { sound } from '../audio.ts';
import { CombatRenderer3D } from '../render/renderer3d.ts';

interface Props {
  mode: GameMode;
  arenaId: ArenaId;
  timeLimit: number;
  profile: PlayerProfile;
  bindings: KeyBindings;
  myId: string;
  localDuel?: boolean;
  pvpSnapshot?: MatchSnapshot | null;
  opponentName?: string;
  onSendInput?: (input: InputState) => void;
  onPvEFinish: (summary: {
    victory: boolean;
    wavesCleared: number;
    bossesCleared: number;
    damageDealt: number;
    partsBroken: number;
    shotsFired: number;
    distanceMoved: number;
    duration: number;
  }) => void;
  onLocalDuelFinish?: (summary: {
    victory: boolean;
    isDraw: boolean;
    opponentName: string;
    damageDealt: number;
    partsBroken: number;
    shotsFired: number;
    distanceMoved: number;
    duration: number;
    zoneActive: boolean;
  }) => void;
  onAbort: () => void;
}

function buildEnemyForWave(
  archetype: EnemyArchetype,
  wave: number,
  idx: number,
  arenaId: ArenaId
): VehicleEntity {
  const arena = ARENAS[arenaId];
  const scaleHp = 1 + Math.max(0, wave - 1) * 0.12;
  const scaleDmg = 1 + Math.max(0, wave - 1) * 0.06;

  // Pick spawn away from player side (right side + corners)
  const spawnSlots = [
    { x: arena.width - 150, y: 200 },
    { x: arena.width - 150, y: arena.height - 200 },
    { x: arena.width - 190, y: arena.height / 2 },
    { x: arena.width * 0.65, y: 120 },
    { x: arena.width * 0.65, y: arena.height - 120 },
  ];
  const sp = spawnSlots[idx % spawnSlots.length];

  let name = '射撃型';
  let loadout: VehicleLoadout = {
    armors: [{ uid: `ea_${wave}_${idx}`, armorId: 'armor_s', col: 2, row: 0, orientation: 'h' }],
    weapons: [{ slot: 0, weaponId: 'missile_pod' }],
  };
  let hpOverride = Math.round(78 * scaleHp);
  let speedMult = 0.85;
  let skinId: 'default' | 'rust_raider' | 'crimson_lord' = 'default';

  if (archetype === 'rammer') {
    name = '突撃型';
    loadout = {
      armors: [{ uid: `er_${wave}_${idx}`, armorId: 'armor_m', col: 1, row: 0, orientation: 'h' }],
      weapons: [{ slot: 0, weaponId: 'missile_pod' }],
    };
    hpOverride = Math.round(85 * scaleHp);
    speedMult = 1.04;
    skinId = 'rust_raider';
  } else if (archetype === 'flanker') {
    name = '高速型';
    loadout = {
      armors: [],
      weapons: [{ slot: 0, weaponId: 'machine_gun' }],
    };
    hpOverride = Math.round(62 * scaleHp);
    speedMult = 1.15;
  } else if (archetype === 'boss') {
    name = `BOSS (W${wave})`;
    loadout = {
      armors: [
        { uid: `eb_f_${wave}`, armorId: 'armor_l', col: 1, row: 0, orientation: 'h' },
        { uid: `eb_l_${wave}`, armorId: 'armor_m', col: 0, row: 2, orientation: 'v' },
        { uid: `eb_r_${wave}`, armorId: 'armor_m', col: 4, row: 2, orientation: 'v' },
        { uid: `eb_b_${wave}`, armorId: 'armor_m', col: 1, row: 6, orientation: 'h' },
      ],
      weapons: [
        { slot: 0, weaponId: 'heavy_rocket' },
        { slot: 1, weaponId: 'machine_gun' },
      ],
    };
    hpOverride = Math.round(280 * scaleHp);
    speedMult = 0.82;
    skinId = 'crimson_lord';
  }

  return createVehicleEntity({
    id: `enemy_${wave}_${idx}_${Date.now()}`,
    name,
    team: 1,
    isBot: true,
    archetype,
    skinId,
    title: archetype === 'boss' ? 'BOSS' : 'PvE',
    rankLabel: `W${wave}`,
    x: sp.x,
    y: sp.y,
    angle: Math.PI,
    loadout,
    unlockedNodes: [],
    normalized: true,
    hpOverride,
    speedMult,
    damageMultOverride: archetype === 'boss' ? 0.9 * scaleDmg : 0.72 * scaleDmg,
  });
}

function getWaveComposition(wave: number): EnemyArchetype[] {
  if (wave % 5 === 0) return ['boss', 'flanker'];
  if (wave === 1) return ['rammer', 'gunner'];
  if (wave === 2) return ['rammer', 'flanker', 'gunner'];
  if (wave === 3) return ['gunner', 'gunner', 'flanker'];
  if (wave === 4) return ['rammer', 'rammer', 'flanker', 'gunner'];
  const count = Math.min(5, 2 + Math.floor(wave / 2));
  const pool: EnemyArchetype[] = ['rammer', 'gunner', 'flanker'];
  return Array.from({ length: count }, (_, i) => pool[(wave + i) % pool.length]);
}

function playCombatSounds(events: CombatEvent[]) {
  for (const ev of events) {
    if (ev.type === 'fire') sound.playFire(ev.weaponId);
    else if (ev.type === 'hit_armor' || ev.type === 'hit_weapon') sound.playHitArmor();
    else if (ev.type === 'hit_chassis') sound.playHitChassis();
    else if (ev.type === 'break_armor' || ev.type === 'break_weapon') sound.playPartBreak();
    else if (ev.type === 'explosion') sound.playExplosion();
    else if (ev.type === 'dash') sound.playDash();
    else if (ev.type === 'ads_toggle') sound.playAdsToggle();
  }
}

export function CombatView({
  mode,
  arenaId,
  timeLimit,
  profile,
  bindings,
  myId,
  localDuel,
  pvpSnapshot,
  opponentName,
  onSendInput,
  onPvEFinish,
  onLocalDuelFinish,
  onAbort,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef(new CombatRenderer3D());
  const keysRef = useRef(new Set<string>());
  const mouseScreenRef = useRef({ x: 500, y: 350 });
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const pvpSnapRef = useRef<MatchSnapshot | null>(null);
  pvpSnapRef.current = pvpSnapshot ?? null;
  const lastEventTickRef = useRef(-1);
  const waveRef = useRef(1);
  const bossesClearedRef = useRef(0);
  const pveFinishedRef = useRef(false);
  const lastInputSentRef = useRef(0);
  const adsWarnTimerRef = useRef(0);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [hudState, setHudState] = useState<{
    snapshot: MatchSnapshot | null;
    wave: number;
    showAdsWarn: boolean;
    cameraMode: string;
    aimPosition: { x: number; y: number };
  }>({
    snapshot: null,
    wave: 1,
    showAdsWarn: false,
    cameraMode: '三人称',
    aimPosition: { x: 500, y: 350 },
  });

  // Input listeners (all remappable + Alt/contextmenu prevented!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'AltLeft' ||
        e.code === 'AltRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space' ||
        e.code === bindingsRef.current.ads
      ) {
        e.preventDefault();
      }
      if (e.code === bindingsRef.current.camera && !e.repeat) {
        rendererRef.current.cycleCamera();
        setHudState((current) => ({ ...current, cameraMode: rendererRef.current.cameraModeLabel }));
      }
      if (e.code === bindingsRef.current.cameraZoomIn && !e.repeat) rendererRef.current.zoomBy(120);
      if (e.code === bindingsRef.current.cameraZoomOut && !e.repeat) rendererRef.current.zoomBy(-120);
      keysRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'AltLeft' || e.code === 'AltRight' || e.code === bindingsRef.current.ads) {
        e.preventDefault();
      }
      keysRef.current.delete(e.code);
    };

    const onMouseMove = (e: MouseEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (keysRef.current.has(bindingsRef.current.cameraOrbit)) {
        rendererRef.current.orbit(next.x - mouseScreenRef.current.x, next.y - mouseScreenRef.current.y);
      }
      mouseScreenRef.current = next;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 2) e.preventDefault();
      keysRef.current.add(`Mouse${e.button}`);
    };

    const onMouseUp = (e: MouseEvent) => {
      keysRef.current.delete(`Mouse${e.button}`);
    };

    const onCtx = (e: MouseEvent) => e.preventDefault();
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const binding = e.deltaY < 0 ? 'WheelUp' : 'WheelDown';
      if (binding === bindingsRef.current.cameraZoomIn) rendererRef.current.zoomBy(120);
      if (binding === bindingsRef.current.cameraZoomOut) rendererRef.current.zoomBy(-120);
    };
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp, { passive: false });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onCtx);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onCtx);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Main render + local PvE simulation loop
  useEffect(() => {
    const renderer = rendererRef.current;
    renderer.reset();
    setRenderError(null);
    const canvas = canvasRef.current;
    if (!canvas) {
      setRenderError('3D描画キャンバスを初期化できません。');
      return () => renderer.dispose();
    }
    try {
      renderer.initialize(canvas);
    } catch (error) {
      setRenderError(error instanceof Error ? error.message : '3D描画の初期化に失敗しました。');
      return () => renderer.dispose();
    }
    pveFinishedRef.current = false;
    waveRef.current = 1;
    bossesClearedRef.current = 0;
    lastEventTickRef.current = -1;

    const arena = ARENAS[arenaId];

    // Initialize local PvE OR local 1v1 Duel state (used on static GitHub Pages)
    let localState: MatchSnapshot | null = null;
    if (mode === 'pve') {
      const player = createVehicleEntity({
        id: myId,
        name: profile.name,
        team: 0,
        isBot: false,
        skinId: profile.selectedSkin,
        title: profile.selectedTitle,
        rankLabel: profile.rankTier,
        x: arena.spawns[0].x,
        y: arena.spawns[0].y,
        angle: arena.spawns[0].angle,
        loadout: JSON.parse(JSON.stringify(profile.loadout)),
        unlockedNodes: [...profile.unlockedNodes],
        normalized: false,
      });

      const comp = getWaveComposition(1);
      const enemies = comp.map((arch, i) => buildEnemyForWave(arch, 1, i, arenaId));

      localState = {
        tick: 0,
        timeElapsed: 0,
        timeLimit: 999,
        zone: createInitialZone(arena),
        arenaId,
        vehicles: [player, ...enemies],
        projectiles: [],
        events: [],
        phase: 'countdown',
        countdown: 1.8,
      };
    } else if (localDuel) {
      const normalized = mode === 'master' || mode === 'casual';
      const myLoadout = normalized
        ? JSON.parse(JSON.stringify(MASTER_PRESETS[profile.selectedPreset].loadout))
        : JSON.parse(JSON.stringify(profile.loadout));
      const myStats = computeVehicleStats(myLoadout, normalized ? [] : profile.unlockedNodes, normalized);
      const bot = pickLocalBotOpponent(mode, myStats.powerScore);

      const player = createVehicleEntity({
        id: myId,
        name: profile.name,
        team: 0,
        isBot: false,
        skinId: profile.selectedSkin,
        title: profile.selectedTitle,
        rankLabel: profile.rankTier,
        x: arena.spawns[0].x,
        y: arena.spawns[0].y,
        angle: arena.spawns[0].angle,
        loadout: myLoadout,
        unlockedNodes: normalized ? [] : [...profile.unlockedNodes],
        normalized,
      });
      const enemy = createVehicleEntity({
        id: `local_bot_${Date.now()}`,
        name: opponentName ?? bot.name,
        team: 1,
        isBot: true,
        skinId: 'rust_raider',
        title: 'AIライバル',
        rankLabel: mode.toUpperCase(),
        x: arena.spawns[1].x,
        y: arena.spawns[1].y,
        angle: arena.spawns[1].angle,
        loadout: bot.loadout,
        unlockedNodes: [],
        normalized: bot.normalized,
      });

      localState = {
        tick: 0,
        timeElapsed: 0,
        timeLimit,
        zone: createInitialZone(arena),
        arenaId,
        vehicles: [player, enemy],
        projectiles: [],
        events: [],
        phase: 'countdown',
        countdown: 2.0,
      };
    }

    const sampleInput = (canvasW: number, canvasH: number): InputState => {
      const b = bindingsRef.current;
      const ks = keysRef.current;
      const up = ks.has(b.up) || ks.has(b.upAlt);
      const down = ks.has(b.down) || ks.has(b.downAlt);
      const left = ks.has(b.left) || ks.has(b.leftAlt);
      const right = ks.has(b.right) || ks.has(b.rightAlt);
      const ads = ks.has(b.ads);
      const fire = ks.has(b.fire);
      const dash = ks.has(b.dash);
      const reload = ks.has(b.reload);

      if (fire && !ads) {
        adsWarnTimerRef.current = 0.9;
      }

      const aim = renderer.screenToWorld(
        mouseScreenRef.current.x,
        mouseScreenRef.current.y,
        canvasW,
        canvasH
      );

      return {
        throttle: (up ? 1 : 0) - (down ? 1 : 0),
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        aimX: aim.x,
        aimY: aim.y,
        ads,
        fire,
        dash,
        reload,
      };
    };

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      adsWarnTimerRef.current = Math.max(0, adsWarnTimerRef.current - dt);

      if (!canvas) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      const myInput = sampleInput(rect.width, rect.height);
      let activeSnap: MatchSnapshot | null = null;

      if (mode === 'pve' && localState) {
        const inputs: Record<string, InputState> = { [myId]: myInput };
        for (const v of localState.vehicles) {
          if (v.team === 1 && v.alive) {
            inputs[v.id] = computeAIInput(v, localState, arena, 0.58 + Math.min(0.28, waveRef.current * 0.04));
          }
        }
        const evs = stepSimulation(localState, arena, inputs, dt, { isPvE: true });
        if (evs.length > 0) {
          renderer.ingestEvents(evs);
          playCombatSounds(evs);
        }

        // Check wave progression
        const me = localState.vehicles.find((v) => v.id === myId)!;
        const enemiesAlive = localState.vehicles.some((v) => v.team === 1 && v.alive);

        if (!me.alive && !pveFinishedRef.current) {
          pveFinishedRef.current = true;
          localState.phase = 'ended';
          onPvEFinish({
            victory: false,
            wavesCleared: Math.max(0, waveRef.current - 1),
            bossesCleared: bossesClearedRef.current,
            damageDealt: me.damageDealt,
            partsBroken: me.partsDestroyed,
            shotsFired: me.shotsFired,
            distanceMoved: me.distanceMoved,
            duration: localState.timeElapsed,
          });
        } else if (me.alive && !enemiesAlive && localState.phase === 'playing') {
          if (waveRef.current % 5 === 0) bossesClearedRef.current += 1;
          // Utility skill tree repair bonus between waves
          if (me.stats.repairOnWave > 0) {
            me.hp = Math.min(me.maxHp, me.hp + me.stats.repairOnWave);
          }
          // Refill ammo lightly & spawn next wave
          for (const w of me.weapons) {
            if (!w.destroyed) {
              w.reloading = false;
              w.ammo = w.maxAmmo;
            }
          }
          waveRef.current += 1;
          renderer.ingestEvents([
            {
              type: 'wave_clear',
              x: me.x,
              y: me.y,
              text: waveRef.current % 5 === 0 ? `BOSS WAVE ${waveRef.current}!` : `WAVE ${waveRef.current}`,
              color: waveRef.current % 5 === 0 ? '#f43f5e' : '#f59e0b',
            },
          ]);
          const nextEnemies = getWaveComposition(waveRef.current).map((arch, i) =>
            buildEnemyForWave(arch, waveRef.current, i, arenaId)
          );
          localState.vehicles = [me, ...nextEnemies];
          localState.projectiles = [];
        }

        activeSnap = localState;
      } else if (localDuel && localState) {
        const inputs: Record<string, InputState> = { [myId]: myInput };
        for (const v of localState.vehicles) {
          if (v.team === 1 && v.alive) {
            inputs[v.id] = computeAIInput(v, localState, arena, mode === 'master' ? 0.8 : 0.7);
          }
        }
        const evs = stepSimulation(localState, arena, inputs, dt, { isPvE: false });
        if (evs.length > 0) {
          renderer.ingestEvents(evs);
          playCombatSounds(evs);
        }
        if (localState.phase === 'ended' && !pveFinishedRef.current) {
          pveFinishedRef.current = true;
          const me = localState.vehicles.find((v) => v.id === myId)!;
          const opp = localState.vehicles.find((v) => v.team === 1)!;
          onLocalDuelFinish?.({
            victory: me.alive && !opp.alive,
            isDraw: !me.alive && !opp.alive,
            opponentName: opp.name,
            damageDealt: me.damageDealt,
            partsBroken: me.partsDestroyed,
            shotsFired: me.shotsFired,
            distanceMoved: me.distanceMoved,
            duration: localState.timeElapsed,
            zoneActive: localState.zone.active,
          });
        }
        activeSnap = localState;
      } else {
        // Networked PvP
        if (onSendInput && now - lastInputSentRef.current >= 32) {
          onSendInput(myInput);
          lastInputSentRef.current = now;
        }
        const snap = pvpSnapRef.current;
        if (snap) {
          if (snap.tick !== lastEventTickRef.current) {
            lastEventTickRef.current = snap.tick;
            if (snap.events.length > 0) {
              renderer.ingestEvents(snap.events);
              playCombatSounds(snap.events);
            }
          }
          activeSnap = snap;
        }
      }

      if (activeSnap) {
        renderer.update(dt);
        renderer.render(canvas, arena, activeSnap, myId);
      }

      hudTimer += dt;
      if (hudTimer >= 0.06 && activeSnap) {
        hudTimer = 0;
        setHudState({
          snapshot: { ...activeSnap },
          wave: waveRef.current,
          showAdsWarn: adsWarnTimerRef.current > 0,
          cameraMode: renderer.cameraModeLabel,
          aimPosition: { ...mouseScreenRef.current },
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      renderer.dispose();
    };
  }, [mode, arenaId, myId, profile, localDuel, timeLimit]);

  const snap = hudState.snapshot;
  const me = snap?.vehicles.find((v) => v.id === myId);
  const enemies = snap?.vehicles.filter((v) => v.team === 1) ?? [];
  const mainEnemy = enemies.find((e) => e.archetype === 'boss' && e.alive) ?? enemies.find((e) => e.alive) ?? enemies[0];
  const remainSec = snap ? Math.max(0, Math.ceil(snap.timeLimit - snap.timeElapsed)) : timeLimit;
  const mm = Math.floor(remainSec / 60);
  const ss = String(remainSec % 60).padStart(2, '0');

  return (
    <div className="combat-root">
      <canvas ref={canvasRef} className="combat-canvas" />
      {!renderError && (
        <div
          className={`combat-crosshair ${me?.ads ? 'combat-crosshair-ads' : ''}`}
          style={{ left: hudState.aimPosition.x, top: hudState.aimPosition.y }}
          aria-hidden="true"
        />
      )}
      {renderError && (
        <div className="combat-error-overlay">
          <div className="combat-error-card">
            <strong>3D描画を開始できません</strong>
            <span>{renderError}</span>
            <button className="btn btn-primary" onClick={onAbort}>ロビーへ戻る</button>
          </div>
        </div>
      )}

      <div className="hud-layer">
        {/* TOP HUD */}
        <div className="hud-top">
          {/* Player HP + Mini Armor Diagram */}
          <div className="hud-box" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div className="mini-armor-diagram" title="装甲状態">
              {Array.from({ length: GRID_ROWS }).map((_, r) =>
                Array.from({ length: GRID_COLS }).map((__, c) => {
                  const isCore = c >= 1 && c <= 3 && r >= 1 && r <= 5;
                  let bg = isCore ? 'rgba(56,189,248,0.28)' : 'rgba(255,255,255,0.06)';
                  if (me) {
                    const hitArmor = me.armors.find((a) => {
                      const ac = a.ly / 13 + 2;
                      const ar = 3 - a.lx / 13;
                      return (
                        Math.abs(ac - c) <= (a.lh / 13 - 1) / 2 + 0.08 &&
                        Math.abs(ar - r) <= (a.lw / 13 - 1) / 2 + 0.08
                      );
                    });
                    if (hitArmor) {
                      bg = hitArmor.destroyed
                        ? 'rgba(244,63,94,0.28)'
                        : hitArmor.hp / hitArmor.maxHp > 0.5
                        ? '#22c55e'
                        : '#f59e0b';
                    }
                  }
                  return <div key={`${c}-${r}`} className="mini-cell" style={{ background: bg }} />;
                })
              )}
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                <span style={{ color: 'var(--cyan)' }}>{me?.name ?? profile.name}</span>
                <span>{me ? `${Math.ceil(me.hp)} / ${me.maxHp}` : '---'}</span>
              </div>
              <div className="hud-hp-track">
                <div
                  className="hud-hp-fill"
                  style={{
                    width: `${me ? Math.max(0, (me.hp / me.maxHp) * 100) : 100}%`,
                    background: 'linear-gradient(90deg, #0ea5e9, #38bdf8)',
                  }}
                />
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 4 }}>
                残装甲: {me ? `${me.armors.filter((a) => !a.destroyed).length}/${me.armors.length}` : '-'} ・
                稼働武器: {me ? `${me.weapons.filter((w) => !w.destroyed).length}/${me.weapons.length}` : '-'}
              </div>
            </div>
          </div>

          {/* Center Timer / Wave */}
          <div className="hud-box hud-timer">
            {mode === 'pve' ? (
              <>
                <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 700 }}>
                  {hudState.wave % 5 === 0 ? 'BOSS WAVE' : 'PVE SOLO'}
                </div>
                <div className="hud-timer-val">W{hudState.wave}</div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                  残敵 {enemies.filter((e) => e.alive).length}
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 11, color: snap?.zone.active ? 'var(--red)' : 'var(--amber)', fontWeight: 700 }}>
                  {snap?.zone.active ? '縮小ゾーン出現中!' : '残り時間'}
                </div>
                <div className="hud-timer-val" style={{ color: snap?.zone.active ? 'var(--red)' : '#fff' }}>
                  {snap?.zone.active ? 'ZONE' : `${mm}:${ss}`}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>
                  {mode === 'ranked' ? 'ランク' : mode === 'master' ? 'マスター' : mode === 'friend' ? 'フレンド' : 'カジュアル'}
                </div>
              </>
            )}
          </div>

          {/* Opponent HP + Abort */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
            <div className="hud-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, gap: 12 }}>
                <span style={{ color: 'var(--red)' }}>{mainEnemy?.name ?? opponentName ?? 'ENEMY'}</span>
                <span>{mainEnemy ? `${Math.ceil(mainEnemy.hp)} / ${mainEnemy.maxHp}` : '---'}</span>
              </div>
              <div className="hud-hp-track">
                <div
                  className="hud-hp-fill"
                  style={{
                    width: `${mainEnemy ? Math.max(0, (mainEnemy.hp / mainEnemy.maxHp) * 100) : 0}%`,
                    background: 'linear-gradient(90deg, #e11d48, #fb7185)',
                  }}
                />
              </div>
            </div>
            <button
              className="btn btn-sm btn-ghost"
              style={{ pointerEvents: 'auto', background: 'rgba(15,23,42,0.75)' }}
              onClick={() => {
                sound.playClick();
                if (mode === 'pve' && me) {
                  onPvEFinish({
                    victory: false,
                    wavesCleared: Math.max(0, waveRef.current - 1),
                    bossesCleared: bossesClearedRef.current,
                    damageDealt: me.damageDealt,
                    partsBroken: me.partsDestroyed,
                    shotsFired: me.shotsFired,
                    distanceMoved: me.distanceMoved,
                    duration: snap?.timeElapsed ?? 0,
                  });
                } else {
                  onAbort();
                }
              }}
            >
              <LogOut size={13} /> {mode === 'pve' ? '撤退・清算' : '離脱'}
            </button>
          </div>
        </div>

        {/* BOTTOM HUD */}
        <div className="hud-bottom">
          {/* Controls Reminder + ADS Warn */}
          <div className="hud-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {hudState.showAdsWarn && (
              <div style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <ShieldAlert size={14} /> {formatKeyCode(bindings.ads)}長押しでADS展開すると発射できます！
              </div>
            )}
            <div className="hud-controls-hint">
              <span><span className="keycap">{formatKeyCode(bindings.up)}{formatKeyCode(bindings.left)}{formatKeyCode(bindings.down)}{formatKeyCode(bindings.right)}</span> 運転</span>
              <span><span className="keycap">マウス</span> 砲塔</span>
              <span><span className="keycap">{formatKeyCode(bindings.ads)}長押し</span> ADS</span>
              <span><span className="keycap">{formatKeyCode(bindings.fire)}</span> 発射</span>
              <span><span className="keycap">{formatKeyCode(bindings.dash)}</span> ダッシュ</span>
              <span><span className="keycap">{formatKeyCode(bindings.camera)}</span> 視点: {hudState.cameraMode}</span>
              <span><span className="keycap">{formatKeyCode(bindings.cameraOrbit)}長押し+マウス</span> 視点回転</span>
              <span><span className="keycap">{formatKeyCode(bindings.cameraZoomIn)} / {formatKeyCode(bindings.cameraZoomOut)}</span> ズーム</span>
            </div>
          </div>

          {/* ADS State + Dash CD + Weapons Ammo */}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
            <div className={`ads-badge ${me?.ads ? 'on' : ''}`}>
              {me?.ads ? 'ADS展開（露出中 / 速度-20%）' : '武器収納（防御状態）'}
            </div>

            <div className="hud-box" style={{ minWidth: 108, textAlign: 'center' }}>
              <div style={{ fontSize: 10.5, color: 'var(--text-dim)', fontWeight: 700 }}>DASH CD</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 700, color: (me?.dashCooldown ?? 0) <= 0 ? 'var(--cyan)' : 'var(--text-mute)' }}>
                {(me?.dashCooldown ?? 0) <= 0 ? 'READY' : `${me?.dashCooldown.toFixed(1)}s`}
              </div>
            </div>

            <div className="hud-box" style={{ display: 'flex', gap: 14 }}>
              {(me?.weapons ?? []).map((w) => {
                const def = WEAPON_CATALOG[w.weaponId];
                return (
                  <div key={w.slot} style={{ minWidth: 108 }}>
                    <div style={{ fontSize: 11, color: w.destroyed ? 'var(--red)' : def.color, fontWeight: 700 }}>
                      {def.shortName} {w.destroyed ? '（破壊）' : ''}
                    </div>
                    {w.destroyed ? (
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--red)' }}>LOST</div>
                    ) : w.reloading ? (
                      <>
                        <div style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700 }}>
                          リロード {w.reloadTimer.toFixed(1)}s
                        </div>
                        <div className="hud-hp-track" style={{ width: 96, height: 6 }}>
                          <div
                            className="hud-hp-fill"
                            style={{
                              width: `${Math.min(100, ((w.reloadDuration - w.reloadTimer) / w.reloadDuration) * 100)}%`,
                              background: 'var(--amber)',
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
                        {w.ammo} <span style={{ fontSize: 13, color: 'var(--text-mute)' }}>/ {w.maxAmmo}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {snap?.phase === 'countdown' && (
        <div className="countdown-overlay">
          <div className="countdown-num">{Math.max(1, Math.ceil(snap.countdown))}</div>
        </div>
      )}
    </div>
  );
}
