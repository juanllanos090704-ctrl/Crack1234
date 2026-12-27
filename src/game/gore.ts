import * as THREE from 'three';
import { createBloodSplatTexture } from './textures';
import { GoreLevel } from './types';

interface Droplet {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
  sticky: boolean;
}

interface GoreChunk {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: THREE.Vector3;
  life: number;
  color: THREE.Color;
  bleedTimer: number;
  isBone: boolean;
}

interface Spark {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface SlashArc {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface BoltFX {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
}

const MAX_DROPLETS = 360;
const MAX_DECALS = 260;
const MAX_CHUNKS = 90;
const MAX_SPARKS = 180;
const MAX_SHOCK_RINGS = 8;
const MAX_TRACERS = 14;
const MAX_SLASH_ARCS = 6;
const MAX_BOLTS = 4;
const MAX_SMOKE = 22;

const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _boltStart = new THREE.Vector3();
const _boltEnd = new THREE.Vector3();

export class GoreSystem {
  private scene: THREE.Scene;
  private dropletMesh: THREE.InstancedMesh;
  private decalMesh: THREE.InstancedMesh;
  private chunkMesh: THREE.InstancedMesh;
  private boneMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private splatTex: THREE.CanvasTexture;

  private droplets: Droplet[] = [];
  private chunks: GoreChunk[] = [];
  private sparks: Spark[] = [];
  private shockRings: ShockRing[] = [];
  private tracers: Tracer[] = [];
  private slashArcs: SlashArc[] = [];
  private lightningBolts: BoltFX[] = [];
  private smokePuffs: SmokePuff[] = [];
  private sharedSmokeGeo: THREE.IcosahedronGeometry;

  private dropletCursor = 0;
  private decalCursor = 0;
  private chunkCursor = 0;
  private sparkCursor = 0;
  private decalCount = 0;
  private goreLevel: GoreLevel = 'normal';

  private sharedRingGeo: THREE.RingGeometry;
  private sharedTracerGeo: THREE.BoxGeometry;
  private sharedSlashGeo: THREE.RingGeometry;
  private sharedBoltGeo: THREE.CylinderGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.splatTex = createBloodSplatTexture();

