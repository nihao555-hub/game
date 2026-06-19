// 抬头显示与各菜单的 DOM 控制。
const PX_PER_DEG = 40 / 15;

export class HUD {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      crosshair: document.getElementById('crosshair'),
      hpFill: document.getElementById('hp-fill'),
      hpText: document.getElementById('hp-text'),
      armorFill: document.getElementById('armor-fill'),
      armorText: document.getElementById('armor-text'),
      staminaFill: document.getElementById('stamina-fill'),
      weaponName: document.getElementById('weapon-name'),
      ammoMag: document.getElementById('ammo-mag'),
      ammoReserve: document.getElementById('ammo-reserve'),
      lootValue: document.getElementById('loot-value'),
      kills: document.getElementById('kills'),
      objective: document.getElementById('objective'),
      raidTimer: document.getElementById('raid-timer'),
      extractInfo: document.getElementById('extract-info'),
      compass: document.getElementById('compass'),
      minimap: document.getElementById('minimap'),
      interact: document.getElementById('interact-prompt'),
      searchWrap: document.getElementById('search-bar-wrap'),
      searchBar: document.getElementById('search-bar'),
      toast: document.getElementById('toast'),
      damageFlash: document.getElementById('damage-flash'),
      hitmarker: document.getElementById('hitmarker'),
      menu: document.getElementById('menu'),
      pause: document.getElementById('pause'),
      settings: document.getElementById('settings'),
      killfeed: document.getElementById('killfeed'),
      floatlayer: document.getElementById('floatlayer'),
      dmgDir: document.getElementById('dmg-dir'),
      lowhp: document.getElementById('lowhp'),
      result: document.getElementById('result'),
      resultTitle: document.getElementById('result-title'),
      resultSub: document.getElementById('result-sub'),
      resultStats: document.getElementById('result-stats'),
      loading: document.getElementById('loading'),
      invScreen: document.getElementById('inventory-screen'),
      invGrid: document.getElementById('inv-grid'),
      invSummary: document.getElementById('inv-summary'),
    };
    this.mctx = this.el.minimap.getContext('2d');
    this._buildCompass();
    this._flashTimer = 0;
    this._chKick = 0;
  }

  _buildCompass() {
    const labels = { 0: 'N', 90: 'E', 180: 'S', 270: 'W', 360: 'N', '-90': 'W', '-180': 'S', '-270': 'W' };
    let html = '';
    for (let d = -360; d <= 720; d += 15) {
      const norm = ((d % 360) + 360) % 360;
      const lbl = labels[norm] !== undefined ? labels[norm] : (norm % 45 === 0 ? norm : '·');
      const card = norm % 90 === 0;
      html += `<span class="tick${card ? ' card' : ''}" style="position:absolute;left:${d * PX_PER_DEG}px;">${lbl}</span>`;
    }
    this.el.compass.innerHTML = html;
  }

  setLoading(v) { this.el.loading.classList.toggle('hidden', !v); }

  showHud(v) {
    this.el.hud.classList.toggle('hidden', !v);
    this.el.crosshair.classList.toggle('hidden', !v);
  }

  showMenu(v) { this.el.menu.classList.toggle('hidden', !v); }
  showPause(v) { this.el.pause.classList.toggle('hidden', !v); }
  showInventory(v) { this.el.invScreen.classList.toggle('hidden', !v); }
  showSettings(v) { this.el.settings.classList.toggle('hidden', !v); }

  setObjective(t) { this.el.objective.textContent = t; }
  setExtractInfo(t) { this.el.extractInfo.textContent = t; }

  setTimer(sec) {
    const m = Math.max(0, Math.floor(sec / 60));
    const s = Math.max(0, Math.floor(sec % 60));
    this.el.raidTimer.textContent = `${m}:${String(s).padStart(2, '0')}`;
    this.el.raidTimer.style.color = sec < 60 ? '#d23b2e' : '';
  }

  update(p) {
    const hp = Math.max(0, p.hp);
    this.el.hpFill.style.width = `${(hp / p.maxHp) * 100}%`;
    this.el.hpText.textContent = Math.ceil(hp);
    this.el.armorFill.style.width = `${(p.armor / p.maxArmor) * 100}%`;
    this.el.armorText.textContent = Math.ceil(p.armor);
    this.el.staminaFill.style.width = `${(p.stamina / p.maxStamina) * 100}%`;

    // 低血血条变色
    const hpRatio = hp / p.maxHp;
    this.el.hpFill.style.filter = hpRatio < 0.3 ? 'saturate(1.4) brightness(1.1)' : '';

    const w = p.weapon;
    this.el.weaponName.textContent = w.reloading ? `${w.name} · 换弹中…` : w.name;
    this.el.ammoMag.textContent = w.mag;
    this.el.ammoReserve.textContent = w.reserve;
    this.el.ammoMag.style.color = w.mag === 0 ? '#d23b2e' : '';

    // 动态准星：开镜收紧，移动 / 开火扩散
    const move = p._moving ? (p._sprinting ? 16 : p.crouching ? 4 : 9) : 0;
    const size = (26 - p.ads * 15) + move + this._chKick;
    this.el.crosshair.style.width = `${size}px`;
    this.el.crosshair.style.height = `${size}px`;
  }

  onFire() { this._chKick = Math.min(22, this._chKick + 6); }

  lowHp(v) { this.el.lowhp.classList.toggle('show', !!v); }

  killFeed(text, crit = false) {
    const div = document.createElement('div');
    div.className = `kf-item${crit ? ' crit' : ''}`;
    div.innerHTML = `<span class="kf-icon">☠</span> ${text}`;
    this.el.killfeed.prepend(div);
    while (this.el.killfeed.children.length > 5) this.el.killfeed.lastChild.remove();
    setTimeout(() => div.remove(), 4200);
  }
  clearKillFeed() { if (this.el.killfeed) this.el.killfeed.innerHTML = ''; }

  floatDamage(x, y, amount, crit = false) {
    const div = document.createElement('div');
    div.className = `float-dmg${crit ? ' crit' : ''}`;
    div.textContent = crit ? `${amount}!` : amount;
    div.style.left = `${x}px`;
    div.style.top = `${y}px`;
    this.el.floatlayer.appendChild(div);
    setTimeout(() => div.remove(), 800);
  }

  damageDirection(rel) {
    const div = document.createElement('div');
    div.className = 'dmg-arrow';
    div.style.transform = `rotate(${rel}rad)`;
    this.el.dmgDir.appendChild(div);
    setTimeout(() => div.remove(), 900);
  }

  setLoot(value, kills) {
    this.el.lootValue.textContent = `战利品 ₭ ${value.toLocaleString()}`;
    this.el.kills.textContent = `击杀 ${kills}`;
  }

  updateCompass(yaw) {
    const heading = ((-yaw * 180) / Math.PI) % 360;
    const tx = 160 - heading * PX_PER_DEG;
    this.el.compass.style.transform = `translateX(${tx}px)`;
  }

  setInteract(text) {
    if (text) {
      this.el.interact.innerHTML = text;
      this.el.interact.classList.remove('hidden');
    } else {
      this.el.interact.classList.add('hidden');
    }
  }

  setSearch(progress) {
    if (progress === null) {
      this.el.searchWrap.classList.add('hidden');
    } else {
      this.el.searchWrap.classList.remove('hidden');
      this.el.searchBar.style.width = `${Math.min(100, progress * 100)}%`;
    }
  }

  toast(text, bad = false) {
    const div = document.createElement('div');
    div.className = `toast-item${bad ? ' bad' : ''}`;
    div.textContent = text;
    this.el.toast.appendChild(div);
    setTimeout(() => div.remove(), 2200);
  }

  damageFlash(intensity = 0.5) {
    this.el.damageFlash.style.boxShadow = `inset 0 0 160px 40px rgba(210, 59, 46, ${intensity})`;
    this._flashTimer = 0.25;
  }

  hitmarker(crit = false) {
    this.el.hitmarker.classList.toggle('crit', crit);
    this.el.hitmarker.classList.add('show');
    clearTimeout(this._hmT);
    this._hmT = setTimeout(() => this.el.hitmarker.classList.remove('show'), 90);
  }

  tickEffects(dt) {
    if (this._flashTimer > 0) {
      this._flashTimer -= dt;
      if (this._flashTimer <= 0) this.el.damageFlash.style.boxShadow = 'inset 0 0 160px 40px rgba(210, 59, 46, 0)';
    }
    if (this._chKick > 0) this._chKick = Math.max(0, this._chKick - dt * 60);
  }

  drawMinimap(world, player, enemies, loot, extracts) {
    const ctx = this.mctx;
    const W = this.el.minimap.width;
    const H = this.el.minimap.height;
    const half = world.size / 2;
    const scale = W / world.size;
    const toMap = (x, z) => [W / 2 + x * scale, H / 2 + z * scale];

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(40,46,30,0.6)';
    ctx.fillRect(0, 0, W, H);

    // 边界
    ctx.strokeStyle = 'rgba(200,162,74,0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // 撤离点
    for (const e of extracts) {
      const [mx, my] = toMap(e.x, e.z);
      ctx.beginPath();
      ctx.arc(mx, my, e.r * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(127,166,80,0.5)';
      ctx.fill();
      ctx.fillStyle = '#bfe08a';
      ctx.font = '10px sans-serif';
      ctx.fillText('撤', mx - 5, my + 4);
    }

    // 战利品
    ctx.fillStyle = '#e7c45a';
    for (const pt of loot) {
      const [mx, my] = toMap(pt.x, pt.z);
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // 敌人（仅显示已警觉或较近者，作为雷达）
    for (const en of enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.pos.x - player.pos.x, en.pos.z - player.pos.z);
      if (!en.alerted && d > 32) continue;
      const [mx, my] = toMap(en.pos.x, en.pos.z);
      ctx.beginPath();
      ctx.arc(mx, my, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#e5483a';
      ctx.fill();
    }

    // 玩家（三角朝向）
    const [px, py] = toMap(player.pos.x, player.pos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
    void half;
  }

  renderInventory(inv) {
    const slots = 15;
    let html = '';
    for (let i = 0; i < slots; i++) {
      const it = inv.items[i];
      if (it) {
        html += `<div class="inv-slot"><div class="icon">${it.icon}</div><div class="nm">${it.name}${it.count > 1 ? ` ×${it.count}` : ''}</div><div class="vl">₭ ${(it.value * it.count).toLocaleString()}</div></div>`;
      } else {
        html += `<div class="inv-slot empty">空</div>`;
      }
    }
    this.el.invGrid.innerHTML = html;
    this.el.invSummary.textContent = `共 ${inv.count} 件 · 总价值 ₭ ${inv.totalValue.toLocaleString()}`;
  }

  showResult(win, sub, stats) {
    this.el.resultTitle.textContent = win ? '撤离成功' : '行动失败';
    this.el.resultTitle.className = win ? 'win' : 'lose';
    this.el.resultSub.textContent = sub;
    let html = '';
    for (const [k, v] of stats) {
      html += `<div class="row"><span>${k}</span><span>${v}</span></div>`;
    }
    this.el.resultStats.innerHTML = html;
    this.el.result.classList.remove('hidden');
  }

  hideResult() { this.el.result.classList.add('hidden'); }
}
