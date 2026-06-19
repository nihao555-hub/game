import * as THREE from 'three';
import { softParticleTexture, bulletHoleTexture } from '../world/textures.js';

// GPU 点精灵粒子池（CPU 积分位置/速度，按生命淡出）。
class PointPool {
  constructor(scene, capacity, blending) {
    this.capacity = capacity;
    this.parts = new Array(capacity);
    const pos = new Float32Array(capacity * 3);
    const col = new Float32Array(capacity * 3);
    const alpha = new Float32Array(capacity);
    const size = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setDrawRange(0, capacity);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTexture: { value: softParticleTexture() }, uScale: { value: 560 } },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        varying float vAlpha; varying vec3 vColor; uniform float uScale;
        void main(){
          vAlpha = aAlpha; vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (uScale / max(0.001, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uTexture; varying float vAlpha; varying vec3 vColor;
        void main(){
          if (vAlpha <= 0.001) discard;
          vec4 t = texture2D(uTexture, gl_PointCoord);
          gl_FragColor = vec4(vColor, t.a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.geo = geo;
    this._next = 0;
    scene.add(this.points);
    for (let i = 0; i < capacity; i++) this.parts[i] = { life: 0 };
  }

  spawn(p) {
    // 找空闲槽（环形）
    let idx = -1;
    for (let k = 0; k < this.capacity; k++) {
      const i = (this._next + k) % this.capacity;
      if (this.parts[i].life <= 0) { idx = i; break; }
    }
    if (idx < 0) idx = this._next;
    this._next = (idx + 1) % this.capacity;
    this.parts[idx] = p;
    return idx;
  }

  update(dt) {
    const pos = this.geo.attributes.position.array;
    const col = this.geo.attributes.aColor.array;
    const al = this.geo.attributes.aAlpha.array;
    const sz = this.geo.attributes.aSize.array;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.parts[i];
      if (p.life <= 0) { al[i] = 0; continue; }
      p.life -= dt;
      const t = 1 - Math.max(0, p.life) / p.maxLife;
      p.vx *= p.drag; p.vy *= p.drag; p.vz *= p.drag;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy = 0; p.vx *= 0.6; p.vz *= 0.6; }
      const i3 = i * 3;
      pos[i3] = p.x; pos[i3 + 1] = p.y; pos[i3 + 2] = p.z;
      col[i3] = p.r; col[i3 + 1] = p.g; col[i3 + 2] = p.b;
      sz[i] = p.size0 + (p.size1 - p.size0) * t;
      // 淡入淡出
      const fade = p.fadeIn ? Math.min(1, t / 0.15) : 1;
      al[i] = p.a0 * fade * (p.life > 0 ? Math.min(1, (p.life / p.maxLife) / 0.6) : 0);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }

  setScale(v) { this.points.material.uniforms.uScale.value = v; }
}

export class VFX {
  constructor(scene, scale = 1) {
    this.scene = scene;
    this.scale = scale;
    const add = Math.max(80, Math.floor(520 * scale));
    const alp = Math.max(60, Math.floor(420 * scale));
    this.sparks = new PointPool(scene, add, THREE.AdditiveBlending);
    this.smoke = new PointPool(scene, alp, THREE.NormalBlending);

    // 弹孔贴花池
    this.decals = [];
    const holeMat = new THREE.MeshBasicMaterial({
      map: bulletHoleTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, opacity: 1,
    });
    const decalCount = Math.max(16, Math.floor(48 * scale));
    for (let i = 0; i < decalCount; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), holeMat.clone());
      m.visible = false; m.renderOrder = 5;
      scene.add(m);
      this.decals.push({ mesh: m, life: 0 });
    }
    this._decalNext = 0;

    // 弹壳池
    this.shells = [];
    const shellGeo = new THREE.BoxGeometry(0.018, 0.018, 0.05);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xc8a23a, metalness: 0.9, roughness: 0.35, emissive: 0x1a1404 });
    const shellCount = Math.max(10, Math.floor(28 * scale));
    for (let i = 0; i < shellCount; i++) {
      const m = new THREE.Mesh(shellGeo, shellMat);
      m.visible = false; m.castShadow = false;
      scene.add(m);
      this.shells.push({ mesh: m, life: 0, vx: 0, vy: 0, vz: 0, av: 0 });
    }
    this._shellNext = 0;
  }

  setRenderHeight(h) {
    const s = h * 0.5;
    this.sparks.setScale(s); this.smoke.setScale(s);
  }

  _spark(x, y, z, dir, spread, n, color, speed) {
    for (let i = 0; i < n; i++) {
      const vx = dir.x * speed + (Math.random() - 0.5) * spread;
      const vy = dir.y * speed + (Math.random() - 0.5) * spread + speed * 0.3;
      const vz = dir.z * speed + (Math.random() - 0.5) * spread;
      this.sparks.spawn({
        x, y, z, vx, vy, vz, grav: 9, drag: 0.92,
        life: 0.18 + Math.random() * 0.22, maxLife: 0.4,
        size0: 0.12 + Math.random() * 0.08, size1: 0.02,
        r: color[0], g: color[1], b: color[2], a0: 1, floor: undefined,
      });
    }
  }

  _puff(x, y, z, dir, n, color, life, size, drift) {
    for (let i = 0; i < n; i++) {
      this.smoke.spawn({
        x: x + (Math.random() - 0.5) * 0.1, y, z: z + (Math.random() - 0.5) * 0.1,
        vx: dir.x * drift + (Math.random() - 0.5) * 0.4,
        vy: 0.4 + Math.random() * 0.5,
        vz: dir.z * drift + (Math.random() - 0.5) * 0.4,
        grav: -0.2, drag: 0.94,
        life: life * (0.7 + Math.random() * 0.6), maxLife: life,
        size0: size * (0.5 + Math.random() * 0.4), size1: size * (1.8 + Math.random()),
        r: color[0], g: color[1], b: color[2], a0: 0.5, fadeIn: true,
      });
    }
  }

  impact(point, normal, surface = 'concrete') {
    const dir = normal.clone();
    const sparkColor = [1.0, 0.7, 0.25];
    this._spark(point.x, point.y, point.z, dir, 2.4, 8, sparkColor, 3.2);
    const dust = surface === 'ground' ? [0.45, 0.4, 0.3] : surface === 'wood' ? [0.4, 0.28, 0.16] : [0.62, 0.6, 0.56];
    this._puff(point.x, point.y, point.z, dir, 3, dust, 0.7, 0.5, 0.6);
    this._decal(point, normal);
  }

  blood(point, dir) {
    const d = dir.clone().normalize();
    for (let i = 0; i < 14; i++) {
      const vx = d.x * 3 + (Math.random() - 0.5) * 3;
      const vy = (Math.random() - 0.2) * 3 + 1;
      const vz = d.z * 3 + (Math.random() - 0.5) * 3;
      this.smoke.spawn({
        x: point.x, y: point.y, z: point.z, vx, vy, vz, grav: 11, drag: 0.9,
        life: 0.3 + Math.random() * 0.3, maxLife: 0.6,
        size0: 0.12, size1: 0.04, r: 0.5, g: 0.03, b: 0.02, a0: 0.95,
      });
    }
    this._puff(point.x, point.y + 0.1, point.z, d, 3, [0.32, 0.02, 0.02], 0.5, 0.35, 0.4);
  }

  muzzle(pos, dir) {
    this._spark(pos.x, pos.y, pos.z, dir, 1.2, 5, [1.0, 0.85, 0.45], 5.5);
    this._puff(pos.x, pos.y, pos.z, dir, 2, [0.6, 0.58, 0.52], 0.55, 0.4, 1.4);
  }

  ejectShell(pos, rightDir, upDir) {
    const slot = this.shells[this._shellNext];
    this._shellNext = (this._shellNext + 1) % this.shells.length;
    const m = slot.mesh;
    m.position.copy(pos);
    m.visible = true;
    slot.life = 1.4;
    slot.vx = rightDir.x * 2.2 + upDir.x * 1.0 + (Math.random() - 0.5);
    slot.vy = 1.8 + Math.random();
    slot.vz = rightDir.z * 2.2 + upDir.z * 1.0 + (Math.random() - 0.5);
    slot.av = (Math.random() - 0.5) * 20;
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  }

  _decal(point, normal) {
    const slot = this.decals[this._decalNext];
    this._decalNext = (this._decalNext + 1) % this.decals.length;
    const m = slot.mesh;
    m.position.copy(point).addScaledVector(normal, 0.012);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    m.quaternion.copy(q);
    m.rotateZ(Math.random() * Math.PI);
    const s = 0.7 + Math.random() * 0.7;
    m.scale.set(s, s, s);
    m.material.opacity = 1;
    m.visible = true;
    slot.life = 14;
  }

  update(dt) {
    this.sparks.update(dt);
    this.smoke.update(dt);
    for (const s of this.shells) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vy -= 16 * dt;
      const m = s.mesh;
      m.position.x += s.vx * dt; m.position.y += s.vy * dt; m.position.z += s.vz * dt;
      m.rotation.x += s.av * dt; m.rotation.z += s.av * 0.6 * dt;
      if (m.position.y < 0.02) { m.position.y = 0.02; s.vy *= -0.35; s.vx *= 0.5; s.vz *= 0.5; }
      if (s.life <= 0.3) m.scale.setScalar(Math.max(0.01, s.life / 0.3));
      if (s.life <= 0) { m.visible = false; m.scale.setScalar(1); }
    }
    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life < 2) d.mesh.material.opacity = d.life / 2;
      if (d.life <= 0) d.mesh.visible = false;
    }
  }
}
