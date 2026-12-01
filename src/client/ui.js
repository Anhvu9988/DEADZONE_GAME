import { WEAPONS, BUILD_PIECES, CRAFT_RECIPES } from '../../shared/constants.js';
import { ABANDONED_HOUSES } from '../../shared/worldGen.js';

const ITEM_LABELS = {
  wood: '[Gỗ] Gỗ ván',
  stone: '[Đá] Đá xây dựng',
  scrap: '[Sắt] Phế liệu sắt',
  cloth: '[Vải] Vải băng bó',
  foodCan: '[Ăn] Đồ hộp (+28 Thức ăn)',
  cookedMeal: '[Ăn] Bữa ăn nóng (+55 Thức ăn, +25 NL, +15 Máu)',
  energyDrink: '[NL] Nước tăng lực (+65 NL, +10 Thức ăn)',
  bandage: '[HP] Băng gạc (+30 Máu)',
  medkit: '[HP] Hộp cứu thương (+80 Máu, +20 NL)',
  ammoRifle: '[Đạn] Súng trường',
  ammoShotgun: '[Đạn] Shotgun',
  ammoPistol: '[Đạn] Súng lục'
};

const COST_SHORT = {
  wood: 'Gỗ',
  stone: 'Đá',
  scrap: 'Sắt',
  cloth: 'Vải',
  foodCan: 'Đồ hộp'
};

