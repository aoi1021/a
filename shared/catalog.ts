import type {
  ArmorDef,
  ArmorId,
  KeyBindings,
  MasterPresetDef,
  MasterPresetId,
  RankTier,
  SkinDef,
  SkinId,
  SkillNodeDef,
  VehicleLoadout,
  WeaponDef,
  WeaponId,
} from './types.ts';

export const GRID_COLS = 5;
export const GRID_ROWS = 7;
export const GRID_CELL_PX = 13; // visual/hitbox mapping for vehicle scale

export const ARMOR_CATALOG: Record<ArmorId, ArmorDef> = {
  armor_s: {
    id: 'armor_s',
    name: '小型装甲プレート',
    shortName: '小型 S',
    w: 1,
    h: 1,
    hp: 38,
    weight: 6,
    powerScore: 30,
    color: '#94a3b8',
    unlockNodeId: 'a_unlock_s',
  },
  armor_m: {
    id: 'armor_m',
    name: '中型装甲プレート',
    shortName: '中型 M',
    w: 2,
    h: 1,
    hp: 76,
    weight: 13,
    powerScore: 60,
    color: '#cbd5e1',
    unlockNodeId: 'a_unlock_m',
  },
  armor_l: {
    id: 'armor_l',
    name: '大型装甲プレート',
    shortName: '大型 L',
    w: 3,
    h: 1,
    hp: 122,
    weight: 22,
    powerScore: 95,
    color: '#e2e8f0',
    unlockNodeId: 'a_unlock_l',
  },
};

export const WEAPON_CATALOG: Record<WeaponId, WeaponDef> = {
  missile_pod: {
    id: 'missile_pod',
    name: '小型ミサイルポッド',
    shortName: 'ミサイル',
    description: '無誘導で直進する標準ポッド。装弾4、リロード1.8秒。軽量で扱いやすい。',
    damage: 24,
    partDamageMult: 1.0,
    projectileSpeed: 640,
    projectileRadius: 5,
    splashRadius: 20,
    magSize: 4,
    reloadTime: 1.8,
    fireInterval: 0.34,
    spread: 0.012,
    range: 760,
    hp: 46,
    weight: 12,
    powerScore: 100,
    color: '#f59e0b',
  },
  machine_gun: {
    id: 'machine_gun',
    name: 'マシンガン',
    shortName: 'MG',
    description: '高速連射の機関銃。露出中の敵武器や装甲を削る部位破壊性能が高い。',
    damage: 9,
    partDamageMult: 1.38,
    projectileSpeed: 880,
    projectileRadius: 3.5,
    splashRadius: 0,
    magSize: 18,
    reloadTime: 1.5,
    fireInterval: 0.11,
    spread: 0.045,
    range: 640,
    hp: 42,
    weight: 17,
    powerScore: 145,
    color: '#38bdf8',
    unlockNodeId: 'w_unlock_mg',
  },
  heavy_rocket: {
    id: 'heavy_rocket',
    name: '重ロケット',
    shortName: '重ロケット',
    description: '高威力の炸裂ロケット。装甲ごと吹き飛ばす破壊力だが重く連射は遅い。',
    damage: 50,
    partDamageMult: 1.55,
    projectileSpeed: 490,
    projectileRadius: 7.5,
    splashRadius: 54,
    magSize: 2,
    reloadTime: 2.4,
    fireInterval: 0.72,
    spread: 0.01,
    range: 720,
    hp: 58,
    weight: 28,
    powerScore: 175,
    color: '#ef4444',
    unlockNodeId: 'w_unlock_rocket',
  },
};

/**
 * 18 Skill Tree Nodes (6 Armor, 6 Weapon, 6 Engine/Utility)
 * Vertical growth (HP/Armor/Damage) capped cleanly around ~30%.
 * Speed and turn stay horizontal trade-offs driven by weight.
 */
