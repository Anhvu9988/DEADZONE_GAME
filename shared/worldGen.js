import { WORLD_HALF } from './constants.js';

// Deterministic hash & smooth 2D value noise (shared identically by server & client)
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export function fbm(x, z) {
  let v = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += (noise2D(x * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return v;
}

// Road network: crossroad through center + winding outskirts
export function getRoadFactor(x, z) {
  const curveX = Math.sin(z * 0.018) * 14;
  const curveZ = Math.cos(x * 0.016) * 12;
  const dMainNS = Math.abs(x - curveX);
  const dMainEW = Math.abs(z - curveZ);
  const d = Math.min(dMainNS, dMainEW);
  if (d < 4.5) return 1;
  if (d < 8.0) return 1 - (d - 4.5) / 3.5;
  return 0;
}

// 8 Enterable Abandoned Houses spread across the 360x360m map
export const ABANDONED_HOUSES = [
  { id: 'house_town_nw', name: 'Nhà Hoang Phía Bắc', x: -34, z: -28, w: 12, d: 10, h: 4.2, rot: 0, style: 'brick', doorSide: 'south', roof: 'gable' },
  { id: 'house_gas_ne', name: 'Trạm Xăng Đổ Nát', x: 38, z: -32, w: 14, d: 9, h: 4.0, rot: 0, style: 'concrete', doorSide: 'west', roof: 'flat' },
  { id: 'house_clinic_sw', name: 'Phòng Khám Bỏ Hoang', x: -46, z: 36, w: 13, d: 11, h: 4.4, rot: 0, style: 'plaster', doorSide: 'east', roof: 'flat' },
  { id: 'house_warehouse_se', name: 'Kho Hàng Cũ', x: 52, z: 44, w: 16, d: 12, h: 5.2, rot: 0, style: 'metal', doorSide: 'north', roof: 'gable' },
  { id: 'house_farm_w', name: 'Trang Trại Tận Thế', x: -102, z: -22, w: 12, d: 10, h: 4.2, rot: 0, style: 'wood', doorSide: 'east', roof: 'gable' },
  { id: 'house_checkpoint_n', name: 'Chốt Kiểm Soát Quân Sự', x: 8, z: -105, w: 14, d: 9, h: 4.0, rot: 0, style: 'concrete', doorSide: 'south', roof: 'flat' },
  { id: 'house_villa_e', name: 'Biệt Thự Đổ Nát', x: 108, z: -18, w: 14, d: 12, h: 4.6, rot: 0, style: 'plaster', doorSide: 'west', roof: 'gable' },
  { id: 'house_cottage_s', name: 'Nhà Rừng Phía Nam', x: -16, z: 108, w: 11, d: 9, h: 4.0, rot: 0, style: 'brick', doorSide: 'north', roof: 'gable' }
];

// Slightly uneven rolling hills, flattened gently around roads & abandoned house pads
export function getTerrainHeight(x, z) {
  const baseHills = fbm(x * 0.011 + 3.1, z * 0.011 - 1.7) * 7.2;
  const midBumps = fbm(x * 0.038 - 7.4, z * 0.038 + 5.2) * 1.45;
  const micro = (noise2D(x * 0.12, z * 0.12) - 0.5) * 0.32;

  let h = baseHills + midBumps + micro;

  // Raise perimeter hills smoothly near world border so map feels naturally enclosed
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > WORLD_HALF - 26) {
    const t = Math.min(1, (edgeDist - (WORLD_HALF - 26)) / 26);
    h += t * t * 14.0;
  }

  // Gently soften slope on roads
  const road = getRoadFactor(x, z);
  if (road > 0) {
    const roadBase = baseHills * 0.65;
    h = h * (1 - road * 0.65) + roadBase * (road * 0.65);
  }

  // Flatten building pads smoothly so abandoned houses sit cleanly on terrain
  for (const house of ABANDONED_HOUSES) {
    const dx = Math.max(0, Math.abs(x - house.x) - (house.w * 0.5 + 1.5));
    const dz = Math.max(0, Math.abs(z - house.z) - (house.d * 0.5 + 1.5));
    const dist = Math.hypot(dx, dz);
    if (dist < 8) {
      const padH = fbm(house.x * 0.011 + 3.1, house.z * 0.011 - 1.7) * 5.2;
      const blend = 1 - smoothstep(dist / 8);
      h = h * (1 - blend) + padH * blend;
    }
  }

  return h;
}

// Generate deterministic collision boxes for all abandoned house walls (leaving wide 2.4m doorways!)
export function getHouseWallColliders() {
  const boxes = [];
  const wallT = 0.45;
  const doorW = 2.6;

  for (const house of ABANDONED_HOUSES) {
    const baseY = getTerrainHeight(house.x, house.z);
    const hw = house.w / 2;
    const hd = house.d / 2;
    const minY = baseY - 0.5;
    const maxY = baseY + house.h;

    const addSegmentedWall = (isNS, fixedCoord, spanHalf, hasDoor) => {
      if (!hasDoor) {
        if (isNS) {
          boxes.push({ minX: house.x - spanHalf, maxX: house.x + spanHalf, minY, maxY, minZ: fixedCoord - wallT / 2, maxZ: fixedCoord + wallT / 2, houseId: house.id });
        } else {
          boxes.push({ minX: fixedCoord - wallT / 2, maxX: fixedCoord + wallT / 2, minY, maxY, minZ: house.z - spanHalf, maxZ: house.z + spanHalf, houseId: house.id });
        }
      } else {
        const seg = spanHalf - doorW / 2;
        if (seg > 0.3) {
          if (isNS) {
            boxes.push({ minX: house.x - spanHalf, maxX: house.x - doorW / 2, minY, maxY, minZ: fixedCoord - wallT / 2, maxZ: fixedCoord + wallT / 2, houseId: house.id });
            boxes.push({ minX: house.x + doorW / 2, maxX: house.x + spanHalf, minY, maxY, minZ: fixedCoord - wallT / 2, maxZ: fixedCoord + wallT / 2, houseId: house.id });
          } else {
            boxes.push({ minX: fixedCoord - wallT / 2, maxX: fixedCoord + wallT / 2, minY, maxY, minZ: house.z - spanHalf, maxZ: house.z - doorW / 2, houseId: house.id });
            boxes.push({ minX: fixedCoord - wallT / 2, maxX: fixedCoord + wallT / 2, minY, maxY, minZ: house.z + doorW / 2, maxZ: house.z + spanHalf, houseId: house.id });
          }
        }
      }
    };

    addSegmentedWall(true, house.z - hd, hw, house.doorSide === 'north');
    addSegmentedWall(true, house.z + hd, hw, house.doorSide === 'south');
    addSegmentedWall(false, house.x - hw, hd, house.doorSide === 'west');
    addSegmentedWall(false, house.x + hw, hd, house.doorSide === 'east');
  }
  return boxes;
}

export function isInsideHousePad(x, z, margin = 2.5) {
  for (const h of ABANDONED_HOUSES) {
    if (Math.abs(x - h.x) < h.w / 2 + margin && Math.abs(z - h.z) < h.d / 2 + margin) {
      return true;
    }
  }
  return false;
}

// Deterministic seeded PRNG (Mulberry32)
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic world props & harvestable nodes (trees, rocks, wrecks, loot crates)
export function generateWorldProps() {
  const rng = mulberry32(20261201);
  const trees = [];
  const rocks = [];
  const cars = [];
  const barrels = [];
  const streetlights = [];

  // Trees (pine & dead birch)
  for (let i = 0; i < 165; i++) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 18);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 18);
    if (getRoadFactor(x, z) > 0.1 || isInsideHousePad(x, z, 4.5)) continue;
    if (Math.hypot(x, z) < 14) continue; // Keep spawn area clear
    trees.push({
      id: `tree_${i}`,
      x,
      z,
      y: getTerrainHeight(x, z),
      scale: 0.9 + rng() * 0.75,
      rot: rng() * Math.PI * 2,
      kind: rng() < 0.62 ? 'tree_pine' : 'tree_dead'
    });
  }

  // Rocks (harvestable for stone)
  for (let i = 0; i < 85; i++) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 20);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 20);
    if (getRoadFactor(x, z) > 0.2 || isInsideHousePad(x, z, 3.5)) continue;
    if (Math.hypot(x, z) < 12) continue;
    rocks.push({
      id: `rock_${i}`,
      x,
      z,
      y: getTerrainHeight(x, z),
      scale: 0.8 + rng() * 1.25,
      rot: rng() * Math.PI * 2
    });
  }

  // Abandoned police cars & sedans along roads (harvestable for scrap)
  for (let i = 0; i < 20; i++) {
    const alongNS = i % 2 === 0;
    const t = -140 + (i / 19) * 280 + (rng() - 0.5) * 14;
    const x = alongNS ? Math.sin(t * 0.018) * 14 + (rng() - 0.5) * 6.5 : t;
    const z = alongNS ? t : Math.cos(t * 0.016) * 12 + (rng() - 0.5) * 6.5;
    if (isInsideHousePad(x, z, 3) || Math.hypot(x, z) < 12) continue;
    cars.push({
      id: `car_${i}`,
      x,
      z,
      y: getTerrainHeight(x, z),
      rot: (alongNS ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.85,
      kind: rng() < 0.45 ? 'car_police' : 'car_sedan'
    });
  }

  // Streetlights along main crossroads
  for (let d = -135; d <= 135; d += 30) {
    if (Math.abs(d) < 14) continue;
    const x1 = Math.sin(d * 0.018) * 14 + 5.8;
    streetlights.push({ x: x1, z: d, y: getTerrainHeight(x1, d), rot: -Math.PI / 2, lit: Math.abs(d) % 60 === 15 });
    const z2 = Math.cos(d * 0.016) * 12 + 5.8;
    streetlights.push({ x: d, z: z2, y: getTerrainHeight(d, z2), rot: Math.PI, lit: Math.abs(d) % 60 === 15 });
  }

  // Barrels & supply crates near houses & cars
  let bIdx = 0;
  for (const h of ABANDONED_HOUSES) {
    for (let k = 0; k < 4; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.max(h.w, h.d) * 0.5 + 1.8 + rng() * 3.5;
      const x = h.x + Math.cos(ang) * dist;
      const z = h.z + Math.sin(ang) * dist;
      barrels.push({
        id: `prop_${bIdx++}`,
        x,
        z,
        y: getTerrainHeight(x, z),
        rot: rng() * Math.PI * 2,
        kind: k % 2 === 0 ? 'barrel' : 'crate'
      });
    }
  }

  return { trees, rocks, cars, barrels, streetlights };
}

