import {
  ARMOR_CATALOG,
  GRID_CELL_PX,
  SKILL_NODE_MAP,
  WEAPON_CATALOG,
} from './catalog.ts';
import type {
  ArenaDef,
  CoinBreakdown,
  CombatEvent,
  ComputedVehicleStats,
  EnemyArchetype,
  GameMode,
  InputState,
  MatchSnapshot,
  ProjectileEntity,
  RuntimeArmor,
  RuntimeWeapon,
  SkinId,
  VehicleEntity,
  VehicleLoadout,
  ZoneState,
} from './types.ts';

export const BASE_CHASSIS_HP = 150;
export const BASE_CHASSIS_WEIGHT = 45;
export const BASE_MAX_SPEED = 290;
export const BASE_ACCEL = 540;
export const BASE_TURN_RATE = 2.65; // rad/s
export const BASE_TURRET_RATE = Math.PI; // ~180 deg/s as specified!
export const BASE_DASH_COOLDOWN = 3.0; // seconds
export const BASE_DASH_SPEED = 590;
export const DASH_DURATION = 0.22;
export const ADS_SPEED_MULT = 0.8; // -20% max speed during ADS
export const CHASSIS_HALF_L = 29; // forward/back half length
export const CHASSIS_HALF_W = 19; // left/right half width

// Exposed weapon pod local offsets in turret space (forward = +x, right = +y)
export const WEAPON_POD_LENGTH = 26;
export const WEAPON_POD_WIDTH = 14;
export const WEAPON_POD_BASE_LATERAL = 14; // stowed inside body
export const WEAPON_POD_DEPLOY_LATERAL = 30; // extended out when ADS=1!
export const WEAPON_POD_FORWARD = 8;

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function moveAngleToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function computeVehicleStats(
  loadout: VehicleLoadout,
  unlockedNodes: string[],
  normalized = false
): ComputedVehicleStats {
  let chassisHpPct = 0;
  let armorHpPct = 0;
  let weaponHpPct = 0;
  let reloadPct = 0;
  let dashCooldownPct = 0;
  let turretSpeedPct = 0;
  let damagePct = 0;
  let repairOnWave = 0;
  let maxArmorCount = 4;
  let maxWeaponSlots = 1;

  if (!normalized) {
    for (const nodeId of unlockedNodes) {
      const node = SKILL_NODE_MAP[nodeId];
      if (!node) continue;
      const b = node.bonus;
      if (b.chassisHpPct) chassisHpPct += b.chassisHpPct;
      if (b.armorHpPct) armorHpPct += b.armorHpPct;
      if (b.weaponHpPct) weaponHpPct += b.weaponHpPct;
      if (b.reloadPct) reloadPct += b.reloadPct;
      if (b.dashCooldownPct) dashCooldownPct += b.dashCooldownPct;
      if (b.turretSpeedPct) turretSpeedPct += b.turretSpeedPct;
      if (b.damagePct) damagePct += b.damagePct;
      if (b.repairOnWave) repairOnWave += b.repairOnWave;
      if (b.extraArmorLimit) maxArmorCount += b.extraArmorLimit;
      if (b.extraWeaponSlot) maxWeaponSlots = 2;
    }
  }

  // Enforce ~30% vertical growth ceiling
  chassisHpPct = Math.min(30, chassisHpPct);
  armorHpPct = Math.min(30, armorHpPct);
  weaponHpPct = Math.min(30, weaponHpPct);
  damagePct = Math.min(20, damagePct);
  reloadPct = Math.min(25, reloadPct);
  dashCooldownPct = Math.min(25, dashCooldownPct);

  const chassisMaxHp = Math.round(BASE_CHASSIS_HP * (1 + chassisHpPct / 100));
  const armorHpMult = 1 + armorHpPct / 100;
  const weaponHpMult = 1 + weaponHpPct / 100;
  const damageMult = 1 + damagePct / 100;
  const reloadMult = 1 - reloadPct / 100;
  const dashCooldown = Number((BASE_DASH_COOLDOWN * (1 - dashCooldownPct / 100)).toFixed(2));
  const turretTurnRate = BASE_TURRET_RATE * (1 + turretSpeedPct / 100);

  let totalWeight = BASE_CHASSIS_WEIGHT;
  let powerScore = 0;
  let armorTotalHp = 0;

  for (const a of loadout.armors) {
    const def = ARMOR_CATALOG[a.armorId];
    if (!def) continue;
    totalWeight += def.weight;
    powerScore += def.powerScore;
    armorTotalHp += Math.round(def.hp * armorHpMult);
  }

  for (const w of loadout.weapons) {
    const def = WEAPON_CATALOG[w.weaponId];
    if (!def) continue;
    totalWeight += def.weight;
    powerScore += def.powerScore;
  }

  // Weight penalty (horizontal trade-off: heavier = slower accel, turn, top speed)
  // Baseline starter car weight = 45 + 12 = 57
  const excessWeight = Math.max(0, totalWeight - 57);
  const weightFactor = 1 / (1 + excessWeight / 165);
  const maxSpeed = Math.round(BASE_MAX_SPEED * clamp(0.62 + 0.38 * weightFactor, 0.56, 1.0));
  const accel = Math.round(BASE_ACCEL * clamp(0.54 + 0.46 * weightFactor, 0.48, 1.0));
  const turnRate = Number((BASE_TURN_RATE * clamp(0.6 + 0.4 * weightFactor, 0.55, 1.0)).toFixed(2));
  const dashSpeed = Math.round(BASE_DASH_SPEED * clamp(0.75 + 0.25 * weightFactor, 0.7, 1.0));

  // Add subtle power score contribution from vertical progression nodes when non-normalized
  const verticalGrowthPct = Math.round(
    Math.min(30, chassisHpPct * 0.55 + damagePct * 0.8 + reloadPct * 0.35 + armorHpPct * 0.25)
  );
  if (!normalized) {
    powerScore += Math.round(verticalGrowthPct * 2.2);
  }

  return {
    chassisMaxHp,
    armorTotalHp,
    totalWeight,
    maxSpeed,
    accel,
    turnRate,
    turretTurnRate,
    dashCooldown,
    dashSpeed,
    reloadMult,
    damageMult,
    weaponHpMult,
    armorHpMult,
    powerScore,
    verticalGrowthPct,
    maxArmorCount,
    maxWeaponSlots,
    repairOnWave,
  };
}

