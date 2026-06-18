// 单把武器的运行时状态：弹匣、备弹、射速冷却、换弹。
export class Weapon {
  constructor(def) {
    this.def = def;
    this.mag = def.magSize;
    this.reserve = def.reserve;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
  }

  get name() { return this.def.name; }

  canFire() {
    return !this.reloading && this.cooldown <= 0 && this.mag > 0;
  }

  // 触发开火，成功返回 true
  fire() {
    if (!this.canFire()) return false;
    this.mag -= 1;
    this.cooldown = 60 / this.def.rpm;
    return true;
  }

  isEmpty() { return this.mag <= 0; }

  needsReload() { return this.mag < this.def.magSize && this.reserve > 0 && !this.reloading; }

  startReload() {
    if (this.reloading || this.reserve <= 0 || this.mag >= this.def.magSize) return false;
    this.reloading = true;
    this.reloadTimer = this.def.reloadTime;
    return true;
  }

  addAmmo(n) { this.reserve += n; }

  update(dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const need = this.def.magSize - this.mag;
        const take = Math.min(need, this.reserve);
        this.mag += take;
        this.reserve -= take;
        this.reloading = false;
      }
    }
  }
}
