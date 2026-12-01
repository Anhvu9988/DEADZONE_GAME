import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import {
  DAY_DURATION,
  CYCLE_DURATION,
  WORLD_HALF,
  WEAPONS,
  BUILD_PIECES,
  ZOMBIE_TYPES,
  getCycleInfo
} from '../shared/constants.js';
import {
  getTerrainHeight,
  getHouseWallColliders,
  isInsideHousePad,
  generateLootSpawns
} from '../shared/worldGen.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm'
};

const HOUSE_COLLIDERS = getHouseWallColliders();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function sanitizeText(str, maxLen = 24) {
  return String(str || '').replace(/[^\p{L}\p{N}\s_\-!.?/]/gu, '').trim().slice(0, maxLen);
}

class GameRoom {
  constructor(id) {
    this.id = id;
    this.worldTime = 110; // Start ~08:12 AM in crisp daylight
    this.players = new Map();
    this.zombies = new Map();
    this.buildings = new Map();
    this.loots = new Map();
    this.nextEntityId = 1;
    this.spawnTimer = 0;
    this.lastNightState = false;

    for (const sp of generateLootSpawns()) {
      this.loots.set(sp.id, { ...sp, respawnAt: 0 });
    }
  }

  broadcast(msg, excludeId = null) {
    const raw = JSON.stringify(msg);
    for (const [pid, p] of this.players) {
      if (pid !== excludeId && p.ws.readyState === 1) {
        p.ws.send(raw);
      }
    }
  }

  sendTo(player, msg) {
    if (player.ws.readyState === 1) {
      player.ws.send(JSON.stringify(msg));
    }
  }

  addPlayer(ws, name) {
    const id = `p${this.nextEntityId++}`;
    const spawnAng = (this.players.size * 2.1) % (Math.PI * 2);
    const x = Math.cos(spawnAng) * 3.5;
    const z = Math.sin(spawnAng) * 3.5;
    const y = getTerrainHeight(x, z);

    const player = {
      id,
      ws,
      name: sanitizeText(name, 18) || `Survivor_${this.nextEntityId}`,
      accentHue: (this.players.size * 67) % 360,
      x,
      y,
      z,
      yaw: 0,
      pitch: 0,
      weapon: 'ak47',
      crouch: false,
      sprinting: false,
      animSpeed: 0,
      hp: 100,
      alive: true,
      kills: 0
    };
    this.players.set(id, player);

    this.sendTo(player, {
      type: 'welcome',
      id,
      roomId: this.id,
      worldTime: this.worldTime,
      buildings: [...this.buildings.values()],
      loots: [...this.loots.values()].filter((l) => l.respawnAt === 0),
      players: [...this.players.values()].map((p) => this.serializePlayer(p)),
      zombies: [...this.zombies.values()].map((z) => this.serializeZombie(z))
    });

    this.broadcast({ type: 'playerJoined', player: this.serializePlayer(player) }, id);
    this.broadcast({ type: 'system', text: `${player.name} đã tham gia khu vực sinh tồn.` });
    return player;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.broadcast({ type: 'playerLeft', id });
    this.broadcast({ type: 'system', text: `${p.name} đã rời khỏi phòng.` });
  }

  serializePlayer(p) {
    return {
      id: p.id,
      n: p.name,
      h: p.accentHue,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
      yw: +p.yaw.toFixed(3),
      pt: +p.pitch.toFixed(3),
      w: p.weapon,
      c: p.crouch ? 1 : 0,
      s: p.sprinting ? 1 : 0,
      sp: +p.animSpeed.toFixed(2),
      hp: Math.round(p.hp),
      al: p.alive ? 1 : 0,
      k: p.kills
    };
  }

  serializeZombie(z) {
    return {
      id: z.id,
      t: z.type,
      x: +z.x.toFixed(2),
      y: +z.y.toFixed(2),
      z: +z.z.toFixed(2),
      yw: +z.yaw.toFixed(2),
      hp: Math.round(z.hp),
      mhp: z.maxHp,
      st: z.state // 0 idle/wander, 1 chase, 2 attack
    };
  }