export function buildRuntimeArmors(
  loadout: VehicleLoadout,
  armorHpMult: number
): RuntimeArmor[] {
  const cellPx = GRID_CELL_PX;
  return loadout.armors.map((p) => {
    const def = ARMOR_CATALOG[p.armorId];
    const cols = p.orientation === 'h' ? def.w : def.h;
    const rows = p.orientation === 'h' ? def.h : def.w;
    const centerCol = p.col + cols / 2 - 0.5;
    const centerRow = p.row + rows / 2 - 0.5;
    // Grid: col 0..4 (left->right), row 0..6 (front->back)
    // Car local: +x = forward, +y = right
    const lx = (3 - centerRow) * cellPx;
    const ly = (centerCol - 2) * cellPx;
    const lw = rows * cellPx;
    const lh = cols * cellPx;
    const maxHp = Math.round(def.hp * armorHpMult);
    return {
      uid: p.uid,
      armorId: p.armorId,
      lx,
      ly,
      lw,
      lh,
      hp: maxHp,
      maxHp,
      destroyed: false,
      hitFlash: 0,
      color: def.color,
    };
  });
}

export function buildRuntimeWeapons(
  loadout: VehicleLoadout,
  stats: ComputedVehicleStats
): RuntimeWeapon[] {
  const count = loadout.weapons.length;
  return loadout.weapons.map((w, idx) => {
    const def = WEAPON_CATALOG[w.weaponId];
    const side = count === 1 ? 1 : idx === 0 ? -1 : 1;
    const maxHp = Math.round(def.hp * stats.weaponHpMult);
    const reloadDuration = Math.max(0.5, Number((def.reloadTime * stats.reloadMult).toFixed(2)));
    return {
      slot: w.slot,
      weaponId: w.weaponId,
      side,
      hp: maxHp,
      maxHp,
      destroyed: false,
      ammo: def.magSize,
      maxAmmo: def.magSize,
      reloading: false,
      reloadTimer: 0,
      reloadDuration,
      fireTimer: 0,
      hitFlash: 0,
    };
  });
}

