import { CheckCircle2, Coins, Crosshair, Gauge, Lock, RotateCcw, Shield } from 'lucide-react';
import { SKILL_TREE_NODES } from '../../shared/catalog.ts';
import { computeVehicleStats } from '../../shared/physics.ts';
import type { PlayerProfile, SkillNodeDef } from '../../shared/types.ts';
import { sound } from '../audio.ts';

interface Props {
  profile: PlayerProfile;
  onUnlockNode: (nodeId: string) => void;
  onRespec: () => void;
}

const BRANCHES: Array<{ key: 'armor' | 'weapon' | 'engine'; label: string; color: string; icon: typeof Shield }> = [
  { key: 'armor', label: '装甲ブランチ（6）', color: '#38bdf8', icon: Shield },
  { key: 'weapon', label: '武装ブランチ（6）', color: '#f59e0b', icon: Crosshair },
  { key: 'engine', label: '駆動・ユーティリティ（6）', color: '#22c55e', icon: Gauge },
];

export function SkillTreeView({ profile, onUnlockNode, onRespec }: Props) {
  const stats = computeVehicleStats(profile.loadout, profile.unlockedNodes, false);
  const unlockedSet = new Set(profile.unlockedNodes);
  const spentCoins = SKILL_TREE_NODES.filter((n) => unlockedSet.has(n.id)).reduce((acc, n) => acc + n.cost, 0);

  const canUnlock = (node: SkillNodeDef) => {
    if (unlockedSet.has(node.id)) return false;
    return node.requires.every((r) => unlockedSet.has(r));
  };

  return (
    <div className="page-wrap">
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header" style={{ marginBottom: 8 }}>
          <div>
            <div className="panel-title">スキルツリー（全18ノード）</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-dim)', marginTop: 4 }}>
              垂直成長は約30%までに抑制。速度・旋回は重量トレードオフのまま、耐久・ユーティリティ・武器/装甲の幅を広げる設計。
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="pill pill-coin">
              <Coins size={14} /> 所持 {profile.coins.toLocaleString()}
            </div>
            <button
              className="btn btn-danger btn-sm"
              disabled={profile.unlockedNodes.length === 0}
              onClick={() => {
                sound.playClick();
                onRespec();
              }}
            >
              <RotateCcw size={13} /> 無料リスペック（+{spentCoins}返却）
            </button>
          </div>
        </div>

        <div className="stat-row" style={{ marginBottom: 0 }}>
          <div className="stat-label">
            <span>垂直成長（耐久・火力・リロード総合）</span>
            <strong style={{ color: 'var(--amber)' }}>+{stats.verticalGrowthPct}% / 上限 30%</strong>
          </div>
          <div className="stat-bar">
            <div
              className="stat-bar-fill"
              style={{
                width: `${Math.min(100, (stats.verticalGrowthPct / 30) * 100)}%`,
                background: 'linear-gradient(90deg, #f59e0b, #ef4444)',
              }}
            />
          </div>
        </div>
      </div>

      <div className="tree-branches">
        {BRANCHES.map((branch) => {
          const Icon = branch.icon;
          const nodes = SKILL_TREE_NODES.filter((n) => n.branch === branch.key).sort(
            (a, b) => a.row - b.row || a.col - b.col
          );

          return (
            <div key={branch.key} className="tree-branch">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: branch.color, fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: 16 }}>
                <Icon size={18} /> {branch.label}
              </div>

              {nodes.map((node) => {
                const isUnlocked = unlockedSet.has(node.id);
                const isAvail = canUnlock(node);
                const affordable = profile.coins >= node.cost;
                const reqNames = node.requires
                  .map((rid) => SKILL_TREE_NODES.find((x) => x.id === rid)?.name ?? rid)
                  .join('・');

                return (
                  <div
                    key={node.id}
                    className={`skill-node ${isUnlocked ? 'unlocked' : isAvail ? 'available' : 'locked'}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                        {isUnlocked ? (
                          <CheckCircle2 size={14} color="var(--green)" />
                        ) : !isAvail ? (
                          <Lock size={13} color="var(--text-mute)" />
                        ) : null}
                        {node.name}
                      </strong>
                      <span
                        className="mode-tag"
                        style={{
                          background: node.isVertical ? 'rgba(244,63,94,0.16)' : 'rgba(56,189,248,0.14)',
                          color: node.isVertical ? '#fda4af' : 'var(--cyan)',
                        }}
                      >
                        {node.isVertical ? '垂直' : '解禁/機能'}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.45 }}>
                      {node.description}
                    </div>

                    {reqNames && !isUnlocked && (
                      <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>前提: {reqNames}</div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#fbbf24' }}>
                        <Coins size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
                        {node.cost} コイン
                      </span>
                      {isUnlocked ? (
                        <span style={{ fontSize: 11.5, color: 'var(--green)', fontWeight: 700 }}>解禁済み</span>
                      ) : (
                        <button
                          className={`btn btn-sm ${isAvail && affordable ? 'btn-primary' : 'btn-ghost'}`}
                          disabled={!isAvail || !affordable}
                          onClick={() => {
                            sound.playAdsToggle();
                            onUnlockNode(node.id);
                          }}
                        >
                          {!isAvail ? '前提未達' : !affordable ? 'コイン不足' : '解禁する'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
