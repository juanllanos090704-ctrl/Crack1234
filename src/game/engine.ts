import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sound } from './audio';
import { buildCityArena, CityArena } from './city';
import { GoreSystem } from './gore';
import { Ragdoll, VerletNode } from './ragdoll';
import { createBarrelTexture, getWeaponTextureSet, SkyPreset } from './textures';
import {
  BodyPartId,
  CharacterPresetId,
  GameStats,
  GoreLevel,
  ToolId,
  TransformId,
} from './types';

export type ViewMode = 'street' | 'aerial';

interface BombEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  beepTimer: number;
  lightMesh: THREE.Mesh;
}

interface AnvilEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  velY: number;
  landed: boolean;
  life: number;
}

interface BarrelEntity {
  id: number;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  exploded: boolean;
}

interface RocketEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface TornadoEntity {
  group: THREE.Group;
  pos: THREE.Vector3;
  life: number;
  spin: number;
}

interface MeteorEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetY: number;
}

interface BlackHoleEntity {
  group: THREE.Group;
  pos: THREE.Vector3;
  life: number;
  spin: number;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _mouse = new THREE.Vector2();
const _plane = new THREE.Plane();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

const MAX_BOMBS = 12;
const MAX_ANVILS = 8;
const MAX_BARRELS = 18;
const MAX_ROCKETS = 8;
const MAX_TORNADOES = 3;
const MAX_METEORS = 4;
const MAX_BLACKHOLES = 2;

const PRESET_ORDER: CharacterPresetId[] = ['noob', 'dummy', 'knight', 'zombie', 'bacon'];

export class BloxImpactEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private city: CityArena;
  private gore: GoreSystem;
  private isSoftwareGl: boolean;
  private barrelTex: THREE.CanvasTexture;

  private dolls: Ragdoll[] = [];
  private bombs: BombEntity[] = [];
  private anvils: AnvilEntity[] = [];
  private barrels: BarrelEntity[] = [];
  private rockets: RocketEntity[] = [];
  private tornadoes: TornadoEntity[] = [];
  private meteors: MeteorEntity[] = [];
  private blackHoles: BlackHoleEntity[] = [];

  private raycaster = new THREE.Raycaster();
  private activeTool: ToolId = 'pistol';
  private activeTransform: TransformId = 'normal';
  private goreLevel: GoreLevel = 'normal';
  private bloodColorOverride: number | null = null;
  private userFov = 62;
  private moveSpeedScale = 1.0;
  private lookSensitivity = 1.0;
  private shadowsEnabled = true;
  private skyPreset: SkyPreset = 'day';
  private userExposure = 1.12;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private streetLights: THREE.PointLight[] = [];
  private muzzleLight: THREE.PointLight;
  private slowMo = false;
  private orbitMode = false;
  private viewMode: ViewMode = 'street';
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private shakeOffset = new THREE.Vector3();

  // Street-level grounded first-person controller state
  private playerPos = new THREE.Vector3(0, 0, 12.5);
  private playerVelY = 0;
  private playerOnGround = true;
  private playerYaw = 0; // looking toward -Z (intersection)
  private playerPitch = -0.04;
  private keys = new Set<string>();
  private virtualMove = new THREE.Vector2(0, 0);
  private lookingDrag = false;
  private lastLookX = 0;
  private lastLookY = 0;
  private bobPhase = 0;

  // Touch drag-anywhere multi-touch state
  private lookPointerId: number | null = null;
  private grabPointerId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchHasDragged = false;
  private touchDownTime = 0;
  private touchPendingFire = false;

  // First-person held 3D weapon group
  private handRoot: THREE.Group;
  private handMeshes: Partial<Record<ToolId, THREE.Group>> = {};
  private handRecoil = 0;
  private handSwing = 0;

  // Pointer & continuous weapon state
  private pointerDown = false;
  private grabbedDoll: Ragdoll | null = null;
  private grabbedNode: VerletNode | null = null;
  private grabDistance = 12;
  private grabLine: THREE.Line;
  private grabSphere: THREE.Mesh;
  private lastSlashPos = new THREE.Vector3();
  private fireCooldown = 0;
  private aimRing: THREE.Mesh;

  private stats: GameStats = { dolls: 0, hits: 0, dismemberments: 0, koCount: 0 };
  private onStats: (stats: GameStats) => void;
  private onContextLost?: () => void;
  private statsDirty = false;
  private statsFlushTimer = 0;
  private hitTargetsBuf: THREE.Object3D[] = [];

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private targetFps: 30 | 60 | 120 = 60;
  private presetCursor = 0;
  private nextBarrelId = 1;
  private clockTime = 0;

