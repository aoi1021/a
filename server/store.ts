import fs from 'node:fs';
import path from 'node:path';
import {
  MASTER_PLACEMENTS_REQUIRED,
  MASTER_RATING_THRESHOLD,
  RANK_ORDER,
  STARTER_LOADOUT,
} from '../shared/catalog.ts';
import type {
  LeaderboardEntry,
  MasterPresetId,
  PlayerProfile,
  RankTier,
  SkinId,
} from '../shared/types.ts';

interface DatabaseSchema {
  season: number;
  seasonStartedAt: string;
  profiles: Record<string, PlayerProfile>;
}

const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'db.json');

const SEED_BOTS: LeaderboardEntry[] = [
  { id: 'bot_apex_1', name: 'KRONOS_V', rating: 1742, wins: 48, losses: 19, title: '鉄の覇者', preset: 'juggernaut', skin: 'crimson_lord', isBot: true },
  { id: 'bot_apex_2', name: 'ZERO_DRIFT', rating: 1688, wins: 41, losses: 20, title: 'ドリフト職人', preset: 'striker', skin: 'cobalt_ace', isBot: true },
  { id: 'bot_apex_3', name: 'ASH_REAPER', rating: 1635, wins: 33, losses: 18, title: '砲撃マスター', preset: 'balancer', skin: 'gold_apex', isBot: true },
  { id: 'bot_apex_4', name: 'VOLT_HOUND', rating: 1589, wins: 29, losses: 21, title: '解体屋の星', preset: 'striker', skin: 'rust_raider', isBot: true },
  { id: 'bot_apex_5', name: 'IRON_WALL', rating: 1544, wins: 24, losses: 19, title: '鋼鉄の盾', preset: 'juggernaut', skin: 'default', isBot: true },
  { id: 'bot_apex_6', name: 'RUST_VIPER', rating: 1512, wins: 18, losses: 17, title: '新鋭ドライバー', preset: 'balancer', skin: 'rust_raider', isBot: true },
  { id: 'bot_apex_7', name: 'SCRAP_ACE', rating: 1468, wins: 15, losses: 19, title: 'スクラップ兵', preset: 'balancer', skin: 'default', isBot: true },
];

export class Store {
  private db: DatabaseSchema;

  constructor() {
    this.db = this.load();
  }

  private load(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf-8');
        return JSON.parse(raw) as DatabaseSchema;
      }
    } catch (err) {
      console.error('Failed to load DB, initializing fresh:', err);
    }
    return {
      season: 1,
      seasonStartedAt: new Date().toISOString(),
      profiles: {},
    };
  }

  private save() {
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_PATH, JSON.stringify(this.db, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save DB:', err);
    }
  }

  getSeasonInfo() {
    return {
      season: this.db.season,
      seasonStartedAt: this.db.seasonStartedAt,
    };
  }

  createDefaultProfile(id: string, name?: string): PlayerProfile {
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

  getOrCreateProfile(id: string, name?: string): PlayerProfile {
    let p = this.db.profiles[id];
    if (!p) {
      p = this.createDefaultProfile(id, name);
      this.db.profiles[id] = p;
      this.save();
    }
    return p;
  }

  getProfile(id: string): PlayerProfile | undefined {
    return this.db.profiles[id];
  }

  updateProfile(id: string, patch: Partial<PlayerProfile>): PlayerProfile {
    const p = this.getOrCreateProfile(id);
    Object.assign(p, patch);
    this.save();
    return p;
  }

  commit() {
    this.save();
  }

  getLeaderboard(): LeaderboardEntry[] {
    const entries: LeaderboardEntry[] = [...SEED_BOTS];
    for (const p of Object.values(this.db.profiles)) {
      if (p.masterPlacementsPlayed > 0 || p.stats.masterWins + p.stats.masterLosses > 0 || p.masterQualified) {
        entries.push({
          id: p.id,
          name: p.name,
          rating: p.masterRating,
          wins: p.stats.masterWins,
          losses: p.stats.masterLosses,
          title: p.selectedTitle,
          preset: p.selectedPreset,
          skin: p.selectedSkin,
          isBot: false,
        });
      }
    }
    return entries.sort((a, b) => b.rating - a.rating);
  }

  resetSeason() {
    this.db.season += 1;
    this.db.seasonStartedAt = new Date().toISOString();
    // Soft reset ratings toward 1500
    for (const p of Object.values(this.db.profiles)) {
      p.masterRating = Math.round(1500 + (p.masterRating - 1500) * 0.4);
      p.masterPlacementsPlayed = 0;
      p.masterPlacementWins = 0;
      p.masterQualified = false;
    }
    this.save();
    return this.getSeasonInfo();
  }

  grantTitle(p: PlayerProfile, title: string): boolean {
    if (!p.titles.includes(title)) {
      p.titles.push(title);
      return true;
    }
    return false;
  }

  grantSkin(p: PlayerProfile, skin: SkinId): boolean {
    if (!p.unlockedSkins.includes(skin)) {
      p.unlockedSkins.push(skin);
      return true;
    }
    return false;
  }
}

export function applyRankDelta(
  tier: RankTier,
  points: number,
  delta: number
): {
  afterTier: RankTier;
  afterPoints: number;
  promoted: boolean;
  demoted: boolean;
} {
  let idx = RANK_ORDER.indexOf(tier);
  let pts = points + delta;
  let promoted = false;
  let demoted = false;

  if (pts >= 100) {
    if (idx < RANK_ORDER.length - 1) {
      idx += 1;
      pts = pts - 100 + 15; // slight promotion cushion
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

export function applyEloDelta(rating: number, opponentRating: number, victory: boolean, isPlacement: boolean): number {
  const k = isPlacement ? 42 : 28;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - rating) / 400));
  const score = victory ? 1 : 0;
  return Math.round(k * (score - expected));
}

export function checkMasterQualification(p: PlayerProfile): boolean {
  if (p.masterPlacementsPlayed >= MASTER_PLACEMENTS_REQUIRED && p.masterRating >= MASTER_RATING_THRESHOLD) {
    if (!p.masterQualified) {
      p.masterQualified = true;
      return true;
    }
  }
  return false;
}

export function getPresetLabel(preset: MasterPresetId): string {
  if (preset === 'striker') return 'ストライカー';
  if (preset === 'juggernaut') return 'ジャガーノート';
  return 'バランサー';
}
