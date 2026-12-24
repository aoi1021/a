import { MASTER_PRESETS } from '../shared/catalog.ts';
import { computeVehicleStats } from '../shared/physics.ts';
import type {
  ArenaId,
  FriendRoomSettings,
  FriendRoomState,
  InputState,
  QueueStatus,
} from '../shared/types.ts';
import { buildBotSeat, MatchSeat, MatchSession } from './matchEngine.ts';
import { Store } from './store.ts';

interface ClientConn {
  playerId: string;
  send: (msg: object) => void;
}

interface QueueTicket {
  playerId: string;
  mode: 'ranked' | 'master' | 'casual';
  joinedAt: number;
  powerScore: number;
  mmr: number;
  rating: number;
  send: (msg: object) => void;
}

interface InternalRoom {
  code: string;
  hostId: string;
  settings: FriendRoomSettings;
  members: Map<string, { ready: boolean; conn: ClientConn }>;
  status: 'lobby' | 'playing' | 'result';
  activeMatchId?: string;
}

const ARENA_POOL: ArenaId[] = ['scrap_yard', 'crimson_pit'];

function genRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export class Matchmaker {
  private store: Store;
  private clients = new Map<string, ClientConn>();
  private queues: Record<'ranked' | 'master' | 'casual', QueueTicket[]> = {
    ranked: [],
    master: [],
    casual: [],
  };
  private rooms = new Map<string, InternalRoom>();
  private sessions = new Map<string, MatchSession>();
  private playerSession = new Map<string, string>(); // playerId -> matchId
  private playerRoom = new Map<string, string>(); // playerId -> roomCode
  private matchTick: NodeJS.Timeout;
  private sessionSeq = 1;

  constructor(store: Store) {
    this.store = store;
    this.matchTick = setInterval(() => this.processQueues(), 500);
  }

  registerClient(playerId: string, send: (msg: object) => void) {
    this.clients.set(playerId, { playerId, send });
  }

  unregisterClient(playerId: string) {
    this.cancelQueue(playerId);
    const activeMatchId = this.playerSession.get(playerId);
    if (activeMatchId) {
      const session = this.sessions.get(activeMatchId);
      session?.handleDisconnect(playerId);
      this.playerSession.delete(playerId);
    }
    this.leaveRoom(playerId);
    this.clients.delete(playerId);
  }

  handleInput(playerId: string, input: InputState) {
    const matchId = this.playerSession.get(playerId);
    if (!matchId) return;
    const session = this.sessions.get(matchId);
    session?.setInput(playerId, input);
  }

  // ===== MATCHMAKING QUEUES =====
  joinQueue(playerId: string, mode: 'ranked' | 'master' | 'casual') {
    const client = this.clients.get(playerId);
    if (!client) return;
    this.cancelQueue(playerId);

    const profile = this.store.getOrCreateProfile(playerId);
    const stats = computeVehicleStats(profile.loadout, profile.unlockedNodes, mode !== 'ranked');

    const ticket: QueueTicket = {
      playerId,
      mode,
      joinedAt: Date.now(),
      powerScore: stats.powerScore,
      mmr: profile.mmr,
      rating: profile.masterRating,
      send: client.send,
    };

    this.queues[mode].push(ticket);
    this.sendQueueStatus(ticket);
  }

  cancelQueue(playerId: string) {
    for (const mode of ['ranked', 'master', 'casual'] as const) {
      this.queues[mode] = this.queues[mode].filter((t) => t.playerId !== playerId);
    }
  }

  private getBandInfo(ticket: QueueTicket) {
    const elapsed = (Date.now() - ticket.joinedAt) / 1000;
    const steps = Math.floor(elapsed / 2);
    const psBandPct = Math.min(40, 8 + steps * 4); // Starts at ±8% as required!
    const mmrBand = Math.min(600, 140 + steps * 65);
    const botFallbackAt = ticket.mode === 'casual' ? 5 : 7;
    return { elapsed, psBandPct, mmrBand, botFallbackAt };
  }

  private sendQueueStatus(ticket: QueueTicket) {
    const { elapsed, psBandPct, mmrBand, botFallbackAt } = this.getBandInfo(ticket);
    const status: QueueStatus = {
      mode: ticket.mode,
      elapsed: Math.round(elapsed),
      psBandPct,
      mmrBand,
      searching: true,
      botFallbackAt,
    };
    ticket.send({ type: 'queue_status', status });
  }

  private processQueues() {
    for (const mode of ['ranked', 'master', 'casual'] as const) {
      const q = this.queues[mode];
      const matched = new Set<string>();

      for (let i = 0; i < q.length; i++) {
        const a = q[i];
        if (matched.has(a.playerId)) continue;
        const bandA = this.getBandInfo(a);

        // Try finding a real opponent first
        let found: QueueTicket | undefined;
        for (let j = i + 1; j < q.length; j++) {
          const b = q[j];
          if (matched.has(b.playerId)) continue;
          const bandB = this.getBandInfo(b);

          if (mode === 'ranked') {
            const maxPsPct = Math.max(bandA.psBandPct, bandB.psBandPct) / 100;
            const psDiff = Math.abs(a.powerScore - b.powerScore);
            const psBase = Math.max(100, (a.powerScore + b.powerScore) / 2);
            const mmrOk = Math.abs(a.mmr - b.mmr) <= Math.max(bandA.mmrBand, bandB.mmrBand);
            if (psDiff <= psBase * maxPsPct && mmrOk) {
              found = b;
              break;
            }
          } else if (mode === 'master') {
            const rDiff = Math.abs(a.rating - b.rating);
            if (rDiff <= Math.max(bandA.mmrBand, bandB.mmrBand)) {
              found = b;
              break;
            }
          } else {
            // Casual: relaxed hidden MMR matching
            if (Math.abs(a.mmr - b.mmr) <= Math.max(bandA.mmrBand, bandB.mmrBand) + 120) {
              found = b;
              break;
            }
          }
        }

        if (found) {
          matched.add(a.playerId);
          matched.add(found.playerId);
          this.launchPvPSession(mode, a, found);
        } else if (bandA.elapsed >= bandA.botFallbackAt) {
          matched.add(a.playerId);
          this.launchBotFallbackSession(mode, a);
        } else {
          this.sendQueueStatus(a);
        }
      }

      this.queues[mode] = q.filter((t) => !matched.has(t.playerId));
    }
  }

  private buildPlayerSeat(playerId: string, mode: 'ranked' | 'master' | 'casual' | 'friend', progressionEnabled: boolean, send: (msg: object) => void): MatchSeat {
    const profile = this.store.getOrCreateProfile(playerId);
    const normalized = mode === 'master' || mode === 'casual' || (mode === 'friend' && !progressionEnabled);
    const loadout = normalized
      ? JSON.parse(JSON.stringify(MASTER_PRESETS[profile.selectedPreset].loadout))
      : JSON.parse(JSON.stringify(profile.loadout));
    const rankLabel =
      mode === 'master'
        ? `${profile.masterRating}`
        : mode === 'ranked'
        ? `${profile.rankTier}`
        : mode === 'friend'
        ? progressionEnabled
          ? '育成ON'
          : '正規化'
        : 'CASUAL';

    return {
      playerId,
      name: profile.name,
      isBot: false,
      skinId: profile.selectedSkin,
      title: profile.selectedTitle,
      rankLabel,
      loadout,
      unlockedNodes: normalized ? [] : [...profile.unlockedNodes],
      normalized,
      send,
    };
  }

  private launchPvPSession(mode: 'ranked' | 'master' | 'casual', a: QueueTicket, b: QueueTicket) {
    const arenaId = ARENA_POOL[Math.floor(Math.random() * ARENA_POOL.length)];
    const id = `m_${this.sessionSeq++}`;
    const seat0 = this.buildPlayerSeat(a.playerId, mode, mode === 'ranked', a.send);
    const seat1 = this.buildPlayerSeat(b.playerId, mode, mode === 'ranked', b.send);

    const session = new MatchSession(
      {
        id,
        mode,
        arenaId,
        timeLimit: 180,
        seats: [seat0, seat1],
        onEnd: (sid) => this.cleanupSession(sid),
      },
      this.store
    );
    this.sessions.set(id, session);
    this.playerSession.set(a.playerId, id);
    this.playerSession.set(b.playerId, id);
    session.start();
  }

  private launchBotFallbackSession(mode: 'ranked' | 'master' | 'casual', a: QueueTicket) {
    const arenaId = ARENA_POOL[Math.floor(Math.random() * ARENA_POOL.length)];
    const id = `m_${this.sessionSeq++}`;
    const seat0 = this.buildPlayerSeat(a.playerId, mode, mode === 'ranked', a.send);
    const seat1 = buildBotSeat({
      mode,
      targetPowerScore: a.powerScore,
      targetRating: a.rating,
    });

    const session = new MatchSession(
      {
        id,
        mode,
        arenaId,
        timeLimit: 180,
        seats: [seat0, seat1],
        onEnd: (sid) => this.cleanupSession(sid),
      },
      this.store
    );
    this.sessions.set(id, session);
    this.playerSession.set(a.playerId, id);
    session.start();
  }

  private cleanupSession(sessionId: string) {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    for (const s of session.seats) {
      if (!s.isBot && this.playerSession.get(s.playerId) === sessionId) {
        this.playerSession.delete(s.playerId);
      }
    }
    if (session.roomCode) {
      const room = this.rooms.get(session.roomCode);
      if (room) {
        room.status = 'lobby';
        room.activeMatchId = undefined;
        for (const m of room.members.values()) m.ready = false;
        this.broadcastRoomState(room);
      }
    }
    this.sessions.delete(sessionId);
  }

  // ===== FRIEND ROOMS (same MatchSession engine!) =====
  createRoom(playerId: string) {
    const client = this.clients.get(playerId);
    if (!client) return;
    this.leaveRoom(playerId);

    let code = genRoomCode();
    while (this.rooms.has(code)) code = genRoomCode();

    const room: InternalRoom = {
      code,
      hostId: playerId,
      settings: {
        arenaId: 'scrap_yard',
        timeLimit: 180,
        progressionEnabled: true,
      },
      members: new Map([[playerId, { ready: true, conn: client }]]),
      status: 'lobby',
    };
    this.rooms.set(code, room);
    this.playerRoom.set(playerId, code);
    this.broadcastRoomState(room);
  }

  joinRoom(playerId: string, rawCode: string) {
    const client = this.clients.get(playerId);
    if (!client) return;
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      client.send({ type: 'room_error', message: `ルーム「${code}」が見つかりません。` });
      return;
    }
    if (room.members.size >= 2 && !room.members.has(playerId)) {
      client.send({ type: 'room_error', message: 'このルームは満員です（1v1）。' });
      return;
    }
    this.leaveRoom(playerId);
    room.members.set(playerId, { ready: false, conn: client });
    this.playerRoom.set(playerId, code);
    this.broadcastRoomState(room);
  }

  leaveRoom(playerId: string) {
    const code = this.playerRoom.get(playerId);
    if (!code) return;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return;
    room.members.delete(playerId);
    if (room.members.size === 0) {
      this.rooms.delete(code);
      return;
    }
    if (room.hostId === playerId) {
      const nextHost = room.members.keys().next().value;
      if (nextHost) room.hostId = nextHost;
    }
    this.broadcastRoomState(room);
  }

  updateRoomSettings(playerId: string, settings: Partial<FriendRoomSettings>) {
    const code = this.playerRoom.get(playerId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.hostId !== playerId) return;
    room.settings = { ...room.settings, ...settings };
    this.broadcastRoomState(room);
  }

  toggleRoomReady(playerId: string) {
    const code = this.playerRoom.get(playerId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const m = room.members.get(playerId);
    if (!m) return;
    m.ready = !m.ready;
    this.broadcastRoomState(room);
  }

  startRoomMatch(playerId: string, allowBotTest = false) {
    const code = this.playerRoom.get(playerId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room || room.hostId !== playerId) return;
    if (room.status === 'playing') return;

    const list = Array.from(room.members.entries());
    if (list.length < 2 && !allowBotTest) {
      room.members.get(playerId)?.conn.send({
        type: 'room_error',
        message: '対戦相手が参加するまで待つか、「AIスパーリングで開始」を選んでください。',
      });
      return;
    }

    const [p0Id, m0] = list[0];
    const seat0 = this.buildPlayerSeat(p0Id, 'friend', room.settings.progressionEnabled, m0.conn.send);
    let seat1: MatchSeat;
    if (list.length >= 2) {
      const [p1Id, m1] = list[1];
      seat1 = this.buildPlayerSeat(p1Id, 'friend', room.settings.progressionEnabled, m1.conn.send);
    } else {
      const p0Stats = computeVehicleStats(seat0.loadout, seat0.unlockedNodes, seat0.normalized);
      seat1 = buildBotSeat({
        mode: 'friend',
        targetPowerScore: p0Stats.powerScore,
        targetRating: 1500,
      });
      seat1.normalized = !room.settings.progressionEnabled;
      seat1.rankLabel = room.settings.progressionEnabled ? 'AI / 育成' : 'AI / 正規化';
    }

    const id = `m_${this.sessionSeq++}`;
    const session = new MatchSession(
      {
        id,
        mode: 'friend',
        arenaId: room.settings.arenaId,
        timeLimit: room.settings.timeLimit,
        roomCode: room.code,
        seats: [seat0, seat1],
        onEnd: (sid) => this.cleanupSession(sid),
      },
      this.store
    );
    room.status = 'playing';
    room.activeMatchId = id;
    this.sessions.set(id, session);
    this.playerSession.set(seat0.playerId, id);
    if (!seat1.isBot) this.playerSession.set(seat1.playerId, id);
    this.broadcastRoomState(room);
    session.start();
  }

  private broadcastRoomState(room: InternalRoom) {
    const members = Array.from(room.members.entries()).map(([id, m]) => {
      const p = this.store.getOrCreateProfile(id);
      const stats = computeVehicleStats(p.loadout, p.unlockedNodes, !room.settings.progressionEnabled);
      return {
        id,
        name: p.name,
        ready: m.ready,
        isHost: id === room.hostId,
        powerScore: stats.powerScore,
        preset: p.selectedPreset,
        skin: p.selectedSkin,
        title: p.selectedTitle,
        rankLabel: p.rankTier,
      };
    });

    const state: FriendRoomState = {
      code: room.code,
      hostId: room.hostId,
      settings: room.settings,
      members,
      status: room.status,
    };

    for (const m of room.members.values()) {
      m.conn.send({ type: 'room_state', room: state });
    }
  }

  dispose() {
    clearInterval(this.matchTick);
    for (const s of this.sessions.values()) s.stop();
  }
}
