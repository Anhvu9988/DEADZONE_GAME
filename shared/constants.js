export const DAY_DURATION = 600;   // 10 minutes
export const NIGHT_DURATION = 300; // 5 minutes
export const CYCLE_DURATION = DAY_DURATION + NIGHT_DURATION; // 900s = 15 minutes

export const WORLD_HALF = 180; // 360m x 360m playable open world
export const PLAYER_HEIGHT = 1.61; // Firefly reference height (1.61m)
export const EYE_HEIGHT = 1.48;
export const CROUCH_EYE_HEIGHT = 1.02;
export const PLAYER_RADIUS = 0.42;

export const SURVIVAL = {
  MAX_HP: 100,
  MAX_FOOD: 100,
  MAX_ENERGY: 100,
  FOOD_DRAIN_PER_SEC: 0.18,
  STARVE_HP_DRAIN: 1.8,
  ENERGY_SPRINT_DRAIN: 12,
  ENERGY_JUMP_COST: 7,
  ENERGY_SWING_COST: 4,
  ENERGY_PASSIVE_DRAIN: 0.04,
  ENERGY_REGEN_WALK: 4.5,
  ENERGY_REGEN_IDLE: 8.5,
  CAMPFIRE_RADIUS: 7.5,
  CAMPFIRE_ENERGY_REGEN: 15,
  CAMPFIRE_HP_REGEN: 2.5
};

export const WEAPONS = {
  ak47: {
    id: 'ak47',
    name: 'AK-47 Wasteland',
    slot: 1,
    model: 'ar_rifle',
    damage: 34,
    headMult: 2.6,
    rpm: 540,
    magSize: 30,
    reloadTime: 2.1,
    ammoKey: 'ammoRifle',
    auto: true,
    pellets: 1,
    spread: 0.011,
    moveSpread: 0.035,
    adsSpread: 0.004,
    recoilPitch: 0.022,
    recoilYaw: 0.009,
    range: 150,
    adsFov: 52
  },
  shotgun: {
    id: 'shotgun',
    name: 'M870 Tactical',
    slot: 2,
    model: 'shotgun',
    damage: 20,
    headMult: 1.9,
    rpm: 76,
    magSize: 8,
    reloadTime: 2.4,
    ammoKey: 'ammoShotgun',
    auto: false,
    pellets: 7,
    spread: 0.072,
    moveSpread: 0.095,
    adsSpread: 0.048,
    recoilPitch: 0.062,
    recoilYaw: 0.014,
    range: 46,
    adsFov: 58
  },
  pistol: {
    id: 'pistol',
    name: 'USP-S Survivor',
    slot: 3,
    model: 'pistol',
    damage: 28,
    headMult: 2.4,
    rpm: 330,
    magSize: 15,
    reloadTime: 1.45,
    ammoKey: 'ammoPistol',
    auto: false,
    pellets: 1,
    spread: 0.009,
    moveSpread: 0.024,
    adsSpread: 0.003,
    recoilPitch: 0.015,
    recoilYaw: 0.005,
    range: 95,
    adsFov: 58
  },
  sniper: {
    id: 'sniper',
    name: 'AWP Deadzone',
    slot: 4,
    model: 'sniper',
    damage: 115,
    headMult: 2.8,
    rpm: 46,
    magSize: 5,
    reloadTime: 2.7,
    ammoKey: 'ammoRifle',
    auto: false,
    pellets: 1,
    spread: 0.003,
    moveSpread: 0.05,
    adsSpread: 0.0005,
    recoilPitch: 0.075,
    recoilYaw: 0.01,
    range: 230,
    adsFov: 24,
    scoped: true
  },
  axe: {
    id: 'axe',
    name: 'Rìu Sinh Tồn',
    slot: 5,
    model: 'axe',
    damage: 46,
    headMult: 1.6,
    rpm: 95,
    magSize: 0,
    reloadTime: 0,
    ammoKey: null,
    auto: false,
    melee: true,
    range: 3.8,
    adsFov: 70
  }
};

export const INITIAL_INVENTORY = {
  wood: 18,
  stone: 10,
  scrap: 12,
  cloth: 4,
  foodCan: 3,
  cookedMeal: 1,
  energyDrink: 2,
  bandage: 2,
  medkit: 1,
  ammoRifle: 90,
  ammoShotgun: 16,
  ammoPistol: 45
};

export const INITIAL_UNLOCKED_WEAPONS = ['ak47', 'pistol', 'axe'];

export const BUILD_PIECES = {
  floor: {
    id: 'floor',
    key: '1',
    name: 'Sàn Gỗ',
    desc: 'Nền/sàn chống zombie (4×4m)',
    cost: { wood: 4 },
    size: [4, 0.28, 4],
    hp: 220,
    walkable: true,
    solid: true
  },
  wall: {
    id: 'wall',
    key: '2',
    name: 'Tường Gỗ Cố Thủ',
    desc: 'Tường chắn cao 3.2m',
    cost: { wood: 4, scrap: 1 },
    size: [4, 3.2, 0.35],
    hp: 300,
    solid: true
  },
  doorway: {
    id: 'doorway',
    key: '3',
    name: 'Khung Cửa Phòng Thủ',
    desc: 'Người chơi đi qua, chắn zombie',
    cost: { wood: 3, scrap: 1 },
    size: [4, 3.2, 0.35],
    hp: 260,
    solid: true,
    isDoorway: true
  },
  ramp: {
    id: 'ramp',
    key: '4',
    name: 'Cầu Thang Gỗ',
    desc: 'Lên tầng 2 hoặc mái nhà',
    cost: { wood: 4 },
    size: [4, 3.0, 4],
    hp: 200,
    isRamp: true,
    solid: false
  },
  barricade: {
    id: 'barricade',
    key: '5',
    name: 'Rào Chông Sắt',
    desc: 'Gây sát thương cho zombie đập vào',
    cost: { wood: 3, scrap: 2 },
    size: [3.4, 1.35, 0.75],
    hp: 260,
    solid: true,
    spikeDamage: 18
  },
  campfire: {
    id: 'campfire',
    key: '6',
    name: 'Lửa Trại Sinh Tồn',
    desc: 'Chiếu sáng đêm, hồi Năng lượng & Máu',
    cost: { wood: 5, stone: 3 },
    size: [1.5, 0.7, 1.5],
    hp: 150,
    solid: false,
    isCampfire: true
  }
};

