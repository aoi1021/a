import { Loader2, ShieldCheck, X } from 'lucide-react';
import type { QueueStatus } from '../../shared/types.ts';
import { sound } from '../audio.ts';

interface Props {
  status: QueueStatus;
  onCancel: () => void;
}

const MODE_LABELS: Record<QueueStatus['mode'], string> = {
  ranked: 'ランクマッチ（育成有効 / PS帯マッチング）',
  master: 'マスターマッチ（完全正規化 / レート戦）',
  casual: 'カジュアルマッチ（完全正規化 / レート無し）',
};

export function MatchingView({ status, onCancel }: Props) {
  return (
    <div className="page-wrap" style={{ maxWidth: 620, marginTop: 48 }}>
      <div className="panel" style={{ textAlign: 'center', padding: 36, display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'center' }}>
        <Loader2 size={46} color="var(--amber)" style={{ animation: 'spin 1.1s linear infinite' }} />
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

        <div>
          <div style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700, letterSpacing: '0.1em' }}>
            MATCHMAKING
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, marginTop: 4 }}>
            対戦相手を検索中...
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 6 }}>
            {MODE_LABELS[status.mode]}
          </div>
        </div>

        <div
          style={{
            width: '100%',
            padding: 16,
            borderRadius: 9,
            background: 'var(--bg-0)',
            border: '1px solid var(--line)',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>経過時間</div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>{status.elapsed}s</strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>
              {status.mode === 'ranked' ? 'PS帯許容幅' : 'レート/MMR幅'}
            </div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 22, color: 'var(--cyan)' }}>
              {status.mode === 'ranked' ? `±${status.psBandPct}%` : `±${status.mmrBand}`}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>AI補完</div>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 22, color: 'var(--amber)' }}>
              {Math.max(0, status.botFallbackAt - status.elapsed)}s
            </strong>
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={15} color="var(--green)" />
          キュー時間に応じて帯が自動拡大し、{status.botFallbackAt}秒経過時は同一対戦基盤でAIライバルと接続します。
        </div>

        <button
          className="btn btn-danger"
          onClick={() => {
            sound.playClick();
            onCancel();
          }}
        >
          <X size={15} /> キャンセル
        </button>
      </div>
    </div>
  );
}
