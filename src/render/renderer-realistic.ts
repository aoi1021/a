import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ArenaDef, CombatEvent, MatchSnapshot, VehicleEntity } from '../../shared/types.ts';

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class RealisticCombatRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(74, 1, 0.1, 2600);
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private carTemplate: THREE.Object3D | null = null;
  private vehicleMeshes = new Map<string, THREE.Object3D>();
  private fallbackMeshes = new Map<string, THREE.Group>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private obstacleMeshes: THREE.Object3D[] = [];
  private particles: Particle[] = [];
  private zoneMesh: THREE.Mesh | null = null;
  private shake = 0;
  private loadGeneration = 0;
  private lastArenaId = '';
  private currentState: MatchSnapshot | null = null;

  get cameraModeLabel(): string {
    return '一人称';
  }

  reset(): void {
    this.clearDynamicObjects();
  }

  initialize(canvas: HTMLCanvasElement): void {
    this.dispose();
    this.loadGeneration += 1;
    const generation = this.loadGeneration;
    this.canvas = canvas;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x7f929c, 0.00048);
    this.scene.background = new THREE.Color(0x8799a3);
    this.scene.add(new THREE.HemisphereLight(0xc6dcff, 0x26331f, 1.25));

    const sun = new THREE.DirectionalLight(0xffefd2, 2.6);
    sun.position.set(-420, 620, 260);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -900;
    sun.shadow.camera.right = 900;
    sun.shadow.camera.top = 900;
    sun.shadow.camera.bottom = -900;
    this.scene.add(sun);

    this.loadSkybox(generation);
    const loader = new GLTFLoader();
    loader.load(
      '/assets/cars/CarConcept.glb',
      (gltf) => {
        if (generation !== this.loadGeneration) return;
        this.carTemplate = gltf.scene;
        const box = new THREE.Box3().setFromObject(this.carTemplate);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        this.carTemplate.position.sub(center);
        this.carTemplate.rotation.y = Math.PI / 2;
        const longestSide = Math.max(size.x, size.z);
        const scale = 76 / Math.max(longestSide, 0.001);
        this.carTemplate.scale.setScalar(scale);
        this.carTemplate.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        if (this.currentState) {
          this.syncVehicles(this.currentState, this.currentState.vehicles[0]?.id ?? '');
        }
      }
    );
  }

  private loadSkybox(generation: number): void {
    const loader = new THREE.CubeTextureLoader();
    loader.setPath('/assets/skybox/');
    loader.load(
      ['posx.jpg', 'negx.jpg', 'posy.jpg', 'negy.jpg', 'posz.jpg', 'negz.jpg'],
      (texture) => {
        if (generation !== this.loadGeneration) return;
        texture.colorSpace = THREE.SRGBColorSpace;
        this.scene.background = texture;
      }
    );
  }

  dispose(): void {
    this.loadGeneration += 1;
    this.clearDynamicObjects();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }

  resetCamera(): void {}

  cycleCamera(): void {}

  orbit(): void {}

  zoomBy(delta: number): void {
    this.camera.fov = Math.max(48, Math.min(92, this.camera.fov + delta * 0.025));
    this.camera.updateProjectionMatrix();
  }

  ingestEvents(events: CombatEvent[]): void {
    for (const event of events) {
      if (event.type === 'hit_armor' || event.type === 'hit_weapon' || event.type === 'hit_chassis') {
        this.shake = Math.max(this.shake, event.type === 'hit_chassis' ? 0.42 : 0.24);
        this.spawnParticles(event.x, event.y, event.type === 'hit_chassis' ? '#fb7185' : '#fbbf24', 7);
      } else if (event.type === 'break_armor' || event.type === 'break_weapon' || event.type === 'explosion') {
        this.shake = Math.max(this.shake, event.type === 'explosion' ? 0.9 : 0.5);
        this.spawnParticles(event.x, event.y, event.color ?? '#f59e0b', 16);
      } else if (event.type === 'fire') {
        this.spawnParticles(event.x, event.y, event.color ?? '#fbbf24', 5);
      }
    }
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.particles = this.particles.filter((particle) => {
      particle.life -= dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.velocity.multiplyScalar(Math.exp(-2.4 * dt));
      const material = particle.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = Math.max(0, particle.life / particle.maxLife);
      if (particle.life <= 0) {
        this.scene.remove(particle.mesh);
        particle.mesh.geometry.dispose();
        material.dispose();
        return false;
      }
      return true;
    });
  }

  screenToWorld(screenX: number, screenY: number, width: number, height: number): { x: number; y: number } {
    const ndc = new THREE.Vector2((screenX / width) * 2 - 1, -(screenY / height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const target = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, target)) {
      return { x: target.x, y: target.z };
    }
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.normalize();
    return {
      x: this.camera.position.x + forward.x * 500,
      y: this.camera.position.z + forward.z * 500,
    };
  }

  render(canvas: HTMLCanvasElement, arena: ArenaDef, state: MatchSnapshot, myId: string): void {
    if (!this.renderer) return;
    const width = canvas.width;
    const height = canvas.height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();

    if (this.lastArenaId !== arena.id) this.buildArena(arena);
    this.syncVehicles(state, myId);
    this.syncProjectiles(state);
    this.syncZone(state);

    const me = state.vehicles.find((vehicle) => vehicle.id === myId) ?? state.vehicles[0];
    if (me) {
      const angle = me.turretAngle;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
      const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.6 : 0;
      this.camera.position.set(
        me.x + cos * 10 + shakeX,
        55 + shakeY,
        me.y + sin * 10 + shakeX * 0.4
      );
      this.camera.lookAt(
        me.x + cos * 260,
        55,
        me.y + sin * 260
      );
      this.camera.rotation.z = -me.angularVel * 0.018;
    }

    this.renderer.render(this.scene, this.camera);
  }

  private clearDynamicObjects(): void {
    for (const object of this.vehicleMeshes.values()) this.scene.remove(object);
    for (const object of this.fallbackMeshes.values()) this.scene.remove(object);
    for (const object of this.projectileMeshes.values()) this.scene.remove(object);
    for (const particle of this.particles) this.scene.remove(particle.mesh);
    this.vehicleMeshes.clear();
    this.fallbackMeshes.clear();
    this.projectileMeshes.clear();
    this.particles = [];
  }

  private buildArena(arena: ArenaDef): void {
    for (const mesh of this.obstacleMeshes) this.scene.remove(mesh);
    this.obstacleMeshes = [];
    this.lastArenaId = arena.id;

    const texture = new THREE.TextureLoader().load('/assets/textures/grasslight.jpg');
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(arena.width / 180, arena.height / 180);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(arena.width * 1.5, arena.height * 1.5),
      new THREE.MeshStandardMaterial({
        map: texture,
        color: arena.id === 'crimson_pit' ? 0x957176 : 0x929f7c,
        roughness: 0.86,
        metalness: 0.02,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(arena.width / 2, -1, arena.height / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.obstacleMeshes.push(ground);

    for (const obstacle of arena.obstacles) {
      const height = obstacle.kind === 'pillar' ? 86 : obstacle.kind === 'container' ? 58 : 38;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(obstacle.w, height, obstacle.h),
        new THREE.MeshStandardMaterial({
          color: obstacle.color ?? '#475569',
          roughness: 0.72,
          metalness: 0.22,
        })
      );
      mesh.position.set(obstacle.x + obstacle.w / 2, height / 2, obstacle.y + obstacle.h / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.obstacleMeshes.push(mesh);

      if (obstacle.kind === 'container') {
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(obstacle.w + 4, 4, obstacle.h + 4),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.48, metalness: 0.45 })
        );
        roof.position.set(obstacle.x + obstacle.w / 2, height + 2, obstacle.y + obstacle.h / 2);
        roof.castShadow = true;
        this.scene.add(roof);
        this.obstacleMeshes.push(roof);
      }
    }

    const borderGeometryH = new THREE.BoxGeometry(arena.width - 12, 8, 8);
    const borderGeometryV = new THREE.BoxGeometry(8, 8, arena.height - 12);
    const borderMaterial = new THREE.MeshStandardMaterial({
      color: arena.accentColor,
      emissive: arena.accentColor,
      emissiveIntensity: 0.12,
    });
    for (const [x, z] of [[arena.width / 2, 4], [arena.width / 2, arena.height - 4]]) {
      const border = new THREE.Mesh(borderGeometryH, borderMaterial);
      border.position.set(x, 4, z);
      this.scene.add(border);
      this.obstacleMeshes.push(border);
    }
    for (const [x, z] of [[4, arena.height / 2], [arena.width - 4, arena.height / 2]]) {
      const border = new THREE.Mesh(borderGeometryV, borderMaterial);
      border.position.set(x, 4, z);
      this.scene.add(border);
      this.obstacleMeshes.push(border);
    }
  }

  private syncVehicles(state: MatchSnapshot, myId: string): void {
    this.currentState = state;
    const aliveIds = new Set<string>();
    for (const vehicle of state.vehicles) {
      if (!vehicle.alive) continue;
      aliveIds.add(vehicle.id);
      let object = this.vehicleMeshes.get(vehicle.id);
      if (!object) {
        if (this.carTemplate) {
          object = this.carTemplate.clone(true);
          object.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          this.vehicleMeshes.set(vehicle.id, object);
          this.scene.add(object);
        } else {
          const fallback = this.createFallbackVehicle(vehicle.id === myId ? 0x38bdf8 : 0xef4444);
          this.fallbackMeshes.set(vehicle.id, fallback);
          this.scene.add(fallback);
          object = fallback;
        }
      }
      object.position.set(vehicle.x, 4, vehicle.y);
      object.rotation.y = -vehicle.bodyAngle;
    }
    for (const [id, object] of this.vehicleMeshes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(object);
        this.vehicleMeshes.delete(id);
      }
    }
  }

  private createFallbackVehicle(color: number): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(76, 18, 42),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.22 })
    );
    body.position.y = 18;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    for (const x of [-20, 20]) {
      for (const z of [-21, 21]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(8, 8, 7, 16),
          new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92 })
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 8, z);
        wheel.castShadow = true;
        group.add(wheel);
      }
    }
    return group;
  }

  private syncProjectiles(state: MatchSnapshot): void {
    const aliveIds = new Set(state.projectiles.map((projectile) => projectile.id));
    for (const [id, mesh] of this.projectileMeshes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
    for (const projectile of state.projectiles) {
      let mesh = this.projectileMeshes.get(projectile.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(projectile.weaponId === 'heavy_rocket' ? 5 : 3, 10, 8),
          new THREE.MeshBasicMaterial({
            color: projectile.weaponId === 'machine_gun' ? 0xfef08a : projectile.weaponId === 'heavy_rocket' ? 0xef4444 : 0xfbbf24,
          })
        );
        this.projectileMeshes.set(projectile.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(projectile.x, 48, projectile.y);
    }
  }

  private syncZone(state: MatchSnapshot): void {
    if (!state.zone.active) {
      if (this.zoneMesh) this.zoneMesh.visible = false;
      return;
    }
    if (!this.zoneMesh) {
      this.zoneMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.985, 1.0, 96),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
      );
      this.zoneMesh.rotation.x = -Math.PI / 2;
      this.scene.add(this.zoneMesh);
    }
    this.zoneMesh.visible = true;
    this.zoneMesh.scale.setScalar(state.zone.radius);
    this.zoneMesh.position.set(state.zone.x, 3, state.zone.y);
  }

  private spawnParticles(worldX: number, worldY: number, color: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(3 + Math.random() * 5, 3 + Math.random() * 5, 3 + Math.random() * 5),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
      );
      mesh.position.set(worldX + (Math.random() - 0.5) * 12, 30 + Math.random() * 20, worldY + (Math.random() - 0.5) * 12);
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 95,
        30 + Math.random() * 95,
        (Math.random() - 0.5) * 95
      );
      const life = 0.45 + Math.random() * 0.45;
      this.particles.push({ mesh, velocity, life, maxLife: life });
      this.scene.add(mesh);
    }
  }
}
