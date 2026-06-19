import * as THREE from 'three';
import { Input } from './Input.js';
import { AudioFX } from './Audio.js';
import { Tracers } from './Tracers.js';
import { VFX } from './VFX.js';
import { PostFX } from './PostFX.js';
import { Settings } from './Settings.js';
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
    this.preset = Settings.preset;
    this.renderScale = this.preset.resolution;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.preset.antialias && !this.preset.post,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._configRenderer();

    this.camera = new THREE.PerspectiveCamera(Settings.fov, window.innerWidth / window.innerHeight, 0.05, 800);

    this.input = new Input(this.canvas);
    this.audio = new AudioFX();
    this.audio.setVolume(Settings.volume);
    this.hud = new HUD();
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();

    this.state = 'menu';
    this.difficulty = 'normal';
    this.scene = null;
    this.player = null;
    this.enemies = [];
    this.inventory = new Inventory();
    this.postfx = null;

    this._prevTrigger = false;
    this._searchTarget = null;
    this._searchProgress = 0;
    this._extractZone = null;
    this._extractProgress = 0;
    this.kills = 0;
    this.timeLeft = RAID_TIME;
    this._menuTime = 0;
    this._stepTimer = 0;
    this._heartTimer = 0;
    this._time = 0;

    // 复用临时向量，避免每帧分配
    this._tmp = { dir: new THREE.Vector3(), origin: new THREE.Vector3(), muzzle: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), n: new THREE.Vector3() };

    this._applySize();
    this._initPostFX();
    this._bindUI();
    this._bindLock();
    window.addEventListener('resize', () => this._onResize());

    // 主菜单 3D 背景
    this._buildScene(false);
    this.hud.setLoading(false);
    this.hud.showMenu(true);

    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);

    if (import.meta.env && import.meta.env.DEV) window.__game = this;
  }

  _configRenderer() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.pixelRatioCap));
    this.renderer.shadowMap.enabled = this.preset.shadowMap > 0;
    this.renderer.shadowMap.type = this.preset.softShadow ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  }

  _initPostFX() {
    if (this.postfx && this.postfx.composer) this.postfx.composer.dispose();
    this.postfx = new PostFX(this.renderer, this.scene || new THREE.Scene(), this.camera, this.preset);
    const rh = Math.floor(window.innerHeight * this.renderScale) * this.renderer.getPixelRatio();
    this._renderH = rh;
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
    document.getElementById('result-btn').addEventListener('click', () => this._toMenu());
    document.getElementById('inv-close').addEventListener('click', () => this._closeInventory());

    // 设置面板
    this._bindSettings();

    this.canvas.addEventListener('click', () => {
      this.audio.resume();
      this.audio.startAmbient();
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    });
  }

  _bindSettings() {
    const open = () => { this._syncSettingsUI(); this.hud.showSettings(true); };
    const close = () => this.hud.showSettings(false);
    document.getElementById('settings-btn').addEventListener('click', open);
    document.getElementById('settings-btn-pause').addEventListener('click', open);
    document.getElementById('settings-close').addEventListener('click', close);

    const q = document.getElementById('set-quality');
    q.addEventListener('change', () => {
      Settings.setQuality(q.value);
      if (this.state === 'menu') { this._applyGraphics(); this._buildScene(false); }
      else this.hud.toast('画质将在下次出击生效');
    });
    const sens = document.getElementById('set-sens');
    sens.addEventListener('input', () => {
      Settings.setSensitivity(parseFloat(sens.value));
      if (this.player) this.player.setSensitivity(Settings.sensitivity);
      document.getElementById('set-sens-val').textContent = Settings.sensitivity.toFixed(2);
    });
    const fov = document.getElementById('set-fov');
    fov.addEventListener('input', () => {
      Settings.setFov(parseInt(fov.value, 10));
      if (this.player) this.player.baseFov = Settings.fov;
      else { this.camera.fov = Settings.fov; this.camera.updateProjectionMatrix(); }
      document.getElementById('set-fov-val').textContent = Settings.fov;
    });
    const vol = document.getElementById('set-volume');
    vol.addEventListener('input', () => {
      Settings.setVolume(parseFloat(vol.value));
      this.audio.setVolume(Settings.volume);
      document.getElementById('set-vol-val').textContent = Math.round(Settings.volume * 100);
    });
    const inv = document.getElementById('set-inverty');
    inv.addEventListener('change', () => {
      Settings.setInvertY(inv.checked);
      if (this.player) this.player.invertY = Settings.invertY;
    });
  }

  _syncSettingsUI() {
    document.getElementById('set-quality').value = Settings.quality;
    document.getElementById('set-sens').value = Settings.sensitivity;
    document.getElementById('set-sens-val').textContent = Settings.sensitivity.toFixed(2);
    document.getElementById('set-fov').value = Settings.fov;
    document.getElementById('set-fov-val').textContent = Settings.fov;
    document.getElementById('set-volume').value = Settings.volume;
    document.getElementById('set-vol-val').textContent = Math.round(Settings.volume * 100);
    document.getElementById('set-inverty').checked = Settings.invertY;
  }

  _bindLock() {
    this.input.on('lockchange', (locked) => {
      if (locked) {
        if (this.state === 'paused') { this.state = 'playing'; this.hud.showPause(false); }
      } else {
        if (this.state === 'playing') { this.state = 'paused'; this.hud.showPause(true); }
      }
    });
  }

  _applyGraphics() {
    this.preset = Settings.preset;
    this.renderScale = this.preset.resolution;
    this._configRenderer();
    this._applySize();
    this._initPostFX();
  }

  _applySize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const rw = Math.floor(w * this.renderScale);
    const rh = Math.floor(h * this.renderScale);
    this.renderer.setSize(rw, rh, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    if (this.postfx) this.postfx.setSize(rw, rh, pr);
    this._renderH = rh * pr;
    if (this.vfx) this.vfx.setRenderHeight(this._renderH);
  }

  _onResize() { this._applySize(); }

  // ---------------- 场景构建 ----------------
  _disposeScene() {
    if (!this.scene) return;
    if (this.player) { this.player.dispose(); this.player = null; }
    this.enemies = [];
    this.scene.remove(this.camera);
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    this.scene = null;
  }

  _buildScene(withPlayer) {
    this.hud.setLoading(true);
    this._disposeScene();
    this.scene = new THREE.Scene();
    this.scene.add(this.camera);
    this.world = new World(this.scene, { preset: this.preset }).build();
    this.tracers = new Tracers(this.scene);
    this.vfx = new VFX(this.scene, this.preset.particles);
    this.vfx.setRenderHeight(this._renderH);
    this.loot = new LootManager(this.scene, this.world);
    this.loot.build();
    if (this.postfx) this.postfx.setScene(this.scene, this.camera);

    if (withPlayer) {
      this.player = new Player(this.camera, this.input, this.world, this.audio, {
        sensitivity: Settings.sensitivity, fov: Settings.fov, invertY: Settings.invertY,
      });
      this.player.spawn(this.world.playerSpawn);
      this._spawnEnemies();
    } else {
      this._menuTime = Math.random() * 100;
    }
    this.hud.setLoading(false);
  }

  _spawnEnemies() {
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
  }

  // ---------------- 战局生命周期 ----------------
  startRaid() {
    this.audio.resume();
    this.audio.startAmbient();
    this.hud.showMenu(false);
    this.hud.showSettings(false);

    if (this.preset !== Settings.preset) this._applyGraphics();
    this.inventory.clear();
    this.kills = 0;
    this.timeLeft = RAID_TIME;
    this._extractZone = null;
    this._extractProgress = 0;
    this._searchTarget = null;
    this._searchProgress = 0;
    this.hud.clearKillFeed();

    this._buildScene(true);

    this.hud.showHud(true);
    this.hud.setObjective('搜刮物资 → 抵达撤离点');
    this.state = 'playing';
    this.clock.getDelta();
    this.input.requestLock();
    this.audio.deploy();
  }

  _toMenu() {
    this.hud.hideResult();
    this.hud.showMenu(true);
    this.state = 'menu';
    this._applyGraphics();
    this._buildScene(false);
  }

  endRaid(win, sub) {
    if (this.state === 'result') return;
    this.state = 'result';
    this.input.exitLock();
    this.hud.showHud(false);
    this.hud.setSearch(null);
    this.hud.setInteract('');
    this.hud.lowHp(false);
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
    this.hud.onFire();

    const T = this._tmp;
    const dir = T.dir;
    this.camera.getWorldDirection(dir);
    const spread = player.ads > 0.5 ? w.def.adsSpread : w.def.spread;
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const origin = this.camera.getWorldPosition(T.origin);
    this.raycaster.set(origin, dir);
    this.raycaster.far = w.def.range;

    const targets = [];
    for (const e of this.enemies) if (e.alive) targets.push(...e.hitMeshes());
    for (const s of this.world.solids) targets.push(s);

    const hits = this.raycaster.intersectObjects(targets, false);
    const muzzlePos = player.muzzleWorld(T.muzzle);

    // 抛壳 + 枪口烟
    const right = T.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = T.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.vfx.muzzle(muzzlePos, dir);
    this.vfx.ejectShell(
      origin.clone().addScaledVector(dir, 0.3).addScaledVector(right, 0.12).addScaledVector(up, -0.05),
      right, up,
    );

    if (hits.length > 0) {
      const hit = hits[0];
      this.tracers.spawn(muzzlePos, hit.point, PLAYER_TRACER);
      const enemy = hit.object.userData.enemy;
      if (enemy && enemy.alive) {
        const part = hit.object.userData.part;
        const dealt = enemy.takeDamage(w.def.damage, part);
        this.hud.hitmarker(part === 'head');
        this.audio.hit(part === 'head');
        this.vfx.blood(hit.point, dir);
        this._floatDamage(hit.point, Math.round(dealt), part === 'head');
        if (!enemy.alive) {
          this.kills += 1;
          this.loot.addBody(enemy.pos.x, enemy.pos.z);
          this.hud.killFeed(part === 'head' ? '爆头击杀 一名敌人' : '消灭 一名敌人', part === 'head');
          this.audio.kill();
        }
      } else {
        const n = hit.face ? T.n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld) : dir.clone().negate();
        const surface = hit.object.userData.surface || 'concrete';
        this.vfx.impact(hit.point, n, surface);
        this.audio.impact(surface);
      }
    } else {
      const end = origin.clone().addScaledVector(dir, w.def.range);
      this.tracers.spawn(muzzlePos, end, PLAYER_TRACER);
    }
  }

  _floatDamage(worldPos, amount, crit) {
    const v = worldPos.clone().project(this.camera);
    if (v.z > 1) return;
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    this.hud.floatDamage(sx, sy, amount, crit);
  }

  _enemyShoot(enemy, dist, canSee) {
    const muzzle = enemy.muzzle.getWorldPosition(new THREE.Vector3());
    const target = this.camera.getWorldPosition(new THREE.Vector3());
    const hitRoll = canSee && Math.random() < enemy.hitChance(dist);
    const end = target.clone();
    if (!hitRoll) {
      end.x += (Math.random() - 0.5) * 2.2;
      end.y += (Math.random() - 0.5) * 2.2;
      end.z += (Math.random() - 0.5) * 2.2;
    }
    this.tracers.spawn(muzzle, end, ENEMY_TRACER);
    this.vfx.muzzle(muzzle, new THREE.Vector3().subVectors(end, muzzle).normalize());
    this.audio.shoot({ kind: enemy.def.type, dist });

    if (hitRoll && this.player.alive) {
      const dmg = enemy.damageAmount();
      this.player.takeDamage(dmg);
      this.player.addTrauma(Math.min(0.5, 0.15 + dmg / 50));
      this.audio.hurt();
      this.hud.damageFlash(Math.min(0.7, 0.3 + dmg / 40));
      this._damageDirection(enemy);
      if (this.postfx) this.postfx.setDamage(Math.min(0.8, 0.3 + dmg / 40));
      if (!this.player.alive) this.endRaid(false, '你在缅甸的战火中阵亡，所有物资已丢失。');
    }
  }

  _damageDirection(enemy) {
    const dx = enemy.pos.x - this.player.pos.x;
    const dz = enemy.pos.z - this.player.pos.z;
    const attackerAngle = Math.atan2(dx, dz);
    const forwardAngle = Math.atan2(-Math.sin(this.player.yaw), -Math.cos(this.player.yaw));
    this.hud.damageDirection(attackerAngle - forwardAngle);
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
      if (this._extractZone !== inside) { this._extractZone = inside; this._extractProgress = 0; this.audio.extractTick(); }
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

  _footsteps(dt) {
    const p = this.player;
    if (p._moving && p.onGround) {
      this._stepTimer -= dt;
      if (this._stepTimer <= 0) {
        this._stepTimer = p._sprinting ? 0.32 : p.crouching ? 0.6 : 0.46;
        this.audio.footstep(p.crouching);
      }
    } else {
      this._stepTimer = 0;
    }
  }

  // ---------------- 主循环 ----------------
  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this._time += dt;

    if (this.state === 'playing') {
      this.player.update(dt);
      this._handleActions();
      this._handleShooting();
      this._footsteps(dt);

      for (const e of this.enemies) e.update(dt, this.player, this.world.colliders);
      this._handleLoot(dt);
      this._handleExtract(dt);
      this.world.update(dt);
      this.loot.update(dt);
      this.tracers.update(dt);
      this.vfx.update(dt);

      // 受击红色后处理脉冲衰减
      if (this.postfx) {
        const cur = this.postfx.grade ? this.postfx.grade.uniforms.uDamage.value : 0;
        if (cur > 0) this.postfx.setDamage(Math.max(0, cur - dt * 1.6));
      }

      // 低血心跳
      const hpRatio = this.player.hp / this.player.maxHp;
      this.hud.lowHp(this.player.alive && hpRatio < 0.3);
      if (this.player.alive && hpRatio < 0.3) {
        this._heartTimer -= dt;
        if (this._heartTimer <= 0) { this._heartTimer = 0.5 + hpRatio; this.audio.heartbeat(); }
      }

      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endRaid(false, '撤离时间耗尽，你被困在了战区。');
      }

      this.hud.update(this.player);
      this.hud.setLoot(this.inventory.totalValue, this.kills);
      this.hud.setTimer(this.timeLeft);
      this.hud.updateCompass(this.player.yaw);
      this.hud.drawMinimap(this.world, this.player, this.enemies, this.loot.unsearchedPoints(), this.world.extractZones);
      this.hud.tickEffects(dt);
    } else if (this.state === 'menu') {
      this._menuTime += dt;
      const a = this._menuTime * 0.05;
      const r = 78;
      this.camera.position.set(Math.cos(a) * r, 26 + Math.sin(a * 0.6) * 8, Math.sin(a) * r);
      this.camera.lookAt(0, 9, 0);
      if (this.world) this.world.update(dt);
      this.hud.tickEffects(dt);
    } else if (this.state === 'paused' || this.state === 'inventory') {
      this.tracers && this.tracers.update(0);
    }

    if (this.scene) this.postfx.render(dt, this._time);
    this.input.endFrame();
  }
}
