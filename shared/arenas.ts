import type { ArenaDef, ArenaId } from './types.ts';

export const ARENAS: Record<ArenaId, ArenaDef> = {
  scrap_yard: {
    id: 'scrap_yard',
    name: 'スクラップ・ヤード',
    subtitle: '中距離の遮蔽戦向き。コンテナが対称に並ぶ解体場。',
    width: 1400,
    height: 900,
    bgColor: '#1f2328',
    gridColor: 'rgba(255,255,255,0.045)',
    accentColor: '#f59e0b',
    spawns: [
      { x: 180, y: 450, angle: 0 },
      { x: 1220, y: 450, angle: Math.PI },
    ],
    obstacles: [
      { id: 'sy_c1', x: 380, y: 210, w: 120, h: 48, kind: 'container', color: '#854d0e' },
      { id: 'sy_c2', x: 900, y: 210, w: 120, h: 48, kind: 'container', color: '#854d0e' },
      { id: 'sy_c3', x: 380, y: 642, w: 120, h: 48, kind: 'container', color: '#334155' },
      { id: 'sy_c4', x: 900, y: 642, w: 120, h: 48, kind: 'container', color: '#334155' },
      { id: 'sy_mid_t', x: 646, y: 270, w: 108, h: 44, kind: 'barrier', color: '#475569' },
      { id: 'sy_mid_b', x: 646, y: 586, w: 108, h: 44, kind: 'barrier', color: '#475569' },
      { id: 'sy_p1', x: 460, y: 422, w: 56, h: 56, kind: 'pillar', color: '#64748b' },
      { id: 'sy_p2', x: 884, y: 422, w: 56, h: 56, kind: 'pillar', color: '#64748b' },
    ],
  },
  crimson_pit: {
    id: 'crimson_pit',
    name: 'クリムゾン・ピット',
    subtitle: '近〜中距離の乱戦向き。精錬所の柱と狭い回廊が特徴。',
    width: 1320,
    height: 860,
    bgColor: '#241a1d',
    gridColor: 'rgba(244,63,94,0.06)',
    accentColor: '#f43f5e',
    spawns: [
      { x: 165, y: 430, angle: 0 },
      { x: 1155, y: 430, angle: Math.PI },
    ],
    obstacles: [
      { id: 'cp_mid', x: 610, y: 380, w: 100, h: 100, kind: 'pillar', color: '#7f1d1d' },
      { id: 'cp_ul', x: 350, y: 185, w: 72, h: 120, kind: 'container', color: '#52525b' },
      { id: 'cp_ur', x: 898, y: 185, w: 72, h: 120, kind: 'container', color: '#52525b' },
      { id: 'cp_dl', x: 350, y: 555, w: 72, h: 120, kind: 'container', color: '#52525b' },
      { id: 'cp_dr', x: 898, y: 555, w: 72, h: 120, kind: 'container', color: '#52525b' },
      { id: 'cp_b1', x: 560, y: 150, w: 200, h: 36, kind: 'barrier', color: '#9f1239' },
      { id: 'cp_b2', x: 560, y: 674, w: 200, h: 36, kind: 'barrier', color: '#9f1239' },
    ],
  },
};

export const ARENA_LIST: ArenaDef[] = [ARENAS.scrap_yard, ARENAS.crimson_pit];
