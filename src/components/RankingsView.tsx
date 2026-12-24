import { useEffect, useState } from 'react';
import { Crown, RotateCcw, Trophy } from 'lucide-react';
import { MASTER_PLACEMENTS_REQUIRED, MASTER_PRESETS, MASTER_RATING_THRESHOLD } from '../../shared/catalog.ts';
import type { LeaderboardEntry, PlayerProfile } from '../../shared/types.ts';
import { apiGetRankings, apiResetSeason, type SeasonInfo } from '../net.ts';
import { sound } from '../audio.ts';

interface Props {
  profile: PlayerProfile;
  onSeasonChange: (season: number) => void;
}

export function RankingsView({ profile, onSeasonChange }: Props) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [season, setSeason] = useState<SeasonInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiGetRankings();
      setEntries(data.entries);
      setSeason(data.season);
      onSeasonChange(data.season.season);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleReset = async () => {
    sound.playClick();
    const data = await apiResetSeason();
    setEntries(data.entries);
    setSeason(data.season);
    onSeasonChange(data.season.season);
  };

  return (
    <div className="page-wrap" style={{ maxWidth: 940 }}>
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header" style={{ marginBottom: 6 }}>
          <div className="panel-title">
            <Crown size={19} color="var(--purple)" /> マスターマッチ ランキング
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="mode-tag tag-purple">Season {season?.season ?? 1}</span>
            <button className="btn btn-sm btn-ghost" onClick={handleReset} title="レートを1500寄りにソフトリセット">
              <RotateCcw size={13} /> シーズンリセット
            </button>
          </div>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--text-dim)' }}>
          全員同一スペック（固定プリセット3種）・レート初期1500・プレイスメント{MASTER_PLACEMENTS_REQUIRED}戦通過＆レート{MASTER_RATING_THRESHOLD}以上で認定。
          あなたの現在状態：
          <strong style={{ color: '#fff', marginLeft: 6 }}>
            {profile.masterRating} ({profile.masterQualified ? '認定済' : `認定戦 ${profile.masterPlacementsPlayed}/${MASTER_PLACEMENTS_REQUIRED}`})
          </strong>
        </div>
      </div>

      <div className="panel">
        {loading ? (
          <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-dim)' }}>読み込み中...</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>順位</th>
                <th>ドライバー</th>
                <th>称号</th>
                <th>プリセット</th>
                <th>勝敗</th>
                <th style={{ textAlign: 'right' }}>レート</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, idx) => {
                const isMe = e.id === profile.id;
                return (
                  <tr key={e.id} className={isMe ? 'me-row' : ''}>
                    <td style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: idx < 3 ? 'var(--amber)' : 'var(--text-dim)' }}>
                      {idx === 0 ? <Trophy size={14} style={{ verticalAlign: -2, marginRight: 4 }} /> : null}
                      #{idx + 1}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {e.name} {isMe ? <span className="mode-tag tag-cyan" style={{ marginLeft: 4 }}>YOU</span> : null}
                    </td>
                    <td style={{ color: 'var(--text-dim)' }}>{e.title}</td>
                    <td>{MASTER_PRESETS[e.preset]?.name ?? e.preset}</td>
                    <td style={{ fontFamily: 'var(--font-display)' }}>
                      {e.wins}W - {e.losses}L
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: idx < 3 ? '#fef08a' : '#fff' }}>
                      {e.rating}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
