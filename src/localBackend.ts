import {
  ARMOR_CATALOG,
  BOT_CALLSIGNS,
  MASTER_PLACEMENTS_REQUIRED,
  MASTER_PRESETS,
  MASTER_RATING_THRESHOLD,
  RANK_ORDER,
  SKILL_NODE_MAP,
  STARTER_LOADOUT,
  WEAPON_CATALOG,
} from '../shared/catalog.ts';
import { calculateCoins, computeVehicleStats } from '../shared/physics.ts';
import type {
  GameMode,
  LeaderboardEntry,
  MasterPresetId,
  MatchResultSummary,
  PlayerProfile,
  RankTier,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';

const PROFILE_KEY = 'scrap_gear_local_profile_v1';
const SEASON_KEY = 'scrap_gear_local_season_v1';

export interface LocalSeasonInfo {
  season: number;
  seasonStartedAt: string;
}

const SEED_BOTS: LeaderboardEntry[] = [
  { id: 'bot_apex_1', name: 'KRONOS_V', rating: 1742, wins: 48, losses: 19, title: '鉄の覇者', preset: 'juggernaut', skin: 'crimson_lord', isBot: true },
  { id: 'bot_apex_2', name: 'ZERO_DRIFT', rating: 1688, wins: 41, losses: 20, title: 'ドリフト職人', preset: 'striker', skin: 'cobalt_ace', isBot: true },
  { id: 'bot_apex_3', name: 'ASH_REAPER', rating: 1635, wins: 33, losses: 18, title: '砲撃マスター', preset: 'balancer', skin: 'gold_apex', isBot: true },
  { id: 'bot_apex_4', name: 'VOLT_HOUND', rating: 1589, wins: 29, losses: 21, title: '解体屋の星', preset: 'striker', skin: 'rust_raider', isBot: true },
  { id: 'bot_apex_5', name: 'IRON_WALL', rating: 1544, wins: 24, losses: 19, title: '鋼鉄の盾', preset: 'juggernaut', skin: 'default', isBot: true },
  { id: 'bot_apex_6', name: 'RUST_VIPER', rating: 1512, wins: 18, losses: 17, title: '新鋭ドライバー', preset: 'balancer', skin: 'rust_raider', isBot: true },
  { id: 'bot_apex_7', name: 'SCRAP_ACE', rating: 1468, wins: 15, losses: 19, title: 'スクラップ兵', preset: 'balancer', skin: 'default', isBot: true },
];

function createDefaultProfile(id: string, name?: string): PlayerProfile {
  return {
    id,
    name: (name?.trim() || `DRIVER_${id.slice(-4).toUpperCase()}`).slice(0, 16),
    coins: 0,
    unlockedNodes: [],
    loadout: JSON.parse(JSON.stringify(STARTER_LOADOUT)),
    selectedPreset: 'balancer',
    selectedSkin: 'default',
    unlockedSkins: ['default'],
    titles: ['新人ドライバー'],
    selectedTitle: '新人ドライバー',
    rankTier: 'C',
    rankPoints: 20,
    mmr: 1200,
    masterRating: 1500,
    masterPlacementsPlayed: 0,
    masterPlacementWins: 0,
    masterQualified: false,
    stats: {
      pveBestWave: 0,
      pvpWins: 0,
      pvpLosses: 0,
      rankedWins: 0,
      rankedLosses: 0,
      masterWins: 0,
      masterLosses: 0,
      casualWins: 0,
      casualLosses: 0,
      partsBroken: 0,
    },
  };
}

function loadSeason(): LocalSeasonInfo {
  try {
    const raw = localStorage.getItem(SEASON_KEY);
    if (raw) return JSON.parse(raw) as LocalSeasonInfo;
  } catch {
    // ignore
  }
  return { season: 1, seasonStartedAt: new Date().toISOString() };
}

function saveSeason(season: LocalSeasonInfo) {
  try {
    localStorage.setItem(SEASON_KEY, JSON.stringify(season));
  } catch {
    // ignore
  }
}

function saveProfile(p: PlayerProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

export function localGetProfile(playerId: string, name?: string): { profile: PlayerProfile; season: LocalSeasonInfo } {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlayerProfile;
      if (parsed.id === playerId) {
        return { profile: parsed, season: loadSeason() };
      }
    }
  } catch {
    // ignore
  }
  const profile = createDefaultProfile(playerId, name);
  saveProfile(profile);
  return { profile, season: loadSeason() };
}

