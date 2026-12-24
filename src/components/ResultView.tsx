import { Award, Coins, Home, RotateCcw, Wrench } from 'lucide-react';
import { RANK_COLORS } from '../../shared/catalog.ts';
import type { MatchResultSummary } from '../../shared/types.ts';
import { sound } from '../audio.ts';
import type { Screen } from './TopBar.tsx';

interface Props {
  result: MatchResultSummary;
  onRematch: () => void;
  onNavigate: (s: Screen) => void;
}

export function ResultView({ result, onRematch, onNavigate }: Props) {
  const headline = result.isDraw ? 'DRAW' : result.victory ? 'VICTORY' : 'DEFEAT';
  const color = result.isDraw ? '#94a3b8' : result.victory ? '#f59e0b' : '#f43f5e';

  return (
    <div className="page-wrap" style={{ maxWidth: 820, marginTop: 22 }}>
      <div className="panel" style={{ borderColor: `${color}88` }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 48, fontWeight: 700, color, letterSpacing: '0.12em', lineHeight: 1 }}>
            {headline}
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-dim)', marginTop: 6 }}>
            {result.reason}（対戦相手: {result.opponentName} / {result.duration}秒）
          </div>
        </div>

        <div className="result-grid">
          {/* Coin Breakdown */}
          <div style={{ padding: 16, background: 'var(--bg-0)', borderRadius: 9, border: '1px solid var(--line)' }}>
            <div style={{ fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6, color: '#fbbf24' }}>
              <Coins size={16} /> コイン内訳
            </div>
            <div className="coin-row">
              <span>確定コイン</span>
              <strong>+{result.coins.baseCoins}</strong>
            </div>
            {result.coins.winBonus > 0 && (
              <div className="coin-row">
                <span>勝利ボーナス</span>
                <strong style={{ color: 'var(--amber)' }}>+{result.coins.winBonus}</strong>
              </div>
            )}
            {result.coins.waveCoins > 0 && (
              <div className="coin-row">
                <span>ウェーブ達成（W{result.wavesCleared}）</span>
                <strong>+{result.coins.waveCoins}</strong>
              </div>
            )}
            {result.coins.bossCoins > 0 && (
              <div className="coin-row">
                <span>ボス撃破（{result.bossesCleared}体）</span>
                <strong style={{ color: 'var(--amber)' }}>+{result.coins.bossCoins}</strong>
              </div>
            )}
            <div className="coin-row" style={{ borderBottom: 'none', paddingTop: 10, fontSize: 16 }}>
              <strong>合計獲得</strong>
              <strong style={{ color: result.coins.afkPenalized ? 'var(--red)' : '#fbbf24', fontFamily: 'var(--font-display)', fontSize: 22 }}>
                +{result.coins.total}
              </strong>
            </div>
            <div style={{ fontSize: 11.5, color: result.coins.afkPenalized ? '#fda4af' : 'var(--text-mute)', marginTop: 4 }}>
              {result.coins.note}
            </div>
          </div>

          {/* Match Stats + Rank/Rating Delta */}
          <div style={{ padding: 16, background: 'var(--bg-0)', borderRadius: 9, border: '1px solid var(--line)' }}>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>戦闘リザルト</div>
            <div className="coin-row">
              <span>与ダメージ</span>
              <strong>{result.damageDealt}</strong>
            </div>
            <div className="coin-row">
              <span>部位破壊（装甲/武器）</span>
              <strong style={{ color: 'var(--cyan)' }}>{result.partsBroken}</strong>
            </div>
            <div className="coin-row">
              <span>発射弾数 / 移動距離</span>
              <strong>{result.shotsFired}発 / {result.distanceMoved}m</strong>
            </div>

            {result.rankChange && (
              <div style={{ marginTop: 12, padding: 10, borderRadius: 7, background: 'var(--bg-2)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>ランク変動</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: RANK_COLORS[result.rankChange.afterTier] }}>
                  {result.rankChange.beforeTier} ({result.rankChange.beforePoints}) → {result.rankChange.afterTier} ({result.rankChange.afterPoints})
                  <span style={{ fontSize: 13, marginLeft: 8, color: result.rankChange.deltaPoints >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {result.rankChange.deltaPoints >= 0 ? `+${result.rankChange.deltaPoints}` : result.rankChange.deltaPoints}pt
                  </span>
                </div>
                {result.rankChange.promoted && <div style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700 }}>昇格！</div>}
                {result.rankChange.demoted && <div style={{ fontSize: 12, color: 'var(--red)', fontWeight: 700 }}>降格</div>}
              </div>
            )}

            {result.ratingChange && (
              <div style={{ marginTop: 12, padding: 10, borderRadius: 7, background: 'var(--bg-2)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>マスターレート変動</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700 }}>
                  {result.ratingChange.before} → {result.ratingChange.after}
                  <span style={{ fontSize: 13, marginLeft: 8, color: result.ratingChange.delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {result.ratingChange.delta >= 0 ? `+${result.ratingChange.delta}` : result.ratingChange.delta}
                  </span>
                </div>
                {result.ratingChange.placementProgress && (
                  <div style={{ fontSize: 11.5, color: 'var(--purple)' }}>
                    プレイスメント進捗: {result.ratingChange.placementProgress}
                  </div>
                )}
                {result.ratingChange.qualifiedNow && (
                  <div style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700 }}>マスター正式認定達成！</div>
                )}
              </div>
            )}

            {((result.newTitles?.length ?? 0) > 0 || (result.newSkins?.length ?? 0) > 0) && (
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--amber)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Award size={14} /> 新規解禁: {[...(result.newTitles ?? []), ...(result.newSkins ?? [])].join(' / ')}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 22, flexWrap: 'wrap' }}>
          <button
            className="btn btn-primary btn-lg"
            onClick={() => {
              sound.playClick();
              onRematch();
            }}
          >
            <RotateCcw size={16} /> {result.mode === 'friend' ? 'ルームへ戻る（再戦）' : 'もう一度出撃'}
          </button>
          <button className="btn btn-lg" onClick={() => { sound.playClick(); onNavigate('garage'); }}>
            <Wrench size={16} /> ガレージへ
          </button>
          <button className="btn btn-ghost btn-lg" onClick={() => { sound.playClick(); onNavigate('lobby'); }}>
            <Home size={16} /> ロビー
          </button>
        </div>
      </div>
    </div>
  );
}
