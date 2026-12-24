export type GameMode = 'pve' | 'friend' | 'ranked' | 'master' | 'casual';
export type ArenaId = 'scrap_yard' | 'crimson_pit';
export type WeaponId = 'missile_pod' | 'machine_gun' | 'heavy_rocket';
export type ArmorId = 'armor_s' | 'armor_m' | 'armor_l';
export type PartOrientation = 'h' | 'v';
export type MasterPresetId = 'balancer' | 'striker' | 'juggernaut';
export type SkinId = 'default' | 'rust_raider' | 'cobalt_ace' | 'gold_apex' | 'crimson_lord';
export type RankTier = 'C' | 'B' | 'A' | 'S' | 'S+';
export type EnemyArchetype = 'rammer' | 'gunner' | 'flanker' | 'boss';

export interface ArmorDef {
  id: ArmorId;
  name: string;
  shortName: string;
  w: number; // grid cells horizontally when orientation === 'h'
  h: number; // grid cells vertically when orientation === 'h'
  hp: number;
  weight: number;
  powerScore: number;
  color: string;
  unlockNodeId?: string;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  description: string;
  damage: number;
  partDamageMult: number;
  projectileSpeed: number;
  projectileRadius: number;
  splashRadius: number;
  magSize: number;
  reloadTime: number; // seconds
  fireInterval: number; // seconds
  spread: number; // radians
  range: number;
  hp: number; // destructible weapon pod HP
  weight: number;
  powerScore: number;
  color: string;
  unlockNodeId?: string;
}

export interface SkillBonus {
  chassisHpPct?: number;       // vertical durability growth (capped!)
  armorHpPct?: number;         // vertical armor durability
  weaponHpPct?: number;        // weapon pod durability
  reloadPct?: number;          // faster reload (negative = faster or positive reduction)
  dashCooldownPct?: number;    // dash CD reduction
  turretSpeedPct?: number;     // turret turn speed bonus
  damagePct?: number;          // vertical damage bonus (kept modest!)
  repairOnWave?: number;       // PvE utility repair amount
  extraWeaponSlot?: boolean;   // unlocks 2nd weapon mount
  extraArmorLimit?: number;    // increases max placed armor plates
  unlockArmor?: ArmorId;
  unlockWeapon?: WeaponId;
  skinUnlock?: SkinId;
}

export interface SkillNodeDef {
  id: string;
  name: string;
  branch: 'armor' | 'weapon' | 'engine';
  cost: number;
  description: string;
  requires: string[];
  col: number; // layout column (0..2) within branch
  row: number; // layout row (0..5)
  bonus: SkillBonus;
  isVertical?: boolean; // counted toward vertical growth indicator
}

export interface PlacedArmor {
  uid: string;
  armorId: ArmorId;
  col: number; // 0..4
  row: number; // 0..6
  orientation: PartOrientation;
}

export interface EquippedWeapon {
  slot: number; // 0 or 1
  weaponId: WeaponId;
}

export interface VehicleLoadout {
  armors: PlacedArmor[];
  weapons: EquippedWeapon[];
}

export interface ComputedVehicleStats {
  chassisMaxHp: number;
  armorTotalHp: number;
  totalWeight: number;
  maxSpeed: number;
  accel: number;
  turnRate: number; // rad/s
  turretTurnRate: number; // rad/s
  dashCooldown: number; // seconds
  dashSpeed: number;
  reloadMult: number; // e.g. 0.85 = 15% faster
  damageMult: number; // capped ~1.30
  weaponHpMult: number;
  armorHpMult: number;
  powerScore: number;
  verticalGrowthPct: number; // shown in UI, capped ~30%
  maxArmorCount: number;
  maxWeaponSlots: number;
  repairOnWave: number;
}

export interface MasterPresetDef {
  id: MasterPresetId;
  name: string;
  role: string;
  description: string;
  loadout: VehicleLoadout;
  color: string;
}

export interface SkinDef {
  id: SkinId;
  name: string;
  primary: string;
  accent: string;
  unlockLabel: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  coins: number;
  unlockedNodes: string[];
  loadout: VehicleLoadout;
  selectedPreset: MasterPresetId;
  selectedSkin: SkinId;
  unlockedSkins: SkinId[];
  titles: string[];
  selectedTitle: string;
  // Progression & ratings
  rankTier: RankTier;
  rankPoints: number; // 0..100 inside tier
  mmr: number; // hidden MMR (for ranked/casual balancing)
  masterRating: number; // starts at 1500
  masterPlacementsPlayed: number; // 0..5
  masterPlacementWins: number;
  masterQualified: boolean;
  stats: {
    pveBestWave: number;
    pvpWins: number;
    pvpLosses: number;
    rankedWins: number;
    rankedLosses: number;
    masterWins: number;
    masterLosses: number;
    casualWins: number;
    casualLosses: number;
    partsBroken: number;
  };
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  title: string;
  preset: MasterPresetId;
  skin: SkinId;
  isBot?: boolean;
}

export interface ArenaObstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'container' | 'pillar' | 'barrier';
  color?: string;
}

