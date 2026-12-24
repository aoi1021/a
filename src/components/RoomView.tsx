import { useState } from 'react';
import { Bot, Check, Copy, LogOut, Play, Users } from 'lucide-react';
import { ARENA_LIST } from '../../shared/arenas.ts';
import type { ArenaId, FriendRoomSettings, FriendRoomState } from '../../shared/types.ts';
import { sound } from '../audio.ts';

interface Props {
  playerId: string;
  room: FriendRoomState | null;
  error: string | null;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onLeave: () => void;
  onUpdateSettings: (s: Partial<FriendRoomSettings>) => void;
  onToggleReady: () => void;
  onStart: (allowBotTest: boolean) => void;
}

export function RoomView({
  playerId,
  room,
  error,
  onCreate,
  onJoin,
  onLeave,
  onUpdateSettings,
  onToggleReady,
  onStart,
}: Props) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  if (!room) {
    return (
      <div className="page-wrap" style={{ maxWidth: 680, marginTop: 28 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div className="panel-title">
              <Users size={19} color="var(--green)" /> フレンド対戦（1v1 ルームコード）
            </div>
            <span className="mode-tag tag-green">コイン無し・再戦自由</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6 }}>
            ホストがアリーナ・制限時間・育成有効/正規化を設定できます。オンライン対戦と共通の対戦基盤を使用しています。
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ padding: 16, background: 'var(--bg-2)', borderRadius: 9, border: '1px solid var(--line)' }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>ルームを作成</div>
              <p style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 14 }}>
                6桁のルームコードを発行してフレンドを招待します。
              </p>
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => {
                  sound.playClick();
                  onCreate();
                }}
              >
                ルームを作成する
              </button>
            </div>

            <div style={{ padding: 16, background: 'var(--bg-2)', borderRadius: 9, border: '1px solid var(--line)' }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>コードで参加</div>
              <input
                className="input"
                placeholder="例: AB12CD"
                value={joinCode}
                maxLength={6}
                style={{ textTransform: 'uppercase', letterSpacing: '0.18em', fontWeight: 700, marginBottom: 10 }}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button
                className="btn btn-cyan"
                style={{ width: '100%' }}
                disabled={joinCode.trim().length < 4}
                onClick={() => {
                  sound.playClick();
                  onJoin(joinCode.trim());
                }}
              >
                参加する
              </button>
            </div>
          </div>

          {error && (
            <div style={{ padding: 10, borderRadius: 7, background: 'var(--red-dim)', border: '1px solid rgba(244,63,94,0.45)', color: '#fda4af', fontSize: 13 }}>
              {error}
            </div>
          )}
        </div>
      </div>
    );
  }

  const isHost = room.hostId === playerId;
  const copyCode = () => {
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="page-wrap" style={{ maxWidth: 820, marginTop: 20 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-mute)', fontWeight: 700 }}>ROOM CODE</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 700, letterSpacing: '0.18em', color: 'var(--amber)' }}>
                {room.code}
              </span>
              <button className="btn btn-sm" onClick={copyCode}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'コピー済' : 'コピー'}
              </button>
            </div>
          </div>
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              sound.playClick();
              onLeave();
            }}
          >
            <LogOut size={14} /> 退出
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {/* Host Settings */}
          <div style={{ padding: 14, background: 'var(--bg-0)', borderRadius: 9, border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 13.5, color: 'var(--cyan)' }}>試合ルール設定 {isHost ? '（ホスト）' : '（閲覧のみ）'}</strong>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim)', marginBottom: 4 }}>アリーナ</div>
              <select
                className="input"
                disabled={!isHost}
                value={room.settings.arenaId}
                onChange={(e) => onUpdateSettings({ arenaId: e.target.value as ArenaId })}
              >
                {ARENA_LIST.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim)', marginBottom: 4 }}>制限時間（超過で縮小ゾーン出現）</div>
              <select
                className="input"
                disabled={!isHost}
                value={room.settings.timeLimit}
                onChange={(e) => onUpdateSettings({ timeLimit: Number(e.target.value) })}
              >
                <option value={90}>1分30秒</option>
                <option value={120}>2分</option>
                <option value={180}>3分（標準）</option>
                <option value={240}>4分</option>
              </select>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim)', marginBottom: 4 }}>スペック公平性</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  className={`btn btn-sm ${room.settings.progressionEnabled ? 'btn-primary' : 'btn-ghost'}`}
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ progressionEnabled: true })}
                >
                  育成有効
                </button>
                <button
                  className={`btn btn-sm ${!room.settings.progressionEnabled ? 'btn-cyan' : 'btn-ghost'}`}
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ progressionEnabled: false })}
                >
                  正規化
                </button>
              </div>
            </div>
          </div>

          {/* Members */}
          <div style={{ padding: 14, background: 'var(--bg-0)', borderRadius: 9, border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 13.5 }}>参加者 ({room.members.length}/2)</strong>
            {room.members.map((m) => (
              <div
                key={m.id}
                style={{
                  padding: 10,
                  borderRadius: 7,
                  background: 'var(--bg-2)',
                  border: `1px solid ${m.ready ? 'var(--green)' : 'var(--line)'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {m.name} {m.isHost ? '👑' : ''}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                    {m.title} ・ PS {m.powerScore}
                  </div>
                </div>
                <span className={`mode-tag ${m.ready ? 'tag-green' : 'tag-amber'}`}>
                  {m.ready ? '準備OK' : '待機中'}
                </span>
              </div>
            ))}
            {room.members.length < 2 && (
              <div style={{ padding: 14, borderRadius: 7, border: '1px dashed var(--line)', textAlign: 'center', fontSize: 12, color: 'var(--text-mute)' }}>
                もう1人の参加を待機中...（別タブで参加テスト可能）
              </div>
            )}
          </div>
        </div>

        {error && (
          <div style={{ padding: 10, borderRadius: 7, background: 'var(--red-dim)', color: '#fda4af', fontSize: 13 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn"
            onClick={() => {
              sound.playClick();
              onToggleReady();
            }}
          >
            準備状態を切替
          </button>
          {isHost && (
            <>
              <button
                className="btn btn-ghost"
                onClick={() => {
                  sound.playClick();
                  onStart(true);
                }}
              >
                <Bot size={15} /> AIスパーリングで開始
              </button>
              <button
                className="btn btn-primary btn-lg"
                disabled={room.members.length < 2}
                onClick={() => {
                  sound.playClick();
                  onStart(false);
                }}
              >
                <Play size={16} /> 対戦開始
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