export function createVehicleEntity(params: {
  id: string;
  name: string;
  team: 0 | 1;
  isBot: boolean;
  archetype?: EnemyArchetype;
  skinId: SkinId;
  title: string;
  rankLabel: string;
  x: number;
  y: number;
  angle: number;
  loadout: VehicleLoadout;
  unlockedNodes: string[];
  normalized: boolean;
  hpOverride?: number;
  speedMult?: number;
  damageMultOverride?: number;
}): VehicleEntity {
  const stats = computeVehicleStats(params.loadout, params.unlockedNodes, params.normalized);
  if (params.hpOverride) {
    stats.chassisMaxHp = params.hpOverride;
  }
  if (params.speedMult) {
    stats.maxSpeed = Math.round(stats.maxSpeed * params.speedMult);
    stats.accel = Math.round(stats.accel * params.speedMult);
  }
  if (params.damageMultOverride) {
    stats.damageMult = params.damageMultOverride;
  }

  return {
    id: params.id,
    name: params.name,
    team: params.team,
    isBot: params.isBot,
    archetype: params.archetype,
    skinId: params.skinId,
    title: params.title,
    rankLabel: params.rankLabel,
    x: params.x,
    y: params.y,
    vx: 0,
    vy: 0,
    bodyAngle: params.angle,
    turretAngle: params.angle,
    angularVel: 0,
    hp: stats.chassisMaxHp,
    maxHp: stats.chassisMaxHp,
    radius: 30,
    ads: false,
    adsDeploy: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashMaxCooldown: stats.dashCooldown,
    hitFlash: 0,
    alive: true,
    armors: buildRuntimeArmors(params.loadout, stats.armorHpMult),
    weapons: buildRuntimeWeapons(params.loadout, stats),
    stats,
    distanceMoved: 0,
    shotsFired: 0,
    damageDealt: 0,
    partsDestroyed: 0,
  };
}

export function createInitialZone(arena: ArenaDef): ZoneState {
  const maxRadius = Math.hypot(arena.width / 2, arena.height / 2) + 40;
  return {
    active: false,
    x: arena.width / 2,
    y: arena.height / 2,
    radius: maxRadius,
    maxRadius,
    minRadius: 55,
    shrinkSpeed: 42,
  };
}

export function getWeaponPodWorldRect(
  v: VehicleEntity,
  w: RuntimeWeapon
): { x: number; y: number; angle: number; lw: number; lh: number } {
  const lateral =
    WEAPON_POD_BASE_LATERAL +
    (WEAPON_POD_DEPLOY_LATERAL - WEAPON_POD_BASE_LATERAL) * v.adsDeploy;
  const ly = w.side * lateral;
  const lx = WEAPON_POD_FORWARD;
  const cos = Math.cos(v.turretAngle);
  const sin = Math.sin(v.turretAngle);
  return {
    x: v.x + lx * cos - ly * sin,
    y: v.y + lx * sin + ly * cos,
    angle: v.turretAngle,
    lw: WEAPON_POD_LENGTH,
    lh: WEAPON_POD_WIDTH,
  };
}

function pointInOBB(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angle: number,
  halfL: number,
  halfW: number,
  pad: number
): boolean {
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= halfL + pad && Math.abs(ly) <= halfW + pad;
}

function resolveCircleAABB(
  obj: { x: number; y: number; vx: number; vy: number; radius: number },
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  const closestX = clamp(obj.x, rect.x, rect.x + rect.w);
  const closestY = clamp(obj.y, rect.y, rect.y + rect.h);
  const dx = obj.x - closestX;
  const dy = obj.y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= obj.radius * obj.radius) return false;
  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = obj.radius - dist;
    obj.x += nx * overlap;
    obj.y += ny * overlap;
    const vn = obj.vx * nx + obj.vy * ny;
    if (vn < 0) {
      obj.vx -= 1.28 * vn * nx;
      obj.vy -= 1.28 * vn * ny;
    }
  } else {
    obj.x += obj.radius;
  }
  return true;
}

let projSeq = 1;