// Loot spawn points inside abandoned houses & around village center
export function generateLootSpawns() {
  const spawns = [];
  let id = 1;
  const lootPool = ['foodCan', 'energyDrink', 'medkit', 'bandage', 'ammoRifle', 'ammoShotgun', 'scrap', 'wood', 'cloth'];

  for (const h of ABANDONED_HOUSES) {
    const baseY = getTerrainHeight(h.x, h.z);
    const offsets = [
      [-h.w * 0.28, -h.d * 0.25],
      [h.w * 0.28, -h.d * 0.22],
      [0, h.d * 0.25]
    ];
    for (let i = 0; i < offsets.length; i++) {
      const kind = lootPool[(id * 3 + i * 2) % lootPool.length];
      spawns.push({
        id: `loot_${id++}`,
        x: h.x + offsets[i][0],
        y: baseY + 0.35,
        z: h.z + offsets[i][1],
        kind,
        amount: kind.startsWith('ammo') ? 24 : (kind === 'scrap' || kind === 'wood' ? 5 : 2)
      });
    }
  }

  // Starter supply crates near spawn road intersection
  const starter = [
    { x: 5, z: -6, kind: 'foodCan', amount: 2 },
    { x: -6, z: -5, kind: 'ammoRifle', amount: 30 },
    { x: 7, z: 6, kind: 'wood', amount: 8 },
    { x: -7, z: 7, kind: 'scrap', amount: 6 },
    { x: 0, z: -12, kind: 'medkit', amount: 1 }
  ];
  for (const s of starter) {
    spawns.push({
      id: `loot_${id++}`,
      x: s.x,
      y: getTerrainHeight(s.x, s.z) + 0.35,
      z: s.z,
      kind: s.kind,
      amount: s.amount
    });
  }

  return spawns;
}
