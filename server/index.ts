import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ARMOR_CATALOG,
  SKILL_NODE_MAP,
  SKILL_TREE_NODES,
  STARTER_LOADOUT,
  WEAPON_CATALOG,
} from '../shared/catalog.ts';
import { calculateCoins, computeVehicleStats } from '../shared/physics.ts';
import type {
  FriendRoomSettings,
  InputState,
  MasterPresetId,
  MatchResultSummary,
  SkinId,
  VehicleLoadout,
} from '../shared/types.ts';
import { Matchmaker } from './matchmaker.ts';
import { Store } from './store.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const store = new Store();
const matchmaker = new Matchmaker(store);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, season: store.getSeasonInfo().season });
});

app.post('/api/profile', (req, res) => {
  const { playerId, name } = req.body as { playerId?: string; name?: string };
  if (!playerId) {
    res.status(400).json({ error: 'playerId required' });
    return;
  }
  const profile = store.getOrCreateProfile(playerId, name);
  res.json({ profile, season: store.getSeasonInfo() });
});

app.post('/api/profile/save', (req, res) => {
  const { playerId, name, loadout, selectedPreset, selectedSkin, selectedTitle } = req.body as {
    playerId?: string;
    name?: string;
    loadout?: VehicleLoadout;
    selectedPreset?: MasterPresetId;
    selectedSkin?: SkinId;
    selectedTitle?: string;
  };
  if (!playerId) {
    res.status(400).json({ error: 'playerId required' });
    return;
  }
  const profile = store.getOrCreateProfile(playerId);
  if (typeof name === 'string' && name.trim().length > 0) {
    profile.name = name.trim().slice(0, 16);
  }
  if (selectedPreset && ['balancer', 'striker', 'juggernaut'].includes(selectedPreset)) {
    profile.selectedPreset = selectedPreset;
  }
  if (selectedSkin && profile.unlockedSkins.includes(selectedSkin)) {
    profile.selectedSkin = selectedSkin;
  }
  if (selectedTitle && profile.titles.includes(selectedTitle)) {
    profile.selectedTitle = selectedTitle;
  }
  if (loadout && Array.isArray(loadout.armors) && Array.isArray(loadout.weapons)) {
    const stats = computeVehicleStats(loadout, profile.unlockedNodes, false);
    // Validate unlocked parts & caps softly
    const validArmors = loadout.armors
      .filter((a) => {
        const def = ARMOR_CATALOG[a.armorId];
        if (!def) return false;
        return !def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId);
      })
      .slice(0, stats.maxArmorCount);
    const validWeapons = loadout.weapons
      .filter((w) => {
        const def = WEAPON_CATALOG[w.weaponId];
        if (!def) return false;
        return !def.unlockNodeId || profile.unlockedNodes.includes(def.unlockNodeId);
      })
      .slice(0, stats.maxWeaponSlots);

    profile.loadout = {
      armors: validArmors,
      weapons: validWeapons.length > 0 ? validWeapons : [{ slot: 0, weaponId: 'missile_pod' }],
    };
  }
  store.commit();
  res.json({ profile });
});

app.post('/api/skill/unlock', (req, res) => {
  const { playerId, nodeId } = req.body as { playerId?: string; nodeId?: string };
  if (!playerId || !nodeId) {
    res.status(400).json({ error: 'playerId and nodeId required' });
    return;
  }
  const node = SKILL_NODE_MAP[nodeId];
  if (!node) {
    res.status(404).json({ error: 'ノードが見つかりません' });
    return;
  }
  const profile = store.getOrCreateProfile(playerId);
  if (profile.unlockedNodes.includes(nodeId)) {
    res.json({ profile });
    return;
  }
  const missingReq = node.requires.find((r) => !profile.unlockedNodes.includes(r));
  if (missingReq) {
    res.status(400).json({ error: '前提ノードを先に解禁してください' });
    return;
  }
  if (profile.coins < node.cost) {
    res.status(400).json({ error: 'コインが不足しています' });
    return;
  }

  profile.coins -= node.cost;
  profile.unlockedNodes.push(nodeId);
  if (node.bonus.skinUnlock) {
    store.grantSkin(profile, node.bonus.skinUnlock);
  }
  store.commit();
  res.json({ profile });
});

app.post('/api/skill/respec', (req, res) => {
  const { playerId } = req.body as { playerId?: string };
  if (!playerId) {
    res.status(400).json({ error: 'playerId required' });
    return;
  }
  const profile = store.getOrCreateProfile(playerId);
  let refund = 0;
  for (const nid of profile.unlockedNodes) {
    const n = SKILL_NODE_MAP[nid];
    if (n) refund += n.cost;
  }
  profile.coins += refund;
  profile.unlockedNodes = [];
  // Reset loadout to starter safely so locked parts don't remain equipped
  profile.loadout = JSON.parse(JSON.stringify(STARTER_LOADOUT));
  // Keep earned cosmetic titles & skins except skill-tree-only? Actually prompt says solo rewards stay as cosmetics, refunding freely inside garage!
  store.commit();
  res.json({ profile, refund });
});