  spawnZombieNear(anchorX, anchorZ, isNight, forcedType = null) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 26 + Math.random() * 42;
      const x = clamp(anchorX + Math.cos(ang) * dist, -WORLD_HALF + 16, WORLD_HALF - 16);
      const z = clamp(anchorZ + Math.sin(ang) * dist, -WORLD_HALF + 16, WORLD_HALF - 16);
      if (isInsideHousePad(x, z, 2.5)) continue;

      let type = forcedType;
      if (!type) {
        const r = Math.random();
        if (isNight) {
          type = r < 0.44 ? 'runner' : r < 0.62 ? 'brute' : 'walker';
        } else {
          type = r < 0.72 ? 'walker' : r < 0.92 ? 'runner' : 'brute';
        }
      }
      const cfg = ZOMBIE_TYPES[type];
      const id = `z${this.nextEntityId++}`;
      const y = getTerrainHeight(x, z);
      this.zombies.set(id, {
        id,
        type,
        x,
        y,
        z,
        yaw: Math.random() * Math.PI * 2,
        hp: cfg.hp,
        maxHp: cfg.hp,
        state: 0,
        attackCd: 0,
        wanderAng: Math.random() * Math.PI * 2,
        wanderTimer: 2 + Math.random() * 4
      });
      return true;
    }
    return false;
  }

  handleMessage(player, msg) {
    switch (msg.type) {
      case 'state': {
        player.x = clamp(Number(msg.x) || 0, -WORLD_HALF + 2, WORLD_HALF - 2);
        player.z = clamp(Number(msg.z) || 0, -WORLD_HALF + 2, WORLD_HALF - 2);
        const ground = getTerrainHeight(player.x, player.z);
        player.y = clamp(Number(msg.y) || ground, ground - 2, ground + 45);
        player.yaw = Number(msg.yaw) || 0;
        player.pitch = clamp(Number(msg.pitch) || 0, -1.55, 1.55);
        if (WEAPONS[msg.weapon]) player.weapon = msg.weapon;
        player.crouch = !!msg.crouch;
        player.sprinting = !!msg.sprinting;
        player.animSpeed = clamp(Number(msg.animSpeed) || 0, 0, 12);
        break;
      }

      case 'shoot': {
        if (!player.alive) return;
        const w = WEAPONS[msg.weapon] || WEAPONS[player.weapon];
        if (!w) return;

        this.broadcast({
          type: 'playerShot',
          id: player.id,
          weapon: w.id,
          origin: msg.origin,
          hitPoint: msg.hitPoint
        }, player.id);

        const hits = Array.isArray(msg.hits) ? msg.hits.slice(0, 8) : [];
        for (const h of hits) {
          const z = this.zombies.get(h.zombieId);
          if (!z) continue;
          const dist = Math.hypot(z.x - player.x, z.z - player.z);
          if (dist > w.range + 8) continue;

          const headshot = !!h.headshot;
          const dmg = w.damage * (headshot ? w.headMult : 1);
          z.hp -= dmg;
          this.broadcast({
            type: 'zombieHit',
            id: z.id,
            hp: Math.max(0, Math.round(z.hp)),
            headshot,
            by: player.id
          });

          if (z.hp <= 0) {
            this.killZombie(z, player);
          }
        }
        break;
      }

      case 'placeBuild': {
        if (!player.alive) return;
        const piece = BUILD_PIECES[msg.pieceType];
        if (!piece || this.buildings.size >= 240) return;

        const bx = clamp(Number(msg.x) || 0, -WORLD_HALF + 5, WORLD_HALF - 5);
        const bz = clamp(Number(msg.z) || 0, -WORLD_HALF + 5, WORLD_HALF - 5);
        if (Math.hypot(bx - player.x, bz - player.z) > 16) return;
        const ground = getTerrainHeight(bx, bz);
        const by = clamp(Number(msg.y) || ground, ground - 1, ground + 22);
        const rotY = Number(msg.rotY) || 0;

        const b = {
          id: `b${this.nextEntityId++}`,
          type: piece.id,
          x: +bx.toFixed(2),
          y: +by.toFixed(2),
          z: +bz.toFixed(2),
          rotY: +rotY.toFixed(3),
          hp: piece.hp,
          maxHp: piece.hp,
          owner: player.name
        };
        this.buildings.set(b.id, b);
        this.broadcast({ type: 'buildAdded', building: b });
        break;
      }

      case 'removeBuild': {
        if (!player.alive) return;
        const b = this.buildings.get(msg.id);
        if (!b) return;
        if (Math.hypot(b.x - player.x, b.z - player.z) > 12) return;
        this.buildings.delete(b.id);
        this.broadcast({ type: 'buildRemoved', id: b.id });
        break;
      }

      case 'pickupLoot': {
        if (!player.alive) return;
        const loot = this.loots.get(msg.id);
        if (!loot || loot.respawnAt > 0) return;
        if (Math.hypot(loot.x - player.x, loot.z - player.z) > 6.5) return;

        if (loot.temporary) {
          this.loots.delete(loot.id);
        } else {
          loot.respawnAt = Date.now() + 90_000;
        }
        this.sendTo(player, { type: 'lootGranted', kind: loot.kind, amount: loot.amount, id: loot.id });
        this.broadcast({ type: 'lootTaken', id: loot.id });
        break;
      }

      case 'hpSync': {
        if (!player.alive) return;
        player.hp = clamp(Number(msg.hp) || 0, 0, 100);
        if (player.hp <= 0) {
          player.alive = false;
          this.broadcast({ type: 'playerDied', id: player.id, name: player.name, cause: 'đói kiệt sức' });
        }
        break;
      }

      case 'respawn': {
        player.hp = 100;
        player.alive = true;
        player.x = (Math.random() - 0.5) * 8;
        player.z = (Math.random() - 0.5) * 8;
        player.y = getTerrainHeight(player.x, player.z);
        this.broadcast({ type: 'playerRespawned', id: player.id, x: player.x, y: player.y, z: player.z });
        break;
      }

      case 'chat': {
        const text = sanitizeText(msg.text, 120);
        if (!text) return;
        if (text.startsWith('/time ')) {
          const mode = text.slice(6).trim().toLowerCase();
          const dayBase = Math.floor(this.worldTime / CYCLE_DURATION) * CYCLE_DURATION;
          if (mode === 'day') this.worldTime = dayBase + 150;
          else if (mode === 'dusk') this.worldTime = dayBase + DAY_DURATION - 18;
          else if (mode === 'night') this.worldTime = dayBase + DAY_DURATION + 30;
          else if (mode === 'dawn') this.worldTime = dayBase + CYCLE_DURATION - 12;
          this.broadcast({ type: 'system', text: `${player.name} đã chuyển thời gian sang: ${mode.toUpperCase()}` });
          return;
        }
        if (text === '/horde') {
          const { isNight } = getCycleInfo(this.worldTime);
          for (let i = 0; i < 6; i++) this.spawnZombieNear(player.x, player.z, true);
          this.broadcast({ type: 'system', text: `CẢNH BÁO: ${player.name} đã gọi 1 đợt Zombie tấn công! (${isNight ? 'Đêm' : 'Ngày'})` });
          return;
        }
        this.broadcast({ type: 'chat', name: player.name, text });
        break;
      }
    }
  }

  killZombie(z, killer = null) {
    this.zombies.delete(z.id);
    if (killer) killer.kills += 1;
    this.broadcast({
      type: 'zombieDead',
      id: z.id,
      killerId: killer ? killer.id : null,
      killerName: killer ? killer.name : 'Rào Chông',
      zombieType: z.type
    });

    // 50% chance to drop survival loot at zombie corpse
    if (Math.random() < 0.55) {
      const dropPool = ['ammoRifle', 'ammoShotgun', 'ammoPistol', 'foodCan', 'cloth', 'scrap', 'energyDrink', 'bandage'];
      const kind = dropPool[Math.floor(Math.random() * dropPool.length)];
      const amount = kind.startsWith('ammo') ? 15 : 2;
      const drop = {
        id: `drop_${this.nextEntityId++}`,
        x: +z.x.toFixed(2),
        y: +(getTerrainHeight(z.x, z.z) + 0.35).toFixed(2),
        z: +z.z.toFixed(2),
        kind,
        amount,
        respawnAt: 0,
        temporary: true
      };
      this.loots.set(drop.id, drop);
      this.broadcast({ type: 'lootSpawned', loot: drop });
    }
  }

  tick(dt) {
    if (this.players.size === 0) return;

    this.worldTime += dt;
    const cycle = getCycleInfo(this.worldTime);
    if (cycle.isNight !== this.lastNightState) {
      this.lastNightState = cycle.isNight;
      this.broadcast({
        type: 'system',
        text: cycle.isNight
          ? `ĐÊM NGÀY ${cycle.dayNumber} ĐÃ BUÔNG XUỐNG (5 phút) — Zombie đang trở nên hung hãn!`
          : `BÌNH MINH NGÀY ${cycle.dayNumber} (10 phút) — Ánh sáng trở lại, hãy ra ngoài tìm tài nguyên!`
      });
    }

    // Respawn world loot crates
    const now = Date.now();
    for (const loot of this.loots.values()) {
      if (loot.respawnAt > 0 && now >= loot.respawnAt) {
        loot.respawnAt = 0;
        this.broadcast({ type: 'lootSpawned', loot });
      }
    }

    const alivePlayers = [...this.players.values()].filter((p) => p.alive);
    if (alivePlayers.length === 0) {
      this.broadcastSnapshot();
      return;
    }

    // Spawn zombies steadily up to day/night cap
    const maxZombies = cycle.isNight
      ? Math.min(48, 18 + alivePlayers.length * 8)
      : Math.min(24, 10 + alivePlayers.length * 4);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.zombies.size < maxZombies) {
      const anchor = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
      this.spawnZombieNear(anchor.x, anchor.z, cycle.isNight);
      this.spawnTimer = cycle.isNight ? 1.4 : 3.2;
    }

    // Update zombie AI
    const zList = [...this.zombies.values()];
    for (const z of zList) {
      if (!this.zombies.has(z.id)) continue;
      const cfg = ZOMBIE_TYPES[z.type];
      z.attackCd = Math.max(0, z.attackCd - dt);

      // Find nearest alive player
      let nearest = null;
      let nearestDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - z.x, p.z - z.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = p;
        }
      }

      // Despawn very distant zombies so they respawn around active players
      if (nearestDist > 125) {
        this.zombies.delete(z.id);
        continue;
      }

      let moveX = 0;
      let moveZ = 0;
      const speed = cycle.isNight ? cfg.nightSpeed : cfg.speed;

      if (nearest && nearestDist < (cycle.isNight ? 95 : 68)) {
        z.state = 1;
        const dx = nearest.x - z.x;
        const dz = nearest.z - z.z;
        const len = Math.max(0.001, nearestDist);
        z.yaw = Math.atan2(dx, dz);

        if (nearestDist <= cfg.attackRange) {
          z.state = 2;
          if (z.attackCd <= 0) {
            z.attackCd = cfg.attackCooldown;
            nearest.hp = Math.max(0, nearest.hp - cfg.damage);
            this.broadcast({ type: 'zombieAttack', id: z.id, targetId: nearest.id, damage: cfg.damage, targetHp: Math.round(nearest.hp) });
            if (nearest.hp <= 0 && nearest.alive) {
              nearest.alive = false;
              this.broadcast({ type: 'playerDied', id: nearest.id, name: nearest.name, cause: cfg.name });
            }
          }
        } else {
          moveX = (dx / len) * speed;
          moveZ = (dz / len) * speed;
        }
      } else {
        z.state = 0;
        z.wanderTimer -= dt;
        if (z.wanderTimer <= 0) {
          z.wanderAng += (Math.random() - 0.5) * 2.2;
          z.wanderTimer = 2 + Math.random() * 4;
        }
        z.yaw = z.wanderAng;
        moveX = Math.sin(z.wanderAng) * speed * 0.32;
        moveZ = Math.cos(z.wanderAng) * speed * 0.32;
      }

      // Separation force from other zombies
      for (const other of zList) {
        if (other === z) continue;
        const sx = z.x - other.x;
        const sz = z.z - other.z;
        const sd2 = sx * sx + sz * sz;
        if (sd2 > 0.0001 && sd2 < 1.35) {
          const sd = Math.sqrt(sd2);
          moveX += (sx / sd) * 1.4;
          moveZ += (sz / sd) * 1.4;
        }
      }

      const nextX = clamp(z.x + moveX * dt, -WORLD_HALF + 4, WORLD_HALF - 4);
      const nextZ = clamp(z.z + moveZ * dt, -WORLD_HALF + 4, WORLD_HALF - 4);

      // Check blocking player-built structures -> zombies attack barricades/walls!
      let blockedByBuild = null;
      for (const b of this.buildings.values()) {
        const piece = BUILD_PIECES[b.type];
        if (!piece || !piece.solid) continue;
        const rad = Math.max(piece.size[0], piece.size[2]) * 0.48;
        if (Math.hypot(nextX - b.x, nextZ - b.z) < rad + 0.55) {
          blockedByBuild = { b, piece };
          break;
        }
      }

      if (blockedByBuild) {
        z.state = 2;
        if (z.attackCd <= 0) {
          z.attackCd = cfg.attackCooldown;
          const { b, piece } = blockedByBuild;
          b.hp -= cfg.damage * 1.1;
          this.broadcast({ type: 'buildDamaged', id: b.id, hp: Math.max(0, Math.round(b.hp)) });
          if (piece.spikeDamage) {
            z.hp -= piece.spikeDamage;
            this.broadcast({ type: 'zombieHit', id: z.id, hp: Math.max(0, Math.round(z.hp)), headshot: false, by: null });
            if (z.hp <= 0) {
              this.killZombie(z, null);
              continue;
            }
          }
          if (b.hp <= 0) {
            this.buildings.delete(b.id);
            this.broadcast({ type: 'buildRemoved', id: b.id });
          }
        }
      } else {
        // Slide along abandoned house walls so zombies funnel around them cleanly
        const hitX = this.hitsHouseWall(nextX, z.z, 0.45);
        const hitZ = this.hitsHouseWall(z.x, nextZ, 0.45);
        if (!hitX) z.x = nextX;
        if (!hitZ) z.z = nextZ;
      }

      z.y = getTerrainHeight(z.x, z.z);
    }

    this.broadcastSnapshot();
  }

  hitsHouseWall(x, z, r) {
    for (const c of HOUSE_COLLIDERS) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  broadcastSnapshot() {
    this.broadcast({
      type: 'snapshot',
      t: +this.worldTime.toFixed(2),
      p: [...this.players.values()].map((p) => this.serializePlayer(p)),
      z: [...this.zombies.values()].map((z) => this.serializeZombie(z))
    });
  }
}