export function localSaveProfile(params: {
  playerId: string;
  name?: string;
  loadout?: VehicleLoadout;
  selectedPreset?: MasterPresetId;
  selectedSkin?: SkinId;
  selectedTitle?: string;
}): { profile: PlayerProfile } {
  const { profile } = localGetProfile(params.playerId);
  if (typeof params.name === 'string' && params.name.trim()) {
    profile.name = params.name.trim().slice(0, 16);
  }
  if (params.selectedPreset) {
    profile.selectedPreset = params.selectedPreset;
  }
  if (params.selectedSkin && profile.unlockedSkins.includes(params.selectedSkin)) {
    profile.selectedSkin = params.selectedSkin;
  }
  if (params.selectedTitle && profile.titles.includes(params.selectedTitle)) {
    profile.selectedTitle = params.selectedTitle;
  }
  if (params.loadout) {
    const stats = computeVehicleStats(params.loadout, profile.unlockedNodes, false);
    const validArmors = params.loadout.armors
      .filter((a) => {
        const def = ARMOR_CATALOG[a.armorId];
        return def && (!def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId));
      })
      .slice(0, stats.maxArmorCount);
    const validWeapons = params.loadout.weapons
      .filter((w) => {
        const def = WEAPON_CATALOG[w.weaponId];
        return def && (!def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId));
      })
      .slice(0, stats.maxWeaponSlots);
    profile.loadout = {
      armors: validArmors,
      weapons: validWeapons.length > 0 ? validWeapons : [{ slot: 0, weaponId: 'missile_pod' }],
    };
  }
  saveProfile(profile);
  return { profile };
}

export function localUnlockSkill(playerId: string, nodeId: string): { profile: PlayerProfile } {
  const { profile } = localGetProfile(playerId);
  const node = SKILL_NODE_MAP[nodeId];
  if (!node) throw new Error('ノードが見つかりません');
  if (profile.unlockedNodes.includes(nodeId)) return { profile };
  if (node.requires.some((r) => !profile.unlockedNodes.includes(r))) {
    throw new Error('前提ノードを先に解禁してください');
  }
  if (profile.coins < node.cost) throw new Error('コインが不足しています');
  profile.coins -= node.cost;
  profile.unlockedNodes.push(nodeId);
  if (node.bonus.skinUnlock && !profile.unlockedSkins.includes(node.bonus.skinUnlock)) {
    profile.unlockedSkins.push(node.bonus.skinUnlock);
  }
  saveProfile(profile);
  return { profile };
}

export function localRespecSkills(playerId: string): { profile: PlayerProfile; refund: number } {
  const { profile } = localGetProfile(playerId);
  let refund = 0;
  for (const nid of profile.unlockedNodes) {
    const n = SKILL_NODE_MAP[nid];
    if (n) refund += n.cost;
  }
  profile.coins += refund;
  profile.unlockedNodes = [];
  profile.loadout = JSON.parse(JSON.stringify(STARTER_LOADOUT));
  saveProfile(profile);
  return { profile, refund };
}

export function localFinishPvE(params: {
  playerId: string;
  victory: boolean;
  wavesCleared: number;
  bossesCleared: number;
  damageDealt: number;
  partsBroken: number;
  shotsFired: number;
  distanceMoved: number;
  duration: number;
}): { profile: PlayerProfile; result: MatchResultSummary } {
  const { profile } = localGetProfile(params.playerId);
  const coins = calculateCoins({
    mode: 'pve',
    victory: params.victory,
    distanceMoved: params.distanceMoved,
    shotsFired: params.shotsFired,
    damageDealt: params.damageDealt,
    wavesCleared: params.wavesCleared,
    bossesCleared: params.bossesCleared,
  });
  profile.coins += coins.total;
  profile.stats.partsBroken += params.partsBroken;
  if (params.wavesCleared > profile.stats.pveBestWave) {
    profile.stats.pveBestWave = params.wavesCleared;
  }
  const newTitles: string[] = [];
  const newSkins: SkinId[] = [];
  if (params.wavesCleared >= 5 && !profile.titles.includes('アリーナ掃討者')) {
    profile.titles.push('アリーナ掃討者');
    newTitles.push('アリーナ掃討者');
  }
  if (params.bossesCleared >= 1) {
    if (!profile.titles.includes('ボススレイヤー')) {
      profile.titles.push('ボススレイヤー');
      newTitles.push('ボススレイヤー');
    }
    if (!profile.unlockedSkins.includes('crimson_lord')) {
      profile.unlockedSkins.push('crimson_lord');
      newSkins.push('crimson_lord');
    }
  }
  saveProfile(profile);

  return {
    profile,
    result: {
      mode: 'pve',
      victory: params.victory,
      reason: params.victory ? '全ウェーブ制覇！' : `ウェーブ${params.wavesCleared + 1}で撃破された`,
      duration: Math.round(params.duration),
      opponentName: params.bossesCleared > 0 ? 'アリーナボス部隊' : 'スクラップAI部隊',
      opponentIsBot: true,
      opponentTitle: 'PvEアリーナ',
      opponentRank: `WAVE ${params.wavesCleared}`,
      damageDealt: Math.round(params.damageDealt),
      partsBroken: Math.round(params.partsBroken),
      shotsFired: Math.round(params.shotsFired),
      distanceMoved: Math.round(params.distanceMoved),
      wavesCleared: params.wavesCleared,
      bossesCleared: params.bossesCleared,
      coins,
      newTitles,
      newSkins,
    },
  };
}