app.post('/api/pve/finish', (req, res) => {
  const {
    playerId,
    victory,
    wavesCleared,
    bossesCleared,
    damageDealt,
    partsBroken,
    shotsFired,
    distanceMoved,
    duration,
  } = req.body as {
    playerId?: string;
    victory?: boolean;
    wavesCleared?: number;
    bossesCleared?: number;
    damageDealt?: number;
    partsBroken?: number;
    shotsFired?: number;
    distanceMoved?: number;
    duration?: number;
  };
  if (!playerId) {
    res.status(400).json({ error: 'playerId required' });
    return;
  }
  const profile = store.getOrCreateProfile(playerId);
  const wCleared = Math.max(0, Number(wavesCleared ?? 0));
  const bCleared = Math.max(0, Number(bossesCleared ?? 0));
  const coins = calculateCoins({
    mode: 'pve',
    victory: Boolean(victory),
    distanceMoved: Number(distanceMoved ?? 0),
    shotsFired: Number(shotsFired ?? 0),
    damageDealt: Number(damageDealt ?? 0),
    wavesCleared: wCleared,
    bossesCleared: bCleared,
  });

  profile.coins += coins.total;
  profile.stats.partsBroken += Number(partsBroken ?? 0);
  if (wCleared > profile.stats.pveBestWave) {
    profile.stats.pveBestWave = wCleared;
  }
  const newTitles: string[] = [];
  const newSkins: SkinId[] = [];
  if (wCleared >= 5 && store.grantTitle(profile, 'アリーナ掃討者')) {
    newTitles.push('アリーナ掃討者');
  }
  if (bCleared >= 1) {
    if (store.grantTitle(profile, 'ボススレイヤー')) newTitles.push('ボススレイヤー');
    if (store.grantSkin(profile, 'crimson_lord')) newSkins.push('crimson_lord');
  }
  store.commit();

  const result: MatchResultSummary = {
    mode: 'pve',
    victory: Boolean(victory),
    reason: victory ? '全ウェーブ制覇！' : `ウェーブ${wCleared + 1}で撃破された`,
    duration: Math.round(Number(duration ?? 0)),
    opponentName: bCleared > 0 ? 'アリーナボス部隊' : 'スクラップAI部隊',
    opponentIsBot: true,
    opponentTitle: 'PvEアリーナ',
    opponentRank: `WAVE ${wCleared}`,
    damageDealt: Math.round(Number(damageDealt ?? 0)),
    partsBroken: Math.round(Number(partsBroken ?? 0)),
    shotsFired: Math.round(Number(shotsFired ?? 0)),
    distanceMoved: Math.round(Number(distanceMoved ?? 0)),
    wavesCleared: wCleared,
    bossesCleared: bCleared,
    coins,
    newTitles,
    newSkins,
  };

  res.json({ profile, result });
});

app.get('/api/rankings', (_req, res) => {
  res.json({
    season: store.getSeasonInfo(),
    entries: store.getLeaderboard(),
  });
});

app.post('/api/season/reset', (_req, res) => {
  const season = store.resetSeason();
  res.json({ season, entries: store.getLeaderboard() });
});

// Keep SKILL_TREE_NODES referenced for sanity endpoint
app.get('/api/catalog', (_req, res) => {
  res.json({ nodeCount: SKILL_TREE_NODES.length });
});

const server = http.createServer(app);

// WebSocket server on /ws (unified transport for Friend / Ranked / Master / Casual!)
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws: WebSocket) => {
  let boundPlayerId: string | null = null;

  const send = (msg: object) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  ws.on('message', (raw) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const type = String(data.type ?? '');

    if (type === 'hello') {
      const playerId = String(data.playerId ?? '');
      if (!playerId) return;
      boundPlayerId = playerId;
      store.getOrCreateProfile(playerId, typeof data.name === 'string' ? data.name : undefined);
      matchmaker.registerClient(playerId, send);
      send({ type: 'hello_ok', playerId });
      return;
    }

    if (!boundPlayerId) return;

    switch (type) {
      case 'queue_join': {
        const mode = String(data.mode ?? 'casual');
        if (mode === 'ranked' || mode === 'master' || mode === 'casual') {
          matchmaker.joinQueue(boundPlayerId, mode);
        }
        break;
      }
      case 'queue_cancel':
        matchmaker.cancelQueue(boundPlayerId);
        break;
      case 'room_create':
        matchmaker.createRoom(boundPlayerId);
        break;
      case 'room_join':
        matchmaker.joinRoom(boundPlayerId, String(data.code ?? ''));
        break;
      case 'room_leave':
        matchmaker.leaveRoom(boundPlayerId);
        break;
      case 'room_settings':
        matchmaker.updateRoomSettings(boundPlayerId, (data.settings ?? {}) as Partial<FriendRoomSettings>);
        break;
      case 'room_ready':
        matchmaker.toggleRoomReady(boundPlayerId);
        break;
      case 'room_start':
        matchmaker.startRoomMatch(boundPlayerId, Boolean(data.allowBotTest));
        break;
      case 'input':
        if (data.input) {
          matchmaker.handleInput(boundPlayerId, data.input as InputState);
        }
        break;
    }
  });

  ws.on('close', () => {
    if (boundPlayerId) {
      matchmaker.unregisterClient(boundPlayerId);
    }
  });
});

async function start() {
  const distPath = path.resolve(process.cwd(), 'dist');
  if (IS_PROD && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[SCRAP GEAR] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
