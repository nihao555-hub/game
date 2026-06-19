import * as THREE from 'three';
import { Weapon } from '../systems/Weapon.js';
import { WEAPONS, PLAYER_LOADOUT } from '../data/weapons.js';

const STAND_EYE = 1.7;
const CROUCH_EYE = 1.05;
const RADIUS = 0.42;

export class Player {
  constructor(camera, input, world, audio, opts = {}) {
    this.camera = camera;
    this.input = input;
    this.world = world;
    this.colliders = world.colliders;
    this.audio = audio;

    this.sensBase = 0.0022;
    this.sensMult = opts.sensitivity ?? 1;
    this.baseFov = opts.fov ?? 78;
    this.invertY = !!opts.invertY;
    this.trauma = 0;            // 镜头震动能量 0..1
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = true;
    this.crouching = false;
    this.eye = STAND_EYE;

    this.maxHp = 100;
    this.hp = 100;
    this.maxArmor = 100;
    this.armor = 50;
    this.maxStamina = 100;
    this.stamina = 100;
    this.alive = true;

    this.recoilKick = 0;       // 累积后坐（pitch 抬升）
    this.bobT = 0;
    this.ads = 0;              // 0..1 开镜程度

    // 武器
    this.weapons = PLAYER_LOADOUT.map((id) => new Weapon(WEAPONS[id]));
    this.weaponIndex = 0;

    this._buildViewmodel();
  }

  get weapon() { return this.weapons[this.weaponIndex]; }

  setSensitivity(v) { this.sensMult = v; }
  addTrauma(a) { this.trauma = Math.min(1, this.trauma + a); }

  spawn(v) {
    this.pos.copy(v);
    this.pos.y = 0;
    this.vel.set(0, 0, 0);
    this.hp = this.maxHp;
    this.armor = 50;
    this.stamina = this.maxStamina;
    this.alive = true;
    this.yaw = Math.atan2(-(v.x), -(v.z)) + Math.PI; // 朝向地图中心
    this.pitch = 0;
  }

