import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  WORLD_HALF,
  EYE_HEIGHT,
  CROUCH_EYE_HEIGHT,
  PLAYER_RADIUS,
  SURVIVAL,
  WEAPONS,
  INITIAL_INVENTORY,
  INITIAL_UNLOCKED_WEAPONS,
  BUILD_PIECES,
  CRAFT_RECIPES,
  ZOMBIE_TYPES,
  getCycleInfo
} from '../../shared/constants.js';
import { getTerrainHeight, getHouseWallColliders } from '../../shared/worldGen.js';
import { createPBRTextures } from './textures.js';
import { loadGameAssets } from './assets.js';
import { createWorld, createBuildingMesh } from './world.js';
import { createFireflyCharacter, createFireflyViewmodel } from './models/fireflyCharacter.js';
import { createZombieMesh } from './models/zombieMesh.js';
import { SoundEngine } from './audio.js';
import { NetClient } from './net.js';
import { createUI } from './ui.js';

const HOUSE_COLLIDERS = getHouseWallColliders();

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export async function startGame() {
  const canvas = document.getElementById('game-canvas');
  const sound = new SoundEngine();

  // PS3/PS4 WebGL Renderer with ACES Filmic Tone Mapping + Shadows + PBR IBL
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 520);
  scene.add(camera);

  // Subtle PS4 Post-Processing Bloom (glows campfires, muzzle flash, zombie eyes & dusk sun)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.32, // subtle strength
    0.38,
    0.92  // high threshold so only bright lights/emissives bloom
  );
  composer.addPass(bloomPass);

  // Player Flashlight (SpotLight attached to camera for the 5-minute Night!)
  const flashlight = new THREE.SpotLight(0xfff4df, 0, 52, Math.PI / 5.2, 0.45, 1.3);
  flashlight.position.set(0.15, -0.05, 0);
  flashlight.target.position.set(0, -0.05, -10);
  camera.add(flashlight);
  camera.add(flashlight.target);

  // Game State
  let inLobby = true;
  let pointerLocked = false;
  let craftOpen = false;
  let buildMode = false;
  let selectedBuildId = 'wall';
  let buildRotY = 0;
  let thirdPerson = false;
  let flashOn = false;

  const player = {
    id: null,
    name: 'Survivor',
    roomId: 'public',
    x: 0,
    y: getTerrainHeight(0, 0),
    z: 0,
    vy: 0,
    yaw: 0,
    pitch: 0,
    onGround: true,
    hp: 100,
    food: 100,
    energy: 100,
    alive: true,
    kills: 0,
    weaponId: 'ak47',
    unlockedWeapons: new Set(INITIAL_UNLOCKED_WEAPONS),
    mags: { ak47: 30, shotgun: 8, pistol: 15, sniper: 5, axe: 0 },
    inv: { ...INITIAL_INVENTORY },
    reloading: false,
    reloadTimer: 0,
    fireCd: 0,
    ads: false,
    recoilVisual: 0,
    crosshairSpread: 0
  };

  let worldTime = 110;
  let lastCycle = getCycleInfo(worldTime);

  const remotePlayers = new Map(); // id -> { data, rig, targetPos, yaw, pitch }
  const zombies = new Map();       // id -> { data, rig, targetPos, yaw }
  const buildings = new Map();     // id -> { data, mesh }
  const loots = new Map();         // id -> { data, mesh }
  const tracers = [];              // { line, ttl }
  const particles = [];            // { mesh, vel, ttl }

  // UI Setup
  const ui = createUI({
    onJoin(name, roomId) {
      sound.unlock();
      player.name = name;
      player.roomId = roomId;
      inLobby = false;
      camera.rotation.set(0, 0, 0, 'YXZ');
      updateCameraVisibility();
      ui.showHUD();
      net.connect(name, roomId);
      requestLock();
    },
    onCloseCraft() {
      craftOpen = false;
      ui.setCraftVisible(false);
      requestLock();
    },
    onResume() {
      ui.setResumeVisible(false);
      requestLock();
    },
    onToggleCam() {
      thirdPerson = !thirdPerson;
      updateCameraVisibility();
    },
    onRespawn() {
      player.hp = 100;
      player.food = 85;
      player.energy = 100;
      player.alive = true;
      ui.setDeathVisible(false);
      net.send({ type: 'respawn' });
      requestLock();
    },
    onUseItem(key) {
      useConsumable(key);
    },
    onCraft(recipeId) {
      craftRecipe(recipeId);
    },
    onChatSubmit(text) {
      if (text) net.send({ type: 'chat', text });
      requestLock();
    }
  });

  // Load Textures & 19 CC0 3D GLB Models
  const textures = createPBRTextures();
  const assets = await loadGameAssets((pct) => ui.setLoadProgress(pct));
  const world = createWorld(scene, textures, assets);

  // Local Firefly Character (visible in Lobby Showcase & TPS mode [V]) + First-Person CS:GO Viewmodel
  const localFirefly = createFireflyCharacter(textures, assets, { name: 'Firefly', showTag: false });
  localFirefly.root.position.set(0, getTerrainHeight(0, 0), 0);
  scene.add(localFirefly.root);

  const viewmodel = createFireflyViewmodel(assets);
  camera.add(viewmodel.root);

  function updateCameraVisibility() {
    localFirefly.root.visible = inLobby || thirdPerson;
    viewmodel.root.visible = !inLobby && !thirdPerson && !buildMode;
  }
  updateCameraVisibility();

  // Build Ghost Preview
  let buildGhost = null;
  function rebuildGhost() {
    if (buildGhost) scene.remove(buildGhost);
    buildGhost = createBuildingMesh(selectedBuildId, textures, assets, true);
    buildGhost.visible = buildMode;
    scene.add(buildGhost);
    ui.renderBuildBar(buildMode, selectedBuildId, player.inv);
  }
  rebuildGhost();

  // Multiplayer WebSocket Client
  const net = new NetClient(handleServerMessage, (status) => {
    ui.addChatLine(`[Mạng] ${status}`, true);
  });

  // Show Lobby once assets ready
  ui.showLobby();

  // Input State
  const keys = new Set();
  let mouseDownL = false;
  let mouseDownR = false;

  function requestLock() {
    if (inLobby || craftOpen || !player.alive || ui.isChatOpen()) return;
    try {
      const p = canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Embedded frames may disallow pointer lock; keyboard/drag fallback remains usable
    }
  }

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    if (!inLobby && !craftOpen && player.alive && !ui.isChatOpen()) {
      ui.setResumeVisible(!pointerLocked);
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (inLobby || craftOpen || !player.alive || ui.isChatOpen()) return;
    sound.unlock();
    if (!pointerLocked) {
      requestLock();
      return;
    }
    if (e.button === 0) {
      mouseDownL = true;
      if (buildMode) {
        tryPlaceBuilding();
      } else {
        tryFire();
      }
    } else if (e.button === 2) {
      mouseDownR = true;
      if (buildMode) {
        buildMode = false;
        buildGhost.visible = false;
        ui.renderBuildBar(false, selectedBuildId, player.inv);
        updateCameraVisibility();
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseDownL = false;
    if (e.button === 2) mouseDownR = false;
  });

  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('mousemove', (e) => {
    if (!pointerLocked || inLobby || craftOpen || !player.alive) return;
    const sens = player.ads && WEAPONS[player.weaponId].scoped ? 0.00085 : 0.0021;
    player.yaw -= e.movementX * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -1.45, 1.45);
    viewmodel.addLookSway(e.movementX, e.movementY);
  });

  window.addEventListener('keydown', (e) => {
    if (inLobby || ui.isChatOpen()) return;
    const code = e.code;

    if (code === 'Enter') {
      e.preventDefault();
      document.exitPointerLock?.();
      ui.setResumeVisible(false);
      ui.openChat();
      return;
    }

    if (code === 'KeyC' || code === 'Tab') {
      e.preventDefault();
      craftOpen = !craftOpen;
      if (craftOpen) {
        document.exitPointerLock?.();
        ui.setResumeVisible(false);
        ui.setCraftVisible(true, player.inv, player.unlockedWeapons);
      } else {
        ui.setCraftVisible(false);
        requestLock();
      }
      return;
    }

    if (craftOpen || !player.alive) return;
    keys.add(code);

    if (code === 'KeyB') {
      buildMode = !buildMode;
      buildGhost.visible = buildMode;
      ui.renderBuildBar(buildMode, selectedBuildId, player.inv);
      updateCameraVisibility();
      return;
    }

    if (code === 'KeyV') {
      thirdPerson = !thirdPerson;
      updateCameraVisibility();
      return;
    }

    if (code === 'KeyF') {
      flashOn = !flashOn;
      flashlight.intensity = flashOn ? 6.5 : 0;
      sound.playTone(flashOn ? 920 : 540, 0.04, 0.12);
      return;
    }

    if (code === 'KeyR') {
      if (buildMode) {
        buildRotY = (buildRotY + Math.PI / 4) % (Math.PI * 2);
        sound.playTone(680, 0.04, 0.1);
      } else {
        startReload();
      }
      return;
    }

    if (code === 'KeyX' && buildMode) {
      tryDismantleBuilding();
      return;
    }

    if (code === 'KeyE') {
      tryInteract();
      return;
    }

    if (code === 'KeyG') {
      if ((player.inv.cookedMeal || 0) > 0) useConsumable('cookedMeal');
      else if ((player.inv.foodCan || 0) > 0) useConsumable('foodCan');
      return;
    }

    if (code === 'KeyH') {
      if ((player.inv.bandage || 0) > 0 && player.hp > 50) useConsumable('bandage');
      else if ((player.inv.medkit || 0) > 0) useConsumable('medkit');
      else if ((player.inv.bandage || 0) > 0) useConsumable('bandage');
      return;
    }

    if (code === 'KeyJ') {
      if ((player.inv.energyDrink || 0) > 0) useConsumable('energyDrink');
      return;
    }

    // Number keys: Build pieces in build mode, otherwise Weapon slots 1–5
    const digitMatch = code.match(/^Digit([1-6])$/);
    if (digitMatch) {
      const n = Number(digitMatch[1]);
      if (buildMode) {
        const piece = Object.values(BUILD_PIECES)[n - 1];
        if (piece) {
          selectedBuildId = piece.id;
          rebuildGhost();
        }
      } else {
        const slotMap = ['ak47', 'shotgun', 'pistol', 'sniper', 'axe'];
        const target = slotMap[n - 1];
        if (target && player.unlockedWeapons.has(target)) {
          switchWeapon(target);
        }
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // --- Gameplay Helpers ---
  function switchWeapon(wId) {
    if (player.weaponId === wId) return;
    player.weaponId = wId;
    player.reloading = false;
    player.reloadTimer = 0;
    const cfg = WEAPONS[wId];
    viewmodel.equip(cfg.model);
    localFirefly.setWeapon(wId, cfg.model);
    sound.playTone(460, 0.05, 0.1, 'triangle', 640);
  }

  function startReload() {
    const w = WEAPONS[player.weaponId];
    if (w.melee || player.reloading) return;
    const reserve = player.inv[w.ammoKey] || 0;
    if (reserve <= 0 || player.mags[w.id] >= w.magSize) return;
    player.reloading = true;
    player.reloadTimer = w.reloadTime;
    viewmodel.triggerReload(w.reloadTime);
    sound.playReload();
  }

  function useConsumable(key) {
    if ((player.inv[key] || 0) <= 0 || !player.alive) return;
    player.inv[key] -= 1;
    if (key === 'foodCan') {
      player.food = Math.min(100, player.food + 28);
      player.energy = Math.min(100, player.energy + 8);
      ui.addChatLine('Đã ăn Đồ hộp (+28 Thức ăn)', true);
    } else if (key === 'cookedMeal') {
      player.food = Math.min(100, player.food + 55);
      player.energy = Math.min(100, player.energy + 25);
      player.hp = Math.min(100, player.hp + 15);
      ui.addChatLine('Đã ăn Bữa ăn nóng (+55 Thức ăn, +25 Năng lượng, +15 Máu)', true);
    } else if (key === 'energyDrink') {
      player.energy = Math.min(100, player.energy + 65);
      player.food = Math.min(100, player.food + 10);
      ui.addChatLine('Đã uống Nước tăng lực (+65 Năng lượng)', true);
    } else if (key === 'bandage') {
      player.hp = Math.min(100, player.hp + 30);
      ui.addChatLine('Đã quấn Băng gạc (+30 Máu)', true);
    } else if (key === 'medkit') {
      player.hp = Math.min(100, player.hp + 80);
      player.energy = Math.min(100, player.energy + 20);
      ui.addChatLine('Đã dùng Hộp cứu thương (+80 Máu)', true);
    }
    sound.playPickup();
    net.send({ type: 'hpSync', hp: player.hp });
    if (craftOpen) ui.renderCraftModal(player.inv, player.unlockedWeapons);
  }

  function craftRecipe(recipeId) {
    const rec = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!rec) return;
    if (rec.unlockWeapon && player.unlockedWeapons.has(rec.unlockWeapon)) return;
    for (const [k, v] of Object.entries(rec.cost)) {
      if ((player.inv[k] || 0) < v) return;
    }
    for (const [k, v] of Object.entries(rec.cost)) {
      player.inv[k] -= v;
    }
    if (rec.unlockWeapon) {
      player.unlockedWeapons.add(rec.unlockWeapon);
      switchWeapon(rec.unlockWeapon);
    }
    if (rec.output) {
      for (const [k, v] of Object.entries(rec.output)) {
        player.inv[k] = (player.inv[k] || 0) + v;
      }
    }
    sound.playBuild();
    ui.addChatLine(`Chế tạo thành công: ${rec.name}`, true);
    if (craftOpen) ui.renderCraftModal(player.inv, player.unlockedWeapons);
  }

  // --- Combat / Raycasting ---
  const raycaster = new THREE.Raycaster();

  function spawnTracer(from, to, color = 0xffe49e) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.78 });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, ttl: 0.065 });
  }

  function spawnImpactBurst(pos, isBlood = false) {
    const color = isBlood ? 0xa31414 : 0xe8c77b;
    const mat = new THREE.MeshBasicMaterial({ color });
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      scene.add(m);
      particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4.5, 1.5 + Math.random() * 3.5, (Math.random() - 0.5) * 4.5),
        ttl: 0.32 + Math.random() * 0.2
      });
    }
  }

  function tryFire() {
    if (player.fireCd > 0 || player.reloading || !player.alive) return;
    const w = WEAPONS[player.weaponId];

    if (!w.melee) {
      if (player.mags[w.id] <= 0) {
        sound.playTone(220, 0.05, 0.12, 'square');
        startReload();
        return;
      }
      player.mags[w.id] -= 1;
    } else {
      player.energy = Math.max(0, player.energy - SURVIVAL.ENERGY_SWING_COST);
    }

    player.fireCd = 60 / w.rpm;
    sound.playGunshot(w.id);
    viewmodel.fire(!!w.melee);
    localFirefly.triggerShot();

    // CS:GO recoil kick
    if (!w.melee) {
      player.pitch = Math.min(1.45, player.pitch + w.recoilPitch * (player.ads ? 0.65 : 1));
      player.yaw += (Math.random() - 0.5) * w.recoilYaw * 2;
      player.recoilVisual = Math.min(1, player.recoilVisual + 0.55);
      player.crosshairSpread = Math.min(1.8, player.crosshairSpread + 0.45);
    }

    // Collect all zombie meshes for accurate headshot/body raycast
    const zombieRoots = [];
    for (const z of zombies.values()) zombieRoots.push(z.rig.root);

    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();

    const hits = [];
    let anyHeadshot = false;
    let firstHitPoint = origin.clone().addScaledVector(forward, Math.min(w.range, 60));

    const pellets = w.pellets || 1;
    const spreadBase = player.ads ? (w.adsSpread || 0.004) : (w.spread || 0.012);
    const spread = spreadBase + player.crosshairSpread * 0.012;

    for (let p = 0; p < pellets; p++) {
      const dir = forward.clone();
      if (!w.melee) {
        dir.x += (Math.random() - 0.5) * spread;
        dir.y += (Math.random() - 0.5) * spread;
        dir.z += (Math.random() - 0.5) * spread;
        dir.normalize();
      }
      raycaster.set(origin, dir);
      raycaster.far = w.range;

      const isects = raycaster.intersectObjects(zombieRoots, true);
      let endPt = origin.clone().addScaledVector(dir, Math.min(w.range, 80));

      if (isects.length > 0) {
        const hit = isects[0];
        const zid = hit.object.userData.zombieId;
        const isHead = !!hit.object.userData.isHead;
        if (zid) {
          hits.push({ zombieId: zid, headshot: isHead });
          if (isHead) anyHeadshot = true;
          endPt = hit.point;
          spawnImpactBurst(hit.point, true);
        }
      }

      if (p === 0) firstHitPoint = endPt;
      if (!w.melee) {
        const muzzleStart = origin.clone().addScaledVector(forward, 0.55);
        muzzleStart.y -= 0.08;
        spawnTracer(muzzleStart, endPt);
      }
    }

    // Melee Axe also harvests nearby tree / rock / car / barrel!
    if (w.melee && hits.length === 0) {
      harvestNearestNode(4.2);
    }

    if (hits.length > 0) {
      ui.flashHitmarker(anyHeadshot);
      if (anyHeadshot) sound.playHeadshotDink();
      else sound.playTone(340, 0.05, 0.14);
    }

    net.send({
      type: 'shoot',
      weapon: w.id,
      origin: [origin.x, origin.y, origin.z],
      hitPoint: [firstHitPoint.x, firstHitPoint.y, firstHitPoint.z],
      hits
    });
  }

  function harvestNearestNode(maxDist = 4.2) {
    let best = null;
    let bestD = maxDist;
    for (const h of world.harvestables) {
      const d = Math.hypot(h.x - player.x, h.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    if (!best) return false;
    player.inv[best.resource] = (player.inv[best.resource] || 0) + best.amount;
    sound.playBuild();
    spawnImpactBurst(new THREE.Vector3(best.x, best.y + 1.1, best.z), false);
    const labelMap = { wood: 'Gỗ', stone: 'Đá', scrap: 'Phế liệu sắt' };
    ui.addChatLine(`Khai thác +${best.amount} ${labelMap[best.resource] || best.resource}`, true);
    if (buildMode) ui.renderBuildBar(true, selectedBuildId, player.inv);
    return true;
  }

  function tryInteract() {
    // 1. Check nearby synced world loot drops first
    let bestLoot = null;
    let bestD = 4.2;
    for (const l of loots.values()) {
      const d = Math.hypot(l.data.x - player.x, l.data.z - player.z);
      if (d < bestD) {
        bestD = d;
        bestLoot = l;
      }
    }
    if (bestLoot) {
      net.send({ type: 'pickupLoot', id: bestLoot.data.id });
      return;
    }
    // 2. Otherwise harvest nearest resource node (tree/rock/car/barrel)
    harvestNearestNode(4.2);
  }

  // --- Building Placement (Raft/Rust Snap Grid) ---
  function getBuildPlacement() {
    const dir = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.yaw);
    const dist = selectedBuildId === 'campfire' ? 3.2 : 4.8;
    const rawX = player.x + dir.x * dist;
    const rawZ = player.z + dir.z * dist;

    // Snap structural pieces cleanly to 2m grid
    const snap = selectedBuildId === 'campfire' || selectedBuildId === 'barricade' ? 0.5 : 2.0;
    const x = Math.round(rawX / snap) * snap;
    const z = Math.round(rawZ / snap) * snap;
    let y = getTerrainHeight(x, z);

    // If player is standing on a floor/ramp elevated above ground, allow stacking on that level!
    if (player.y > y + 1.2) {
      y = Math.round(player.y / 3.0) * 3.0;
    }

    const piece = BUILD_PIECES[selectedBuildId];
    const canAfford = piece && Object.entries(piece.cost).every(([k, v]) => (player.inv[k] || 0) >= v);
    const valid = canAfford && Math.abs(x) < WORLD_HALF - 8 && Math.abs(z) < WORLD_HALF - 8;
    return { x, y, z, rotY: buildRotY, valid };
  }

  function tryPlaceBuilding() {
    const pl = getBuildPlacement();
    const piece = BUILD_PIECES[selectedBuildId];
    if (!pl.valid || !piece) {
      sound.playTone(170, 0.08, 0.14, 'sawtooth');
      ui.addChatLine('Không đủ tài nguyên để xây công trình này!', true);
      return;
    }
    for (const [k, v] of Object.entries(piece.cost)) {
      player.inv[k] -= v;
    }
    sound.playBuild();
    net.send({
      type: 'placeBuild',
      pieceType: selectedBuildId,
      x: pl.x,
      y: pl.y,
      z: pl.z,
      rotY: pl.rotY
    });
    ui.renderBuildBar(true, selectedBuildId, player.inv);
  }

  function tryDismantleBuilding() {
    let closest = null;
    let bestD = 7.5;
    for (const b of buildings.values()) {
      const d = Math.hypot(b.data.x - player.x, b.data.z - player.z);
      if (d < bestD) {
        bestD = d;
        closest = b;
      }
    }
    if (!closest) return;
    player.inv.wood = (player.inv.wood || 0) + 2;
    sound.playBuild();
    net.send({ type: 'removeBuild', id: closest.data.id });
    ui.addChatLine('Đã tháo công trình (+2 Gỗ hoàn lại)', true);
  }

  // --- Server Sync Entities ---
  function addLootMesh(loot) {
    if (loots.has(loot.id)) return;
    const modelKey =
      loot.kind === 'medkit' || loot.kind === 'bandage' ? 'medkit' :
      loot.kind === 'foodCan' || loot.kind === 'energyDrink' ? 'food_can' :
      loot.kind === 'scrap' ? 'gas_can' : 'crate';
    const mesh = assets.clone(modelKey);
    mesh.scale.setScalar(modelKey === 'crate' ? 0.55 : 1.35);
    mesh.position.set(loot.x, loot.y, loot.z);

    // Glowing loot beacon ring so pickups pop against grass & house floors
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.45, 16),
      new THREE.MeshBasicMaterial({ color: 0x54f0d8, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    mesh.add(ring);

    scene.add(mesh);
    loots.set(loot.id, { data: loot, mesh });
  }

  function addBuildingVisual(b) {
    if (buildings.has(b.id)) return;
    const mesh = createBuildingMesh(b.type, textures, assets, false);
    mesh.position.set(b.x, b.y, b.z);
    mesh.rotation.y = b.rotY || 0;
    scene.add(mesh);
    buildings.set(b.id, { data: b, mesh });
  }

  function syncRemotePlayer(p) {
    if (p.id === player.id) return;
    let rp = remotePlayers.get(p.id);
    if (!rp) {
      const rig = createFireflyCharacter(textures, assets, { name: p.n, accentHue: p.h, showTag: true });
      rig.root.position.set(p.x, p.y, p.z);
      scene.add(rig.root);
      rp = { data: p, rig, targetPos: new THREE.Vector3(p.x, p.y, p.z), weapon: p.w };
      remotePlayers.set(p.id, rp);
    } else {
      rp.data = p;
      rp.targetPos.set(p.x, p.y, p.z);
      if (rp.weapon !== p.w && WEAPONS[p.w]) {
        rp.weapon = p.w;
        rp.rig.setWeapon(p.w, WEAPONS[p.w].model);
      }
    }
    rp.rig.root.visible = !!p.al;
  }

  function syncZombie(z) {
    let zm = zombies.get(z.id);
    if (!zm) {
      const rig = createZombieMesh(z.id, z.t, textures);
      rig.root.position.set(z.x, z.y, z.z);
      rig.root.rotation.y = z.yw;
      scene.add(rig.root);
      zm = { data: z, rig, targetPos: new THREE.Vector3(z.x, z.y, z.z) };
      zombies.set(z.id, zm);
    } else {
      zm.data = z;
      zm.targetPos.set(z.x, z.y, z.z);
    }
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'welcome': {
        player.id = msg.id;
        player.roomId = msg.roomId;
        worldTime = msg.worldTime;

        // Clear any old synced visuals on reconnect
        for (const b of buildings.values()) scene.remove(b.mesh);
        buildings.clear();
        for (const l of loots.values()) scene.remove(l.mesh);
        loots.clear();
        for (const rp of remotePlayers.values()) scene.remove(rp.rig.root);
        remotePlayers.clear();
        for (const z of zombies.values()) scene.remove(z.rig.root);
        zombies.clear();

        for (const b of msg.buildings) addBuildingVisual(b);
        for (const l of msg.loots) addLootMesh(l);
        for (const p of msg.players) {
          if (p.id === player.id) {
            player.x = p.x;
            player.y = p.y;
            player.z = p.z;
          } else {
            syncRemotePlayer(p);
          }
        }
        for (const z of msg.zombies) syncZombie(z);
        break;
      }

      case 'snapshot': {
        worldTime = msg.t;
        const seenP = new Set();
        for (const p of msg.p) {
          seenP.add(p.id);
          if (p.id === player.id) {
            player.kills = p.k;
          } else {
            syncRemotePlayer(p);
          }
        }
        for (const [id, rp] of remotePlayers) {
          if (!seenP.has(id)) {
            scene.remove(rp.rig.root);
            remotePlayers.delete(id);
          }
        }

        const seenZ = new Set();
        for (const z of msg.z) {
          seenZ.add(z.id);
          syncZombie(z);
        }
        for (const [id, zm] of zombies) {
          if (!seenZ.has(id)) {
            scene.remove(zm.rig.root);
            zombies.delete(id);
          }
        }
        break;
      }

      case 'playerJoined':
        syncRemotePlayer(msg.player);
        break;

      case 'playerLeft': {
        const rp = remotePlayers.get(msg.id);
        if (rp) {
          scene.remove(rp.rig.root);
          remotePlayers.delete(msg.id);
        }
        break;
      }

      case 'playerShot': {
        const rp = remotePlayers.get(msg.id);
        if (rp) rp.rig.triggerShot();
        if (msg.origin && msg.hitPoint) {
          spawnTracer(new THREE.Vector3(...msg.origin), new THREE.Vector3(...msg.hitPoint), 0xffbe68);
        }
        break;
      }

      case 'zombieHit': {
        const zm = zombies.get(msg.id);
        if (zm) zm.rig.flashHit(msg.hp, zm.data.mhp);
        break;
      }

      case 'zombieDead': {
        const zm = zombies.get(msg.id);
        if (zm) {
          spawnImpactBurst(zm.rig.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)), true);
          scene.remove(zm.rig.root);
          zombies.delete(msg.id);
        }
        const zName = ZOMBIE_TYPES[msg.zombieType]?.name || 'Zombie';
        ui.addKillfeed(`${msg.killerName} tiêu diệt ${zName}`, false);
        break;
      }

      case 'zombieAttack': {
        if (msg.targetId === player.id && player.alive) {
          player.hp = msg.targetHp;
          sound.playHurt();
          ui.flashDamage(0.85);
        }
        break;
      }

      case 'playerDied': {
        if (msg.id === player.id) {
          player.alive = false;
          player.hp = 0;
          document.exitPointerLock?.();
          ui.setResumeVisible(false);
          ui.setCraftVisible(false);
          ui.setDeathVisible(true, msg.cause, player.kills, lastCycle.dayNumber);
        }
        ui.addKillfeed(`${msg.name} bị hạ bởi ${msg.cause}`, false);
        break;
      }

      case 'playerRespawned': {
        if (msg.id === player.id) {
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.vy = 0;
        }
        break;
      }

      case 'buildAdded':
        addBuildingVisual(msg.building);
        break;

      case 'buildDamaged': {
        const b = buildings.get(msg.id);
        if (b) b.data.hp = msg.hp;
        break;
      }

      case 'buildRemoved': {
        const b = buildings.get(msg.id);
        if (b) {
          scene.remove(b.mesh);
          buildings.delete(msg.id);
        }
        break;
      }

      case 'lootSpawned':
        addLootMesh(msg.loot);
        break;

      case 'lootTaken': {
        const l = loots.get(msg.id);
        if (l) {
          scene.remove(l.mesh);
          loots.delete(msg.id);
        }
        break;
      }

      case 'lootGranted': {
        player.inv[msg.kind] = (player.inv[msg.kind] || 0) + msg.amount;
        sound.playPickup();
        ui.addChatLine(`Nhặt được: +${msg.amount} ${msg.kind}`, true);
        if (buildMode) ui.renderBuildBar(true, selectedBuildId, player.inv);
        break;
      }

      case 'chat':
        ui.addChatLine(`${msg.name}: ${msg.text}`);
        break;

      case 'system':
        ui.addChatLine(msg.text, true);
        break;
    }
  }

  // --- Player Collision & Movement Physics ---
  function resolveCollisions(nx, nz, py) {
    let x = THREE.MathUtils.clamp(nx, -WORLD_HALF + 3, WORLD_HALF - 3);
    let z = THREE.MathUtils.clamp(nz, -WORLD_HALF + 3, WORLD_HALF - 3);

    // Abandoned house walls (AABB)
    for (const c of HOUSE_COLLIDERS) {
      if (py + 1.5 < c.minY || py > c.maxY - 0.1) continue;
      if (x + PLAYER_RADIUS > c.minX && x - PLAYER_RADIUS < c.maxX &&
          z + PLAYER_RADIUS > c.minZ && z - PLAYER_RADIUS < c.maxZ) {
        const pushL = x + PLAYER_RADIUS - c.minX;
        const pushR = c.maxX - (x - PLAYER_RADIUS);
        const pushT = z + PLAYER_RADIUS - c.minZ;
        const pushB = c.maxZ - (z - PLAYER_RADIUS);
        const m = Math.min(pushL, pushR, pushT, pushB);
        if (m === pushL) x -= pushL;
        else if (m === pushR) x += pushR;
        else if (m === pushT) z -= pushT;
        else z += pushB;
      }
    }

    // Trees, rocks, ruined cars
    for (const ob of world.staticObstacles) {
      const dx = x - ob.x;
      const dz = z - ob.z;
      const minD = ob.r + PLAYER_RADIUS;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        x = ob.x + (dx / d) * minD;
        z = ob.z + (dz / d) * minD;
      }
    }

    // Player-built solid walls & barricades (doorways let players pass cleanly!)
    for (const b of buildings.values()) {
      const piece = BUILD_PIECES[b.data.type];
      if (!piece || !piece.solid || piece.walkable || piece.isDoorway) continue;
      if (py > b.data.y + piece.size[1] - 0.2 || py + 1.5 < b.data.y) continue;
      const dx = x - b.data.x;
      const dz = z - b.data.z;
      const cos = Math.cos(-(b.data.rotY || 0));
      const sin = Math.sin(-(b.data.rotY || 0));
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const hx = piece.size[0] / 2 + PLAYER_RADIUS;
      const hz = piece.size[2] / 2 + PLAYER_RADIUS;
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
        if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
          const nLx = lx > 0 ? hx : -hx;
          const ic = Math.cos(b.data.rotY || 0);
          const is = Math.sin(b.data.rotY || 0);
          x = b.data.x + nLx * ic - lz * is;
          z = b.data.z + nLx * is + lz * ic;
        } else {
          const nLz = lz > 0 ? hz : -hz;
          const ic = Math.cos(b.data.rotY || 0);
          const is = Math.sin(b.data.rotY || 0);
          x = b.data.x + lx * ic - nLz * is;
          z = b.data.z + lx * is + nLz * ic;
        }
      }
    }

    return [x, z];
  }

  function getSupportHeight(x, z, curY) {
    let support = getTerrainHeight(x, z);
    for (const b of buildings.values()) {
      const piece = BUILD_PIECES[b.data.type];
      if (!piece || (!piece.walkable && !piece.isRamp)) continue;
      const dx = x - b.data.x;
      const dz = z - b.data.z;
      const cos = Math.cos(-(b.data.rotY || 0));
      const sin = Math.sin(-(b.data.rotY || 0));
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= piece.size[0] * 0.52 && Math.abs(lz) <= piece.size[2] * 0.52) {
        if (piece.walkable) {
          const top = b.data.y + piece.size[1];
          if (curY >= top - 0.85) support = Math.max(support, top);
        } else if (piece.isRamp) {
          const t = THREE.MathUtils.clamp((lz + piece.size[2] / 2) / piece.size[2], 0, 1);
          const rampY = b.data.y + t * piece.size[1];
          if (curY >= rampY - 1.1) support = Math.max(support, rampY);
        }
      }
    }
    return support;
  }

  // --- Main Render & Simulation Loop ---
  let lastTime = performance.now();
  let netSendAccum = 0;
  let stepAccum = 0;
  let hpSyncAccum = 0;
  let lobbyAngle = 0.4;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Lobby Showcase Orbiting Firefly in CS:GO Stance
    if (inLobby) {
      worldTime += dt;
      world.updateEnvironment(dt, worldTime, { x: 0, z: 0 });
      lobbyAngle += dt * 0.28;
      localFirefly.root.position.set(0, getTerrainHeight(0, 0), 0);
      localFirefly.root.rotation.y = 0.3;
      localFirefly.update(dt, { speed: 0, crouch: false, pitch: 0.05 });

      const camDist = 3.1;
      camera.position.set(
        Math.sin(lobbyAngle) * camDist - 0.7,
        localFirefly.root.position.y + 1.38,
        Math.cos(lobbyAngle) * camDist
      );
      camera.lookAt(-0.45, localFirefly.root.position.y + 1.05, 0);
      composer.render();
      return;
    }

    // Update World Environment (Day 10m / Night 5m)
    lastCycle = world.updateEnvironment(dt, worldTime, player);

    // Local Player Movement, Survival & Combat
    const crouch = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ');
    const wantsSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !crouch && !mouseDownR && player.energy > 4;

    let moveF = 0;
    let moveR = 0;
    const canControl = !inLobby && player.alive && !craftOpen && !ui.isChatOpen();
    if (canControl) {
      if (keys.has('KeyW')) moveF += 1;
      if (keys.has('KeyS')) moveF -= 1;
      if (keys.has('KeyD')) moveR += 1;
      if (keys.has('KeyA')) moveR -= 1;
    }

    const moving = moveF !== 0 || moveR !== 0;
    const sprinting = wantsSprint && moving && moveF > 0;
    const speed = crouch ? 3.1 : sprinting ? 7.8 : 5.1;

    let horizSpeed = 0;
    if (moving && player.alive) {
      const len = Math.hypot(moveF, moveR);
      const nf = moveF / len;
      const nr = moveR / len;
      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      const rightX = Math.cos(player.yaw);
      const rightZ = -Math.sin(player.yaw);

      const vx = (fwdX * nf + rightX * nr) * speed;
      const vz = (fwdZ * nf + rightZ * nr) * speed;
      const [rx, rz] = resolveCollisions(player.x + vx * dt, player.z + vz * dt, player.y);
      player.x = rx;
      player.z = rz;
      horizSpeed = speed;

      stepAccum += dt * (sprinting ? 2.6 : 1.7);
      if (stepAccum >= 1 && player.onGround) {
        stepAccum = 0;
        sound.playFootstep();
      }
    }

    // Jump & Gravity
    if (pointerLocked && player.alive && keys.has('Space') && player.onGround && player.energy >= SURVIVAL.ENERGY_JUMP_COST) {
      player.vy = 6.9;
      player.onGround = false;
      player.energy = Math.max(0, player.energy - SURVIVAL.ENERGY_JUMP_COST);
    }

    player.vy -= 18.5 * dt;
    player.y += player.vy * dt;
    const supportY = getSupportHeight(player.x, player.z, player.y);
    if (player.y <= supportY) {
      player.y = supportY;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }

    // Check Campfire Warmth Proximity (Raft/Rust recovery!)
    let nearCampfire = false;
    for (const b of buildings.values()) {
      if (b.data.type === 'campfire') {
        // Animate campfire flame flicker
        if (b.mesh.userData.campfireFlame) {
          const s = 0.88 + Math.sin(now * 0.015 + b.data.x) * 0.16;
          b.mesh.userData.campfireFlame.scale.set(s, 0.85 + Math.cos(now * 0.02 + b.data.z) * 0.25, s);
          b.mesh.userData.campfireLight.intensity = 4.6 + Math.sin(now * 0.018 + b.data.x) * 1.1;
        }
        if (Math.hypot(b.data.x - player.x, b.data.z - player.z) < SURVIVAL.CAMPFIRE_RADIUS) {
          nearCampfire = true;
        }
      }
    }

    // Raft-style Survival Bars (Food, Energy, Health)
    if (player.alive) {
      player.food = Math.max(0, player.food - SURVIVAL.FOOD_DRAIN_PER_SEC * dt * (sprinting ? 1.45 : 1));
      if (sprinting) {
        player.energy = Math.max(0, player.energy - SURVIVAL.ENERGY_SPRINT_DRAIN * dt);
      } else {
        const regenBase = nearCampfire
          ? SURVIVAL.CAMPFIRE_ENERGY_REGEN
          : player.food > 20
            ? (moving ? SURVIVAL.ENERGY_REGEN_WALK : SURVIVAL.ENERGY_REGEN_IDLE)
            : -SURVIVAL.ENERGY_PASSIVE_DRAIN;
        player.energy = THREE.MathUtils.clamp(player.energy + regenBase * dt, 0, 100);
      }

      if (nearCampfire && player.hp < 100 && player.food > 25) {
        player.hp = Math.min(100, player.hp + SURVIVAL.CAMPFIRE_HP_REGEN * dt);
      }

      if (player.food <= 2) {
        player.hp = Math.max(0, player.hp - SURVIVAL.STARVE_HP_DRAIN * dt);
      }

      hpSyncAccum += dt;
      if (hpSyncAccum >= 1.5) {
        hpSyncAccum = 0;
        net.send({ type: 'hpSync', hp: player.hp });
      }
    }

    // Weapon Timers, Auto-fire & ADS FOV
    const wCfg = WEAPONS[player.weaponId];
    player.fireCd = Math.max(0, player.fireCd - dt);
    player.recoilVisual = Math.max(0, player.recoilVisual - dt * 5);
    player.crosshairSpread = THREE.MathUtils.lerp(
      player.crosshairSpread,
      (moving ? 0.55 : 0) + (sprinting ? 0.45 : 0) - (crouch ? 0.25 : 0),
      Math.min(1, dt * 10)
    );

    if (player.reloading) {
      player.reloadTimer -= dt;
      if (player.reloadTimer <= 0) {
        player.reloading = false;
        const need = wCfg.magSize - player.mags[wCfg.id];
        const take = Math.min(need, player.inv[wCfg.ammoKey] || 0);
        player.mags[wCfg.id] += take;
        player.inv[wCfg.ammoKey] = (player.inv[wCfg.ammoKey] || 0) - take;
      }
    }

    if (mouseDownL && pointerLocked && !buildMode && wCfg.auto && player.alive) {
      tryFire();
    }

    player.ads = mouseDownR && pointerLocked && !buildMode && !wCfg.melee && !player.reloading;
    const targetFov = player.ads ? wCfg.adsFov : (sprinting ? 78 : 72);
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 14));
      camera.updateProjectionMatrix();
    }

    // Camera Transform (FPS CS:GO vs TPS Firefly Showcase [V])
    const eyeH = crouch ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
    const eyeY = player.y + eyeH;

    // Reset Z roll explicitly so Lobby lookAt() never leaves camera inverted
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

    if (thirdPerson) {
      const back = new THREE.Vector3(0.45, 0.25, 3.15).applyEuler(new THREE.Euler(player.pitch * 0.65, player.yaw, 0, 'YXZ'));
      const camX = player.x + back.x;
      const camZ = player.z + back.z;
      const camGround = getTerrainHeight(camX, camZ) + 0.35;
      camera.position.set(camX, Math.max(camGround, eyeY + back.y), camZ);
    } else {
      camera.position.set(player.x, eyeY, player.z);
    }

    // Update Local Firefly 3D Rig & Viewmodel
    localFirefly.root.position.set(player.x, player.y, player.z);
    localFirefly.root.rotation.y = player.yaw + Math.PI;
    localFirefly.update(dt, { speed: horizSpeed, crouch, pitch: player.pitch, recoil: player.recoilVisual });
    viewmodel.update(dt, { speed: horizSpeed, ads: player.ads, crouch });

    // Update Build Ghost Preview
    if (buildMode && buildGhost) {
      const pl = getBuildPlacement();
      buildGhost.visible = true;
      buildGhost.position.set(pl.x, pl.y, pl.z);
      buildGhost.rotation.y = pl.rotY;
      buildGhost.traverse((o) => {
        if (o.isMesh && o.material && o.material.color) {
          o.material.color.setHex(pl.valid ? 0x3be898 : 0xff4444);
        }
      });
    }

    // Animate & Interpolate Remote Firefly Teammates
    for (const rp of remotePlayers.values()) {
      rp.rig.root.position.lerp(rp.targetPos, Math.min(1, dt * 14));
      rp.rig.root.rotation.y = lerpAngle(rp.rig.root.rotation.y, rp.data.yw + Math.PI, Math.min(1, dt * 14));
      rp.rig.update(dt, { speed: rp.data.sp, crouch: !!rp.data.c, pitch: rp.data.pt });
    }

    // Animate & Interpolate Server Zombies
    for (const zm of zombies.values()) {
      zm.rig.root.position.lerp(zm.targetPos, Math.min(1, dt * 12));
      zm.rig.root.rotation.y = lerpAngle(zm.rig.root.rotation.y, zm.data.yw, Math.min(1, dt * 10));
      zm.rig.update(dt, zm.data.st, lastCycle.isNight, camera.position);
    }

    // Gently spin & bob loot pickups
    for (const l of loots.values()) {
      l.mesh.rotation.y += dt * 1.4;
      l.mesh.position.y = l.data.y + Math.sin(now * 0.003 + l.data.x) * 0.08;
    }

    // Update bullet tracers & impact particles
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].ttl -= dt;
      if (tracers[i].ttl <= 0) {
        scene.remove(tracers[i].line);
        tracers[i].line.geometry.dispose();
        tracers.splice(i, 1);
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.ttl -= dt;
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.ttl <= 0) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
      }
    }

    // Contextual Center Prompt (Loot / Harvest / Campfire)
    const LOOT_VN = {
      foodCan: 'Đồ hộp',
      energyDrink: 'Nước tăng lực',
      medkit: 'Hộp cứu thương',
      bandage: 'Băng gạc',
      ammoRifle: 'Đạn súng trường',
      ammoShotgun: 'Đạn Shotgun',
      ammoPistol: 'Đạn súng lục',
      scrap: 'Phế liệu sắt',
      wood: 'Gỗ',
      cloth: 'Vải'
    };
    let promptText = '';
    for (const l of loots.values()) {
      if (Math.hypot(l.data.x - player.x, l.data.z - player.z) < 4.0) {
        promptText = `[E] Nhặt ${LOOT_VN[l.data.kind] || l.data.kind} ×${l.data.amount}`;
        break;
      }
    }
    if (!promptText) {
      for (const h of world.harvestables) {
        if (Math.hypot(h.x - player.x, h.z - player.z) < 3.6) {
          const rLabel = h.resource === 'wood' ? 'Gỗ' : h.resource === 'stone' ? 'Đá' : 'Sắt';
          promptText = `[E] hoặc Rìu [5] để khai thác ${rLabel}`;
          break;
        }
      }
    }
    if (!promptText && nearCampfire) {
      promptText = '🔥 Gần lửa trại: Đang hồi Năng lượng & Máu';
    }
    ui.setPrompt(promptText);

    // Send Player State to Multiplayer Server at 15 Hz
    netSendAccum += dt;
    if (netSendAccum >= 0.066) {
      netSendAccum = 0;
      net.send({
        type: 'state',
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: player.yaw,
        pitch: player.pitch,
        weapon: player.weaponId,
        crouch,
        sprinting,
        animSpeed: horizSpeed
      });
    }

    // Update HUD & Radar
    ui.updateHUD(dt, {
      hp: player.hp,
      food: player.food,
      energy: player.energy,
      inv: player.inv,
      cycle: lastCycle,
      roomId: player.roomId,
      playerCount: remotePlayers.size + 1,
      zombieCount: zombies.size,
      weaponId: player.weaponId,
      unlockedWeapons: player.unlockedWeapons,
      magAmmo: player.mags[player.weaponId] || 0,
      reloading: player.reloading,
      thirdPerson,
      flashlight: flashOn,
      buildMode,
      ads: player.ads,
      crosshairSpread: player.crosshairSpread,
      px: player.x,
      pz: player.z,
      yaw: player.yaw,
      remotePlayers: [...remotePlayers.values()].map((r) => ({ x: r.rig.root.position.x, z: r.rig.root.position.z })),
      zombies: [...zombies.values()].map((z) => ({ x: z.rig.root.position.x, z: z.rig.root.position.z })),
      buildings: [...buildings.values()].map((b) => b.data)
    });

    composer.render();
  }

  requestAnimationFrame(animate);
}
