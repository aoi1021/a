import { SKINS, WEAPON_CATALOG } from '../../shared/catalog.ts';
import {
  CHASSIS_HALF_L,
  CHASSIS_HALF_W,
  WEAPON_POD_BASE_LATERAL,
  WEAPON_POD_DEPLOY_LATERAL,
  WEAPON_POD_FORWARD,
  WEAPON_POD_LENGTH,
  WEAPON_POD_WIDTH,
} from '../../shared/physics.ts';
import type {
  ArenaDef,
  CombatEvent,
  MatchSnapshot,
  VehicleEntity,
} from '../../shared/types.ts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  drag: number;
  shape: 'circle' | 'rect' | 'ring';
  angle?: number;
  vAngle?: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

export class CombatRenderer {
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private skids: SkidMark[] = [];
  private prevPos = new Map<string, { x: number; y: number }>();
  private shake = 0;

  reset() {
    this.particles = [];
    this.texts = [];
    this.skids = [];
    this.prevPos.clear();
    this.shake = 0;
  }

  ingestEvents(events: CombatEvent[]) {
    for (const ev of events) {
      if (ev.type === 'fire') {
        const a = ev.angle ?? 0;
        const count = ev.weaponId === 'heavy_rocket' ? 10 : ev.weaponId === 'machine_gun' ? 3 : 6;
        for (let i = 0; i < count; i++) {
          const sp = a + (Math.random() - 0.5) * 0.7;
          const spd = 80 + Math.random() * 190;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(sp) * spd,
            vy: Math.sin(sp) * spd,
            size: ev.weaponId === 'heavy_rocket' ? 5 : 3,
            color: i % 2 === 0 ? '#fef08a' : ev.color ?? '#f59e0b',
            life: 0.16 + Math.random() * 0.14,
            maxLife: 0.3,
            drag: 4,
            shape: 'circle',
          });
        }
        if (ev.weaponId === 'heavy_rocket') this.shake = Math.max(this.shake, 4.5);
      } else if (ev.type === 'hit_armor' || ev.type === 'hit_weapon') {
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 60 + Math.random() * 170;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 2.5 + Math.random() * 2,
            color: ev.type === 'hit_weapon' ? '#fbbf24' : '#e2e8f0',
            life: 0.2 + Math.random() * 0.15,
            maxLife: 0.35,
            drag: 5,
            shape: 'circle',
          });
        }
        if (ev.value && ev.value > 0) {
          this.texts.push({
            x: ev.x + (Math.random() - 0.5) * 14,
            y: ev.y - 12,
            vy: -36,
            text: `${ev.value}`,
            color: ev.type === 'hit_weapon' ? '#fde047' : '#cbd5e1',
            life: 0.55,
            maxLife: 0.55,
            scale: 0.9,
          });
        }
      } else if (ev.type === 'hit_chassis') {
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 70 + Math.random() * 180;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 3 + Math.random() * 2.5,
            color: i % 2 === 0 ? '#f43f5e' : '#fb923c',
            life: 0.22 + Math.random() * 0.18,
            maxLife: 0.4,
            drag: 4,
            shape: 'circle',
          });
        }
        if (ev.value && ev.value > 0) {
          this.texts.push({
            x: ev.x + (Math.random() - 0.5) * 16,
            y: ev.y - 14,
            vy: -44,
            text: `-${ev.value}`,
            color: '#fb7185',
            life: 0.65,
            maxLife: 0.65,
            scale: 1.05,
          });
        }
        this.shake = Math.max(this.shake, 3);
      } else if (ev.type === 'break_armor' || ev.type === 'break_weapon') {
        this.shake = Math.max(this.shake, 7.5);
        this.particles.push({
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          size: 16,
          color: ev.color ?? '#f59e0b',
          life: 0.35,
          maxLife: 0.35,
          drag: 1,
          shape: 'ring',
        });
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 80 + Math.random() * 220;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 5 + Math.random() * 5,
            color: i % 3 === 0 ? '#f59e0b' : ev.type === 'break_weapon' ? '#ef4444' : '#94a3b8',
            life: 0.55 + Math.random() * 0.35,
            maxLife: 0.9,
            drag: 2.5,
            shape: 'rect',
            angle: Math.random() * Math.PI,
            vAngle: (Math.random() - 0.5) * 12,
          });
        }
        if (ev.text) {
          this.texts.push({
            x: ev.x,
            y: ev.y - 24,
            vy: -38,
            text: ev.text,
            color: ev.type === 'break_weapon' ? '#fde047' : '#e2e8f0',
            life: 1.15,
            maxLife: 1.15,
            scale: 1.25,
          });
        }
      } else if (ev.type === 'explosion') {
        this.shake = Math.max(this.shake, 14);
        this.particles.push({
          x: ev.x,
          y: ev.y,
          vx: 0,
          vy: 0,
          size: 28,
          color: '#fb923c',
          life: 0.55,
          maxLife: 0.55,
          drag: 1,
          shape: 'ring',
        });
        for (let i = 0; i < 32; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 40 + Math.random() * 290;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 5 + Math.random() * 8,
            color: i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#f97316' : '#ef4444',
            life: 0.5 + Math.random() * 0.45,
            maxLife: 0.95,
            drag: 2.2,
            shape: i % 4 === 0 ? 'rect' : 'circle',
            angle: Math.random() * Math.PI,
            vAngle: (Math.random() - 0.5) * 10,
          });
        }
        if (ev.text) {
          this.texts.push({
            x: ev.x,
            y: ev.y - 30,
            vy: -32,
            text: ev.text,
            color: '#fb923c',
            life: 1.4,
            maxLife: 1.4,
            scale: 1.45,
          });
        }
      } else if (ev.type === 'dash') {
        const backAngle = (ev.angle ?? 0) + Math.PI;
        for (let i = 0; i < 10; i++) {
          const a = backAngle + (Math.random() - 0.5) * 0.7;
          const spd = 70 + Math.random() * 140;
          this.particles.push({
            x: ev.x + Math.cos(backAngle) * 24,
            y: ev.y + Math.sin(backAngle) * 24,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 4 + Math.random() * 4,
            color: i % 2 === 0 ? '#38bdf8' : '#e0f2fe',
            life: 0.25 + Math.random() * 0.15,
            maxLife: 0.4,
            drag: 3.5,
            shape: 'circle',
          });
        }
      } else if (ev.type === 'zone_tick' || ev.type === 'wave_clear') {
        if (ev.text) {
          this.texts.push({
            x: ev.x,
            y: ev.y - 26,
            vy: -25,
            text: ev.text,
            color: ev.color ?? '#f43f5e',
            life: 1.4,
            maxLife: 1.4,
            scale: 1.35,
          });
        }
      }
    }
  }

  update(dt: number, state: MatchSnapshot) {
    this.shake = Math.max(0, this.shake - dt * 28);

    // Record tire skid marks when drifting or dashing
    for (const v of state.vehicles) {
      if (!v.alive) {
        this.prevPos.delete(v.id);
        continue;
      }
      const prev = this.prevPos.get(v.id);
      const speed = Math.hypot(v.vx, v.vy);
      if (prev && (v.dashTimer > 0 || (speed > 130 && Math.abs(v.angularVel) > 1.25))) {
        const cos = Math.cos(v.bodyAngle);
        const sin = Math.sin(v.bodyAngle);
        for (const side of [-14, 14]) {
          this.skids.push({
            x1: prev.x - cos * 16 - sin * side,
            y1: prev.y - sin * 16 + cos * side,
            x2: v.x - cos * 16 - sin * side,
            y2: v.y - sin * 16 + cos * side,
            life: 3.2,
          });
        }
      }
      this.prevPos.set(v.id, { x: v.x, y: v.y });
    }

    if (this.skids.length > 260) {
      this.skids.splice(0, this.skids.length - 260);
    }
    this.skids = this.skids.filter((s) => {
      s.life -= dt;
      return s.life > 0;
    });

    // Update particles
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.shape === 'ring') {
        p.size += dt * 150;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-p.drag * dt);
        p.vy *= Math.exp(-p.drag * dt);
        if (p.angle !== undefined && p.vAngle !== undefined) {
          p.angle += p.vAngle * dt;
        }
      }
      return p.life > 0;
    });

    // Update floating texts
    this.texts = this.texts.filter((t) => {
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.2 * dt);
      return t.life > 0;
    });
  }

  render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    arena: ArenaDef,
    state: MatchSnapshot,
    myId: string,
    mouseWorld: { x: number; y: number }
  ): { camX: number; camY: number; scale: number } {
    ctx.save();
    ctx.fillStyle = '#0f1115';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Camera follows player smoothly, zoomed to keep comfortable arena view
    const me = state.vehicles.find((v) => v.id === myId) ?? state.vehicles[0];
    const baseScale = Math.min(canvasW / 1080, canvasH / 680);
    const scale = Math.max(0.72, Math.min(1.15, baseScale));

    const viewW = canvasW / scale;
    const viewH = canvasH / scale;
    let camX = me ? me.x : arena.width / 2;
    let camY = me ? me.y : arena.height / 2;

    if (arena.width <= viewW) {
      camX = arena.width / 2;
    } else {
      camX = Math.max(viewW / 2 - 20, Math.min(arena.width - viewW / 2 + 20, camX));
    }
    if (arena.height <= viewH) {
      camY = arena.height / 2;
    } else {
      camY = Math.max(viewH / 2 - 20, Math.min(arena.height - viewH / 2 + 20, camY));
    }

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.translate(canvasW / 2 + shakeX, canvasH / 2 + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);

    // === ARENA FLOOR ===
    ctx.fillStyle = arena.bgColor;
    ctx.fillRect(0, 0, arena.width, arena.height);

    // Tactical grid lines
    ctx.strokeStyle = arena.gridColor;
    ctx.lineWidth = 1;
    const step = 64;
    ctx.beginPath();
    for (let x = 0; x <= arena.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, arena.height);
    }
    for (let y = 0; y <= arena.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(arena.width, y);
    }
    ctx.stroke();

    // Center duel circle & lane markings
    ctx.strokeStyle = arena.id === 'crimson_pit' ? 'rgba(244,63,94,0.22)' : 'rgba(245,158,11,0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(arena.width / 2, arena.height / 2, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.moveTo(arena.width / 2, 0);
    ctx.lineTo(arena.width / 2, arena.height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Arena steel border
    ctx.strokeStyle = arena.accentColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, arena.width - 6, arena.height - 6);

    // Tire skid marks
    for (const s of this.skids) {
      ctx.strokeStyle = `rgba(10,12,15,${Math.min(0.45, s.life * 0.16)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    // === OBSTACLES ===
    for (const obs of arena.obstacles) {
      // Drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(obs.x + 7, obs.y + 9, obs.w, obs.h);

      // Base body
      ctx.fillStyle = obs.color ?? '#475569';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

      // Corrugation lines for containers
      if (obs.kind === 'container') {
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 2;
        if (obs.w >= obs.h) {
          for (let rx = obs.x + 12; rx < obs.x + obs.w - 4; rx += 12) {
            ctx.beginPath();
            ctx.moveTo(rx, obs.y + 4);
            ctx.lineTo(rx, obs.y + obs.h - 4);
            ctx.stroke();
          }
        } else {
          for (let ry = obs.y + 12; ry < obs.y + obs.h - 4; ry += 12) {
            ctx.beginPath();
            ctx.moveTo(obs.x + 4, ry);
            ctx.lineTo(obs.x + obs.w - 4, ry);
            ctx.stroke();
          }
        }
      }

      // Highlight bevel
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
    }

    // === PLAYER AIM LINE (shows slow turret facing!) ===
    if (me && me.alive) {
      const tx = me.x + Math.cos(me.turretAngle) * 260;
      const ty = me.y + Math.sin(me.turretAngle) * 260;
      ctx.save();
      ctx.strokeStyle = me.ads ? 'rgba(251,191,36,0.48)' : 'rgba(148,163,184,0.2)';
      ctx.lineWidth = me.ads ? 2 : 1.5;
      ctx.setLineDash(me.ads ? [8, 6] : [5, 10]);
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }

    // === VEHICLES ===
    for (const v of state.vehicles) {
      if (!v.alive) continue;
      this.drawVehicle(ctx, v, v.id === myId);
    }

    // === PROJECTILES ===
    for (const p of state.projectiles) {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      if (p.weaponId === 'heavy_rocket') {
        // Exhaust tail
        ctx.fillStyle = 'rgba(251,146,60,0.45)';
        ctx.fillRect(-18, -3.5, 14, 7);
        // Rocket body
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-6, -4.5, 14, 9);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(3, -4, 6, 8);
      } else if (p.weaponId === 'machine_gun') {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-8, -1.8, 13, 3.6);
      } else {
        // Missile pod projectile
        ctx.fillStyle = 'rgba(245,158,11,0.42)';
        ctx.fillRect(-14, -2.5, 10, 5);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-5, -3, 12, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(3, -2, 4, 4);
      }
      ctx.restore();
    }

    // === PARTICLES ===
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'rect') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle ?? 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // === SHRINKING ZONE ===
    if (state.zone.active) {
      ctx.save();
      // Red translucent area outside circle using even-odd fill
      ctx.fillStyle = 'rgba(225,29,72,0.22)';
      ctx.beginPath();
      ctx.rect(-1000, -1000, arena.width + 2000, arena.height + 2000);
      ctx.arc(state.zone.x, state.zone.y, state.zone.radius, 0, Math.PI * 2, true);
      ctx.fill('evenodd');

      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.arc(state.zone.x, state.zone.y, state.zone.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // === FLOATING TEXTS ===
    for (const t of this.texts) {
      const alpha = Math.max(0, t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(14 * t.scale)}px "Chakra Petch", "Noto Sans JP", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // === MOUSE RETICLE ===
    if (me && me.alive) {
      ctx.save();
      ctx.translate(mouseWorld.x, mouseWorld.y);
      ctx.strokeStyle = me.ads ? '#fbbf24' : 'rgba(226,232,240,0.65)';
      ctx.lineWidth = 2;
      const r = me.ads ? 11 : 15;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r - 5, 0);
      ctx.lineTo(-r + 4, 0);
      ctx.moveTo(r - 4, 0);
      ctx.lineTo(r + 5, 0);
      ctx.moveTo(0, -r - 5);
      ctx.lineTo(0, -r + 4);
      ctx.moveTo(0, r - 4);
      ctx.lineTo(0, r + 5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    return { camX, camY, scale };
  }

  private drawVehicle(ctx: CanvasRenderingContext2D, v: VehicleEntity, isMe: boolean) {
    const skin = SKINS[v.skinId] ?? SKINS.default;
    const bodyPrimary = isMe ? skin.primary : v.archetype === 'rammer' ? '#ef4444'
      : v.archetype === 'flanker' ? '#06b6d4'
      : v.archetype === 'boss' ? '#991b1b'
      : '#f43f5e';
    const bodyAccent = isMe ? skin.accent : '#fecdd3';

    ctx.save();
    ctx.translate(v.x, v.y);

    // Shadow
    ctx.save();
    ctx.translate(4, 6);
    ctx.rotate(v.bodyAngle);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(-CHASSIS_HALF_L - 2, -CHASSIS_HALF_W - 4, CHASSIS_HALF_L * 2 + 4, CHASSIS_HALF_W * 2 + 8);
    ctx.restore();

    // Rotate chassis
    ctx.save();
    ctx.rotate(v.bodyAngle);

    // 4 Wheels
    ctx.fillStyle = '#0f172a';
    const wheelPositions = [
      [15, -CHASSIS_HALF_W - 3],
      [15, CHASSIS_HALF_W - 3],
      [-17, -CHASSIS_HALF_W - 3],
      [-17, CHASSIS_HALF_W - 3],
    ];
    for (const [wx, wy] of wheelPositions) {
      ctx.fillRect(wx - 7, wy, 14, 6);
    }

    // Core Chassis Body
    ctx.fillStyle = v.hitFlash > 0.25 ? '#ffffff' : '#1e293b';
    ctx.fillRect(-CHASSIS_HALF_L, -CHASSIS_HALF_W, CHASSIS_HALF_L * 2, CHASSIS_HALF_W * 2);

    // Painted racing stripe / faction shell
    ctx.fillStyle = v.hitFlash > 0.25 ? '#ffffff' : bodyPrimary;
    ctx.fillRect(-CHASSIS_HALF_L + 3, -CHASSIS_HALF_W + 4, CHASSIS_HALF_L * 2 - 8, CHASSIS_HALF_W * 2 - 8);

    // Accent hood stripe & front headlights
    ctx.fillStyle = bodyAccent;
    ctx.fillRect(CHASSIS_HALF_L - 14, -4, 11, 8);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(CHASSIS_HALF_L - 2, -13, 3, 6);
    ctx.fillRect(CHASSIS_HALF_L - 2, 7, 3, 6);

    // Outline
    ctx.strokeStyle = isMe ? '#e0f2fe' : '#fda4af';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-CHASSIS_HALF_L, -CHASSIS_HALF_W, CHASSIS_HALF_L * 2, CHASSIS_HALF_W * 2);

    // Rammer spike front wedge
    if (v.archetype === 'rammer') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(CHASSIS_HALF_L, -14);
      ctx.lineTo(CHASSIS_HALF_L + 12, 0);
      ctx.lineTo(CHASSIS_HALF_L, 14);
      ctx.closePath();
      ctx.fill();
    }

    // Dash exhaust flame
    if (v.dashTimer > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-CHASSIS_HALF_L, -10);
      ctx.lineTo(-CHASSIS_HALF_L - 22 - Math.random() * 10, -4);
      ctx.lineTo(-CHASSIS_HALF_L, -2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-CHASSIS_HALF_L, 2);
      ctx.lineTo(-CHASSIS_HALF_L - 22 - Math.random() * 10, 4);
      ctx.lineTo(-CHASSIS_HALF_L, 10);
      ctx.fill();
    }

    // === INTACT ARMOR PLATES (exact grid positions!) ===
    for (const a of v.armors) {
      if (a.destroyed) continue;
      const ratio = a.hp / a.maxHp;
      ctx.fillStyle =
        a.hitFlash > 0.25
          ? '#ffffff'
          : ratio > 0.6
          ? a.color
          : ratio > 0.3
          ? '#f59e0b'
          : '#ef4444';
      ctx.fillRect(a.lx - a.lw / 2, a.ly - a.lh / 2, a.lw, a.lh);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(a.lx - a.lw / 2, a.ly - a.lh / 2, a.lw, a.lh);

      // Subtle rivet dots
      ctx.fillStyle = 'rgba(15,23,42,0.45)';
      ctx.fillRect(a.lx - 1.5, a.ly - 1.5, 3, 3);
    }

    ctx.restore(); // end chassis rotation

    // === TURRET & DEPLOYABLE ADS WEAPONS ===
    ctx.save();
    ctx.rotate(v.turretAngle);

    // Weapon deployment rails + pods
    const lateral =
      WEAPON_POD_BASE_LATERAL +
      (WEAPON_POD_DEPLOY_LATERAL - WEAPON_POD_BASE_LATERAL) * v.adsDeploy;

    for (const w of v.weapons) {
      if (w.destroyed) continue;
      const def = WEAPON_CATALOG[w.weaponId];
      const py = w.side * lateral;

      // Mechanical rail arm extending out from turret
      if (v.adsDeploy > 0.08) {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(2, w.side * 8);
        ctx.lineTo(WEAPON_POD_FORWARD, py);
        ctx.stroke();
      }

      // Exposed hitbox glow border while deployed in ADS!
      if (v.adsDeploy > 0.35) {
        ctx.strokeStyle = isMe ? 'rgba(251,191,36,0.75)' : 'rgba(244,63,94,0.85)';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(
          WEAPON_POD_FORWARD - WEAPON_POD_LENGTH / 2 - 2,
          py - WEAPON_POD_WIDTH / 2 - 2,
          WEAPON_POD_LENGTH + 4,
          WEAPON_POD_WIDTH + 4
        );
      }

      // Weapon pod body
      ctx.fillStyle = w.hitFlash > 0.25 ? '#ffffff' : '#334155';
      ctx.fillRect(
        WEAPON_POD_FORWARD - WEAPON_POD_LENGTH / 2,
        py - WEAPON_POD_WIDTH / 2,
        WEAPON_POD_LENGTH,
        WEAPON_POD_WIDTH
      );
      ctx.fillStyle = def.color;
      ctx.fillRect(
        WEAPON_POD_FORWARD + 3,
        py - WEAPON_POD_WIDTH / 2 + 2,
        WEAPON_POD_LENGTH / 2 - 3,
        WEAPON_POD_WIDTH - 4
      );
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(
        WEAPON_POD_FORWARD - WEAPON_POD_LENGTH / 2,
        py - WEAPON_POD_WIDTH / 2,
        WEAPON_POD_LENGTH,
        WEAPON_POD_WIDTH
      );
    }

    // Turret dome
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bodyPrimary;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    // Forward turret notch
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(4, -2.5, 9, 5);

    ctx.restore(); // end turret rotation

    // === OVERHEAD NAME & HP BAR ===
    const barW = 54;
    const barH = 6;
    const hpRatio = Math.max(0, v.hp / v.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(-barW / 2, -48, barW, barH);
    ctx.fillStyle = isMe ? '#38bdf8' : '#f43f5e';
    ctx.fillRect(-barW / 2 + 1, -47, (barW - 2) * hpRatio, barH - 2);

    ctx.font = '700 10px "Chakra Petch", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(248,250,252,0.92)';
    ctx.fillText(isMe ? 'YOU' : v.name, 0, -53);

    ctx.restore();
  }
}
