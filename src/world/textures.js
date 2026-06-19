import * as THREE from 'three';

// 程序化生成的 canvas 贴图：避免外部资源依赖，同时给 PBR 表面带来细节。
function makeCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return { c, ctx: c.getContext('2d') };
}

function fillNoise(ctx, size, base, varAmt, scale = 1) {
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (Math.random() - 0.5) * varAmt;
      img.data[i] = clamp(base[0] + n);
      img.data[i + 1] = clamp(base[1] + n);
      img.data[i + 2] = clamp(base[2] + n);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  void scale;
}
function clamp(v) { return Math.max(0, Math.min(255, v | 0)); }

function blots(ctx, size, n, color, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const r = rMin + Math.random() * (rMax - rMin);
    ctx.globalAlpha = alpha * (0.4 + Math.random() * 0.6);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function tex(canvas, repeat, aniso = 8, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

let _cache = null;

export function buildTextures(aniso = 8) {
  if (_cache) return _cache;

  // 地面：干燥泥土 + 苔藓斑块
  const ground = makeCanvas(256);
  fillNoise(ground.ctx, 256, [96, 88, 56], 26);
  blots(ground.ctx, 256, 90, '#6f6433', 4, 16, 0.25);
  blots(ground.ctx, 256, 50, '#4d5a26', 5, 20, 0.18);
  blots(ground.ctx, 256, 200, '#3b3622', 1, 3, 0.3);
  const groundBump = makeCanvas(256);
  fillNoise(groundBump.ctx, 256, [128, 128, 128], 70);

  // 混凝土
  const concrete = makeCanvas(256);
  fillNoise(concrete.ctx, 256, [140, 136, 120], 16);
  blots(concrete.ctx, 256, 40, '#6f6a5a', 2, 8, 0.2);
  crackLines(concrete.ctx, 256, 14, 'rgba(60,56,48,0.5)');
  const concreteBump = makeCanvas(256);
  fillNoise(concreteBump.ctx, 256, [128, 128, 128], 36);

  // 木材
  const wood = makeCanvas(256);
  woodGrain(wood.ctx, 256, [120, 80, 44]);
  const woodBump = makeCanvas(256);
  woodGrain(woodBump.ctx, 256, [128, 128, 128], true);

  // 波纹铁皮
  const tin = makeCanvas(256);
  corrugated(tin.ctx, 256, [150, 156, 158]);
  const tinBump = makeCanvas(256);
  corrugated(tinBump.ctx, 256, [128, 128, 128], true);

  // 锈金属
  const metal = makeCanvas(256);
  fillNoise(metal.ctx, 256, [90, 100, 92], 14);
  blots(metal.ctx, 256, 70, '#7a5230', 3, 14, 0.3);
  blots(metal.ctx, 256, 40, '#3a4038', 4, 16, 0.25);

  // 沙袋
  const sandbag = makeCanvas(256);
  fillNoise(sandbag.ctx, 256, [150, 134, 86], 18);
  blots(sandbag.ctx, 256, 60, '#b6a268', 6, 18, 0.25);

  // 屋瓦
  const roof = makeCanvas(256);
  fillNoise(roof.ctx, 256, [130, 64, 50], 14);
  shingles(roof.ctx, 256);

  _cache = {
    ground: { map: tex(ground.c, 26, aniso), bump: tex(groundBump.c, 26, aniso, false) },
    concrete: { map: tex(concrete.c, 3, aniso), bump: tex(concreteBump.c, 3, aniso, false) },
    wood: { map: tex(wood.c, 2, aniso), bump: tex(woodBump.c, 2, aniso, false) },
    tin: { map: tex(tin.c, 3, aniso), bump: tex(tinBump.c, 3, aniso, false) },
    metal: { map: tex(metal.c, 2, aniso) },
    sandbag: { map: tex(sandbag.c, 2, aniso) },
    roof: { map: tex(roof.c, 4, aniso) },
  };
  return _cache;
}

function crackLines(ctx, size, n, color) {
  ctx.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    ctx.lineWidth = 0.5 + Math.random();
    ctx.beginPath();
    let x = Math.random() * size; let y = Math.random() * size;
    ctx.moveTo(x, y);
    const segs = 3 + (Math.random() * 4 | 0);
    for (let s = 0; s < segs; s++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

function woodGrain(ctx, size, base, bump = false) {
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const y = Math.random() * size;
    const d = bump ? (Math.random() * 60 - 30) : (Math.random() * 40 - 24);
    ctx.strokeStyle = bump
      ? `rgba(${128 + d},${128 + d},${128 + d},0.5)`
      : `rgba(${base[0] + d},${base[1] + d * 0.7},${base[2] + d * 0.5},0.5)`;
    ctx.lineWidth = 0.6 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 3);
    ctx.stroke();
  }
}

function corrugated(ctx, size, base, bump = false) {
  for (let x = 0; x < size; x++) {
    const w = Math.sin(x * 0.28) * 0.5 + 0.5;
    const d = bump ? (w * 120 + 68) : 0;
    const r = bump ? d : base[0] * (0.7 + w * 0.5);
    const g = bump ? d : base[1] * (0.7 + w * 0.5);
    const b = bump ? d : base[2] * (0.7 + w * 0.5);
    ctx.fillStyle = `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
    ctx.fillRect(x, 0, 1, size);
  }
  if (!bump) blots(ctx, size, 24, '#6a4a2a', 2, 8, 0.25);
}

function shingles(ctx, size) {
  const rows = 10; const cols = 10;
  const h = size / rows; const w = size / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const off = (r % 2) * (w / 2);
      const shade = 0.8 + Math.random() * 0.4;
      ctx.fillStyle = `rgba(${130 * shade | 0},${64 * shade | 0},${50 * shade | 0},1)`;
      ctx.fillRect(c * w + off, r * h, w - 1, h - 1);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.strokeRect(c * w + off, r * h, w - 1, h - 1);
    }
  }
}

// ---------- VFX 贴图 ----------
let _soft = null;
export function softParticleTexture() {
  if (_soft) return _soft;
  const { c, ctx } = makeCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _soft = new THREE.CanvasTexture(c);
  return _soft;
}

let _hole = null;
export function bulletHoleTexture() {
  if (_hole) return _hole;
  const { c, ctx } = makeCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(10,8,6,0.95)');
  g.addColorStop(0.5, 'rgba(20,16,12,0.7)');
  g.addColorStop(0.8, 'rgba(40,34,28,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  // 中心穿孔
  ctx.fillStyle = 'rgba(0,0,0,0.95)';
  ctx.beginPath(); ctx.arc(32, 32, 6, 0, Math.PI * 2); ctx.fill();
  _hole = new THREE.CanvasTexture(c);
  return _hole;
}