export function stepSimulation(
  state: MatchSnapshot,
  arena: ArenaDef,
  inputs: Record<string, InputState>,
  dt: number,
  options?: { isPvE?: boolean }
): CombatEvent[] {
  const events: CombatEvent[] = [];
  state.tick += 1;

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.countdown = 0;
      state.phase = 'playing';
    }
    return events;
  }

  if (state.phase === 'ended') {
    return events;
  }

  state.timeElapsed += dt;

  // Trigger shrinking zone when time limit expires (PvP / Arena tie-breaker)
  if (!options?.isPvE && state.timeElapsed >= state.timeLimit && !state.zone.active) {
    state.zone.active = true;
    events.push({
      type: 'zone_tick',
      x: state.zone.x,
      y: state.zone.y,
      text: '縮小ゾーン出現！',
      color: '#f43f5e',
    });
  }

  if (state.zone.active && state.zone.radius > state.zone.minRadius) {
    state.zone.radius = Math.max(
      state.zone.minRadius,
      state.zone.radius - state.zone.shrinkSpeed * dt
    );
  }

  // Update vehicles
  for (const v of state.vehicles) {
    if (!v.alive) continue;
    const inp = inputs[v.id] ?? {
      throttle: 0,
      steer: 0,
      aimX: v.x + Math.cos(v.turretAngle) * 200,
      aimY: v.y + Math.sin(v.turretAngle) * 200,
      ads: false,
      fire: false,
      dash: false,
      reload: false,
    };

    const prevX = v.x;
    const prevY = v.y;

    // Hit flash decay
    v.hitFlash = Math.max(0, v.hitFlash - dt * 5);
    for (const a of v.armors) a.hitFlash = Math.max(0, a.hitFlash - dt * 5);
    for (const w of v.weapons) w.hitFlash = Math.max(0, w.hitFlash - dt * 5);

    // ADS deploy animation
    const wasAds = v.ads;
    v.ads = inp.ads;
    if (v.ads !== wasAds) {
      events.push({ type: 'ads_toggle', x: v.x, y: v.y, team: v.team });
    }
    const deployTarget = v.ads ? 1 : 0;
    const deployRate = 5.5; // ~0.18s to deploy/stow
    if (v.adsDeploy < deployTarget) {
      v.adsDeploy = Math.min(deployTarget, v.adsDeploy + deployRate * dt);
    } else if (v.adsDeploy > deployTarget) {
      v.adsDeploy = Math.max(deployTarget, v.adsDeploy - deployRate * dt);
    }

    // Dash cooldown & activation
    v.dashCooldown = Math.max(0, v.dashCooldown - dt);
    v.dashTimer = Math.max(0, v.dashTimer - dt);
    if (inp.dash && v.dashCooldown <= 0) {
      v.dashCooldown = v.dashMaxCooldown;
      v.dashTimer = DASH_DURATION;
      const fx = Math.cos(v.bodyAngle);
      const fy = Math.sin(v.bodyAngle);
      const dir = inp.throttle < -0.1 ? -1 : 1;
      v.vx = fx * v.stats.dashSpeed * dir;
      v.vy = fy * v.stats.dashSpeed * dir;
      events.push({
        type: 'dash',
        x: v.x,
        y: v.y,
        angle: v.bodyAngle,
        team: v.team,
        color: '#38bdf8',
      });
    }

    // Steering (car can steer sharply when moving, still pivots slowly in place for responsive browser feel)
    const speed = Math.hypot(v.vx, v.vy);
    const fx = Math.cos(v.bodyAngle);
    const fy = Math.sin(v.bodyAngle);
    const forwardVel = v.vx * fx + v.vy * fy;
    const lateralVel = -v.vx * fy + v.vy * fx;
    const steerSign = forwardVel < -35 ? -1 : 1;
    const steerPower = 0.68 + 0.32 * clamp(speed / 120, 0, 1);
    v.angularVel = inp.steer * v.stats.turnRate * steerPower * steerSign;
    v.bodyAngle = normalizeAngle(v.bodyAngle + v.angularVel * dt);

    // Acceleration + Inertia & slight drift slip
    const nfx = Math.cos(v.bodyAngle);
    const nfy = Math.sin(v.bodyAngle);
    const nrx = -nfy;
    const nry = nfx;

    let fwd = v.vx * nfx + v.vy * nfy;
    let lat = v.vx * nrx + v.vy * nry;

    const maxSpd = v.stats.maxSpeed * (v.ads ? ADS_SPEED_MULT : 1.0);
    if (v.dashTimer <= 0) {
      if (Math.abs(inp.throttle) > 0.05) {
        const accelFactor = inp.throttle < 0 ? 0.72 : 1.0;
        fwd += inp.throttle * v.stats.accel * accelFactor * dt;
      } else {
        // Longitudinal rolling drag
        fwd *= Math.exp(-3.1 * dt);
      }
      // Soft cap to max speed (allows drift overshoot slightly)
      const cap = inp.throttle < 0 ? maxSpd * 0.65 : maxSpd;
      if (Math.abs(fwd) > cap) {
        fwd = fwd * Math.exp(-4.5 * dt) + Math.sign(fwd) * cap * (1 - Math.exp(-4.5 * dt));
      }
      // Lateral tire grip (intentionally allows slight slip/drift!)
      lat *= Math.exp(-3.8 * dt);
    } else {
      // Dash keeps momentum forward
      lat *= Math.exp(-5.0 * dt);
    }

    // Ignore unused lateralVel lint
    void lateralVel;

    v.vx = nfx * fwd + nrx * lat;
    v.vy = nfy * fwd + nry * lat;
    v.x += v.vx * dt;
    v.y += v.vy * dt;

    // Arena boundaries
    const margin = v.radius + 8;
    if (v.x < margin) {
      v.x = margin;
      v.vx = Math.abs(v.vx) * 0.35;
    } else if (v.x > arena.width - margin) {
      v.x = arena.width - margin;
      v.vx = -Math.abs(v.vx) * 0.35;
    }
    if (v.y < margin) {
      v.y = margin;
      v.vy = Math.abs(v.vy) * 0.35;
    } else if (v.y > arena.height - margin) {
      v.y = arena.height - margin;
      v.vy = -Math.abs(v.vy) * 0.35;
    }

    // Obstacles collision
    for (const obs of arena.obstacles) {
      resolveCircleAABB(v, obs);
    }

    // Distance tracked for Anti-AFK
    v.distanceMoved += Math.hypot(v.x - prevX, v.y - prevY);

    // Turret aim (~180 deg/s rotation, NOT instant)
    const targetTurretAngle = Math.atan2(inp.aimY - v.y, inp.aimX - v.x);
    v.turretAngle = moveAngleToward(v.turretAngle, targetTurretAngle, v.stats.turretTurnRate * dt);

    // Weapons: reload & fire (STRICT: only fires when ADS is active and deployed!)
    for (const w of v.weapons) {
      if (w.destroyed) continue;
      const def = WEAPON_CATALOG[w.weaponId];
      w.fireTimer = Math.max(0, w.fireTimer - dt);

      if (w.reloading) {
        w.reloadTimer -= dt;
        if (w.reloadTimer <= 0) {
          w.reloading = false;
          w.reloadTimer = 0;
          w.ammo = w.maxAmmo;
        }
        continue;
      }

      if (inp.reload && w.ammo < w.maxAmmo) {
        w.reloading = true;
        w.reloadTimer = w.reloadDuration;
        continue;
      }

      if (inp.fire && v.ads && v.adsDeploy >= 0.52 && w.fireTimer <= 0 && w.ammo > 0) {
        w.ammo -= 1;
        w.fireTimer = def.fireInterval;
        v.shotsFired += 1;

        const pod = getWeaponPodWorldRect(v, w);
        const spread = (Math.random() - 0.5) * 2 * def.spread;
        // Converge side-mounted pod slightly toward aim distance along the current turret axis
        // (keeps 180°/s turret lag intact while ensuring shots hit where the reticle points!)
        const aimDist = Math.max(120, Math.hypot(inp.aimX - v.x, inp.aimY - v.y));
        const convergeX = v.x + Math.cos(v.turretAngle) * aimDist;
        const convergeY = v.y + Math.sin(v.turretAngle) * aimDist;
        const baseShotAngle = Math.atan2(convergeY - pod.y, convergeX - pod.x);
        const shotAngle = baseShotAngle + spread;
        const muzzleX = pod.x + Math.cos(shotAngle) * (WEAPON_POD_LENGTH * 0.65);
        const muzzleY = pod.y + Math.sin(shotAngle) * (WEAPON_POD_LENGTH * 0.65);

        const p: ProjectileEntity = {
          id: `p_${projSeq++}`,
          ownerId: v.id,
          team: v.team,
          weaponId: w.weaponId,
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(shotAngle) * def.projectileSpeed,
          vy: Math.sin(shotAngle) * def.projectileSpeed,
          radius: def.projectileRadius,
          damage: Math.round(def.damage * v.stats.damageMult),
          partDamageMult: def.partDamageMult,
          splashRadius: def.splashRadius,
          life: def.range / def.projectileSpeed,
          maxLife: def.range / def.projectileSpeed,
          color: def.color,
        };
        state.projectiles.push(p);
        events.push({
          type: 'fire',
          x: muzzleX,
          y: muzzleY,
          angle: shotAngle,
          weaponId: w.weaponId,
          color: def.color,
          team: v.team,
        });

        if (w.ammo <= 0) {
          w.reloading = true;
          w.reloadTimer = w.reloadDuration;
        }
      }
    }

    // Shrinking zone tick damage
    if (state.zone.active) {
      const dist = Math.hypot(v.x - state.zone.x, v.y - state.zone.y);
      if (dist > state.zone.radius) {
        const zoneDmg = 24 * dt;
        v.hp = Math.max(0, v.hp - zoneDmg);
        if (state.tick % 10 === 0) {
          events.push({
            type: 'zone_tick',
            x: v.x,
            y: v.y,
            value: 3,
            color: '#f43f5e',
          });
        }
        if (v.hp <= 0) {
          v.alive = false;
          events.push({
            type: 'explosion',
            x: v.x,
            y: v.y,
            text: 'ゾーン破壊',
            color: '#f43f5e',
            team: v.team,
          });
        }
      }
    }
  }

  // Vehicle-to-vehicle collisions (+ ram damage for dash/rammer!)
  for (let i = 0; i < state.vehicles.length; i++) {
    for (let j = i + 1; j < state.vehicles.length; j++) {
      const a = state.vehicles[i];
      const b = state.vehicles[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius - 4;
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const relNormal = rvx * nx + rvy * ny;
        if (relNormal < 0) {
          const impulse = -0.9 * relNormal;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          // High-speed ramming damage (especially for dash or Rammer archetype)
          const impactSpeed = Math.abs(relNormal);
          if (impactSpeed > 240 && a.team !== b.team) {
            const aSpeed = Math.hypot(a.vx, a.vy);
            const bSpeed = Math.hypot(b.vx, b.vy);
            const aIsAttacker = a.dashTimer > 0 || a.archetype === 'rammer' || aSpeed > bSpeed;
            const victim = aIsAttacker ? b : a;
            const attacker = aIsAttacker ? a : b;
            const dmg = Math.round(
              clamp((impactSpeed - 180) * (attacker.archetype === 'rammer' ? 0.095 : 0.055), 6, 26)
            );
            applyDamageToChassis(victim, attacker, dmg, events);
          }
        }
      }
    }
  }

  // Update projectiles & exact part-destruction hit detection
  const remainingProjectiles: ProjectileEntity[] = [];
  for (const p of state.projectiles) {
    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    if (
      p.life <= 0 ||
      p.x < 0 ||
      p.x > arena.width ||
      p.y < 0 ||
      p.y > arena.height
    ) {
      continue;
    }

    // Check obstacle hit
    let hitWall = false;
    for (const obs of arena.obstacles) {
      if (
        p.x + p.radius >= obs.x &&
        p.x - p.radius <= obs.x + obs.w &&
        p.y + p.radius >= obs.y &&
        p.y - p.radius <= obs.y + obs.h
      ) {
        hitWall = true;
        break;
      }
    }
    if (hitWall) {
      events.push({
        type: 'hit_armor',
        x: p.x,
        y: p.y,
        color: p.color,
        value: p.splashRadius > 25 ? 2 : 1,
      });
      if (p.splashRadius > 0) {
        applySplashDamage(p, state.vehicles, events);
      }
      continue;
    }

    // Check enemy vehicle hits with substep sampling to avoid tunneling
    let hitSomething = false;
    const steps = 3;
    for (let s = 1; s <= steps && !hitSomething; s++) {
      const t = s / steps;
      const sx = prevX + (p.x - prevX) * t;
      const sy = prevY + (p.y - prevY) * t;

      for (const v of state.vehicles) {
        if (!v.alive || v.team === p.team) continue;
        // Quick broadphase check
        if (Math.hypot(sx - v.x, sy - v.y) > 76) continue;

        const attacker = state.vehicles.find((u) => u.id === p.ownerId);

        // 1) Check EXPOSED WEAPON PODS first when deployed in ADS!
        if (v.adsDeploy > 0.25) {
          for (const w of v.weapons) {
            if (w.destroyed) continue;
            const pod = getWeaponPodWorldRect(v, w);
            if (
              pointInOBB(
                sx,
                sy,
                pod.x,
                pod.y,
                pod.angle,
                pod.lw / 2,
                pod.lh / 2,
                p.radius + 1
              )
            ) {
              const partDmg = Math.round(p.damage * p.partDamageMult);
              w.hp -= partDmg;
              w.hitFlash = 1;
              if (attacker) attacker.damageDealt += partDmg;
              if (w.hp <= 0) {
                w.hp = 0;
                w.destroyed = true;
                if (attacker) attacker.partsDestroyed += 1;
                events.push({
                  type: 'break_weapon',
                  x: pod.x,
                  y: pod.y,
                  text: '武器破壊！',
                  color: '#f59e0b',
                  team: v.team,
                });
              } else {
                events.push({
                  type: 'hit_weapon',
                  x: sx,
                  y: sy,
                  value: partDmg,
                  color: '#fbbf24',
                });
              }
              hitSomething = true;
              break;
            }
          }
          if (hitSomething) break;
        }

        // 2) Check INTACT ARMOR PLATES in chassis local frame
        const dx = sx - v.x;
        const dy = sy - v.y;
        const cos = Math.cos(-v.bodyAngle);
        const sin = Math.sin(-v.bodyAngle);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;

        for (const a of v.armors) {
          if (a.destroyed) continue;
          if (
            Math.abs(lx - a.lx) <= a.lw / 2 + p.radius + 1.5 &&
            Math.abs(ly - a.ly) <= a.lh / 2 + p.radius + 1.5
          ) {
            const partDmg = Math.round(p.damage * p.partDamageMult);
            a.hp -= partDmg;
            a.hitFlash = 1;
            if (attacker) attacker.damageDealt += partDmg;
            if (a.hp <= 0) {
              a.hp = 0;
              a.destroyed = true;
              if (attacker) attacker.partsDestroyed += 1;
              events.push({
                type: 'break_armor',
                x: sx,
                y: sy,
                text: '装甲破壊！',
                color: '#cbd5e1',
                team: v.team,
              });
            } else {
              events.push({
                type: 'hit_armor',
                x: sx,
                y: sy,
                value: partDmg,
                color: '#e2e8f0',
              });
            }
            hitSomething = true;
            break;
          }
        }
        if (hitSomething) break;

        // 3) GAP or UNARMORED CHASSIS -> FULL DAMAGE!
        if (
          Math.abs(lx) <= CHASSIS_HALF_L + p.radius &&
          Math.abs(ly) <= CHASSIS_HALF_W + p.radius
        ) {
          applyDamageToChassis(v, attacker, p.damage, events, sx, sy);
          hitSomething = true;
          break;
        }
      }
    }

    if (hitSomething) {
      if (p.splashRadius > 24) {
        applySplashDamage(p, state.vehicles, events);
      }
      continue;
    }

    remainingProjectiles.push(p);
  }

  state.projectiles = remainingProjectiles;

  // Check end condition for 1v1 PvP
  if (!options?.isPvE) {
    const t0Alive = state.vehicles.some((v) => v.team === 0 && v.alive);
    const t1Alive = state.vehicles.some((v) => v.team === 1 && v.alive);
    if (!t0Alive || !t1Alive) {
      state.phase = 'ended';
    }
  }

  return events;
}

