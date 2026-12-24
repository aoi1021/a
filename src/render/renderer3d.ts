import { SKINS, WEAPON_CATALOG } from '../../shared/catalog.ts';
import {
  CHASSIS_HALF_L,
  CHASSIS_HALF_W,
  WEAPON_POD_BASE_LATERAL,
  WEAPON_POD_DEPLOY_LATERAL,
  WEAPON_POD_FORWARD,
} from '../../shared/physics.ts';
import type { ArenaDef, CombatEvent, MatchSnapshot, VehicleEntity } from '../../shared/types.ts';

type Vec3 = [number, number, number];
type CameraMode = 'first' | 'third' | 'overhead';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 uViewProjection;
uniform mat4 uModel;
uniform mat3 uNormalMatrix;
varying vec3 vNormal;
void main() {
  vNormal = normalize(uNormalMatrix * aNormal);
  gl_Position = uViewProjection * uModel * vec4(aPosition, 1.0);
}`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform vec4 uColor;
varying vec3 vNormal;
void main() {
  vec3 lightDirection = normalize(vec3(-0.38, 0.82, 0.42));
  float light = 0.48 + max(dot(normalize(vNormal), lightDirection), 0.0) * 0.58;
  gl_FragColor = vec4(uColor.rgb * light, uColor.a);
}`;

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, 2 * near * far * range, 0,
  ]);
}