    // Droplets: glossy wet crimson spheres
    const dropGeo = new THREE.SphereGeometry(0.11, 5, 4);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.08,
    });
    this.dropletMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPLETS);
    this.dropletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dropletMesh.frustumCulled = false;
    this.dropletMesh.castShadow = false;
    this.dropletMesh.receiveShadow = false;
    scene.add(this.dropletMesh);

    // Persistent glossy floor/platform blood puddles & splats
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    decalGeo.rotateX(-Math.PI / 2);
    const decalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.splatTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      roughness: 0.06,
      metalness: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, MAX_DECALS);
    this.decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decalMesh.frustumCulled = false;
    this.decalMesh.receiveShadow = true;
    this.decalMesh.renderOrder = 2;
    scene.add(this.decalMesh);

    // Tumbling organic rounded flesh chunks
    const chunkGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.1,
    });
    this.chunkMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, MAX_CHUNKS);
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunkMesh.frustumCulled = false;
    this.chunkMesh.castShadow = false;
    scene.add(this.chunkMesh);

    // Real anatomical femur bone geometry (flared rounded condyles + slender shaft)
    const boneProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.22),
      new THREE.Vector2(0.055, -0.215),
      new THREE.Vector2(0.078, -0.185),
      new THREE.Vector2(0.072, -0.145),
      new THREE.Vector2(0.036, -0.11),
      new THREE.Vector2(0.028, 0.0),
      new THREE.Vector2(0.036, 0.11),
      new THREE.Vector2(0.072, 0.145),
      new THREE.Vector2(0.078, 0.185),
      new THREE.Vector2(0.055, 0.215),
      new THREE.Vector2(0.001, 0.22),
    ];
    const boneGeo = new THREE.LatheGeometry(boneProfile, 10);
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.04,
    });
    this.boneMesh = new THREE.InstancedMesh(boneGeo, boneMat, MAX_CHUNKS);
    this.boneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boneMesh.frustumCulled = false;
    this.boneMesh.castShadow = false;
    scene.add(this.boneMesh);

    // Sparks / muzzle embers / smoke cubes
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    scene.add(this.sparkMesh);

    this.sharedRingGeo = new THREE.RingGeometry(0.55, 1.0, 22);
    this.sharedRingGeo.rotateX(-Math.PI / 2);
    this.sharedTracerGeo = new THREE.BoxGeometry(0.06, 0.06, 1.0);
    this.sharedSlashGeo = new THREE.RingGeometry(0.8, 1.75, 16, 1, -0.9, 1.8);
    this.sharedSmokeGeo = new THREE.IcosahedronGeometry(0.45, 0);
    this.sharedBoltGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.0, 5);

    // Initialize pools off-screen
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_DROPLETS; i++) {
      this.droplets.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 1,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0xb90d17),
        sticky: false,
      });
      this.dropletMesh.setMatrixAt(i, _dummy.matrix);
      this.dropletMesh.setColorAt(i, _tempColor.setHex(0xb90d17));
    }
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decalMesh.setMatrixAt(i, _dummy.matrix);
      this.decalMesh.setColorAt(i, _tempColor.setHex(0x8e0b14));
    }
    for (let i = 0; i < MAX_CHUNKS; i++) {
      this.chunks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        life: 0,
        color: new THREE.Color(0xb90d17),
        bleedTimer: 0,
        isBone: false,
      });
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
      this.chunkMesh.setColorAt(i, _tempColor.setHex(0xb90d17));
      this.boneMesh.setMatrixAt(i, _dummy.matrix);
      this.boneMesh.setColorAt(i, _tempColor.setHex(0xf1eadc));
    }
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        scale: 1,
        color: new THREE.Color(0xffc940),
      });
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, _tempColor.setHex(0xffc940));
    }

    this.dropletMesh.instanceMatrix.needsUpdate = true;
    this.decalMesh.instanceMatrix.needsUpdate = true;
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    this.boneMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public setGoreLevel(level: GoreLevel) {
    this.goreLevel = level;
  }

  private multiplier(): number {
    if (this.goreLevel === 'soft') return 0.45;
    if (this.goreLevel === 'extreme') return 1.85;
    return 1.0;
  }

  private shadeBlood(baseHex: number, target: THREE.Color) {
    if (this.goreLevel === 'soft') {
      target.setHex(baseHex).offsetHSL(0.02, 0.05, 0.12);
      return;
    }
    // Mix bright oxygenated arterial droplets with darker venous clots
    const isVenous = Math.random() < 0.42;
    target.setHex(baseHex);
    if (isVenous) {
      target.offsetHSL(0, 0.04, -0.09 - Math.random() * 0.08);
    } else {
      target.offsetHSL((Math.random() - 0.5) * 0.015, 0.02, (Math.random() - 0.5) * 0.07);
    }
  }

  public spawnBloodBurst(
    origin: THREE.Vector3,
    direction: THREE.Vector3 | null,
    count: number,
    speed: number,
    baseHex = 0xb90d17,
  ) {
    const total = Math.max(1, Math.round(count * this.multiplier()));
    for (let i = 0; i < total; i++) {
      const idx = this.dropletCursor;
      this.dropletCursor = (this.dropletCursor + 1) % MAX_DROPLETS;
      const d = this.droplets[idx];
      d.active = true;
      d.pos.copy(origin);
      d.pos.x += (Math.random() - 0.5) * 0.24;
      d.pos.y += (Math.random() - 0.5) * 0.24;
      d.pos.z += (Math.random() - 0.5) * 0.24;

      const isMist = Math.random() < 0.3;
      if (direction) {
        const sMul = isMist ? 0.55 + Math.random() * 0.5 : 0.4 + Math.random() * 0.9;
        d.vel.copy(direction).normalize().multiplyScalar(speed * sMul);
        d.vel.x += (Math.random() - 0.5) * speed * (isMist ? 1.05 : 0.65);
        d.vel.y += Math.random() * speed * 0.6;
        d.vel.z += (Math.random() - 0.5) * speed * (isMist ? 1.05 : 0.65);
      } else {
        const theta = Math.random() * Math.PI * 2;
        const up = 0.25 + Math.random() * 0.9;
        const s = speed * (0.35 + Math.random() * 0.85);
        d.vel.set(Math.cos(theta) * s, up * s * 0.95, Math.sin(theta) * s);
      }

      d.scale = isMist ? 0.32 + Math.random() * 0.36 : 0.65 + Math.random() * 1.1;
      d.maxLife = isMist ? 0.65 + Math.random() * 0.5 : 1.4 + Math.random() * 1.25;
      d.life = d.maxLife;
      d.sticky = !isMist && Math.random() < 0.78;
      this.shadeBlood(baseHex, d.color);
      this.dropletMesh.setColorAt(idx, d.color);
    }
    if (this.dropletMesh.instanceColor) {
      this.dropletMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnGoreChunks(
    origin: THREE.Vector3,
    direction: THREE.Vector3 | null,
    count: number,
    speed: number,
    bloodHex = 0xb90d17,
    boneHex = 0xefe9dc,
  ) {
    if (this.goreLevel === 'soft' && Math.random() < 0.4) return;
    const total = Math.max(1, Math.round(count * (this.goreLevel === 'extreme' ? 1.6 : 1)));
    for (let i = 0; i < total; i++) {
      const idx = this.chunkCursor;
      this.chunkCursor = (this.chunkCursor + 1) % MAX_CHUNKS;
      const c = this.chunks[idx];
      c.active = true;
      c.isBone = i % 3 === 0;
      c.pos.copy(origin);
      c.pos.x += (Math.random() - 0.5) * 0.3;
      c.pos.y += (Math.random() - 0.5) * 0.3;
      c.pos.z += (Math.random() - 0.5) * 0.3;

      if (direction) {
        c.vel.copy(direction).normalize().multiplyScalar(speed * (0.45 + Math.random() * 0.8));
        c.vel.x += (Math.random() - 0.5) * speed * 0.75;
        c.vel.y += 2.5 + Math.random() * speed * 0.6;
        c.vel.z += (Math.random() - 0.5) * speed * 0.75;
      } else {
        const theta = Math.random() * Math.PI * 2;
        const s = speed * (0.4 + Math.random() * 0.7);
        c.vel.set(Math.cos(theta) * s, 3 + Math.random() * 6, Math.sin(theta) * s);
      }

      c.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      c.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);

      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      if (c.isBone) {
        const bs = 0.85 + Math.random() * 0.65;
        c.scale.set(bs, bs, bs);
        c.color.setHex(boneHex);
        this.boneMesh.setColorAt(idx, c.color);
        this.chunkMesh.setMatrixAt(idx, _dummy.matrix);
      } else {
        c.scale.set(
          0.7 + Math.random() * 0.9,
          0.6 + Math.random() * 0.8,
          0.7 + Math.random() * 0.9,
        );
        this.shadeBlood(bloodHex, c.color);
        this.chunkMesh.setColorAt(idx, c.color);
        this.boneMesh.setMatrixAt(idx, _dummy.matrix);
      }
      c.life = 14 + Math.random() * 8;
      c.bleedTimer = c.isBone ? 0 : 0.1 + Math.random() * 0.15;
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    this.boneMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) {
      this.chunkMesh.instanceColor.needsUpdate = true;
    }
    if (this.boneMesh.instanceColor) {
      this.boneMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnSparks(
    origin: THREE.Vector3,
    count: number,
    speed: number,
    colorHex: number,
    scale = 1,
  ) {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      const s = this.sparks[idx];
      s.active = true;
      s.pos.copy(origin);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI;
      const v = speed * (0.35 + Math.random() * 0.85);
      s.vel.set(
        Math.cos(theta) * Math.cos(phi) * v,
        Math.abs(Math.sin(phi)) * v + 1.5,
        Math.sin(theta) * Math.cos(phi) * v,
      );
      s.maxLife = 0.2 + Math.random() * 0.35;
      s.life = s.maxLife;
      s.scale = scale * (0.6 + Math.random() * 0.9);
      s.color.setHex(colorHex).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      this.sparkMesh.setColorAt(idx, s.color);
    }
    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  public placeBloodDecal(x: number, y: number, z: number, size: number, baseHex = 0x8f0b13) {
    const idx = this.decalCursor;
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS;
    this.decalCount = Math.min(MAX_DECALS, this.decalCount + 1);

    // Tiny vertical layer step avoids Z-fighting between overlapping splatters
    const yOffset = 0.02 + (idx % 20) * 0.0018;
    _dummy.position.set(x, y + yOffset, z);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const sx = size * (0.78 + Math.random() * 0.5);
    const sz = size * (0.78 + Math.random() * 0.5);
    _dummy.scale.set(sx, 1, sz);
    _dummy.updateMatrix();
    this.decalMesh.setMatrixAt(idx, _dummy.matrix);

    this.shadeBlood(baseHex, _tempColor);
    // Slightly darker dried-wet look on baseplate
    _tempColor.multiplyScalar(0.82);
    this.decalMesh.setColorAt(idx, _tempColor);
    this.decalMesh.instanceMatrix.needsUpdate = true;
    if (this.decalMesh.instanceColor) {
      this.decalMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnShockwave(pos: THREE.Vector3, maxRadius: number, colorHex = 0xffffff, duration = 0.35) {
    if (this.shockRings.length >= MAX_SHOCK_RINGS) {
      const old = this.shockRings.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
    mesh.position.set(pos.x, Math.max(0.08, pos.y), pos.z);
    mesh.scale.set(0.2, 0.2, 0.2);
    this.scene.add(mesh);
    this.shockRings.push({ mesh, life: duration, maxLife: duration, maxRadius });
  }

  public spawnTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0xffdd75, width = 1) {
    _dir.subVectors(to, from);
    const len = _dir.length();
    if (len < 0.1) return;

    if (this.tracers.length >= MAX_TRACERS) {
      const old = this.tracers.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedTracerGeo, mat);
    mesh.position.addVectors(from, to).multiplyScalar(0.5);
    mesh.scale.set(width, width, len);
    mesh.lookAt(to);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.085, maxLife: 0.085 });
  }

  public spawnSlashArc(pos: THREE.Vector3, cameraDir: THREE.Vector3, angleOffset = 0, colorHex = 0xffffff) {
    if (this.slashArcs.length >= MAX_SLASH_ARCS) {
      const old = this.slashArcs.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedSlashGeo, mat);
    mesh.position.copy(pos);
    mesh.lookAt(pos.x - cameraDir.x, pos.y - cameraDir.y, pos.z - cameraDir.z);
    mesh.rotateZ(angleOffset);
    this.scene.add(mesh);
    this.slashArcs.push({ mesh, life: 0.16, maxLife: 0.16 });
  }

  public spawnLightningBolt(target: THREE.Vector3) {
    if (this.lightningBolts.length >= MAX_BOLTS) {
      const old = this.lightningBolts.shift()!;
      this.scene.remove(old.group);
      old.mat.dispose();
    }
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.98,
    });
    const segments = 7;
    let cx = target.x;
    let cy = target.y + 34;
    let cz = target.z;
    for (let i = 0; i < segments; i++) {
      const nextY = target.y + (34 * (segments - 1 - i)) / segments;
      const nx = i === segments - 1 ? target.x : target.x + (Math.random() - 0.5) * 3.8;
      const nz = i === segments - 1 ? target.z : target.z + (Math.random() - 0.5) * 3.8;
      _boltStart.set(cx, cy, cz);
      _boltEnd.set(nx, nextY, nz);
      _dir.subVectors(_boltEnd, _boltStart);
      const len = _dir.length();
      const seg = new THREE.Mesh(this.sharedBoltGeo, mat);
      seg.position.addVectors(_boltStart, _boltEnd).multiplyScalar(0.5);
      seg.scale.set(1, len, 1);
      if (len > 0.001) {
        _dir.multiplyScalar(1 / len);
        seg.quaternion.setFromUnitVectors(_up, _dir);
      }
      group.add(seg);
      cx = nx;
      cy = nextY;
      cz = nz;
    }
    this.scene.add(group);
    this.lightningBolts.push({ group, mat, life: 0.24, maxLife: 0.24 });
  }

  public spawnSmoke(origin: THREE.Vector3, count = 6, scale = 1.0, dark = true) {
    for (let i = 0; i < count; i++) {
      if (this.smokePuffs.length >= MAX_SMOKE) break;
      const mat = new THREE.MeshBasicMaterial({
        color: dark ? 0x26292e : 0xcbd5e1,
        transparent: true,
        opacity: dark ? 0.52 : 0.36,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedSmokeGeo, mat);
      mesh.position.copy(origin);
      mesh.position.x += (Math.random() - 0.5) * 1.1 * scale;
      mesh.position.y += 0.2 + Math.random() * 0.5;
      mesh.position.z += (Math.random() - 0.5) * 1.1 * scale;
      const s = scale * (0.6 + Math.random() * 0.8);
      mesh.scale.set(s, s, s);
      this.scene.add(mesh);
      this.smokePuffs.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.8,
          1.9 + Math.random() * 2.4,
          (Math.random() - 0.5) * 1.8,
        ),
        life: 0.95 + Math.random() * 0.7,
        maxLife: 1.65,
        startScale: s,
      });
    }
  }

  public clearBlood() {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decalMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.decalMesh.instanceMatrix.needsUpdate = true;
    this.decalCursor = 0;
    this.decalCount = 0;

    for (let i = 0; i < MAX_CHUNKS; i++) {
      this.chunks[i].active = false;
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
      this.boneMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    this.boneMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_DROPLETS; i++) {
      this.droplets[i].active = false;
      this.dropletMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.dropletMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, groundHeightAt: (x: number, z: number, prevY: number) => number) {
    const grav = -26;
    let dropsDirty = false;
    let chunksDirty = false;
    let sparksDirty = false;

    for (let i = 0; i < MAX_DROPLETS; i++) {
      const d = this.droplets[i];
      if (!d.active) continue;
      dropsDirty = true;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.dropletMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const prevY = d.pos.y;
      d.vel.y += grav * dt;
      d.pos.addScaledVector(d.vel, dt);

      const floorY = groundHeightAt(d.pos.x, d.pos.z, prevY);
      if (d.pos.y <= floorY + 0.04) {
        d.pos.y = floorY + 0.04;
        if (d.sticky) {
          this.placeBloodDecal(d.pos.x, floorY, d.pos.z, 0.5 + d.scale * 0.45, d.color.getHex());
          d.active = false;
          _dummy.position.set(0, -100, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.dropletMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        d.vel.y = -d.vel.y * 0.25;
        d.vel.x *= 0.6;
        d.vel.z *= 0.6;
      }

      const s = d.scale * Math.min(1, d.life * 2.5);
      _dummy.position.copy(d.pos);
      // Slight velocity stretch for juicy droplets
      const speed = d.vel.length();
      if (speed > 1.5) {
        _dir.copy(d.vel).multiplyScalar(1 / speed);
        _quat.setFromUnitVectors(_up, _dir);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.set(s * 0.72, s * Math.min(2.6, 1 + speed * 0.08), s * 0.72);
      } else {
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(s, s, s);
      }
      _dummy.updateMatrix();
      this.dropletMesh.setMatrixAt(i, _dummy.matrix);
    }

    for (let i = 0; i < MAX_CHUNKS; i++) {
      const c = this.chunks[i];
      if (!c.active) continue;
      chunksDirty = true;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.chunkMesh.setMatrixAt(i, _dummy.matrix);
        this.boneMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const prevY = c.pos.y;
      c.vel.y += grav * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.rot.x += c.angVel.x * dt;
      c.rot.y += c.angVel.y * dt;
      c.rot.z += c.angVel.z * dt;

      const floorY = groundHeightAt(c.pos.x, c.pos.z, prevY);
      if (c.pos.y <= floorY + 0.12) {
        c.pos.y = floorY + 0.12;
        if (Math.abs(c.vel.y) > 2.4 && !c.isBone) {
          this.placeBloodDecal(c.pos.x, floorY, c.pos.z, 0.55 + Math.random() * 0.35, c.color.getHex());
        }
        c.vel.y = -c.vel.y * 0.32;
        c.vel.x *= 0.76;
        c.vel.z *= 0.76;
        c.angVel.multiplyScalar(0.75);
      }

      // Arena bounds soft bounce (expanded 180x180 city)
      if (Math.abs(c.pos.x) > 84) {
        c.pos.x = Math.sign(c.pos.x) * 84;
        c.vel.x *= -0.5;
      }
      if (Math.abs(c.pos.z) > 84) {
        c.pos.z = Math.sign(c.pos.z) * 84;
        c.vel.z *= -0.5;
      }

      if (!c.isBone && c.bleedTimer > 0 && c.vel.lengthSq() > 4) {
        c.bleedTimer -= dt;
        if (c.bleedTimer <= 0) {
          this.spawnBloodBurst(c.pos, null, 1, 2.2, c.color.getHex());
          c.bleedTimer = 0.14;
        }
      }

      const fade = c.life < 2 ? c.life * 0.5 : 1;
      _dummy.position.copy(c.pos);
      _dummy.rotation.copy(c.rot);
      _dummy.scale.set(c.scale.x * fade, c.scale.y * fade, c.scale.z * fade);
      _dummy.updateMatrix();
      if (c.isBone) {
        this.boneMesh.setMatrixAt(i, _dummy.matrix);
      } else {
        this.chunkMesh.setMatrixAt(i, _dummy.matrix);
      }
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparksDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.vel.y += -14 * dt;
      s.pos.addScaledVector(s.vel, dt);
      const t = s.life / s.maxLife;
      const sc = s.scale * t;
      _dummy.position.copy(s.pos);
      _dummy.rotation.set(s.life * 8, s.life * 5, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }

    if (dropsDirty) this.dropletMesh.instanceMatrix.needsUpdate = true;
    if (chunksDirty) {
      this.chunkMesh.instanceMatrix.needsUpdate = true;
      this.boneMesh.instanceMatrix.needsUpdate = true;
    }
    if (sparksDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      const rad = 0.25 + eased * r.maxRadius;
      r.mesh.scale.set(rad, rad, rad);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.78;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        (tr.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      (tr.mesh.material as THREE.MeshBasicMaterial).opacity = tr.life / tr.maxLife;
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const sa = this.slashArcs[i];
      sa.life -= dt;
      if (sa.life <= 0) {
        this.scene.remove(sa.mesh);
        (sa.mesh.material as THREE.Material).dispose();
        this.slashArcs.splice(i, 1);
        continue;
      }
      const p = 1 - sa.life / sa.maxLife;
      const s = 0.8 + p * 0.9;
      sa.mesh.scale.set(s, s, s);
      (sa.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const lb = this.lightningBolts[i];
      lb.life -= dt;
      if (lb.life <= 0) {
        this.scene.remove(lb.group);
        lb.mat.dispose();
        this.lightningBolts.splice(i, 1);
        continue;
      }
      lb.mat.opacity = lb.life / lb.maxLife;
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sp = this.smokePuffs[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.smokePuffs.splice(i, 1);
        continue;
      }
      sp.mesh.position.addScaledVector(sp.vel, dt);
      const t = 1 - sp.life / sp.maxLife;
      const sc = sp.startScale * (1 + t * 2.2);
      sp.mesh.scale.set(sc, sc, sc);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.5);
    }
  }

  public dispose() {
    this.dropletMesh.geometry.dispose();
    (this.dropletMesh.material as THREE.Material).dispose();
    this.decalMesh.geometry.dispose();
    (this.decalMesh.material as THREE.Material).dispose();
    this.chunkMesh.geometry.dispose();
    (this.chunkMesh.material as THREE.Material).dispose();
    this.boneMesh.geometry.dispose();
    (this.boneMesh.material as THREE.Material).dispose();
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.sharedRingGeo.dispose();
    this.sharedTracerGeo.dispose();
    this.sharedSlashGeo.dispose();
    this.sharedSmokeGeo.dispose();
    this.sharedBoltGeo.dispose();
    this.splatTex.dispose();
    this.shockRings.forEach((r) => {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    });
    this.tracers.forEach((t) => {
      this.scene.remove(t.mesh);
      (t.mesh.material as THREE.Material).dispose();
    });
    this.slashArcs.forEach((s) => {
      this.scene.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    });
    this.lightningBolts.forEach((lb) => {
      this.scene.remove(lb.group);
      lb.mat.dispose();
    });
    this.smokePuffs.forEach((sp) => {
      this.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    });
  }
}