export const SKILL_TREE_NODES: SkillNodeDef[] = [
  // === ARMOR BRANCH (6 nodes) ===
  {
    id: 'a_unlock_s',
    name: '小型装甲フレーム',
    branch: 'armor',
    cost: 20,
    description: '小型装甲プレート(1×1)を解禁。隙間埋めや軽量防御に最適。',
    requires: [],
    col: 0,
    row: 0,
    bonus: { unlockArmor: 'armor_s' },
  },
  {
    id: 'a_limit_1',
    name: '増設ブラケットI',
    branch: 'armor',
    cost: 30,
    description: '装着できる装甲プレートの上限+2枚（最大6枚）。',
    requires: ['a_unlock_s'],
    col: 0,
    row: 1,
    bonus: { extraArmorLimit: 2 },
  },
  {
    id: 'a_unlock_m',
    name: '中型装甲フレーム',
    branch: 'armor',
    cost: 45,
    description: '中型装甲プレート(2×1)を解禁。前後や側面の主力防護。',
    requires: ['a_unlock_s'],
    col: 1,
    row: 1,
    bonus: { unlockArmor: 'armor_m' },
  },
  {
    id: 'a_hp_1',
    name: '硬化スチールI',
    branch: 'armor',
    cost: 50,
    description: '車体HP+8%、装甲プレート耐久+10%。',
    requires: ['a_limit_1'],
    col: 0,
    row: 2,
    bonus: { chassisHpPct: 8, armorHpPct: 10 },
    isVertical: true,
  },
  {
    id: 'a_unlock_l',
    name: '大型装甲フレーム',
    branch: 'armor',
    cost: 75,
    description: '大型装甲プレート(3×1)を解禁。重厚だが一面を完全に覆える。',
    requires: ['a_unlock_m'],
    col: 1,
    row: 2,
    bonus: { unlockArmor: 'armor_l' },
  },
  {
    id: 'a_hp_2',
    name: '複合装甲パッケージ',
    branch: 'armor',
    cost: 110,
    description: '車体HP+10%、装甲プレート耐久+12%、上限+2枚（最大8枚）。',
    requires: ['a_hp_1', 'a_unlock_l'],
    col: 0,
    row: 3,
    bonus: { chassisHpPct: 10, armorHpPct: 12, extraArmorLimit: 2 },
    isVertical: true,
  },

  // === WEAPON BRANCH (6 nodes) ===
  {
    id: 'w_unlock_mg',
    name: 'マシンガン解禁',
    branch: 'weapon',
    cost: 30,
    description: '高速連射「マシンガン」を解禁。部位破壊と牽制に強い。',
    requires: [],
    col: 0,
    row: 0,
    bonus: { unlockWeapon: 'machine_gun' },
  },
  {
    id: 'w_pod_hp',
    name: '防弾ガンシールド',
    branch: 'weapon',
    cost: 40,
    description: '展開中の武器ポッド耐久+20%。ADS撃ち合いで撃ち落とされにくい。',
    requires: ['w_unlock_mg'],
    col: 0,
    row: 1,
    bonus: { weaponHpPct: 20 },
    isVertical: true,
  },
  {
    id: 'w_slot_2',
    name: 'デュアルマウント',
    branch: 'weapon',
    cost: 80,
    description: '第2武器スロットを解禁。左右に2門搭載可能（重量も2倍に増加）。',
    requires: ['w_unlock_mg'],
    col: 1,
    row: 1,
    bonus: { extraWeaponSlot: true },
  },
  {
    id: 'w_reload',
    name: '自動給弾機構',
    branch: 'weapon',
    cost: 55,
    description: '全武器のリロード時間-12%。',
    requires: ['w_pod_hp'],
    col: 0,
    row: 2,
    bonus: { reloadPct: 12 },
    isVertical: true,
  },
  {
    id: 'w_unlock_rocket',
    name: '重ロケット解禁',
    branch: 'weapon',
    cost: 85,
    description: '高火力「重ロケット」を解禁。爆風で装甲と隙間を同時に削る。',
    requires: ['w_slot_2'],
    col: 1,
    row: 2,
    bonus: { unlockWeapon: 'heavy_rocket' },
  },
  {
    id: 'w_dmg_cap',
    name: '精密炸薬チューン',
    branch: 'weapon',
    cost: 115,
    description: '武器ダメージ+10%（垂直成長上限30%以内）。',
    requires: ['w_reload', 'w_unlock_rocket'],
    col: 0,
    row: 3,
    bonus: { damagePct: 10 },
    isVertical: true,
  },

  // === ENGINE / UTILITY BRANCH (6 nodes) ===
  {
    id: 'e_turret_1',
    name: '油圧ターレット駆動',
    branch: 'engine',
    cost: 25,
    description: '砲塔旋回速度+14%。素早い敵への追従性能が向上。',
    requires: [],
    col: 0,
    row: 0,
    bonus: { turretSpeedPct: 14 },
  },
  {
    id: 'e_dash_1',
    name: '過給ブースト弁',
    branch: 'engine',
    cost: 35,
    description: 'ダッシュのクールダウン-10%（3.0s → 2.7s）。',
    requires: ['e_turret_1'],
    col: 0,
    row: 1,
    bonus: { dashCooldownPct: 10 },
  },
  {
    id: 'e_skin_rust',
    name: '塗装「ラストレイダー」',
    branch: 'engine',
    cost: 25,
    description: '正規化モードでも使える限定コスメスキンを解禁。',
    requires: ['e_turret_1'],
    col: 1,
    row: 1,
    bonus: { skinUnlock: 'rust_raider' },
  },
  {
    id: 'e_repair',
    name: '応急リペアキット',
    branch: 'engine',
    cost: 55,
    description: 'PvEウェーブクリア時に車体HPを25回復。',
    requires: ['e_dash_1'],
    col: 0,
    row: 2,
    bonus: { repairOnWave: 25 },
  },
  {
    id: 'e_dash_2',
    name: '高圧ニトロタンク',
    branch: 'engine',
    cost: 75,
    description: 'ダッシュのクールダウンさらに-10%。',
    requires: ['e_dash_1'],
    col: 1,
    row: 2,
    bonus: { dashCooldownPct: 10 },
  },
  {
    id: 'e_mastery',
    name: '熟練整備プログラム',
    branch: 'engine',
    cost: 120,
    description: '砲塔旋回+10%、リロード-8%、車体HP+6%。限定スキン「コバルトエース」解禁。',
    requires: ['e_repair', 'e_dash_2'],
    col: 0,
    row: 3,
    bonus: { turretSpeedPct: 10, reloadPct: 8, chassisHpPct: 6, skinUnlock: 'cobalt_ace' },
    isVertical: true,
  },
];

