import * as THREE from 'three';
import { Colliders } from './colliders.js';

// 构建"逃离缅甸"战区地图：丛林边缘的村镇，含建筑、掩体、撤离点。
export class World {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.lowPerf = !!opts.lowPerf;
    this.colliders = new Colliders();
    this.solids = [];          // 供子弹射线检测的实体网格
    this.lootSpawns = [];      // 战利品容器生成点 {x,z}
    this.enemySpawns = [];     // 敌人生成点 {x,z}
    this.extractZones = [];    // 撤离点
    this.playerSpawn = new THREE.Vector3(-58, 0, -58);
    this.size = 150;
    this._mats = this._materials();
  }

  _materials() {
    // 使用 MeshLambertMaterial：在软件渲染（SwiftShader）下比 PBR 快得多，
    // 低多边形风格下视觉差异很小。
    const L = (color) => new THREE.MeshLambertMaterial({ color });
    return {
      ground: L(0x5a5436),
      road: L(0x3f3b30),
      concrete: L(0x8a8473),
      concreteDark: L(0x6f6a5a),
      wood: L(0x6e4a2c),
      woodDark: L(0x4d3420),
      roof: L(0x7a3b2e),
      tin: L(0x9aa0a0),
      gold: new THREE.MeshLambertMaterial({ color: 0xc8a24a, emissive: 0x4a3608, emissiveIntensity: 0.5 }),
      sandbag: L(0x8d7d4f),
      crate: L(0x7d6233),
      barrel: L(0x3f5135),
      metal: L(0x556052),
      foliage: L(0x39521f),
      trunk: L(0x4a3422),
      wall: L(0x756f5c),
    };
  }

  build() {
    this._sky();
    this._lights();
    this._ground();
    this._perimeter();
    this._roads();
    this._village();
    this._pagoda();
    this._market();
    this._cover();
    this._jungle();
    this._extracts();
    this._spawns();
    return this;
  }

  _sky() {
    this.scene.background = new THREE.Color(0x9fae8f);
    this.scene.fog = new THREE.FogExp2(0x9fae8f, 0.0085);
  }

  _lights() {
    const hemi = new THREE.HemisphereLight(0xcfd6b5, 0x4a4530, 0.85);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1cf, 1.15);
    sun.position.set(60, 90, 30);
    sun.castShadow = !this.lowPerf;
    sun.shadow.mapSize.set(1024, 1024);
    const s = 110;
    sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
    sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight(0x40432f, 0.4));
  }

  _ground() {
    const half = this.size / 2;
    const geo = new THREE.PlaneGeometry(this.size, this.size, 1, 1);
    const m = new THREE.Mesh(geo, this._mats.ground);
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    this.scene.add(m);
    this.solids.push(m);
    void half;
  }

  // 在 (cx,cz) 放置一个长方体，登记碰撞 + 加入实体列表
  _box(cx, cy, cz, w, h, d, mat, { solid = true, collide = true, shadow = true } = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    if (shadow) { mesh.castShadow = true; mesh.receiveShadow = true; }
    this.scene.add(mesh);
    if (solid) this.solids.push(mesh);
    if (collide) this.colliders.addFromCenter(cx, cz, w, d);
    return mesh;
  }

  _perimeter() {
    const half = this.size / 2;
    const h = 6;
    const t = 1.5;
    const mat = this._mats.wall;
    this._box(0, h / 2, -half, this.size, h, t, mat);
    this._box(0, h / 2, half, this.size, h, t, mat);
    this._box(-half, h / 2, 0, t, h, this.size, mat);
    this._box(half, h / 2, 0, t, h, this.size, mat);
  }

  _roads() {
    const road = (cx, cz, w, d) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this._mats.road);
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, 0.02, cz);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    road(0, 0, 12, this.size - 10);
    road(0, 0, this.size - 10, 12);
  }

  // 一栋带门洞的建筑
  _building(cx, cz, w, d, h, mat, roofMat, doorSide = 'south') {
    const t = 0.6;
    const door = 3.4;
    const wallH = h;
    const segs = {
      north: { along: 'x', z: cz - d / 2, len: w, fixed: cx },
      south: { along: 'x', z: cz + d / 2, len: w, fixed: cx },
      west: { along: 'z', x: cx - w / 2, len: d, fixed: cz },
      east: { along: 'z', x: cx + w / 2, len: d, fixed: cz },
    };
    for (const side of ['north', 'south', 'west', 'east']) {
      const s = segs[side];
      if (s.along === 'x') {
        if (side === doorSide) {
          const half = (s.len - door) / 2;
          this._box(cx - (door / 2 + half / 2), wallH / 2, s.z, half, wallH, t, mat);
          this._box(cx + (door / 2 + half / 2), wallH / 2, s.z, half, wallH, t, mat);
        } else {
          this._box(cx, wallH / 2, s.z, s.len, wallH, t, mat);
        }
      } else {
        if (side === doorSide) {
          const half = (s.len - door) / 2;
          this._box(s.x, wallH / 2, cz - (door / 2 + half / 2), t, wallH, half, mat);
          this._box(s.x, wallH / 2, cz + (door / 2 + half / 2), t, wallH, half, mat);
        } else {
          this._box(s.x, wallH / 2, cz, t, wallH, s.len, mat);
        }
      }
    }
    // 屋顶（不登记碰撞，避免子弹被顶面挡住低处目标）
    this._box(cx, wallH + 0.15, cz, w + 0.6, 0.3, d + 0.6, roofMat, { collide: false });
    // 室内战利品点
    this.lootSpawns.push({ x: cx, z: cz });
  }

  _village() {
    const m = this._mats;
    this._building(-30, -28, 14, 12, 5, m.concrete, m.roof, 'south');
    this._building(-12, -34, 12, 10, 4.5, m.concreteDark, m.tin, 'east');
    this._building(-34, 4, 12, 14, 5, m.wood, m.roof, 'east');
    this._building(-14, 10, 10, 10, 4, m.concrete, m.tin, 'north');
    this._building(28, -30, 16, 14, 6, m.concrete, m.roof, 'west');
    this._building(34, 6, 12, 12, 4.5, m.woodDark, m.tin, 'west');
    this._building(14, 30, 14, 12, 5, m.concreteDark, m.roof, 'north');
    this._building(-26, 32, 12, 10, 4.5, m.wood, m.tin, 'north');
  }

  // 中央金顶佛塔（缅甸地标），作为可绕行的高大掩体
  _pagoda() {
    const m = this._mats;
    const base = this._box(0, 1.5, 0, 16, 3, 16, m.concrete);
    void base;
    this._box(0, 4, 0, 11, 2, 11, m.concrete);
    // 锥形金顶
    const cone = new THREE.Mesh(new THREE.ConeGeometry(6.5, 14, 16), m.gold);
    cone.position.set(0, 12, 0);
    cone.castShadow = true;
    this.scene.add(cone);
    this.solids.push(cone);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 12), m.gold);
    tip.position.set(0, 19.5, 0);
    this.scene.add(tip);
    this.lootSpawns.push({ x: 0, z: 6.5 });
    this.lootSpawns.push({ x: 0, z: -6.5 });
  }

  // 集市棚区：成排的简易摊位（顶棚 + 立柱），柱子作为掩体
  _market() {
    const m = this._mats;
    const startX = 8;
    const startZ = 18;
    for (let i = 0; i < 3; i++) {
      const cx = startX + i * 7;
      const cz = startZ;
      // 立柱
      this._box(cx - 2.5, 2, cz - 2, 0.4, 4, 0.4, m.wood);
      this._box(cx + 2.5, 2, cz - 2, 0.4, 4, 0.4, m.wood);
      this._box(cx - 2.5, 2, cz + 2, 0.4, 4, 0.4, m.wood);
      this._box(cx + 2.5, 2, cz + 2, 0.4, 4, 0.4, m.wood);
      // 顶棚
      this._box(cx, 4.2, cz, 6, 0.2, 5, m.tin, { collide: false });
      // 摊位货箱
      this._box(cx, 0.6, cz, 4.5, 1.2, 1.2, m.crate);
      this.lootSpawns.push({ x: cx, z: cz });
    }
  }

  _cover() {
    const m = this._mats;
    // 沙袋墙
    const sandWall = (cx, cz, w, d) => {
      this._box(cx, 0.6, cz, w, 1.2, d, m.sandbag);
      this.lootSpawns.push({ x: cx, z: cz + (d > w ? 0 : 1.6) });
    };
    sandWall(-6, -10, 8, 1.4);
    sandWall(10, -8, 1.4, 8);
    sandWall(-2, 16, 6, 1.4);
    sandWall(20, 18, 1.4, 7);
    sandWall(-20, -6, 1.4, 7);

    // 木箱堆
    const crateStack = (cx, cz) => {
      this._box(cx, 0.75, cz, 1.5, 1.5, 1.5, m.crate);
      this._box(cx + 1.6, 0.75, cz, 1.5, 1.5, 1.5, m.crate);
      this._box(cx + 0.8, 2.0, cz, 1.5, 1.5, 1.5, m.crate, { collide: false });
      this.lootSpawns.push({ x: cx + 0.8, z: cz });
    };
    crateStack(40, -10);
    crateStack(-44, 20);
    crateStack(18, -22);
    crateStack(-40, -16);

    // 油桶
    const barrels = [[6, 6], [-8, 8], [44, 16], [-46, -2], [22, -14], [-18, 26], [38, 28]];
    for (const [bx, bz] of barrels) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.6, 12), m.barrel);
      mesh.position.set(bx, 0.8, bz);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.solids.push(mesh);
      this.colliders.addFromCenter(bx, bz, 1.2, 1.2);
    }

    // 废弃卡车（货箱当掩体 + 战利品）
    const trucks = [[46, -34], [-48, 38], [40, 40]];
    for (const [tx, tz] of trucks) {
      this._box(tx, 1.2, tz, 4, 2.4, 7, m.metal);
      this._box(tx, 1.0, tz - 4.5, 3.2, 2, 2.5, m.concreteDark);
      this.lootSpawns.push({ x: tx, z: tz });
    }
  }

  _jungle() {
    const m = this._mats;
    const half = this.size / 2 - 6;
    const tree = (x, z) => {
      const h = 6 + Math.random() * 4;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, h, 7), m.trunk);
      trunk.position.set(x, h / 2, z);
      trunk.castShadow = true;
      this.scene.add(trunk);
      this.solids.push(trunk);
      this.colliders.addFromCenter(x, z, 1, 1);
      const r = 2.6 + Math.random() * 1.5;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), m.foliage);
      crown.position.set(x, h + r * 0.4, z);
      crown.castShadow = true;
      this.scene.add(crown);
    };
    // 沿边缘成片种树
    const treeCount = this.lowPerf ? 42 : 90;
    for (let i = 0; i < treeCount; i++) {
      let x, z;
      const edge = Math.random();
      if (edge < 0.5) {
        x = (Math.random() * 2 - 1) * half;
        z = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 22);
      } else {
        z = (Math.random() * 2 - 1) * half;
        x = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 22);
      }
      // 远离中心村镇
      if (Math.hypot(x, z) < 40) continue;
      tree(x, z);
    }
  }

  _extracts() {
    const defs = [
      { x: 60, z: 60, name: '东南撤离点 · 河岸' },
      { x: -62, z: 58, name: '西南撤离点 · 林道' },
      { x: 58, z: -62, name: '东北撤离点 · 公路' },
    ];
    for (const d of defs) {
      const r = 4;
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.1, 32),
        new THREE.MeshBasicMaterial({ color: 0x7fa650, transparent: true, opacity: 0.35 })
      );
      ring.position.set(d.x, 0.06, d.z);
      this.scene.add(ring);
      // 光柱
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.9, r * 0.9, 30, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x9bd36a, transparent: true, opacity: 0.12, side: THREE.DoubleSide })
      );
      beam.position.set(d.x, 15, d.z);
      this.scene.add(beam);
      // 烟雾标记柱
      this._box(d.x, 1, d.z - r + 0.5, 0.3, 2, 0.3, this._mats.gold, { collide: false, solid: false });
      this.extractZones.push({ x: d.x, z: d.z, r, name: d.name, ring, beam, _t: 0 });
    }
  }

  _spawns() {
    // 敌人生成点：散布在村镇各处
    this.enemySpawns = [
      { x: 30, z: -30 }, { x: -30, z: 4 }, { x: 14, z: 30 },
      { x: -26, z: 32 }, { x: 28, z: 6 }, { x: 0, z: 20 },
      { x: -34, z: -28 }, { x: 40, z: 40 }, { x: -48, z: 38 },
      { x: 46, z: -34 }, { x: 8, z: -22 }, { x: -44, z: 20 },
    ];
    // 额外散落的战利品点
    const extra = [
      [50, 0], [-52, 0], [0, 50], [0, -52], [52, 50], [-54, -48],
      [24, -44], [-30, 48], [48, 24], [-22, -42],
    ];
    for (const [x, z] of extra) this.lootSpawns.push({ x, z });
  }

  // 撤离点呼吸动画
  update(dt) {
    for (const z of this.extractZones) {
      z._t += dt;
      const s = 1 + Math.sin(z._t * 2) * 0.06;
      z.ring.scale.set(s, 1, s);
      z.beam.rotation.y += dt * 0.3;
    }
  }
}