export const CRAFT_RECIPES = [
  {
    id: 'cookedMeal',
    name: 'Bữa Ăn Nóng',
    category: 'Sinh tồn',
    desc: '+55 Thức ăn, +25 Năng lượng, +15 Máu',
    cost: { foodCan: 1, wood: 2 },
    output: { cookedMeal: 1 }
  },
  {
    id: 'energyDrink',
    name: 'Nước Tăng Lực',
    category: 'Sinh tồn',
    desc: '+65 Năng lượng, +10 Thức ăn',
    cost: { foodCan: 1, cloth: 1 },
    output: { energyDrink: 1 }
  },
  {
    id: 'bandage',
    name: 'Băng Gạc Y Tế',
    category: 'Y tế',
    desc: '+30 Máu nhanh',
    cost: { cloth: 2 },
    output: { bandage: 1 }
  },
  {
    id: 'medkit',
    name: 'Hộp Cứu Thương',
    category: 'Y tế',
    desc: '+80 Máu, +20 Năng lượng',
    cost: { cloth: 3, scrap: 1 },
    output: { medkit: 1 }
  },
  {
    id: 'ammoRifle',
    name: 'Đạn Súng Trường (×30)',
    category: 'Đạn dược',
    desc: 'Cho AK-47 & AWP',
    cost: { scrap: 2, stone: 1 },
    output: { ammoRifle: 30 }
  },
  {
    id: 'ammoShotgun',
    name: 'Đạn Shotgun (×12)',
    category: 'Đạn dược',
    desc: 'Cho M870 Tactical',
    cost: { scrap: 2 },
    output: { ammoShotgun: 12 }
  },
  {
    id: 'ammoPistol',
    name: 'Đạn Súng Lục (×24)',
    category: 'Đạn dược',
    desc: 'Cho USP-S',
    cost: { scrap: 1 },
    output: { ammoPistol: 24 }
  },
  {
    id: 'unlock_shotgun',
    name: 'Chế Tạo M870 Shotgun',
    category: 'Vũ khí',
    desc: 'Mở khóa Shotgun (Phím 2) + 16 đạn',
    cost: { scrap: 8, wood: 4 },
    unlockWeapon: 'shotgun',
    output: { ammoShotgun: 16 }
  },
  {
    id: 'unlock_sniper',
    name: 'Chế Tạo AWP Marksman',
    category: 'Vũ khí',
    desc: 'Mở khóa Sniper ngắm xa (Phím 4) + 15 đạn',
    cost: { scrap: 12, wood: 6, stone: 4 },
    unlockWeapon: 'sniper',
    output: { ammoRifle: 15 }
  }
];

export const ZOMBIE_TYPES = {
  walker: {
    id: 'walker',
    name: 'Zombie Lang Thang',
    hp: 95,
    speed: 2.35,
    nightSpeed: 3.4,
    damage: 11,
    attackRange: 1.75,
    attackCooldown: 1.15,
    scale: 1.0,
    score: 100
  },
  runner: {
    id: 'runner',
    name: 'Zombie Điên Cuồng',
    hp: 70,
    speed: 4.1,
    nightSpeed: 5.3,
    damage: 9,
    attackRange: 1.65,
    attackCooldown: 0.85,
    scale: 0.94,
    score: 140
  },
  brute: {
    id: 'brute',
    name: 'Zombie Đột Biến',
    hp: 260,
    speed: 1.85,
    nightSpeed: 2.55,
    damage: 24,
    attackRange: 2.2,
    attackCooldown: 1.5,
    scale: 1.32,
    score: 300
  }
};

export function getCycleInfo(worldTimeSeconds) {
  const dayNumber = Math.floor(worldTimeSeconds / CYCLE_DURATION) + 1;
  const t = ((worldTimeSeconds % CYCLE_DURATION) + CYCLE_DURATION) % CYCLE_DURATION;
  const isNight = t >= DAY_DURATION;
  const phaseTime = isNight ? (t - DAY_DURATION) : t;
  const phaseDuration = isNight ? NIGHT_DURATION : DAY_DURATION;
  const remaining = Math.max(0, phaseDuration - phaseTime);
  const phaseProgress = phaseTime / phaseDuration;

  // Map 0..600 (day) -> 06:00..18:00, 600..900 (night) -> 18:00..06:00
  let clockHours;
  if (!isNight) {
    clockHours = 6 + (t / DAY_DURATION) * 12;
  } else {
    clockHours = (18 + ((t - DAY_DURATION) / NIGHT_DURATION) * 12) % 24;
  }
  const hh = Math.floor(clockHours);
  const mm = Math.floor((clockHours - hh) * 60);
  const clockStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

  return { dayNumber, cycleTime: t, isNight, phaseProgress, remaining, clockStr, clockHours };
}