export const SKILL_NODE_MAP: Record<string, SkillNodeDef> = Object.fromEntries(
  SKILL_TREE_NODES.map((n) => [n.id, n])
);

/** Equal start: unarmored car + Small Missile Pod only */
export const STARTER_LOADOUT: VehicleLoadout = {
  armors: [],
  weapons: [{ slot: 0, weaponId: 'missile_pod' }],
};

export const MASTER_PRESETS: Record<MasterPresetId, MasterPresetDef> = {
  balancer: {
    id: 'balancer',
    name: 'バランサー',
    role: '万能型',
    description: '前面・側面に中型装甲、標準ミサイルポッド搭載の均衡構成。',
    color: '#38bdf8',
    loadout: {
      armors: [
        { uid: 'mb_f', armorId: 'armor_m', col: 1, row: 0, orientation: 'h' },
        { uid: 'mb_l', armorId: 'armor_s', col: 0, row: 2, orientation: 'v' },
        { uid: 'mb_r', armorId: 'armor_s', col: 4, row: 2, orientation: 'v' },
        { uid: 'mb_b', armorId: 'armor_m', col: 1, row: 6, orientation: 'h' },
      ],
      weapons: [{ slot: 0, weaponId: 'missile_pod' }],
    },
  },
  striker: {
    id: 'striker',
    name: 'ストライカー',
    role: '機動・部位破壊',
    description: '軽量小型装甲とマシンガンで高速に回り込み、敵の武器を撃ち落とす。',
    color: '#22c55e',
    loadout: {
      armors: [
        { uid: 'ms_f', armorId: 'armor_s', col: 2, row: 0, orientation: 'h' },
        { uid: 'ms_b', armorId: 'armor_s', col: 2, row: 6, orientation: 'h' },
      ],
      weapons: [{ slot: 0, weaponId: 'machine_gun' }],
    },
  },
  juggernaut: {
    id: 'juggernaut',
    name: 'ジャガーノート',
    role: '重装・高火力',
    description: '大型装甲と重ロケットで正面を制圧。鈍足だが圧倒的な耐久と爆風。',
    color: '#f97316',
    loadout: {
      armors: [
        { uid: 'mj_f', armorId: 'armor_l', col: 1, row: 0, orientation: 'h' },
        { uid: 'mj_l', armorId: 'armor_m', col: 0, row: 2, orientation: 'v' },
        { uid: 'mj_r', armorId: 'armor_m', col: 4, row: 2, orientation: 'v' },
        { uid: 'mj_b', armorId: 'armor_l', col: 1, row: 6, orientation: 'h' },
      ],
      weapons: [{ slot: 0, weaponId: 'heavy_rocket' }],
    },
  },
};

