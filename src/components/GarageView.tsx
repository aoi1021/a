import { useState } from 'react';
import { Crosshair, Lock, RotateCw, Shield, Trash2, Wrench } from 'lucide-react';
import {
  ARMOR_CATALOG,
  getArmorCells,
  GRID_COLS,
  GRID_ROWS,
  isArmorPlacementValid,
  isCellBlockedForArmor,
  WEAPON_CATALOG,
} from '../../shared/catalog.ts';
import { computeVehicleStats } from '../../shared/physics.ts';
import type {
  ArmorId,
  PartOrientation,
  PlayerProfile,
  VehicleLoadout,
  WeaponId,
} from '../../shared/types.ts';
import { sound } from '../audio.ts';
import type { Screen } from './TopBar.tsx';

interface Props {
  profile: PlayerProfile;
  onSaveLoadout: (loadout: VehicleLoadout) => void;
  onNavigate: (s: Screen) => void;
}

const CELL_SIZE = 58;
const CELL_GAP = 4;
const GRID_PAD = 12;

export function GarageView({ profile, onSaveLoadout, onNavigate }: Props) {
  const [selectedArmor, setSelectedArmor] = useState<ArmorId>('armor_s');
  const [orientation, setOrientation] = useState<PartOrientation>('h');
  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const stats = computeVehicleStats(profile.loadout, profile.unlockedNodes, false);

  const isArmorUnlocked = (id: ArmorId) => {
    const def = ARMOR_CATALOG[id];
    return !def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId);
  };

  const isWeaponUnlocked = (id: WeaponId) => {
    const def = WEAPON_CATALOG[id];
    return !def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId);
  };

  const showNotice = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage((cur) => (cur === msg ? null : cur)), 2200);
  };

  const handlePlaceArmor = (col: number, row: number) => {
    if (!isArmorUnlocked(selectedArmor)) {
      showNotice('先にスキルツリーで装甲プレートを解禁してください');
      return;
    }
    const check = isArmorPlacementValid(
      profile.loadout,
      selectedArmor,
      col,
      row,
      orientation,
      stats.maxArmorCount
    );
    if (!check.valid) {
      showNotice(check.reason ?? '配置できません');
      return;
    }
    sound.playAdsToggle();
    const uid = `a_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const next: VehicleLoadout = {
      ...profile.loadout,
      armors: [
        ...profile.loadout.armors,
        { uid, armorId: selectedArmor, col, row, orientation },
      ],
    };
    onSaveLoadout(next);
  };

  const handleRemoveArmor = (uid: string) => {
    sound.playClick();
    onSaveLoadout({
      ...profile.loadout,
      armors: profile.loadout.armors.filter((a) => a.uid !== uid),
    });
  };

  const handleEquipWeapon = (slot: number, weaponId: WeaponId) => {
    if (!isWeaponUnlocked(weaponId)) {
      showNotice('先にスキルツリーでこの武器を解禁してください');
      return;
    }
    if (slot >= stats.maxWeaponSlots) {
      showNotice('スキルツリー「デュアルマウント」で第2スロットを解禁');
      return;
    }
    sound.playAdsToggle();
    const nextWeapons = [...profile.loadout.weapons];
    const idx = nextWeapons.findIndex((w) => w.slot === slot);
    if (idx >= 0) {
      nextWeapons[idx] = { slot, weaponId };
    } else {
      nextWeapons.push({ slot, weaponId });
    }
    onSaveLoadout({
      ...profile.loadout,
      weapons: nextWeapons.sort((a, b) => a.slot - b.slot),
    });
  };

  const handleClearWeaponSlot = (slot: number) => {
    if (profile.loadout.weapons.length <= 1) {
      showNotice('最低1門の武器が必要です');
      return;
    }
    sound.playClick();
    onSaveLoadout({
      ...profile.loadout,
      weapons: profile.loadout.weapons.filter((w) => w.slot !== slot),
    });
  };

  const hoverCells = hoverCell
    ? getArmorCells(hoverCell.col, hoverCell.row, selectedArmor, orientation)
    : [];
  const hoverValid = hoverCell
    ? isArmorUnlocked(selectedArmor) &&
      isArmorPlacementValid(
        profile.loadout,
        selectedArmor,
        hoverCell.col,
        hoverCell.row,
        orientation,
        stats.maxArmorCount
      ).valid
    : false;

  const weaponLabel = profile.loadout.weapons
    .map((w) => WEAPON_CATALOG[w.weaponId].shortName)
    .join(' + ');

  return (
    <div className="page-wrap">
      <div className="garage-grid">
        {/* === LEFT: PARTS PALETTE === */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel-title">
            <Shield size={17} color="var(--amber)" /> 装甲プレート（3サイズ）
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={() => {
                sound.playClick();
                setOrientation((o) => (o === 'h' ? 'v' : 'h'));
              }}
            >
              <RotateCw size={14} /> 向き: {orientation === 'h' ? '横向き (H)' : '縦向き (V)'}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(Object.keys(ARMOR_CATALOG) as ArmorId[]).map((aid) => {
              const def = ARMOR_CATALOG[aid];
              const unlocked = isArmorUnlocked(aid);
              return (
                <button
                  key={aid}
                  className={`part-item ${selectedArmor === aid && unlocked ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`}
                  onClick={() => {
                    if (!unlocked) {
                      showNotice('スキルツリーで解禁できます');
                      return;
                    }
                    sound.playClick();
                    setSelectedArmor(aid);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>
                      {!unlocked && <Lock size={12} style={{ verticalAlign: -1, marginRight: 4 }} />}
                      {def.name} ({def.w}×{def.h})
                    </strong>
                    <span style={{ fontSize: 11, color: 'var(--cyan)', fontWeight: 700 }}>PS {def.powerScore}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                    耐久 {Math.round(def.hp * stats.armorHpMult)} ・ 重量 {def.weight}t
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <div className="panel-title" style={{ marginBottom: 10 }}>
              <Crosshair size={17} color="var(--amber)" /> 武装マウント（3種）
            </div>

            {[0, 1].map((slot) => {
              const locked = slot >= stats.maxWeaponSlots;
              const equipped = profile.loadout.weapons.find((w) => w.slot === slot);
              return (
                <div
                  key={slot}
                  style={{
                    marginBottom: 10,
                    padding: 10,
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    background: 'var(--bg-0)',
                    opacity: locked ? 0.58 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 12 }}>
                      {locked ? <Lock size={11} style={{ marginRight: 4 }} /> : null}
                      スロット {slot + 1}（{slot === 0 ? '主武装' : '副武装・左'}）
                    </strong>
                    {equipped && slot === 1 && (
                      <button
                        className="btn btn-sm btn-ghost"
                        style={{ padding: '2px 6px' }}
                        onClick={() => handleClearWeaponSlot(slot)}
                      >
                        外す
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {(Object.keys(WEAPON_CATALOG) as WeaponId[]).map((wid) => {
                      const def = WEAPON_CATALOG[wid];
                      const wUnlocked = isWeaponUnlocked(wid);
                      const isOn = equipped?.weaponId === wid;
                      return (
                        <button
                          key={wid}
                          className={`btn btn-sm ${isOn ? 'btn-primary' : 'btn-ghost'}`}
                          style={{ justifyContent: 'space-between', opacity: wUnlocked && !locked ? 1 : 0.45 }}
                          onClick={() => handleEquipWeapon(slot, wid)}
                        >
                          <span>
                            {!wUnlocked && <Lock size={11} style={{ marginRight: 4 }} />}
                            {def.shortName}
                          </span>
                          <span style={{ fontSize: 11 }}>{def.weight}t / PS{def.powerScore}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* === CENTER: INTERACTIVE VEHICLE GRID === */}
        <div className="blueprint-stage">
          <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="panel-title">
                <Wrench size={17} color="var(--cyan)" /> 車体スロット配置グリッド（5×7）
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                クリックで配置・配置済みパーツをクリックで取り外し（上＝前方）
              </div>
            </div>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => {
                sound.playClick();
                onSaveLoadout({ ...profile.loadout, armors: [] });
              }}
            >
              <Trash2 size={13} /> 装甲全解除
            </button>
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--amber)', fontWeight: 700, letterSpacing: '0.16em' }}>
            ▲ FRONT（前方） ▲
          </div>

          <div
            className="car-grid"
            onMouseLeave={() => setHoverCell(null)}
          >
            {/* Subtle top-down chassis silhouette underneath the grid slots */}
            <svg
              width={GRID_PAD * 2 + GRID_COLS * CELL_SIZE + (GRID_COLS - 1) * CELL_GAP}
              height={GRID_PAD * 2 + GRID_ROWS * CELL_SIZE + (GRID_ROWS - 1) * CELL_GAP}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.32 }}
            >
              <rect x="64" y="102" width="18" height="46" rx="4" fill="#334155" />
              <rect x="248" y="102" width="18" height="46" rx="4" fill="#334155" />
              <rect x="64" y="302" width="18" height="46" rx="4" fill="#334155" />
              <rect x="248" y="302" width="18" height="46" rx="4" fill="#334155" />
              <rect x="82" y="78" width="166" height="294" rx="18" fill="#1e293b" stroke="#38bdf8" strokeWidth="2.5" />
              <circle cx="165" cy="225" r="34" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.5" />
              <rect x="157" y="168" width="16" height="40" rx="3" fill="#f59e0b" />
            </svg>
            {Array.from({ length: GRID_ROWS }).map((_, row) =>
              Array.from({ length: GRID_COLS }).map((__, col) => {
                const blocked = isCellBlockedForArmor(col, row);
                const isCore = col >= 1 && col <= 3 && row >= 1 && row <= 5;
                const inHover = hoverCells.some((c) => c.col === col && c.row === row);
                const classes = ['grid-cell'];
                if (isCore) classes.push('chassis-core');
                if (blocked) classes.push('blocked');
                if (inHover) classes.push(hoverValid ? 'valid-hover' : 'invalid-hover');

                return (
                  <div
                    key={`${col}-${row}`}
                    className={classes.join(' ')}
                    onMouseEnter={() => setHoverCell({ col, row })}
                    onClick={() => handlePlaceArmor(col, row)}
                  >
                    {blocked ? (row === 3 ? '砲塔' : '●') : ''}
                  </div>
                );
              })
            )}

            {/* Render placed armor overlays */}
            {profile.loadout.armors.map((a) => {
              const def = ARMOR_CATALOG[a.armorId];
              const cols = a.orientation === 'h' ? def.w : def.h;
              const rows = a.orientation === 'h' ? def.h : def.w;
              const left = GRID_PAD + a.col * (CELL_SIZE + CELL_GAP);
              const top = GRID_PAD + a.row * (CELL_SIZE + CELL_GAP);
              const width = cols * CELL_SIZE + (cols - 1) * CELL_GAP;
              const height = rows * CELL_SIZE + (rows - 1) * CELL_GAP;
              return (
                <div
                  key={a.uid}
                  className="placed-armor-tile"
                  style={{
                    left,
                    top,
                    width,
                    height,
                    background: `linear-gradient(145deg, ${def.color}, #64748b)`,
                  }}
                  title="クリックで取り外し"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveArmor(a.uid);
                  }}
                >
                  <span style={{ fontSize: 12 }}>{def.shortName}</span>
                  <span style={{ fontSize: 9.5, opacity: 0.85 }}>
                    HP {Math.round(def.hp * stats.armorHpMult)}
                  </span>
                </div>
              );
            })}
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--text-mute)', letterSpacing: '0.14em' }}>
            ▼ REAR（後方） ▼
          </div>

          <div style={{ fontSize: 12, color: message ? 'var(--amber)' : 'var(--text-dim)', minHeight: 20, fontWeight: 700 }}>
            {message ?? `装着装甲: ${profile.loadout.armors.length} / ${stats.maxArmorCount} 枚 ・ 武装: ${weaponLabel}`}
          </div>
        </div>

        {/* === RIGHT: LIVE STATS & POWER SCORE === */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: 14,
              borderRadius: 9,
              background: 'linear-gradient(135deg, rgba(56,189,248,0.16), rgba(15,23,42,0.85))',
              border: '1px solid rgba(56,189,248,0.45)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 11.5, color: 'var(--cyan)', fontWeight: 700, letterSpacing: '0.08em' }}>
              POWER SCORE (PS)
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 38, fontWeight: 700, lineHeight: 1.1 }}>
              {stats.powerScore}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 2 }}>
              ランクマッチ帯: ±8% ({Math.round(stats.powerScore * 0.92)}〜{Math.round(stats.powerScore * 1.08)})
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>総重量（重いほど鈍足）</span>
              <strong>{stats.totalWeight} t</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, (stats.totalWeight / 180) * 100)}%`, background: '#f59e0b' }} />
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>最高速度（ADS時 -20%）</span>
              <strong>{stats.maxSpeed}</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, (stats.maxSpeed / 310) * 100)}%`, background: '#22c55e' }} />
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>加速度</span>
              <strong>{stats.accel}</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, (stats.accel / 580) * 100)}%`, background: '#38bdf8' }} />
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>車体旋回速度</span>
              <strong>{stats.turnRate} rad/s</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, (stats.turnRate / 2.8) * 100)}%`, background: '#38bdf8' }} />
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>砲塔旋回速度</span>
              <strong>{Math.round((stats.turretTurnRate * 180) / Math.PI)}°/s</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, (stats.turretTurnRate / 4.2) * 100)}%`, background: '#a78bfa' }} />
            </div>
          </div>

          <div className="stat-row">
            <div className="stat-label">
              <span>車体HP / 合計装甲HP</span>
              <strong>{stats.chassisMaxHp} / {stats.armorTotalHp}</strong>
            </div>
            <div className="stat-bar">
              <div className="stat-bar-fill" style={{ width: `${Math.min(100, ((stats.chassisMaxHp + stats.armorTotalHp) / 600) * 100)}%`, background: '#f43f5e' }} />
            </div>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-dim)', padding: 10, background: 'var(--bg-0)', borderRadius: 8, border: '1px solid var(--line)' }}>
            <div>ダッシュCD: <strong style={{ color: '#fff' }}>{stats.dashCooldown.toFixed(2)}s</strong></div>
            <div>リロード倍率: <strong style={{ color: '#fff' }}>{Math.round(stats.reloadMult * 100)}%</strong></div>
            <div>垂直成長（上限30%）: <strong style={{ color: 'var(--amber)' }}>+{stats.verticalGrowthPct}%</strong></div>
          </div>

          <button className="btn btn-primary" onClick={() => { sound.playClick(); onNavigate('skill'); }}>
            スキルツリーでパーツ解禁 →
          </button>
          <button className="btn btn-ghost" onClick={() => { sound.playClick(); onNavigate('lobby'); }}>
            ロビーへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}
