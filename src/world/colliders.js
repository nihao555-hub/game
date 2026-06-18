// 2D（XZ 平面）AABB 碰撞集合，用于玩家/敌人移动与子弹遮挡判定。
export class Colliders {
  constructor() {
    this.boxes = []; // {minX,maxX,minZ,maxZ}
  }

  addBox(minX, maxX, minZ, maxZ) {
    this.boxes.push({ minX, maxX, minZ, maxZ });
  }

  // 从一个以 (cx,cz) 为中心、尺寸 (w,d) 的物体登记碰撞盒
  addFromCenter(cx, cz, w, d) {
    this.addBox(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
  }

  // 点是否在某个碰撞盒内（含半径膨胀）
  _hit(x, z, r) {
    for (const b of this.boxes) {
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) {
        return true;
      }
    }
    return false;
  }

  // 尝试从 old 移动到 new，分轴解算实现"贴墙滑行"。返回最终允许的位置 {x,z}。
  resolve(oldX, oldZ, newX, newZ, radius) {
    let x = oldX;
    let z = oldZ;
    if (!this._hit(newX, z, radius)) x = newX;
    if (!this._hit(x, newZ, radius)) z = newZ;
    // 角落兜底：若仍卡住，保持原位
    if (this._hit(x, z, radius)) { x = oldX; z = oldZ; }
    return { x, z };
  }

  // 2D 线段是否被任意碰撞盒阻挡（用于敌人视线判定，忽略 y）
  segmentBlocked(x0, z0, x1, z1) {
    for (const b of this.boxes) {
      if (segIntersectsAABB(x0, z0, x1, z1, b)) return true;
    }
    return false;
  }
}

// 线段与 AABB 相交检测（slab 方法）
function segIntersectsAABB(x0, z0, x1, z1, b) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  let tmin = 0;
  let tmax = 1;

  for (const [p, d, lo, hi] of [
    [x0, dx, b.minX, b.maxX],
    [z0, dz, b.minZ, b.maxZ],
  ]) {
    if (Math.abs(d) < 1e-8) {
      if (p < lo || p > hi) return false;
    } else {
      let t1 = (lo - p) / d;
      let t2 = (hi - p) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return true;
}
