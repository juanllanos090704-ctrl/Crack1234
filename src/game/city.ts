import * as THREE from 'three';
import {
  createHazardStripeTexture,
  createRealisticAsphaltTexture,
  createRealisticConcreteTextures,
  createRealisticGrassTexture,
  createSkyDomeTexture,
  SkyPreset,
} from './textures';

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isRamp?: boolean;
  rampAxis?: 'x' | 'z';
  rampDir?: 1 | -1;
}

export interface SawTrap {
  group: THREE.Group;
  pos: THREE.Vector3;
  radius: number;
  blade: THREE.Group;
  angle: number;
  baseX: number;
  travelX: number;
  phase: number;
}

export interface HammerTrap {
  pivot: THREE.Group;
  headWorld: THREE.Vector3;
  headRadius: number;
  basePos: THREE.Vector3;
  phase: number;
  swingAxis: 'x' | 'z';
}

export interface BouncePad {
  mesh: THREE.Group;
  topCap: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  pulse: number;
}

export interface CityArena {
  group: THREE.Group;
  colliders: AABB[];
  saws: SawTrap[];
  hammers: HammerTrap[];
  bouncePads: BouncePad[];
  walkWaypoints: THREE.Vector3[];
  groundHeightAt: (x: number, z: number, prevY: number) => number;
  setSkyPreset: (preset: SkyPreset) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

function createWindowFacadeTexture(
  wallHex: string,
  trimHex: string,
  cols: number,
  rows: number,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 512;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);
  // Matte masonry wall roughness (~0.88 = 224)
  rctx.fillStyle = '#e2e2e2';
  rctx.fillRect(0, 0, 512, 512);

  // Realistic subtle brick/plaster texture grain
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 5 + Math.random() * 8, 3);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.09)';
  for (let y = 0; y < 512; y += 32) {
    ctx.fillRect(0, y, 512, 2);
  }

  const cw = 512 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + cw * 0.16;
      const y = r * rh + rh * 0.18;
      const w = cw * 0.68;
      const h = rh * 0.62;

      // Deep recessed window sill shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x - 4, y - 4, w + 10, h + 10);

      ctx.fillStyle = trimHex;
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);

      // Realistic sky-reflecting office/apartment window
      const lit = Math.random() > 0.78;
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      if (lit) {
        grad.addColorStop(0, '#f5dea0');
        grad.addColorStop(1, '#c9933c');
      } else {
        grad.addColorStop(0, '#698fad');
        grad.addColorStop(0.45, '#314b63');
        grad.addColorStop(1, '#1a2736');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Glossy glass pane roughness (~0.12 = 30)
      rctx.fillStyle = '#1e1e1e';
      rctx.fillRect(x, y, w, h);

      // Subtle half-drawn venetian blinds / curtain variation on unlit panes
      if (!lit && Math.random() > 0.42) {
        const blindH = h * (0.28 + Math.random() * 0.36);
        ctx.fillStyle = 'rgba(205,212,220,0.18)';
        ctx.fillRect(x, y, w, blindH);
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        for (let by = y + 4; by < y + blindH; by += 6) {
          ctx.fillRect(x, by, w, 1.5);
        }
      }

      // Subtle diagonal glass glare
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.55, y);
      ctx.lineTo(x + w * 0.25, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();

      // Mullion crossbars
      ctx.fillStyle = trimHex;
      ctx.fillRect(x + w / 2 - 2, y, 4, h);
      ctx.fillRect(x, y + h * 0.52, w, 3);
      rctx.fillStyle = '#d4d4d4';
      rctx.fillRect(x + w / 2 - 2, y, 4, h);
      rctx.fillRect(x, y + h * 0.52, w, 3);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = maxAnisotropy;
  return { map, roughnessMap };
}