function lookAt(eye: Vec3, target: Vec3): Float32Array {
  const z = normalize(subtract(eye, target));
  const x = normalize(cross([0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] =
        a[row] * b[col * 4] +
        a[4 + row] * b[col * 4 + 1] +
        a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function colorToRgba(hex: string, alpha = 1): [number, number, number, number] {
  const value = hex.replace('#', '');
  const expanded = value.length === 3 ? [...value].map((part) => part + part).join('') : value;
  const number = Number.parseInt(expanded.slice(0, 6), 16);
  if (!Number.isFinite(number)) return [0.4, 0.45, 0.52, alpha];
  return [
    ((number >> 16) & 255) / 255,
    ((number >> 8) & 255) / 255,
    (number & 255) / 255,
    alpha,
  ];
}

function makeCubeGeometry(): { positions: Float32Array; normals: Float32Array } {
  const faces: Array<{ normal: Vec3; corners: Vec3[] }> = [
    { normal: [0, 0, 1], corners: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { normal: [0, 0, -1], corners: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { normal: [1, 0, 0], corners: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { normal: [-1, 0, 0], corners: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { normal: [0, 1, 0], corners: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { normal: [0, -1, 0], corners: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  for (const face of faces) {
    const [a, b, c, d] = face.corners;
    for (const vertex of [a, b, c, a, c, d]) {
      positions.push(...vertex);
      normals.push(...face.normal);
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}

function modelMatrix(
  x: number,
  y: number,
  z: number,
  rotation: number,
  sx: number,
  sy: number,
  sz: number
): { model: Float32Array; normal: Float32Array } {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    model: new Float32Array([
      c * sx, 0, -s * sx, 0,
      0, sy, 0, 0,
      s * sz, 0, c * sz, 0,
      x, y, z, 1,
    ]),
    normal: new Float32Array([
      c / sx, 0, -s / sx,
      0, 1 / sy, 0,
      s / sz, 0, c / sz,
    ]),
  };
}

function localToWorld(vehicle: VehicleEntity, x: number, z: number, turret = false): Vec3 {
  const angle = turret ? vehicle.turretAngle : vehicle.bodyAngle;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [vehicle.x + x * cos - z * sin, 0, vehicle.y + x * sin + z * cos];
}

export class CombatRenderer3D {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private normalBuffer: WebGLBuffer | null = null;
  private positionLocation = -1;
  private normalLocation = -1;
  private viewProjectionLocation: WebGLUniformLocation | null = null;
  private modelLocation: WebGLUniformLocation | null = null;
  private normalMatrixLocation: WebGLUniformLocation | null = null;
  private colorLocation: WebGLUniformLocation | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private cameraMode: CameraMode = 'third';
  private orbitYaw = 0;
  private orbitPitch = 0.12;
  private zoom = 1;
  private cameraPosition: Vec3 = [0, 180, 280];
  private cameraTarget: Vec3 = [0, 0, 0];
  private particles: Particle[] = [];
  private shake = 0;

  get cameraModeLabel(): string {
    return this.cameraMode === 'first' ? '一人称' : this.cameraMode === 'overhead' ? '見下ろし' : '三人称';
  }

  reset(): void {
    this.particles = [];
    this.shake = 0;
    this.cameraMode = 'third';
    this.orbitYaw = 0;
    this.orbitPitch = 0.12;
    this.zoom = 1;
  }

  initialize(canvas: HTMLCanvasElement): void {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('このブラウザーではWebGLが利用できません。');

    const program = gl.createProgram();
    if (!program) throw new Error('3D描画プログラムを初期化できません。');
    const vertexShader = this.createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = this.createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? 'unknown shader error';
      gl.deleteProgram(program);
      throw new Error(`3D描画シェーダーを初期化できません: ${message}`);
    }

    const geometry = makeCubeGeometry();
    const positionBuffer = gl.createBuffer();
    const normalBuffer = gl.createBuffer();
    if (!positionBuffer || !normalBuffer) throw new Error('3Dジオメトリを初期化できません。');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);

    this.gl = gl;
    this.program = program;
    this.positionBuffer = positionBuffer;
    this.normalBuffer = normalBuffer;
    this.positionLocation = gl.getAttribLocation(program, 'aPosition');
    this.normalLocation = gl.getAttribLocation(program, 'aNormal');
    this.viewProjectionLocation = gl.getUniformLocation(program, 'uViewProjection');
    this.modelLocation = gl.getUniformLocation(program, 'uModel');
    this.normalMatrixLocation = gl.getUniformLocation(program, 'uNormalMatrix');
    this.colorLocation = gl.getUniformLocation(program, 'uColor');
    this.canvas = canvas;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  dispose(): void {
    const gl = this.gl;
    if (gl) {
      if (this.positionBuffer) gl.deleteBuffer(this.positionBuffer);
      if (this.normalBuffer) gl.deleteBuffer(this.normalBuffer);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.gl = null;
    this.program = null;
    this.positionBuffer = null;
    this.normalBuffer = null;
    this.canvas = null;
    this.particles = [];
  }

  cycleCamera(): void {
    this.cameraMode =
      this.cameraMode === 'first' ? 'third' : this.cameraMode === 'third' ? 'overhead' : 'first';
  }

  orbit(dx: number, dy: number): void {
    this.orbitYaw -= dx * 0.006;
    this.orbitPitch = Math.max(-0.08, Math.min(0.88, this.orbitPitch + dy * 0.004));
  }

  zoomBy(delta: number): void {
    this.zoom = Math.max(0.58, Math.min(1.8, this.zoom * Math.exp(delta * 0.001)));
  }

  ingestEvents(events: CombatEvent[]): void {
    for (const event of events) {
      if (event.type === 'fire') {
        for (let i = 0; i < 7; i += 1) {
          const angle = (event.angle ?? 0) + (Math.random() - 0.5) * 0.8;
          const speed = 70 + Math.random() * 150;
          this.particles.push({
            x: event.x,
            y: event.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.2 + Math.random() * 0.16,
            maxLife: 0.36,
            color: event.color ?? '#fbbf24',
            size: 3 + Math.random() * 4,
          });
        }
      } else if (event.type === 'hit_armor' || event.type === 'hit_weapon' || event.type === 'hit_chassis') {
        for (let i = 0; i < 8; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 40 + Math.random() * 125;
          this.particles.push({
            x: event.x,
            y: event.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.22 + Math.random() * 0.22,
            maxLife: 0.44,
            color: event.type === 'hit_chassis' ? '#fb7185' : '#fbbf24',
            size: 3 + Math.random() * 4,
          });
        }
      } else if (event.type === 'break_armor' || event.type === 'break_weapon' || event.type === 'explosion') {
        this.shake = Math.max(this.shake, event.type === 'explosion' ? 11 : 5);
        for (let i = 0; i < 18; i += 1) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 65 + Math.random() * 185;
          this.particles.push({
            x: event.x,
            y: event.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.38 + Math.random() * 0.4,
            maxLife: 0.78,
            color: event.color ?? (event.type === 'break_weapon' ? '#ef4444' : '#f59e0b'),
            size: 4 + Math.random() * 7,
          });
        }
      }
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 24);
    this.particles = this.particles.filter((particle) => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-2.2 * dt);
      particle.vy *= Math.exp(-2.2 * dt);
      return particle.life > 0;
    });
  }

  screenToWorld(screenX: number, screenY: number, width: number, height: number): { x: number; y: number } {
    const forward = normalize(subtract(this.cameraTarget, this.cameraPosition));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const fovScale = Math.tan(Math.PI / 7);
    const ndcX = (screenX / width) * 2 - 1;
    const ndcY = 1 - (screenY / height) * 2;
    const aspect = width / Math.max(1, height);
    const direction = normalize([
      forward[0] + right[0] * ndcX * fovScale * aspect + up[0] * ndcY * fovScale,
      forward[1] + right[1] * ndcX * fovScale * aspect + up[1] * ndcY * fovScale,
      forward[2] + right[2] * ndcX * fovScale * aspect + up[2] * ndcY * fovScale,
    ]);
    if (direction[1] > -0.001) return { x: this.cameraTarget[0], y: this.cameraTarget[2] };
    const distance = -this.cameraPosition[1] / direction[1];
    if (distance <= 0) return { x: this.cameraTarget[0], y: this.cameraTarget[2] };
    return {
      x: this.cameraPosition[0] + direction[0] * distance,
      y: this.cameraPosition[2] + direction[2] * distance,
    };
  }

  render(
    canvas: HTMLCanvasElement,
    arena: ArenaDef,
    state: MatchSnapshot,
    myId: string
  ): void {
    const gl = this.gl;
    const program = this.program;
    if (!gl || !program || !this.positionBuffer || !this.normalBuffer) return;
    const width = canvas.width;
    const height = canvas.height;
    if (!width || !height) return;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.035, 0.047, 0.063, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.enableVertexAttribArray(this.positionLocation);
    gl.vertexAttribPointer(this.positionLocation, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.enableVertexAttribArray(this.normalLocation);
    gl.vertexAttribPointer(this.normalLocation, 3, gl.FLOAT, false, 0, 0);

    const me = state.vehicles.find((vehicle) => vehicle.id === myId) ?? state.vehicles[0];
    this.setCamera(me, arena);
    const projection = perspective(Math.PI / 3.5, width / height, 1, 3200);
    const view = lookAt(this.cameraPosition, this.cameraTarget);
    const viewProjection = multiply(projection, view);
    gl.uniformMatrix4fv(this.viewProjectionLocation, false, viewProjection);

    this.drawArena(arena);
    for (const projectile of state.projectiles) {
      const angle = Math.atan2(projectile.vy, projectile.vx);
      this.drawBox(projectile.x, 6, projectile.y, -angle, 17, 6, 7, projectile.color);
      this.drawBox(
        projectile.x - Math.cos(angle) * 7,
        7,
        projectile.y - Math.sin(angle) * 7,
        -angle,
        12,
        3,
        3,
        projectile.weaponId === 'machine_gun' ? '#fef08a' : '#fb923c',
        0.6
      );
    }
    for (const vehicle of state.vehicles) {
      if (vehicle.alive) this.drawVehicle(vehicle, vehicle.id === myId);
    }
    if (state.zone.active) this.drawZone(state);
    for (const particle of this.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      this.drawBox(particle.x, 7 + (1 - alpha) * 15, particle.y, 0, particle.size, particle.size, particle.size, particle.color, alpha);
    }
  }

  private createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('3Dシェーダーを作成できません。');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) ?? 'unknown shader error';
      gl.deleteShader(shader);
      throw new Error(`3Dシェーダーのコンパイルに失敗しました: ${message}`);
    }
    return shader;
  }

  private setCamera(me: VehicleEntity | undefined, arena: ArenaDef): void {
    const x = me?.x ?? arena.width / 2;
    const z = me?.y ?? arena.height / 2;
    const bodyAngle = me?.bodyAngle ?? 0;
    const angle = this.cameraMode === 'first'
      ? (me?.turretAngle ?? bodyAngle)
      : bodyAngle + this.orbitYaw;
    if (this.cameraMode === 'first') {
      this.cameraPosition = [x - Math.cos(angle) * 18, 42, z - Math.sin(angle) * 18];
      this.cameraTarget = [x + Math.cos(angle) * 220, 42, z + Math.sin(angle) * 220];
      return;
    }
    const distance = (this.cameraMode === 'overhead' ? 670 : 255) / this.zoom;
    const pitch = this.cameraMode === 'overhead' ? 1.22 : Math.max(0.14, Math.min(0.95, 0.48 + this.orbitPitch));
    const horizontal = distance * Math.cos(pitch);
    const height = distance * Math.sin(pitch);
    this.cameraTarget = [x, 18, z];
    this.cameraPosition = [
      x - Math.cos(angle) * horizontal,
      height + (this.cameraMode === 'overhead' ? 30 : 24),
      z - Math.sin(angle) * horizontal,
    ];
    if (this.shake > 0) {
      const offset = (Math.random() - 0.5) * this.shake;
      this.cameraPosition[0] += offset;
      this.cameraPosition[2] -= offset * 0.6;
    }
  }

  private drawBox(
    x: number,
    y: number,
    z: number,
    rotation: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
    alpha = 1
  ): void {
    const gl = this.gl;
    if (!gl) return;
    const { model, normal } = modelMatrix(x, y, z, rotation, sx, sy, sz);
    gl.uniformMatrix4fv(this.modelLocation, false, model);
    gl.uniformMatrix3fv(this.normalMatrixLocation, false, normal);
    gl.uniform4fv(this.colorLocation, colorToRgba(color, alpha));
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  private drawArena(arena: ArenaDef): void {
    const groundColor = arena.id === 'crimson_pit' ? '#493036' : '#393b38';
    this.drawBox(arena.width / 2, -12, arena.height / 2, 0, arena.width, 24, arena.height, groundColor);
    for (let x = 0; x <= arena.width; x += 80) {
      this.drawBox(x, 0.4, arena.height / 2, 0, 1.5, 0.7, arena.height, '#66706c', 0.34);
    }
    for (let z = 0; z <= arena.height; z += 80) {
      this.drawBox(arena.width / 2, 0.4, z, 0, arena.width, 0.7, 1.5, '#66706c', 0.34);
    }

    const accent = arena.accentColor;
    this.drawBox(arena.width / 2, 1.2, 4, 0, arena.width - 12, 2, 4, accent, 0.82);
    this.drawBox(arena.width / 2, 1.2, arena.height - 4, 0, arena.width - 12, 2, 4, accent, 0.82);
    this.drawBox(4, 1.2, arena.height / 2, 0, 4, 2, arena.height - 12, accent, 0.82);
    this.drawBox(arena.width - 4, 1.2, arena.height / 2, 0, 4, 2, arena.height - 12, accent, 0.82);

    for (const obstacle of arena.obstacles) {
      const x = obstacle.x + obstacle.w / 2;
      const z = obstacle.y + obstacle.h / 2;
      const height = obstacle.kind === 'pillar' ? 66 : obstacle.kind === 'container' ? 72 : 34;
      this.drawBox(x + 8, height / 2 - 3, z + 8, 0, obstacle.w + 4, height, obstacle.h + 4, '#111820', 0.74);
      this.drawBox(x, height / 2, z, 0, obstacle.w, height, obstacle.h, obstacle.color ?? '#475569');
      this.drawBox(x, height + 1, z, 0, obstacle.w + 3, 3, obstacle.h + 3, '#a8b1b8', 0.62);
      if (obstacle.kind === 'container') {
        const longAlongX = obstacle.w >= obstacle.h;
        const count = Math.max(2, Math.floor((longAlongX ? obstacle.w : obstacle.h) / 18));
        for (let i = 1; i < count; i += 1) {
          const offset = ((longAlongX ? obstacle.w : obstacle.h) / count) * i;
          this.drawBox(
            longAlongX ? obstacle.x + offset : x,
            height * 0.52,
            longAlongX ? z : obstacle.y + offset,
            0,
            longAlongX ? 2 : obstacle.w + 2,
            height * 0.86,
            longAlongX ? obstacle.h + 2 : 2,
            '#cbd5e1',
            0.18
          );
        }
      }
      this.drawBox(x, 5, z, 0, obstacle.w + 6, 5, obstacle.h + 6, '#0f172a', 0.48);
    }
  }

  private drawVehicle(vehicle: VehicleEntity, isMe: boolean): void {
    const skin = SKINS[vehicle.skinId] ?? SKINS.default;
    const primary = isMe
      ? skin.primary
      : vehicle.archetype === 'rammer' ? '#ef4444'
        : vehicle.archetype === 'flanker' ? '#06b6d4'
          : vehicle.archetype === 'boss' ? '#991b1b' : '#f43f5e';
    const accent = isMe ? skin.accent : '#fecdd3';
    const bodyRotation = -vehicle.bodyAngle;
    const bodyColor = vehicle.hitFlash > 0.25 ? '#f8fafc' : primary;

    for (const x of [-CHASSIS_HALF_L * 0.65, CHASSIS_HALF_L * 0.65]) {
      for (const z of [-CHASSIS_HALF_W * 0.76, CHASSIS_HALF_W * 0.76]) {
        const pos = localToWorld(vehicle, x, z);
        this.drawBox(pos[0], 7, pos[2], bodyRotation, 22, 13, 9, '#11151b');
        this.drawBox(pos[0], 5, pos[2], bodyRotation, 11, 4, 10, '#64748b');
      }
    }
    this.drawBox(vehicle.x + 5, 3, vehicle.y + 8, 0, 66, 4, 50, '#11151b', 0.5);
    this.drawBox(vehicle.x, 17, vehicle.y, bodyRotation, CHASSIS_HALF_L * 2, 20, CHASSIS_HALF_W * 2, '#202b36');
    this.drawBox(vehicle.x - Math.cos(vehicle.bodyAngle) * 2, 27, vehicle.y - Math.sin(vehicle.bodyAngle) * 2, bodyRotation, 45, 3, 31, bodyColor);
    this.drawBox(vehicle.x, 29, vehicle.y, bodyRotation, 38, 3, 4, accent);

    for (const side of [-1, 1]) {
      const headlight = localToWorld(vehicle, CHASSIS_HALF_L - 4, side * 12);
      this.drawBox(headlight[0], 17, headlight[2], bodyRotation, 5, 4, 5, '#fef08a');
    }

    if (vehicle.archetype === 'rammer') {
      const ram = localToWorld(vehicle, CHASSIS_HALF_L + 8, 0);
      this.drawBox(ram[0], 16, ram[2], bodyRotation, 21, 10, 21, '#fbbf24');
    }
    if (vehicle.dashTimer > 0) {
      const flame = localToWorld(vehicle, -CHASSIS_HALF_L - 12 - Math.random() * 8, 0);
      this.drawBox(flame[0], 10 + Math.random() * 8, flame[2], bodyRotation, 30, 7, 11, '#38bdf8', 0.88);
    }

    for (const armor of vehicle.armors) {
      if (armor.destroyed) continue;
      const position = localToWorld(vehicle, armor.lx, armor.ly);
      const healthColor = armor.hitFlash > 0.25
        ? '#ffffff'
        : armor.hp / armor.maxHp > 0.6 ? armor.color
          : armor.hp / armor.maxHp > 0.3 ? '#f59e0b' : '#ef4444';
      this.drawBox(position[0], 33, position[2], bodyRotation, armor.lw, 17, armor.lh, '#111820');
      this.drawBox(position[0], 34, position[2], bodyRotation, armor.lw - 2, 15, armor.lh - 2, healthColor);
      this.drawBox(position[0], 42, position[2], bodyRotation, armor.lw * 0.36, 1.2, 2.5, '#e2e8f0', 0.62);
    }

    this.drawBox(vehicle.x, 34, vehicle.y, 0, 25, 12, 25, '#101820');
    this.drawBox(vehicle.x, 40, vehicle.y, 0, 18, 8, 18, primary);
    this.drawBox(vehicle.x + Math.cos(vehicle.turretAngle) * 17, 38, vehicle.y + Math.sin(vehicle.turretAngle) * 17, -vehicle.turretAngle, 28, 7, 7, '#cbd5e1');

    const lateral = WEAPON_POD_BASE_LATERAL + (WEAPON_POD_DEPLOY_LATERAL - WEAPON_POD_BASE_LATERAL) * vehicle.adsDeploy;
    for (const weapon of vehicle.weapons) {
      if (weapon.destroyed) continue;
      const def = WEAPON_CATALOG[weapon.weaponId];
      const podPos = localToWorld(vehicle, WEAPON_POD_FORWARD, weapon.side * lateral, true);
      const stowedPos = localToWorld(vehicle, 5, weapon.side * 8, true);
      const railX = (podPos[0] + stowedPos[0]) / 2;
      const railZ = (podPos[2] + stowedPos[2]) / 2;
      this.drawBox(railX, 35, railZ, -vehicle.turretAngle, 28, 4, 4, '#94a3b8');
      if (vehicle.adsDeploy > 0.025) {
        this.drawBox(podPos[0], 37, podPos[2], -vehicle.turretAngle, 27, 10, 13, '#1e293b');
        this.drawBox(podPos[0] + Math.cos(vehicle.turretAngle) * 5, 38, podPos[2] + Math.sin(vehicle.turretAngle) * 5, -vehicle.turretAngle, 15, 6, 10, weapon.hitFlash > 0.25 ? '#ffffff' : def.color);
        this.drawBox(podPos[0], 44, podPos[2], -vehicle.turretAngle, 28, 1.5, 15, isMe ? '#fbbf24' : '#fb7185', 0.8);
      }
    }
  }

  private drawZone(state: MatchSnapshot): void {
    const segments = 48;
    const step = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i += 1) {
      const angle = i * step;
      const x = state.zone.x + Math.cos(angle) * state.zone.radius;
      const z = state.zone.y + Math.sin(angle) * state.zone.radius;
      this.drawBox(x, 2.5, z, -angle, 18, 3, 5, '#f43f5e', 0.84);
    }
  }
}
