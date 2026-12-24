import { Coins, Crosshair, GitBranch, Home, Settings, Trophy, Wrench } from 'lucide-react';
import { RANK_COLORS } from '../../shared/catalog.ts';
import { computeVehicleStats } from '../../shared/physics.ts';
import type { PlayerProfile } from '../../shared/types.ts';
import { sound } from '../audio.ts';

export type Screen =
  | 'lobby'
  | 'garage'
  | 'skill'
  | 'rankings'
  | 'settings'
  | 'matching'
  | 'room'
  | 'combat'
  | 'result';

interface Props {
  screen: Screen;
  profile: PlayerProfile;
  onNavigate: (s: Screen) => void;
}

export function TopBar({ screen, profile, onNavigate }: Props) {
  const stats = computeVehicleStats(profile.loadout, profile.unlockedNodes, false);
  const go = (s: Screen) => {
    sound.playClick();
    onNavigate(s);
  };

  return (
    <header className="topbar">
      <div className="brand" onClick={() => go('lobby')}>
        <div className="brand-mark">SG</div>
        <div>
          <div className="brand-title">SCRAP GEAR</div>
          <div className="brand-sub">CAR × SKILL × BUILD</div>
        </div>
      </div>

      <nav className="nav-tabs">
        <button className={`nav-btn ${screen === 'lobby' ? 'active' : ''}`} onClick={() => go('lobby')}>
          <Home size={15} /> ロビー
        </button>
        <button className={`nav-btn ${screen === 'garage' ? 'active' : ''}`} onClick={() => go('garage')}>
          <Wrench size={15} /> ガレージ
        </button>
        <button className={`nav-btn ${screen === 'skill' ? 'active' : ''}`} onClick={() => go('skill')}>
          <GitBranch size={15} /> スキルツリー
        </button>
        <button className={`nav-btn ${screen === 'rankings' ? 'active' : ''}`} onClick={() => go('rankings')}>
          <Trophy size={15} /> ランキング
        </button>
        <button className={`nav-btn ${screen === 'settings' ? 'active' : ''}`} onClick={() => go('settings')}>
          <Settings size={15} /> 設定
        </button>
      </nav>

      <div className="topbar-meta">
        <div className="pill" style={{ color: RANK_COLORS[profile.rankTier], borderColor: `${RANK_COLORS[profile.rankTier]}55` }}>
          <Crosshair size={13} /> RANK {profile.rankTier}
        </div>
        <div className="pill pill-ps">PS {stats.powerScore}</div>
        <div className="pill pill-coin">
          <Coins size={14} /> {profile.coins.toLocaleString()}
        </div>
      </div>
    </header>
  );
}