  _buildViewmodel() {
    this.vm = new THREE.Group();
    const gun = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x33352c });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x1b1c15 });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6a4527 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.7), bodyMat);
    body.position.set(0, 0, -0.25);
    gun.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 10), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.7);
    gun.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.12), metalMat);
    mag.position.set(0, -0.16, -0.18);
    mag.rotation.x = 0.3;
    gun.add(mag);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.25), woodMat);
    stock.position.set(0, -0.02, 0.18);
    gun.add(stock);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.06), metalMat);
    sight.position.set(0, 0.11, -0.2);
    gun.add(sight);

    gun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; o.renderOrder = 999; if (o.material) o.material.depthTest = true; } });
    gun.scale.setScalar(0.78);
    this.gunMesh = gun;
    this.vm.add(gun);
    this.camera.add(this.vm);

    // 枪口闪光
    this.muzzle = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd27a })
    );
    this.muzzle.position.set(0, 0.03, -0.95);
    this.muzzle.visible = false;
    gun.add(this.muzzle);
    this.muzzleLight = new THREE.PointLight(0xffb347, 0, 8);
    this.muzzleLight.position.copy(this.muzzle.position);
    gun.add(this.muzzleLight);

    this._restPos = new THREE.Vector3(0.2, -0.24, -0.42);
    this._adsPos = new THREE.Vector3(0, -0.135, -0.34);
    this.gunMesh.position.copy(this._restPos);
  }

  // 枪口世界坐标，用于曳光弹起点
  muzzleWorld(target) {
    return this.muzzle.getWorldPosition(target);
  }

  switchWeapon(index) {
    if (index < 0 || index >= this.weapons.length || index === this.weaponIndex) return;
    if (this.weapon.reloading) { this.weapon.reloading = false; }
    this.weaponIndex = index;
  }

  takeDamage(amount) {
    if (!this.alive) return;
    let dmg = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, dmg * 0.6);
      this.armor -= absorbed;
      dmg -= absorbed;
    }
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
    }
  }

  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }
  addArmor(n) { this.armor = Math.min(this.maxArmor, this.armor + n); }
  addAmmo(n) {
    // 给当前武器补弹
    this.weapon.addAmmo(n);
  }

  applyRecoil() {
    const w = this.weapon.def;
    const factor = 1 - this.ads * 0.5;
    this.recoilKick += w.recoil * factor;
    this.yaw += (Math.random() - 0.5) * w.recoil * 0.5 * factor;
    this.addTrauma(Math.min(0.5, w.recoil * 9 * factor));
  }

  _look(dt) {
    const dx = this.input.mouseDX;
    const dy = this.input.mouseDY;
    const sens = this.sensBase * this.sensMult * (this.ads > 0.5 ? 0.55 : 1);
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (this.invertY ? -1 : 1);
    // 后坐恢复
    this.pitch += this.recoilKick;
    this.recoilKick *= Math.pow(0.0001, dt); // 快速衰减施加量
    this.recoilKick = Math.max(0, this.recoilKick - 0.6 * dt);
    const limit = Math.PI / 2 - 0.05;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  _move(dt) {
    const k = this.input;
    const wantSprint = k.isDown('ShiftLeft') || k.isDown('ShiftRight');
    this.crouching = k.isDown('ControlLeft') || k.isDown('ControlRight') || k.isDown('KeyC');

    let forward = 0;
    let strafe = 0;
    if (k.isDown('KeyW')) forward += 1;
    if (k.isDown('KeyS')) forward -= 1;
    if (k.isDown('KeyD')) strafe += 1;
    if (k.isDown('KeyA')) strafe -= 1;

    const moving = forward !== 0 || strafe !== 0;
    const canSprint = wantSprint && forward > 0 && !this.crouching && this.stamina > 1;

    let speed = 5.0;
    if (this.crouching) speed = 2.6;
    else if (canSprint) speed = 8.6;
    if (this.ads > 0.5) speed *= 0.6;

    // 体力
    if (canSprint && moving) this.stamina = Math.max(0, this.stamina - 22 * dt);
    else this.stamina = Math.min(this.maxStamina, this.stamina + 14 * dt);

    // 朝向向量（水平）
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // forward 方向：-z 为朝前
    let dirX = (-sin) * forward + cos * strafe;
    let dirZ = (-cos) * forward + (-sin) * strafe;
    const len = Math.hypot(dirX, dirZ);
    if (len > 0) { dirX /= len; dirZ /= len; }

    const newX = this.pos.x + dirX * speed * dt;
    const newZ = this.pos.z + dirZ * speed * dt;
    const r = this.colliders.resolve(this.pos.x, this.pos.z, newX, newZ, RADIUS);
    this.pos.x = r.x;
    this.pos.z = r.z;

    // 跳跃 / 重力
    if (k.isDown('Space') && this.onGround && !this.crouching) {
      this.vel.y = 7.2;
      this.onGround = false;
    }
    this.vel.y -= 22 * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vel.y = 0; this.onGround = true; }

    // 蹲下平滑眼高
    const targetEye = this.crouching ? CROUCH_EYE : STAND_EYE;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 12);

    // 头部摇晃
    if (moving && this.onGround) this.bobT += dt * (canSprint ? 14 : 9);
    this._moving = moving;
    this._sprinting = canSprint;
  }

  _updateViewmodel(dt) {
    // 开镜插值
    const wantAds = this.input.mouseRight ? 1 : 0;
    this.ads += (wantAds - this.ads) * Math.min(1, dt * 14);

    const rest = this._restPos;
    const ads = this._adsPos;
    const tx = rest.x + (ads.x - rest.x) * this.ads;
    const ty = rest.y + (ads.y - rest.y) * this.ads;
    const tz = rest.z + (ads.z - rest.z) * this.ads;
    // 摇晃
    const bobX = Math.cos(this.bobT) * 0.012 * (this._moving ? 1 : 0);
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.016 * (this._moving ? 1 : 0);
    this.gunMesh.position.x += (tx + bobX - this.gunMesh.position.x) * Math.min(1, dt * 18);
    this.gunMesh.position.y += (ty - bobY - this.gunMesh.position.y) * Math.min(1, dt * 18);
    this.gunMesh.position.z += (tz - this.gunMesh.position.z) * Math.min(1, dt * 18);

    // 后坐视觉
    const recoilVis = Math.min(0.06, this.recoilKick * 2.5);
    this.gunMesh.position.z += recoilVis;
    this.gunMesh.rotation.x = -recoilVis * 3;

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      const on = this.muzzleTimer > 0;
      this.muzzle.visible = on;
      this.muzzleLight.intensity = on ? 6 : 0;
    }
  }

  flashMuzzle() {
    this.muzzleTimer = 0.045;
    this.muzzle.visible = true;
    this.muzzle.rotation.z = Math.random() * Math.PI;
    this.muzzle.scale.setScalar(0.7 + Math.random() * 0.7);
    this.muzzleLight.intensity = 6;
  }

  update(dt) {
    this.weapon.update(dt);
    this._look(dt);
    this._move(dt);
    this._updateViewmodel(dt);

    // 镜头震动（受击 / 开火 / 疾跑）
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const sh = this.trauma * this.trauma;
    const tt = performance.now() * 0.06;
    const shakeX = (Math.sin(tt * 1.7) + Math.sin(tt * 3.1) * 0.5) * 0.026 * sh;
    const shakeY = (Math.sin(tt * 2.3) + Math.sin(tt * 1.1) * 0.5) * 0.026 * sh;
    const shakeZ = (Math.sin(tt * 1.3) + Math.sin(tt * 2.7) * 0.5) * 0.05 * sh;

    // 应用到相机
    this.camera.position.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + shakeY;
    this.camera.rotation.x = this.pitch + shakeX;
    this.camera.rotation.z = shakeZ;
    // 开镜窄视角
    const targetFov = this.baseFov - this.ads * 22;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }
  }

  dispose() {
    if (this.vm && this.camera) this.camera.remove(this.vm);
    if (this.gunMesh) {
      this.gunMesh.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach((x) => x.dispose()); }
      });
    }
    this.camera.rotation.z = 0;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }
}