  constructor(
    container: HTMLElement,
    onStats: (stats: GameStats) => void,
    onContextLost?: () => void,
  ) {
    this.container = container;
    this.onStats = onStats;
    this.onContextLost = onContextLost;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa6cde8);
    this.scene.fog = new THREE.Fog(0xb7d2e8, 75, 290);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.15, 520);
    this.scene.add(this.camera);

    // Held weapon root mounted directly onto camera for realistic street-level feel
    this.handRoot = new THREE.Group();
    this.handRoot.position.set(0.46, -0.34, -0.78);
    this.camera.add(this.handRoot);
    this.muzzleLight = new THREE.PointLight(0xffb74d, 0, 14);
    this.muzzleLight.position.set(0, 0.08, -0.45);
    this.handRoot.add(this.muzzleLight);
    this.buildHandWeapons();

    // Aerial OrbitControls (enabled when switching to 'aerial' view)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.8, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 155;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.enabled = false;

    // Realistic daylight 3-point lighting rig
    this.hemi = new THREE.HemisphereLight(0xbde0fc, 0x5c605c, 0.92);
    this.hemi.position.set(0, 68, 0);
    this.scene.add(this.hemi);

    const sun = new THREE.DirectionalLight(0xffe7c2, 2.0);
    sun.position.set(48, 46, 30);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.radius = 2.8;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 210;
    sun.shadow.camera.left = -78;
    sun.shadow.camera.right = 78;
    sun.shadow.camera.top = 78;
    sun.shadow.camera.bottom = -78;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.018;
    this.sun = sun;
    this.shadowsEnabled = !this.isSoftwareGl;
    this.scene.add(sun);

    // Warm streetlight ground pools at the 4 main intersection corners (bright at sunset/night)
    [
      [-5.75, 5.75, -5.75],
      [5.75, 5.75, -5.75],
      [-5.75, 5.75, 5.75],
      [5.75, 5.75, 5.75],
    ].forEach(([lx, ly, lz]) => {
      const pl = new THREE.PointLight(0xffcf78, 0, 22, 1.5);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
      this.streetLights.push(pl);
    });

    const rim = new THREE.DirectionalLight(0x9fc4eb, 0.55);
    rim.position.set(-20, 16, -18);
    this.scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.barrelTex = createBarrelTexture(maxAniso);

    this.city = buildCityArena(this.scene, maxAniso);
    this.gore = new GoreSystem(this.scene);

    // Grab tether line & endpoint sphere
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
    this.grabLine = new THREE.Line(lineGeo, lineMat);
    this.grabLine.visible = false;
    this.grabLine.frustumCulled = false;
    this.scene.add(this.grabLine);

    this.grabSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.grabSphere.visible = false;
    this.scene.add(this.grabSphere);

    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.08, 24),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.visible = false;
    this.scene.add(this.aimRing);

    this.seedInitialCity();
    this.setTool('pistol');
    this.updateStreetCamera(0);

    // Event listeners
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.tick();
  }

  private buildHandWeapons() {
    const wtex = getWeaponTextureSet();
    const gunMetal = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wtex.gunMetalMap,
      roughness: 0.34,
      metalness: 0.86,
    });
    const steel = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wtex.steelMap,
      roughness: 0.22,
      metalness: 0.94,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.28,
      metalness: 0.9,
    });
    const grip = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wtex.gripMap,
      roughness: 0.82,
      metalness: 0.08,
    });
    const wood = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wtex.woodMap,
      roughness: 0.62,
      metalness: 0.05,
    });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wtex.paintedMetalMap,
      roughness: 0.36,
      metalness: 0.38,
    });
    const sightGlow = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.08,
      metalness: 0.9,
      transparent: true,
      opacity: 0.72,
    });

    // Pistol (slide, bore, sights, lower frame, trigger guard, knurled grip)
    const pistol = new THREE.Group();
    const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.105, 0.44), gunMetal);
    pSlide.position.set(0, 0.03, 0);
    pistol.add(pSlide);
    const pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.055, 0.4), grip);
    pFrame.position.set(0, -0.04, 0.01);
    pistol.add(pFrame);
    const pBore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10), steel);
    pBore.rotation.x = Math.PI / 2;
    pBore.position.set(0, 0.025, -0.23);
    pistol.add(pBore);
    const pRearSight = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.025, 0.025), gunMetal);
    pRearSight.position.set(0, 0.092, 0.18);
    pistol.add(pRearSight);
    const pFrontDot = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.022), sightGlow);
    pFrontDot.position.set(0, 0.092, -0.19);
    pistol.add(pFrontDot);
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.24, 0.115), grip);
    pGrip.position.set(0, -0.15, 0.13);
    pGrip.rotation.x = 0.22;
    pistol.add(pGrip);
    this.handMeshes.pistol = pistol;
    this.handRoot.add(pistol);

    // Shotgun (barrel, mag tube, receiver, bead sight, walnut stock & ribbed pump)
    const shotgun = new THREE.Group();
    const sReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.135, 0.34), gunMetal);
    sReceiver.position.set(0, 0.015, 0.05);
    shotgun.add(sReceiver);
    const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.96, 12), gunMetal);
    sBarrel.rotation.x = Math.PI / 2;
    sBarrel.position.set(0, 0.052, -0.32);
    shotgun.add(sBarrel);
    const sMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 10), steel);
    sMagTube.rotation.x = Math.PI / 2;
    sMagTube.position.set(0, -0.015, -0.2);
    shotgun.add(sMagTube);
    const sBead = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), brass);
    sBead.position.set(0, 0.096, -0.77);
    shotgun.add(sBead);
    const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.155, 0.48), wood);
    sStock.position.set(0, -0.045, 0.34);
    sStock.rotation.x = -0.08;
    shotgun.add(sStock);
    const sPump = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.3, 12), wood);
    sPump.rotation.x = Math.PI / 2;
    sPump.position.set(0, -0.02, -0.24);
    shotgun.add(sPump);
    this.handMeshes.shotgun = shotgun;
    this.handRoot.add(shotgun);

    // Minigun (6 steel barrels, brass clamps, receiver housing, ammo drum)
    const minigun = new THREE.Group();
    const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 14), gunMetal);
    mBody.rotation.x = Math.PI / 2;
    minigun.add(mBody);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.98, 8), steel);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.085, -0.52);
      minigun.add(b);
    }
    [-0.36, -0.78].forEach((cz) => {
      const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.05, 14), brass);
      clamp.rotation.x = Math.PI / 2;
      clamp.position.set(0, 0, cz);
      minigun.add(clamp);
    });
    const mHandle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.28), grip);
    mHandle.position.set(0, 0.18, -0.08);
    minigun.add(mHandle);
    const mDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 12), gunMetal);
    mDrum.rotation.z = Math.PI / 2;
    mDrum.position.set(-0.21, -0.04, 0);
    minigun.add(mDrum);
    this.handMeshes.minigun = minigun;
    this.handRoot.add(minigun);

    // Bat (oiled walnut barrel + leather-wrapped handle + brass band)
    const bat = new THREE.Group();
    const batMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.028, 0.98, 12), wood);
    batMesh.position.set(0.04, 0.18, -0.15);
    batMesh.rotation.x = -0.35;
    bat.add(batMesh);
    const batTape = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.03, 0.3, 10), grip);
    batTape.position.set(0.04, -0.12, -0.03);
    batTape.rotation.x = -0.35;
    bat.add(batTape);
    const batRing = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.054, 0.04, 12), brass);
    batRing.position.set(0.04, 0.42, -0.24);
    batRing.rotation.x = -0.35;
    bat.add(batRing);
    this.handMeshes.punch = bat;
    this.handRoot.add(bat);

    // Katana (brushed steel honed blade, brass tsuba guard, wrapped tsuka hilt, pommel)
    const sword = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.058, 1.08), steel);
    blade.position.set(0, 0.13, -0.46);
    blade.rotation.x = 0.25;
    sword.add(blade);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.024, 8), brass);
    guard.rotation.x = Math.PI / 2 + 0.25;
    guard.position.set(0, 0.0, 0.02);
    sword.add(guard);
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.028, 0.3, 10), grip);
    hilt.rotation.x = Math.PI / 2 + 0.25;
    hilt.position.set(0, -0.04, 0.16);
    sword.add(hilt);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), brass);
    pommel.position.set(0, -0.075, 0.3);
    sword.add(pommel);
    this.handMeshes.sword = sword;
    this.handRoot.add(sword);

    // Chainsaw (riveted red housing, steel bar, dark chain edge, wrap handle, exhaust)
    const chainsaw = new THREE.Group();
    const csBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.48), redMat);
    chainsaw.add(csBody);
    const csBar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.86), steel);
    csBar.position.set(0, -0.02, -0.58);
    chainsaw.add(csBar);
    const csChain = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.88), grip);
    csChain.position.set(0, -0.02, -0.58);
    csChain.scale.set(0.85, 1.04, 1.01);
    chainsaw.add(csChain);
    const csHandle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.04), grip);
    csHandle.position.set(0, 0.17, -0.1);
    chainsaw.add(csHandle);
    const csExhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.14, 8), gunMetal);
    csExhaust.rotation.z = Math.PI / 2;
    csExhaust.position.set(0.14, 0.02, -0.1);
    chainsaw.add(csExhaust);
    this.handMeshes.chainsaw = chainsaw;
    this.handRoot.add(chainsaw);

    // Submachine gun (SMG: rail, iron sights, suppressor, knurled mag, wire stock)
    const smg = new THREE.Group();
    const smgBody = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.155, 0.56), gunMetal);
    smg.add(smgBody);
    const smgRail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.028, 0.46), steel);
    smgRail.position.set(0, 0.09, -0.04);
    smg.add(smgRail);
    const smgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10), gunMetal);
    smgBarrel.rotation.x = Math.PI / 2;
    smgBarrel.position.set(0, 0.025, -0.4);
    smg.add(smgBarrel);
    const smgSight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.03, 0.018), sightGlow);
    smgSight.position.set(0, 0.11, -0.24);
    smg.add(smgSight);
    const smgMag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.08), grip);
    smgMag.position.set(0, -0.16, -0.1);
    smgMag.rotation.x = -0.16;
    smg.add(smgMag);
    this.handMeshes.smg = smg;
    this.handRoot.add(smg);

    // Sniper rifle (fluted barrel, muzzle brake, tactical scope with glass lens, walnut stock, bolt)
    const sniper = new THREE.Group();
    const snBody = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.125, 0.72), gunMetal);
    sniper.add(snBody);
    const snBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.96, 10), steel);
    snBarrel.rotation.x = Math.PI / 2;
    snBarrel.position.set(0, 0.03, -0.7);
    sniper.add(snBarrel);
    const snBrake = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.058, 0.12), gunMetal);
    snBrake.position.set(0, 0.03, -1.16);
    sniper.add(snBrake);
    const snScope = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.42, 12), gunMetal);
    snScope.rotation.x = Math.PI / 2;
    snScope.position.set(0, 0.135, -0.06);
    sniper.add(snScope);
    const snLens = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.012, 12), glassMat);
    snLens.rotation.x = Math.PI / 2;
    snLens.position.set(0, 0.135, 0.15);
    sniper.add(snLens);
    const snBolt = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), steel);
    snBolt.position.set(0.078, 0.035, 0.12);
    sniper.add(snBolt);
    const snStock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.145, 0.38), wood);
    snStock.position.set(0, -0.03, 0.42);
    sniper.add(snStock);
    this.handMeshes.sniper = sniper;
    this.handRoot.add(sniper);

    // RPG launcher (olive/gunmetal tube, walnut heat shield, brass blast ring, red painted warhead)
    const rpg = new THREE.Group();
    const rpgTube = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 1.18, 12), gunMetal);
    rpgTube.rotation.x = Math.PI / 2;
    rpgTube.position.set(0, 0.04, -0.16);
    rpg.add(rpgTube);
    const rpgShield = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.42, 12), wood);
    rpgShield.rotation.x = Math.PI / 2;
    rpgShield.position.set(0, 0.04, 0.05);
    rpg.add(rpgShield);
    const rpgTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 12), redMat);
    rpgTip.rotation.x = -Math.PI / 2;
    rpgTip.position.set(0, 0.04, -0.84);
    rpg.add(rpgTip);
    const rpgRing = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.06, 12), brass);
    rpgRing.rotation.x = Math.PI / 2;
    rpgRing.position.set(0, 0.04, -0.7);
    rpg.add(rpgRing);
    const rpgGrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.1), grip);
    rpgGrip.position.set(0, -0.12, 0.05);
    rpg.add(rpgGrip);
    this.handMeshes.rpg = rpg;
    this.handRoot.add(rpg);

    // Tactical Battle Axe (oiled wood shaft, leather wrap, dark forged head + honed steel edge)
    const axe = new THREE.Group();
    const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.05, 8), wood);
    axeHandle.position.set(0, 0.05, -0.05);
    axeHandle.rotation.x = 0.2;
    axe.add(axeHandle);
    const axeWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.26, 8), grip);
    axeWrap.position.set(0, -0.22, 0.0);
    axeWrap.rotation.x = 0.2;
    axe.add(axeWrap);
    const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.32, 0.22), gunMetal);
    axeHead.position.set(0, 0.44, -0.18);
    axe.add(axeHead);
    const axeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.38, 0.1), steel);
    axeEdge.position.set(0, 0.44, -0.32);
    axe.add(axeEdge);
    this.handMeshes.axe = axe;
    this.handRoot.add(axe);

    // Assault Rifle (AK style: receiver, gas tube, barrel, compensator, triangle sight, walnut furniture)
    const rifle = new THREE.Group();
    const rfBody = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.135, 0.66), gunMetal);
    rifle.add(rfBody);
    const rfBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.6, 10), steel);
    rfBarrel.rotation.x = Math.PI / 2;
    rfBarrel.position.set(0, 0.025, -0.58);
    rifle.add(rfBarrel);
    const rfGas = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8), gunMetal);
    rfGas.rotation.x = Math.PI / 2;
    rfGas.position.set(0, 0.08, -0.44);
    rifle.add(rfGas);
    const rfSight = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.025), gunMetal);
    rfSight.position.set(0, 0.085, -0.78);
    rifle.add(rfSight);
    const rfHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.095, 0.3), wood);
    rfHandguard.position.set(0, 0.015, -0.34);
    rifle.add(rfHandguard);
    const rfMag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.1), grip);
    rfMag.position.set(0, -0.17, -0.14);
    rfMag.rotation.x = 0.28;
    rifle.add(rfMag);
    const rfStock = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.14, 0.34), wood);
    rfStock.position.set(0, -0.04, 0.44);
    rfStock.rotation.x = -0.06;
    rifle.add(rfStock);
    this.handMeshes.rifle = rifle;
    this.handRoot.add(rifle);

    // Futuristic Cyan Laser Rifle (brushed steel chassis, dark cooling vents, dual glowing coils, holo glass)
    const laser = new THREE.Group();
    const lsBody = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.145, 0.72), steel);
    laser.add(lsBody);
    const lsShroud = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.46), gunMetal);
    lsShroud.position.set(0, -0.055, -0.18);
    laser.add(lsShroud);
    const lsCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.64, 10),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
    );
    lsCore.rotation.x = Math.PI / 2;
    lsCore.position.set(0, 0.03, -0.46);
    laser.add(lsCore);
    const lsHolo = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.065, 0.02), glassMat);
    lsHolo.position.set(0, 0.12, -0.04);
    laser.add(lsHolo);
    this.handMeshes.laser = laser;
    this.handRoot.add(laser);

    // Industrial Flamethrower (riveted red tank, pressure dial, gunmetal nozzle, brass collar, pilot flame)
    const flamethrower = new THREE.Group();
    const ftTank = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.42, 12), redMat);
    ftTank.position.set(0, -0.12, -0.12);
    flamethrower.add(ftTank);
    const ftGauge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 10), brass);
    ftGauge.rotation.x = Math.PI / 2;
    ftGauge.position.set(0.065, 0.02, -0.05);
    flamethrower.add(ftGauge);
    const ftNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.8, 10), gunMetal);
    ftNozzle.rotation.x = Math.PI / 2;
    ftNozzle.position.set(0, 0.03, -0.36);
    flamethrower.add(ftNozzle);
    const ftCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), brass);
    ftCollar.rotation.x = Math.PI / 2;
    ftCollar.position.set(0, 0.03, -0.68);
    flamethrower.add(ftCollar);
    const ftTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.052, 0.12, 8),
      new THREE.MeshBasicMaterial({ color: 0xf97316 }),
    );
    ftTip.rotation.x = -Math.PI / 2;
    ftTip.position.set(0, 0.03, -0.8);
    flamethrower.add(ftTip);
    this.handMeshes.flamethrower = flamethrower;
    this.handRoot.add(flamethrower);
  }

  private seedInitialCity() {
    const startSpawns: Array<[CharacterPresetId, number, number]> = [
      ['noob', -7.2, 6.2],
      ['dummy', 7.2, -6.4],
      ['bacon', -7.6, -7.2],
      ['knight', 8.2, 7.6],
      ['zombie', -10.5, 7.4],
      ['noob', 4.2, 7.8],
      ['dummy', -3.6, -7.6],
      ['bacon', 10.2, -8.8],
      ['knight', -12.4, -5.8],
      ['zombie', 13.5, 6.5],
      ['noob', -4.2, 18.2],
      ['dummy', 4.8, -19.5],
      ['bacon', -26.5, -8.4],
      ['knight', 28.0, 8.2],
      ['zombie', -8.4, -36.5],
      ['noob', 8.6, 38.0],
    ];
    startSpawns.forEach(([preset, x, z]) => {
      this.spawnDoll(preset, new THREE.Vector3(x, 0.22, z), false);
    });

    this.spawnBarrel(new THREE.Vector3(-4.4, 0, -4.2));
    this.spawnBarrel(new THREE.Vector3(5.2, 0, -5.8));
    this.spawnBarrel(new THREE.Vector3(-5.8, 0, 5.4));
    this.emitStats();
  }

  public setViewMode(mode: ViewMode) {
    this.viewMode = mode;
    this.releaseGrab();
    if (mode === 'street') {
      this.controls.enabled = false;
      this.camera.fov = this.userFov;
      this.camera.updateProjectionMatrix();
      this.handRoot.visible = true;
      this.updateStreetCamera(0);
    } else {
      this.controls.enabled = true;
      this.camera.fov = this.userFov;
      this.camera.updateProjectionMatrix();
      this.handRoot.visible = false;
      this.camera.position.set(19, 13.5, 22);
      this.controls.target.set(0, 1.8, 0);
      this.controls.update();
    }
  }

  public setTool(tool: ToolId) {
    this.activeTool = tool;
    this.releaseGrab();
    this.aimRing.visible = false;
    Object.entries(this.handMeshes).forEach(([k, g]) => {
      if (g) g.visible = k === tool;
    });
    this.handRoot.visible = this.viewMode === 'street' && Boolean(this.handMeshes[tool]);
    this.renderer.domElement.style.cursor =
      this.orbitMode ? 'grab' : tool === 'grab' ? 'grab' : 'crosshair';
  }

  public setOrbitMode(enabled: boolean) {
    this.orbitMode = enabled;
    this.releaseGrab();
    if (this.viewMode === 'aerial') {
      this.controls.mouseButtons = enabled
        ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
        : { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    }
    this.renderer.domElement.style.cursor = enabled ? 'grab' : 'crosshair';
  }

  public setGoreLevel(level: GoreLevel) {
    this.goreLevel = level;
    this.gore.setGoreLevel(level);
  }

  public setSlowMo(enabled: boolean) {
    this.slowMo = enabled;
  }

  public setTransform(id: TransformId) {
    this.activeTransform = id;
    this.applyAtmosphere();
    const ws = id === 'giant' ? 1.38 : id === 'mini' ? 0.68 : 1.0;
    this.handRoot.scale.set(ws, ws, ws);
    sound.playSpawn();
  }

  public setTimeOfDay(preset: SkyPreset) {
    this.skyPreset = preset;
    this.city.setSkyPreset(preset);
    this.applyAtmosphere();
  }

  private applyAtmosphere() {
    const preset = this.skyPreset;
    let bg = 0xa6cde8;
    let fogColor = 0xb7d2e8;
    let fogNear = 75;
    let fogFar = 290;
    let sunPos: [number, number, number] = [48, 46, 30];
    let sunColor = 0xffe7c2;
    let sunInt = 2.0;
    let hemiSky = 0xbde0fc;
    let hemiGround = 0x5c605c;
    let hemiInt = 0.92;
    let expMult = 1.0;

    if (preset === 'morning') {
      bg = 0xf0d2b8;
      fogColor = 0xe8d0bf;
      fogNear = 66;
      fogFar = 275;
      sunPos = [64, 24, 30];
      sunColor = 0xffcfa3;
      sunInt = 1.75;
      hemiSky = 0xffe4cc;
      hemiGround = 0x5a5850;
      hemiInt = 0.88;
      expMult = 0.98;
    } else if (preset === 'sunset') {
      bg = 0xd98a6c;
      fogColor = 0xc97b68;
      fogNear = 60;
      fogFar = 260;
      sunPos = [-62, 18, -28];
      sunColor = 0xff8c5a;
      sunInt = 1.9;
      hemiSky = 0xf5a282;
      hemiGround = 0x42363c;
      hemiInt = 0.72;
      expMult = 0.92;
    } else if (preset === 'night') {
      bg = 0x0b1324;
      fogColor = 0x0f192d;
      fogNear = 52;
      fogFar = 230;
      sunPos = [-38, 56, -32];
      sunColor = 0x8fb4e8;
      sunInt = 0.7;
      hemiSky = 0x263b5e;
      hemiGround = 0x161922;
      hemiInt = 0.48;
      expMult = 0.9;
    }

    if (this.activeTransform === 'zombie_form') {
      bg = preset === 'night' ? 0x112419 : 0x7ea382;
      fogColor = preset === 'night' ? 0x12261a : 0x7d9e7e;
      fogNear = 52;
      fogFar = 235;
    } else if (this.activeTransform === 'cyber') {
      bg = 0x162c44;
      fogColor = 0x1e3f5c;
      fogNear = 62;
      fogFar = 255;
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(bg);
    } else {
      this.scene.background = new THREE.Color(bg);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(fogColor);
      this.scene.fog.near = fogNear;
      this.scene.fog.far = fogFar;
    } else {
      this.scene.fog = new THREE.Fog(fogColor, fogNear, fogFar);
    }
    this.sun.position.set(sunPos[0], sunPos[1], sunPos[2]);
    this.sun.color.setHex(sunColor);
    this.sun.intensity = preset === 'day' ? 2.28 : sunInt;
    this.hemi.color.setHex(hemiSky);
    this.hemi.groundColor.setHex(hemiGround);
    this.hemi.intensity = hemiInt;
    const lampInt = preset === 'night' ? 28 : preset === 'sunset' ? 14 : 0;
    for (let i = 0; i < this.streetLights.length; i++) {
      this.streetLights[i].intensity = lampInt;
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.clamp(this.userExposure * expMult, 0.55, 1.7);
  }

  public setBloodColor(hex: string | null) {
    this.bloodColorOverride = hex ? parseInt(hex.replace('#', ''), 16) : null;
    for (let i = 0; i < this.dolls.length; i++) {
      this.dolls[i].setBloodColorOverride(this.bloodColorOverride);
    }
  }

  public setFov(fov: number) {
    this.userFov = THREE.MathUtils.clamp(fov, 40, 110);
    this.camera.fov = this.userFov;
    this.camera.updateProjectionMatrix();
  }

  public setMoveSpeedScale(scale: number) {
    this.moveSpeedScale = THREE.MathUtils.clamp(scale, 0.4, 2.5);
  }

  public setLookSensitivity(sens: number) {
    this.lookSensitivity = THREE.MathUtils.clamp(sens, 0.3, 2.5);
  }

  public setExposure(val: number) {
    this.userExposure = THREE.MathUtils.clamp(val, 0.65, 1.6);
    this.applyAtmosphere();
  }

  public setShadowsEnabled(enabled: boolean) {
    this.shadowsEnabled = enabled && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.sun.castShadow = this.shadowsEnabled;
  }

  public setTargetFps(fps: 30 | 60 | 120) {
    this.targetFps = fps;
    const dpr = window.devicePixelRatio || 1;
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
    } else if (fps === 30) {
      this.renderer.setPixelRatio(1);
    } else if (fps === 60) {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
    }
    const desiredShadowSize = fps === 30 || this.isSoftwareGl ? 1024 : 2048;
    if (this.sun.shadow.mapSize.width !== desiredShadowSize) {
      this.sun.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.sun.shadow.radius = fps === 30 ? 1.6 : 2.4;
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
  }

  public setVirtualMove(x: number, y: number) {
    this.virtualMove.set(x, y);
  }

  public rotatePlayer(deltaX: number, deltaY: number) {
    if (this.viewMode === 'street') {
      this.playerYaw -= deltaX * 0.006 * this.lookSensitivity;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - deltaY * 0.005 * this.lookSensitivity,
        -1.42,
        1.42,
      );
    } else {
      const offset = _vecA.subVectors(this.camera.position, this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta -= deltaX * 0.006 * this.lookSensitivity;
      spherical.phi = THREE.MathUtils.clamp(
        spherical.phi - deltaY * 0.005 * this.lookSensitivity,
        0.12,
        Math.PI / 2 - 0.03,
      );
      offset.setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(offset);
      this.controls.update();
    }
  }

  public jumpPlayer() {
    if (this.viewMode === 'street' && this.playerOnGround) {
      this.playerVelY =
        this.activeTransform === 'super'
          ? 14.8
          : this.activeTransform === 'titan'
            ? 13.5
            : this.activeTransform === 'ninja'
              ? 13.2
              : this.activeTransform === 'giant'
                ? 11.4
                : this.activeTransform === 'mini'
                  ? 10.6
                  : 8.4;
      this.playerOnGround = false;
    }
  }

  public clearBlood() {
    this.gore.clearBlood();
  }

  public spawnRandomDoll(preset?: CharacterPresetId) {
    sound.unlock();
    if (this.dolls.length >= 14) {
      const koIdx = this.dolls.findIndex((d) => d.isKO);
      const removeIdx = koIdx >= 0 ? koIdx : 0;
      const old = this.dolls.splice(removeIdx, 1)[0];
      old.dispose(this.scene);
    }
    const chosen = preset ?? PRESET_ORDER[this.presetCursor++ % PRESET_ORDER.length];
    const wp = this.pickWaypoint();
    const pos = new THREE.Vector3(wp.x, this.city.groundHeightAt(wp.x, wp.z, 2) + 0.02, wp.z);
    this.spawnDoll(chosen, pos, true);
    this.emitStats(true);
  }

  private spawnDoll(preset: CharacterPresetId, pos: THREE.Vector3, playSfx: boolean) {
    const wp = this.pickWaypoint();
    const doll = new Ragdoll(this.scene, preset, pos, wp);
    if (this.bloodColorOverride !== null) {
      doll.setBloodColorOverride(this.bloodColorOverride);
    }
    this.dolls.push(doll);
    if (playSfx) sound.playSpawn();
  }

  private pickWaypoint(): THREE.Vector3 {
    const wps = this.city.walkWaypoints;
    const p = wps[Math.floor(Math.random() * wps.length)];
    return new THREE.Vector3(p.x + (Math.random() - 0.5) * 1.8, 0, p.z + (Math.random() - 0.5) * 1.8);
  }

  private disposeObject3D(root: THREE.Object3D) {
    this.scene.remove(root);
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }

  public resetArena() {
    sound.unlock();
    this.releaseGrab();
    this.dolls.forEach((d) => d.dispose(this.scene));
    this.dolls = [];
    this.bombs.forEach((b) => this.disposeObject3D(b.mesh));
    this.bombs = [];
    this.anvils.forEach((a) => this.disposeObject3D(a.mesh));
    this.anvils = [];
    this.barrels.forEach((b) => this.disposeObject3D(b.mesh));
    this.barrels = [];
    this.rockets.forEach((r) => this.disposeObject3D(r.mesh));
    this.rockets = [];
    this.tornadoes.forEach((t) => this.disposeObject3D(t.group));
    this.tornadoes = [];
    this.meteors.forEach((m) => this.disposeObject3D(m.mesh));
    this.meteors = [];
    this.blackHoles.forEach((bh) => this.disposeObject3D(bh.group));
    this.blackHoles = [];
    this.gore.clearBlood();
    this.stats = { dolls: 0, hits: 0, dismemberments: 0, koCount: 0 };
    this.playerPos.set(0, 0, 12.5);
    this.playerYaw = 0;
    this.playerPitch = -0.04;
    this.seedInitialCity();
    sound.playSpawn();
  }

  private emitStats(immediate = false) {
    this.stats.dolls = this.dolls.length;
    if (immediate) {
      this.statsDirty = false;
      this.statsFlushTimer = 0;
      this.onStats({ ...this.stats });
    } else {
      this.statsDirty = true;
    }
  }

  private panicNearby(origin: THREE.Vector3, radius: number, duration = 2.6) {
    const scaledRadius = radius * 0.6;
    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      if (d.hips.pos.distanceTo(origin) <= scaledRadius) {
        d.triggerPanic(duration, origin);
      }
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    this.keys.add(code);
    if (code === 'Space' && this.viewMode === 'street' && this.playerOnGround) {
      e.preventDefault();
      this.jumpPlayer();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private updateMouse(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private getHitTargets(includeBarrels = true): THREE.Object3D[] {
    const targets = this.hitTargetsBuf;
    targets.length = 0;
    for (let i = 0; i < this.dolls.length; i++) {
      const list = this.dolls[i].hitMeshes;
      for (let j = 0; j < list.length; j++) targets.push(list[j]);
    }
    if (includeBarrels) {
      for (let i = 0; i < this.barrels.length; i++) {
        if (!this.barrels[i].exploded) targets.push(this.barrels[i].mesh);
      }
    }
    return targets;
  }

  private getGroundPoint(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(_mouse, this.camera);
    _plane.set(_upVec, 0);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(_plane, out);
    if (!hit) return null;
    out.x = THREE.MathUtils.clamp(out.x, -82, 82);
    out.z = THREE.MathUtils.clamp(out.z, -82, 82);
    out.y = this.city.groundHeightAt(out.x, out.z, 25);
    return out;
  }

  private triggerPrimaryAction() {
    this.raycaster.setFromCamera(_mouse, this.camera);
    if (this.activeTool === 'punch') {
      this.performBatStrike();
    } else if (this.activeTool === 'axe') {
      this.performAxeChop();
    } else if (this.activeTool === 'sword') {
      this.performSwordSlash();
    } else if (this.activeTool === 'pistol') {
      this.performPistolShot();
    } else if (this.activeTool === 'shotgun') {
      this.performShotgunBlast();
    } else if (this.activeTool === 'sniper') {
      this.performSniperShot();
    } else if (this.activeTool === 'laser') {
      this.performLaserShot();
    } else if (this.activeTool === 'rpg') {
      this.fireRpg();
    } else if (this.activeTool === 'grenade') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnGrenade(gp);
    } else if (this.activeTool === 'bomb') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnBomb(gp);
    } else if (this.activeTool === 'anvil') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnAnvil(gp);
    } else if (this.activeTool === 'barrel') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnBarrel(gp);
    } else if (this.activeTool === 'lightning') {
      const gp = this.getGroundPoint();
      if (gp) this.castLightning(gp);
    } else if (this.activeTool === 'tornado') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnTornado(gp);
    } else if (this.activeTool === 'shockwave') {
      const gp = this.getGroundPoint();
      if (gp) this.castShockwave(gp);
    } else if (this.activeTool === 'freeze') {
      const gp = this.getGroundPoint();
      if (gp) this.castFreeze(gp);
    } else if (this.activeTool === 'meteor') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnMeteor(gp);
    } else if (this.activeTool === 'blackhole') {
      const gp = this.getGroundPoint();
      if (gp) this.spawnBlackHole(gp);
    } else if (this.activeTool === 'gravity') {
      const gp = this.getGroundPoint();
      if (gp) this.castGravityPulse(gp);
    }
  }

  private tryStartGrab(): boolean {
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.getHitTargets(false), false);
    if (hits.length > 0) {
      const h = hits[0];
      const doll = this.dolls.find((d) => d.id === h.object.userData.ragdollId);
      if (doll) {
        const nearest = doll.getNearestNode(h.point);
        this.grabbedDoll = doll;
        this.grabbedNode = nearest.node;
        this.grabDistance = Math.min(18, Math.max(2.5, h.distance));
        doll.ragdollTimer = Math.max(doll.ragdollTimer, 2.5);
        if (!doll.isKO) doll.setExpression('shock');
        this.grabLine.visible = true;
        this.grabSphere.visible = true;
        this.renderer.domElement.style.cursor = 'grabbing';
        return true;
      }
    }
    return false;
  }

  private handlePointerDown = (e: PointerEvent) => {
    sound.unlock();
    this.updateMouse(e);

    // Multi-touch mobile/tablet: drag anywhere on screen rotates camera 360°, tap fires/uses tool
    if (e.pointerType === 'touch') {
      if (this.activeTool === 'grab' && !this.orbitMode && this.grabPointerId === null) {
        if (this.tryStartGrab()) {
          this.grabPointerId = e.pointerId;
          return;
        }
      }
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.touchHasDragged = false;
      this.touchDownTime = performance.now();
      this.touchPendingFire = !this.orbitMode && this.activeTool !== 'grab';
      return;
    }

    // Mouse: right-drag or left-drag in Mirar mode rotates street-level camera
    if (this.viewMode === 'street' && (e.button === 2 || this.orbitMode)) {
      this.lookingDrag = true;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.orbitMode || e.button !== 0) return;

    this.pointerDown = true;

    if (this.activeTool === 'grab') {
      if (this.tryStartGrab()) {
        this.grabPointerId = e.pointerId;
      } else {
        this.lookingDrag = true;
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
        this.pointerDown = false;
      }
      return;
    }

    this.triggerPrimaryAction();
  };

  private handlePointerMove = (e: PointerEvent) => {
    // Handle touch grab dragging
    if (e.pointerId === this.grabPointerId && this.grabbedNode) {
      this.updateMouse(e);
      this.raycaster.setFromCamera(_mouse, this.camera);
      const targetPos = new THREE.Vector3();
      this.raycaster.ray.at(this.grabDistance, targetPos);
      const floorY = this.city.groundHeightAt(targetPos.x, targetPos.z, targetPos.y + 2);
      targetPos.y = Math.max(floorY + this.grabbedNode.radius + 0.05, targetPos.y);
      targetPos.x = THREE.MathUtils.clamp(targetPos.x, -84, 84);
      targetPos.z = THREE.MathUtils.clamp(targetPos.z, -84, 84);
      this.grabbedNode.pos.lerp(targetPos, 0.72);
      return;
    }

    // Handle touch drag-anywhere camera rotation
    if (e.pointerType === 'touch' && e.pointerId === this.lookPointerId) {
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;

      if (!this.touchHasDragged) {
        const distFromStart = Math.hypot(e.clientX - this.touchStartX, e.clientY - this.touchStartY);
        if (distFromStart > 6) {
          this.touchHasDragged = true;
          this.touchPendingFire = false;
          this.pointerDown = false;
        }
      }

      if (this.touchHasDragged) {
        this.rotatePlayer(dx * 0.92, dy * 0.92);
      }
      return;
    }

    if (this.lookingDrag) {
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.rotatePlayer(dx * 0.88, dy * 0.88);
      return;
    }

    this.updateMouse(e);
    this.raycaster.setFromCamera(_mouse, this.camera);

    const isGroundTool =
      this.activeTool === 'grenade' ||
      this.activeTool === 'bomb' ||
      this.activeTool === 'anvil' ||
      this.activeTool === 'barrel' ||
      this.activeTool === 'lightning' ||
      this.activeTool === 'tornado' ||
      this.activeTool === 'shockwave' ||
      this.activeTool === 'freeze' ||
      this.activeTool === 'meteor' ||
      this.activeTool === 'blackhole' ||
      this.activeTool === 'gravity';
    if (isGroundTool && e.pointerType !== 'touch') {
      const gp = this.getGroundPoint();
      if (gp && !this.orbitMode) {
        this.aimRing.visible = true;
        this.aimRing.position.set(gp.x, gp.y + 0.08, gp.z);
        const col =
          this.activeTool === 'bomb' || this.activeTool === 'grenade' || this.activeTool === 'meteor'
            ? 0xf97316
            : this.activeTool === 'anvil'
              ? 0x64748b
              : this.activeTool === 'lightning'
                ? 0x38bdf8
                : this.activeTool === 'tornado'
                  ? 0xa3e635
                  : this.activeTool === 'shockwave'
                    ? 0xfbbf24
                    : this.activeTool === 'freeze'
                      ? 0x22d3ee
                      : this.activeTool === 'blackhole'
                        ? 0xa855f7
                        : this.activeTool === 'gravity'
                          ? 0x60a5fa
                          : 0xef4444;
        (this.aimRing.material as THREE.MeshBasicMaterial).color.setHex(col);
      } else {
        this.aimRing.visible = false;
      }
    } else {
      this.aimRing.visible = false;
    }

    if (!this.pointerDown || this.orbitMode) return;

    if (this.activeTool === 'sword') {
      const gp = this.getGroundPoint();
      if (gp && gp.distanceTo(this.lastSlashPos) > 1.2) {
        this.performSwordSlash();
      }
    }
  };

  private handlePointerUp = (e?: PointerEvent) => {
    if (e && e.pointerType === 'touch') {
      if (e.pointerId === this.grabPointerId) {
        this.grabPointerId = null;
        this.releaseGrab();
        return;
      }
      if (e.pointerId === this.lookPointerId) {
        const autoTool =
          this.activeTool === 'smg' ||
          this.activeTool === 'rifle' ||
          this.activeTool === 'minigun' ||
          this.activeTool === 'flamethrower' ||
          this.activeTool === 'chainsaw';
        const shouldTapFire = !this.touchHasDragged && this.touchPendingFire && e.type === 'pointerup' && !autoTool;
        const tapShort = !this.touchHasDragged && this.touchPendingFire && e.type === 'pointerup';
        if (shouldTapFire || (tapShort && autoTool && !this.pointerDown)) {
          this.updateMouse(e);
          if (autoTool) {
            if (this.activeTool === 'smg') this.performSmgTick(0.12);
            else if (this.activeTool === 'rifle') this.performRifleTick(0.12);
            else if (this.activeTool === 'minigun') this.performMinigunTick(0.12);
            else if (this.activeTool === 'flamethrower') this.performFlamethrowerTick(0.12);
          } else {
            this.triggerPrimaryAction();
          }
        }
        this.lookPointerId = null;
        this.touchHasDragged = false;
        this.touchPendingFire = false;
        this.pointerDown = false;
        return;
      }
      return;
    }

    this.pointerDown = false;
    if (this.lookingDrag) {
      this.lookingDrag = false;
      this.renderer.domElement.style.cursor = this.orbitMode
        ? 'grab'
        : this.activeTool === 'grab'
          ? 'grab'
          : 'crosshair';
    }
    if (!e || e.pointerId === this.grabPointerId) {
      this.grabPointerId = null;
      this.releaseGrab();
    }
  };

  private releaseGrab() {
    if (this.grabbedNode) {
      this.grabbedDoll = null;
      this.grabbedNode = null;
      this.grabLine.visible = false;
      this.grabSphere.visible = false;
      if (!this.orbitMode) {
        this.renderer.domElement.style.cursor = this.activeTool === 'grab' ? 'grab' : 'crosshair';
      }
    }
  }

  private damageBarrel(barrelObj: THREE.Object3D, damage: number) {
    const id = barrelObj.userData.barrelId;
    const b = this.barrels.find((item) => item.id === id);
    if (!b || b.exploded) return;
    b.hp -= damage;
    this.gore.spawnSparks(b.pos, 6, 6, 0xfbbf24, 0.9);
    if (b.hp <= 0) this.detonateBarrel(b);
  }

  private detonateBarrel(b: BarrelEntity) {
    if (b.exploded) return;
    b.exploded = true;
    this.scene.remove(b.mesh);
    this.triggerExplosion(b.pos, 9.5, 92);
  }

  private performBatStrike() {
    this.handSwing = 1;
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.getHitTargets(), false);
    if (hits.length === 0) {
      sound.playSwordSlash();
      return;
    }
    const h = hits[0];
    sound.playPunch();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);

    this.camera.getWorldDirection(_rayDir);
    this.gore.spawnShockwave(h.point, 2.8, 0xfef08a, 0.24);
    this.gore.spawnSlashArc(h.point, _rayDir, Math.random() * 0.8 - 0.4, 0xfbbf24);

    if (h.object.userData.isBarrel) {
      this.damageBarrel(h.object, 60);
      return;
    }

    const doll = this.dolls.find((d) => d.id === h.object.userData.ragdollId);
    if (!doll) return;
    const partId = h.object.userData.partId as BodyPartId;
    const impulse = _vecA.copy(_rayDir).multiplyScalar(32);
    impulse.y += 14;

    this.stats.hits++;
    const severed = doll.applyDamage(
      partId,
      36,
      impulse,
      this.gore,
      () => {
        this.stats.koCount++;
        sound.playOof();
      },
      () => {
        this.stats.dismemberments++;
        sound.playDismember();
        this.hitstopTimer = 0.032;
      },
      true,
    );
    this.gore.spawnBloodBurst(h.point, _rayDir, severed ? 22 : 12, 8.5, doll.getBloodColor());
    this.panicNearby(h.point, 14);
    this.emitStats();
  }

  private performSwordSlash() {
    this.handSwing = 1;
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.getHitTargets(), false);
    this.camera.getWorldDirection(_rayDir);
    sound.playSwordSlash();

    const gp = this.getGroundPoint();
    if (gp) this.lastSlashPos.copy(gp);

    const slashCenter = hits.length > 0 ? hits[0].point : gp ?? _vecA.copy(this.camera.position).addScaledVector(_rayDir, 6);
    this.gore.spawnSlashArc(slashCenter, _rayDir, (Math.random() - 0.5) * 1.4, 0xf8fafc);

    if (hits.length === 0) return;
    const h = hits[0];
    if (h.object.userData.isBarrel) {
      this.damageBarrel(h.object, 45);
      return;
    }
    const doll = this.dolls.find((d) => d.id === h.object.userData.ragdollId);
    if (!doll) return;
    const partId = h.object.userData.partId as BodyPartId;
    const impulse = _vecA.copy(_rayDir).multiplyScalar(18);
    impulse.y += 7;

    this.stats.hits++;
    this.gore.spawnSparks(h.point, 8, 7, 0xffffff, 0.7);
    this.gore.spawnBloodBurst(h.point, _rayDir, 18, 9.2, doll.getBloodColor());

    doll.applyDamage(
      partId,
      54,
      impulse,
      this.gore,
      () => {
        this.stats.koCount++;
        sound.playOof();
      },
      () => {
        this.stats.dismemberments++;
        sound.playDismember();
        this.hitstopTimer = 0.036;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
      },
      true,
    );
    this.panicNearby(h.point, 16);
    this.emitStats();
  }

  private performChainsawTick(dt: number) {
    this.fireCooldown -= dt;
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.getHitTargets(), false);
    const hitSomething = hits.length > 0;
    sound.playChainsawBuzz(hitSomething);

    if (!hitSomething || this.fireCooldown > 0) return;
    this.fireCooldown = 0.075;
    const h = hits[0];
    this.handRecoil = Math.max(this.handRecoil, 0.25);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    this.gore.spawnSparks(h.point, 5, 8, 0xfbbf24, 0.75);

    if (h.object.userData.isBarrel) {
      this.damageBarrel(h.object, 24);
      return;
    }

    const doll = this.dolls.find((d) => d.id === h.object.userData.ragdollId);
    if (!doll) return;
    const partId = h.object.userData.partId as BodyPartId;
    const impulse = _vecA.set((Math.random() - 0.5) * 14, 6 + Math.random() * 6, (Math.random() - 0.5) * 14);
    this.stats.hits++;
    this.gore.spawnBloodBurst(h.point, impulse, 10, 9.5, doll.getBloodColor());

    doll.applyDamage(
      partId,
      26,
      impulse,
      this.gore,
      () => {
        this.stats.koCount++;
        sound.playOof();
      },
      () => {
        this.stats.dismemberments++;
        sound.playDismember();
        this.gore.spawnGoreChunks(h.point, impulse, 4, 8, doll.getBloodColor(), doll.preset.boneColor);
      },
      true,
    );
    this.panicNearby(h.point, 16);
    this.emitStats();
  }

  private performGunRay(spread: number, damage: number, force: number, tracerColor: number, tracerW: number) {
    this.raycaster.setFromCamera(_mouse, this.camera);
    const dir = this.raycaster.ray.direction.clone();
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const origin = this.camera.position.clone();
    _vecB.set(0.45, -0.32, -1.05).applyQuaternion(this.camera.quaternion).add(origin);

    // Realistic dynamic muzzle flash + brass casing eject spark
    this.muzzleLight.intensity = 6.2;
    this.muzzleLight.color.setHex(tracerColor === 0x38bdf8 ? 0x7dd3fc : 0xffc062);
    if (this.viewMode === 'street' && Math.random() < 0.75) {
      _vecC.set(0.58, -0.26, -0.78).applyQuaternion(this.camera.quaternion).add(origin);
      this.gore.spawnSparks(_vecC, 1, 3.2, 0xd9b355, 0.6);
    }

    this.raycaster.set(origin, dir);
    const hits = this.raycaster.intersectObjects(this.getHitTargets(), false);
    if (hits.length === 0) {
      _vecC.copy(origin).addScaledVector(dir, 55);
      this.gore.spawnTracer(_vecB, _vecC, tracerColor, tracerW);
      return;
    }

    const h = hits[0];
    this.gore.spawnTracer(_vecB, h.point, tracerColor, tracerW);
    this.gore.spawnSparks(h.point, 4, 6, 0xfef08a, 0.7);

    if (h.object.userData.isBarrel) {
      this.damageBarrel(h.object, damage * 1.1);
      return;
    }

    const doll = this.dolls.find((d) => d.id === h.object.userData.ragdollId);
    if (!doll) return;
    const partId = h.object.userData.partId as BodyPartId;
    const powerMult =
      this.activeTransform === 'titan'
        ? 3.1
        : this.activeTransform === 'giant'
          ? 2.4
          : this.activeTransform === 'super'
            ? 2.0
            : this.activeTransform === 'cyber'
              ? 1.85
              : this.activeTransform === 'mini'
                ? 0.72
                : 1.0;
    const impulse = _vecA.copy(dir).multiplyScalar(force * powerMult);
    impulse.y += force * 0.25 * powerMult;

    if (this.activeTransform === 'super') {
      this.gore.spawnShockwave(h.point, 2.2, 0xfbbf24, 0.22);
    } else if (this.activeTransform === 'cyber') {
      this.gore.spawnShockwave(h.point, 2.4, 0x06b6d4, 0.22);
    } else if (this.activeTransform === 'titan') {
      this.gore.spawnShockwave(h.point, 3.2, 0xef4444, 0.26);
    }
    if (this.activeTransform === 'zombie_form') {
      doll.infect();
    }

    this.stats.hits++;
    this.gore.spawnBloodBurst(h.point, dir, damage > 20 ? 15 : 8, 10.8, doll.getBloodColor());

    doll.applyDamage(
      partId,
      damage * powerMult,
      impulse,
      this.gore,
      () => {
        this.stats.koCount++;
        sound.playOof();
      },
      () => {
        this.stats.dismemberments++;
        sound.playDismember();
      },
      true,
    );
    this.emitStats();
  }

  private performPistolShot() {
    this.handRecoil = 0.7;
    sound.playPistol();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    this.performGunRay(0.015, 28, 22, 0xfef08a, 1.0);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 22);
  }

  private performSmgTick(dt: number) {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.085;
    this.handRecoil = 0.42;
    sound.playMinigun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.1);
    this.performGunRay(0.036, 16, 15, 0xfde047, 0.85);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 20);
  }

  private performShotgunBlast() {
    this.handRecoil = 1.0;
    sound.playShotgun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
    for (let i = 0; i < 6; i++) {
      this.performGunRay(0.095, 22, 24, 0xfbbf24, 1.35);
    }
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 26);
  }

  private performSniperShot() {
    this.handRecoil = 1.25;
    sound.playShotgun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
    this.performGunRay(0.002, 85, 42, 0x38bdf8, 1.85);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 28);
  }

  private performMinigunTick(dt: number) {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.065;
    this.handRecoil = 0.35;
    sound.playMinigun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.12);
    this.performGunRay(0.055, 18, 17, 0xfde047, 1.1);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 26);
  }

  private fireRpg() {
    if (this.rockets.length >= MAX_ROCKETS) {
      const old = this.rockets.shift()!;
      this.disposeObject3D(old.mesh);
    }
    this.handRecoil = 1.1;
    this.muzzleLight.intensity = 8.0;
    this.muzzleLight.color.setHex(0xff9b42);
    sound.playShotgun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
    this.raycaster.setFromCamera(_mouse, this.camera);
    const dir = this.raycaster.ray.direction.clone().normalize();
    const startPos = this.camera.position.clone().addScaledVector(dir, 1.6);
    this.gore.spawnSmoke(startPos, 4, 0.9, false);

    const rg = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.65, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f4c3c, roughness: 0.45, metalness: 0.5 }),
    );
    body.rotation.x = Math.PI / 2;
    rg.add(body);
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 }),
    );
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.42;
    rg.add(head);
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xf97316 }),
    );
    flame.position.z = -0.38;
    rg.add(flame);

    rg.position.copy(startPos);
    rg.lookAt(startPos.clone().add(dir));
    this.scene.add(rg);
    this.rockets.push({
      mesh: rg,
      pos: startPos,
      vel: dir.multiplyScalar(32),
      life: 4.5,
    });
  }

  private castLightning(groundPos: THREE.Vector3) {
    sound.playExplosion();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.72);
    this.gore.spawnLightningBolt(groundPos);
    this.gore.spawnShockwave(groundPos, 8.5, 0x38bdf8, 0.38);
    this.gore.spawnSparks(groundPos, 28, 16, 0x7dd3fc, 1.5);
    this.gore.spawnSmoke(groundPos, 7, 1.25, true);
    this.triggerExplosion(groundPos, 7.8, 72);
  }

  private spawnTornado(groundPos: THREE.Vector3) {
    if (this.tornadoes.length >= MAX_TORNADOES) {
      const old = this.tornadoes.shift()!;
      this.disposeObject3D(old.group);
    }
    const tg = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const r = 0.8 + i * 0.65;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 6, 18), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.6 + i * 1.45;
      tg.add(ring);
    }
    const pos = groundPos.clone();
    tg.position.copy(pos);
    this.scene.add(tg);
    this.tornadoes.push({ group: tg, pos, life: 6.5, spin: 0 });
    sound.playSpawn();
  }

  private castShockwave(groundPos: THREE.Vector3) {
    sound.playBounce();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
    this.gore.spawnShockwave(groundPos, 15, 0xfbbf24, 0.45);
    this.gore.spawnShockwave(groundPos, 10, 0xffffff, 0.3);
    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      const delta = _vecA.subVectors(d.chest.pos, groundPos);
      const dist = delta.length();
      if (dist > 15) continue;
      delta.normalize();
      delta.y = 0.55;
      delta.normalize();
      const power = (1 - dist / 15) * 48 + 18;
      d.ragdollTimer = 2.8;
      if (!d.isKO) d.setExpression('shock');
      d.nodes.forEach((n) => {
        n.prev.addScaledVector(delta, -power * 0.015);
      });
    }
  }

  private castFreeze(groundPos: THREE.Vector3) {
    sound.playSpawn();
    this.gore.spawnShockwave(groundPos, 11, 0x22d3ee, 0.42);
    this.gore.spawnSparks(groundPos, 22, 10, 0x7dd3fc, 1.2);
    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      if (d.chest.pos.distanceTo(groundPos) <= 11) {
        d.freeze(5.5);
      }
    }
  }

  private performAxeChop() {
    this.handSwing = 1.0;
    sound.playSwordSlash();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
    this.performGunRay(0.04, 72, 34, 0xfef08a, 1.4);
  }

  private performRifleTick(dt: number) {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.095;
    this.handRecoil = 0.56;
    sound.playPistol();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
    this.performGunRay(0.024, 24, 20, 0xfbbf24, 1.05);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 24);
  }

  private performLaserShot() {
    this.handRecoil = 0.55;
    this.muzzleLight.intensity = 7.5;
    this.muzzleLight.color.setHex(0x22d3ee);
    sound.playShotgun();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
    this.performGunRay(0.001, 95, 36, 0x22d3ee, 2.2);
    const gp = this.getGroundPoint();
    if (gp) this.panicNearby(gp, 22);
  }

  private performFlamethrowerTick(dt: number) {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.06;
    this.muzzleLight.intensity = 4.6;
    this.muzzleLight.color.setHex(0xf97316);
    this.raycaster.setFromCamera(_mouse, this.camera);
    _rayDir.copy(this.raycaster.ray.direction).normalize();
    _vecB.set(0.45, -0.28, -1.2).applyQuaternion(this.camera.quaternion).add(this.camera.position);
    this.gore.spawnSparks(_vecB, 4, 11, 0xf97316, 1.5);
    _vecC.copy(_vecB).addScaledVector(_rayDir, 2.4);
    this.gore.spawnSmoke(_vecC, 1, 0.85, false);

    let anyHit = false;
    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      _vecA.subVectors(d.chest.pos, this.camera.position);
      const dist = _vecA.length();
      if (dist > 14) continue;
      if (_vecA.multiplyScalar(1 / dist).dot(_rayDir) > 0.86) {
        anyHit = true;
        this.stats.hits++;
        _vecC.copy(_rayDir).multiplyScalar(14);
        d.applyDamage(
          'torso',
          14,
          _vecC,
          this.gore,
          () => {
            this.stats.koCount++;
            sound.playOof();
          },
          () => {},
          false,
        );
        d.triggerPanic(4.0, this.camera.position);
      }
    }
    if (anyHit) this.emitStats();
  }

  private spawnGrenade(groundPos: THREE.Vector3) {
    this.spawnBomb(groundPos);
    const latest = this.bombs[this.bombs.length - 1];
    if (latest) {
      latest.fuse = 1.15;
      latest.mesh.scale.set(0.68, 0.68, 0.68);
    }
  }

  private spawnMeteor(groundPos: THREE.Vector3) {
    if (this.meteors.length >= MAX_METEORS) {
      const old = this.meteors.shift()!;
      this.disposeObject3D(old.mesh);
    }
    sound.playSpawn();
    const mg = new THREE.Mesh(
      new THREE.DodecahedronGeometry(2.1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x3b2620,
        emissive: 0xf97316,
        emissiveIntensity: 0.72,
        roughness: 0.88,
      }),
    );
    const start = new THREE.Vector3(groundPos.x - 14, groundPos.y + 38, groundPos.z - 12);
    mg.position.copy(start);
    mg.castShadow = true;
    this.scene.add(mg);
    const vel = new THREE.Vector3(groundPos.x - start.x, groundPos.y - start.y, groundPos.z - start.z)
      .normalize()
      .multiplyScalar(34);
    this.meteors.push({ mesh: mg, pos: start, vel, targetY: groundPos.y });
  }

  private spawnBlackHole(groundPos: THREE.Vector3) {
    if (this.blackHoles.length >= MAX_BLACKHOLES) {
      const old = this.blackHoles.shift()!;
      this.disposeObject3D(old.group);
    }
    sound.playSpawn();
    const bg = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x050308 }),
    );
    bg.add(core);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.22, 8, 28), ringMat);
    ring.rotation.x = Math.PI / 2;
    bg.add(ring);
    const pos = groundPos.clone();
    pos.y += 2.6;
    bg.position.copy(pos);
    this.scene.add(bg);
    this.blackHoles.push({ group: bg, pos, life: 5.5, spin: 0 });
  }

  private castGravityPulse(groundPos: THREE.Vector3) {
    sound.playBounce();
    this.gore.spawnShockwave(groundPos, 18, 0x60a5fa, 0.48);
    this.gore.spawnSparks(groundPos, 20, 10, 0x93c5fd, 1.3);
    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      if (d.chest.pos.distanceTo(groundPos) <= 18) {
        d.ragdollTimer = 3.6;
        if (!d.isKO) d.setExpression('shock');
        d.nodes.forEach((n) => {
          n.prev.y -= 0.14 + Math.random() * 0.08;
          n.prev.x += (Math.random() - 0.5) * 0.08;
          n.prev.z += (Math.random() - 0.5) * 0.08;
        });
      }
    }
  }

  private spawnBomb(groundPos: THREE.Vector3) {
    if (this.bombs.length >= MAX_BOMBS) {
      const old = this.bombs.shift()!;
      this.disposeObject3D(old.mesh);
    }
    const bg = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.35, metalness: 0.72 }),
    );
    sphere.castShadow = true;
    bg.add(sphere);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.4 }),
    );
    bg.add(band);

    const lightMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    );
    lightMesh.position.y = 0.5;
    bg.add(lightMesh);

    const pos = new THREE.Vector3(groundPos.x, groundPos.y + 3.2, groundPos.z);
    bg.position.copy(pos);
    this.scene.add(bg);

    this.bombs.push({
      mesh: bg,
      pos,
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.2, (Math.random() - 0.5) * 1.5),
      fuse: 1.85,
      beepTimer: 0.35,
      lightMesh,
    });
    this.panicNearby(groundPos, 18, 5.0);
  }

  private spawnAnvil(groundPos: THREE.Vector3) {
    if (this.anvils.length >= MAX_ANVILS) {
      const old = this.anvils.shift()!;
      this.disposeObject3D(old.mesh);
    }
    const ag = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.88 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 1.15), steelMat);
    base.position.y = 0.21;
    base.castShadow = true;
    ag.add(base);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 0.78), steelMat);
    neck.position.y = 0.68;
    neck.castShadow = true;
    ag.add(neck);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.52, 1.05), steelMat);
    top.position.y = 1.15;
    top.castShadow = true;
    ag.add(top);

    const pos = new THREE.Vector3(groundPos.x, groundPos.y + 18, groundPos.z);
    ag.position.copy(pos);
    this.scene.add(ag);
    this.anvils.push({ mesh: ag, pos, velY: -4, landed: false, life: 9 });
    this.panicNearby(groundPos, 9, 3.0);
  }

  private spawnBarrel(groundPos: THREE.Vector3) {
    if (this.barrels.length >= MAX_BARRELS) {
      const old = this.barrels.shift();
      if (old) this.disposeObject3D(old.mesh);
    }
    const id = this.nextBarrelId++;
    const geo = new THREE.CylinderGeometry(0.55, 0.55, 1.55, 20);
    const mat = new THREE.MeshStandardMaterial({
      map: this.barrelTex,
      roughness: 0.36,
      metalness: 0.35,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const pos = new THREE.Vector3(groundPos.x, groundPos.y + 0.775, groundPos.z);
    mesh.position.copy(pos);
    mesh.userData = { isBarrel: true, barrelId: id };
    this.scene.add(mesh);

    this.barrels.push({
      id,
      mesh,
      pos,
      vel: new THREE.Vector3(),
      hp: 30,
      exploded: false,
    });
    sound.playSpawn();
  }

  private triggerExplosion(origin: THREE.Vector3, radius: number, power: number) {
    sound.playExplosion();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.95);
    this.hitstopTimer = 0.045;

    this.gore.spawnShockwave(origin, radius * 1.1, 0xf97316, 0.45);
    this.gore.spawnShockwave(origin, radius * 0.72, 0xfef08a, 0.3);
    this.gore.spawnSparks(origin, 34, 15, 0xf97316, 1.8);
    this.gore.spawnSparks(origin, 18, 12, 0xfef08a, 1.3);
    this.gore.spawnSmoke(origin, 10, 1.55, true);
    this.gore.spawnSmoke(origin, 5, 1.15, false);

    for (let i = 0; i < this.dolls.length; i++) {
      const d = this.dolls[i];
      const delta = _vecA.subVectors(d.chest.pos, origin);
      const dist = delta.length();
      if (dist > radius) {
        if (dist < radius * 2.8) d.triggerPanic(5.5, origin);
        continue;
      }
      const falloff = 1 - dist / radius;
      delta.normalize();
      delta.y += 0.65;
      delta.normalize();
      const impulse = delta.multiplyScalar(power * falloff);
      const dmg = 35 + falloff * 95;

      this.stats.hits++;
      this.gore.spawnBloodBurst(d.chest.pos, impulse, Math.round(16 * falloff + 6), 11, d.getBloodColor());
      d.applyDamage(
        'torso',
        dmg,
        impulse,
        this.gore,
        () => {
          this.stats.koCount++;
          sound.playOof();
        },
        () => {},
        false,
      );

      if (falloff > 0.38) {
        const limbs: BodyPartId[] = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'head'];
        limbs.forEach((pid) => {
          if (Math.random() < falloff * 0.68) {
            const part = d.parts.get(pid);
            if (part?.attached) {
              d.severPart(pid, impulse, this.gore);
              this.stats.dismemberments++;
            }
          }
        });
      }
    }

    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      if (b.exploded) continue;
      if (b.pos.distanceTo(origin) < radius * 0.85) this.detonateBarrel(b);
    }

    this.emitStats();
  }

  private resolveTrapAndDollCollisions() {
    for (let si = 0; si < this.city.saws.length; si++) {
      const saw = this.city.saws[si];
      for (let di = 0; di < this.dolls.length; di++) {
        const d = this.dolls[di];
        const nearest = d.getNearestNode(saw.pos);
        if (nearest.dist < saw.radius + 0.35) {
          const push = _vecA.subVectors(nearest.node.pos, saw.pos).normalize();
          push.y = 0.65;
          push.multiplyScalar(24);
          sound.playSawHit();
          this.gore.spawnSparks(saw.pos, 3, 7, 0xfbbf24, 0.7);
          this.gore.spawnBloodBurst(nearest.node.pos, push, 10, 10, d.getBloodColor());
          d.applyDamage(
            nearest.partId,
            32,
            push,
            this.gore,
            () => {
              this.stats.koCount++;
              sound.playOof();
            },
            () => {
              this.stats.dismemberments++;
              sound.playDismember();
              this.emitStats();
            },
            true,
          );
          this.stats.hits++;
          this.emitStats();
        }
      }
    }

    for (let hi = 0; hi < this.city.hammers.length; hi++) {
      const h = this.city.hammers[hi];
      for (let di = 0; di < this.dolls.length; di++) {
        const d = this.dolls[di];
        const dist = d.chest.pos.distanceTo(h.headWorld);
        if (dist < h.headRadius + 0.75) {
          const push = _vecA.subVectors(d.chest.pos, h.headWorld).normalize();
          push.y = 0.55;
          push.multiplyScalar(32);
          sound.playPunch();
          this.gore.spawnBloodBurst(d.chest.pos, push, 12, 9, d.getBloodColor());
          d.applyDamage(
            'torso',
            26,
            push,
            this.gore,
            () => {
              this.stats.koCount++;
              sound.playOof();
            },
            () => {},
            true,
          );
          this.stats.hits++;
          this.emitStats();
        }
      }
    }

    for (let bi = 0; bi < this.city.bouncePads.length; bi++) {
      const bp = this.city.bouncePads[bi];
      for (let di = 0; di < this.dolls.length; di++) {
        const d = this.dolls[di];
        const dx = d.hips.pos.x - bp.pos.x;
        const dz = d.hips.pos.z - bp.pos.z;
        if (dx * dx + dz * dz < bp.radius * bp.radius && d.hips.pos.y < 1.95 && bp.pulse < 0.2) {
          bp.pulse = 1;
          sound.playBounce();
          d.ragdollTimer = 2.6;
          if (!d.isKO) d.setExpression('shock');
          d.nodes.forEach((n) => {
            n.prev.y = n.pos.y - 0.56;
            n.prev.x = n.pos.x + (Math.random() - 0.5) * 0.14;
            n.prev.z = n.pos.z + (Math.random() - 0.5) * 0.14;
          });
        }
      }
    }

    // Threat & social reactions: citizens flee from weapons, aiming, intimidating forms, fallen bodies, and fleeing crowds
    const holdingWeapon =
      this.activeTool !== 'grab' &&
      this.activeTool !== 'anvil' &&
      this.activeTool !== 'barrel';
    const isThreateningForm =
      this.activeTransform === 'titan' ||
      this.activeTransform === 'giant' ||
      this.activeTransform === 'zombie_form' ||
      this.activeTransform === 'super' ||
      this.activeTransform === 'cyber';
    const isThreat = holdingWeapon || isThreateningForm;

    if (this.viewMode === 'street' && isThreat) {
      this.camera.getWorldDirection(_fwd);
    }

    for (let i = 0; i < this.dolls.length; i++) {
      const a = this.dolls[i];

      // 1) Citizen reaction when threatened or approached by player at street level
      if (this.viewMode === 'street' && !a.isKO && a.ragdollTimer <= 0) {
        const dx = a.hips.pos.x - this.playerPos.x;
        const dz = a.hips.pos.z - this.playerPos.z;
        const distPlayer = Math.hypot(dx, dz);

        let aimedAt = false;
        if (holdingWeapon && distPlayer > 0.5 && distPlayer < 20) {
          _vecB.subVectors(a.chest.pos, this.camera.position);
          const dLen = _vecB.length();
          if (dLen > 0.1 && _vecB.multiplyScalar(1 / dLen).dot(_fwd) > 0.94) {
            aimedAt = true;
          }
        }

        if ((isThreat && distPlayer < 8.5) || aimedAt) {
          if (a.panicTimer < 1.8) {
            a.triggerPanic(4.2, this.playerPos);
          }
        } else if (distPlayer < 3.4 && !isThreat && a.panicTimer <= 0 && a.greetCooldown <= 0) {
          a.greetTimer = 2.0;
          a.greetCooldown = 8.0;
          a.lookTarget = this.playerPos;
        }
      }

      // 2) Citizen-to-citizen social greeting, panic contagion, fleeing from fallen bodies, and physical bump knockdowns
      for (let j = i + 1; j < this.dolls.length; j++) {
        const b = this.dolls[j];
        _vecA.subVectors(b.chest.pos, a.chest.pos);
        const distSq = _vecA.lengthSq();
        const dist = Math.sqrt(distSq);

        // Social greeting between two calm standing citizens passing by
        if (
          dist > 1.3 &&
          dist < 3.1 &&
          !a.isKO &&
          !b.isKO &&
          a.ragdollTimer <= 0 &&
          b.ragdollTimer <= 0 &&
          a.panicTimer <= 0 &&
          b.panicTimer <= 0 &&
          a.greetCooldown <= 0 &&
          b.greetCooldown <= 0
        ) {
          a.greetTimer = 1.9 + Math.random() * 0.8;
          b.greetTimer = a.greetTimer;
          a.greetCooldown = 9.0 + Math.random() * 4;
          b.greetCooldown = a.greetCooldown;
          a.lookTarget = b.hips.pos;
          b.lookTarget = a.hips.pos;
        }

        // Panic spreads between nearby citizens when someone is fleeing
        if (dist < 6.0) {
          if (a.panicTimer > 1.0 && !b.isKO && b.ragdollTimer <= 0 && b.panicTimer <= 0.4) {
            b.triggerPanic(3.6, a.lookTarget ?? this.playerPos);
          } else if (b.panicTimer > 1.0 && !a.isKO && a.ragdollTimer <= 0 && a.panicTimer <= 0.4) {
            a.triggerPanic(3.6, b.lookTarget ?? this.playerPos);
          }
        }

        // Healthy citizen sees a fallen/KO citizen and runs away in fear
        if (dist < 6.0) {
          if (a.isKO && !b.isKO && b.ragdollTimer <= 0 && b.panicTimer <= 0) {
            b.triggerPanic(3.8, a.hips.pos);
          } else if (b.isKO && !a.isKO && a.ragdollTimer <= 0 && a.panicTimer <= 0) {
            a.triggerPanic(3.8, b.hips.pos);
          }
        }

        // Physical collision push + domino knockdown if one doll hits another fast!
        const minDist = 0.95;
        if (distSq > 0.0001 && dist < minDist) {
          const overlap = (minDist - dist) * 0.48;
          const speedA = a.chest.pos.distanceTo(a.chest.prev);
          const speedB = b.chest.pos.distanceTo(b.chest.prev);
          _vecA.multiplyScalar(overlap / dist);
          a.chest.pos.sub(_vecA);
          b.chest.pos.add(_vecA);

          if (speedA > 0.22 && b.ragdollTimer <= 0) {
            b.ragdollTimer = 1.6;
            if (!b.isKO) b.setExpression('shock');
            b.chest.prev.sub(_vecA.clone().multiplyScalar(2.4));
            sound.playImpact(Math.min(1, speedA * 2.2));
          } else if (speedB > 0.22 && a.ragdollTimer <= 0) {
            a.ragdollTimer = 1.6;
            if (!a.isKO) a.setExpression('shock');
            a.chest.prev.add(_vecA.clone().multiplyScalar(2.4));
            sound.playImpact(Math.min(1, speedB * 2.2));
          }
        }
      }
    }
  }

  private updateStreetCamera(dt: number) {
    let moveZ = this.virtualMove.y;
    let moveX = this.virtualMove.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;

    _fwd.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    const moving = moveX !== 0 || moveZ !== 0;
    if (moving && dt > 0) {
      const transformSpeed =
        this.activeTransform === 'super'
          ? 1.9
          : this.activeTransform === 'ninja'
            ? 1.75
            : this.activeTransform === 'cyber'
              ? 1.35
              : this.activeTransform === 'mini'
                ? 1.38
                : this.activeTransform === 'giant'
                  ? 1.2
                  : this.activeTransform === 'titan'
                    ? 1.45
                    : this.activeTransform === 'zombie_form'
                      ? 0.85
                      : 1.0;
      const baseSpeed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 8.2 : 4.6;
      const speed = baseSpeed * this.moveSpeedScale * transformSpeed;
      const mag = Math.hypot(moveX, moveZ);
      const scaleMove = mag > 1 ? 1 / mag : 1;
      _vecA.set(0, 0, 0).addScaledVector(_fwd, moveZ * scaleMove).addScaledVector(_right, moveX * scaleMove);
      const nx = THREE.MathUtils.clamp(this.playerPos.x + _vecA.x * speed * dt, -84, 84);
      const nz = THREE.MathUtils.clamp(this.playerPos.z + _vecA.z * speed * dt, -84, 84);

      // Keep player outside solid building walls
      let blockedX = false;
      let blockedZ = false;
      const pad = 0.65;
      for (let i = 0; i < this.city.colliders.length; i++) {
        const c = this.city.colliders[i];
        if (c.isRamp || c.maxY <= 0.45) continue;
        if (this.playerPos.y >= c.maxY - 0.3) continue;
        if (nx > c.minX - pad && nx < c.maxX + pad && this.playerPos.z > c.minZ - pad && this.playerPos.z < c.maxZ + pad) {
          blockedX = true;
        }
        if (this.playerPos.x > c.minX - pad && this.playerPos.x < c.maxX + pad && nz > c.minZ - pad && nz < c.maxZ + pad) {
          blockedZ = true;
        }
      }
      if (!blockedX) this.playerPos.x = nx;
      if (!blockedZ) this.playerPos.z = nz;
      this.bobPhase += dt * (this.keys.has('ShiftLeft') ? 13 : 9);
    }

    // Gravity + exact grounding onto street / sidewalk / ramp / platform!
    const floorY = this.city.groundHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y + 0.8);
    this.playerVelY -= 24 * dt;
    this.playerPos.y += this.playerVelY * dt;
    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
      this.playerVelY = 0;
      this.playerOnGround = true;
    }

    const eyeH =
      this.activeTransform === 'titan'
        ? 7.4
        : this.activeTransform === 'giant'
          ? 5.2
          : this.activeTransform === 'mini'
            ? 0.95
            : this.activeTransform === 'super'
              ? 2.75
              : 2.65;
    const bob = moving && this.playerOnGround ? Math.sin(this.bobPhase) * 0.055 : 0;
    this.camera.position.set(this.playerPos.x, this.playerPos.y + eyeH + bob, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw;
    this.camera.rotation.x = this.playerPitch;
    this.camera.rotation.z = 0;

    // Smooth weapon recoil, swing, and gentle realistic breathing sway
    this.handRecoil = Math.max(0, this.handRecoil - dt * 5.2);
    this.handSwing = Math.max(0, this.handSwing - dt * 4.5);
    const breathY = Math.sin(this.clockTime * 1.6) * 0.008;
    const breathX = Math.cos(this.clockTime * 0.8) * 0.005;
    const swingAngle = Math.sin(this.handSwing * Math.PI) * 1.15;
    this.handRoot.position.set(
      0.46 + breathX - swingAngle * 0.12,
      -0.34 + breathY + bob * 0.45 + this.handRecoil * 0.05,
      -0.78 + this.handRecoil * 0.18,
    );
    this.handRoot.rotation.set(
      this.handRecoil * 0.25 - swingAngle * 0.9,
      swingAngle * 0.4,
      breathX * 0.9,
    );
  }

  private updateProps(dt: number) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.vel.y -= 24 * dt;
      b.pos.addScaledVector(b.vel, dt);
      const floorY = this.city.groundHeightAt(b.pos.x, b.pos.z, b.pos.y);
      if (b.pos.y < floorY + 0.45) {
        b.pos.y = floorY + 0.45;
        b.vel.y = -b.vel.y * 0.38;
        b.vel.x *= 0.8;
        b.vel.z *= 0.8;
      }
      b.mesh.position.copy(b.pos);
      b.fuse -= dt;
      b.beepTimer -= dt;
      if (b.beepTimer <= 0) {
        b.beepTimer = Math.max(0.08, b.fuse * 0.25);
        sound.playFuseBeep();
        (b.lightMesh.material as THREE.MeshBasicMaterial).color.setHex(
          b.lightMesh.scale.x > 1 ? 0xff3b30 : 0xffffff,
        );
        const s = b.lightMesh.scale.x > 1 ? 0.9 : 1.45;
        b.lightMesh.scale.set(s, s, s);
      }
      if (b.fuse <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            (obj.material as THREE.Material).dispose();
          }
        });
        this.triggerExplosion(b.pos, 10.5, 98);
        this.bombs.splice(i, 1);
      }
    }

    for (let i = this.anvils.length - 1; i >= 0; i--) {
      const a = this.anvils[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.mesh);
        a.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            (obj.material as THREE.Material).dispose();
          }
        });
        this.anvils.splice(i, 1);
        continue;
      }
      if (!a.landed) {
        a.velY -= 42 * dt;
        a.pos.y += a.velY * dt;
        const floorY = this.city.groundHeightAt(a.pos.x, a.pos.z, a.pos.y + 2);
        if (a.pos.y <= floorY) {
          a.pos.y = floorY;
          a.landed = true;
          sound.playAnvilClang();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
          this.gore.spawnShockwave(a.pos, 3.6, 0xe2e8f0, 0.3);
          this.gore.spawnSparks(a.pos, 12, 8, 0xfef08a, 0.85);

          for (let dIdx = 0; dIdx < this.dolls.length; dIdx++) {
            const d = this.dolls[dIdx];
            const dist = d.hips.pos.distanceTo(a.pos);
            if (dist < 2.6) {
              const push = new THREE.Vector3((Math.random() - 0.5) * 16, 4, (Math.random() - 0.5) * 16);
              const bc = d.getBloodColor();
              this.gore.spawnBloodBurst(d.hips.pos, push, 26, 9, bc);
              this.gore.spawnGoreChunks(d.hips.pos, null, 6, 7.5, bc, d.preset.boneColor);
              d.applyDamage(
                'torso',
                95,
                push,
                this.gore,
                () => {
                  this.stats.koCount++;
                  sound.playOof();
                },
                () => {},
                false,
              );
              d.severPart('head', push, this.gore);
              this.stats.hits++;
              this.stats.dismemberments++;
            }
          }
          this.emitStats();
        }
        a.mesh.position.copy(a.pos);
      }
    }

    // Update RPG rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      if (Math.random() < 0.72) {
        this.gore.spawnSparks(r.pos, 1, 3, 0xf97316, 0.75);
      }
      if (Math.random() < 0.45) {
        this.gore.spawnSmoke(r.pos, 1, 0.7, false);
      }
      const floorY = this.city.groundHeightAt(r.pos.x, r.pos.z, r.pos.y);
      let hit = r.life <= 0 || r.pos.y <= floorY + 0.25 || Math.abs(r.pos.x) > 86 || Math.abs(r.pos.z) > 86;
      if (!hit) {
        for (let di = 0; di < this.dolls.length; di++) {
          if (this.dolls[di].chest.pos.distanceTo(r.pos) < 1.25) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        this.scene.remove(r.mesh);
        r.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            (obj.material as THREE.Material).dispose();
          }
        });
        this.triggerExplosion(r.pos, 11.5, 108);
        this.rockets.splice(i, 1);
      }
    }

    // Update Tornado vortices
    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const t = this.tornadoes[i];
      t.life -= dt;
      t.spin += dt * 7.5;
      t.group.rotation.y = t.spin;
      t.pos.x += Math.sin(t.spin * 0.2) * 1.6 * dt;
      t.pos.z += Math.cos(t.spin * 0.2) * 1.6 * dt;
      t.group.position.copy(t.pos);

      for (let di = 0; di < this.dolls.length; di++) {
        const d = this.dolls[di];
        const dx = d.chest.pos.x - t.pos.x;
        const dz = d.chest.pos.z - t.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 8.5 && dist > 0.1) {
          d.ragdollTimer = 1.6;
          if (!d.isKO) d.setExpression('shock');
          const pull = (1 - dist / 8.5) * 0.22;
          const tx = -dz / dist;
          const tz = dx / dist;
          d.nodes.forEach((n) => {
            n.prev.x -= (tx * pull * 0.9 - (dx / dist) * pull * 0.55);
            n.prev.z -= (tz * pull * 0.9 - (dz / dist) * pull * 0.55);
            n.prev.y -= pull * 0.42;
          });
        }
      }

      if (t.life <= 0) {
        this.disposeObject3D(t.group);
        this.tornadoes.splice(i, 1);
      }
    }

    // Update falling Meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);
      m.mesh.rotation.x += dt * 3.2;
      m.mesh.rotation.y += dt * 2.4;
      if (Math.random() < 0.85) this.gore.spawnSmoke(m.pos, 1, 1.8, true);
      if (Math.random() < 0.85) this.gore.spawnSparks(m.pos, 2, 7, 0xf97316, 1.6);
      if (m.pos.y <= m.targetY + 0.8) {
        this.disposeObject3D(m.mesh);
        this.triggerExplosion(m.pos, 16.5, 130);
        this.meteors.splice(i, 1);
      }
    }

    // Update Black Hole vortices
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.life -= dt;
      bh.spin += dt * 9.0;
      bh.group.rotation.y = bh.spin;
      for (let di = 0; di < this.dolls.length; di++) {
        const d = this.dolls[di];
        const dx = bh.pos.x - d.chest.pos.x;
        const dy = bh.pos.y - d.chest.pos.y;
        const dz = bh.pos.z - d.chest.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 16 && dist > 0.25) {
          d.ragdollTimer = 2.0;
          if (!d.isKO) d.setExpression('shock');
          const pull = (1 - dist / 16) * 0.24;
          d.nodes.forEach((n) => {
            n.prev.x -= (dx / dist) * pull;
            n.prev.y -= (dy / dist) * pull;
            n.prev.z -= (dz / dist) * pull;
          });
        }
      }
      if (bh.life <= 0) {
        this.triggerExplosion(bh.pos, 10, 82);
        this.disposeObject3D(bh.group);
        this.blackHoles.splice(i, 1);
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      polls++;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED && polls < 60) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const minFrameMs = this.targetFps === 30 ? 31.0 : this.targetFps === 60 ? 14.0 : 0;
    if (!this.isSoftwareGl && minFrameMs > 0 && now - this.lastTime < minFrameMs) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.clockTime += rawDt;

    if (this.statsDirty) {
      this.statsFlushTimer += rawDt;
      if (this.statsFlushTimer >= 0.1) {
        this.statsFlushTimer = 0;
        this.statsDirty = false;
        this.stats.dolls = this.dolls.length;
        this.onStats({ ...this.stats });
      }
    }

    const physicsPaused = this.hitstopTimer > 0;
    if (physicsPaused) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
    } else {
      const dt = this.slowMo ? rawDt * 0.25 : rawDt;

      // Decay dynamic muzzle flash light smoothly
      if (this.muzzleLight.intensity > 0.04) {
        this.muzzleLight.intensity *= Math.pow(0.0005, rawDt);
      } else {
        this.muzzleLight.intensity = 0;
      }

      // Stationary touch-hold enables continuous fire on automatic weapons
      if (
        this.lookPointerId !== null &&
        !this.touchHasDragged &&
        this.touchPendingFire &&
        performance.now() - this.touchDownTime > 120 &&
        (this.activeTool === 'smg' ||
          this.activeTool === 'rifle' ||
          this.activeTool === 'minigun' ||
          this.activeTool === 'flamethrower' ||
          this.activeTool === 'chainsaw')
      ) {
        this.pointerDown = true;
      }

      if (this.pointerDown && !this.orbitMode) {
        if (this.activeTool === 'minigun') {
          this.performMinigunTick(dt);
        } else if (this.activeTool === 'smg') {
          this.performSmgTick(dt);
        } else if (this.activeTool === 'rifle') {
          this.performRifleTick(dt);
        } else if (this.activeTool === 'flamethrower') {
          this.performFlamethrowerTick(dt);
        } else if (this.activeTool === 'chainsaw') {
          this.performChainsawTick(dt);
        }
      }

      this.city.update(dt);
      this.updateProps(dt);

      for (let i = 0; i < this.dolls.length; i++) {
        const d = this.dolls[i];
        d.update(
          dt,
          this.city.colliders,
          this.city.groundHeightAt,
          this.gore,
          () => this.pickWaypoint(),
          d === this.grabbedDoll ? this.grabbedNode : null,
        );
      }

      this.resolveTrapAndDollCollisions();
      this.gore.update(dt, this.city.groundHeightAt);
    }

    if (this.viewMode === 'street') {
      this.updateStreetCamera(rawDt);
    } else {
      // Allow WASD / Arrow keys / virtual pad to pan cleanly around the map in Aerial mode too!
      let panZ = this.virtualMove.y;
      let panX = this.virtualMove.x;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) panZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) panZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) panX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) panX -= 1;
      if (panX !== 0 || panZ !== 0) {
        this.camera.getWorldDirection(_fwd);
        _fwd.y = 0;
        if (_fwd.lengthSq() > 0.001) _fwd.normalize();
        _right.crossVectors(_fwd, _upVec).normalize();
        const mag = Math.hypot(panX, panZ);
        const scalePan = mag > 1 ? 1 / mag : 1;
        _vecA.set(0, 0, 0).addScaledVector(_fwd, panZ * scalePan).addScaledVector(_right, panX * scalePan);
        const panSpeed = 14 * this.moveSpeedScale * rawDt;
        const prevX = this.controls.target.x;
        const prevZ = this.controls.target.z;
        const nextX = THREE.MathUtils.clamp(prevX + _vecA.x * panSpeed, -78, 78);
        const nextZ = THREE.MathUtils.clamp(prevZ + _vecA.z * panSpeed, -78, 78);
        this.controls.target.x = nextX;
        this.controls.target.z = nextZ;
        this.camera.position.x += nextX - prevX;
        this.camera.position.z += nextZ - prevZ;
      }
      this.controls.update();
    }

    if (this.grabbedNode) {
      const posAttr = this.grabLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      _vecA.set(0.35, -0.3, -1.0).applyQuaternion(this.camera.quaternion).add(this.camera.position);
      posAttr.setXYZ(0, _vecA.x, _vecA.y, _vecA.z);
      posAttr.setXYZ(1, this.grabbedNode.pos.x, this.grabbedNode.pos.y, this.grabbedNode.pos.z);
      posAttr.needsUpdate = true;
      this.grabSphere.position.copy(this.grabbedNode.pos);
    }

    if (this.shakeIntensity > 0.005) {
      this.shakeOffset.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
      );
      this.camera.position.add(this.shakeOffset);
      this.renderer.render(this.scene, this.camera);
      this.camera.position.sub(this.shakeOffset);
      this.shakeIntensity *= Math.pow(0.015, rawDt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.bombs.forEach((b) => this.disposeObject3D(b.mesh));
    this.anvils.forEach((a) => this.disposeObject3D(a.mesh));
    this.barrels.forEach((b) => this.disposeObject3D(b.mesh));
    this.rockets.forEach((r) => this.disposeObject3D(r.mesh));
    this.tornadoes.forEach((t) => this.disposeObject3D(t.group));
    this.meteors.forEach((m) => this.disposeObject3D(m.mesh));
    this.blackHoles.forEach((bh) => this.disposeObject3D(bh.group));
    this.dolls.forEach((d) => d.dispose(this.scene));
    this.gore.dispose();
    this.city.dispose();
    this.barrelTex.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
