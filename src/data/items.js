// 可搜刮战利品。value 单位为缅币 ₭（游戏内货币）。
export const LOOT_TABLE = [
  { id: 'cash', name: '现金', icon: '💵', value: 1200, weight: 8 },
  { id: 'gold', name: '金条', icon: '🪙', value: 5200, weight: 2 },
  { id: 'jade', name: '翡翠原石', icon: '💎', value: 6800, weight: 2 },
  { id: 'meds', name: '医疗包', icon: '💊', value: 900, weight: 6, heal: 40 },
  { id: 'ammo', name: '弹药箱', icon: '🧰', value: 700, weight: 6, ammo: 60 },
  { id: 'armor', name: '防弹插板', icon: '🛡️', value: 1800, weight: 4, armor: 30 },
  { id: 'docs', name: '机密文件', icon: '📁', value: 3000, weight: 3 },
  { id: 'watch', name: '名表', icon: '⌚', value: 2600, weight: 3 },
  { id: 'phone', name: '加密手机', icon: '📱', value: 1500, weight: 4 },
  { id: 'fuel', name: '燃料罐', icon: '🛢️', value: 600, weight: 5 },
  { id: 'gpu', name: '显卡', icon: '🖥️', value: 4200, weight: 2 },
  { id: 'liquor', name: '陈年烈酒', icon: '🍾', value: 1100, weight: 4 },
];

// 按权重随机抽取一件战利品
export function rollLoot() {
  const total = LOOT_TABLE.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const item of LOOT_TABLE) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return LOOT_TABLE[0];
}
