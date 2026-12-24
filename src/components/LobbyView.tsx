import { useState } from 'react';
import {
  Award,
  Bot,
  ChevronRight,
  Crown,
  Flame,
  ShieldCheck,
  Swords,
  Users,
  Wrench,
} from 'lucide-react';
import {
  MASTER_PLACEMENTS_REQUIRED,
  MASTER_PRESETS,
  MASTER_RATING_THRESHOLD,
  RANK_COLORS,
  SKINS,
} from '../../shared/catalog.ts';
import { ARENA_LIST } from '../../shared/arenas.ts';
import { computeVehicleStats } from '../../shared/physics.ts';
import type { ArenaId, MasterPresetId, PlayerProfile, SkinId } from '../../shared/types.ts';
import { sound } from '../audio.ts';
import type { Screen } from './TopBar.tsx';

interface Props {
  profile: PlayerProfile;
  season: number;
  onStartPvE: (arenaId: ArenaId) => void;
  onQueueMode: (mode: 'ranked' | 'master' | 'casual') => void;
  onOpenRoom: () => void;
  onSelectPreset: (preset: MasterPresetId) => void;
  onUpdateIdentity: (patch: { name?: string; selectedTitle?: string; selectedSkin?: SkinId }) => void;
  onNavigate: (s: Screen) => void;
}

