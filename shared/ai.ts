import { normalizeAngle } from './physics.ts';
import type { ArenaDef, EnemyArchetype, InputState, MatchSnapshot, VehicleEntity } from './types.ts';

function obstacleAvoidance(v: VehicleEntity, arena: ArenaDef): { ax: number; ay: number } {
  let ax = 0;
  let ay = 0;
  const lookAhead = 72;
  const px = v.x + Math.cos(v.bodyAngle) * lookAhead;
  const py = v.y + Math.sin(v.bodyAngle) * lookAhead;

  for (const obs of arena.obstacles) {
    const cx = obs.x + obs.w / 2;
    const cy = obs.y + obs.h / 2;
    const pad = 42;
    if (
      px > obs.x - pad &&
      px < obs.x + obs.w + pad &&
      py > obs.y - pad &&
      py < obs.y + obs.h + pad
    ) {
      const dx = v.x - cx;
      const dy = v.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      ax += (dx / d) * 1.4;
      ay += (dy / d) * 1.4;
    }
  }

  // Soft arena wall pushback
  const edge = 95;
  if (v.x < edge) ax += 1.2;
  if (v.x > arena.width - edge) ax -= 1.2;
  if (v.y < edge) ay += 1.2;
  if (v.y > arena.height - edge) ay -= 1.2;

  return { ax, ay };
}

export function computeAIInput(
  ai: VehicleEntity,
  state: MatchSnapshot,
  arena: ArenaDef,
  skillLevel = 0.75
): InputState {
  const enemies = state.vehicles.filter((u) => u.alive && u.team !== ai.team);
  if (enemies.length === 0) {
    return {
      throttle: 0,
      steer: 0,
      aimX: ai.x + Math.cos(ai.turretAngle) * 100,
      aimY: ai.y + Math.sin(ai.turretAngle) * 100,
      ads: false,
      fire: false,
      dash: false,
      reload: false,
    };
  }

  // Pick nearest living enemy
  let target = enemies[0];
  let bestDist = Infinity;
  for (const e of enemies) {
    const d = Math.hypot(e.x - ai.x, e.y - ai.y);
    if (d < bestDist) {
      bestDist = d;
      target = e;
    }
  }

  const dx = target.x - ai.x;
  const dy = target.y - ai.y;
  const dist = Math.hypot(dx, dy) || 1;
  const angleToTarget = Math.atan2(dy, dx);

  // Subtle lead prediction based on skill
  const projSpeed = 620;
  const leadTime = Math.min(0.65, dist / projSpeed) * (0.45 + skillLevel * 0.45);
  const aimX = target.x + target.vx * leadTime;
  const aimY = target.y + target.vy * leadTime;
  const desiredTurret = Math.atan2(aimY - ai.y, aimX - ai.x);
  const turretErr = Math.abs(normalizeAngle(desiredTurret - ai.turretAngle));

  const archetype: EnemyArchetype | undefined = ai.archetype;
  const avoid = obstacleAvoidance(ai, arena);

  let desiredAngle = angleToTarget;
  let throttle = 1;
  let wantDash = false;
  let wantAds = false;
  let wantFire = false;

  // Priority: stay inside shrinking zone if active
  if (state.zone.active) {
    const zd = Math.hypot(ai.x - state.zone.x, ai.y - state.zone.y);
    if (zd > state.zone.radius - 60) {
      desiredAngle = Math.atan2(state.zone.y - ai.y, state.zone.x - ai.x);
      throttle = 1;
    }
  }

  const hasIntactWeapon = ai.weapons.some((w) => !w.destroyed);
  const isReloadingAll = ai.weapons.every((w) => w.destroyed || w.reloading);

  if (archetype === 'rammer') {
    desiredAngle = angleToTarget;
    throttle = 1;
    if (dist < 280 && dist > 90 && ai.dashCooldown <= 0) {
      const bodyErr = Math.abs(normalizeAngle(angleToTarget - ai.bodyAngle));
      if (bodyErr < 0.45) wantDash = true;
    }
    if (hasIntactWeapon && dist < 340 && !isReloadingAll && turretErr < 0.45) {
      wantAds = true;
      wantFire = turretErr < 0.24;
    }
  } else if (archetype === 'flanker') {
    // Orbit around target at medium-close distance
    const orbitSign = (Math.floor(state.timeElapsed / 4) % 2 === 0 ? 1 : -1);
    const orbitAngle = dist < 210 ? angleToTarget + Math.PI * 0.72 * orbitSign
      : dist > 360 ? angleToTarget + Math.PI * 0.28 * orbitSign
      : angleToTarget + Math.PI * 0.52 * orbitSign;
    desiredAngle = orbitAngle;
    throttle = 1;
    if (ai.dashCooldown <= 0 && dist < 300 && Math.random() < 0.025) {
      wantDash = true;
    }
    if (hasIntactWeapon && !isReloadingAll && dist < 490 && turretErr < 0.55) {
      wantAds = true;
      wantFire = turretErr < 0.22;
    }
  } else if (archetype === 'boss') {
    // Heavy juggernaut marches in, sweeps turret, fires heavy rockets relentlessly
    desiredAngle = dist > 260 ? angleToTarget : angleToTarget + Math.PI * 0.35;
    throttle = dist > 180 ? 0.85 : 0.45;
    if (hasIntactWeapon && !isReloadingAll && dist < 640 && turretErr < 0.6) {
      wantAds = true;
      wantFire = turretErr < 0.2;
    }
    if (ai.dashCooldown <= 0 && dist > 380 && Math.random() < 0.015) {
      wantDash = true;
    }
  } else {
    // Gunner / PvP Bot Fallback — smart spacing + periodic peek/ADS
    const idealMin = 240;
    const idealMax = 430;
    const strafeSign = (Math.floor(state.timeElapsed / 3.2 + ai.team) % 2 === 0 ? 1 : -1);
    if (dist < idealMin) {
      desiredAngle = angleToTarget + Math.PI + strafeSign * 0.4;
      throttle = 0.85;
    } else if (dist > idealMax) {
      desiredAngle = angleToTarget + strafeSign * 0.25;
      throttle = 1;
    } else {
      desiredAngle = angleToTarget + strafeSign * (Math.PI * 0.48);
      throttle = 0.78;
    }

    // Only deploy ADS when ready to shoot (avoids exposing guns while reloading!)
    if (hasIntactWeapon && !isReloadingAll && dist < 620) {
      if (turretErr < 0.42) {
        wantAds = true;
        if (turretErr < 0.16 && ai.adsDeploy >= 0.52) {
          wantFire = true;
        }
      }
    }

    // Defensive dash when enemy projectile comes close
    if (ai.dashCooldown <= 0) {
      for (const p of state.projectiles) {
        if (p.team === ai.team) continue;
        const pd = Math.hypot(p.x - ai.x, p.y - ai.y);
        if (pd < 150) {
          wantDash = true;
          break;
        }
      }
    }
  }

  // Blend in obstacle avoidance
  const vx = Math.cos(desiredAngle) + avoid.ax;
  const vy = Math.sin(desiredAngle) + avoid.ay;
  const finalAngle = Math.atan2(vy, vx);
  const bodyErr = normalizeAngle(finalAngle - ai.bodyAngle);
  const steer = Math.max(-1, Math.min(1, bodyErr * 2.2));

  // If facing almost opposite, slow down briefly while turning
  if (Math.abs(bodyErr) > 2.2) {
    throttle = -0.35;
  }

  return {
    throttle,
    steer,
    aimX,
    aimY,
    ads: wantAds,
    fire: wantFire,
    dash: wantDash,
    reload: false,
  };
}