function applyRankDelta(tier: RankTier, points: number, delta: number) {
  let idx = RANK_ORDER.indexOf(tier);
  let pts = points + delta;
  let promoted = false;
  let demoted = false;
  if (pts >= 100) {
    if (idx < RANK_ORDER.length - 1) {
      idx += 1;
      pts = pts - 100 + 15;
      promoted = true;
    } else {
      pts = 100;
    }
  } else if (pts < 0) {
    if (idx > 0) {
      idx -= 1;
      pts = Math.max(20, 100 + pts);
      demoted = true;
    } else {
      pts = 0;
    }
  }
  return {
    afterTier: RANK_ORDER[idx],
    afterPoints: Math.max(0, Math.min(100, pts)),
    promoted,
    demoted,
  };
}

export function localFinishDuel(params: {
  playerId: string;
  mode: GameMode;
  victory: boolean;
  isDraw?: boolean;
  opponentName: string;
  damageDealt: number;
  partsBroken: number;
  shotsFired: number;
  distanceMoved: number;
  duration: number;
  zoneActive?: boolean;
}): { profile: PlayerProfile; result: MatchResultSummary } {
  const { profile } = localGetProfile(params.playerId);
  const isDraw = Boolean(params.isDraw);
  const coins = calculateCoins({
    mode: params.mode,
    victory: params.victory,
    distanceMoved: params.distanceMoved,
    shotsFired: params.shotsFired,
    damageDealt: params.damageDealt,
  });
  profile.coins += coins.total;
  profile.stats.partsBroken += params.partsBroken;
  if (params.mode !== 'friend') {
    if (params.victory) profile.stats.pvpWins += 1;
    else if (!isDraw) profile.stats.pvpLosses += 1;
  }

  const newTitles: string[] = [];
  const newSkins: SkinId[] = [];
  if (params.partsBroken >= 2 && !profile.titles.includes('解体職人')) {
    profile.titles.push('解体職人');
    newTitles.push('解体職人');
  }

  let rankChange: MatchResultSummary['rankChange'];
  let ratingChange: MatchResultSummary['ratingChange'];

  if (params.mode === 'ranked' && !coins.afkPenalized && !isDraw) {
    const delta = params.victory ? 28 : -16;
    const beforeTier = profile.rankTier;
    const beforePoints = profile.rankPoints;
    const res = applyRankDelta(beforeTier, beforePoints, delta);
    profile.rankTier = res.afterTier;
    profile.rankPoints = res.afterPoints;
    profile.mmr = Math.max(800, profile.mmr + (params.victory ? 22 : -18));
    if (params.victory) profile.stats.rankedWins += 1;
    else profile.stats.rankedLosses += 1;
    if (profile.rankTier === 'S' && !profile.unlockedSkins.includes('gold_apex')) {
      profile.unlockedSkins.push('gold_apex');
      newSkins.push('gold_apex');
    }
    if (profile.rankTier === 'S+' && !profile.titles.includes('スクラップ王者')) {
      profile.titles.push('スクラップ王者');
      newTitles.push('スクラップ王者');
    }
    rankChange = {
      beforeTier,
      beforePoints,
      afterTier: res.afterTier,
      afterPoints: res.afterPoints,
      promoted: res.promoted,
      demoted: res.demoted,
      deltaPoints: delta,
    };
  } else if (params.mode === 'master' && !coins.afkPenalized && !isDraw) {
    const before = profile.masterRating;
    const isPlacement = profile.masterPlacementsPlayed < MASTER_PLACEMENTS_REQUIRED;
    const delta = params.victory ? (isPlacement ? 24 : 16) : isPlacement ? -18 : -14;
    profile.masterRating = Math.max(1000, before + delta);
    if (isPlacement) {
      profile.masterPlacementsPlayed += 1;
      if (params.victory) profile.masterPlacementWins += 1;
    }
    if (params.victory) profile.stats.masterWins += 1;
    else profile.stats.masterLosses += 1;
    let qualifiedNow = false;
    if (
      !profile.masterQualified &&
      profile.masterPlacementsPlayed >= MASTER_PLACEMENTS_REQUIRED &&
      profile.masterRating >= MASTER_RATING_THRESHOLD
    ) {
      profile.masterQualified = true;
      qualifiedNow = true;
      if (!profile.titles.includes('認定マスター')) {
        profile.titles.push('認定マスター');
        newTitles.push('認定マスター');
      }
      if (!profile.unlockedSkins.includes('crimson_lord')) {
        profile.unlockedSkins.push('crimson_lord');
        newSkins.push('crimson_lord');
      }
    }
    ratingChange = {
      before,
      after: profile.masterRating,
      delta,
      placementProgress:
        profile.masterPlacementsPlayed <= MASTER_PLACEMENTS_REQUIRED
          ? `${profile.masterPlacementsPlayed}/${MASTER_PLACEMENTS_REQUIRED}`
          : undefined,
      qualifiedNow,
    };
  } else if (params.mode === 'casual' && !coins.afkPenalized && !isDraw) {
    if (params.victory) profile.stats.casualWins += 1;
    else profile.stats.casualLosses += 1;
  }

  saveProfile(profile);

  return {
    profile,
    result: {
      mode: params.mode,
      victory: params.victory,
      isDraw,
      reason: isDraw
        ? '同時撃破（引き分け）'
        : params.victory
        ? params.zoneActive
          ? 'ゾーン決着・撃破勝利'
          : '相手の車体を破壊！'
        : params.zoneActive
        ? 'ゾーン決着・敗北'
        : '車体を破壊された',
      duration: Math.round(params.duration),
      opponentName: params.opponentName,
      opponentIsBot: true,
      opponentTitle: 'AIライバル',
      opponentRank: params.mode === 'master' ? `${profile.masterRating}` : params.mode.toUpperCase(),
      damageDealt: Math.round(params.damageDealt),
      partsBroken: Math.round(params.partsBroken),
      shotsFired: Math.round(params.shotsFired),
      distanceMoved: Math.round(params.distanceMoved),
      coins,
      rankChange,
      ratingChange,
      newTitles,
      newSkins,
    },
  };
}

