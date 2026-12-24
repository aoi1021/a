import { computeAIInput } from '../shared/ai.ts';
import { ARENAS } from '../shared/arenas.ts';
import {
  BOT_CALLSIGNS,
  MASTER_PLACEMENTS_REQUIRED,
  MASTER_PRESETS,
} from '../shared/catalog.ts';
import {
  calculateCoins,
  computeVehicleStats,
  createInitialZone,
  createVehicleEntity,
  stepSimulation,
} from '../shared/physics.ts';
import type {
  ArenaId,
  CombatEvent,
  GameMode,
  InputState,
  MasterPresetId,
  MatchResultSummary,
  MatchSnapshot,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';
import {
  applyEloDelta,
  applyRankDelta,
  checkMasterQualification,
  Store,
} from './store.ts';

export interface MatchSeat {
  playerId: string;
  name: string;
  isBot: boolean;
  skinId: SkinId;
  title: string;
  rankLabel: string;
  loadout: VehicleLoadout;
  unlockedNodes: string[];
  normalized: boolean;
  botSkill?: number;
  opponentRatingSeed?: number;
  send: (msg: object) => void;
}

export interface MatchSessionConfig {
  id: string;
  mode: GameMode;
  arenaId: ArenaId;
  timeLimit: number;
  roomCode?: string;
  seats: [MatchSeat, MatchSeat];
  onEnd?: (sessionId: string) => void;
}

const TICK_RATE = 30;
const DT = 1 / TICK_RATE;

export class MatchSession {
  readonly id: string;
  readonly mode: GameMode;
  readonly arenaId: ArenaId;
  readonly timeLimit: number;
  readonly roomCode?: string;
  readonly seats: [MatchSeat, MatchSeat];
  private store: Store;
  private onEnd?: (sessionId: string) => void;
  private state: MatchSnapshot;
  private inputs: Record<string, InputState> = {};
  private pendingEvents: CombatEvent[] = [];
  private timer: NodeJS.Timeout | null = null;
  private ended = false;
  private snapshotCounter = 0;

  constructor(config: MatchSessionConfig, store: Store) {
    this.id = config.id;
    this.mode = config.mode;
    this.arenaId = config.arenaId;
    this.timeLimit = config.timeLimit;
    this.roomCode = config.roomCode;
    this.seats = config.seats;
    this.store = store;
    this.onEnd = config.onEnd;

    const arena = ARENAS[this.arenaId];
    const v0 = createVehicleEntity({
      id: config.seats[0].playerId,
      name: config.seats[0].name,
      team: 0,
      isBot: config.seats[0].isBot,
      skinId: config.seats[0].skinId,
      title: config.seats[0].title,
      rankLabel: config.seats[0].rankLabel,
      x: arena.spawns[0].x,
      y: arena.spawns[0].y,
      angle: arena.spawns[0].angle,
      loadout: config.seats[0].loadout,
      unlockedNodes: config.seats[0].unlockedNodes,
      normalized: config.seats[0].normalized,
    });
    const v1 = createVehicleEntity({
      id: config.seats[1].playerId,
      name: config.seats[1].name,
      team: 1,
      isBot: config.seats[1].isBot,
      skinId: config.seats[1].skinId,
      title: config.seats[1].title,
      rankLabel: config.seats[1].rankLabel,
      x: arena.spawns[1].x,
      y: arena.spawns[1].y,
      angle: arena.spawns[1].angle,
      loadout: config.seats[1].loadout,
      unlockedNodes: config.seats[1].unlockedNodes,
      normalized: config.seats[1].normalized,
    });

    this.state = {
      tick: 0,
      timeElapsed: 0,
      timeLimit: config.timeLimit,
      zone: createInitialZone(arena),
      arenaId: config.arenaId,
      vehicles: [v0, v1],
      projectiles: [],
      events: [],
      phase: 'countdown',
      countdown: 2.5,
    };
  }

  start() {
    for (const s of this.seats) {
      if (!s.isBot) {
        s.send({
          type: 'match_start',
          matchId: this.id,
          mode: this.mode,
          arenaId: this.arenaId,
          timeLimit: this.timeLimit,
          roomCode: this.roomCode,
          yourId: s.playerId,
          normalized: s.normalized,
          opponent: (() => {
            const opp = this.seats.find((o) => o.playerId !== s.playerId)!;
            return {
              name: opp.name,
              isBot: opp.isBot,
              title: opp.title,
              rankLabel: opp.rankLabel,
              skinId: opp.skinId,
            };
          })(),
        });
      }
    }

    this.broadcastSnapshot();
    this.timer = setInterval(() => this.tick(), 1000 / TICK_RATE);
  }

  setInput(playerId: string, input: InputState) {
    this.inputs[playerId] = input;
  }

  handleDisconnect(playerId: string) {
    if (this.ended) return;
    // Surrender disconnected player so match finishes cleanly
    const v = this.state.vehicles.find((u) => u.id === playerId);
    if (v && v.alive) {
      v.hp = 0;
      v.alive = false;
      this.state.phase = 'ended';
      this.finishMatch('相手が切断したため決着');
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick() {
    if (this.ended) return;
    const arena = ARENAS[this.arenaId];

    // Update AI inputs for bot seats
    for (const seat of this.seats) {
      if (seat.isBot) {
        const botVehicle = this.state.vehicles.find((v) => v.id === seat.playerId);
        if (botVehicle && botVehicle.alive) {
          this.inputs[seat.playerId] = computeAIInput(
            botVehicle,
            this.state,
            arena,
            seat.botSkill ?? 0.72
          );
        }
      }
    }

    const evs = stepSimulation(this.state, arena, this.inputs, DT, { isPvE: false });
    if (evs.length > 0) {
      this.pendingEvents.push(...evs);
    }

    this.snapshotCounter += 1;
    // Broadcast at ~20Hz or immediately on important events / end
    if (
      this.state.phase === 'ended' ||
      this.snapshotCounter % 2 === 0 ||
      this.pendingEvents.some((e) => e.type === 'explosion' || e.type === 'break_weapon' || e.type === 'break_armor')
    ) {
      this.broadcastSnapshot();
    }

    if (this.state.phase === 'ended') {
      this.finishMatch();
    }
  }

  private broadcastSnapshot() {
    const snap: MatchSnapshot = {
      ...this.state,
      events: this.pendingEvents.splice(0, this.pendingEvents.length),
    };
    for (const seat of this.seats) {
      if (!seat.isBot) {
        seat.send({
          type: 'match_snapshot',
          snapshot: snap,
        });
      }
    }
  }

  private finishMatch(customReason?: string) {
    if (this.ended) return;
    this.ended = true;
    this.stop();

    const [v0, v1] = this.state.vehicles;
    const [s0, s1] = this.seats;
    const isDraw = !v0.alive && !v1.alive;

    const pairs: Array<[MatchSeat, MatchSeat, typeof v0, typeof v1]> = [
      [s0, s1, v0, v1],
      [s1, s0, v1, v0],
    ];

    for (const [meSeat, oppSeat, myV, oppV] of pairs) {
      if (meSeat.isBot) continue;

      const profile = this.store.getOrCreateProfile(meSeat.playerId);
      const victory = !isDraw && myV.alive && !oppV.alive;
      const reason =
        customReason ??
        (isDraw
          ? '同時撃破（引き分け）'
          : victory
          ? this.state.zone.active
            ? 'ゾーン決着・撃破勝利'
            : '相手の車体を破壊！'
          : this.state.zone.active
          ? 'ゾーン決着・敗北'
          : '車体を破壊された');

      const coins = calculateCoins({
        mode: this.mode,
        victory,
        distanceMoved: myV.distanceMoved,
        shotsFired: myV.shotsFired,
        damageDealt: myV.damageDealt,
      });

      profile.coins += coins.total;
      profile.stats.partsBroken += myV.partsDestroyed;
      if (this.mode !== 'friend') {
        if (victory) profile.stats.pvpWins += 1;
        else if (!isDraw) profile.stats.pvpLosses += 1;
      }

      const newTitles: string[] = [];
      const newSkins: SkinId[] = [];

      if (myV.partsDestroyed >= 2 && this.store.grantTitle(profile, '解体職人')) {
        newTitles.push('解体職人');
      }

      let rankChange: MatchResultSummary['rankChange'];
      let ratingChange: MatchResultSummary['ratingChange'];

      if (this.mode === 'ranked' && !coins.afkPenalized && !isDraw) {
        const beforeTier = profile.rankTier;
        const beforePoints = profile.rankPoints;
        const delta = victory ? 28 : -16;
        const res = applyRankDelta(beforeTier, beforePoints, delta);
        profile.rankTier = res.afterTier;
        profile.rankPoints = res.afterPoints;
        profile.mmr = Math.max(800, profile.mmr + (victory ? 22 : -18));
        if (victory) profile.stats.rankedWins += 1;
        else profile.stats.rankedLosses += 1;

        if (profile.rankTier === 'S' && this.store.grantSkin(profile, 'gold_apex')) {
          newSkins.push('gold_apex');
        }
        if (profile.rankTier === 'S+' && this.store.grantTitle(profile, 'スクラップ王者')) {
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
      } else if (this.mode === 'master' && !coins.afkPenalized && !isDraw) {
        const oppProfile = oppSeat.isBot ? undefined : this.store.getProfile(oppSeat.playerId);
        const oppRating = oppProfile?.masterRating ?? oppSeat.opponentRatingSeed ?? 1500;
        const before = profile.masterRating;
        const isPlacement = profile.masterPlacementsPlayed < MASTER_PLACEMENTS_REQUIRED;
        const delta = applyEloDelta(before, oppRating, victory, isPlacement);
        profile.masterRating = Math.max(1000, before + delta);

        if (isPlacement) {
          profile.masterPlacementsPlayed += 1;
          if (victory) profile.masterPlacementWins += 1;
        }
        if (victory) profile.stats.masterWins += 1;
        else profile.stats.masterLosses += 1;

        const qualifiedNow = checkMasterQualification(profile);
        if (qualifiedNow) {
          if (this.store.grantTitle(profile, '認定マスター')) newTitles.push('認定マスター');
          if (this.store.grantSkin(profile, 'crimson_lord')) newSkins.push('crimson_lord');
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
      } else if (this.mode === 'casual' && !coins.afkPenalized && !isDraw) {
        if (victory) profile.stats.casualWins += 1;
        else profile.stats.casualLosses += 1;
        // Hidden MMR nudges quietly even in casual
        profile.mmr = Math.max(800, profile.mmr + (victory ? 12 : -10));
      }

      this.store.commit();

      const result: MatchResultSummary = {
        mode: this.mode,
        victory,
        isDraw,
        reason,
        duration: Math.round(this.state.timeElapsed),
        opponentName: oppSeat.name,
        opponentIsBot: oppSeat.isBot,
        opponentTitle: oppSeat.title,
        opponentRank: oppSeat.rankLabel,
        damageDealt: Math.round(myV.damageDealt),
        partsBroken: myV.partsDestroyed,
        shotsFired: myV.shotsFired,
        distanceMoved: Math.round(myV.distanceMoved),
        coins,
        rankChange,
        ratingChange,
        newTitles,
        newSkins,
        roomCode: this.roomCode,
      };

      meSeat.send({
        type: 'match_end',
        result,
        profile,
      });
    }

    this.onEnd?.(this.id);
  }
}

export function buildBotSeat(params: {
  mode: GameMode;
  targetPowerScore: number;
  targetRating: number;
  opponentPreset?: MasterPresetId;
}): MatchSeat {
  const callsign = BOT_CALLSIGNS[Math.floor(Math.random() * BOT_CALLSIGNS.length)];
  const presets: MasterPresetId[] = ['balancer', 'striker', 'juggernaut'];
  const presetId = presets[Math.floor(Math.random() * presets.length)];
  const skins: SkinId[] = ['default', 'rust_raider', 'cobalt_ace', 'gold_apex'];
  const skinId = skins[Math.floor(Math.random() * skins.length)];

  let loadout: VehicleLoadout = JSON.parse(JSON.stringify(MASTER_PRESETS[presetId].loadout));
  let unlockedNodes: string[] = [];
  let normalized = true;
  let rankLabel = 'CASUAL';
  let title = 'AIライバル';
  let botSkill = 0.65;

  if (params.mode === 'ranked') {
    normalized = false;
    rankLabel = 'BOT';
    title = 'AIランカー';
    botSkill = 0.72;
    // Match bot loadout closely to target power score (±8% band!)
    const starterLoadout: VehicleLoadout = {
      armors: [],
      weapons: [{ slot: 0, weaponId: 'missile_pod' }],
    };
    const lightLoadout: VehicleLoadout = {
      armors: [{ uid: 'b1', armorId: 'armor_s', col: 2, row: 0, orientation: 'h' }],
      weapons: [{ slot: 0, weaponId: 'missile_pod' }],
    };
    const medLoadout: VehicleLoadout = JSON.parse(JSON.stringify(MASTER_PRESETS.balancer.loadout));
    const heavyLoadout: VehicleLoadout = JSON.parse(JSON.stringify(MASTER_PRESETS.juggernaut.loadout));
    const candidates = [starterLoadout, lightLoadout, medLoadout, heavyLoadout];
    let best = candidates[0];
    let bestDiff = Infinity;
    for (const c of candidates) {
      const ps = computeVehicleStats(c, [], false).powerScore;
      const diff = Math.abs(ps - params.targetPowerScore);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = c;
      }
    }
    loadout = best;
    if (params.targetPowerScore > 260) {
      unlockedNodes = ['a_unlock_s', 'a_unlock_m', 'w_unlock_mg', 'a_hp_1'];
    }
  } else if (params.mode === 'master') {
    normalized = true;
    rankLabel = `${Math.max(1350, params.targetRating + Math.floor((Math.random() - 0.5) * 160))}`;
    title = '正規化マスター';
    botSkill = 0.82;
  }

  return {
    playerId: `bot_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    name: `${callsign} [BOT]`,
    isBot: true,
    skinId,
    title,
    rankLabel,
    loadout,
    unlockedNodes,
    normalized,
    botSkill,
    opponentRatingSeed: params.targetRating + Math.floor((Math.random() - 0.5) * 120),
    send: () => {},
  };
}
