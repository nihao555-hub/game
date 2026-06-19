// 画质 / 操作设置：分级预设 + 用户偏好（localStorage 持久化）。
const STORE_KEY = 'efm-settings-v1';

// 各画质预设。post=后处理；ssao=环境光遮蔽；bloom=泛光；
// resolution=渲染分辨率倍率；shadowMap=阴影贴图尺寸（0=关闭）。
export const PRESETS = {
  low: {
    label: '流畅', post: false, bloom: false, ssao: false, softShadow: false,
    shadowMap: 0, resolution: 0.62, pixelRatioCap: 1, antialias: false,
    anisotropy: 1, trees: 46, grass: 0, particles: 0.4, fog: 0.012,
  },
  medium: {
    label: '均衡', post: true, bloom: true, ssao: false, softShadow: false,
    shadowMap: 1024, resolution: 0.85, pixelRatioCap: 1, antialias: true,
    anisotropy: 4, trees: 78, grass: 2200, particles: 0.75, fog: 0.0085,
  },
  high: {
    label: '高清', post: true, bloom: true, ssao: true, softShadow: true,
    shadowMap: 2048, resolution: 1, pixelRatioCap: 1.5, antialias: true,
    anisotropy: 8, trees: 120, grass: 4200, particles: 1, fog: 0.0072,
  },
  ultra: {
    label: '极致', post: true, bloom: true, ssao: true, softShadow: true,
    shadowMap: 4096, resolution: 1, pixelRatioCap: 2, antialias: true,
    anisotropy: 16, trees: 160, grass: 6500, particles: 1, fog: 0.0064,
  },
};

export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

function detectSoftware() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    return /swiftshader|software|llvmpipe|microsoft basic|mesa offscreen|angle \(google/i.test(r) && /swiftshader|software|llvmpipe/i.test(r);
  } catch (e) {
    return false;
  }
}

function autoQuality() {
  if (detectSoftware()) return 'low';
  // 真实 GPU：默认高清，移动端降一档
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '');
  return mobile ? 'medium' : 'high';
}

class SettingsManager {
  constructor() {
    this.software = detectSoftware();
    const saved = this._load();
    this.quality = saved.quality || autoQuality();
    if (!PRESETS[this.quality]) this.quality = autoQuality();
    this.sensitivity = saved.sensitivity ?? 1;     // 鼠标灵敏度倍率
    this.fov = saved.fov ?? 78;                     // 基础视场角
    this.volume = saved.volume ?? 0.7;              // 主音量
    this.invertY = saved.invertY ?? false;
    this.autoDetected = !saved.quality;
  }

  get preset() { return PRESETS[this.quality]; }

  setQuality(q) { if (PRESETS[q]) { this.quality = q; this._save(); } }
  setSensitivity(v) { this.sensitivity = v; this._save(); }
  setFov(v) { this.fov = v; this._save(); }
  setVolume(v) { this.volume = v; this._save(); }
  setInvertY(v) { this.invertY = !!v; this._save(); }

  _load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  _save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        quality: this.quality, sensitivity: this.sensitivity,
        fov: this.fov, volume: this.volume, invertY: this.invertY,
      }));
    } catch (e) { /* ignore */ }
  }
}

export const Settings = new SettingsManager();
