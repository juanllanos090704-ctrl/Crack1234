import * as THREE from 'three';
import { CharacterPresetId, FaceExpression } from './types';

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createRealisticConcreteTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  ctx.fillStyle = '#9aa1a8';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Subtle concrete aggregate noise & weathering patches
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 2.2;
    const v = 132 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.35)`;
    ctx.fillRect(x, y, r, r);

    const bv = 96 + Math.floor(Math.random() * 64);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.38)`;
    bctx.fillRect(x, y, r, r);
  }

  // Expansion joint grid lines (realistic sidewalk slabs)
  ctx.strokeStyle = 'rgba(42,48,56,0.45)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = '#303030';
  bctx.lineWidth = 4;
  for (let p = 0; p <= size; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(p, 0);
    bctx.lineTo(p, size);
    bctx.moveTo(0, p);
    bctx.lineTo(size, p);
    bctx.stroke();
  }

  // Subtle damp/dirt streaks near slab seams
  ctx.fillStyle = 'rgba(55,62,70,0.08)';
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 16 + Math.random() * 34, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createRealisticAsphaltTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  ctx.fillStyle = '#2d3238';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, size, size);

  // Fine stone grit asphalt grain
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 34 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = 80 + Math.floor(Math.random() * 90);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Subtle worn tire track darkening
  ctx.fillStyle = 'rgba(12,15,18,0.22)';
  ctx.fillRect(68, 0, 82, size);
  ctx.fillRect(362, 0, 82, size);

  // Subtle dark tar cracks & oil patches
  ctx.strokeStyle = 'rgba(12,14,18,0.52)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    let cx = 40 + Math.random() * (size - 80);
    let cy = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 28;
      cy += 18 + Math.random() * 24;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(14,16,20,0.24)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(90 + Math.random() * 330, Math.random() * size, 16 + Math.random() * 18, 22 + Math.random() * 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Realistic weathered double yellow centerline dashes
  ctx.fillStyle = 'rgba(218,176,46,0.9)';
  for (let y = 14; y < size; y += 84) {
    ctx.fillRect(243, y, 8, 46);
    ctx.fillRect(261, y, 8, 46);
  }
  // White shoulder edge lines
  ctx.fillStyle = 'rgba(226,232,240,0.7)';
  ctx.fillRect(14, 0, 9, size);
  ctx.fillRect(489, 0, 9, size);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createRealisticGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#4f6d3a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = 88 + Math.floor(Math.random() * 52);
    const r = Math.floor(g * 0.7);
    const b = Math.floor(g * 0.48);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y, 2, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHazardStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = '#d99600';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#1e2228';
  const stripeW = 34;
  for (let i = -256; i < 512; i += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripeW, 0);
    ctx.lineTo(i + stripeW + 256, 256);
    ctx.lineTo(i + 256, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Realistic weathered scuffs
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 14, 2 + Math.random() * 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFaceTexture(
  preset: CharacterPresetId,
  expression: FaceExpression,
  skinHex: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  const col = new THREE.Color(skinHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle realistic skin shading, warm blush & micro pores
  const shadeGrad = ctx.createRadialGradient(256, 224, 60, 256, 256, 285);
  shadeGrad.addColorStop(0, 'rgba(255,244,232,0.12)');
  shadeGrad.addColorStop(0.65, 'rgba(0,0,0,0.03)');
  shadeGrad.addColorStop(1, 'rgba(0,0,0,0.24)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft healthy cheek warmth
  ctx.fillStyle = 'rgba(205,92,82,0.11)';
  ctx.beginPath();
  ctx.ellipse(174, 276, 36, 20, -0.1, 0, Math.PI * 2);
  ctx.ellipse(338, 276, 36, 20, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Position facial features accurately for front-facing UV center
  const lx = 205;
  const rx = 307;
  const ey = 224;

  // Nose bridge highlight + nostrils shadow
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.beginPath();
  ctx.ellipse(256, 256, 6, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(256, 268, 12, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.beginPath();
  ctx.arc(248, 283, 4.5, 0, Math.PI * 2);
  ctx.arc(264, 283, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Natural human eyebrows & eye colors
  const browColor = preset === 'knight' ? '#63482c' : preset === 'zombie' ? '#181412' : '#322218';
  const irisHex =
    preset === 'noob'
      ? ['#2b4c73', '#6088b5']
      : preset === 'knight'
        ? ['#315238', '#689c70']
        : preset === 'zombie'
          ? ['#332014', '#6e4931']
          : preset === 'dummy'
            ? ['#3f2c1c', '#7c5a3e']
            : ['#3b2d22', '#705845'];
  ctx.strokeStyle = browColor;
  ctx.lineCap = 'round';

  // Soft cheekbone & jaw contour shading
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  ctx.beginPath();
  ctx.ellipse(150, 310, 28, 42, -0.25, 0, Math.PI * 2);
  ctx.ellipse(362, 310, 28, 42, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Subtle philtrum shadow above lip
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.fillRect(251, 294, 10, 14);

  if (expression === 'neutral') {
    // Tapered sculpted eyebrows
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(lx - 28, ey - 29);
    ctx.quadraticCurveTo(lx - 2, ey - 40, lx + 25, ey - 31);
    ctx.moveTo(rx - 25, ey - 31);
    ctx.quadraticCurveTo(rx + 2, ey - 40, rx + 28, ey - 29);
    ctx.stroke();

    // Realistic eyes: soft sclera shadow, radial iris gradient, pupil, double catchlight, upper & lower lashes
    [lx, rx].forEach((ex) => {
      ctx.fillStyle = '#edf0f4';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 23, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const ig = ctx.createRadialGradient(ex, ey, 3, ex, ey, 11);
      ig.addColorStop(0, irisHex[1]);
      ig.addColorStop(0.7, irisHex[0]);
      ig.addColorStop(1, '#12151a');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(ex, ey, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090b0f';
      ctx.beginPath();
      ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 3.2, ey - 3.4, 2.7, 0, Math.PI * 2);
      ctx.arc(ex + 3.4, ey + 2.4, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Upper & lower lash contour
      ctx.strokeStyle = 'rgba(24,16,13,0.78)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ex - 23, ey - 2);
      ctx.quadraticCurveTo(ex, ey - 16, ex + 23, ey - 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,20,16,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - 18, ey + 6);
      ctx.quadraticCurveTo(ex, ey + 15, ex + 18, ey + 6);
      ctx.stroke();
    });

    // Natural sculpted lips with subtle sheen
    ctx.strokeStyle = '#733834';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(224, 323);
    ctx.quadraticCurveTo(244, 332, 256, 330);
    ctx.quadraticCurveTo(268, 332, 288, 323);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,210,200,0.34)';
    ctx.beginPath();
    ctx.ellipse(256, 335, 16, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (expression === 'shock') {
    // Raised panicked eyebrows
    ctx.beginPath();
    ctx.moveTo(lx - 26, ey - 46);
    ctx.quadraticCurveTo(lx, ey - 60, lx + 22, ey - 44);
    ctx.moveTo(rx - 22, ey - 44);
    ctx.quadraticCurveTo(rx, ey - 60, rx + 26, ey - 46);
    ctx.stroke();

    // Wide terrified eyes
    [lx, rx].forEach((ex) => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#201815';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 26, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = irisHex[0];
      ctx.beginPath();
      ctx.arc(ex, ey, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0c0f14';
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Open screaming mouth
    ctx.fillStyle = '#3b0c12';
    ctx.beginPath();
    ctx.ellipse(256, 334, 30, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e4dc';
    ctx.fillRect(236, 304, 40, 10);
  } else if (expression === 'hurt') {
    // Furrowed grimace brows
    ctx.beginPath();
    ctx.moveTo(lx - 24, ey - 32);
    ctx.lineTo(lx + 24, ey - 16);
    ctx.moveTo(rx + 24, ey - 32);
    ctx.lineTo(rx - 24, ey - 16);
    ctx.stroke();

    // Squeezed shut eyes
    ctx.strokeStyle = '#1f1715';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(lx - 22, ey - 8);
    ctx.lineTo(lx + 18, ey + 2);
    ctx.lineTo(lx - 22, ey + 12);
    ctx.moveTo(rx + 22, ey - 8);
    ctx.lineTo(rx - 18, ey + 2);
    ctx.lineTo(rx + 22, ey + 12);
    ctx.stroke();

    // Grit teeth
    ctx.fillStyle = '#ece9e2';
    ctx.strokeStyle = '#4a1b1b';
    ctx.lineWidth = 5;
    ctx.fillRect(216, 314, 80, 28);
    ctx.strokeRect(216, 314, 80, 28);

    // Blood trickle & bruise
    ctx.fillStyle = 'rgba(130,10,18,0.85)';
    ctx.beginPath();
    ctx.arc(286, 342, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(282, 342, 8, 34);
  } else {
    // KO face with bloody streaks & half-closed glassy eyes
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 8;
    [lx, rx].forEach((ex) => {
      ctx.beginPath();
      ctx.moveTo(ex - 18, ey - 14);
      ctx.lineTo(ex + 18, ey + 14);
      ctx.moveTo(ex + 18, ey - 14);
      ctx.lineTo(ex - 18, ey + 14);
      ctx.stroke();
    });

    ctx.fillStyle = '#4a0d14';
    ctx.beginPath();
    ctx.ellipse(256, 336, 32, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Realistic blood splatter across cheek & forehead
    ctx.fillStyle = 'rgba(138, 12, 20, 0.88)';
    ctx.beginPath();
    ctx.arc(190, 290, 22, 0, Math.PI * 2);
    ctx.arc(325, 250, 15, 0, Math.PI * 2);
    ctx.arc(258, 360, 14, 0, Math.PI * 2);
    ctx.arc(224, 190, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBloodSplatTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);

  // Subtle wet translucent outer halo
  const outer = ctx.createRadialGradient(128, 128, 14, 128, 128, 96);
  outer.addColorStop(0, 'rgba(255,255,255,1)');
  outer.addColorStop(0.5, 'rgba(240,240,240,0.95)');
  outer.addColorStop(0.82, 'rgba(195,195,195,0.55)');
  outer.addColorStop(1, 'rgba(150,150,150,0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(128, 128, 94, 0, Math.PI * 2);
  ctx.fill();

  // Thick organic irregular pooling lobes
  ctx.fillStyle = 'rgba(255,255,255,0.97)';
  const lobes = 16;
  for (let i = 0; i < lobes; i++) {
    const angle = (i / lobes) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const dist = 24 + Math.random() * 46;
    const rad = 10 + Math.random() * 21;
    ctx.beginPath();
    ctx.ellipse(
      128 + Math.cos(angle) * dist,
      128 + Math.sin(angle) * dist,
      rad * 1.2,
      rad * (0.68 + Math.random() * 0.36),
      angle,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Elongated high-velocity impact streaks
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 50 + Math.random() * 52;
    const sx = 128 + Math.cos(angle) * dist;
    const sy = 128 + Math.sin(angle) * dist;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3.5 + Math.random() * 14, 1.8 + Math.random() * 4.2, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine satellite mist droplets
  for (let i = 0; i < 48; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 58 + Math.random() * 66;
    const rad = 1 + Math.random() * 3.8;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(angle) * dist, 128 + Math.sin(angle) * dist, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Darker thick coagulated center depth + subtle wet clots
  const inner = ctx.createRadialGradient(128, 128, 4, 128, 128, 56);
  inner.addColorStop(0, 'rgba(90,90,90,0.62)');
  inner.addColorStop(0.55, 'rgba(130,130,130,0.34)');
  inner.addColorStop(1, 'rgba(160,160,160,0)');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(128, 128, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(105,105,105,0.45)';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.arc(102 + Math.random() * 52, 102 + Math.random() * 52, 2.5 + Math.random() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBarrelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = '#b41d1d';
  ctx.fillRect(0, 0, 256, 256);

  // Brushed metal scuffs & shading
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 22, 256, 14);
  ctx.fillRect(0, 220, 256, 14);

  ctx.fillStyle = '#d99600';
  ctx.fillRect(0, 96, 256, 62);

  ctx.fillStyle = '#181b20';
  ctx.beginPath();
  ctx.moveTo(128, 102);
  ctx.quadraticCurveTo(152, 126, 140, 148);
  ctx.quadraticCurveTo(128, 156, 116, 148);
  ctx.quadraticCurveTo(104, 126, 128, 102);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export type SkyPreset = 'morning' | 'day' | 'sunset' | 'night';

export function createSkyDomeTexture(preset: SkyPreset = 'day'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (preset === 'morning') {
    grad.addColorStop(0.0, '#2a6bb0');
    grad.addColorStop(0.32, '#73aede');
    grad.addColorStop(0.55, '#d6e3f0');
    grad.addColorStop(0.68, '#f5dec2');
    grad.addColorStop(1.0, '#9aa8b5');
  } else if (preset === 'sunset') {
    grad.addColorStop(0.0, '#263869');
    grad.addColorStop(0.28, '#6e4e7d');
    grad.addColorStop(0.5, '#c96f4d');
    grad.addColorStop(0.65, '#f2b068');
    grad.addColorStop(1.0, '#4f3a36');
  } else if (preset === 'night') {
    grad.addColorStop(0.0, '#040914');
    grad.addColorStop(0.4, '#0c182e');
    grad.addColorStop(0.66, '#1a2a44');
    grad.addColorStop(1.0, '#0b1019');
  } else {
    grad.addColorStop(0.0, '#1b5399');
    grad.addColorStop(0.28, '#4e8fd6');
    grad.addColorStop(0.52, '#a7ccf0');
    grad.addColorStop(0.66, '#e3e8ec');
    grad.addColorStop(1.0, '#8ca0b3');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (preset === 'night') {
    // Crisp starfield
    for (let i = 0; i < 220; i++) {
      const sx = Math.random() * 512;
      const sy = Math.random() * 240;
      const r = 0.5 + Math.random() * 1.4;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.65})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft moon halo
    const mg = ctx.createRadialGradient(340, 128, 8, 340, 128, 48);
    mg.addColorStop(0, 'rgba(235,244,255,0.95)');
    mg.addColorStop(0.3, 'rgba(190,215,245,0.35)');
    mg.addColorStop(1, 'rgba(150,185,230,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(340, 128, 48, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sun disc + atmospheric halo
    const sunY = preset === 'sunset' ? 290 : preset === 'morning' ? 235 : 175;
    const sunCol = preset === 'sunset' ? '255,190,110' : '255,246,215';
    const sg = ctx.createRadialGradient(355, sunY, 6, 355, sunY, 108);
    sg.addColorStop(0, `rgba(${sunCol},0.98)`);
    sg.addColorStop(0.18, `rgba(${sunCol},0.55)`);
    sg.addColorStop(1, `rgba(${sunCol},0)`);
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(355, sunY, 108, 0, Math.PI * 2);
    ctx.fill();

    // Layered volumetric-looking cumulus & cirrus clouds
    const cloudTint = preset === 'sunset' ? '255,212,175' : '255,255,255';
    for (let i = 0; i < 34; i++) {
      const cx = Math.random() * 512;
      const cy = 65 + Math.random() * 175;
      const rw = 30 + Math.random() * 78;
      const rh = 7 + Math.random() * 18;
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rw);
      cg.addColorStop(0, `rgba(${cloudTint},${0.28 + Math.random() * 0.25})`);
      cg.addColorStop(1, `rgba(${cloudTint},0)`);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTorsoShirtTexture(
  baseColor: number,
  accentColor: number,
  preset: CharacterPresetId,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  const base = `#${new THREE.Color(baseColor).getHexString()}`;
  const accent = `#${new THREE.Color(accentColor).getHexString()}`;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Realistic fabric weave, subtle shading & cloth creases
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < 256; y += 4) {
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let x = 0; x < 256; x += 6) {
    ctx.fillRect(x, 0, 1, 256);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let i = 0; i < 600; i++) {
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const hemGrad = ctx.createLinearGradient(0, 0, 0, 256);
  hemGrad.addColorStop(0, 'rgba(0,0,0,0.16)');
  hemGrad.addColorStop(0.14, 'rgba(255,255,255,0.06)');
  hemGrad.addColorStop(0.75, 'rgba(0,0,0,0.02)');
  hemGrad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = hemGrad;
  ctx.fillRect(0, 0, 256, 256);
  // Subtle diagonal cloth drape folds
  ctx.strokeStyle = 'rgba(0,0,0,0.1)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, 190);
  ctx.quadraticCurveTo(96, 212, 130, 194);
  ctx.moveTo(216, 184);
  ctx.quadraticCurveTo(164, 210, 136, 198);
  ctx.stroke();

  if (preset === 'noob') {
    // Everyday navy polo shirt with collar and subtle button placket
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillRect(114, 0, 28, 52);
    ctx.fillStyle = '#e5e7eb';
    ctx.beginPath();
    ctx.arc(128, 22, 3.5, 0, Math.PI * 2);
    ctx.arc(128, 40, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset === 'dummy') {
    // Casual charcoal jacket over a white crew-neck tee
    ctx.fillStyle = accent;
    ctx.fillRect(92, 0, 72, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(88, 0, 4, 256);
    ctx.fillRect(164, 0, 4, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(30, 160, 44, 6);
    ctx.fillRect(182, 160, 44, 6);
  } else if (preset === 'knight') {
    // Sporty crimson hoodie with drawstrings and front pocket seam
    ctx.fillStyle = accent;
    ctx.fillRect(112, 12, 4, 58);
    ctx.fillRect(140, 12, 4, 58);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(58, 174, 140, 4);
    ctx.fillRect(0, 232, 256, 24);
  } else if (preset === 'zombie') {
    // Everyday olive field jacket with chest pockets and button line
    ctx.fillStyle = accent;
    ctx.fillRect(122, 0, 12, 256);
    ctx.fillRect(32, 66, 62, 50);
    ctx.fillRect(162, 66, 62, 50);
    ctx.fillStyle = '#1f261f';
    ctx.fillRect(32, 66, 62, 8);
    ctx.fillRect(162, 66, 62, 8);
  } else {
    // Urban zip jacket over light tee
    ctx.fillStyle = accent;
    ctx.fillRect(98, 0, 60, 256);
    ctx.fillStyle = '#475569';
    ctx.fillRect(94, 0, 4, 256);
    ctx.fillRect(158, 0, 4, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =============================================================================
// Cached PBR textures for realistic citizens (skin, fabric, denim, shoes, hair)
// =============================================================================
let cachedSkinBump: THREE.CanvasTexture | null = null;
let cachedFabricBump: THREE.CanvasTexture | null = null;
let cachedHairBump: THREE.CanvasTexture | null = null;
let cachedSneakerMap: THREE.CanvasTexture | null = null;
const cachedPantMaps = new Map<number, THREE.CanvasTexture>();

export function getSkinBumpTexture(): THREE.CanvasTexture {
  if (cachedSkinBump) return cachedSkinBump;
  const [c, ctx] = makeCanvas(128);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1800; i++) {
    const v = 112 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  cachedSkinBump = tex;
  return tex;
}

export function getFabricBumpTexture(): THREE.CanvasTexture {
  if (cachedFabricBump) return cachedFabricBump;
  const [c, ctx] = makeCanvas(128);
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? '#909090' : '#646464';
    ctx.fillRect(0, y, 128, 1);
  }
  for (let x = 0; x < 128; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  cachedFabricBump = tex;
  return tex;
}

export function getHairBumpTexture(): THREE.CanvasTexture {
  if (cachedHairBump) return cachedHairBump;
  const [c, ctx] = makeCanvas(128);
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 2) {
    const v = 86 + Math.floor(Math.random() * 88);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1.5, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedHairBump = tex;
  return tex;
}

export function getSneakerTexture(): THREE.CanvasTexture {
  if (cachedSneakerMap) return cachedSneakerMap;
  const [c, ctx] = makeCanvas(128);
  ctx.fillStyle = '#1f242b';
  ctx.fillRect(0, 0, 128, 128);
  // Breathable mesh knit dots
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 8; y < 120; y += 6) {
    for (let x = 8; x < 120; x += 6) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // White athletic side stripe
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(10, 88);
  ctx.lineTo(118, 66);
  ctx.lineTo(118, 80);
  ctx.lineTo(10, 102);
  ctx.closePath();
  ctx.fill();
  // Lace eyelets
  ctx.fillStyle = '#e5e7eb';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(36 + i * 16, 20, 8, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSneakerMap = tex;
  return tex;
}

export function getDenimPantTexture(baseHex: number): THREE.CanvasTexture {
  const existing = cachedPantMaps.get(baseHex);
  if (existing) return existing;
  const [c, ctx] = makeCanvas(128);
  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 128, 128);

  // Diagonal denim twill weave
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let i = -128; i < 256; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  // Subtle worn vertical leg fading
  const fade = ctx.createLinearGradient(0, 0, 128, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0.2)');
  fade.addColorStop(0.5, 'rgba(255,255,255,0.09)');
  fade.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);

  // Top & side stitched denim seams
  ctx.strokeStyle = 'rgba(218,176,96,0.34)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(6, 128);
  ctx.moveTo(122, 0);
  ctx.lineTo(122, 128);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle knee crease & cuff shadow
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 62, 128, 5);
  ctx.fillRect(0, 114, 128, 14);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPantMaps.set(baseHex, tex);
  return tex;
}

// =============================================================================
// Cached PBR textures for realistic first-person weapons
// =============================================================================
export interface WeaponTextureSet {
  gunMetalMap: THREE.CanvasTexture;
  gunMetalBump: THREE.CanvasTexture;
  steelMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  gripMap: THREE.CanvasTexture;
  gripBump: THREE.CanvasTexture;
  paintedMetalMap: THREE.CanvasTexture;
}

let cachedWeaponTex: WeaponTextureSet | null = null;

export function getWeaponTextureSet(): WeaponTextureSet {
  if (cachedWeaponTex) return cachedWeaponTex;

  // 1. Brushed parkerized gunmetal
  const [gmC, gmCtx] = makeCanvas(256);
  const [gmbC, gmbCtx] = makeCanvas(256);
  gmCtx.fillStyle = '#293038';
  gmCtx.fillRect(0, 0, 256, 256);
  gmbCtx.fillStyle = '#787878';
  gmbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 34 + Math.floor(Math.random() * 22);
    gmCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    gmCtx.fillRect(0, y, 256, 1.5);
    const bv = 104 + Math.floor(Math.random() * 44);
    gmbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    gmbCtx.fillRect(0, y, 256, 1);
  }
  // Subtle metallic edge wear scratches
  gmCtx.strokeStyle = 'rgba(180,196,214,0.22)';
  gmCtx.lineWidth = 1;
  for (let i = 0; i < 45; i++) {
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    gmCtx.beginPath();
    gmCtx.moveTo(sx, sy);
    gmCtx.lineTo(sx + 8 + Math.random() * 28, sy + (Math.random() - 0.5) * 3);
    gmCtx.stroke();
  }
  // Machined slide serration lines & rivets
  gmCtx.fillStyle = 'rgba(8,10,14,0.45)';
  for (let x = 18; x < 72; x += 8) {
    gmCtx.fillRect(x, 12, 3, 232);
    gmbCtx.fillStyle = '#222222';
    gmbCtx.fillRect(x, 12, 3, 232);
  }
  const gunMetalMap = new THREE.CanvasTexture(gmC);
  gunMetalMap.colorSpace = THREE.SRGBColorSpace;
  const gunMetalBump = new THREE.CanvasTexture(gmbC);

  // 2. Machined brushed stainless steel
  const [stC, stCtx] = makeCanvas(256);
  stCtx.fillStyle = '#cbd5e1';
  stCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 175 + Math.floor(Math.random() * 56);
    stCtx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
    stCtx.fillRect(0, y, 256, 1.5);
  }
  stCtx.strokeStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 32; i++) {
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    stCtx.beginPath();
    stCtx.moveTo(sx, sy);
    stCtx.lineTo(sx + 20 + Math.random() * 48, sy + (Math.random() - 0.5) * 2);
    stCtx.stroke();
  }
  const steelMap = new THREE.CanvasTexture(stC);
  steelMap.colorSpace = THREE.SRGBColorSpace;

  // 3. Oiled walnut woodgrain
  const [wdC, wdCtx] = makeCanvas(256);
  const [wdbC, wdbCtx] = makeCanvas(256);
  wdCtx.fillStyle = '#6f3f21';
  wdCtx.fillRect(0, 0, 256, 256);
  wdbCtx.fillStyle = '#787878';
  wdbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const wave = Math.sin(y * 0.08) * 18;
    wdCtx.strokeStyle = y % 9 === 0 ? 'rgba(42,20,8,0.55)' : 'rgba(148,92,48,0.34)';
    wdCtx.lineWidth = y % 9 === 0 ? 2.5 : 1.5;
    wdCtx.beginPath();
    wdCtx.moveTo(0, y);
    wdCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wdCtx.stroke();

    wdbCtx.strokeStyle = y % 9 === 0 ? '#404040' : '#969696';
    wdbCtx.lineWidth = 2;
    wdbCtx.beginPath();
    wdbCtx.moveTo(0, y);
    wdbCtx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    wdbCtx.stroke();
  }
  const woodMap = new THREE.CanvasTexture(wdC);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  const woodBump = new THREE.CanvasTexture(wdbC);

  // 4. Diamond-knurled tactical grip
  const [grC, grCtx] = makeCanvas(128);
  const [grbC, grbCtx] = makeCanvas(128);
  grCtx.fillStyle = '#1d1c1b';
  grCtx.fillRect(0, 0, 128, 128);
  grbCtx.fillStyle = '#404040';
  grbCtx.fillRect(0, 0, 128, 128);
  grCtx.strokeStyle = '#33312f';
  grCtx.lineWidth = 1.5;
  grbCtx.strokeStyle = '#e0e0e0';
  grbCtx.lineWidth = 2;
  for (let i = -128; i < 256; i += 10) {
    grCtx.beginPath();
    grCtx.moveTo(i, 0);
    grCtx.lineTo(i + 128, 128);
    grCtx.moveTo(i + 128, 0);
    grCtx.lineTo(i, 128);
    grCtx.stroke();

    grbCtx.beginPath();
    grbCtx.moveTo(i, 0);
    grbCtx.lineTo(i + 128, 128);
    grbCtx.moveTo(i + 128, 0);
    grbCtx.lineTo(i, 128);
    grbCtx.stroke();
  }
  const gripMap = new THREE.CanvasTexture(grC);
  gripMap.colorSpace = THREE.SRGBColorSpace;
  gripMap.wrapS = THREE.RepeatWrapping;
  gripMap.wrapT = THREE.RepeatWrapping;
  const gripBump = new THREE.CanvasTexture(grbC);
  gripBump.wrapS = THREE.RepeatWrapping;
  gripBump.wrapT = THREE.RepeatWrapping;

  // 5. Industrial painted red metal (chainsaw / RPG / flamethrower)
  const [pmC, pmCtx] = makeCanvas(256);
  pmCtx.fillStyle = '#a81c1c';
  pmCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    pmCtx.fillStyle = 'rgba(0,0,0,0.12)';
    pmCtx.fillRect(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 14, 2 + Math.random() * 4);
  }
  pmCtx.fillStyle = 'rgba(220,226,232,0.28)';
  for (let x = 16; x < 256; x += 32) {
    pmCtx.beginPath();
    pmCtx.arc(x, 18, 3, 0, Math.PI * 2);
    pmCtx.arc(x, 238, 3, 0, Math.PI * 2);
    pmCtx.fill();
  }
  // Caution yellow stripe near lower rim
  pmCtx.fillStyle = 'rgba(234,179,8,0.86)';
  pmCtx.fillRect(0, 198, 256, 18);
  const paintedMetalMap = new THREE.CanvasTexture(pmC);
  paintedMetalMap.colorSpace = THREE.SRGBColorSpace;

  cachedWeaponTex = {
    gunMetalMap,
    gunMetalBump,
    steelMap,
    woodMap,
    woodBump,
    gripMap,
    gripBump,
    paintedMetalMap,
  };
  return cachedWeaponTex;
}
