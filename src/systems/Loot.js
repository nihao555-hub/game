import * as THREE from 'three';
import { rollLoot, LOOT_TABLE } from '../data/items.js';

// 战利品容器（弹药箱/保险柜/尸体）。玩家长按搜刮后产出物品。
class Container {
  constructor(scene, x, z, kind = 'crate') {
    this.scene = scene;
    this.kind = kind;
    this.pos = new THREE.Vector3(x, 0, z);
    this.searched = false;
    this.items = null;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);

    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'body' ? 0x3a3320 : 0x4c5a3a,
      roughness: 0.85, metalness: 0.1,
    });
    const h = kind === 'body' ? 0.4 : 0.6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.6), mat);
    box.position.y = h / 2;
    box.castShadow = true; box.receiveShadow = true;
    this.group.add(box);
    this.body = box;

    // 盖子
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.62), mat);
    lid.position.set(0, h + 0.02, 0);
    this.group.add(lid);
    this.lid = lid;
    this._lidPivotZ = 0.3;

    // 未搜刮指示标记
    this.marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshBasicMaterial({ color: 0xffcf5a })
    );
    this.marker.position.y = h + 0.7;
    this.group.add(this.marker);

    scene.add(this.group);
  }

  rollContents() {
    const n = this.kind === 'body' ? 1 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 3);
    const out = [];
    for (let i = 0; i < n; i++) out.push(rollLoot());
    return out;
  }

  open() {
    this.searched = true;
    this.lid.rotation.x = -1.1;
    this.lid.position.z = 0.28;
    this.lid.position.y += 0.18;
    this.marker.visible = false;
  }

  update(dt, t) {
    if (!this.searched) {
      this.marker.rotation.y += dt * 2;
      this.marker.position.y = (this.kind === 'body' ? 0.4 : 0.6) + 0.7 + Math.sin(t * 3) * 0.08;
    }
  }
}

export class LootManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.containers = [];
    this.t = 0;
  }

  build() {
    for (const s of this.world.lootSpawns) {
      // 轻微随机偏移避免与墙重叠
      const jx = s.x + (Math.random() - 0.5) * 1.2;
      const jz = s.z + (Math.random() - 0.5) * 1.2;
      this.containers.push(new Container(this.scene, jx, jz, 'crate'));
    }
  }

  addBody(x, z) {
    const c = new Container(this.scene, x, z, 'body');
    this.containers.push(c);
    return c;
  }

  // 找到玩家附近未搜刮的最近容器
  nearest(pos, maxDist = 2.4) {
    let best = null;
    let bestD = maxDist;
    for (const c of this.containers) {
      if (c.searched) continue;
      const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  search(container) {
    if (container.searched) return [];
    const items = container.rollContents();
    container.open();
    return items;
  }

  // 给小地图用：未搜刮容器坐标
  unsearchedPoints() {
    return this.containers.filter((c) => !c.searched).map((c) => c.pos);
  }

  update(dt) {
    this.t += dt;
    for (const c of this.containers) c.update(dt, this.t);
  }
}

export { LOOT_TABLE };