export interface ArenaDef {
  id: ArenaId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  bgColor: string;
  gridColor: string;
  accentColor: string;
  obstacles: ArenaObstacle[];
  spawns: [
    { x: number; y: number; angle: number },
    { x: number; y: number; angle: number },
  ];
}

// Runtime simulation types
export interface InputState {
  throttle: number; // -1..1
  steer: number; // -1..1
  aimX: number; // world coord
  aimY: number; // world coord
  ads: boolean;
  fire: boolean;
  dash: boolean;
  reload: boolean;
}

export interface RuntimeArmor {
  uid: string;
  armorId: ArmorId;
  // local offset from car center (forward = +x, right = +y)
  lx: number;
  ly: number;
  lw: number; // length along car forward axis
  lh: number; // width along car lateral axis
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
  color: string;
}

export interface RuntimeWeapon {
  slot: number;
  weaponId: WeaponId;
  side: number; // -1 left, +1 right, 0 center-right
  hp: number;
  maxHp: number;
  destroyed: boolean;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireTimer: number;
  hitFlash: number;
}

export interface VehicleEntity {
  id: string;
  name: string;
  team: 0 | 1;
  isBot: boolean;
  archetype?: EnemyArchetype;
  skinId: SkinId;
  title: string;
  rankLabel: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bodyAngle: number; // radians, 0 = +x
  turretAngle: number; // radians
  angularVel: number;
  hp: number;
  maxHp: number;
  radius: number; // broad collision radius
  ads: boolean;
  adsDeploy: number; // 0..1 smooth animation
  dashTimer: number; // active burst timer
  dashCooldown: number;
  dashMaxCooldown: number;
  hitFlash: number;
  alive: boolean;
  armors: RuntimeArmor[];
  weapons: RuntimeWeapon[];
  stats: ComputedVehicleStats;
  // Anti-AFK tracking
  distanceMoved: number;
  shotsFired: number;
  damageDealt: number;
  partsDestroyed: number;
}

export interface ProjectileEntity {
  id: string;
  ownerId: string;
  team: 0 | 1;
  weaponId: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  partDamageMult: number;
  splashRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface CombatEvent {
  type:
    | 'fire'
    | 'hit_armor'
    | 'hit_chassis'
    | 'hit_weapon'
    | 'break_armor'
    | 'break_weapon'
    | 'explosion'
    | 'dash'
    | 'ads_toggle'
    | 'zone_tick'
    | 'wave_clear';
  x: number;
  y: number;
  angle?: number;
  value?: number;
  color?: string;
  text?: string;
  weaponId?: WeaponId;
  team?: 0 | 1;
}

export interface ZoneState {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  minRadius: number;
  shrinkSpeed: number;
}

export interface MatchSnapshot {
  tick: number;
  timeElapsed: number;
  timeLimit: number;
  zone: ZoneState;
  arenaId: ArenaId;
  vehicles: VehicleEntity[];
  projectiles: ProjectileEntity[];
  events: CombatEvent[];
  phase: 'countdown' | 'playing' | 'ended';
  countdown: number;
}

export interface CoinBreakdown {
  baseCoins: number;
  winBonus: number;
  waveCoins: number;
  bossCoins: number;
  total: number;
  afkPenalized: boolean;
  note: string;
}

export interface MatchResultSummary {
  mode: GameMode;
  victory: boolean;
  isDraw?: boolean;
  reason: string;
  duration: number;
  opponentName: string;
  opponentIsBot: boolean;
  opponentTitle: string;
  opponentRank: string;
  damageDealt: number;
  partsBroken: number;
  shotsFired: number;
  distanceMoved: number;
  wavesCleared?: number;
  bossesCleared?: number;
  coins: CoinBreakdown;
  rankChange?: {
    beforeTier: RankTier;
    beforePoints: number;
    afterTier: RankTier;
    afterPoints: number;
    promoted?: boolean;
    demoted?: boolean;
    deltaPoints: number;
  };
  ratingChange?: {
    before: number;
    after: number;
    delta: number;
    placementProgress?: string;
    qualifiedNow?: boolean;
  };
  newTitles?: string[];
  newSkins?: SkinId[];
  roomCode?: string;
}

export interface FriendRoomSettings {
  arenaId: ArenaId;
  timeLimit: number; // seconds
  progressionEnabled: boolean; // true = 育成有効, false = 正規化
}

export interface RoomMemberInfo {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  powerScore: number;
  preset: MasterPresetId;
  skin: SkinId;
  title: string;
  rankLabel: string;
}

export interface FriendRoomState {
  code: string;
  hostId: string;
  settings: FriendRoomSettings;
  members: RoomMemberInfo[];
  status: 'lobby' | 'playing' | 'result';
}

export interface KeyBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  upAlt: string;
  downAlt: string;
  leftAlt: string;
  rightAlt: string;
  ads: string;
  fire: string;
  dash: string;
  reload: string;
  camera: string;
  cameraOrbit: string;
  cameraZoomIn: string;
  cameraZoomOut: string;
}

export interface QueueStatus {
  mode: 'ranked' | 'master' | 'casual';
  elapsed: number;
  psBandPct: number;
  mmrBand: number;
  searching: boolean;
  botFallbackAt: number;
}