export function localGetRankings(playerId?: string): { season: LocalSeasonInfo; entries: LeaderboardEntry[] } {
  const entries: LeaderboardEntry[] = [...SEED_BOTS];
  if (playerId) {
    const { profile } = localGetProfile(playerId);
    if (profile.masterPlacementsPlayed > 0 || profile.stats.masterWins + profile.stats.masterLosses > 0 || profile.masterQualified) {
      entries.push({
        id: profile.id,
        name: profile.name,
        rating: profile.masterRating,
        wins: profile.stats.masterWins,
        losses: profile.stats.masterLosses,
        title: profile.selectedTitle,
        preset: profile.selectedPreset,
        skin: profile.selectedSkin,
        isBot: false,
      });
    }
  }
  return {
    season: loadSeason(),
    entries: entries.sort((a, b) => b.rating - a.rating),
  };
}

export function localResetSeason(playerId?: string): { season: LocalSeasonInfo; entries: LeaderboardEntry[] } {
  const cur = loadSeason();
  const next: LocalSeasonInfo = { season: cur.season + 1, seasonStartedAt: new Date().toISOString() };
  saveSeason(next);
  if (playerId) {
    const { profile } = localGetProfile(playerId);
    profile.masterRating = Math.round(1500 + (profile.masterRating - 1500) * 0.4);
    profile.masterPlacementsPlayed = 0;
    profile.masterPlacementWins = 0;
    profile.masterQualified = false;
    saveProfile(profile);
  }
  return localGetRankings(playerId);
}

export function pickLocalBotOpponent(mode: GameMode, playerPs: number) {
  const callsign = BOT_CALLSIGNS[Math.floor(Math.random() * BOT_CALLSIGNS.length)];
  const presets: MasterPresetId[] = ['balancer', 'striker', 'juggernaut'];
  const presetId = presets[Math.floor(Math.random() * presets.length)];
  let loadout: VehicleLoadout = JSON.parse(JSON.stringify(MASTER_PRESETS[presetId].loadout));
  if (mode === 'ranked') {
    const candidates = [
      STARTER_LOADOUT,
      { armors: [{ uid: 'lb1', armorId: 'armor_s' as const, col: 2, row: 0, orientation: 'h' as const }], weapons: [{ slot: 0, weaponId: 'missile_pod' as const }] },
      MASTER_PRESETS.balancer.loadout,
      MASTER_PRESETS.juggernaut.loadout,
    ];
    let best = candidates[0];
    let bestDiff = Infinity;
    for (const c of candidates) {
      const ps = computeVehicleStats(c, [], false).powerScore;
      const diff = Math.abs(ps - playerPs);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = c;
      }
    }
    loadout = JSON.parse(JSON.stringify(best));
  }
  return {
    name: `${callsign} [BOT]`,
    loadout,
    normalized: mode !== 'ranked',
  };
}