export function createUI(callbacks) {
  const el = (id) => document.getElementById(id);

  const loadingOverlay = el('loading-overlay');
  const loaderFill = el('loader-fill');
  const lobbyOverlay = el('lobby-overlay');
  const lobbyRooms = el('lobby-rooms');
  const inputName = el('input-name');
  const inputRoom = el('input-room');
  const hud = el('hud');
  const radarCanvas = el('radar-canvas');
  const radarCtx = radarCanvas.getContext('2d');
  const roomStatus = el('room-status');

  const clockPanel = el('clock-panel');
  const clockIcon = el('clock-phase-icon');
  const clockDay = el('clock-day');
  const clockTime = el('clock-time');
  const clockRemain = el('clock-remain');
  const clockFill = el('clock-bar-fill');

  const killfeed = el('killfeed');
  const crosshair = el('crosshair');
  const hitmarker = el('hitmarker');
  const sniperScope = el('sniper-scope');
  const centerPrompt = el('center-prompt');
  const damageVignette = el('damage-vignette');

  const chatLog = el('chat-log');
  const chatInput = el('chat-input');

  const barHp = el('bar-hp');
  const barFood = el('bar-food');
  const barEnergy = el('bar-energy');
  const valHp = el('val-hp');
  const valFood = el('val-food');
  const valEnergy = el('val-energy');
  const resWood = el('res-wood');
  const resStone = el('res-stone');
  const resScrap = el('res-scrap');
  const resCloth = el('res-cloth');
  const qFood = el('q-food');
  const qHeal = el('q-heal');
  const qEnergy = el('q-energy');

  const buildBar = el('build-bar');
  const buildSlots = el('build-slots');

  const weaponName = el('weapon-name');
  const ammoMag = el('ammo-mag');
  const ammoReserve = el('ammo-reserve');
  const weaponSlots = el('weapon-slots');
  const badgeView = el('badge-view');
  const badgeFlash = el('badge-flash');
  const badgeBuild = el('badge-build');

  const craftModal = el('craft-modal');
  const invList = el('inv-list');
  const recipeList = el('recipe-list');
  const resumeBanner = el('resume-banner');
  const deathOverlay = el('death-overlay');
  const deathReason = el('death-reason');
  const deathStats = el('death-stats');

  // Wire buttons
  el('btn-play').addEventListener('click', () => {
    callbacks.onJoin(inputName.value.trim() || 'Survivor', inputRoom.value.trim() || 'public');
  });
  el('btn-close-craft').addEventListener('click', () => callbacks.onCloseCraft());
  el('btn-resume').addEventListener('click', () => callbacks.onResume());
  el('btn-toggle-cam').addEventListener('click', () => callbacks.onToggleCam());
  el('btn-respawn').addEventListener('click', () => callbacks.onRespawn());

  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const txt = chatInput.value.trim();
      chatInput.value = '';
      chatInput.classList.add('hidden');
      callbacks.onChatSubmit(txt);
    } else if (e.key === 'Escape') {
      chatInput.value = '';
      chatInput.classList.add('hidden');
      callbacks.onChatSubmit('');
    }
  });

  // Fetch active rooms for lobby display
  async function refreshRooms() {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return;
      const list = await res.json();
      if (!list.length) {
        lobbyRooms.textContent = 'Phòng public đang sẵn sàng — mở thêm tab trình duyệt để test Multiplayer!';
      } else {
        lobbyRooms.textContent = 'Phòng đang hoạt động: ' + list.map((r) => `${r.id} (${r.players} người · Ngày ${r.day})`).join(' | ');
      }
    } catch {
      // Ignore during offline static preview
    }
  }
  refreshRooms();

  let hitmarkerTimer = 0;

  function setLoadProgress(pct) {
    loaderFill.style.width = `${Math.round(pct * 100)}%`;
  }

  function showLobby() {
    loadingOverlay.classList.add('hidden');
    lobbyOverlay.classList.remove('hidden');
    hud.classList.add('hidden');
    refreshRooms();
  }

  function showHUD() {
    lobbyOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
  }

  function setResumeVisible(visible) {
    resumeBanner.classList.toggle('hidden', !visible);
  }

  function setCraftVisible(visible, inv, unlocked) {
    craftModal.classList.toggle('hidden', !visible);
    if (visible) renderCraftModal(inv, unlocked);
  }

  function setDeathVisible(visible, reason = '', kills = 0, day = 1) {
    deathOverlay.classList.toggle('hidden', !visible);
    if (visible) {
      deathReason.textContent = `Nguyên nhân: ${reason}`;
      deathStats.textContent = `Zombie đã tiêu diệt: ${kills} · Sinh tồn đến Ngày ${day}`;
    }
  }

  function openChat() {
    chatInput.classList.remove('hidden');
    chatInput.focus();
  }

  function isChatOpen() {
    return !chatInput.classList.contains('hidden');
  }

  function addChatLine(text, isSystem = false) {
    const div = document.createElement('div');
    div.className = `chat-line${isSystem ? ' sys' : ''}`;
    div.textContent = text;
    chatLog.appendChild(div);
    while (chatLog.children.length > 7) chatLog.removeChild(chatLog.firstChild);
  }

  function addKillfeed(text, isHeadshot = false) {
    const div = document.createElement('div');
    div.className = `kf-item${isHeadshot ? ' hs' : ''}`;
    div.textContent = isHeadshot ? `⌖ HEADSHOT · ${text}` : text;
    killfeed.prepend(div);
    setTimeout(() => div.remove(), 4800);
    while (killfeed.children.length > 5) killfeed.lastChild.remove();
  }

  function flashHitmarker(isHeadshot) {
    hitmarker.className = isHeadshot ? 'hs' : 'show';
    hitmarkerTimer = 0.16;
  }

  function flashDamage(intensity = 0.8) {
    damageVignette.style.opacity = String(intensity);
    setTimeout(() => {
      damageVignette.style.opacity = '0';
    }, 180);
  }

  function setPrompt(text) {
    if (!text) {
      centerPrompt.classList.add('hidden');
    } else {
      centerPrompt.textContent = text;
      centerPrompt.classList.remove('hidden');
    }
  }

  function renderCraftModal(inv, unlockedWeapons) {
    invList.innerHTML = '';
    const usable = new Set(['foodCan', 'cookedMeal', 'energyDrink', 'bandage', 'medkit']);
    for (const [key, label] of Object.entries(ITEM_LABELS)) {
      const qty = inv[key] || 0;
      const row = document.createElement('div');
      row.className = 'inv-row';
      row.innerHTML = `<span>${label} <b>×${qty}</b></span>`;
      if (usable.has(key)) {
        const btn = document.createElement('button');
        btn.className = 'btn-small';
        btn.textContent = 'Dùng';
        btn.disabled = qty <= 0;
        btn.addEventListener('click', () => callbacks.onUseItem(key));
        row.appendChild(btn);
      }
      invList.appendChild(row);
    }

    recipeList.innerHTML = '';
    for (const rec of CRAFT_RECIPES) {
      const alreadyUnlocked = rec.unlockWeapon && unlockedWeapons.has(rec.unlockWeapon);
      const canAfford = !alreadyUnlocked && Object.entries(rec.cost).every(([k, v]) => (inv[k] || 0) >= v);
      const costText = Object.entries(rec.cost).map(([k, v]) => `${COST_SHORT[k] || k} ×${v}`).join(' · ');

      const row = document.createElement('div');
      row.className = 'recipe-row';
      row.innerHTML = `
        <div class="recipe-meta">
          <b>${rec.name}</b>
          <small>${rec.desc}</small>
          <small class="recipe-cost">Cần: ${costText}</small>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'btn-small';
      btn.textContent = alreadyUnlocked ? 'Đã có' : 'Chế tạo';
      btn.disabled = !canAfford;
      btn.addEventListener('click', () => callbacks.onCraft(rec.id));
      row.appendChild(btn);
      recipeList.appendChild(row);
    }
  }

  function renderBuildBar(active, selectedPieceId, inv) {
    buildBar.classList.toggle('hidden', !active);
    badgeBuild.classList.toggle('on', active);
    if (!active) return;

    buildSlots.innerHTML = '';
    for (const p of Object.values(BUILD_PIECES)) {
      const costStr = Object.entries(p.cost).map(([k, v]) => `${COST_SHORT[k] || k}:${v}`).join(' ');
      const canAfford = Object.entries(p.cost).every(([k, v]) => (inv[k] || 0) >= v);
      const div = document.createElement('div');
      div.className = `build-slot${p.id === selectedPieceId ? ' active' : ''}`;
      if (!canAfford) div.style.opacity = '0.45';
      div.innerHTML = `<b>[${p.key}] ${p.name}</b><small>${costStr}</small>`;
      buildSlots.appendChild(div);
    }
  }

  function updateHUD(dt, state) {
    if (hitmarkerTimer > 0) {
      hitmarkerTimer -= dt;
      if (hitmarkerTimer <= 0) hitmarker.className = '';
    }

    // Survival Raft bars
    const hp = Math.round(state.hp);
    const food = Math.round(state.food);
    const energy = Math.round(state.energy);
    valHp.textContent = String(hp);
    valFood.textContent = String(food);
    valEnergy.textContent = String(energy);
    barHp.style.width = `${hp}%`;
    barFood.style.width = `${food}%`;
    barEnergy.style.width = `${energy}%`;
    barHp.closest('.stat-row').classList.toggle('low', hp < 30);
    barFood.closest('.stat-row').classList.toggle('low', food < 25);
    barEnergy.closest('.stat-row').classList.toggle('low', energy < 20);

    if (hp < 28) {
      damageVignette.style.opacity = String(0.28 + Math.sin(performance.now() * 0.008) * 0.14);
    }

    // Resources & Quick-use counts
    resWood.textContent = String(state.inv.wood || 0);
    resStone.textContent = String(state.inv.stone || 0);
    resScrap.textContent = String(state.inv.scrap || 0);
    resCloth.textContent = String(state.inv.cloth || 0);
    qFood.textContent = String((state.inv.cookedMeal || 0) + (state.inv.foodCan || 0));
    qHeal.textContent = String((state.inv.medkit || 0) + (state.inv.bandage || 0));
    qEnergy.textContent = String(state.inv.energyDrink || 0);

    // Day/Night Clock
    const c = state.cycle;
    clockPanel.classList.toggle('night', c.isNight);
    clockIcon.textContent = c.isNight ? '🌙' : '☀';
    clockDay.textContent = c.isNight ? `ĐÊM NGÀY ${c.dayNumber}` : `NGÀY ${c.dayNumber}`;
    clockTime.textContent = c.clockStr;
    const remM = Math.floor(c.remaining / 60);
    const remS = Math.floor(c.remaining % 60);
    clockRemain.textContent = `${c.isNight ? 'Sáng sau' : 'Tối sau'} ${String(remM).padStart(2, '0')}:${String(remS).padStart(2, '0')}`;
    clockFill.style.width = `${Math.round(c.phaseProgress * 100)}%`;

    // Room status
    roomStatus.textContent = `Phòng: ${state.roomId} · ${state.playerCount} người · ${state.zombieCount} Zombie`;

    // Weapon & Ammo HUD
    const w = WEAPONS[state.weaponId];
    weaponName.textContent = state.reloading ? `${w.name} · ĐANG NẠP ĐẠN...` : w.name;
    if (w.melee) {
      ammoMag.textContent = '∞';
      ammoReserve.textContent = 'CẬN CHIẾN';
    } else {
      ammoMag.textContent = String(state.magAmmo);
      ammoReserve.textContent = String(state.inv[w.ammoKey] || 0);
    }

    badgeView.textContent = state.thirdPerson ? 'TPS [V]' : 'FPS [V]';
    badgeView.classList.toggle('on', state.thirdPerson);
    badgeFlash.textContent = state.flashlight ? 'ĐÈN PIN: BẬT [F]' : 'ĐÈN PIN: TẮT [F]';
    badgeFlash.classList.toggle('on', state.flashlight);

    // Weapon slots strip
    weaponSlots.innerHTML = '';
    for (const key of ['ak47', 'shotgun', 'pistol', 'sniper', 'axe']) {
      const cfg = WEAPONS[key];
      const unlocked = state.unlockedWeapons.has(key);
      const s = document.createElement('div');
      s.className = `w-slot${key === state.weaponId ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      s.textContent = `[${cfg.slot}] ${cfg.id.toUpperCase()}`;
      weaponSlots.appendChild(s);
    }

    // Dynamic crosshair & AWP scope
    const scoped = state.ads && w.scoped && !state.thirdPerson;
    sniperScope.classList.toggle('hidden', !scoped);
    crosshair.classList.toggle('hidden', scoped || state.buildMode);
    crosshair.style.setProperty('--gap', `${Math.round(5 + state.crosshairSpread * 16)}px`);

    // Draw CS:GO Tactical Radar
    drawRadar(state);
  }

  function drawRadar(state) {
    const W = radarCanvas.width;
    const cx = W / 2;
    const cy = W / 2;
    const range = 92; // meters visible on radar radius
    const scale = (W * 0.45) / range;

    radarCtx.clearRect(0, 0, W, W);

    // Subtle radar grid rings
    radarCtx.strokeStyle = 'rgba(84,214,194,0.16)';
    radarCtx.lineWidth = 1;
    radarCtx.beginPath();
    radarCtx.arc(cx, cy, W * 0.22, 0, Math.PI * 2);
    radarCtx.arc(cx, cy, W * 0.42, 0, Math.PI * 2);
    radarCtx.stroke();

    const cos = Math.cos(state.yaw);
    const sin = Math.sin(state.yaw);
    const toRadar = (wx, wz) => {
      const dx = wx - state.px;
      const dz = wz - state.pz;
      // Rotate relative to player facing direction
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      return [cx + rx * scale, cy + rz * scale];
    };

    // Abandoned houses (grey squares)
    radarCtx.fillStyle = 'rgba(180,192,198,0.45)';
    for (const h of ABANDONED_HOUSES) {
      const [rx, ry] = toRadar(h.x, h.z);
      if (Math.hypot(rx - cx, ry - cy) < W * 0.46) {
        radarCtx.fillRect(rx - 4, ry - 4, 8, 8);
      }
    }

    // Campfires (warm orange markers)
    radarCtx.fillStyle = '#ff9a3c';
    for (const b of state.buildings) {
      if (b.type !== 'campfire') continue;
      const [rx, ry] = toRadar(b.x, b.z);
      if (Math.hypot(rx - cx, ry - cy) < W * 0.46) {
        radarCtx.beginPath();
        radarCtx.arc(rx, ry, 3.5, 0, Math.PI * 2);
        radarCtx.fill();
      }
    }

    // Zombies (red dots)
    radarCtx.fillStyle = '#ff4848';
    for (const z of state.zombies) {
      const [rx, ry] = toRadar(z.x, z.z);
      if (Math.hypot(rx - cx, ry - cy) < W * 0.46) {
        radarCtx.beginPath();
        radarCtx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        radarCtx.fill();
      }
    }

    // Teammates (cyan dots)
    radarCtx.fillStyle = '#54f0d8';
    for (const p of state.remotePlayers) {
      const [rx, ry] = toRadar(p.x, p.z);
      if (Math.hypot(rx - cx, ry - cy) < W * 0.46) {
        radarCtx.beginPath();
        radarCtx.arc(rx, ry, 3.5, 0, Math.PI * 2);
        radarCtx.fill();
      }
    }

    // Local Player center chevron (facing up)
    radarCtx.fillStyle = '#ffffff';
    radarCtx.beginPath();
    radarCtx.moveTo(cx, cy - 6);
    radarCtx.lineTo(cx - 4.5, cy + 5);
    radarCtx.lineTo(cx + 4.5, cy + 5);
    radarCtx.closePath();
    radarCtx.fill();
  }

  return {
    setLoadProgress,
    showLobby,
    showHUD,
    setResumeVisible,
    setCraftVisible,
    setDeathVisible,
    openChat,
    isChatOpen,
    addChatLine,
    addKillfeed,
    flashHitmarker,
    flashDamage,
    setPrompt,
    renderCraftModal,
    renderBuildBar,
    updateHUD
  };
}
