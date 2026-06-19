import * as THREE from 'three';
import { WEAPONS, ENEMY_WEAPONS } from '../data/weapons.js';

const DIFF = {
  easy: { hp: 70, detect: 38, attack: 30, fireGap: 1.1, acc: 0.45, dmg: 0.4, speed: 2.6 },
  normal: { hp: 100, detect: 46, attack: 36, fireGap: 0.8, acc: 0.6, dmg: 0.55, speed: 3.1 },
  hard: { hp: 130, detect: 56, attack: 44, fireGap: 0.55, acc: 0.74, dmg: 0.72, speed: 3.6 },
};

export class Enemy {
  constructor(scene, difficulty = 'normal') {
    this.scene = scene;
    this.cfg = DIFF[difficulty] || DIFF.normal;
    this.def = WEAPONS[ENEMY_WEAPONS[Math.floor(Math.random() * ENEMY_WEAPONS.length)]];

    this.maxHp = this.cfg.hp;
    this.hp = this.maxHp;
    this.alive = true;
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'patrol';
    this.alerted = false;
    this.alertTimer = 0;
    this.fireTimer = Math.random() * this.cfg.fireGap;
    this.lastKnown = new THREE.Vector3();
    this.home = new THREE.Vector3();
    this.waypoint = new THREE.Vector3();
    this.deadTimer = 0;
    this.muzzleTimer = 0;

    this.onShoot = null; // Game 注入：(enemy) => void

    this._build();
  }

