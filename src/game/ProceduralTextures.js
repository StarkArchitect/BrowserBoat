import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return [canvas, ctx];
}

function createAsphaltTextures() {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const rng = mulberry32(90210);

  aCtx.fillStyle = '#24272c';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);

  // Fine asphalt aggregate grain
  for (let i = 0; i < 18000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.6 + rng() * 1.4;
    const shade = 25 + Math.floor(rng() * 28);
    aCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 4})`;
    aCtx.fillRect(x, y, r, r);

    const rv = 132 + Math.floor(rng() * 78);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, r + 0.4, r + 0.4);
  }

  // Realistic longitudinal wet wheel tracks & damp lane wear (no repeating polka-dot circles!)
  const trackXs = [0.21, 0.33, 0.67, 0.79];
  for (const tx of trackXs) {
    const px = tx * size;
    const grad = aCtx.createLinearGradient(px - 28, 0, px + 28, 0);
    grad.addColorStop(0, 'rgba(14,16,20,0)');
    grad.addColorStop(0.5, 'rgba(12,14,18,0.42)');
    grad.addColorStop(1, 'rgba(14,16,20,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(px - 28, 0, 56, size);

    const rGrad = rCtx.createLinearGradient(px - 26, 0, px + 26, 0);
    rGrad.addColorStop(0, 'rgba(110,110,110,0)');
    rGrad.addColorStop(0.5, 'rgba(42,42,42,0.75)');
    rGrad.addColorStop(1, 'rgba(110,110,110,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(px - 26, 0, 52, size);
  }

  // Subtle longitudinal rain streaks in roughness & albedo
  for (let i = 0; i < 42; i++) {
    const px = rng() * size;
    const w = 8 + rng() * 24;
    const g = rCtx.createLinearGradient(px - w, 0, px + w, 0);
    g.addColorStop(0, 'rgba(70,70,70,0)');
    g.addColorStop(0.5, `rgba(38,38,38,${0.18 + rng() * 0.25})`);
    g.addColorStop(1, 'rgba(70,70,70,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(px - w, 0, w * 2, size);
  }

  // Subtle asphalt expansion seam
  aCtx.fillStyle = 'rgba(12,13,16,0.55)';
  aCtx.fillRect(0, 254, size, 2.5);
  aCtx.fillRect(0, 509, size, 2);

  // Faint diagonal skid marks
  aCtx.strokeStyle = 'rgba(10,10,12,0.28)';
  aCtx.lineWidth = 4;
  aCtx.beginPath();
  aCtx.moveTo(size * 0.58, 0);
  aCtx.bezierCurveTo(size * 0.61, size * 0.35, size * 0.56, size * 0.65, size * 0.60, size);
  aCtx.stroke();

  // Worn double yellow center line
  const drawWornLine = (xPos, w, color) => {
    aCtx.fillStyle = color;
    aCtx.fillRect(xPos, 0, w, size);
    rCtx.fillStyle = 'rgba(95,95,95,0.55)';
    rCtx.fillRect(xPos, 0, w, size);
  };
  drawWornLine(size * 0.491, 4, '#d6a428');
  drawWornLine(size * 0.504, 4, '#d6a428');

  // Outer edge white fog lines & dashed lane dividers
  drawWornLine(size * 0.045, 4, 'rgba(225,222,214,0.82)');
  drawWornLine(size * 0.948, 4, 'rgba(225,222,214,0.82)');
  aCtx.fillStyle = 'rgba(222,220,212,0.72)';
  for (let y = 18; y < size; y += 128) {
    aCtx.fillRect(size * 0.27, y, 3.5, 58);
    aCtx.fillRect(size * 0.725, y, 3.5, 58);
  }

  // Drain covers along gutters
  for (const dx of [size * 0.075, size * 0.91]) {
    aCtx.fillStyle = '#1b1d21';
    aCtx.fillRect(dx - 8, 120, 16, 26);
    aCtx.strokeStyle = '#3c4048';
    aCtx.lineWidth = 1.5;
    for (let s = 124; s < 144; s += 4) {
      aCtx.beginPath();
      aCtx.moveTo(dx - 6, s);
      aCtx.lineTo(dx + 6, s);
      aCtx.stroke();
    }
  }

  const albedo = new THREE.CanvasTexture(albedoC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.ClampToEdgeWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(roughC);
  roughness.wrapS = THREE.ClampToEdgeWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = 8;

  return { albedo, roughness };
}

function createCarbonTexture() {
  const [c, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = '#121417';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = (x + y) % 16 === 0 ? '#1d2025' : '#0f1114';
      ctx.fillRect(x, y, 6, 4);
      ctx.fillStyle = '#262a31';
      ctx.fillRect(x + 2, y + 4, 5, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function createBuildingFacadeTexture(style) {
  const [c, ctx] = makeCanvas(256, 512);
  const rng = mulberry32(style === 'artdeco' ? 111 : style === 'brick' ? 222 : 333);

  if (style === 'artdeco') {
    ctx.fillStyle = '#b9afa0';
    ctx.fillRect(0, 0, 256, 512);
    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      ctx.fillStyle = '#a39887';
      ctx.fillRect(0, y, 256, 4);
      for (let col = 0; col < 6; col++) {
        const x = 14 + col * 40;
        const lit = rng() > 0.62;
        ctx.fillStyle = lit ? '#e5b86b' : '#25313e';
        ctx.fillRect(x, y + 7, 24, 21);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(x + 2, y + 8, 6, 19);
      }
    }
  } else if (style === 'brick') {
    ctx.fillStyle = '#7b493c';
    ctx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 650; i++) {
      const v = Math.floor((rng() - 0.5) * 24);
      ctx.fillStyle = `rgb(${120 + v},${72 + v},${60 + v})`;
      ctx.fillRect(rng() * 256, rng() * 512, 12, 5);
    }
    for (let row = 0; row < 12; row++) {
      const y = 14 + row * 42;
      for (let col = 0; col < 5; col++) {
        const x = 16 + col * 48;
        ctx.fillStyle = '#d2c8ba';
        ctx.fillRect(x - 3, y - 3, 30, 32);
        const lit = rng() > 0.58;
        ctx.fillStyle = lit ? '#f0c478' : '#1e252e';
        ctx.fillRect(x, y, 24, 26);
        ctx.fillStyle = '#d2c8ba';
        ctx.fillRect(x, y + 12, 24, 2);
        ctx.fillRect(x + 11, y, 2, 26);
      }
    }
  } else {
    ctx.fillStyle = '#1c2938';
    ctx.fillRect(0, 0, 256, 512);
    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      ctx.fillStyle = '#364657';
      ctx.fillRect(0, y, 256, 4);
      for (let col = 0; col < 8; col++) {
        const x = col * 32;
        const lit = rng() > 0.68;
        ctx.fillStyle = lit ? 'rgba(248, 198, 124, 0.72)' : `rgba(${28 + Math.floor(rng() * 18)}, ${48 + Math.floor(rng() * 22)}, ${66 + Math.floor(rng() * 28)}, 0.92)`;
        ctx.fillRect(x + 2, y + 4, 28, 26);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createSoftParticleTexture(mode) {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  if (mode === 'spark') {
    g.addColorStop(0, 'rgba(255,252,230,1)');
    g.addColorStop(0.28, 'rgba(255,198,72,0.9)');
    g.addColorStop(1, 'rgba(255,95,20,0)');
  } else if (mode === 'spray') {
    g.addColorStop(0, 'rgba(232,244,252,0.85)');
    g.addColorStop(0.5, 'rgba(198,218,234,0.45)');
    g.addColorStop(1, 'rgba(180,205,224,0)');
  } else {
    g.addColorStop(0, 'rgba(218,216,214,0.75)');
    g.addColorStop(0.5, 'rgba(128,132,138,0.42)');
    g.addColorStop(1, 'rgba(64,68,76,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures() {
  const asphalt = createAsphaltTextures();
  const carbon = createCarbonTexture();
  const artDeco = createBuildingFacadeTexture('artdeco');
  const brick = createBuildingFacadeTexture('brick');
  const glassFacade = createBuildingFacadeTexture('glass');
  const sparkSprite = createSoftParticleTexture('spark');
  const spraySprite = createSoftParticleTexture('spray');
  const smokeSprite = createSoftParticleTexture('smoke');

  return {
    asphaltAlbedo: asphalt.albedo,
    asphaltRoughness: asphalt.roughness,
    carbon,
    artDeco,
    brick,
    glassFacade,
    sparkSprite,
    spraySprite,
    smokeSprite,
    dispose() {
      asphalt.albedo.dispose();
      asphalt.roughness.dispose();
      carbon.dispose();
      artDeco.dispose();
      brick.dispose();
      glassFacade.dispose();
      sparkSprite.dispose();
      spraySprite.dispose();
      smokeSprite.dispose();
    }
  };
}