function applyDamageToChassis(
  victim: VehicleEntity,
  attacker: VehicleEntity | undefined,
  dmg: number,
  events: CombatEvent[],
  hx?: number,
  hy?: number
) {
  if (!victim.alive) return;
  victim.hp = Math.max(0, victim.hp - dmg);
  victim.hitFlash = 1;
  if (attacker) attacker.damageDealt += dmg;
  events.push({
    type: 'hit_chassis',
    x: hx ?? victim.x,
    y: hy ?? victim.y,
    value: dmg,
    color: '#f43f5e',
    team: victim.team,
  });
  if (victim.hp <= 0) {
    victim.alive = false;
    events.push({
      type: 'explosion',
      x: victim.x,
      y: victim.y,
      text: '撃破！',
      color: '#fb923c',
      team: victim.team,
    });
  }
}

function applySplashDamage(
  p: ProjectileEntity,
  vehicles: VehicleEntity[],
  events: CombatEvent[]
) {
  const attacker = vehicles.find((u) => u.id === p.ownerId);
  for (const v of vehicles) {
    if (!v.alive || v.team === p.team) continue;
    const dist = Math.hypot(v.x - p.x, v.y - p.y);
    if (dist <= p.splashRadius + v.radius * 0.6) {
      const falloff = clamp(1 - dist / (p.splashRadius + v.radius * 0.8), 0.2, 0.75);
      const splashDmg = Math.round(p.damage * falloff * 0.55);
      // Damage nearby armor first if intact
      let armorHit = false;
      for (const a of v.armors) {
        if (a.destroyed) continue;
        const cos = Math.cos(v.bodyAngle);
        const sin = Math.sin(v.bodyAngle);
        const ax = v.x + a.lx * cos - a.ly * sin;
        const ay = v.y + a.lx * sin + a.ly * cos;
        if (Math.hypot(ax - p.x, ay - p.y) <= p.splashRadius) {
          a.hp -= Math.round(splashDmg * p.partDamageMult);
          a.hitFlash = 0.8;
          if (attacker) attacker.damageDealt += splashDmg;
          if (a.hp <= 0) {
            a.hp = 0;
            a.destroyed = true;
            if (attacker) attacker.partsDestroyed += 1;
            events.push({
              type: 'break_armor',
              x: ax,
              y: ay,
              text: '爆風破壊！',
              color: '#cbd5e1',
              team: v.team,
            });
          }
          armorHit = true;
        }
      }
      if (!armorHit && splashDmg > 0) {
        applyDamageToChassis(v, attacker, splashDmg, events, v.x, v.y);
      }
    }
  }
}