export function buildCityArena(scene: THREE.Scene, maxAnisotropy: number): CityArena {
  const group = new THREE.Group();
  const colliders: AABB[] = [];
  const saws: SawTrap[] = [];
  const hammers: HammerTrap[] = [];
  const bouncePads: BouncePad[] = [];
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Realistic sky dome (expanded for 180x180 metropolis)
  let currentSkyTex = createSkyDomeTexture('day');
  const skyGeo = track(new THREE.SphereGeometry(420, 28, 18));
  const skyMat = track(
    new THREE.MeshBasicMaterial({ map: currentSkyTex, side: THREE.BackSide, fog: false }),
  );
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Outer natural grassy horizon ground
  const grassTex = track(createRealisticGrassTexture(maxAnisotropy));
  grassTex.repeat.set(22, 22);
  const outerGroundGeo = track(new THREE.PlaneGeometry(780, 780));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGroundMat = track(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Main urban city slab underneath asphalt/sidewalks (expanded 180x180)
  const { map: concreteMap, bumpMap: concreteBump } = createRealisticConcreteTextures(maxAnisotropy);
  track(concreteMap);
  track(concreteBump);
  const baseGeo = track(new THREE.BoxGeometry(180, 0.4, 180));
  const baseMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteMap,
      bumpMap: concreteBump,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const baseplate = new THREE.Mesh(baseGeo, baseMat);
  baseplate.position.y = -0.2;
  baseplate.receiveShadow = true;
  group.add(baseplate);

  // Realistic Asphalt Crossroads + Outer Ring Avenues (180m long!)
  const { map: asphaltMapZ, bumpMap: asphaltBumpZ } = createRealisticAsphaltTexture(maxAnisotropy);
  track(asphaltMapZ);
  track(asphaltBumpZ);
  asphaltMapZ.repeat.set(1, 14);
  asphaltBumpZ.repeat.set(1, 14);

  const { map: asphaltMapX, bumpMap: asphaltBumpX } = createRealisticAsphaltTexture(maxAnisotropy);
  track(asphaltMapX);
  track(asphaltBumpX);
  asphaltMapX.center.set(0.5, 0.5);
  asphaltMapX.rotation = Math.PI / 2;
  asphaltMapX.repeat.set(1, 14);
  asphaltBumpX.center.set(0.5, 0.5);
  asphaltBumpX.rotation = Math.PI / 2;
  asphaltBumpX.repeat.set(1, 14);

  const roadMatZ = track(
    new THREE.MeshStandardMaterial({
      map: asphaltMapZ,
      bumpMap: asphaltBumpZ,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const roadMatX = track(
    new THREE.MeshStandardMaterial({
      map: asphaltMapX,
      bumpMap: asphaltBumpX,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );

  const roadZ = new THREE.Mesh(track(new THREE.PlaneGeometry(10.8, 180)), roadMatZ);
  roadZ.rotation.x = -Math.PI / 2;
  roadZ.position.y = 0.015;
  roadZ.receiveShadow = true;
  group.add(roadZ);

  const roadX = new THREE.Mesh(track(new THREE.PlaneGeometry(180, 10.8)), roadMatX);
  roadX.rotation.x = -Math.PI / 2;
  roadX.position.y = 0.012;
  roadX.receiveShadow = true;
  group.add(roadX);

  // Outer Ring Avenues at x = ±52 and z = ±52 creating a full 3x3-block city
  const ringRoadZGeo = track(new THREE.PlaneGeometry(9.6, 180));
  [-52, 52].forEach((rx) => {
    const rz = new THREE.Mesh(ringRoadZGeo, roadMatZ);
    rz.rotation.x = -Math.PI / 2;
    rz.position.set(rx, 0.014, 0);
    rz.receiveShadow = true;
    group.add(rz);
  });
  const ringRoadXGeo = track(new THREE.PlaneGeometry(180, 9.6));
  [-52, 52].forEach((rz) => {
    const rx = new THREE.Mesh(ringRoadXGeo, roadMatX);
    rx.rotation.x = -Math.PI / 2;
    rx.position.set(0, 0.011, rz);
    rx.receiveShadow = true;
    group.add(rx);
  });

  // Clean dark central intersection patch + metal manhole cover
  const centerAsphalt = new THREE.Mesh(
    track(new THREE.PlaneGeometry(10.9, 10.9)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x2d3238,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );
  centerAsphalt.rotation.x = -Math.PI / 2;
  centerAsphalt.position.y = 0.018;
  centerAsphalt.receiveShadow = true;
  group.add(centerAsphalt);

  // Realistic weathered zebra crosswalks
  const stripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdce1e7,
      roughness: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const stripeGeoZ = track(new THREE.PlaneGeometry(0.82, 2.4));
  for (let i = -3.8; i <= 3.81; i += 1.52) {
    const s1 = new THREE.Mesh(stripeGeoZ, stripeMat);
    s1.rotation.x = -Math.PI / 2;
    s1.position.set(i, 0.024, 6.8);
    s1.receiveShadow = true;
    group.add(s1);
    const s2 = s1.clone();
    s2.position.z = -6.8;
    group.add(s2);

    const s3 = new THREE.Mesh(stripeGeoZ, stripeMat);
    s3.rotation.x = -Math.PI / 2;
    s3.rotation.z = Math.PI / 2;
    s3.position.set(6.8, 0.024, i);
    s3.receiveShadow = true;
    group.add(s3);
    const s4 = s3.clone();
    s4.position.x = -6.8;
    group.add(s4);
  }

  // Raised concrete sidewalks — 4 inner blocks + 12 outer district blocks (exact non-overlapping grid)
  const sidewalkMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteMap,
      bumpMap: concreteBump,
      bumpScale: 0.025,
      color: 0xc8cdd2,
      roughness: 0.88,
      metalness: 0.03,
    }),
  );
  const addSidewalkBlock = (cx: number, cz: number, w: number, d: number) => {
    const sw = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.22, d)), sidewalkMat);
    sw.position.set(cx, 0.11, cz);
    sw.receiveShadow = true;
    sw.castShadow = true;
    group.add(sw);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: 0,
      maxY: 0.22,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
    });
  };
  // 4 inner blocks ([5.4, 47.2])
  addSidewalkBlock(-26.3, -26.3, 41.8, 41.8);
  addSidewalkBlock(26.3, -26.3, 41.8, 41.8);
  addSidewalkBlock(-26.3, 26.3, 41.8, 41.8);
  addSidewalkBlock(26.3, 26.3, 41.8, 41.8);
  // 4 outer corner blocks ([56.8, 89.0])
  addSidewalkBlock(-72.9, -72.9, 32.2, 32.2);
  addSidewalkBlock(72.9, -72.9, 32.2, 32.2);
  addSidewalkBlock(-72.9, 72.9, 32.2, 32.2);
  addSidewalkBlock(72.9, 72.9, 32.2, 32.2);
  // 4 outer north/south side blocks
  addSidewalkBlock(-26.3, -72.9, 41.8, 32.2);
  addSidewalkBlock(26.3, -72.9, 41.8, 32.2);
  addSidewalkBlock(-26.3, 72.9, 41.8, 32.2);
  addSidewalkBlock(26.3, 72.9, 41.8, 32.2);
  // 4 outer east/west side blocks
  addSidewalkBlock(-72.9, -26.3, 32.2, 41.8);
  addSidewalkBlock(72.9, -26.3, 32.2, 41.8);
  addSidewalkBlock(-72.9, 26.3, 32.2, 41.8);
  addSidewalkBlock(72.9, 26.3, 32.2, 41.8);

  // Outer intersection dark asphalt patches & zebra crosswalks (single InstancedMesh for 0 extra draw calls)
  const outerPatchGeo = track(new THREE.PlaneGeometry(10.9, 9.7));
  const outerIntersections: Array<[number, number, boolean]> = [
    [0, -52, false],
    [0, 52, false],
    [-52, 0, true],
    [52, 0, true],
  ];
  const patchMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d3238,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  outerIntersections.forEach(([ix, iz, rot]) => {
    const p = new THREE.Mesh(outerPatchGeo, patchMat);
    p.rotation.x = -Math.PI / 2;
    if (rot) p.rotation.z = Math.PI / 2;
    p.position.set(ix, 0.019, iz);
    p.receiveShadow = true;
    group.add(p);
  });
  const cornerPatchGeo = track(new THREE.PlaneGeometry(9.7, 9.7));
  [
    [-52, -52],
    [52, -52],
    [-52, 52],
    [52, 52],
  ].forEach(([ix, iz]) => {
    const p = new THREE.Mesh(cornerPatchGeo, patchMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(ix, 0.019, iz);
    p.receiveShadow = true;
    group.add(p);
  });
  // Ring intersection crosswalk stripes via InstancedMesh
  const ringStripeDummy = new THREE.Object3D();
  const ringStripes = new THREE.InstancedMesh(stripeGeoZ, stripeMat, 48);
  let rIdx = 0;
  [
    { ix: 0, iz: -52, alongX: false },
    { ix: 0, iz: 52, alongX: false },
    { ix: -52, iz: 0, alongX: true },
    { ix: 52, iz: 0, alongX: true },
  ].forEach(({ ix, iz, alongX }) => {
    for (let k = -3.8; k <= 3.81; k += 1.52) {
      if (alongX) {
        ringStripeDummy.position.set(ix + 6.4, 0.025, iz + k);
        ringStripeDummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        ringStripeDummy.updateMatrix();
        ringStripes.setMatrixAt(rIdx++, ringStripeDummy.matrix);
        ringStripeDummy.position.set(ix - 6.4, 0.025, iz + k);
        ringStripeDummy.updateMatrix();
        ringStripes.setMatrixAt(rIdx++, ringStripeDummy.matrix);
      } else {
        ringStripeDummy.position.set(ix + k, 0.025, iz + 6.4);
        ringStripeDummy.rotation.set(-Math.PI / 2, 0, 0);
        ringStripeDummy.updateMatrix();
        ringStripes.setMatrixAt(rIdx++, ringStripeDummy.matrix);
        ringStripeDummy.position.set(ix + k, 0.025, iz - 6.4);
        ringStripeDummy.updateMatrix();
        ringStripes.setMatrixAt(rIdx++, ringStripeDummy.matrix);
      }
    }
  });
  ringStripes.count = rIdx;
  ringStripes.instanceMatrix.needsUpdate = true;
  ringStripes.computeBoundingSphere();
  ringStripes.receiveShadow = true;
  group.add(ringStripes);

  // Realistic urban city buildings
  const addBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    wallHex: string,
    trimHex: string,
    awningColor: number,
    cols: number,
    rows: number,
  ) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0.22, z);

    const { map: facadeTex, roughnessMap: facadeRough } = createWindowFacadeTexture(
      wallHex,
      trimHex,
      cols,
      rows,
      maxAnisotropy,
    );
    track(facadeTex);
    track(facadeRough);
    const wallMat = track(
      new THREE.MeshStandardMaterial({
        map: facadeTex,
        roughnessMap: facadeRough,
        roughness: 1.0,
        metalness: 0.14,
      }),
    );
    const trimMat = track(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(trimHex), roughness: 0.6, metalness: 0.18 }),
    );
    const roofMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.92 }));

    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.2, 2.4, d + 0.2)), trimMat);
    base.position.y = 1.2;
    base.castShadow = true;
    base.receiveShadow = true;
    bGroup.add(base);

    const faceZSign = z < 0 ? 1 : -1;
    const awning = new THREE.Mesh(
      track(new THREE.BoxGeometry(w * 0.72, 0.26, 1.35)),
      track(new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.55 })),
    );
    awning.position.set(0, 2.65, faceZSign * (d / 2 + 0.55));
    awning.rotation.x = faceZSign * 0.2;
    awning.castShadow = true;
    bGroup.add(awning);

    const door = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.7, 2.15, 0.18)),
      track(new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.22, metalness: 0.65 })),
    );
    door.position.set(0, 1.08, faceZSign * (d / 2 + 0.12));
    bGroup.add(door);

    const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3)), trimMat);
    parapet.position.y = h + 0.25;
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    bGroup.add(parapet);

    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.18, 0.2, d - 0.18)), roofMat);
    roof.position.y = h + 0.42;
    roof.receiveShadow = true;
    bGroup.add(roof);

    // Cylindrical water tank or AC unit detail
    const ac = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.6, 0.9, 1.4)),
      track(new THREE.MeshStandardMaterial({ color: 0x7c8794, roughness: 0.48, metalness: 0.62 })),
    );
    ac.position.set(-w * 0.2, h + 0.92, d * 0.12);
    ac.castShadow = true;
    ac.receiveShadow = true;
    bGroup.add(ac);

    // Thin rooftop antenna on taller buildings
    if (h >= 14) {
      const ant = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.03, 0.055, 3.8, 6)),
        track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.8 })),
      );
      ant.position.set(w * 0.24, h + 2.35, -d * 0.18);
      ant.castShadow = true;
      bGroup.add(ant);
    }

    group.add(bGroup);

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: 0.22,
      maxY: 0.22 + h + 0.5,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };

  addBuilding(-21.2, -21.2, 10.5, 10.5, 17, '#7d4f43', '#d0c8bd', 0x3b4958, 4, 6);
  addBuilding(-12.5, -24.8, 7, 7, 11.5, '#9d8f7d', '#e5dfd6', 0x7a342e, 3, 4);
  addBuilding(21.2, -20.8, 11, 10, 20, '#505b66', '#c5cdd4', 0x26323f, 4, 7);
  addBuilding(25.6, -12, 6.5, 7.5, 10, '#6a746c', '#d5d0c5', 0x4b5563, 3, 4);
  addBuilding(-21.2, 21.5, 10, 10, 13.5, '#8a5d48', '#d9d2c7', 0x2c4a66, 3, 5);
  addBuilding(-25.6, 12.5, 6.5, 7, 9.5, '#68717a', '#cbd2d9', 0x3b4d3e, 2, 4);
  addBuilding(21.2, 21.2, 11, 11, 16, '#b8b1a4', '#404854', 0x7f1d1d, 4, 5);
  addBuilding(12, 25, 7, 6.5, 10.5, '#4b5a69', '#d2d8de', 0x8f6b24, 3, 4);

  // Outer block expansion buildings
  addBuilding(-38, -14, 9.5, 9, 14, '#5e6b78', '#d5d9de', 0x374151, 3, 5);
  addBuilding(-14, -39, 9.5, 8.5, 16, '#87654d', '#e5ded4', 0x7c2d12, 3, 6);
  addBuilding(38, -14, 9, 9.5, 12.5, '#6b705c', '#dde0d6', 0x3f4e3c, 3, 4);
  addBuilding(14, -39, 10, 8.5, 18, '#4f5d75', '#cfd6e0', 0x1e3a5f, 4, 6);
  addBuilding(-38, 14, 9, 9.5, 11.5, '#926c58', '#e6dfd5', 0x7f1d1d, 3, 4);
  addBuilding(-14, 39, 10, 8.5, 15, '#4c5b69', '#d2d8de', 0x0f766e, 3, 5);
  addBuilding(38, 14, 9.5, 9, 17, '#645c6e', '#ded8e3', 0x4c1d95, 3, 6);
  addBuilding(14, 39, 9.5, 8.5, 13, '#7d6e5d', '#e5dfd6', 0x92400e, 3, 4);
  addBuilding(-38, -38, 11, 11, 22, '#3d4c5c', '#c3ccd4', 0x1e293b, 4, 7);
  addBuilding(38, -38, 11, 11, 19, '#6e4c44', '#d9cfc5', 0x7f1d1d, 4, 6);
  addBuilding(-38, 38, 11, 11, 18, '#55615c', '#d0d6d2', 0x166534, 4, 6);
  addBuilding(38, 38, 11, 11, 24, '#444e59', '#c9d1d9', 0x334155, 4, 8);

  // Outer district skyscrapers & commercial towers (shared cached facade materials for fast load & smooth FPS!)
  const sharedRoofMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.92 }));
  const sharedAcMat = track(new THREE.MeshStandardMaterial({ color: 0x7c8794, roughness: 0.48, metalness: 0.62 }));
  const outerFacadeDefs: Array<[string, string, number, number]> = [
    ['#485666', '#c5cdd4', 4, 8],
    ['#755346', '#dfd6cc', 4, 7],
    ['#54625b', '#d1d8d4', 4, 6],
    ['#615c6e', '#ddd8e6', 4, 8],
    ['#8a7e6e', '#e5dfd6', 4, 6],
  ];
  const outerFacadeMats = outerFacadeDefs.map(([wallHex, trimHex, cols, rows]) => {
    const { map, roughnessMap } = createWindowFacadeTexture(wallHex, trimHex, cols, rows, maxAnisotropy);
    track(map);
    track(roughnessMap);
    return {
      wall: track(
        new THREE.MeshStandardMaterial({
          map,
          roughnessMap,
          roughness: 1.0,
          metalness: 0.14,
        }),
      ),
      trim: track(
        new THREE.MeshStandardMaterial({ color: new THREE.Color(trimHex), roughness: 0.6, metalness: 0.18 }),
      ),
    };
  });
  const addOuterBuilding = (x: number, z: number, w: number, d: number, h: number, styleIdx: number) => {
    const st = outerFacadeMats[styleIdx % outerFacadeMats.length];
    const bg = new THREE.Group();
    bg.position.set(x, 0.22, z);
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), st.wall);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bg.add(body);
    const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35)), st.trim);
    parapet.position.y = h + 0.27;
    bg.add(parapet);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.2, 0.22, d - 0.2)), sharedRoofMat);
    roof.position.y = h + 0.44;
    bg.add(roof);
    const ac = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 1.0, 1.6)), sharedAcMat);
    ac.position.set(w * 0.18, h + 1.0, -d * 0.15);
    bg.add(ac);
    group.add(bg);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: 0.22,
      maxY: 0.22 + h + 0.55,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };
  // 4 corner skyscrapers
  addOuterBuilding(-72, -72, 14, 14, 34, 0);
  addOuterBuilding(72, -72, 14, 14, 30, 1);
  addOuterBuilding(-72, 72, 14, 14, 28, 2);
  addOuterBuilding(72, 72, 14, 14, 38, 3);
  // North/South outer district towers
  addOuterBuilding(-22, -72, 11, 11, 24, 4);
  addOuterBuilding(-36, -72, 10, 10, 17, 0);
  addOuterBuilding(22, -72, 11, 11, 26, 3);
  addOuterBuilding(36, -72, 10, 10, 19, 1);
  addOuterBuilding(-22, 72, 11, 11, 21, 2);
  addOuterBuilding(-36, 72, 10, 10, 16, 4);
  addOuterBuilding(22, 72, 11, 11, 25, 0);
  addOuterBuilding(36, 72, 10, 10, 18, 2);
  // East/West outer district towers
  addOuterBuilding(-72, -22, 11, 11, 23, 1);
  addOuterBuilding(-72, -36, 10, 10, 15, 4);
  addOuterBuilding(72, -22, 11, 11, 27, 2);
  addOuterBuilding(72, -36, 10, 10, 19, 0);
  addOuterBuilding(-72, 22, 11, 11, 22, 3);
  addOuterBuilding(-72, 36, 10, 10, 16, 1);
  addOuterBuilding(72, 22, 11, 11, 24, 4);
  addOuterBuilding(72, 36, 10, 10, 20, 3);

  // Distant atmospheric skyline silhouettes pushed far beyond the expanded 180x180 city
  const skylineColors = [0x586675, 0x4d5a69, 0x627180, 0x46525f];
  const skylinePositions: Array<[number, number, number, number, number]> = [
    [-118, -112, 24, 24, 58],
    [-68, -124, 22, 22, 46],
    [-18, -128, 26, 22, 68],
    [32, -124, 22, 20, 52],
    [82, -118, 24, 22, 62],
    [122, -72, 22, 24, 48],
    [128, -18, 24, 22, 60],
    [126, 36, 22, 24, 54],
    [118, 96, 26, 24, 46],
    [66, 126, 24, 22, 56],
    [12, 130, 28, 22, 70],
    [-46, 124, 22, 22, 48],
    [-98, 114, 24, 22, 52],
    [-124, 58, 22, 24, 46],
    [-128, 4, 24, 22, 58],
    [-122, -56, 22, 22, 44],
  ];
  skylinePositions.forEach(([sx, sz, sw, sd, sh], idx) => {
    const tMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(sw, sh, sd)),
      track(new THREE.MeshStandardMaterial({ color: skylineColors[idx % skylineColors.length], roughness: 0.9 })),
    );
    tMesh.position.set(sx, sh / 2, sz);
    group.add(tMesh);
  });

  // Low perimeter concrete construction barriers at all 180m road & ring-avenue ends
  const hazardTex = track(createHazardStripeTexture(maxAnisotropy));
  hazardTex.repeat.set(3, 1);
  const barrierMat = track(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.72 }));
  const roadEndPos: Array<[number, number, number, number]> = [
    [0, -88.6, 11.2, 1.0],
    [0, 88.6, 11.2, 1.0],
    [-88.6, 0, 1.0, 11.2],
    [88.6, 0, 1.0, 11.2],
    [-52, -88.6, 9.8, 1.0],
    [52, -88.6, 9.8, 1.0],
    [-52, 88.6, 9.8, 1.0],
    [52, 88.6, 9.8, 1.0],
    [-88.6, -52, 1.0, 9.8],
    [-88.6, 52, 1.0, 9.8],
    [88.6, -52, 1.0, 9.8],
    [88.6, 52, 1.0, 9.8],
  ];
  roadEndPos.forEach(([bx, bz, bw, bd]) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(bw, 1.05, bd)), barrierMat);
    m.position.set(bx, 0.525, bz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    colliders.push({
      minX: bx - bw / 2,
      maxX: bx + bw / 2,
      minY: 0,
      maxY: 1.05,
      minZ: bz - bd / 2,
      maxZ: bz + bd / 2,
    });
  });

  // Sleek cylindrical metal streetlights
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.35, metalness: 0.85 }));
  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffd56b,
      emissiveIntensity: 0.8,
      roughness: 0.18,
    }),
  );
  const addStreetLight = (x: number, z: number, rotY: number) => {
    const lg = new THREE.Group();
    lg.position.set(x, 0.22, z);
    lg.rotation.y = rotY;
    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.34, 0.55, 12)), poleMat);
    base.position.y = 0.275;
    base.castShadow = true;
    lg.add(base);
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 12)), poleMat);
    pole.position.y = 3.1;
    pole.castShadow = true;
    lg.add(pole);
    const arm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.06, 1.65, 10)), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.8, 6.1, 0);
    arm.castShadow = true;
    lg.add(arm);
    const fixture = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.38, 0.16, 12)), poleMat);
    fixture.position.set(1.5, 6.02, 0);
    fixture.castShadow = true;
    lg.add(fixture);
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 10, 8)), lampGlowMat);
    bulb.position.set(1.5, 5.9, 0);
    lg.add(bulb);
    group.add(lg);
  };
  addStreetLight(-6.8, -6.8, -Math.PI / 4);
  addStreetLight(6.8, -6.8, (-3 * Math.PI) / 4);
  addStreetLight(-6.8, 6.8, Math.PI / 4);
  addStreetLight(6.8, 6.8, (3 * Math.PI) / 4);
  addStreetLight(-6.8, -28, 0);
  addStreetLight(6.8, -28, Math.PI);
  addStreetLight(-6.8, 28, 0);
  addStreetLight(6.8, 28, Math.PI);
  addStreetLight(-28, -6.8, -Math.PI / 2);
  addStreetLight(-28, 6.8, Math.PI / 2);
  addStreetLight(28, -6.8, -Math.PI / 2);
  addStreetLight(28, 6.8, Math.PI / 2);
  // Extra streetlights at outer ring intersections
  addStreetLight(-6.8, -58, 0);
  addStreetLight(6.8, -58, Math.PI);
  addStreetLight(-6.8, 58, 0);
  addStreetLight(6.8, 58, Math.PI);
  addStreetLight(-58, -6.8, -Math.PI / 2);
  addStreetLight(-58, 6.8, Math.PI / 2);
  addStreetLight(58, -6.8, -Math.PI / 2);
  addStreetLight(58, 6.8, Math.PI / 2);

  // Shared soft ambient-occlusion contact shadow texture for grounded city props
  const propShadowCanvas = document.createElement('canvas');
  propShadowCanvas.width = 128;
  propShadowCanvas.height = 128;
  const pCtx = propShadowCanvas.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  pGrad.addColorStop(0, 'rgba(0,0,0,0.44)');
  pGrad.addColorStop(0.55, 'rgba(0,0,0,0.2)');
  pGrad.addColorStop(1, 'rgba(0,0,0,0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 128, 128);
  const propShadowTex = track(new THREE.CanvasTexture(propShadowCanvas));
  const propShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: propShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const addContactShadow = (parent: THREE.Object3D, w: number, d: number, y = 0.025) => {
    const geo = track(new THREE.PlaneGeometry(w, d));
    geo.rotateX(-Math.PI / 2);
    const s = new THREE.Mesh(geo, propShadowMat);
    s.position.y = y;
    parent.add(s);
  };

  // Realistic Contoured Parked Sedans (rounded shapes, metallic paint, glass cabin)
  const addCar = (x: number, z: number, rotY: number, colorHex: number) => {
    const car = new THREE.Group();
    car.position.set(x, 0, z);
    car.rotation.y = rotY;
    addContactShadow(car, 2.95, 5.2, 0.022);

    const bodyMat = track(
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.22, metalness: 0.62 }),
    );
    const glassMat = track(
      new THREE.MeshStandardMaterial({ color: 0x17212b, roughness: 0.1, metalness: 0.85 }),
    );
    const wheelMat = track(new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.9 }));
    const rimMat = track(new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.24, metalness: 0.9 }));

    // Sculpted sedan body using extruded side profile (not a square box!)
    const profile = new THREE.Shape();
    profile.moveTo(-2.15, 0.38);
    profile.lineTo(2.15, 0.38);
    profile.quadraticCurveTo(2.28, 0.55, 2.2, 0.82);
    profile.lineTo(1.25, 0.96);
    profile.lineTo(0.65, 1.56);
    profile.quadraticCurveTo(-0.15, 1.66, -0.95, 1.54);
    profile.lineTo(-1.55, 0.98);
    profile.lineTo(-2.22, 0.84);
    profile.quadraticCurveTo(-2.28, 0.55, -2.15, 0.38);

    const bodyGeo = track(
      new THREE.ExtrudeGeometry(profile, {
        depth: 1.88,
        bevelEnabled: true,
        bevelThickness: 0.16,
        bevelSize: 0.1,
        bevelSegments: 3,
      }),
    );
    bodyGeo.translate(0, 0, -0.94);
    bodyGeo.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    car.add(body);

    // Tinted curved glass greenhouse inset
    const glassGeo = track(new THREE.CylinderGeometry(0.68, 0.92, 1.72, 16));
    glassGeo.scale(1.0, 0.52, 1.48);
    glassGeo.rotateZ(Math.PI / 2);
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.position.set(0, 1.24, 0.18);
    car.add(glass);

    // Wheels
    const wGeo = track(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 18));
    wGeo.rotateZ(Math.PI / 2);
    const rGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 14));
    rGeo.rotateZ(Math.PI / 2);
    [
      [-1.04, 0.42, 1.35],
      [1.04, 0.42, 1.35],
      [-1.04, 0.42, -1.35],
      [1.04, 0.42, -1.35],
    ].forEach(([wx, wy, wz]) => {
      const wheel = new THREE.Mesh(wGeo, wheelMat);
      wheel.position.set(wx, wy, wz);
      wheel.castShadow = true;
      car.add(wheel);
      const rim = new THREE.Mesh(rGeo, rimMat);
      rim.position.set(wx, wy, wz);
      car.add(rim);
    });

    // Headlights & Taillights
    const hlMat = track(new THREE.MeshStandardMaterial({ color: 0xfff8d6, emissive: 0xffe48a, emissiveIntensity: 0.45 }));
    const tlMat = track(new THREE.MeshStandardMaterial({ color: 0xc82323, emissive: 0x991b1b, emissiveIntensity: 0.55 }));
    [-0.68, 0.68].forEach((ox) => {
      const hl = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 10, 8)), hlMat);
      hl.scale.set(1.4, 0.7, 0.5);
      hl.position.set(ox, 0.78, 2.26);
      car.add(hl);
      const tl = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 10, 8)), tlMat);
      tl.scale.set(1.4, 0.65, 0.5);
      tl.position.set(ox, 0.78, -2.26);
      car.add(tl);
    });

    group.add(car);

    const isHoriz = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = isHoriz ? 2.2 : 1.15;
    const hd = isHoriz ? 1.15 : 2.2;
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minY: 0,
      maxY: 1.65,
      minZ: z - hd,
      maxZ: z + hd,
    });
  };
  addCar(-2.6, -15.5, 0, 0x8b1e24);
  addCar(15.5, -2.6, Math.PI / 2, 0x264b73);
  addCar(2.6, 16.5, Math.PI, 0x9a7530);
  addCar(-16.5, 2.7, -Math.PI / 2, 0x2e5948);
  addCar(2.6, -34, Math.PI, 0x475569);
  addCar(-34, -2.6, Math.PI / 2, 0xb91c1c);
  addCar(-2.6, 35, 0, 0x1d4ed8);
  addCar(34, 2.6, -Math.PI / 2, 0xd6d3d1);
  // Parked sedans along outer ring avenues & boulevards
  addCar(-2.6, -68, 0, 0x0f766e);
  addCar(2.6, 68, Math.PI, 0xb45309);
  addCar(-68, 2.6, -Math.PI / 2, 0x4338ca);
  addCar(68, -2.6, Math.PI / 2, 0xbe123c);
  addCar(-54.2, -26, 0, 0x334155);
  addCar(54.2, 26, Math.PI, 0xe2e8f0);
  addCar(-26, -54.2, Math.PI / 2, 0x15803d);
  addCar(26, 54.2, -Math.PI / 2, 0x991b1b);

  // Realistic Organic Trees (tapered trunks + clustered rounded foliage)
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x5c402a, roughness: 0.94 }));
  const leafMat1 = track(new THREE.MeshStandardMaterial({ color: 0x3f6b32, roughness: 0.9 }));
  const leafMat2 = track(new THREE.MeshStandardMaterial({ color: 0x4f823f, roughness: 0.88 }));
  const planterCurbMat = track(new THREE.MeshStandardMaterial({ color: 0x7d8084, roughness: 0.9 }));
  const soilMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.98 }));
  const addTree = (x: number, z: number) => {
    const tg = new THREE.Group();
    tg.position.set(x, 0.22, z);
    addContactShadow(tg, 4.1, 4.1, 0.022);
    const pCurb = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.14, 1.75)), planterCurbMat);
    pCurb.position.y = 0.07;
    pCurb.castShadow = true;
    pCurb.receiveShadow = true;
    tg.add(pCurb);
    const soil = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.16, 1.42)), soilMat);
    soil.position.y = 0.08;
    soil.receiveShadow = true;
    tg.add(soil);
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.42, 3.2, 10)), trunkMat);
    trunk.position.y = 1.6;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tg.add(trunk);

    const clusters: Array<[number, number, number, number, THREE.Material]> = [
      [0, 3.9, 0, 1.45, leafMat1],
      [-0.8, 3.6, 0.5, 1.05, leafMat2],
      [0.85, 3.7, -0.45, 1.1, leafMat2],
      [0.15, 4.7, 0.35, 1.0, leafMat2],
      [-0.35, 4.35, -0.65, 0.95, leafMat1],
    ];
    clusters.forEach(([cx, cy, cz, r, mat]) => {
      const leaf = new THREE.Mesh(track(new THREE.IcosahedronGeometry(r, 1)), mat);
      leaf.position.set(cx, cy, cz);
      leaf.scale.set(1.0, 0.86, 1.0);
      leaf.castShadow = true;
      tg.add(leaf);
    });
    group.add(tg);
    colliders.push({
      minX: x - 0.4,
      maxX: x + 0.4,
      minY: 0.22,
      maxY: 3.4,
      minZ: z - 0.4,
      maxZ: z + 0.4,
    });
  };
  addTree(-11.2, -11.2);
  addTree(11.2, -11.2);
  addTree(-11.2, 11.2);
  addTree(11.2, 11.2);
  addTree(-29, -11.2);
  addTree(29, -11.2);
  addTree(-29, 11.2);
  addTree(29, 11.2);
  addTree(-11.2, -31);
  addTree(11.2, -31);
  addTree(-11.2, 31);
  addTree(11.2, 31);
  // Outer boulevard trees flanking ring avenues
  addTree(-11.2, -61);
  addTree(11.2, -61);
  addTree(-11.2, 61);
  addTree(11.2, 61);
  addTree(-61, -11.2);
  addTree(61, -11.2);
  addTree(-61, 11.2);
  addTree(61, 11.2);
  addTree(-61, -43);
  addTree(61, -43);
  addTree(-61, 43);
  addTree(61, 43);

  // Double-ringed cast-iron manhole covers on crosswalk/intersection
  const ironMat = track(new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.52, metalness: 0.8 }));
  const ironRimMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.45, metalness: 0.78 }));
  const manholeGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.022, 18));
  const manholeRimGeo = track(new THREE.RingGeometry(0.44, 0.56, 18));
  manholeRimGeo.rotateX(-Math.PI / 2);
  [
    [1.8, -4.6],
    [-2.4, 4.8],
    [4.4, 1.8],
    [-8.5, 0.0],
    [8.5, 0.0],
  ].forEach(([mx, mz]) => {
    const mh = new THREE.Mesh(manholeGeo, ironMat);
    mh.position.set(mx, 0.024, mz);
    mh.receiveShadow = true;
    group.add(mh);
    const rim = new THREE.Mesh(manholeRimGeo, ironRimMat);
    rim.position.set(mx, 0.036, mz);
    rim.receiveShadow = true;
    group.add(rim);
  });

  // Crisp white stop bars & directional road markings approaching intersection
  const roadPaintMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const stopBarGeo = track(new THREE.PlaneGeometry(4.4, 0.42));
  stopBarGeo.rotateX(-Math.PI / 2);
  [
    [-2.5, 10.6, 0],
    [2.5, -10.6, 0],
    [-10.6, -2.5, Math.PI / 2],
    [10.6, 2.5, Math.PI / 2],
  ].forEach(([sx, sz, ry]) => {
    const bar = new THREE.Mesh(stopBarGeo, roadPaintMat);
    bar.position.set(sx, 0.03, sz);
    bar.rotation.y = ry;
    bar.receiveShadow = true;
    group.add(bar);
  });
  const arrowShaftGeo = track(new THREE.PlaneGeometry(0.32, 2.2));
  arrowShaftGeo.rotateX(-Math.PI / 2);
  const arrowHeadGeo = track(new THREE.CircleGeometry(0.52, 3));
  arrowHeadGeo.rotateX(-Math.PI / 2);
  [
    [-2.5, 14.5, 0],
    [2.5, -14.5, Math.PI],
    [-14.5, -2.5, Math.PI / 2],
    [14.5, 2.5, -Math.PI / 2],
  ].forEach(([ax, az, ry]) => {
    const ag = new THREE.Group();
    ag.position.set(ax, 0.03, az);
    ag.rotation.y = ry;
    const shaft = new THREE.Mesh(arrowShaftGeo, roadPaintMat);
    const head = new THREE.Mesh(arrowHeadGeo, roadPaintMat);
    head.position.set(0, 0, -1.25);
    head.rotation.y = Math.PI / 6;
    ag.add(shaft, head);
    group.add(ag);
  });

  // Subtle reflective rain puddles along road gutters
  const puddleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x24313f,
      roughness: 0.06,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  [
    [-4.1, 8.2, 2.1, 1.3],
    [3.8, -9.5, 2.4, 1.2],
    [-9.4, -3.9, 1.9, 1.1],
  ].forEach(([px, pz, sx, sz]) => {
    const puddle = new THREE.Mesh(track(new THREE.CircleGeometry(1, 20)), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(sx, sz, 1);
    puddle.position.set(px, 0.028, pz);
    group.add(puddle);
  });

  // Classic red cast-iron fire hydrants with flange collar & brass caps
  const hydrantMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.35, metalness: 0.5 }));
  const hydrantBrassMat = track(new THREE.MeshStandardMaterial({ color: 0xd4a44c, roughness: 0.28, metalness: 0.88 }));
  const addHydrant = (x: number, z: number) => {
    const h = new THREE.Group();
    h.position.set(x, 0.22, z);
    addContactShadow(h, 0.85, 0.85, 0.016);
    const flange = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.26, 0.08, 12)), hydrantMat);
    flange.position.y = 0.04;
    h.add(flange);
    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.19, 0.68, 12)), hydrantMat);
    body.position.y = 0.38;
    body.castShadow = true;
    h.add(body);
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 10, 8)), hydrantBrassMat);
    cap.position.y = 0.72;
    h.add(cap);
    const nozzle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8)), hydrantBrassMat);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.y = 0.48;
    h.add(nozzle);
    group.add(h);
  };
  addHydrant(-6.2, -9.2);
  addHydrant(6.2, 9.2);

  // Red no-parking curb paint zones next to fire hydrants
  const redCurbMat = track(new THREE.MeshStandardMaterial({ color: 0xa62626, roughness: 0.74 }));
  const curbGeo = track(new THREE.BoxGeometry(0.18, 0.23, 4.2));
  [
    [-5.65, 0.115, -9.2],
    [5.65, 0.115, 9.2],
  ].forEach(([cx, cy, cz]) => {
    const strip = new THREE.Mesh(curbGeo, redCurbMat);
    strip.position.set(cx, cy, cz);
    strip.receiveShadow = true;
    group.add(strip);
  });

  // Dark steel urban trash bins near crosswalks
  const binMat = track(new THREE.MeshStandardMaterial({ color: 0x2c333b, roughness: 0.52, metalness: 0.72 }));
  const addTrashBin = (x: number, z: number) => {
    const bin = new THREE.Group();
    bin.position.set(x, 0.22, z);
    const drum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.24, 0.92, 14)), binMat);
    drum.position.y = 0.46;
    drum.castShadow = true;
    bin.add(drum);
    const rim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 14)), poleMat);
    rim.position.y = 0.92;
    bin.add(rim);
    group.add(bin);
  };
  addTrashBin(6.3, -9.4);
  addTrashBin(-6.3, 9.4);

  // Realistic traffic light gantry at NW intersection corner
  const tlGroup = new THREE.Group();
  tlGroup.position.set(-6.1, 0.22, -6.1);
  const tlPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.15, 5.4, 12)), poleMat);
  tlPole.position.y = 2.7;
  tlPole.castShadow = true;
  tlGroup.add(tlPole);
  const tlArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 3.8, 10)), poleMat);
  tlArm.rotation.z = Math.PI / 2;
  tlArm.position.set(1.85, 5.1, 0);
  tlGroup.add(tlArm);
  const tlBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 1.15, 0.42)), poleMat);
  tlBox.position.set(2.9, 4.65, 0);
  tlBox.castShadow = true;
  tlGroup.add(tlBox);

  const tlRedMat = track(new THREE.MeshStandardMaterial({ color: 0x3b0f0f, emissive: 0xef4444, emissiveIntensity: 0.9 }));
  const tlYellowMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2f0f, emissive: 0xf59e0b, emissiveIntensity: 0.05 }));
  const tlGreenMat = track(new THREE.MeshStandardMaterial({ color: 0x0f3b1f, emissive: 0x22c55e, emissiveIntensity: 0.05 }));
  const lensGeo = track(new THREE.SphereGeometry(0.12, 10, 8));
  const rLens = new THREE.Mesh(lensGeo, tlRedMat);
  rLens.position.set(2.9, 5.0, 0.2);
  const yLens = new THREE.Mesh(lensGeo, tlYellowMat);
  yLens.position.set(2.9, 4.65, 0.2);
  const gLens = new THREE.Mesh(lensGeo, tlGreenMat);
  gLens.position.set(2.9, 4.3, 0.2);
  tlGroup.add(rLens, yLens, gLens);
  group.add(tlGroup);

  let trafficPhase = 0;

  // Classic urban park benches on plaza corners
  const benchWoodMat = track(new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.85 }));
  const addBench = (x: number, z: number, rotY: number) => {
    const bg = new THREE.Group();
    bg.position.set(x, 0.22, z);
    bg.rotation.y = rotY;
    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.16, 0.72)), benchWoodMat);
    seat.position.y = 0.52;
    seat.castShadow = true;
    bg.add(seat);
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.55, 0.12)), benchWoodMat);
    back.position.set(0, 0.88, -0.32);
    back.castShadow = true;
    bg.add(back);
    [-0.9, 0.9].forEach((lx) => {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.52, 0.58)), poleMat);
      leg.position.set(lx, 0.26, 0);
      bg.add(leg);
    });
    group.add(bg);
  };
  addBench(-12.5, -7.2, 0);
  addBench(12.5, 7.2, Math.PI);

  // Glass & steel urban bus stop shelter
  const shelter = new THREE.Group();
  shelter.position.set(-15.5, 0.22, 7.6);
  const shelterGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xaad4f5,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.65,
    }),
  );
  const sRoof = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 0.14, 1.85)), poleMat);
  sRoof.position.y = 2.65;
  sRoof.castShadow = true;
  shelter.add(sRoof);
  [-1.95, 1.95].forEach((px) => {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 2.65, 8)), poleMat);
    p.position.set(px, 1.325, -0.78);
    shelter.add(p);
  });
  const backGlass = new THREE.Mesh(track(new THREE.BoxGeometry(3.85, 2.25, 0.06)), shelterGlassMat);
  backGlass.position.set(0, 1.35, -0.78);
  shelter.add(backGlass);
  const sideGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 2.25, 1.6)), shelterGlassMat);
  sideGlass.position.set(-1.95, 1.35, 0);
  shelter.add(sideGlass);
  const sSeat = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 0.12, 0.55)), benchWoodMat);
  sSeat.position.set(0, 0.5, -0.36);
  shelter.add(sSeat);
  group.add(shelter);

  // Orange reflective traffic cones near stunt ramp
  const coneMat = track(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }));
  const coneStripeMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
  [
    [8.6, -9.2],
    [14.2, -9.2],
    [-4.8, -14.2],
    [4.8, 14.8],
  ].forEach(([cx, cz]) => {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    const cBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.06, 0.46)), poleMat);
    cBase.position.y = 0.03;
    cg.add(cBase);
    const cone = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.68, 10)), coneMat);
    cone.position.y = 0.37;
    cone.castShadow = true;
    cg.add(cone);
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.095, 0.125, 0.12, 10)), coneStripeMat);
    band.position.y = 0.38;
    cg.add(band);
    group.add(cg);
  });

  // Procedural street sign post at NE intersection corner
  const makeStreetSignTex = (text: string) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#155e3b';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const signGroup = new THREE.Group();
  signGroup.position.set(6.2, 0.22, -6.2);
  const signPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.065, 3.6, 10)), poleMat);
  signPole.position.y = 1.8;
  signPole.castShadow = true;
  signGroup.add(signPole);
  const signMat1 = track(new THREE.MeshStandardMaterial({ map: makeStreetSignTex('AV. CENTRAL'), roughness: 0.4 }));
  const sign1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.36, 0.05)), signMat1);
  sign1.position.y = 3.45;
  signGroup.add(sign1);
  const signMat2 = track(new THREE.MeshStandardMaterial({ map: makeStreetSignTex('CALLE NORTE'), roughness: 0.4 }));
  const sign2 = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.36, 0.05)), signMat2);
  sign2.position.y = 3.05;
  sign2.rotation.y = Math.PI / 2;
  signGroup.add(sign2);
  group.add(signGroup);

  // Tactile yellow crosswalk curb warning strips
  const tactileMat = track(new THREE.MeshStandardMaterial({ color: 0xd9a926, roughness: 0.78 }));
  [
    [0, -5.68, 3.8, 0.42],
    [0, 5.68, 3.8, 0.42],
    [-5.68, 0, 0.42, 3.8],
    [5.68, 0, 0.42, 3.8],
  ].forEach(([tx, tz, tw, td]) => {
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(tw, 0.03, td)), tactileMat);
    strip.position.set(tx, 0.225, tz);
    strip.receiveShadow = true;
    group.add(strip);
  });

  // Safety steel bollards with silver reflective bands at intersection corners
  const bollardBandMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.6 }));
  [
    [-6.05, -6.05],
    [6.05, -6.05],
    [-6.05, 6.05],
    [6.05, 6.05],
    [-8.4, -5.85],
    [8.4, -5.85],
    [-8.4, 5.85],
    [8.4, 5.85],
  ].forEach(([bx, bz]) => {
    const bg = new THREE.Group();
    bg.position.set(bx, 0.22, bz);
    addContactShadow(bg, 0.55, 0.55, 0.015);
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.095, 0.88, 10)), poleMat);
    post.position.y = 0.44;
    post.castShadow = true;
    post.receiveShadow = true;
    bg.add(post);
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.089, 0.089, 0.09, 10)), bollardBandMat);
    band.position.y = 0.72;
    bg.add(band);
    group.add(bg);
  });

  // Gutter storm drain grates along crosswalk curbs
  [
    [-5.05, -9.2],
    [5.05, 9.2],
    [-9.2, 5.05],
    [9.2, -5.05],
  ].forEach(([dx, dz], idx) => {
    const grate = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.02, 0.95)), ironMat);
    grate.position.set(dx, 0.02, dz);
    if (idx >= 2) grate.rotation.y = Math.PI / 2;
    grate.receiveShadow = true;
    group.add(grate);
  });

  // Blue street mailbox with mail slot strip near bus stop corner
  const mailbox = new THREE.Group();
  mailbox.position.set(-10.8, 0.22, 6.6);
  addContactShadow(mailbox, 1.1, 1.1, 0.018);
  const mbMat = track(new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.38, metalness: 0.55 }));
  const mbBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.92, 0.52)), mbMat);
  mbBody.position.y = 0.46;
  mbBody.castShadow = true;
  mbBody.receiveShadow = true;
  mailbox.add(mbBody);
  const mbTop = new THREE.Mesh(track(new THREE.CylinderGeometry(0.26, 0.26, 0.58, 12, 1, false, 0, Math.PI)), mbMat);
  mbTop.rotation.z = Math.PI / 2;
  mbTop.position.y = 0.92;
  mbTop.castShadow = true;
  mailbox.add(mbTop);
  const mbSlot = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.08, 0.04)), ironMat);
  mbSlot.position.set(0, 0.78, -0.27);
  mailbox.add(mbSlot);
  group.add(mailbox);

  // Urban yellow newspaper vending box beside mailbox
  const newsBox = new THREE.Group();
  newsBox.position.set(-11.75, 0.22, 6.6);
  addContactShadow(newsBox, 0.95, 0.95, 0.018);
  const nbMat = track(new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.42, metalness: 0.42 }));
  const nbBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.96, 0.46)), nbMat);
  nbBody.position.y = 0.48;
  nbBody.castShadow = true;
  nbBody.receiveShadow = true;
  newsBox.add(nbBody);
  const nbWindow = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.3, 0.03)), shelterGlassMat);
  nbWindow.position.set(0, 0.66, -0.235);
  newsBox.add(nbWindow);
  group.add(newsBox);

  // Dark green lidded steel dumpster with side reinforcement ribs beside NW alley
  const dumpster = new THREE.Group();
  dumpster.position.set(-15.6, 0.22, -16.8);
  addContactShadow(dumpster, 2.8, 1.9, 0.018);
  const dumpMat = track(new THREE.MeshStandardMaterial({ color: 0x2f4b3c, roughness: 0.62, metalness: 0.42 }));
  const lidMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.72 }));
  const dBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 1.25, 1.32)), dumpMat);
  dBody.position.y = 0.65;
  dBody.castShadow = true;
  dBody.receiveShadow = true;
  dumpster.add(dBody);
  const ribGeo = track(new THREE.BoxGeometry(0.08, 1.15, 1.36));
  [-0.72, 0, 0.72].forEach((rx) => {
    const rib = new THREE.Mesh(ribGeo, dumpMat);
    rib.position.set(rx, 0.65, 0);
    dumpster.add(rib);
  });
  const dLid = new THREE.Mesh(track(new THREE.BoxGeometry(2.22, 0.14, 1.38)), lidMat);
  dLid.position.y = 1.32;
  dLid.rotation.x = 0.08;
  dLid.castShadow = true;
  dumpster.add(dLid);
  group.add(dumpster);

  // Scattered fallen dry autumn leaves near street corners & tree planters (single lightweight InstancedMesh!)
  const leafGeo = track(new THREE.PlaneGeometry(0.18, 0.11));
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }));
  const leafCount = 42;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const leafDummy = new THREE.Object3D();
  const leafCol = new THREE.Color();
  const leafPalette = [0xa16207, 0x9a3412, 0x713f12, 0x65a30d, 0xb45309];
  const leafCenters = [
    [-11.2, 11.2],
    [11.2, 11.2],
    [-11.2, -11.2],
    [11.2, -11.2],
    [-6.5, 7.6],
    [6.5, -7.6],
  ];
  for (let i = 0; i < leafCount; i++) {
    const [lx, lz] = leafCenters[i % leafCenters.length];
    leafDummy.position.set(
      lx + (Math.random() - 0.5) * 4.4,
      0.242 + (i % 3) * 0.002,
      lz + (Math.random() - 0.5) * 4.4,
    );
    leafDummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const ls = 0.75 + Math.random() * 0.7;
    leafDummy.scale.set(ls, 1, ls);
    leafDummy.updateMatrix();
    leaves.setMatrixAt(i, leafDummy.matrix);
    leafCol.setHex(leafPalette[i % leafPalette.length]);
    leaves.setColorAt(i, leafCol);
  }
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  leaves.receiveShadow = true;
  group.add(leaves);

  // Elevated Concrete Stunt Platform + Ramp
  const platMat = track(new THREE.MeshStandardMaterial({ map: concreteMap, color: 0x7c858e, roughness: 0.86 }));
  const plat = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 2.5, 5.5)), platMat);
  plat.position.set(11.5, 1.25, -17.5);
  plat.castShadow = true;
  plat.receiveShadow = true;
  group.add(plat);
  colliders.push({
    minX: 8.75,
    maxX: 14.25,
    minY: 0,
    maxY: 2.5,
    minZ: -20.25,
    maxZ: -14.75,
  });

  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(5.2, 0);
  rampShape.lineTo(5.2, 2.5);
  rampShape.closePath();
  const rampGeo = track(new THREE.ExtrudeGeometry(rampShape, { depth: 4.4, bevelEnabled: false }));
  rampGeo.translate(0, 0, -2.2);
  rampGeo.rotateY(Math.PI / 2);
  const rampMesh = new THREE.Mesh(rampGeo, platMat);
  rampMesh.position.set(11.5, 0, -9.55);
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  group.add(rampMesh);
  colliders.push({
    minX: 9.3,
    maxX: 13.7,
    minY: 0,
    maxY: 2.5,
    minZ: -14.75,
    maxZ: -9.55,
    isRamp: true,
    rampAxis: 'z',
    rampDir: -1,
  });

  // Central Hydraulic Bounce Pad
  const bpGroup = new THREE.Group();
  bpGroup.position.set(0, 0.02, 0);
  const bpBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.72, 1.95, 0.24, 28)),
    track(new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.4, metalness: 0.8 })),
  );
  bpBase.position.y = 0.12;
  bpBase.receiveShadow = true;
  bpGroup.add(bpBase);
  const bpCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.42, 1.42, 0.12, 28)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x16a34a,
        emissive: 0x056b38,
        emissiveIntensity: 0.35,
        roughness: 0.28,
      }),
    ),
  );
  bpCap.position.y = 0.28;
  bpGroup.add(bpCap);
  group.add(bpGroup);
  bouncePads.push({
    mesh: bpGroup,
    topCap: bpCap,
    pos: new THREE.Vector3(0, 0.28, 0),
    radius: 1.65,
    pulse: 0,
  });

  // Spinning industrial sawblade trap
  const buildSawTrap = (baseX: number, z: number, travelX: number) => {
    const sg = new THREE.Group();
    sg.position.set(baseX, 0.02, z);
    const rail = new THREE.Mesh(
      track(new THREE.BoxGeometry(travelX * 2 + 1.2, 0.16, 0.88)),
      track(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.65 })),
    );
    rail.position.y = 0.08;
    rail.receiveShadow = true;
    sg.add(rail);

    const bladeHolder = new THREE.Group();
    bladeHolder.position.set(0, 1.25, 0);
    const discMat = track(new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.16, metalness: 0.94 }));
    const toothMat = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.45 }));
    const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(1.5, 1.5, 0.14, 28)), discMat);
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    bladeHolder.add(disc);
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16)), toothMat);
    hub.rotation.x = Math.PI / 2;
    bladeHolder.add(hub);

    const toothGeo = track(new THREE.ConeGeometry(0.28, 0.68, 4));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, discMat);
      tooth.position.set(Math.cos(a) * 1.58, Math.sin(a) * 1.58, 0);
      tooth.rotation.z = a - Math.PI / 2;
      bladeHolder.add(tooth);
    }

    sg.add(bladeHolder);
    group.add(sg);

    saws.push({
      group: sg,
      pos: new THREE.Vector3(baseX, 1.25, z),
      radius: 1.85,
      blade: bladeHolder,
      angle: 0,
      baseX,
      travelX,
      phase: 0,
    });
  };
  buildSawTrap(-10.5, -15.5, 3.2);

  // Swinging steel demolition hammer
  const buildHammer = (x: number, z: number, swingAxis: 'x' | 'z') => {
    const hg = new THREE.Group();
    hg.position.set(x, 0, z);
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.78 }));
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.34, 6.2, 14)), frameMat);
    post.position.set(0, 3.1, -2.1);
    post.castShadow = true;
    hg.add(post);

    const beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.22, 2.8, 12)), frameMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.set(0, 6.0, -0.9);
    beam.castShadow = true;
    hg.add(beam);

    const pivot = new THREE.Group();
    pivot.position.set(0, 5.8, 0);
    const rod = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.11, 4.4, 12)),
      track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.88 })),
    );
    rod.position.y = -2.2;
    rod.castShadow = true;
    pivot.add(rod);

    const head = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.92, 0.92, 2.0, 18)),
      track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.34, metalness: 0.55 })),
    );
    head.rotation.x = Math.PI / 2;
    head.position.y = -4.35;
    head.castShadow = true;
    pivot.add(head);

    hg.add(pivot);
    group.add(hg);

    hammers.push({
      pivot,
      headWorld: new THREE.Vector3(x, 1.45, z),
      headRadius: 1.15,
      basePos: new THREE.Vector3(x, 5.8, z),
      phase: 0,
      swingAxis,
    });
  };
  buildHammer(9.5, 13.5, 'z');

  const walkWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(-8.6, 0, -8.6),
    new THREE.Vector3(8.6, 0, -8.6),
    new THREE.Vector3(8.6, 0, 8.6),
    new THREE.Vector3(-8.6, 0, 8.6),
    new THREE.Vector3(-13.2, 0, -8.2),
    new THREE.Vector3(13.2, 0, -8.2),
    new THREE.Vector3(-13.2, 0, 8.2),
    new THREE.Vector3(13.2, 0, 8.2),
    new THREE.Vector3(-8.2, 0, -13.2),
    new THREE.Vector3(8.2, 0, -13.2),
    new THREE.Vector3(-8.2, 0, 13.2),
    new THREE.Vector3(8.2, 0, 13.2),
    new THREE.Vector3(-24, 0, -8.2),
    new THREE.Vector3(24, 0, -8.2),
    new THREE.Vector3(-24, 0, 8.2),
    new THREE.Vector3(24, 0, 8.2),
    new THREE.Vector3(-8.2, 0, -25),
    new THREE.Vector3(8.2, 0, -25),
    new THREE.Vector3(-8.2, 0, 25),
    new THREE.Vector3(8.2, 0, 25),
    // Outer ring avenue sidewalks
    new THREE.Vector3(-44, 0, -8.2),
    new THREE.Vector3(44, 0, -8.2),
    new THREE.Vector3(-44, 0, 8.2),
    new THREE.Vector3(44, 0, 8.2),
    new THREE.Vector3(-8.2, 0, -44),
    new THREE.Vector3(8.2, 0, -44),
    new THREE.Vector3(-8.2, 0, 44),
    new THREE.Vector3(8.2, 0, 44),
    new THREE.Vector3(-45, 0, -45),
    new THREE.Vector3(45, 0, -45),
    new THREE.Vector3(-45, 0, 45),
    new THREE.Vector3(45, 0, 45),
    new THREE.Vector3(-60, 0, -10),
    new THREE.Vector3(60, 0, 10),
    new THREE.Vector3(-10, 0, -60),
    new THREE.Vector3(10, 0, 60),
  ];

  scene.add(group);

  const groundHeightAt = (x: number, z: number, prevY: number): number => {
    let bestY = 0;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (x >= c.minX - 0.15 && x <= c.maxX + 0.15 && z >= c.minZ - 0.15 && z <= c.maxZ + 0.15) {
        if (c.isRamp && c.rampAxis === 'z') {
          const t =
            c.rampDir === -1
              ? THREE.MathUtils.clamp((c.maxZ - z) / (c.maxZ - c.minZ), 0, 1)
              : THREE.MathUtils.clamp((z - c.minZ) / (c.maxZ - c.minZ), 0, 1);
          const rampH = c.minY + t * (c.maxY - c.minY);
          if (prevY >= rampH - 0.65 && rampH > bestY) bestY = rampH;
        } else if (prevY >= c.maxY - 0.48 && c.maxY > bestY) {
          bestY = c.maxY;
        }
      }
    }
    return bestY;
  };

  const update = (dt: number) => {
    trafficPhase = (trafficPhase + dt) % 14;
    if (trafficPhase < 6) {
      tlGreenMat.emissiveIntensity = 1.1;
      tlYellowMat.emissiveIntensity = 0.04;
      tlRedMat.emissiveIntensity = 0.04;
    } else if (trafficPhase < 8) {
      tlGreenMat.emissiveIntensity = 0.04;
      tlYellowMat.emissiveIntensity = 1.1;
      tlRedMat.emissiveIntensity = 0.04;
    } else {
      tlGreenMat.emissiveIntensity = 0.04;
      tlYellowMat.emissiveIntensity = 0.04;
      tlRedMat.emissiveIntensity = 1.1;
    }

    for (let i = 0; i < saws.length; i++) {
      const s = saws[i];
      s.phase += dt * 0.65;
      s.angle += dt * 9;
      const offset = Math.sin(s.phase) * s.travelX;
      s.blade.position.x = offset;
      s.blade.rotation.z = s.angle;
      s.pos.set(s.baseX + offset, 1.25, s.group.position.z);
    }

    for (let i = 0; i < hammers.length; i++) {
      const h = hammers[i];
      h.phase += dt * 1.0;
      const angle = Math.sin(h.phase) * 0.92;
      if (h.swingAxis === 'z') {
        h.pivot.rotation.z = angle;
        h.headWorld.set(
          h.basePos.x + Math.sin(angle) * 4.35,
          h.basePos.y - Math.cos(angle) * 4.35,
          h.basePos.z,
        );
      } else {
        h.pivot.rotation.x = angle;
        h.headWorld.set(
          h.basePos.x,
          h.basePos.y - Math.cos(angle) * 4.35,
          h.basePos.z + Math.sin(angle) * 4.35,
        );
      }
    }

    for (let i = 0; i < bouncePads.length; i++) {
      const bp = bouncePads[i];
      if (bp.pulse > 0) {
        bp.pulse = Math.max(0, bp.pulse - dt * 4);
        bp.topCap.position.y = 0.28 + Math.sin(bp.pulse * Math.PI) * 0.42;
      } else {
        bp.topCap.position.y = 0.28;
      }
    }
  };

  const setSkyPreset = (preset: SkyPreset) => {
    currentSkyTex.dispose();
    currentSkyTex = createSkyDomeTexture(preset);
    skyMat.map = currentSkyTex;
    skyMat.needsUpdate = true;
    lampGlowMat.emissiveIntensity =
      preset === 'night' ? 3.2 : preset === 'sunset' ? 1.8 : 0.65;
  };

  const dispose = () => {
    scene.remove(group);
    currentSkyTex.dispose();
    disposables.forEach((d) => d.dispose());
  };

  return {
    group,
    colliders,
    saws,
    hammers,
    bouncePads,
    walkWaypoints,
    groundHeightAt,
    setSkyPreset,
    update,
    dispose,
  };
}
