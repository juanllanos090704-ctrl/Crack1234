import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { AABB } from './city';
import { GoreSystem } from './gore';
import {
  createFaceTexture,
  createTorsoShirtTexture,
  getDenimPantTexture,
  getSneakerTexture,
} from './textures';
import {
  BodyPartId,
  CHARACTER_PRESETS,
  CharacterPreset,
  CharacterPresetId,
  FaceExpression,
} from './types';

export interface VerletNode {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  radius: number;
  mass: number;
}

export interface LimbLink {
  a: VerletNode;
  b: VerletNode;
  length: number;
  active: boolean;
  partId: BodyPartId;
}

export interface BodyPartVisual {
  id: BodyPartId;
  mesh: THREE.Group;
  stumpMesh: THREE.Group;
  hitMesh: THREE.Mesh;
  topNode: VerletNode;
  bottomNode: VerletNode;
  attached: boolean;
  bleedTimer: number;
  bleedRemaining: number;
  bloodTint: number;
  baseColor: number;
  mainMat: THREE.MeshStandardMaterial;
}

const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _colA = new THREE.Color();
const _colB = new THREE.Color();
const LIMB_IDS: readonly BodyPartId[] = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

let nextDollId = 1;
let sharedContactShadowTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.46)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.24)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.06)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  sharedContactShadowTex = new THREE.CanvasTexture(c);
  return sharedContactShadowTex;
}

export class Ragdoll {
  public readonly id: number;
  public readonly preset: CharacterPreset;
  public readonly group: THREE.Group;
  public readonly nodes: VerletNode[] = [];
  public readonly links: LimbLink[] = [];
  public readonly parts: Map<BodyPartId, BodyPartVisual> = new Map();
  public readonly hitMeshes: THREE.Mesh[] = [];

  public hips: VerletNode;
  public chest: VerletNode;
  public head: VerletNode;
  public lShoulder: VerletNode;
  public rShoulder: VerletNode;
  public lHand: VerletNode;
  public rHand: VerletNode;
  public lFoot: VerletNode;
  public rFoot: VerletNode;

  public hp = 100;
  public isKO = false;
  public ragdollTimer = 0;
  public panicTimer = 0;
  public hurtTimer = 0;
  public expression: FaceExpression = 'neutral';
  public walkTarget = new THREE.Vector3();
  public walkSpeed = 1.25 + Math.random() * 0.48;
  public idleTimer = Math.random() * 1.8;
  public greetTimer = 0;
  public greetCooldown = 0;
  public nervousTimer = 0;
  public lookTarget: THREE.Vector3 | null = null;
  public walkCycle = Math.random() * Math.PI * 2;
  public facingAngle = Math.random() * Math.PI * 2;

  private faceTextures: Record<FaceExpression, THREE.CanvasTexture>;
  private faceMat: THREE.MeshStandardMaterial;
  private shirtTex: THREE.CanvasTexture;
  private disposables: { dispose: () => void }[] = [];
  private torsoStumps: Partial<Record<BodyPartId, THREE.Group>> = {};
  private stumpMeatMat: THREE.MeshStandardMaterial;
  private bloodColorOverride: number | null = null;
  private skinMatRef!: THREE.MeshStandardMaterial;
  private torsoMatRef!: THREE.MeshStandardMaterial;
  public freezeTimer = 0;
  private isInfected = false;
  private contactShadow: THREE.Mesh;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private lastGroundFn: ((x: number, z: number, prevY: number) => number) | null = null;
  private cachedFloorY: number | null = null;