export const SKINS: Record<SkinId, SkinDef> = {
  default: {
    id: 'default',
    name: 'スクラップ標準',
    primary: '#38bdf8',
    accent: '#e2e8f0',
    unlockLabel: '初期所持',
  },
  rust_raider: {
    id: 'rust_raider',
    name: 'ラストレイダー',
    primary: '#d97706',
    accent: '#78350f',
    unlockLabel: 'スキルツリー解禁',
  },
  cobalt_ace: {
    id: 'cobalt_ace',
    name: 'コバルトエース',
    primary: '#2563eb',
    accent: '#93c5fd',
    unlockLabel: 'スキルツリー解禁',
  },
  gold_apex: {
    id: 'gold_apex',
    name: 'ゴールドエイペックス',
    primary: '#eab308',
    accent: '#fef08a',
    unlockLabel: 'ランクS到達',
  },
  crimson_lord: {
    id: 'crimson_lord',
    name: 'クリムゾンロード',
    primary: '#e11d48',
    accent: '#fda4af',
    unlockLabel: 'マスター認定 / ボス撃破',
  },
};

export const RANK_ORDER: RankTier[] = ['C', 'B', 'A', 'S', 'S+'];

export const RANK_COLORS: Record<RankTier, string> = {
  C: '#94a3b8',
  B: '#38bdf8',
  A: '#a78bfa',
  S: '#f59e0b',
  'S+': '#f43f5e',
};

export const MASTER_RATING_THRESHOLD = 1500;
export const MASTER_PLACEMENTS_REQUIRED = 5;

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  upAlt: 'ArrowUp',
  downAlt: 'ArrowDown',
  leftAlt: 'ArrowLeft',
  rightAlt: 'ArrowRight',
  ads: 'AltLeft',
  fire: 'Mouse0',
  dash: 'Mouse2',
  reload: 'KeyR',
  camera: 'KeyV',
  cameraOrbit: 'Mouse1',
  cameraZoomIn: 'WheelUp',
  cameraZoomOut: 'WheelDown',
};

export function formatKeyCode(code: string): string {
  if (!code) return '---';
  if (code === 'Mouse0') return '左クリック';
  if (code === 'Mouse1') return '中クリック';
  if (code === 'Mouse2') return '右クリック';
  if (code === 'WheelUp') return 'ホイール上';
  if (code === 'WheelDown') return 'ホイール下';
  if (code === 'AltLeft') return '左Alt';
  if (code === 'AltRight') return '右Alt';
  if (code === 'ShiftLeft') return '左Shift';
  if (code === 'ShiftRight') return '右Shift';
  if (code === 'ControlLeft') return '左Ctrl';
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  return code;
}

export function isCellBlockedForArmor(col: number, row: number): boolean {
  // Core turret/cockpit center area reserved for turret mount
  return col === 2 && (row === 2 || row === 3 || row === 4);
}

export function getArmorCells(
  col: number,
  row: number,
  armorId: ArmorId,
  orientation: 'h' | 'v'
): Array<{ col: number; row: number }> {
  const def = ARMOR_CATALOG[armorId];
  const w = orientation === 'h' ? def.w : def.h;
  const h = orientation === 'h' ? def.h : def.w;
  const cells: Array<{ col: number; row: number }> = [];
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      cells.push({ col: col + dx, row: row + dy });
    }
  }
  return cells;
}

export function isArmorPlacementValid(
  loadout: VehicleLoadout,
  armorId: ArmorId,
  col: number,
  row: number,
  orientation: 'h' | 'v',
  maxArmorCount: number,
  ignoreUid?: string
): { valid: boolean; reason?: string } {
  const existing = loadout.armors.filter((a) => a.uid !== ignoreUid);
  if (!ignoreUid && existing.length >= maxArmorCount) {
    return { valid: false, reason: `装甲上限（${maxArmorCount}枚）` };
  }
  const newCells = getArmorCells(col, row, armorId, orientation);
  for (const c of newCells) {
    if (c.col < 0 || c.col >= GRID_COLS || c.row < 0 || c.row >= GRID_ROWS) {
      return { valid: false, reason: 'グリッド外' };
    }
    if (isCellBlockedForArmor(c.col, c.row)) {
      return { valid: false, reason: '砲塔マウント位置' };
    }
  }
  for (const a of existing) {
    const occupied = getArmorCells(a.col, a.row, a.armorId, a.orientation);
    for (const oc of occupied) {
      if (newCells.some((nc) => nc.col === oc.col && nc.row === oc.row)) {
        return { valid: false, reason: '他パーツと重複' };
      }
    }
  }
  return { valid: true };
}

export const BOT_CALLSIGNS = [
  'IRON_DOG',
  'SCRAP_FOX',
  'RUST_KNIGHT',
  'VALKYRIE_09',
  'RED_BOLT',
  'ASH_DRIVER',
  'KESTREL_X',
  'VORTEX_7',
  'GHOST_AXLE',
  'STEEL_CROW',
];
