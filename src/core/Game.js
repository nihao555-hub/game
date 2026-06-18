import * as THREE from 'three';
import { Input } from './Input.js';
import { AudioFX } from './Audio.js';
import { Tracers } from './Tracers.js';
import { World } from '../world/World.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { LootManager } from '../systems/Loot.js';
import { Inventory } from '../systems/Inventory.js';
import { HUD } from '../ui/HUD.js';

const RAID_TIME = 600;       // 单局时长（秒）
const EXTRACT_HOLD = 6;      // 撤离需停留时长（秒）
const SEARCH_TIME = 1.6;     // 搜刮单个容器耗时（秒）
const PLAYER_TRACER = 0xffe08a;
const ENEMY_TRACER = 0xff6a3d;

export class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    // 软件渲染（无 GPU）时降低画质以保证帧率
    this.lowPerf = this._detectSoftware();
    this.renderScale = this.lowPerf ? 0.6 : 1;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.lowPerf, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.lowPerf ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.lowPerf;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 400);
    this._applySize();

    this.input = new Input(this.canvas);
    this.audio = new AudioFX();
    this.hud = new HUD();
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();

    this.state = 'menu';
    this.difficulty = 'normal';
    this.scene = null;
    this.player = null;
    this.enemies = [];
    this.inventory = new Inventory();

    this._prevTrigger = false;
    this._searchTarget = null;
    this._searchProgress = 0;
    this._extractZone = null;
    this._extractProgress = 0;
    this.kills = 0;
    this.timeLeft = RAID_TIME;

    this._bindUI();
    this._bindLock();
    window.addEventListener('resize', () => this._onResize());

    this.hud.setLoading(false);
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);

    // 开发期调试钩子（生产构建中 import.meta.env.DEV 为 false，会被摇树删除）
    if (import.meta.env && import.meta.env.DEV) window.__game = this;
  }

  _bindUI() {
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.difficulty = btn.dataset.diff;
      });
    });
    document.getElementById('start-btn').addEventListener('click', () => this.startRaid());
    document.getElementById('resume-btn').addEventListener('click', () => {
      this.hud.showPause(false);
      this.input.requestLock();
    });
    document.getElementById('abort-btn').addEventListener('click', () => this.endRaid(false, '你放弃了撤离行动。'));
    document.getElementById('result-btn').addEventListener('click', () => {
      this.hud.hideResult();
      this.hud.showMenu(true);
      this.state = 'menu';
    });
    document.getElementById('inv-close').addEventListener('click', () => this._closeInventory());

    this.canvas.addEventListener('click', () => {
      this.audio.resume();
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    });
  }

  _bindLock() {
    this.input.on('lockchange', (locked) => {
      if (locked) {
        if (this.state === 'paused') { this.state = 'playing'; this.hud.showPause(false); }
      } else {
        // 非主动打开背包/结算时，丢失指针锁视为暂停
        if (this.state === 'playing') {
          this.state = 'paused';
          this.hud.showPause(true);
        }
      }
    });
  }

  _detectSoftware() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
      const r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      return /swiftshader|software|llvmpipe|microsoft basic|mesa offscreen/i.test(r);
    } catch (e) {
      return false;
    }
  }

  _applySize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(Math.floor(w * this.renderScale), Math.floor(h * this.renderScale), false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _onResize() {
    this._applySize();
  }

  // ---------------- 战局生命周期 ----------------
  startRaid() {
    this.audio.resume();
    this.hud.showMenu(false);
    this.hud.setLoading(true);

    // 重建场景
    this.scene = new THREE.Scene();
    this.scene.add(this.camera);
    this.enemies = [];
    this.inventory.clear();
    this.kills = 0;
    this.timeLeft = RAID_TIME;
    this._extractZone = null;
    this._extractProgress = 0;
    this._searchTarget = null;
    this._searchProgress = 0;

    this.world = new World(this.scene, { lowPerf: this.lowPerf }).build();
    this.tracers = new Tracers(this.scene);
    this.loot = new LootManager(this.scene, this.world);
    this.loot.build();

    this.player = new Player(this.camera, this.input, this.world, this.audio);
    this.player.spawn(this.world.playerSpawn);

    // 敌人
    const count = this.difficulty === 'hard' ? this.world.enemySpawns.length
      : this.difficulty === 'easy' ? Math.max(6, this.world.enemySpawns.length - 4)
        : this.world.enemySpawns.length - 1;
    for (let i = 0; i < count; i++) {
      const sp = this.world.enemySpawns[i % this.world.enemySpawns.length];
      const e = new Enemy(this.scene, this.difficulty);
      e.spawn(new THREE.Vector3(sp.x, 0, sp.z));
      e.onShoot = (en, dist, canSee) => this._enemyShoot(en, dist, canSee);
      this.enemies.push(e);
    }

    this.hud.showHud(true);
    this.hud.setObjective('搜刮物资 → 抵达撤离点');
    this.state = 'playing';
    this.hud.setLoading(false);
    this.clock.getDelta();
    this.input.requestLock();
  }

  endRaid(win, sub) {
    if (this.state === 'result') return;
    this.state = 'result';
    this.input.exitLock();
    this.hud.showHud(false);
    this.hud.setSearch(null);
    this.hud.setInteract('');
    if (win) this.audio.extract(); else this.audio.death();

    const survived = Math.floor(RAID_TIME - this.timeLeft);
    const mm = String(Math.floor(survived / 60)).padStart(2, '0');
    const ss = String(survived % 60).padStart(2, '0');
    const value = win ? this.inventory.totalValue : 0;
    const stats = [
      ['带出战利品', `₭ ${value.toLocaleString()}`],
      ['物品数量', win ? `${this.inventory.count} 件` : '0 件（已丢失）'],
      ['击杀敌人', `${this.kills}`],
      ['存活时间', `${mm}:${ss}`],
      ['难度', { easy: '轻度', normal: '标准', hard: '高危' }[this.difficulty]],
    ];
    this.hud.showResult(win, sub, stats);
  }

  // ---------------- 背包 ----------------
  _openInventory() {
    if (this.state !== 'playing') return;
    this.state = 'inventory';
    this.hud.renderInventory(this.inventory);
    this.hud.showInventory(true);
    this.input.exitLock();
  }
  _closeInventory() {
    if (this.state !== 'inventory') return;
    this.hud.showInventory(false);
    this.state = 'playing';
    this.input.requestLock();
  }

  // ---------------- 战斗 ----------------
  _playerShoot() {
    const player = this.player;
    const w = player.weapon;
    if (!w.fire()) return;
    player.applyRecoil();
    player.flashMuzzle();
    this.audio.shoot({ kind: w.def.type });

    // 计算带散布的射线方向
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const spread = player.ads > 0.5 ? w.def.adsSpread : w.def.spread;
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const origin = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.raycaster.set(origin, dir);
    this.raycaster.far = w.def.range;

    const targets = [];
    for (const e of this.enemies) if (e.alive) targets.push(...e.hitMeshes());
    for (const s of this.world.solids) targets.push(s);

    const hits = this.raycaster.intersectObjects(targets, false);
    const muzzlePos = player.muzzleWorld(new THREE.Vector3());

    if (hits.length > 0) {
      const hit = hits[0];
      this.tracers.spawn(muzzlePos, hit.point, PLAYER_TRACER);
      const enemy = hit.object.userData.enemy;
      if (enemy && enemy.alive) {
        const part = hit.object.userData.part;
        enemy.takeDamage(w.def.damage, part);
        this.hud.hitmarker();
        this.audio.hit();
        if (!enemy.alive) {
          this.kills += 1;
          this.loot.addBody(enemy.pos.x, enemy.pos.z);
          this.hud.toast(part === 'head' ? '爆头击杀！' : '已消灭一名敌人');
        }
      }
    } else {
      const end = origin.clone().addScaledVector(dir, w.def.range);
      this.tracers.spawn(muzzlePos, end, PLAYER_TRACER);
    }
  }

  _enemyShoot(enemy, dist, canSee) {
    const muzzle = enemy.muzzle.getWorldPosition(new THREE.Vector3());
    const target = this.camera.getWorldPosition(new THREE.Vector3());
    // 命中或脱靶都画曳光，脱靶时偏移
    const hitRoll = canSee && Math.random() < enemy.hitChance(dist);
    const end = target.clone();
    if (!hitRoll) {
      end.x += (Math.random() - 0.5) * 2.2;
      end.y += (Math.random() - 0.5) * 2.2;
      end.z += (Math.random() - 0.5) * 2.2;
    }
    this.tracers.spawn(muzzle, end, ENEMY_TRACER);
    this.audio.shoot({ kind: enemy.def.type, dist });

    if (hitRoll && this.player.alive) {
      const dmg = enemy.damageAmount();
      this.player.takeDamage(dmg);
      this.audio.hurt();
      this.hud.damageFlash(Math.min(0.7, 0.3 + dmg / 40));
      if (!this.player.alive) {
        this.endRaid(false, '你在缅甸的战火中阵亡，所有物资已丢失。');
      }
    }
  }

  _handleShooting() {
    const w = this.player.weapon;
    const trigger = this.input.mouseLeft;
    const justPressed = this.input.mouseLeftPressed;
    let wantFire = false;
    if (w.def.auto) wantFire = trigger || justPressed;
    else wantFire = justPressed;

    if (wantFire) {
      if (w.canFire()) {
        this._playerShoot();
      } else if (w.mag === 0 && justPressed) {
        if (w.reserve > 0) { if (w.startReload()) this.audio.reload(); }
        else this.audio.empty();
      }
    }
    this._prevTrigger = trigger;
  }

  _handleActions() {
    const k = this.input;
    if (k.pressed('KeyR')) { if (this.player.weapon.startReload()) this.audio.reload(); }
    if (k.pressed('Digit1')) this.player.switchWeapon(0);
    if (k.pressed('Digit2')) this.player.switchWeapon(1);
    if (k.pressed('Tab')) this._openInventory();
  }

  // ---------------- 搜刮 ----------------
  _handleLoot(dt) {
    const near = this.loot.nearest(this.player.pos, 2.4);
    const holding = this.input.isDown('KeyF');

    if (this._searchTarget && (this._searchTarget !== near || !holding || this._searchTarget.searched)) {
      // 中断搜刮
      this._searchTarget = null;
      this._searchProgress = 0;
      this.hud.setSearch(null);
    }

    if (!near) { this.hud.setInteract(''); if (!this._searchTarget) this.hud.setSearch(null); return; }

    if (holding) {
      this._searchTarget = near;
      this._searchProgress += dt;
      this.hud.setInteract('');
      this.hud.setSearch(this._searchProgress / SEARCH_TIME);
      if (this._searchProgress >= SEARCH_TIME) {
        this._collect(near);
        this._searchTarget = null;
        this._searchProgress = 0;
        this.hud.setSearch(null);
      }
    } else {
      const label = near.kind === 'body' ? '搜刮尸体' : '搜刮物资';
      this.hud.setInteract(`<kbd>F</kbd> 长按 ${label}`);
      this.hud.setSearch(null);
    }
  }

  _collect(container) {
    const items = this.loot.search(container);
    this.audio.pickup();
    for (const it of items) {
      this.inventory.add(it);
      let extra = '';
      if (it.heal) { this.player.heal(it.heal); extra = ` (+${it.heal} 生命)`; }
      if (it.armor) { this.player.addArmor(it.armor); extra = ` (+${it.armor} 护甲)`; }
      if (it.ammo) { this.player.addAmmo(it.ammo); extra = ` (+${it.ammo} 备弹)`; }
      this.hud.toast(`${it.icon} ${it.name} · ₭ ${it.value.toLocaleString()}${extra}`);
    }
  }

  // ---------------- 撤离 ----------------
  _handleExtract(dt) {
    const p = this.player.pos;
    let inside = null;
    let nearestD = Infinity;
    for (const z of this.world.extractZones) {
      const d = Math.hypot(z.x - p.x, z.z - p.z);
      if (d < nearestD) nearestD = d;
      if (d < z.r) inside = z;
    }

    if (inside) {
      if (this._extractZone !== inside) { this._extractZone = inside; this._extractProgress = 0; }
      this._extractProgress += dt;
      const remain = Math.max(0, EXTRACT_HOLD - this._extractProgress);
      this.hud.setExtractInfo(`撤离中… ${remain.toFixed(1)}s`);
      if (this._extractProgress >= EXTRACT_HOLD) {
        this.endRaid(true, `你带着 ₭ ${this.inventory.totalValue.toLocaleString()} 的战利品成功撤离！`);
      }
    } else {
      if (this._extractZone) { this._extractZone = null; this._extractProgress = 0; }
      this.hud.setExtractInfo(`最近撤离点 ${Math.round(nearestD)} m`);
    }
  }

  // ---------------- 主循环 ----------------
  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'playing') {
      this.player.update(dt);
      this._handleActions();
      this._handleShooting();

      for (const e of this.enemies) e.update(dt, this.player, this.world.colliders);
      this._handleLoot(dt);
      this._handleExtract(dt);
      this.world.update(dt);
      this.loot.update(dt);
      this.tracers.update(dt);

      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endRaid(false, '撤离时间耗尽，你被困在了战区。');
      }

      // HUD
      this.hud.update(this.player);
      this.hud.setLoot(this.inventory.totalValue, this.kills);
      this.hud.setTimer(this.timeLeft);
      this.hud.updateCompass(this.player.yaw);
      this.hud.drawMinimap(this.world, this.player, this.enemies, this.loot.unsearchedPoints(), this.world.extractZones);
      this.hud.tickEffects(dt);
    } else if (this.state === 'paused' || this.state === 'inventory') {
      // 暂停时仍渲染当前画面
      this.tracers && this.tracers.update(0);
    }

    if (this.scene) this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }
}