  constructor(
    scene: THREE.Scene,
    presetId: CharacterPresetId,
    spawnPos: THREE.Vector3,
    waypoint: THREE.Vector3,
  ) {
    this.id = nextDollId++;
    this.preset = CHARACTER_PRESETS[presetId];
    this.group = new THREE.Group();
    this.walkTarget.copy(waypoint);

    const makeNode = (ox: number, oy: number, oz: number, radius: number, mass: number): VerletNode => {
      const n: VerletNode = {
        pos: new THREE.Vector3(spawnPos.x + ox, spawnPos.y + oy, spawnPos.z + oz),
        prev: new THREE.Vector3(spawnPos.x + ox, spawnPos.y + oy, spawnPos.z + oz),
        radius,
        mass,
      };
      this.nodes.push(n);
      return n;
    };

    // Taller (~3.7m) athletic humanoid articulated proportions (feet sit flush at y = 0.0)
    this.hips = makeNode(0, 1.82, 0, 0.3, 2.5);
    this.chest = makeNode(0, 2.84, 0, 0.36, 2.9);
    this.head = makeNode(0, 3.29, 0, 0.32, 1.45);

    this.lShoulder = makeNode(-0.62, 2.96, 0, 0.2, 0.9);
    this.rShoulder = makeNode(0.62, 2.96, 0, 0.2, 0.9);
    this.lHand = makeNode(-0.68, 1.82, 0, 0.17, 0.72);
    this.rHand = makeNode(0.68, 1.82, 0, 0.17, 0.72);

    this.lFoot = makeNode(-0.23, 0.18, 0, 0.19, 1.15);
    this.rFoot = makeNode(0.23, 0.18, 0, 0.19, 1.15);

    const addLink = (a: VerletNode, b: VerletNode, partId: BodyPartId) => {
      this.links.push({
        a,
        b,
        length: a.pos.distanceTo(b.pos),
        active: true,
        partId,
      });
    };

    addLink(this.hips, this.chest, 'torso');
    addLink(this.chest, this.head, 'head');
    addLink(this.chest, this.lShoulder, 'leftArm');
    addLink(this.lShoulder, this.lHand, 'leftArm');
    addLink(this.chest, this.rShoulder, 'rightArm');
    addLink(this.rShoulder, this.rHand, 'rightArm');
    addLink(this.hips, this.lFoot, 'leftLeg');
    addLink(this.hips, this.rFoot, 'rightLeg');

    this.faceTextures = {
      neutral: createFaceTexture(presetId, 'neutral', this.preset.skin),
      shock: createFaceTexture(presetId, 'shock', this.preset.skin),
      hurt: createFaceTexture(presetId, 'hurt', this.preset.skin),
      ko: createFaceTexture(presetId, 'ko', this.preset.skin),
    };
    Object.values(this.faceTextures).forEach((t) => this.disposables.push(t));
    this.shirtTex = createTorsoShirtTexture(this.preset.torso, this.preset.accent, presetId);
    this.disposables.push(this.shirtTex);

    const pantMap = getDenimPantTexture(this.preset.legs);
    const sneakerMap = getSneakerTexture();

    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.faceTextures.neutral,
      roughness: 0.46,
      metalness: 0.02,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: this.preset.skin,
      roughness: 0.5,
      metalness: 0.02,
    });
    const torsoMat = new THREE.MeshStandardMaterial({
      map: this.shirtTex,
      roughness: 0.78,
      metalness: 0.03,
    });
    const armMat = new THREE.MeshStandardMaterial({
      color: this.preset.skin,
      roughness: 0.5,
      metalness: 0.02,
    });
    const armMatR = armMat.clone();
    const legMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pantMap,
      roughness: 0.84,
      metalness: 0.02,
    });
    const legMatR = legMat.clone();
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sneakerMap,
      roughness: 0.62,
      metalness: 0.08,
    });
    const stumpMeatMat = new THREE.MeshStandardMaterial({
      color: this.preset.bloodColor,
      roughness: 0.14,
      metalness: 0.12,
    });
    this.stumpMeatMat = stumpMeatMat;
    this.skinMatRef = skinMat;
    this.torsoMatRef = torsoMat;
    const boneMat = new THREE.MeshStandardMaterial({
      color: this.preset.boneColor,
      roughness: 0.52,
    });
    this.disposables.push(
      this.faceMat,
      skinMat,
      torsoMat,
      armMat,
      armMatR,
      legMat,
      legMatR,
      shoeMat,
      stumpMeatMat,
      boneMat,
    );

    // Soft grounded contact shadow beneath every human
    const csGeo = new THREE.PlaneGeometry(1.9, 1.9);
    csGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.contactShadow = new THREE.Mesh(csGeo, this.contactShadowMat);
    this.contactShadow.position.set(spawnPos.x, spawnPos.y + 0.024, spawnPos.z);
    this.group.add(this.contactShadow);
    this.disposables.push(csGeo, this.contactShadowMat);

    // Visceral wet flesh stump + protruding anatomical femur bone (flared condyle head + marrow ring)
    const buildGoreSocket = (scale = 1): THREE.Group => {
      const g = new THREE.Group();
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185 * scale, 0.21 * scale, 0.1 * scale, 12),
        stumpMeatMat,
      );
      g.add(cap);
      const bone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056 * scale, 0.068 * scale, 0.34 * scale, 10),
        boneMat,
      );
      bone.position.y = 0.16 * scale;
      g.add(bone);
      const condyleL = new THREE.Mesh(
        new THREE.SphereGeometry(0.058 * scale, 8, 6),
        boneMat,
      );
      condyleL.position.set(-0.042 * scale, 0.32 * scale, 0);
      g.add(condyleL);
      const condyleR = new THREE.Mesh(
        new THREE.SphereGeometry(0.058 * scale, 8, 6),
        boneMat,
      );
      condyleR.position.set(0.042 * scale, 0.32 * scale, 0);
      g.add(condyleR);
      const marrowRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032 * scale, 0.032 * scale, 0.03 * scale, 8),
        stumpMeatMat,
      );
      marrowRing.position.y = 0.33 * scale;
      g.add(marrowRing);
      g.visible = false;
      this.disposables.push(cap.geometry, bone.geometry, condyleL.geometry, condyleR.geometry, marrowRing.geometry);
      return g;
    };

    // 1. ATHLETIC HUMANOID V-TAPERED TORSO (upper chest + tapered waist + belt + pelvis + neck)
    const torsoGroup = new THREE.Group();
    const torsoGeo = new RoundedBoxGeometry(1.06, 0.68, 0.52, 2, 0.08);
    const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
    torsoMesh.position.y = 0.2;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoGroup.add(torsoMesh);

    const waistGeo = new RoundedBoxGeometry(0.84, 0.56, 0.44, 2, 0.065);
    const waist = new THREE.Mesh(waistGeo, torsoMat);
    waist.position.y = -0.18;
    waist.castShadow = true;
    waist.receiveShadow = true;
    torsoGroup.add(waist);

    const beltGeo = new RoundedBoxGeometry(0.89, 0.1, 0.47, 1, 0.022);
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.42, metalness: 0.25 });
    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.position.y = -0.44;
    belt.castShadow = true;
    belt.receiveShadow = true;
    torsoGroup.add(belt);

    const buckleGeo = new RoundedBoxGeometry(0.17, 0.12, 0.055, 1, 0.014);
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
    const buckle = new THREE.Mesh(buckleGeo, buckleMat);
    buckle.position.set(0, -0.44, 0.245);
    torsoGroup.add(buckle);

    const hipTrimGeo = new RoundedBoxGeometry(0.88, 0.24, 0.46, 1, 0.055);
    const hipTrim = new THREE.Mesh(hipTrimGeo, legMat);
    hipTrim.position.y = -0.52;
    hipTrim.castShadow = true;
    hipTrim.receiveShadow = true;
    torsoGroup.add(hipTrim);

    const neckGeo = new THREE.CylinderGeometry(0.15, 0.165, 0.24, 12);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.y = 0.62;
    neck.castShadow = true;
    torsoGroup.add(neck);

    this.disposables.push(torsoGeo, waistGeo, beltGeo, beltMat, buckleGeo, buckleMat, hipTrimGeo, neckGeo);

    // Gore sockets on torso (hidden until dismembered)
    const neckSocket = buildGoreSocket(0.88);
    neckSocket.position.set(0, 0.58, 0);
    torsoGroup.add(neckSocket);
    this.torsoStumps.head = neckSocket;

    const lArmSocket = buildGoreSocket(0.88);
    lArmSocket.rotation.z = Math.PI / 2;
    lArmSocket.position.set(-0.54, 0.34, 0);
    torsoGroup.add(lArmSocket);
    this.torsoStumps.leftArm = lArmSocket;

    const rArmSocket = buildGoreSocket(0.88);
    rArmSocket.rotation.z = -Math.PI / 2;
    rArmSocket.position.set(0.54, 0.34, 0);
    torsoGroup.add(rArmSocket);
    this.torsoStumps.rightArm = rArmSocket;

    const lLegSocket = buildGoreSocket(0.95);
    lLegSocket.rotation.z = Math.PI;
    lLegSocket.position.set(-0.22, -0.6, 0);
    torsoGroup.add(lLegSocket);
    this.torsoStumps.leftLeg = lLegSocket;

    const rLegSocket = buildGoreSocket(0.95);
    rLegSocket.rotation.z = Math.PI;
    rLegSocket.position.set(0.22, -0.6, 0);
    torsoGroup.add(rLegSocket);
    this.torsoStumps.rightLeg = rLegSocket;

    torsoMesh.userData = { ragdollId: this.id, partId: 'torso' as BodyPartId };
    this.hitMeshes.push(torsoMesh);
    this.group.add(torsoGroup);
    this.parts.set('torso', {
      id: 'torso',
      mesh: torsoGroup,
      stumpMesh: neckSocket,
      hitMesh: torsoMesh,
      topNode: this.chest,
      bottomNode: this.hips,
      attached: true,
      bleedTimer: 0,
      bleedRemaining: 0,
      bloodTint: 0,
      baseColor: 0xffffff,
      mainMat: torsoMat,
    });

    // 2. OVAL HUMANOID HEAD (sculpted jawline Lathe profile + subtle ears + hair/cap)
    const headGroup = new THREE.Group();
    const headProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.325),
      new THREE.Vector2(0.145, -0.315),
      new THREE.Vector2(0.225, -0.265),
      new THREE.Vector2(0.275, -0.17),
      new THREE.Vector2(0.296, 0.0),
      new THREE.Vector2(0.292, 0.16),
      new THREE.Vector2(0.258, 0.265),
      new THREE.Vector2(0.175, 0.315),
      new THREE.Vector2(0.001, 0.325),
    ];
    const headGeo = new THREE.LatheGeometry(headProfile, 20);
    const headMesh = new THREE.Mesh(headGeo, this.faceMat);
    // Align center of texture (u = 0.5) to face straight forward (+Z)
    headMesh.rotation.y = Math.PI;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headGroup.add(headMesh);
    this.disposables.push(headGeo);

    // Subtle humanoid ears flanking the head
    const earGeo = new THREE.SphereGeometry(0.072, 8, 6);
    earGeo.scale(0.55, 1.15, 0.78);
    const earL = new THREE.Mesh(earGeo, skinMat);
    earL.position.set(-0.288, -0.02, -0.02);
    const earR = new THREE.Mesh(earGeo, skinMat);
    earR.position.set(0.288, -0.02, -0.02);
    headGroup.add(earL, earR);
    this.disposables.push(earGeo);

    if (this.preset.hairType === 'cap') {
      const capMat = new THREE.MeshStandardMaterial({
        color: 0x1f2937,
        roughness: 0.78,
      });
      const dome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.302, 0.312, 0.21, 16),
        capMat,
      );
      dome.position.set(0, 0.23, 0);
      dome.castShadow = true;
      dome.receiveShadow = true;
      headGroup.add(dome);
      const capTop = new THREE.Mesh(
        new THREE.SphereGeometry(0.302, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.45),
        capMat,
      );
      capTop.position.set(0, 0.3, 0);
      capTop.scale.set(1, 0.42, 1);
      capTop.castShadow = true;
      headGroup.add(capTop);
      const visor = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.045, 0.32, 1, 0.015), capMat);
      visor.position.set(0, 0.145, 0.28);
      visor.rotation.x = 0.08;
      visor.castShadow = true;
      headGroup.add(visor);
      this.disposables.push(capMat, dome.geometry, capTop.geometry, visor.geometry);
    } else {
      const hairColor =
        this.preset.hairType === 'blonde_short'
          ? 0x8b6b43
          : this.preset.hairType === 'brown_wave'
            ? 0x4b2f1d
            : this.preset.hairType === 'black_crop'
              ? 0x171412
              : 0x2a2019;
      const hairMat = new THREE.MeshStandardMaterial({
        color: hairColor,
        roughness: 0.76,
      });
      const topHair = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.26, 0.64, 2, 0.1), hairMat);
      topHair.position.set(0, 0.26, -0.02);
      topHair.castShadow = true;
      topHair.receiveShadow = true;
      headGroup.add(topHair);
      const backHair = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.34, 0.24, 2, 0.08), hairMat);
      backHair.position.set(0, 0.1, -0.22);
      backHair.castShadow = true;
      headGroup.add(backHair);
      const bangHair = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.13, 0.17, 1, 0.055), hairMat);
      bangHair.position.set(0.03, 0.21, 0.245);
      bangHair.rotation.z = -0.08;
      bangHair.castShadow = true;
      headGroup.add(bangHair);
      this.disposables.push(hairMat, topHair.geometry, backHair.geometry, bangHair.geometry);
    }

    const headStump = buildGoreSocket(0.78);
    headStump.rotation.z = Math.PI;
    headStump.position.y = -0.32;
    headGroup.add(headStump);

    headMesh.userData = { ragdollId: this.id, partId: 'head' as BodyPartId };
    this.hitMeshes.push(headMesh);
    this.group.add(headGroup);
    this.parts.set('head', {
      id: 'head',
      mesh: headGroup,
      stumpMesh: headStump,
      hitMesh: headMesh,
      topNode: this.head,
      bottomNode: this.chest,
      attached: true,
      bleedTimer: 0,
      bleedRemaining: 0,
      bloodTint: 0,
      baseColor: this.preset.skin,
      mainMat: skinMat,
    });

    // 3. TAPERED HUMANOID ARMS (rounded shoulder sleeve + tapered arm + sculpted hand)
    const createArm = (
      partId: BodyPartId,
      top: VerletNode,
      bottom: VerletNode,
      mat: THREE.MeshStandardMaterial,
    ) => {
      const ag = new THREE.Group();
      const armGeo = new THREE.CylinderGeometry(0.168, 0.128, 0.98, 12);
      const mesh = new THREE.Mesh(armGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      ag.add(mesh);

      const sleeveGeo = new RoundedBoxGeometry(0.41, 0.44, 0.42, 1, 0.085);
      const sleeveMat = new THREE.MeshStandardMaterial({
        color: this.preset.torso,
        roughness: 0.78,
      });
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
      sleeve.position.y = 0.34;
      sleeve.castShadow = true;
      sleeve.receiveShadow = true;
      ag.add(sleeve);

      const handGeo = new RoundedBoxGeometry(0.22, 0.24, 0.19, 1, 0.058);
      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.5;
      hand.castShadow = true;
      ag.add(hand);

      const stump = buildGoreSocket(0.75);
      stump.position.y = 0.52;
      ag.add(stump);

      this.disposables.push(armGeo, sleeveGeo, sleeveMat, handGeo);
      mesh.userData = { ragdollId: this.id, partId };
      this.hitMeshes.push(mesh);
      this.group.add(ag);
      this.parts.set(partId, {
        id: partId,
        mesh: ag,
        stumpMesh: stump,
        hitMesh: mesh,
        topNode: top,
        bottomNode: bottom,
        attached: true,
        bleedTimer: 0,
        bleedRemaining: 0,
        bloodTint: 0,
        baseColor: this.preset.skin,
        mainMat: mat,
      });
    };

    // 4. TAPERED HUMANOID LEGS (thigh + calf + grounded sneaker & sole flush at y = 0.0)
    const createLeg = (
      partId: BodyPartId,
      top: VerletNode,
      bottom: VerletNode,
      mat: THREE.MeshStandardMaterial,
    ) => {
      const lg = new THREE.Group();
      const legGeo = new RoundedBoxGeometry(0.39, 0.88, 0.4, 2, 0.07);
      const mesh = new THREE.Mesh(legGeo, mat);
      mesh.position.y = 0.36;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      lg.add(mesh);

      const calfGeo = new RoundedBoxGeometry(0.34, 0.78, 0.36, 1, 0.058);
      const calf = new THREE.Mesh(calfGeo, mat);
      calf.position.y = -0.36;
      calf.castShadow = true;
      calf.receiveShadow = true;
      lg.add(calf);

      const shoeGeo = new RoundedBoxGeometry(0.36, 0.2, 0.56, 1, 0.048);
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, -0.83, 0.08);
      shoe.castShadow = true;
      shoe.receiveShadow = true;
      lg.add(shoe);

      const soleGeo = new RoundedBoxGeometry(0.38, 0.07, 0.58, 1, 0.015);
      const soleMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.72 });
      const sole = new THREE.Mesh(soleGeo, soleMat);
      sole.position.set(0, -0.965, 0.08);
      lg.add(sole);

      const stump = buildGoreSocket(0.84);
      stump.position.y = 0.76;
      lg.add(stump);

      this.disposables.push(legGeo, calfGeo, shoeGeo, soleGeo, soleMat);
      mesh.userData = { ragdollId: this.id, partId };
      this.hitMeshes.push(mesh);
      this.group.add(lg);
      this.parts.set(partId, {
        id: partId,
        mesh: lg,
        stumpMesh: stump,
        hitMesh: mesh,
        topNode: top,
        bottomNode: bottom,
        attached: true,
        bleedTimer: 0,
        bleedRemaining: 0,
        bloodTint: 0,
        baseColor: 0xffffff,
        mainMat: mat,
      });
    };

    createArm('leftArm', this.lShoulder, this.lHand, armMat);
    createArm('rightArm', this.rShoulder, this.rHand, armMatR);
    createLeg('leftLeg', this.hips, this.lFoot, legMat);
    createLeg('rightLeg', this.hips, this.rFoot, legMatR);

    scene.add(this.group);
    this.syncMeshes();
  }

  public setExpression(expr: FaceExpression) {
    if (this.expression === expr) return;
    this.expression = expr;
    this.faceMat.map = this.faceTextures[expr];
    this.faceMat.needsUpdate = true;
  }

  public triggerPanic(duration: number, awayFrom?: THREE.Vector3) {
    if (this.isKO || this.ragdollTimer > 0) return;
    this.panicTimer = Math.max(this.panicTimer, duration);
    this.greetTimer = 0;
    this.nervousTimer = 0;
    if (awayFrom) {
      this.lookTarget = awayFrom;
      _tmpA.subVectors(this.hips.pos, awayFrom);
      _tmpA.y = 0;
      if (_tmpA.lengthSq() > 0.01) {
        _tmpA.normalize();
        const jitter = (Math.random() - 0.5) * 0.55;
        const cos = Math.cos(jitter);
        const sin = Math.sin(jitter);
        const rx = _tmpA.x * cos - _tmpA.z * sin;
        const rz = _tmpA.x * sin + _tmpA.z * cos;
        const dist = 14 + Math.random() * 10;
        this.walkTarget.set(
          THREE.MathUtils.clamp(this.hips.pos.x + rx * dist, -78, 78),
          this.hips.pos.y,
          THREE.MathUtils.clamp(this.hips.pos.z + rz * dist, -78, 78),
        );
      }
    }
    if (this.hurtTimer <= 0) {
      this.setExpression('shock');
    }
  }

  public applyDamage(
    partId: BodyPartId,
    amount: number,
    impulse: THREE.Vector3,
    gore: GoreSystem,
    onKO: () => void,
    onDismember: () => void,
    allowDismember = true,
  ): boolean {
    const part = this.parts.get(partId);
    if (!part) return false;

    const wasKO = this.isKO;
    this.hp = Math.max(0, this.hp - amount);
    this.ragdollTimer = Math.max(this.ragdollTimer, 2.2 + amount * 0.05);
    this.hurtTimer = Math.max(this.hurtTimer, 1.3);

    const scale = 0.022;
    part.topNode.prev.addScaledVector(impulse, -scale);
    part.bottomNode.prev.addScaledVector(impulse, -scale * 0.85);
    this.chest.prev.addScaledVector(impulse, -scale * 0.25);

    part.bloodTint = Math.min(0.85, part.bloodTint + amount * 0.014);
    if (partId !== 'torso' && partId !== 'head') {
      _colA.setHex(part.baseColor);
      _colB.setHex(this.getBloodColor());
      _colA.lerp(_colB, part.bloodTint * 0.72);
      part.mainMat.color.copy(_colA);
    }

    if (this.hp <= 0) {
      this.isKO = true;
      this.setExpression('ko');
      if (!wasKO) onKO();
    } else {
      this.setExpression('hurt');
    }

    let severed = false;
    if (allowDismember && partId !== 'torso' && part.attached) {
      const threshold = partId === 'head' ? 42 : 24;
      if (amount >= threshold || (this.isKO && Math.random() < 0.45 && amount >= 18)) {
        this.severPart(partId, impulse, gore);
        severed = true;
        onDismember();
      }
    }

    return severed;
  }

  public severPart(partId: BodyPartId, impulse: THREE.Vector3, gore: GoreSystem) {
    const part = this.parts.get(partId);
    if (!part || !part.attached || partId === 'torso') return;
    part.attached = false;

    for (let i = 0; i < this.links.length; i++) {
      const l = this.links[i];
      if (l.partId === partId) l.active = false;
    }

    part.stumpMesh.visible = true;
    const torsoStump = this.torsoStumps[partId];
    if (torsoStump) torsoStump.visible = true;

    part.bleedRemaining = partId === 'head' ? 6.5 : 4.5;
    part.bleedTimer = 0.02;

    _tmpA.copy(part.topNode.pos);
    const kick = _tmpB.copy(impulse);
    if (kick.lengthSq() < 1) kick.set(Math.random() - 0.5, 1, Math.random() - 0.5);
    kick.normalize();
    part.topNode.prev.addScaledVector(kick, -0.35);
    part.topNode.prev.y -= 0.14;
    part.bottomNode.prev.addScaledVector(kick, -0.18);

    const bc = this.getBloodColor();
    gore.spawnBloodBurst(_tmpA, kick, 26, 9.5, bc);
    gore.spawnGoreChunks(_tmpA, kick, 5, 7.5, bc, this.preset.boneColor);

    if (partId === 'head' || partId === 'leftLeg' || partId === 'rightLeg') {
      this.hp = 0;
      this.isKO = true;
      this.setExpression('ko');
    }
  }

  public getBloodColor(): number {
    return this.bloodColorOverride ?? this.preset.bloodColor;
  }

  public setBloodColorOverride(color: number | null) {
    this.bloodColorOverride = color;
    const bc = this.getBloodColor();
    this.stumpMeatMat.color.setHex(bc);
    this.parts.forEach((part, pid) => {
      if (pid !== 'torso' && pid !== 'head' && part.bloodTint > 0.01) {
        _colA.setHex(part.baseColor);
        _colB.setHex(bc);
        _colA.lerp(_colB, part.bloodTint * 0.72);
        part.mainMat.color.copy(_colA);
      }
    });
  }

  public freeze(duration: number) {
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.skinMatRef.emissive.setHex(0x38bdf8);
    this.skinMatRef.emissiveIntensity = 0.45;
    this.torsoMatRef.emissive.setHex(0x0284c7);
    this.torsoMatRef.emissiveIntensity = 0.5;
    this.parts.forEach((p) => {
      p.mainMat.emissive.setHex(0x38bdf8);
      p.mainMat.emissiveIntensity = 0.42;
    });
    if (!this.isKO) this.setExpression('shock');
  }

  public infect() {
    if (this.isInfected) return;
    this.isInfected = true;
    this.skinMatRef.color.setHex(0x6ea85c);
    this.faceMat.color.setHex(0x88b878);
    this.parts.forEach((p, pid) => {
      if (pid === 'leftArm' || pid === 'rightArm') {
        p.baseColor = 0x6ea85c;
        p.mainMat.color.setHex(0x6ea85c);
      }
    });
    if (!this.isKO) this.setExpression('hurt');
  }

  public getNearestNode(worldPos: THREE.Vector3): { node: VerletNode; partId: BodyPartId; dist: number } {
    let bestNode = this.chest;
    let bestPart: BodyPartId = 'torso';
    let bestDistSq = this.chest.pos.distanceToSquared(worldPos);
    const check = (n: VerletNode, pid: BodyPartId) => {
      const d = n.pos.distanceToSquared(worldPos);
      if (d < bestDistSq) {
        bestDistSq = d;
        bestNode = n;
        bestPart = pid;
      }
    };
    check(this.hips, 'torso');
    check(this.head, 'head');
    check(this.lHand, 'leftArm');
    check(this.lShoulder, 'leftArm');
    check(this.rHand, 'rightArm');
    check(this.rShoulder, 'rightArm');
    check(this.lFoot, 'leftLeg');
    check(this.rFoot, 'rightLeg');
    return { node: bestNode, partId: bestPart, dist: Math.sqrt(bestDistSq) };
  }

  public update(
    dt: number,
    colliders: AABB[],
    groundHeightAt: (x: number, z: number, prevY: number) => number,
    gore: GoreSystem,
    pickNewWaypoint: () => THREE.Vector3,
    grabbedNode: VerletNode | null,
  ) {
    const dtSq = dt * dt;
    const gravY = -28;
    const damping = 0.985;

    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
      if (this.freezeTimer <= 0) {
        this.skinMatRef.emissiveIntensity = 0;
        this.torsoMatRef.emissiveIntensity = 0;
        this.parts.forEach((p) => {
          p.mainMat.emissiveIntensity = 0;
        });
      }
      this.syncMeshes();
      return;
    }

    if (this.hurtTimer > 0) {
      this.hurtTimer -= dt;
      if (this.hurtTimer <= 0 && !this.isKO) {
        this.setExpression(this.panicTimer > 0 ? 'shock' : 'neutral');
      }
    }
    if (this.panicTimer > 0) {
      this.panicTimer -= dt;
      if (this.panicTimer <= 0 && !this.isKO && this.hurtTimer <= 0 && this.nervousTimer <= 0) {
        this.setExpression('neutral');
      }
    }
    if (this.nervousTimer > 0) {
      this.nervousTimer -= dt;
      if (this.nervousTimer <= 0 && !this.isKO && this.hurtTimer <= 0 && this.panicTimer <= 0) {
        this.setExpression('neutral');
      }
    }
    if (this.greetTimer > 0) this.greetTimer -= dt;
    if (this.greetCooldown > 0) this.greetCooldown -= dt;
    if (this.ragdollTimer > 0 && !this.isKO) {
      this.ragdollTimer -= dt;
    }

    const headAttached = this.parts.get('head')?.attached ?? false;
    const bothLegsAttached =
      (this.parts.get('leftLeg')?.attached ?? false) &&
      (this.parts.get('rightLeg')?.attached ?? false);
    const canStand = !this.isKO && this.ragdollTimer <= 0 && headAttached && bothLegsAttached && !grabbedNode;

    this.cachedFloorY = null;
    if (canStand) {
      const floorY = groundHeightAt(this.hips.pos.x, this.hips.pos.z, this.hips.pos.y);
      this.cachedFloorY = floorY;

      let isWalking = false;
      if (this.greetTimer > 0 && this.panicTimer <= 0 && this.lookTarget) {
        const dx = this.lookTarget.x - this.hips.pos.x;
        const dz = this.lookTarget.z - this.hips.pos.z;
        const targetAngle = Math.atan2(dx, dz);
        let diff = targetAngle - this.facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingAngle += diff * Math.min(1, dt * 5);
      } else if (this.nervousTimer > 0 && this.panicTimer <= 0 && this.lookTarget) {
        const dx = this.lookTarget.x - this.hips.pos.x;
        const dz = this.lookTarget.z - this.hips.pos.z;
        const dist = Math.hypot(dx, dz) || 1;
        const targetAngle = Math.atan2(dx, dz);
        let diff = targetAngle - this.facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingAngle += diff * Math.min(1, dt * 5);
        if (dist < 4.0) {
          this.hips.pos.x -= (dx / dist) * 0.65 * dt;
          this.hips.pos.z -= (dz / dist) * 0.65 * dt;
          isWalking = true;
        }
      } else if (this.panicTimer <= 0 && this.idleTimer > 0) {
        this.idleTimer -= dt;
      } else {
        _tmpA.subVectors(this.walkTarget, this.hips.pos);
        _tmpA.y = 0;
        const dist = _tmpA.length();
        if (dist < 0.9) {
          if (this.panicTimer > 0 && this.lookTarget) {
            _tmpB.subVectors(this.hips.pos, this.lookTarget);
            _tmpB.y = 0;
            if (_tmpB.lengthSq() > 0.01) {
              _tmpB.normalize();
              this.walkTarget.set(
                THREE.MathUtils.clamp(this.hips.pos.x + _tmpB.x * 16 + (Math.random() - 0.5) * 6, -78, 78),
                this.hips.pos.y,
                THREE.MathUtils.clamp(this.hips.pos.z + _tmpB.z * 16 + (Math.random() - 0.5) * 6, -78, 78),
              );
            } else {
              this.walkTarget.copy(pickNewWaypoint());
            }
          } else {
            this.walkTarget.copy(pickNewWaypoint());
            this.idleTimer = 1.2 + Math.random() * 2.2;
          }
        } else {
          isWalking = true;
          _tmpA.multiplyScalar(1 / dist);
          // Realistic calm stroll (~1.3 m/s) vs urgent sprint (~4.8 m/s) when fleeing a threat
          const speed = this.panicTimer > 0 ? Math.min(5.2, this.walkSpeed * 2.9) : this.walkSpeed;
          const step = speed * dt;
          this.hips.pos.x += _tmpA.x * step;
          this.hips.pos.z += _tmpA.z * step;
          const targetAngle = Math.atan2(_tmpA.x, _tmpA.z);
          let diff = targetAngle - this.facingAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.facingAngle += diff * Math.min(1, dt * (this.panicTimer > 0 ? 10 : 5));
        }
      }

      // Feet firmly grounded on pavement surface (tall ~3.7m humanoid stance)
      const targetHipY = floorY + 1.82;
      const targetChestY = floorY + 2.84;
      const targetHeadY = floorY + 3.29;

      this.hips.pos.y += (targetHipY - this.hips.pos.y) * Math.min(1, dt * 11);
      this.chest.pos.y += (targetChestY - this.chest.pos.y) * Math.min(1, dt * 11);
      this.chest.pos.x += (this.hips.pos.x - this.chest.pos.x) * Math.min(1, dt * 8);
      this.chest.pos.z += (this.hips.pos.z - this.chest.pos.z) * Math.min(1, dt * 8);

      this.head.pos.y += (targetHeadY - this.head.pos.y) * Math.min(1, dt * 11);
      this.head.pos.x += (this.chest.pos.x - this.head.pos.x) * Math.min(1, dt * 8);
      this.head.pos.z += (this.chest.pos.z - this.head.pos.z) * Math.min(1, dt * 8);

      if (isWalking) {
        this.walkCycle += dt * (this.panicTimer > 0 ? 10.5 : 4.6);
      }
      const strideAmp = isWalking ? (this.panicTimer > 0 ? 0.56 : 0.29) : 0;
      const stride = Math.sin(this.walkCycle) * strideAmp;
      const liftAmp = isWalking ? (this.panicTimer > 0 ? 0.24 : 0.1) : 0;
      const liftL = Math.max(0, Math.cos(this.walkCycle)) * liftAmp;
      const liftR = Math.max(0, -Math.cos(this.walkCycle)) * liftAmp;

      const fx = Math.sin(this.facingAngle);
      const fz = Math.cos(this.facingAngle);
      const rx = Math.cos(this.facingAngle);
      const rz = -Math.sin(this.facingAngle);

      const tLFX = this.hips.pos.x - rx * 0.23 + fx * stride;
      const tLFZ = this.hips.pos.z - rz * 0.23 + fz * stride;
      const tRFX = this.hips.pos.x + rx * 0.23 - fx * stride;
      const tRFZ = this.hips.pos.z + rz * 0.23 - fz * stride;

      this.lFoot.pos.x += (tLFX - this.lFoot.pos.x) * Math.min(1, dt * 12);
      this.lFoot.pos.z += (tLFZ - this.lFoot.pos.z) * Math.min(1, dt * 12);
      this.lFoot.pos.y += (floorY + 0.18 + liftL - this.lFoot.pos.y) * Math.min(1, dt * 12);

      this.rFoot.pos.x += (tRFX - this.rFoot.pos.x) * Math.min(1, dt * 12);
      this.rFoot.pos.z += (tRFZ - this.rFoot.pos.z) * Math.min(1, dt * 12);
      this.rFoot.pos.y += (floorY + 0.18 + liftR - this.rFoot.pos.y) * Math.min(1, dt * 12);

      const lSX = this.chest.pos.x - rx * 0.62;
      const lSZ = this.chest.pos.z - rz * 0.62;
      const rSX = this.chest.pos.x + rx * 0.62;
      const rSZ = this.chest.pos.z + rz * 0.62;
      if (this.parts.get('leftArm')?.attached) {
        this.lShoulder.pos.x += (lSX - this.lShoulder.pos.x) * Math.min(1, dt * 12);
        this.lShoulder.pos.z += (lSZ - this.lShoulder.pos.z) * Math.min(1, dt * 12);
        this.lShoulder.pos.y += (this.chest.pos.y + 0.12 - this.lShoulder.pos.y) * Math.min(1, dt * 12);
        if (this.panicTimer > 0) {
          this.lHand.pos.x += (lSX - rx * 0.28 - this.lHand.pos.x) * Math.min(1, dt * 12);
          this.lHand.pos.z += (lSZ - rz * 0.28 - this.lHand.pos.z) * Math.min(1, dt * 12);
          this.lHand.pos.y += (this.chest.pos.y + 1.08 + Math.sin(this.walkCycle * 1.4) * 0.2 - this.lHand.pos.y) * Math.min(1, dt * 12);
        } else {
          this.lHand.pos.x += (lSX - fx * stride * 0.85 - this.lHand.pos.x) * Math.min(1, dt * 10);
          this.lHand.pos.z += (lSZ - fz * stride * 0.85 - this.lHand.pos.z) * Math.min(1, dt * 10);
          this.lHand.pos.y += (this.chest.pos.y - 1.02 - this.lHand.pos.y) * Math.min(1, dt * 10);
        }
      }
      if (this.parts.get('rightArm')?.attached) {
        this.rShoulder.pos.x += (rSX - this.rShoulder.pos.x) * Math.min(1, dt * 12);
        this.rShoulder.pos.z += (rSZ - this.rShoulder.pos.z) * Math.min(1, dt * 12);
        this.rShoulder.pos.y += (this.chest.pos.y + 0.12 - this.rShoulder.pos.y) * Math.min(1, dt * 12);
        if (this.panicTimer > 0) {
          this.rHand.pos.x += (rSX + rx * 0.28 - this.rHand.pos.x) * Math.min(1, dt * 12);
          this.rHand.pos.z += (rSZ + rz * 0.28 - this.rHand.pos.z) * Math.min(1, dt * 12);
          this.rHand.pos.y += (this.chest.pos.y + 1.08 - Math.sin(this.walkCycle * 1.4) * 0.2 - this.rHand.pos.y) * Math.min(1, dt * 12);
        } else if (this.greetTimer > 0) {
          // Friendly casual wave toward nearby citizen or player
          const wave = Math.sin(performance.now() * 0.009) * 0.2;
          this.rHand.pos.x += (rSX + rx * (0.3 + wave) + fx * 0.18 - this.rHand.pos.x) * Math.min(1, dt * 10);
          this.rHand.pos.z += (rSZ + rz * (0.3 + wave) + fz * 0.18 - this.rHand.pos.z) * Math.min(1, dt * 10);
          this.rHand.pos.y += (this.chest.pos.y + 0.96 - this.rHand.pos.y) * Math.min(1, dt * 10);
        } else if (this.nervousTimer > 0) {
          // Defensive hands-up posture when armed player approaches
          this.rHand.pos.x += (rSX + rx * 0.14 + fx * 0.42 - this.rHand.pos.x) * Math.min(1, dt * 10);
          this.rHand.pos.z += (rSZ + rz * 0.14 + fz * 0.42 - this.rHand.pos.z) * Math.min(1, dt * 10);
          this.rHand.pos.y += (this.chest.pos.y + 0.48 - this.rHand.pos.y) * Math.min(1, dt * 10);
        } else {
          this.rHand.pos.x += (rSX + fx * stride * 0.85 - this.rHand.pos.x) * Math.min(1, dt * 10);
          this.rHand.pos.z += (rSZ + fz * stride * 0.85 - this.rHand.pos.z) * Math.min(1, dt * 10);
          this.rHand.pos.y += (this.chest.pos.y - 1.02 - this.rHand.pos.y) * Math.min(1, dt * 10);
        }
      }
      // CRITICAL FIX: sync prev = pos on kinematic standing posture so Verlet never double-counts walking speed!
      for (let i = 0; i < this.nodes.length; i++) {
        this.nodes[i].prev.copy(this.nodes[i].pos);
      }
    }

    const maxSpeed = 0.88;
    const maxSpeedSq = maxSpeed * maxSpeed;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n === grabbedNode || canStand) {
        n.prev.copy(n.pos);
        continue;
      }
      let vx = (n.pos.x - n.prev.x) * damping;
      let vy = (n.pos.y - n.prev.y) * damping;
      let vz = (n.pos.z - n.prev.z) * damping;

      // Clamp runaway impulse velocities to prevent clipping/explosion glitches
      const vSq = vx * vx + vy * vy + vz * vz;
      if (vSq > maxSpeedSq) {
        const s = maxSpeed / Math.sqrt(vSq);
        vx *= s;
        vy *= s;
        vz *= s;
      }

      n.prev.copy(n.pos);
      n.pos.x += vx;
      n.pos.y += vy + gravY * dtSq;
      n.pos.z += vz;
    }

    const iterations = canStand ? 2 : 4;
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < this.links.length; i++) {
        const l = this.links[i];
        if (!l.active) continue;
        _tmpA.subVectors(l.b.pos, l.a.pos);
        const dist = _tmpA.length();
        if (dist < 0.0001) continue;
        const diff = (dist - l.length) / dist;
        const invMassA = l.a === grabbedNode ? 0 : 1 / l.a.mass;
        const invMassB = l.b === grabbedNode ? 0 : 1 / l.b.mass;
        const total = invMassA + invMassB;
        if (total === 0) continue;

        l.a.pos.addScaledVector(_tmpA, diff * (invMassA / total));
        l.b.pos.addScaledVector(_tmpA, -diff * (invMassB / total));
      }

      const checkColliders = iter === 0 || iter === iterations - 1;
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        const floorY = groundHeightAt(n.pos.x, n.pos.z, n.prev.y);
        if (n.pos.y < floorY + n.radius) {
          const vy = n.pos.y - n.prev.y;
          n.pos.y = floorY + n.radius;
          const vx = n.pos.x - n.prev.x;
          const vz = n.pos.z - n.prev.z;
          n.prev.x += vx * 0.24;
          n.prev.z += vz * 0.24;

          if (iter === 0 && vy < -0.28) {
            const bc = this.getBloodColor();
            gore.placeBloodDecal(n.pos.x, floorY, n.pos.z, 0.5 + Math.min(0.9, -vy * 1.4), bc);
            if (vy < -0.38) {
              gore.spawnBloodBurst(n.pos, _up, 4, 4.5, bc);
            }
          }
        }

        if (checkColliders) {
          for (let j = 0; j < colliders.length; j++) {
            const c = colliders[j];
            if (c.isRamp || c.maxY <= 0.35) continue;
            if (n.pos.y - n.radius < c.maxY && n.pos.y + n.radius > c.minY) {
              const pad = n.radius * 0.9;
              if (
                n.pos.x > c.minX - pad &&
                n.pos.x < c.maxX + pad &&
                n.pos.z > c.minZ - pad &&
                n.pos.z < c.maxZ + pad
              ) {
                if (n.prev.y >= c.maxY - 0.15) {
                  n.pos.y = c.maxY + n.radius;
                } else {
                  const dMinX = Math.abs(n.pos.x - (c.minX - pad));
                  const dMaxX = Math.abs(c.maxX + pad - n.pos.x);
                  const dMinZ = Math.abs(n.pos.z - (c.minZ - pad));
                  const dMaxZ = Math.abs(c.maxZ + pad - n.pos.z);
                  const m = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
                  if (m === dMinX) n.pos.x = c.minX - pad;
                  else if (m === dMaxX) n.pos.x = c.maxX + pad;
                  else if (m === dMinZ) n.pos.z = c.minZ - pad;
                  else n.pos.z = c.maxZ + pad;
                  if (canStand && iter === 0) this.walkTarget.copy(pickNewWaypoint());
                }
              }
            }
          }
        }

        if (n.pos.x < -84) n.pos.x = -84;
        if (n.pos.x > 84) n.pos.x = 84;
        if (n.pos.z < -84) n.pos.z = -84;
        if (n.pos.z > 84) n.pos.z = 84;
      }
    }

    this.parts.forEach((part, pid) => {
      if (part.bleedRemaining > 0) {
        part.bleedRemaining -= dt;
        part.bleedTimer -= dt;
        if (part.bleedTimer <= 0) {
          part.bleedTimer = 0.09 + Math.random() * 0.08;
          const stump = this.torsoStumps[pid];
          const bc = this.getBloodColor();
          if (stump) {
            stump.getWorldPosition(_tmpA);
            gore.spawnBloodBurst(_tmpA, null, 2, 4.2, bc);
          }
          gore.spawnBloodBurst(part.topNode.pos, null, 1, 2.5, bc);
        }
      }
    });

    this.lastGroundFn = groundHeightAt;
    this.syncMeshes();
  }

  public syncMeshes() {
    if (this.lastGroundFn) {
      const fx = this.hips.pos.x;
      const fz = this.hips.pos.z;
      const floorY = this.cachedFloorY ?? this.lastGroundFn(fx, fz, this.hips.pos.y + 0.5);
      const heightAbove = Math.max(0, this.hips.pos.y - floorY - 1.2);
      const isDown = this.isKO || this.ragdollTimer > 0.1;
      const scaleX = isDown ? 1.48 : 0.96 + heightAbove * 0.12;
      const scaleZ = isDown ? 1.05 : 0.96 + heightAbove * 0.12;
      this.contactShadow.position.set(fx, floorY + 0.026, fz);
      this.contactShadow.scale.set(scaleX, 1, scaleZ);
      this.contactShadow.rotation.y = this.facingAngle;
      this.contactShadowMat.opacity = Math.max(0.18, Math.min(0.95, 0.92 - heightAbove * 0.14));
    }
    const torso = this.parts.get('torso');
    if (torso) {
      torso.mesh.position.addVectors(this.hips.pos, this.chest.pos).multiplyScalar(0.5);
      _dir.subVectors(this.chest.pos, this.hips.pos);
      if (_dir.lengthSq() > 0.0001) {
        _dir.normalize();
        const lArm = this.parts.get('leftArm');
        const rArm = this.parts.get('rightArm');
        if (lArm?.attached && rArm?.attached && this.ragdollTimer > 0) {
          _tmpA.subVectors(this.rShoulder.pos, this.lShoulder.pos).normalize();
        } else {
          _tmpA.set(Math.cos(this.facingAngle), 0, -Math.sin(this.facingAngle));
        }
        _tmpB.crossVectors(_tmpA, _dir).normalize();
        if (_tmpB.lengthSq() > 0.01) {
          _tmpA.crossVectors(_dir, _tmpB).normalize();
          _mat4.makeBasis(_tmpA, _dir, _tmpB);
          torso.mesh.quaternion.setFromRotationMatrix(_mat4);
        } else {
          _quat.setFromUnitVectors(_up, _dir);
          torso.mesh.quaternion.copy(_quat);
        }
      }
    }

    const head = this.parts.get('head');
    if (head) {
      if (head.attached && torso) {
        // Anchor head snugly into the torso collar & neck peg with zero gap from any angle
        _tmpA.set(0, 0.96, 0).applyQuaternion(torso.mesh.quaternion).add(torso.mesh.position);
        head.mesh.position.copy(_tmpA);
        head.mesh.quaternion.copy(torso.mesh.quaternion);
      } else {
        head.mesh.position.copy(this.head.pos);
        head.mesh.rotation.set(this.head.pos.x * 2.2, this.head.pos.y * 1.9, this.head.pos.z * 2.2);
      }
    }

    for (let i = 0; i < LIMB_IDS.length; i++) {
      const part = this.parts.get(LIMB_IDS[i]);
      if (!part) continue;
      part.mesh.position.addVectors(part.topNode.pos, part.bottomNode.pos).multiplyScalar(0.5);
      _dir.subVectors(part.topNode.pos, part.bottomNode.pos);
      if (_dir.lengthSq() > 0.0001) {
        _dir.normalize();
        _quat.setFromUnitVectors(_up, _dir);
        part.mesh.quaternion.copy(_quat);
      }
    }
  }

  public dispose(scene: THREE.Scene) {
    scene.remove(this.group);
    this.disposables.forEach((d) => d.dispose());
  }
}
