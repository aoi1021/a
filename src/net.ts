import type {
  FriendRoomSettings,
  InputState,
  LeaderboardEntry,
  MasterPresetId,
  MatchResultSummary,
  PlayerProfile,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';

export interface SeasonInfo {
  season: number;
  seasonStartedAt: string;
}

export async function apiFetchProfile(playerId: string, name?: string): Promise<{ profile: PlayerProfile; season: SeasonInfo }> {
  const res = await fetch('/api/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId, name }),
  });
  if (!res.ok) throw new Error('プロフィールの取得に失敗しました');
  return res.json();
}

export async function apiSaveProfile(params: {
  playerId: string;
  name?: string;
  loadout?: VehicleLoadout;
  selectedPreset?: MasterPresetId;
  selectedSkin?: SkinId;
  selectedTitle?: string;
}): Promise<{ profile: PlayerProfile }> {
  const res = await fetch('/api/profile/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error('保存に失敗しました');
  return res.json();
}

export async function apiUnlockSkill(playerId: string, nodeId: string): Promise<{ profile: PlayerProfile }> {
  const res = await fetch('/api/skill/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId, nodeId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? '解禁に失敗しました');
  return data;
}

export async function apiRespecSkills(playerId: string): Promise<{ profile: PlayerProfile; refund: number }> {
  const res = await fetch('/api/skill/respec', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'リスペックに失敗しました');
  return data;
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
  const res = await fetch('/api/pve/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error('結果の送信に失敗しました');
  return res.json();
}

export async function apiGetRankings(): Promise<{ season: SeasonInfo; entries: LeaderboardEntry[] }> {
  const res = await fetch('/api/rankings');
  if (!res.ok) throw new Error('ランキング取得に失敗しました');
  return res.json();
}

export async function apiResetSeason(): Promise<{ season: SeasonInfo; entries: LeaderboardEntry[] }> {
  const res = await fetch('/api/season/reset', { method: 'POST' });
  if (!res.ok) throw new Error('シーズンリセットに失敗しました');
  return res.json();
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
      if (!this.closedManually) {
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