  _build() {
    this.group = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xb98a5e });
    const cloth = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(0.18 + Math.random() * 0.08, 0.3, 0.28),
    });
    const gunMat = new THREE.MeshLambertMaterial({ color: 0x1a1a14 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.9, 4, 10), cloth);
    body.position.y = 1.0;
    body.castShadow = true;
    this.group.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), skin);
    head.position.y = 1.75;
    head.castShadow = true;
    this.group.add(head);
    this.head = head;

    // 简易钢盔
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gunMat);
    helmet.position.y = 1.79;
    this.group.add(helmet);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.7), gunMat);
    gun.position.set(0.28, 1.15, -0.25);
    this.group.add(gun);
    this.gun = gun;

    // 枪口闪光
    this.muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffcf80 }));
    this.muzzle.position.set(0.28, 1.15, -0.62);
    this.muzzle.visible = false;
    this.group.add(this.muzzle);

    // 命中盒（用于玩家子弹检测）
    this.hitBody = body;
    body.userData.enemy = this;
    body.userData.part = 'body';
    head.userData.enemy = this;
    head.userData.part = 'head';

    // 血条
    this._buildHealthbar();

    this.scene.add(this.group);
  }

  _buildHealthbar() {
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x000000, depthTest: false, transparent: true, opacity: 0.6 }));
    bg.scale.set(1.0, 0.12, 1);
    bg.position.y = 2.15;
    const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xd23b2e, depthTest: false }));
    fill.scale.set(0.96, 0.09, 1);
    fill.position.set(0, 2.15, 0.01);
    fill.center.set(0.5, 0.5);
    bg.renderOrder = 998; fill.renderOrder = 999;
    this.group.add(bg);
    this.group.add(fill);
    this.hpBg = bg;
    this.hpFill = fill;
    bg.visible = false;
    fill.visible = false;
  }

  spawn(v) {
    this.pos.copy(v);
    this.home.copy(v);
    this.group.position.copy(v);
    this._pickWaypoint();
  }

  hitMeshes() { return [this.hitBody, this.head]; }

  takeDamage(dmg, part) {
    if (!this.alive) return 0;
    const final = part === 'head' ? dmg * 2.2 : dmg;
    this.hp -= final;
    this.alerted = true;
    this.alertTimer = 8;
    this.hpBg.visible = true;
    this.hpFill.visible = true;
    if (this.hp <= 0) this._die();
    return final;
  }

  _die() {
    this.alive = false;
    this.state = 'dead';
    this.deadTimer = 0;
    this.hpBg.visible = false;
    this.hpFill.visible = false;
    this.muzzle.visible = false;
    // 倒地方向（在 update 中平滑插值）
    this._fallDir = Math.random() < 0.5 ? 1 : -1;
    this._fallYaw = this.yaw;
    this.head.userData.enemy = null;
    this.hitBody.userData.enemy = null;
  }

  _pickWaypoint() {
    const a = Math.random() * Math.PI * 2;
    const r = 6 + Math.random() * 12;
    this.waypoint.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
  }

  _moveToward(tx, tz, speed, dt, colliders) {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    const nx = this.pos.x + (dx / d) * speed * dt;
    const nz = this.pos.z + (dz / d) * speed * dt;
    const r = colliders.resolve(this.pos.x, this.pos.z, nx, nz, 0.45);
    // 卡住时尝试侧移绕障
    if (Math.abs(r.x - this.pos.x) < 1e-4 && Math.abs(r.z - this.pos.z) < 1e-4) {
      const px = -dz / d;
      const pz = dx / d;
      const side = (this._sideSign ||= Math.random() < 0.5 ? 1 : -1);
      const r2 = colliders.resolve(this.pos.x, this.pos.z,
        this.pos.x + px * side * speed * dt, this.pos.z + pz * side * speed * dt, 0.45);
      this.pos.x = r2.x; this.pos.z = r2.z;
    } else {
      this.pos.x = r.x; this.pos.z = r.z;
    }
    this.yaw = Math.atan2(dx, dz);
    return d;
  }

  update(dt, player, colliders) {
    if (!this.alive) {
      this.deadTimer += dt;
      const k = Math.min(1, this.deadTimer / 0.55);
      const ease = 1 - (1 - k) * (1 - k);
      this.group.rotation.set(0, this._fallYaw, (Math.PI / 2) * this._fallDir * ease);
      this.group.position.y = -0.42 * ease;
      return;
    }
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      this.muzzle.visible = this.muzzleTimer > 0;
    }

    const toX = player.pos.x - this.pos.x;
    const toZ = player.pos.z - this.pos.z;
    const dist = Math.hypot(toX, toZ);
    const eyeBlocked = colliders.segmentBlocked(this.pos.x, this.pos.z, player.pos.x, player.pos.z);
    const canSee = player.alive && !eyeBlocked && dist < this.cfg.detect;

    if (canSee) {
      this.alerted = true;
      this.alertTimer = 8;
      this.lastKnown.set(player.pos.x, 0, player.pos.z);
    } else if (this.alerted) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.alerted = false;
    }

    if (this.alerted) {
      this.state = 'combat';
      const inRange = dist < this.cfg.attack;
      if (canSee && inRange) {
        // 站定射击 + 战术侧移（躲避玩家火力）
        this.yaw = Math.atan2(toX, toZ);
        this._strafeT = (this._strafeT || 0) + dt;
        if (this._strafeT > 1.1 + Math.random()) { this._strafeT = 0; this._strafeDir = Math.random() < 0.5 ? 1 : -1; }
        if (dist > this.cfg.attack * 0.5) {
          this._moveToward(player.pos.x, player.pos.z, this.cfg.speed * 0.5, dt, colliders);
        } else if (this._strafeDir) {
          const d = Math.max(0.001, dist);
          const px = -toZ / d, pz = toX / d;
          const r = colliders.resolve(this.pos.x, this.pos.z,
            this.pos.x + px * this._strafeDir * this.cfg.speed * 0.7 * dt,
            this.pos.z + pz * this._strafeDir * this.cfg.speed * 0.7 * dt, 0.45);
          this.pos.x = r.x; this.pos.z = r.z;
        }
        this.fireTimer -= dt;
        if (this.fireTimer <= 0) {
          this.fireTimer = this.cfg.fireGap * (0.7 + Math.random() * 0.6);
          this._fire(player, dist, canSee);
        }
      } else {
        // 向最后已知位置推进
        const d = this._moveToward(this.lastKnown.x, this.lastKnown.z, this.cfg.speed, dt, colliders);
        if (d < 1.2 && !canSee) { this.alerted = false; this.state = 'patrol'; this._pickWaypoint(); }
      }
    } else {
      // 巡逻
      this.state = 'patrol';
      const d = this._moveToward(this.waypoint.x, this.waypoint.z, this.cfg.speed * 0.55, dt, colliders);
      if (d < 1.0) { this._wait = (this._wait || 0) + dt; if (this._wait > 1.5) { this._wait = 0; this._pickWaypoint(); } }
    }

    // 同步显示
    this.group.position.set(this.pos.x, 0, this.pos.z);
    this.group.rotation.y = this.yaw;

    // 血条显示与朝向
    const showBar = this.hp < this.maxHp;
    this.hpBg.visible = showBar; this.hpFill.visible = showBar;
    if (showBar) {
      const ratio = Math.max(0, this.hp / this.maxHp);
      this.hpFill.scale.x = 0.96 * ratio;
      this.hpFill.center.set(0.5 + (1 - ratio) * 0.5 * (0.96 / 0.96), 0.5);
      this.hpFill.position.x = -(0.96 * (1 - ratio)) / 2;
      this.hpFill.material.color.setHSL(0.0 + 0.33 * ratio, 0.8, 0.45);
    }
  }

  _fire(player, dist, canSee) {
    this.muzzleTimer = 0.05;
    this.muzzle.visible = true;
    if (this.onShoot) this.onShoot(this, dist, canSee);
  }

  // 命中玩家的概率（随距离衰减）
  hitChance(dist) {
    const falloff = Math.max(0, 1 - dist / (this.cfg.attack + 8));
    return Math.min(0.95, this.cfg.acc * (0.5 + 0.5 * falloff));
  }

  damageAmount() {
    return this.def.damage * this.cfg.dmg * (0.7 + Math.random() * 0.6);
  }

  dispose() {
    this.scene.remove(this.group);
  }
}