export function calculateCoins(params: {
  mode: GameMode;
  victory: boolean;
  distanceMoved: number;
  shotsFired: number;
  damageDealt: number;
  wavesCleared?: number;
  bossesCleared?: number;
}): CoinBreakdown {
  if (params.mode === 'friend') {
    return {
      baseCoins: 0,
      winBonus: 0,
      waveCoins: 0,
      bossCoins: 0,
      total: 0,
      afkPenalized: false,
      note: 'フレンド戦はコイン支給対象外です',
    };
  }

  // Minimum activity check (Anti-AFK)
  const activeEnough =
    params.distanceMoved >= 160 || params.shotsFired >= 2 || params.damageDealt >= 25;

  if (params.mode === 'pve') {
    const waves = params.wavesCleared ?? 0;
    const bosses = params.bossesCleared ?? 0;
    if (!activeEnough && waves === 0) {
      return {
        baseCoins: 0,
        winBonus: 0,
        waveCoins: 0,
        bossCoins: 0,
        total: 0,
        afkPenalized: true,
        note: '最低活動量未達（AFK対策）のため報酬なし',
      };
    }
    const baseCoins = 10;
    const waveCoins = waves * 12;
    const bossCoins = bosses * 35;
    return {
      baseCoins,
      winBonus: 0,
      waveCoins,
      bossCoins,
      total: baseCoins + waveCoins + bossCoins,
      afkPenalized: false,
      note: `ウェーブ${waves}達成 / ボス${bosses}撃破`,
    };
  }

  if (!activeEnough) {
    return {
      baseCoins: 0,
      winBonus: 0,
      waveCoins: 0,
      bossCoins: 0,
      total: 0,
      afkPenalized: true,
      note: '最低活動量未達（AFK対策）のため確定コインなし',
    };
  }

  if (params.mode === 'master') {
    // Modest coins + titles in Master Match
    const baseCoins = 8;
    const winBonus = params.victory ? 12 : 0;
    return {
      baseCoins,
      winBonus,
      waveCoins: 0,
      bossCoins: 0,
      total: baseCoins + winBonus,
      afkPenalized: false,
      note: 'マスターマッチ報酬（控えめ設定＋称号対象）',
    };
  }

  // Ranked & Casual: Guaranteed 10 on defeat, +25 win bonus (=35 total)
  const baseCoins = 10;
  const winBonus = params.victory ? 25 : 0;
  return {
    baseCoins,
    winBonus,
    waveCoins: 0,
    bossCoins: 0,
    total: baseCoins + winBonus,
    afkPenalized: false,
    note: params.victory ? '勝利ボーナス込み' : '試合完了確定コイン',
  };
}