export function createGameServer() {
  const rooms = new Map();

  function getOrCreateRoom(roomId) {
    const clean = sanitizeText(roomId, 16).toLowerCase() || 'public';
    if (!rooms.has(clean)) rooms.set(clean, new GameRoom(clean));
    return rooms.get(clean);
  }

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }

    if (urlPath === '/api/rooms') {
      const list = [...rooms.values()].map((r) => ({
        id: r.id,
        players: r.players.size,
        day: getCycleInfo(r.worldTime).dayNumber,
        isNight: getCycleInfo(r.worldTime).isNight
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(list));
      return;
    }

    // Serve static files from dist/
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const filePath = path.resolve(DIST_DIR, rel);
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        // Fallback to index.html for SPA or report build needed
        const indexPath = path.join(DIST_DIR, 'index.html');
        fs.readFile(indexPath, (err2, html) => {
          if (err2) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Chưa build client. Chạy: npm run build');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
        });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentRoom = null;
    let currentPlayer = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'join') {
        if (currentRoom && currentPlayer) {
          currentRoom.removePlayer(currentPlayer.id);
        }
        currentRoom = getOrCreateRoom(msg.roomId);
        currentPlayer = currentRoom.addPlayer(ws, msg.name);
        return;
      }

      if (currentRoom && currentPlayer) {
        currentRoom.handleMessage(currentPlayer, msg);
      }
    });

    ws.on('close', () => {
      if (currentRoom && currentPlayer) {
        currentRoom.removePlayer(currentPlayer.id);
        if (currentRoom.players.size === 0 && currentRoom.id !== 'public') {
          rooms.delete(currentRoom.id);
        }
      }
    });
  });

  // 15 Hz server tick loop
  const TICK_MS = 66;
  const interval = setInterval(() => {
    for (const room of rooms.values()) {
      room.tick(TICK_MS / 1000);
    }
  }, TICK_MS);

  server.on('close', () => {
    clearInterval(interval);
    wss.close();
  });

  return { server, wss, rooms };
}

// Run directly when executed as main entry
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = Number(process.env.PORT) || 3000;
  const { server } = createGameServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[DEADZONE SERVER] Chạy tại http://localhost:${PORT} (Multiplayer LAN/WebSocket /ws)`);
  });
}
