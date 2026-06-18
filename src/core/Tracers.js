import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// 曳光弹效果池：用细圆柱连接起点与命中点，短暂淡出。
export class Tracers {
  constructor(scene, size = 48) {
    this.scene = scene;
    this.pool = [];
    this.geo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1, true);
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0 });
      const m = new THREE.Mesh(this.geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.pool.push({ mesh: m, life: 0 });
    }
  }

  spawn(from, to, color = 0xffe08a) {
    const slot = this.pool.find((s) => s.life <= 0);
    if (!slot) return;
    const m = slot.mesh;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.01) return;
    dir.normalize();
    m.position.copy(from).addScaledVector(dir, len / 2);
    m.quaternion.setFromUnitVectors(UP, dir);
    m.scale.set(1, len, 1);
    m.material.color.setHex(color);
    m.material.opacity = 0.9;
    m.visible = true;
    slot.life = 0.07;
  }

  update(dt) {
    for (const s of this.pool) {
      if (s.life > 0) {
        s.life -= dt;
        s.mesh.material.opacity = Math.max(0, s.life / 0.07) * 0.9;
        if (s.life <= 0) s.mesh.visible = false;
      }
    }
  }
}
