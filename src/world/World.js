import * as THREE from 'three';
import { Colliders } from './colliders.js';
import { createSky } from './Sky.js';
import { buildTextures } from './textures.js';

// 构建"逃离缅甸"战区地图：黄昏丛林边缘的村镇，含建筑、掩体、撤离点。
export class World {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.preset = opts.preset || { shadowMap: 0, trees: 46, grass: 0, anisotropy: 1, fog: 0.012 };
    this.lowPerf = !this.preset.post;
    this.colliders = new Colliders();
    this.solids = [];          // 供子弹射线检测的实体网格
    this.lootSpawns = [];      // 战利品容器生成点 {x,z}
    this.enemySpawns = [];     // 敌人生成点 {x,z}
    this.extractZones = [];    // 撤离点
    this.lanterns = [];        // 夜灯（闪烁）
    this.swayers = [];         // 随风摆动的树冠
    this.playerSpawn = new THREE.Vector3(-58, 0, -58);
    this.size = 150;
    this.tex = buildTextures(this.preset.anisotropy || 8);
    this._mats = this._materials();
  }

  _materials() {
    const T = this.tex;
    // 中/高画质用 PBR（Standard），流畅档用更省的 Lambert（软件渲染也能跑）。
    const usePBR = !!this.preset.post;
    const std = (opts) => {
      if (usePBR) return new THREE.MeshStandardMaterial(opts);
      const o = { ...opts };
      delete o.roughness; delete o.metalness;
      return new THREE.MeshLambertMaterial(o);
    };
    return {
      ground: std({ map: T.ground.map, bumpMap: T.ground.bump, bumpScale: 0.5, roughness: 1, metalness: 0, color: 0x9a9270 }),
      road: std({ color: 0x4a4638, roughness: 1, metalness: 0 }),
      concrete: std({ map: T.concrete.map, bumpMap: T.concrete.bump, bumpScale: 0.25, roughness: 0.92, metalness: 0, color: 0xb8b2a0 }),
      concreteDark: std({ map: T.concrete.map, bumpMap: T.concrete.bump, bumpScale: 0.25, roughness: 0.95, metalness: 0, color: 0x8a8474 }),
      wood: std({ map: T.wood.map, bumpMap: T.wood.bump, bumpScale: 0.4, roughness: 0.9, metalness: 0, color: 0xa9794a }),
      woodDark: std({ map: T.wood.map, bumpMap: T.wood.bump, bumpScale: 0.4, roughness: 0.95, metalness: 0, color: 0x6f4d2c }),
      roof: std({ map: T.roof.map, roughness: 0.85, metalness: 0, color: 0xb05a44 }),
      tin: std({ map: T.tin.map, bumpMap: T.tin.bump, bumpScale: 0.5, roughness: 0.6, metalness: 0.6, color: 0xb6bcbe }),
      gold: std({ color: 0xd9b04a, roughness: 0.28, metalness: 0.95, emissive: 0x6a4e12, emissiveIntensity: 0.55 }),
      sandbag: std({ map: T.sandbag.map, roughness: 1, metalness: 0, color: 0xbaa56a }),
      crate: std({ map: T.wood.map, bumpMap: T.wood.bump, bumpScale: 0.3, roughness: 0.92, metalness: 0, color: 0x9a7a40 }),
      barrel: std({ map: T.metal.map, roughness: 0.55, metalness: 0.7, color: 0x4f6347 }),
      metal: std({ map: T.metal.map, roughness: 0.5, metalness: 0.75, color: 0x6c7468 }),
      foliage: std({ color: 0x37501d, roughness: 1, metalness: 0, flatShading: true }),
      foliageLight: std({ color: 0x47632a, roughness: 1, metalness: 0, flatShading: true }),
      trunk: std({ map: T.wood.map, roughness: 1, metalness: 0, color: 0x4a3422 }),
      wall: std({ map: T.concrete.map, bumpMap: T.concrete.bump, bumpScale: 0.25, roughness: 0.95, metalness: 0, color: 0x8f8975 }),
      dark: std({ color: 0x14140f, roughness: 1, metalness: 0 }),
      tarp: std({ color: 0x4d5a3a, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
      rock: std({ color: 0x6b675b, roughness: 1, metalness: 0, flatShading: true }),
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
    this._rocks();
    this._jungle();
    this._grass();
    this._extracts();
    this._spawns();
    return this;
  }

  _sky() {
    const { sunDir } = createSky(this.scene, {});
    this.sunDir = sunDir;
    const fogColor = new THREE.Color(0xc9a878);
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), this.preset.fog || 0.0085);
  }

  _lights() {
    const hemi = new THREE.HemisphereLight(0xbcd0e8, 0x4a3c24, 0.55);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd9a0, 2.6);
    const d = this.sunDir ? this.sunDir.clone() : new THREE.Vector3(0.4, 0.6, 0.3);
    sun.position.copy(d).multiplyScalar(120);
    sun.castShadow = this.preset.shadowMap > 0;
    if (sun.castShadow) {
      const sm = this.preset.shadowMap;
      sun.shadow.mapSize.set(sm, sm);
      const s = 110;
      sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
      sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
      sun.shadow.camera.near = 1; sun.shadow.camera.far = 360;
      sun.shadow.bias = -0.0003;
      sun.shadow.normalBias = 0.04;
    }
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    // 暖色补光，呼应黄昏
    this.scene.add(new THREE.AmbientLight(0x3a3320, 0.35));
  }

  _ground() {
    const geo = new THREE.PlaneGeometry(this.size, this.size, 1, 1);
    const m = new THREE.Mesh(geo, this._mats.ground);
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    this.scene.add(m);
    this.solids.push(m);
  }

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
    // 角楼
    for (const [sx, sz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
      this._box(sx, 4, sz, 4, 8, 4, this._mats.concreteDark);
    }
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

  // 一栋带门洞与窗洞的建筑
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
          this._box(cx, wallH - 0.6, s.z, door, 1.2, t, mat); // 门楣
        } else {
          this._box(cx, wallH / 2, s.z, s.len, wallH, t, mat);
          this._windowHole(cx, wallH * 0.55, s.z, 'x', s.len);
        }
      } else {
        if (side === doorSide) {
          const half = (s.len - door) / 2;
          this._box(s.x, wallH / 2, cz - (door / 2 + half / 2), t, wallH, half, mat);
          this._box(s.x, wallH / 2, cz + (door / 2 + half / 2), t, wallH, half, mat);
          this._box(s.x, wallH - 0.6, cz, t, 1.2, door, mat);
        } else {
          this._box(s.x, wallH / 2, cz, t, wallH, s.len, mat);
          this._windowHole(s.x, wallH * 0.55, cz, 'z', s.len);
        }
      }
    }
    // 屋顶（不登记碰撞）
    this._box(cx, wallH + 0.15, cz, w + 0.6, 0.3, d + 0.6, roofMat, { collide: false });
    this.lootSpawns.push({ x: cx, z: cz });
  }

  // 暗色窗格（视觉细节，不碰撞）
  _windowHole(cx, cy, cz, axis, len) {
    if (len < 6) return;
    const ww = 1.4, wh = 1.2;
    const off = len * 0.22;
    const positions = [-off, off];
    for (const o of positions) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? ww : 0.2, wh, axis === 'x' ? 0.2 : ww), this._mats.dark);
      m.position.set(axis === 'x' ? cx + o : cx, cy, axis === 'x' ? cz : cz + o);
      this.scene.add(m);
    }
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
    // 街灯（黄昏发光，触发泛光）
    for (const [lx, lz] of [[-6, -2], [8, 2], [-2, 22], [22, -4], [-22, 12], [16, 16]]) {
      this._streetLamp(lx, lz);
    }
  }

  _streetLamp(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5, 8), this._mats.metal);
    pole.position.set(x, 2.5, z);
    pole.castShadow = true;
    this.scene.add(pole);
    this.colliders.addFromCenter(x, z, 0.5, 0.5);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb24a, emissiveIntensity: 2.2 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), bulbMat);
    bulb.position.set(x, 5, z);
    this.scene.add(bulb);
    const light = new THREE.PointLight(0xffb14a, 6, 16, 2);
    light.position.set(x, 5, z);
    this.scene.add(light);
    this.lanterns.push({ light, bulb, base: 6, mat: bulbMat, t: Math.random() * 6 });
  }

  // 中央金顶佛塔（缅甸地标）
  _pagoda() {
    const m = this._mats;
    this._box(0, 1.5, 0, 18, 3, 18, m.concrete);
    this._box(0, 4, 0, 13, 2, 13, m.concreteDark);
    this._box(0, 5.6, 0, 9, 1.4, 9, m.concrete);
    // 多层锥顶
    const tiers = [[6.8, 6, 8], [5.2, 5, 12.5], [3.6, 5, 17], [2.2, 4, 21]];
    for (const [r, h, y] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), m.gold);
      cone.position.set(0, y, 0);
      cone.castShadow = true;
      this.scene.add(cone);
      if (r > 4) this.solids.push(cone);
    }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1.0, 14, 14), m.gold);
    tip.position.set(0, 23.4, 0);
    this.scene.add(tip);
    // 塔基四角灯
    for (const [sx, sz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffcf7a, emissive: 0xff9a30, emissiveIntensity: 2.4 });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bulbMat);
      b.position.set(sx, 3.4, sz);
      this.scene.add(b);
      this.lanterns.push({ bulb: b, mat: bulbMat, base: 0, t: Math.random() * 6 });
    }
    this.lootSpawns.push({ x: 0, z: 7.5 });
    this.lootSpawns.push({ x: 0, z: -7.5 });
  }

  _market() {
    const m = this._mats;
    const startX = 8;
    const startZ = 18;
    for (let i = 0; i < 3; i++) {
      const cx = startX + i * 7;
      const cz = startZ;
      this._box(cx - 2.5, 2, cz - 2, 0.4, 4, 0.4, m.wood);
      this._box(cx + 2.5, 2, cz - 2, 0.4, 4, 0.4, m.wood);
      this._box(cx - 2.5, 2, cz + 2, 0.4, 4, 0.4, m.wood);
      this._box(cx + 2.5, 2, cz + 2, 0.4, 4, 0.4, m.wood);
      // 帆布顶棚（双面，略倾斜）
      const tarp = new THREE.Mesh(new THREE.BoxGeometry(6, 0.12, 5), m.tarp);
      tarp.position.set(cx, 4.2, cz);
      tarp.rotation.z = 0.05;
      tarp.castShadow = true;
      this.scene.add(tarp);
      this._box(cx, 0.6, cz, 4.5, 1.2, 1.2, m.crate);
      this.lootSpawns.push({ x: cx, z: cz });
    }
  }

  _cover() {
    const m = this._mats;
    const sandWall = (cx, cz, w, d) => {
      // 用多个圆角块堆出沙袋墙
      const n = Math.max(2, Math.round((w > d ? w : d) / 1.1));
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        const bx = cx + (w > d ? t * w : 0);
        const bz = cz + (w > d ? 0 : t * d);
        const bag = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), m.sandbag);
        bag.scale.set(0.9, 0.6, 0.9);
        bag.position.set(bx, 0.5, bz);
        bag.castShadow = true; bag.receiveShadow = true;
        this.scene.add(bag);
        this.solids.push(bag);
      }
      this.colliders.addFromCenter(cx, cz, w + 0.4, d + 0.4);
      this.lootSpawns.push({ x: cx, z: cz + (d > w ? 0 : 1.6) });
    };
    sandWall(-6, -10, 8, 1.4);
    sandWall(10, -8, 1.4, 8);
    sandWall(-2, 16, 6, 1.4);
    sandWall(20, 18, 1.4, 7);
    sandWall(-20, -6, 1.4, 7);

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

    const barrels = [[6, 6], [-8, 8], [44, 16], [-46, -2], [22, -14], [-18, 26], [38, 28]];
    for (const [bx, bz] of barrels) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.6, 14), m.barrel);
      mesh.position.set(bx, 0.8, bz);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.solids.push(mesh);
      this.colliders.addFromCenter(bx, bz, 1.2, 1.2);
    }

    const trucks = [[46, -34], [-48, 38], [40, 40]];
    for (const [tx, tz] of trucks) {
      this._box(tx, 1.2, tz, 4, 2.4, 7, m.metal);
      this._box(tx, 1.0, tz - 4.5, 3.2, 2, 2.5, m.concreteDark);
      // 轮子
      for (const wz of [-2.4, 0, 2.4]) {
        for (const wx of [-1.9, 1.9]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 12), this._mats.dark);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(tx + wx, 0.7, tz + wz);
          this.scene.add(wheel);
        }
      }
      this.lootSpawns.push({ x: tx, z: tz });
    }
  }

  _rocks() {
    const m = this._mats.rock;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 38;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.hypot(x, z) < 22) continue;
      const s = 0.6 + Math.random() * 1.4;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), m);
      rock.position.set(x, s * 0.4, z);
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      rock.castShadow = true; rock.receiveShadow = true;
      this.scene.add(rock);
      if (s > 0.9) { this.solids.push(rock); this.colliders.addFromCenter(x, z, s * 1.4, s * 1.4); }
    }
  }

  _jungle() {
    const m = this._mats;
    const half = this.size / 2 - 6;
    const tree = (x, z) => {
      const h = 7 + Math.random() * 5;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.65, h, 8), m.trunk);
      trunk.position.set(x, h / 2, z);
      trunk.castShadow = true; trunk.receiveShadow = true;
      this.scene.add(trunk);
      this.solids.push(trunk);
      this.colliders.addFromCenter(x, z, 1, 1);
      // 多层树冠
      const crownGroup = new THREE.Group();
      const layers = 2 + (Math.random() * 2 | 0);
      for (let l = 0; l < layers; l++) {
        const r = (3.0 - l * 0.5) + Math.random();
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(r, 0),
          Math.random() < 0.5 ? m.foliage : m.foliageLight,
        );
        crown.position.set((Math.random() - 0.5) * 1.2, h + l * 1.6, (Math.random() - 0.5) * 1.2);
        crown.castShadow = true;
        crownGroup.add(crown);
      }
      this.scene.add(crownGroup);
      if (this.swayers.length < 40) this.swayers.push({ obj: crownGroup, base: crownGroup.position.x, t: Math.random() * 6, amp: 0.05 + Math.random() * 0.05 });
    };
    const treeCount = this.preset.trees || 46;
    for (let i = 0; i < treeCount; i++) {
      let x, z;
      const edge = Math.random();
      if (edge < 0.5) {
        x = (Math.random() * 2 - 1) * half;
        z = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 24);
      } else {
        z = (Math.random() * 2 - 1) * half;
        x = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 24);
      }
      if (Math.hypot(x, z) < 38) continue;
      tree(x, z);
    }
  }

  // 实例化草丛
  _grass() {
    const count = this.preset.grass || 0;
    if (count <= 0) return;
    const hw = 0.06, h = 0.55;
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute([
      -hw, 0, 0, hw, 0, 0, 0, h, 0,
    ], 3));
    blade.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x4f6a2c, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(blade, mat, count);
    mesh.castShadow = false; mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const half = this.size / 2 - 4;
    let placed = 0;
    for (let i = 0; i < count; i++) {
      const x = (Math.random() * 2 - 1) * half;
      const z = (Math.random() * 2 - 1) * half;
      const dc = Math.hypot(x, z);
      if (dc < 10) continue;                       // 中心广场不长草
      if (Math.abs(x) < 6.5 || Math.abs(z) < 6.5) continue; // 让出主路
      dummy.position.set(x, 0, z);
      dummy.rotation.y = Math.random() * Math.PI;
      const s = 0.6 + Math.random() * 0.9;
      dummy.scale.set(s, s * (0.7 + Math.random() * 0.8), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      color.setHSL(0.22 + Math.random() * 0.08, 0.5, 0.26 + Math.random() * 0.12);
      mesh.setColorAt(placed, color);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  _extracts() {
    const defs = [
      { x: 60, z: 60, name: '东南撤离点 · 河岸' },
      { x: -62, z: 58, name: '西南撤离点 · 林道' },
      { x: 58, z: -62, name: '东北撤离点 · 公路' },
    ];
    for (const d of defs) {
      const r = 4;
      const ringMat = new THREE.MeshStandardMaterial({ color: 0x9bd36a, emissive: 0x6abf3a, emissiveIntensity: 1.6, transparent: true, opacity: 0.55 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.18, 10, 40), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(d.x, 0.12, d.z);
      this.scene.add(ring);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.85, r * 0.85, 34, 26, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x9bd36a, transparent: true, opacity: 0.1, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      beam.position.set(d.x, 17, d.z);
      this.scene.add(beam);
      // 信号灯
      const flareMat = new THREE.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0xff3a1a, emissiveIntensity: 3 });
      const flare = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), flareMat);
      flare.position.set(d.x, 1.2, d.z - r + 0.6);
      this.scene.add(flare);
      const light = new THREE.PointLight(0x9bd36a, 4, 22, 2);
      light.position.set(d.x, 4, d.z);
      this.scene.add(light);
      this.extractZones.push({ x: d.x, z: d.z, r, name: d.name, ring, beam, light, flare, _t: 0 });
    }
  }

  _spawns() {
    this.enemySpawns = [
      { x: 30, z: -30 }, { x: -30, z: 4 }, { x: 14, z: 30 },
      { x: -26, z: 32 }, { x: 28, z: 6 }, { x: 0, z: 20 },
      { x: -34, z: -28 }, { x: 40, z: 40 }, { x: -48, z: 38 },
      { x: 46, z: -34 }, { x: 8, z: -22 }, { x: -44, z: 20 },
    ];
    const extra = [
      [50, 0], [-52, 0], [0, 50], [0, -52], [52, 50], [-54, -48],
      [24, -44], [-30, 48], [48, 24], [-22, -42],
    ];
    for (const [x, z] of extra) this.lootSpawns.push({ x, z });
  }

  update(dt) {
    for (const z of this.extractZones) {
      z._t += dt;
      const s = 1 + Math.sin(z._t * 2) * 0.06;
      z.ring.scale.set(s, s, 1);
      z.beam.rotation.y += dt * 0.3;
      if (z.light) z.light.intensity = 3.5 + Math.sin(z._t * 4) * 1.2;
    }
    for (const l of this.lanterns) {
      l.t += dt;
      const flick = 1 + Math.sin(l.t * 9) * 0.06 + (Math.random() - 0.5) * 0.04;
      if (l.light) l.light.intensity = l.base * flick;
      if (l.mat) l.mat.emissiveIntensity = 2.2 * flick;
    }
    for (const s of this.swayers) {
      s.t += dt;
      s.obj.position.x = s.base + Math.sin(s.t * 1.3) * s.amp;
      s.obj.rotation.z = Math.sin(s.t * 1.1) * s.amp * 0.4;
    }
  }
}
