import type {
  FriendRoomSettings,
  GameMode,
  InputState,
  LeaderboardEntry,
  MasterPresetId,
  MatchResultSummary,
  PlayerProfile,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';
import {
  localFinishDuel,
  localFinishPvE,
  localGetProfile,
  localGetRankings,
  localResetSeason,
  localRespecSkills,
  localSaveProfile,
  localUnlockSkill,
} from './localBackend.ts';

export interface SeasonInfo {
  season: number;
  seasonStartedAt: string;
}

let isStaticMode = false;
let lastPlayerId: string | undefined;

export function getIsStaticMode(): boolean {
  return isStaticMode;
}

async function fetchJson(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok || !ct.includes('application/json')) {
    const err = new Error(`HTTP ${res.status}`) as Error & { isStatic?: boolean; status?: number };
    err.status = res.status;
    if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
      err.isStatic = true;
    }
    throw err;
  }
  return res.json();
}

export async function apiFetchProfile(
  playerId: string,
  name?: string
): Promise<{ profile: PlayerProfile; season: SeasonInfo; staticMode: boolean }> {
  lastPlayerId = playerId;
  try {
    const data = await fetchJson('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, name }),
    });
    isStaticMode = false;
    return { ...data, staticMode: false };
  } catch {
    isStaticMode = true;
    const data = localGetProfile(playerId, name);
    return { ...data, staticMode: true };
  }
}

export async function apiSaveProfile(params: {
  playerId: string;
  name?: string;
  loadout?: VehicleLoadout;
  selectedPreset?: MasterPresetId;
  selectedSkin?: SkinId;
  selectedTitle?: string;
}): Promise<{ profile: PlayerProfile }> {
  if (isStaticMode) return localSaveProfile(params);
  try {
    return await fetchJson('/api/profile/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    isStaticMode = true;
    return localSaveProfile(params);
  }
}

export async function apiUnlockSkill(playerId: string, nodeId: string): Promise<{ profile: PlayerProfile }> {
  if (isStaticMode) return localUnlockSkill(playerId, nodeId);
  try {
    return await fetchJson('/api/skill/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, nodeId }),
    });
  } catch (err) {
    const e = err as { status?: number; isStatic?: boolean };
    if (e.isStatic) {
      isStaticMode = true;
      return localUnlockSkill(playerId, nodeId);
    }
    throw err;
  }
}

export async function apiRespecSkills(playerId: string): Promise<{ profile: PlayerProfile; refund: number }> {
  if (isStaticMode) return localRespecSkills(playerId);
  try {
    return await fetchJson('/api/skill/respec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId }),
    });
  } catch {
    isStaticMode = true;
    return localRespecSkills(playerId);
  }
}

export async function apiFinishPvE(params: {
  playerId: string;
  victory: boolean;
  wavesCleared: number;
  bossesCleared: number;
  damageDealt: number;
  partsBroken: number;
  shotsFired: number;
  distanceMoved: number;
  duration: number;
}): Promise<{ profile: PlayerProfile; result: MatchResultSummary }> {
  if (isStaticMode) return localFinishPvE(params);
  try {
    return await fetchJson('/api/pve/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    isStaticMode = true;
    return localFinishPvE(params);
  }
}

export function apiFinishLocalDuel(params: {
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
  return localFinishDuel(params);
}

export async function apiGetRankings(): Promise<{ season: SeasonInfo; entries: LeaderboardEntry[] }> {
  if (isStaticMode) return localGetRankings(lastPlayerId);
  try {
    return await fetchJson('/api/rankings');
  } catch {
    isStaticMode = true;
    return localGetRankings(lastPlayerId);
  }
}

export async function apiResetSeason(): Promise<{ season: SeasonInfo; entries: LeaderboardEntry[] }> {
  if (isStaticMode) return localResetSeason(lastPlayerId);
  try {
    return await fetchJson('/api/season/reset', { method: 'POST' });
  } catch {
    isStaticMode = true;
    return localResetSeason(lastPlayerId);
  }
}

export type ServerMessage = Record<string, unknown> & { type: string };

export class GameSocket {
  private ws: WebSocket | null = null;
  private listeners = new Set<(msg: ServerMessage) => void>();
  private playerId: string;
  private playerName: string;
  private reconnectTimer: number | null = null;
  private closedManually = false;

  constructor(playerId: string, playerName: string) {
    this.playerId = playerId;
    this.playerName = playerName;
  }

  connect() {
    if (isStaticMode) return;
    this.closedManually = false;
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.send({ type: 'hello', playerId: this.playerId, name: this.playerName });
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        for (const fn of this.listeners) fn(msg);
      } catch {
        // ignore bad payload
      }
    };

    ws.onclose = () => {
      if (!this.closedManually && !isStaticMode) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    };
  }

  onMessage(fn: (msg: ServerMessage) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  send(msg: object) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  joinQueue(mode: 'ranked' | 'master' | 'casual') {
    this.send({ type: 'queue_join', mode });
  }

  cancelQueue() {
    this.send({ type: 'queue_cancel' });
  }

  createRoom() {
    this.send({ type: 'room_create' });
  }

  joinRoom(code: string) {
    this.send({ type: 'room_join', code });
  }

  leaveRoom() {
    this.send({ type: 'room_leave' });
  }

  updateRoomSettings(settings: Partial<FriendRoomSettings>) {
    this.send({ type: 'room_settings', settings });
  }

  toggleRoomReady() {
    this.send({ type: 'room_ready' });
  }

  startRoomMatch(allowBotTest = false) {
    this.send({ type: 'room_start', allowBotTest });
  }

  sendInput(input: InputState) {
    this.send({ type: 'input', input });
  }

  close() {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
