import { useEffect, useRef, useState } from 'react';
import type {
  ArenaId,
  FriendRoomSettings,
  FriendRoomState,
  GameMode,
  InputState,
  KeyBindings,
  MasterPresetId,
  MatchResultSummary,
  MatchSnapshot,
  PlayerProfile,
  QueueStatus,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';
import { sound } from './audio.ts';
import { CombatView } from './components/CombatView.tsx';
import { GarageView } from './components/GarageView.tsx';
import { LobbyView } from './components/LobbyView.tsx';
import { MatchingView } from './components/MatchingView.tsx';
import { RankingsView } from './components/RankingsView.tsx';
import { ResultView } from './components/ResultView.tsx';
import { RoomView } from './components/RoomView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SkillTreeView } from './components/SkillTreeView.tsx';
import { TopBar, type Screen } from './components/TopBar.tsx';
import {
  apiFetchProfile,
  apiFinishLocalDuel,
  apiFinishPvE,
  apiRespecSkills,
  apiSaveProfile,
  apiUnlockSkill,
  GameSocket,
  getIsStaticMode,
} from './net.ts';
import { getOrCreatePlayerId, loadKeyBindings, saveKeyBindings } from './storage.ts';

interface ActiveMatchInfo {
  mode: GameMode;
  arenaId: ArenaId;
  timeLimit: number;
  opponentName?: string;
  localDuel?: boolean;
}

export function App() {
  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const socketRef = useRef<GameSocket | null>(null);

  const [screen, setScreen] = useState<Screen>('lobby');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [season, setSeason] = useState<number>(1);
  const [bindings, setBindings] = useState<KeyBindings>(() => loadKeyBindings());
  const [toast, setToast] = useState<string | null>(null);

  // Multiplayer states
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [roomState, setRoomState] = useState<FriendRoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<ActiveMatchInfo | null>(null);
  const [pvpSnapshot, setPvpSnapshot] = useState<MatchSnapshot | null>(null);
  const [lastResult, setLastResult] = useState<MatchResultSummary | null>(null);

  const queueTimerRef = useRef<number | null>(null);
  const [staticMode, setStaticMode] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  // Boot profile + WebSocket connection
  useEffect(() => {
    let mounted = true;
    const pid = playerIdRef.current;

    apiFetchProfile(pid)
      .then(({ profile: p, season: s, staticMode: isStatic }) => {
        if (!mounted) return;
        setProfile(p);
        setSeason(s.season);
        setStaticMode(isStatic);

        if (isStatic) return;

        const sock = new GameSocket(p.id, p.name);
        socketRef.current = sock;
        sock.onMessage((msg) => {
          switch (msg.type) {
            case 'queue_status':
              setQueueStatus(msg.status as QueueStatus);
              setScreen('matching');
              break;
            case 'room_state':
              setRoomError(null);
              setRoomState(msg.room as FriendRoomState);
              break;
            case 'room_error':
              setRoomError(String(msg.message ?? 'エラーが発生しました'));
              break;
            case 'match_start': {
              const opp = msg.opponent as { name?: string } | undefined;
              setQueueStatus(null);
              setPvpSnapshot(null);
              setActiveMatch({
                mode: msg.mode as GameMode,
                arenaId: msg.arenaId as ArenaId,
                timeLimit: Number(msg.timeLimit ?? 180),
                opponentName: opp?.name,
              });
              setScreen('combat');
              break;
            }
            case 'match_snapshot':
              setPvpSnapshot(msg.snapshot as MatchSnapshot);
              break;
            case 'match_end': {
              const res = msg.result as MatchResultSummary;
              const updatedProfile = msg.profile as PlayerProfile;
              setProfile(updatedProfile);
              setLastResult(res);
              setActiveMatch(null);
              setPvpSnapshot(null);
              setScreen('result');
              sound.playResult(res.victory);
              break;
            }
          }
        });
        sock.connect();
      })
      .catch((err) => {
        console.error(err);
        showToast('サーバー接続に失敗しました');
      });

    return () => {
      mounted = false;
      if (queueTimerRef.current !== null) clearInterval(queueTimerRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  if (!profile) {
    return (
      <div className="app-shell" style={{ display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 700, color: 'var(--amber)', letterSpacing: '0.14em' }}>
            SCRAP GEAR
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 8 }}>
            ガレージ接続中...
          </div>
        </div>
      </div>
    );
  }

  const handleSaveLoadout = async (loadout: VehicleLoadout) => {
    setProfile({ ...profile, loadout });
    try {
      const { profile: saved } = await apiSaveProfile({ playerId: profile.id, loadout });
      setProfile(saved);
    } catch {
      showToast('ロードアウト保存に失敗しました');
    }
  };

  const handleSelectPreset = async (selectedPreset: MasterPresetId) => {
    setProfile({ ...profile, selectedPreset });
    try {
      const { profile: saved } = await apiSaveProfile({ playerId: profile.id, selectedPreset });
      setProfile(saved);
      showToast('正規化プリセットを変更しました');
    } catch {
      showToast('プリセット変更に失敗しました');
    }
  };

  const handleUpdateIdentity = async (patch: { name?: string; selectedTitle?: string; selectedSkin?: SkinId }) => {
    try {
      const { profile: saved } = await apiSaveProfile({ playerId: profile.id, ...patch });
      setProfile(saved);
      showToast('プロフィールを更新しました');
    } catch {
      showToast('更新に失敗しました');
    }
  };

  const handleUnlockNode = async (nodeId: string) => {
    try {
      const { profile: saved } = await apiUnlockSkill(profile.id, nodeId);
      setProfile(saved);
      showToast('スキルノードを解禁しました！');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解禁に失敗しました');
    }
  };

  const handleRespec = async () => {
    try {
      const { profile: saved, refund } = await apiRespecSkills(profile.id);
      setProfile(saved);
      showToast(`リスペック完了（+${refund}コイン返却）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'リスペックに失敗しました');
    }
  };

  const handleStartPvE = (arenaId: ArenaId) => {
    setActiveMatch({ mode: 'pve', arenaId, timeLimit: 999 });
    setPvpSnapshot(null);
    setScreen('combat');
  };

  const handleQueueMode = (mode: 'ranked' | 'master' | 'casual') => {
    if (getIsStaticMode() || staticMode) {
      if (queueTimerRef.current !== null) clearInterval(queueTimerRef.current);
      let elapsed = 0;
      const botFallbackAt = 2;
      setQueueStatus({
        mode,
        elapsed: 0,
        psBandPct: 8,
        mmrBand: 140,
        searching: true,
        botFallbackAt,
      });
      setScreen('matching');
      queueTimerRef.current = window.setInterval(() => {
        elapsed += 1;
        if (elapsed >= botFallbackAt) {
          if (queueTimerRef.current !== null) {
            clearInterval(queueTimerRef.current);
            queueTimerRef.current = null;
          }
          setQueueStatus(null);
          const arenaId: ArenaId = Math.random() < 0.5 ? 'scrap_yard' : 'crimson_pit';
          setActiveMatch({ mode, arenaId, timeLimit: 180, localDuel: true });
          setPvpSnapshot(null);
          setScreen('combat');
        } else {
          setQueueStatus({
            mode,
            elapsed,
            psBandPct: 8 + elapsed * 4,
            mmrBand: 140 + elapsed * 65,
            searching: true,
            botFallbackAt,
          });
        }
      }, 1000);
      return;
    }

    socketRef.current?.joinQueue(mode);
    setQueueStatus({
      mode,
      elapsed: 0,
      psBandPct: 8,
      mmrBand: 140,
      searching: true,
      botFallbackAt: mode === 'casual' ? 5 : 7,
    });
    setScreen('matching');
  };

  const handlePvEFinish = async (summary: {
    victory: boolean;
    wavesCleared: number;
    bossesCleared: number;
    damageDealt: number;
    partsBroken: number;
    shotsFired: number;
    distanceMoved: number;
    duration: number;
  }) => {
    try {
      const { profile: updated, result } = await apiFinishPvE({
        playerId: profile.id,
        ...summary,
      });
      setProfile(updated);
      setLastResult(result);
      setActiveMatch(null);
      setScreen('result');
      sound.playResult(result.victory || summary.wavesCleared >= 1);
    } catch {
      showToast('PvE結果の送信に失敗しました');
      setScreen('lobby');
    }
  };

  const handleChangeBindings = (next: KeyBindings) => {
    setBindings(next);
    saveKeyBindings(next);
    showToast('操作設定を保存しました');
  };

  const handleRematch = () => {
    if (!lastResult) {
      setScreen('lobby');
      return;
    }
    if (lastResult.mode === 'pve') {
      handleStartPvE('scrap_yard');
    } else if (lastResult.mode === 'friend') {
      setScreen('room');
    } else if (lastResult.mode === 'ranked' || lastResult.mode === 'master' || lastResult.mode === 'casual') {
      handleQueueMode(lastResult.mode);
    }
  };

  const sendInput = (input: InputState) => {
    socketRef.current?.sendInput(input);
  };

  if (screen === 'combat' && activeMatch) {
    return (
      <CombatView
        mode={activeMatch.mode}
        arenaId={activeMatch.arenaId}
        timeLimit={activeMatch.timeLimit}
        profile={profile}
        bindings={bindings}
        myId={profile.id}
        localDuel={activeMatch.localDuel}
        pvpSnapshot={pvpSnapshot}
        opponentName={activeMatch.opponentName}
        onSendInput={sendInput}
        onPvEFinish={handlePvEFinish}
        onLocalDuelFinish={(summary) => {
          const { profile: updated, result } = apiFinishLocalDuel({
            playerId: profile.id,
            mode: activeMatch.mode,
            ...summary,
          });
          setProfile(updated);
          setLastResult(result);
          setActiveMatch(null);
          setScreen('result');
          sound.playResult(result.victory);
        }}
        onAbort={() => {
          setActiveMatch(null);
          setPvpSnapshot(null);
          socketRef.current?.leaveRoom();
          setRoomState(null);
          setScreen('lobby');
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        screen={screen}
        profile={profile}
        onNavigate={(s) => {
          if (screen === 'matching') {
            if (queueTimerRef.current !== null) {
              clearInterval(queueTimerRef.current);
              queueTimerRef.current = null;
            }
            socketRef.current?.cancelQueue();
          }
          setScreen(s);
        }}
      />

      <main className="view-scroll">
        {screen === 'lobby' && (
          <LobbyView
            profile={profile}
            season={season}
            onStartPvE={handleStartPvE}
            onQueueMode={handleQueueMode}
            onOpenRoom={() => setScreen('room')}
            onSelectPreset={handleSelectPreset}
            onUpdateIdentity={handleUpdateIdentity}
            onNavigate={setScreen}
          />
        )}

        {screen === 'garage' && (
          <GarageView
            profile={profile}
            onSaveLoadout={handleSaveLoadout}
            onNavigate={setScreen}
          />
        )}

        {screen === 'skill' && (
          <SkillTreeView
            profile={profile}
            onUnlockNode={handleUnlockNode}
            onRespec={handleRespec}
          />
        )}

        {screen === 'matching' && queueStatus && (
          <MatchingView
            status={queueStatus}
            onCancel={() => {
              if (queueTimerRef.current !== null) {
                clearInterval(queueTimerRef.current);
                queueTimerRef.current = null;
              }
              socketRef.current?.cancelQueue();
              setQueueStatus(null);
              setScreen('lobby');
            }}
          />
        )}

        {screen === 'room' && (
          <RoomView
            playerId={profile.id}
            room={roomState}
            error={roomError}
            onCreate={() => {
              if (getIsStaticMode() || staticMode) {
                setRoomState({
                  code: 'LOCAL1',
                  hostId: profile.id,
                  settings: { arenaId: 'scrap_yard', timeLimit: 180, progressionEnabled: true },
                  members: [
                    {
                      id: profile.id,
                      name: profile.name,
                      ready: true,
                      isHost: true,
                      powerScore: 100,
                      preset: profile.selectedPreset,
                      skin: profile.selectedSkin,
                      title: profile.selectedTitle,
                      rankLabel: profile.rankTier,
                    },
                  ],
                  status: 'lobby',
                });
                setRoomError('※静的公開版のため対人はAIスパーリングで動作します（リアルタイム1v1はNodeサーバー起動時に利用可）');
                return;
              }
              socketRef.current?.createRoom();
            }}
            onJoin={(code) => {
              if (getIsStaticMode() || staticMode) {
                setRoomError('※静的公開版ではルームコード参加は無効です。AIスパーリングをお試しください。');
                return;
              }
              socketRef.current?.joinRoom(code);
            }}
            onLeave={() => {
              socketRef.current?.leaveRoom();
              setRoomState(null);
              setScreen('lobby');
            }}
            onUpdateSettings={(s: Partial<FriendRoomSettings>) => {
              if (getIsStaticMode() || staticMode) {
                setRoomState((prev) =>
                  prev ? { ...prev, settings: { ...prev.settings, ...s } } : prev
                );
                return;
              }
              socketRef.current?.updateRoomSettings(s);
            }}
            onToggleReady={() => {
              if (getIsStaticMode() || staticMode) return;
              socketRef.current?.toggleRoomReady();
            }}
            onStart={(allowBotTest) => {
              if (getIsStaticMode() || staticMode) {
                setActiveMatch({
                  mode: 'friend',
                  arenaId: roomState?.settings.arenaId ?? 'scrap_yard',
                  timeLimit: roomState?.settings.timeLimit ?? 180,
                  localDuel: true,
                });
                setPvpSnapshot(null);
                setScreen('combat');
                return;
              }
              socketRef.current?.startRoomMatch(allowBotTest);
            }}
          />
        )}

        {screen === 'rankings' && (
          <RankingsView profile={profile} onSeasonChange={setSeason} />
        )}

        {screen === 'settings' && (
          <SettingsView bindings={bindings} onChangeBindings={handleChangeBindings} />
        )}

        {screen === 'result' && lastResult && (
          <ResultView
            result={lastResult}
            onRematch={handleRematch}
            onNavigate={setScreen}
          />
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
