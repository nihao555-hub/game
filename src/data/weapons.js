// 武器定义。damage 为基础伤害，rpm 为每分钟射速，spread 为弧度散布。
export const WEAPONS = {
  ak12: {
    id: 'ak12',
    name: 'AK-12',
    type: 'rifle',
    auto: true,
    damage: 26,
    rpm: 600,
    magSize: 30,
    reserve: 120,
    reloadTime: 2.4,
    spread: 0.012,
    adsSpread: 0.004,
    recoil: 0.018,
    range: 240,
    pellets: 1,
  },
  mp5: {
    id: 'mp5',
    name: 'MP5',
    type: 'smg',
    auto: true,
    damage: 18,
    rpm: 800,
    magSize: 30,
    reserve: 150,
    reloadTime: 2.0,
    spread: 0.018,
    adsSpread: 0.007,
    recoil: 0.012,
    range: 160,
    pellets: 1,
  },
  m9: {
    id: 'm9',
    name: 'M9 手枪',
    type: 'pistol',
    auto: false,
    damage: 22,
    rpm: 360,
    magSize: 15,
    reserve: 60,
    reloadTime: 1.6,
    spread: 0.02,
    adsSpread: 0.008,
    recoil: 0.02,
    range: 120,
    pellets: 1,
  },
};

// 玩家默认携带
export const PLAYER_LOADOUT = ['ak12', 'm9'];
// 敌人使用的武器池
export const ENEMY_WEAPONS = ['ak12', 'mp5', 'm9'];
