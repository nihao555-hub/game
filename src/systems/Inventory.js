// 背包：累计搜刮到的物品与总价值（撤离成功后保留）。
export class Inventory {
  constructor() {
    this.items = []; // {id, name, icon, value, count}
  }

  add(def) {
    const existing = this.items.find((i) => i.id === def.id);
    if (existing) existing.count += 1;
    else this.items.push({ id: def.id, name: def.name, icon: def.icon, value: def.value, count: 1 });
  }

  get totalValue() {
    return this.items.reduce((s, i) => s + i.value * i.count, 0);
  }

  get count() {
    return this.items.reduce((s, i) => s + i.count, 0);
  }

  clear() { this.items = []; }
}