export function LobbyView({
  profile,
  season,
  onStartPvE,
  onQueueMode,
  onOpenRoom,
  onSelectPreset,
  onUpdateIdentity,
  onNavigate,
}: Props) {
  const [nameInput, setNameInput] = useState(profile.name);
  const [pveArena, setPveArena] = useState<ArenaId>('scrap_yard');
  const stats = computeVehicleStats(profile.loadout, profile.unlockedNodes, false);
  const skin = SKINS[profile.selectedSkin];

  return (
    <div className="page-wrap">
      <div className="lobby-grid">
        {/* === LEFT: PLAYER PROFILE & IDENTITY === */}
        <div className="panel profile-card">
          <div className="profile-badge-row">
            <div className="rank-emblem" style={{ color: RANK_COLORS[profile.rankTier] }}>
              {profile.rankTier}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 700 }}>
                {profile.selectedTitle}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {profile.name}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                ランクP {profile.rankPoints}/100 ・ マスター {profile.masterRating}
              </div>
            </div>
          </div>

          {/* Driver Name Edit */}
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input"
              value={nameInput}
              maxLength={16}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="ドライバー名"
            />
            <button
              className="btn btn-sm"
              onClick={() => {
                sound.playClick();
                if (nameInput.trim()) onUpdateIdentity({ name: nameInput.trim() });
              }}
            >
              変更
            </button>
          </div>

          {/* Titles */}
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-mute)', marginBottom: 6, fontWeight: 700 }}>
              称号（正規化モードでも表示）
            </div>
            <select
              className="input"
              value={profile.selectedTitle}
              onChange={(e) => {
                sound.playClick();
                onUpdateIdentity({ selectedTitle: e.target.value });
              }}
            >
              {profile.titles.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Cosmetics Skin Selector */}
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-mute)', marginBottom: 6, fontWeight: 700 }}>
              車体スキン（見た目のみ・公平性維持）
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {profile.unlockedSkins.map((sid) => {
                const s = SKINS[sid];
                return (
                  <button
                    key={sid}
                    className={`btn btn-sm ${profile.selectedSkin === sid ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => {
                      sound.playClick();
                      onUpdateIdentity({ selectedSkin: sid });
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: s.primary,
                        display: 'inline-block',
                      }}
                    />
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Current Loadout Telemetry */}
          <div style={{ padding: 12, background: 'var(--bg-0)', borderRadius: 8, border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>パワースコア (PS)</span>
              <strong style={{ color: 'var(--cyan)', fontFamily: 'var(--font-display)' }}>{stats.powerScore}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
              <span style={{ color: 'var(--text-dim)' }}>総重量 / 最高速</span>
              <span>{stats.totalWeight}t / {stats.maxSpeed}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
              <span style={{ color: 'var(--text-dim)' }}>車体HP + 装甲HP</span>
              <span>{stats.chassisMaxHp} + {stats.armorTotalHp}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--text-dim)' }}>垂直成長（上限30%）</span>
              <span style={{ color: 'var(--amber)' }}>+{stats.verticalGrowthPct}%</span>
            </div>
          </div>

          {/* Quick Garage / Tree Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button className="btn" onClick={() => { sound.playClick(); onNavigate('garage'); }}>
              <Wrench size={14} /> ガレージ
            </button>
            <button className="btn" onClick={() => { sound.playClick(); onNavigate('skill'); }}>
              <Award size={14} /> ツリー ({profile.unlockedNodes.length}/18)
            </button>
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--text-mute)', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            PvE最高: <strong style={{ color: '#fff' }}>W{profile.stats.pveBestWave}</strong> ・
            PvP戦績: <strong style={{ color: '#fff' }}>{profile.stats.pvpWins}勝 {profile.stats.pvpLosses}敗</strong> ・
            部位破壊: <strong style={{ color: '#fff' }}>{profile.stats.partsBroken}</strong>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>
            適用スキン: <span style={{ color: skin.primary, fontWeight: 700 }}>{skin.name}</span>
          </div>
        </div>

        {/* === RIGHT: MODES === */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Normalized Preset Selector for Master & Casual */}
          <div className="panel" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-dim)' }}>
                <ShieldCheck size={14} style={{ verticalAlign: -2, marginRight: 5, color: 'var(--cyan)' }} />
                正規化モード用プリセット（マスター / カジュアル / 正規化フレンド戦）
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-mute)' }}>全員同一スペック・公平保証</span>
            </div>
            <div className="preset-strip">
              {(Object.keys(MASTER_PRESETS) as MasterPresetId[]).map((pid) => {
                const p = MASTER_PRESETS[pid];
                const active = profile.selectedPreset === pid;
                return (
                  <button
                    key={pid}
                    className={`preset-chip ${active ? 'active' : ''}`}
                    onClick={() => {
                      sound.playClick();
                      onSelectPreset(pid);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.color }} />
                      <strong style={{ fontSize: 13 }}>{p.name}</strong>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{p.role}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mode-grid">
            {/* 1. PvE Solo Wave Arena */}
            <div className="mode-card featured">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ maxWidth: 460 }}>
                  <span className="mode-tag tag-amber"><Bot size={12} /> 育成有効・コイン稼ぎ</span>
                  <div className="mode-name" style={{ marginTop: 6 }}>
                    PvE「ソロ戦」ウェーブアリーナ
                  </div>
                  <p className="mode-desc">
                    突撃型・射撃型・高速型の3種と戦い、5ウェーブごとにボスが出現！
                    獲得したコインをスキルツリーとガレージに投資して愛車をカスタムしよう。
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 210 }}>
                  <select
                    className="input"
                    value={pveArena}
                    onChange={(e) => setPveArena(e.target.value as ArenaId)}
                  >
                    {ARENA_LIST.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn btn-primary btn-lg"
                    onClick={() => {
                      sound.playClick();
                      onStartPvE(pveArena);
                    }}
                  >
                    出撃する <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Friend Match */}
            <div className="mode-card">
              <span className="mode-tag tag-green"><Users size={12} /> ルームコード 1v1・コイン無し</span>
              <div className="mode-name">フレンド対戦</div>
              <p className="mode-desc">
                6桁のルームコードを作成・参加。ホストがアリーナ・制限時間・育成有効/正規化を自由に設定して再戦可能。
              </p>
              <button
                className="btn"
                style={{ marginTop: 'auto' }}
                onClick={() => {
                  sound.playClick();
                  onOpenRoom();
                }}
              >
                ルーム画面へ <ChevronRight size={15} />
              </button>
            </div>

            {/* 3. Ranked Match */}
            <div className="mode-card">
              <span className="mode-tag tag-red"><Flame size={12} /> 育成有効・PS帯±8%</span>
              <div className="mode-name">ランクマッチ</div>
              <p className="mode-desc">
                ビルドの腕が試される1v1。パワースコア帯±8%（時間経過で拡大）＋隠しMMRでマッチング。C→S+昇格/降格あり。
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                <span style={{ fontSize: 12, color: RANK_COLORS[profile.rankTier], fontWeight: 700 }}>
                  現在 {profile.rankTier}（{profile.rankPoints}pt）
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    sound.playClick();
                    onQueueMode('ranked');
                  }}
                >
                  出撃 <ChevronRight size={15} />
                </button>
              </div>
            </div>

            {/* 4. Master Match */}
            <div className="mode-card">
              <span className="mode-tag tag-purple"><Crown size={12} /> 完全正規化・Season {season}</span>
              <div className="mode-name">マスターマッチ</div>
              <p className="mode-desc">
                固定プリセット3種による完全公平な競技戦。プレイスメント5戦＆レート{MASTER_RATING_THRESHOLD}到達で正式認定！控えめコイン＋称号。
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                <span style={{ fontSize: 12, color: 'var(--purple)', fontWeight: 700 }}>
                  {profile.masterQualified
                    ? `認定済 ${profile.masterRating}`
                    : `認定戦 ${profile.masterPlacementsPlayed}/${MASTER_PLACEMENTS_REQUIRED} (${profile.masterRating})`}
                </span>
                <button
                  className="btn btn-cyan"
                  onClick={() => {
                    sound.playClick();
                    onQueueMode('master');
                  }}
                >
                  {profile.masterQualified ? '対戦' : '認定戦へ'} <ChevronRight size={15} />
                </button>
              </div>
            </div>

            {/* 5. Casual Match */}
            <div className="mode-card">
              <span className="mode-tag tag-cyan"><Swords size={12} /> 正規化・レート無し</span>
              <div className="mode-name">カジュアルマッチ</div>
              <p className="mode-desc">
                新規ドライバーの入り口。レート変動なし＆全員正規化スペックで気軽に1v1。確定10コイン＋勝利+25コイン。
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                  {MASTER_PRESETS[profile.selectedPreset].name}で出撃
                </span>
                <button
                  className="btn"
                  onClick={() => {
                    sound.playClick();
                    onQueueMode('casual');
                  }}
                >
                  対戦 <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
