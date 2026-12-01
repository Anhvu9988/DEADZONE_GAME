import * as THREE from 'three';

function makeNameSprite(name, hue) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(10,14,18,0.72)';
  ctx.fillRect(14, 14, 228, 36);
  ctx.strokeStyle = `hsl(${hue}, 68%, 60%)`;
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 228, 36);
  ctx.fillStyle = '#edf6f4';
  ctx.font = 'bold 22px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.2, 0.3, 1);
  return sprite;
}

/**
 * Firefly (Honkai: Star Rail) inspired 1.61m 3D character in CS:GO tactical combat stance.
 */
export function createFireflyCharacter(textures, assets, options = {}) {
  const { name = '', accentHue = 168, showTag = false } = options;
  const root = new THREE.Group();

  // Accent ribbon tint slightly distinguishes teammates while preserving Firefly's aqua/teal palette
  const tealColor = new THREE.Color().setHSL(((accentHue || 168) % 360) / 360, 0.56, 0.54);
  if (!showTag) tealColor.setHex(0x4ac8b6);

  const matSkin = new THREE.MeshStandardMaterial({ color: 0xfbe9e0, roughness: 0.62 });
  const matHair = new THREE.MeshStandardMaterial({ color: 0xdcdce4, roughness: 0.48, metalness: 0.08 });
  const matJacket = new THREE.MeshStandardMaterial({ color: 0x333036, roughness: 0.72 });
  const matWhite = new THREE.MeshStandardMaterial({ color: 0xf0f1f4, roughness: 0.55 });
  const matDress = new THREE.MeshStandardMaterial({ map: textures.fireflyDress, roughness: 0.62 });
  const matTeal = new THREE.MeshStandardMaterial({ color: tealColor, roughness: 0.42, emissive: tealColor, emissiveIntensity: 0.14 });
  const matGold = new THREE.MeshStandardMaterial({ color: 0xdfa642, roughness: 0.32, metalness: 0.65 });
  const matStocking = new THREE.MeshStandardMaterial({ color: 0x262933, roughness: 0.7 });
  const matStockingTop = new THREE.MeshStandardMaterial({ color: 0x6ec2b5, roughness: 0.6 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x202026, roughness: 0.68 });
  const matFace = new THREE.MeshStandardMaterial({ map: textures.fireflyFace, roughness: 0.58 });

  const addMesh = (parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Pelvis anchor (sits ~0.82m above feet in CS:GO slightly crouched combat stance)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.80;
  root.add(pelvis);

  // --- LEGS (thigh gap -> mint-cuff charcoal thigh-high stockings -> white ankle boots) ---
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0, 0);
    pelvis.add(hip);

    // Upper bare thigh
    addMesh(hip, new THREE.CylinderGeometry(0.068, 0.058, 0.17, 12), matSkin, [0, -0.09, 0]);
    // Mint-teal stocking cuff
    addMesh(hip, new THREE.CylinderGeometry(0.060, 0.056, 0.08, 12), matStockingTop, [0, -0.20, 0]);
    // Charcoal thigh stocking down to knee
    addMesh(hip, new THREE.CylinderGeometry(0.055, 0.047, 0.16, 12), matStocking, [0, -0.32, 0]);

    // Knee pivot
    const knee = new THREE.Group();
    knee.position.set(0, -0.40, 0);
    hip.add(knee);

    // Lower leg stocking
    addMesh(knee, new THREE.CylinderGeometry(0.046, 0.036, 0.28, 12), matStocking, [0, -0.14, 0]);
    // Boot teal/brown flared cuff + gold ring
    addMesh(knee, new THREE.CylinderGeometry(0.054, 0.042, 0.065, 12), matTeal, [0, -0.28, 0]);
    addMesh(knee, new THREE.TorusGeometry(0.047, 0.008, 8, 16), matGold, [0, -0.28, 0], [Math.PI / 2, 0, 0]);
    // White ankle boot + dark sole
    addMesh(knee, new THREE.CylinderGeometry(0.040, 0.042, 0.08, 10), matWhite, [0, -0.34, 0]);
    addMesh(knee, new THREE.BoxGeometry(0.075, 0.06, 0.17), matWhite, [0, -0.37, 0.035]);
    addMesh(knee, new THREE.BoxGeometry(0.078, 0.022, 0.176), matDark, [0, -0.40, 0.035]);

    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- TORSO (CS:GO angled upper body!) ---
  const torso = new THREE.Group();
  torso.position.y = 0.04;
  pelvis.add(torso);

  // Pleated A-line mini-dress skirt (cream -> teal wing motif -> pale mint hem)
  addMesh(torso, new THREE.CylinderGeometry(0.115, 0.255, 0.36, 16), matDress, [0, -0.05, 0]);
  // Fitted cream bodice
  addMesh(torso, new THREE.CylinderGeometry(0.128, 0.105, 0.30, 14), matWhite, [0, 0.24, 0]);
  // Cropped dark charcoal bolero jacket (shoulders & upper chest)
  addMesh(torso, new THREE.CylinderGeometry(0.142, 0.132, 0.19, 14), matJacket, [0, 0.32, -0.01]);
  // Pointed dark coattails hanging at back/sides
  const coatTailL = addMesh(torso, new THREE.ConeGeometry(0.085, 0.44, 4), matJacket, [-0.14, -0.02, -0.10], [0.18, 0.3, -0.18]);
  const coatTailR = addMesh(torso, new THREE.ConeGeometry(0.085, 0.44, 4), matJacket, [0.14, -0.02, -0.10], [0.18, -0.3, 0.18]);
  coatTailL.scale.set(0.75, 1, 0.35);
  coatTailR.scale.set(0.75, 1, 0.35);

  // Iconic chest aqua-teal & amber-gold ribbon bow + brooch
  addMesh(torso, new THREE.BoxGeometry(0.12, 0.055, 0.04), matTeal, [0, 0.33, 0.125]);
  addMesh(torso, new THREE.BoxGeometry(0.085, 0.032, 0.048), matGold, [0, 0.33, 0.132]);
  addMesh(torso, new THREE.BoxGeometry(0.032, 0.14, 0.02), matTeal, [-0.025, 0.23, 0.125], [0, 0, 0.14]);
  addMesh(torso, new THREE.BoxGeometry(0.032, 0.14, 0.02), matGold, [0.025, 0.23, 0.125], [0, 0, -0.14]);

  // Neck
  addMesh(torso, new THREE.CylinderGeometry(0.042, 0.046, 0.08, 10), matSkin, [0, 0.43, 0]);

  // --- HEAD & HAIR (Silver-ash long hair + dark headband + asymmetric teal bow) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.56, 0);
  torso.add(headGroup);

  // Anime head with mapped face texture oriented toward +Z (character forward)
  const headMesh = addMesh(headGroup, new THREE.SphereGeometry(0.118, 20, 18), matFace, [0, 0, 0], [0, -Math.PI / 2, 0]);
  headMesh.scale.set(0.95, 1.04, 0.94);

  // Hair cap (crown & back volume)
  const hairCap = addMesh(headGroup, new THREE.SphereGeometry(0.126, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair, [0, 0.012, -0.012]);
  hairCap.scale.set(0.98, 1.04, 1.02);

  // Parted bangs framing the forehead
  addMesh(headGroup, new THREE.ConeGeometry(0.035, 0.11, 6), matHair, [-0.055, 0.045, 0.098], [0.22, 0, 0.22]);
  addMesh(headGroup, new THREE.ConeGeometry(0.035, 0.11, 6), matHair, [0.055, 0.045, 0.098], [0.22, 0, -0.22]);
  addMesh(headGroup, new THREE.ConeGeometry(0.026, 0.09, 6), matHair, [0, 0.055, 0.106], [0.18, 0, 0]);

  // Front shoulder side locks
  addMesh(headGroup, new THREE.CylinderGeometry(0.026, 0.012, 0.34, 8), matHair, [-0.095, -0.11, 0.062], [0.08, 0, 0.12]);
  addMesh(headGroup, new THREE.CylinderGeometry(0.026, 0.012, 0.34, 8), matHair, [0.095, -0.11, 0.062], [0.08, 0, -0.12]);

  // Long flowing back hair (layered soft strands reaching past waist)
  const backHair = new THREE.Group();
  backHair.position.set(0, -0.02, -0.088);
  headGroup.add(backHair);
  const hairMain = addMesh(backHair, new THREE.CylinderGeometry(0.112, 0.145, 0.56, 12), matHair, [0, -0.27, -0.025], [0.11, 0, 0]);
  hairMain.scale.set(1.05, 1, 0.42);
  addMesh(backHair, new THREE.ConeGeometry(0.068, 0.24, 8), matHair, [-0.075, -0.58, -0.055], [Math.PI, 0, 0.12]);
  addMesh(backHair, new THREE.ConeGeometry(0.072, 0.26, 8), matHair, [0, -0.60, -0.06], [Math.PI, 0, 0]);
  addMesh(backHair, new THREE.ConeGeometry(0.068, 0.24, 8), matHair, [0.075, -0.58, -0.055], [Math.PI, 0, -0.12]);

  // Dark headband + iconic asymmetric teal/charcoal bow on left side of head
  addMesh(headGroup, new THREE.TorusGeometry(0.124, 0.012, 8, 20, Math.PI), matDark, [0, 0.03, 0.01], [0.22, 0, 0]);
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0.115, 0.095, 0.01);
  bowGroup.rotation.set(0.1, 0.25, -0.45);
  headGroup.add(bowGroup);
  addMesh(bowGroup, new THREE.BoxGeometry(0.09, 0.045, 0.024), matTeal, [0, 0.02, 0]);
  addMesh(bowGroup, new THREE.BoxGeometry(0.065, 0.035, 0.028), matDark, [0, -0.01, 0.005]);
  addMesh(bowGroup, new THREE.BoxGeometry(0.022, 0.12, 0.012), matTeal, [0.025, -0.07, -0.01], [0, 0, -0.2]);

  // --- ARMS (Bolero upper sleeve -> white flared forearm cuffs + dark wrist ties) ---
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.165, 0.36, 0);
    torso.add(shoulder);

    // Upper sleeve (dark charcoal bolero)
    addMesh(shoulder, new THREE.CylinderGeometry(0.046, 0.042, 0.22, 10), matJacket, [0, -0.10, 0]);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.21, 0);
    shoulder.add(elbow);

    // Flared white cuff sleeve + dark wrist ribbon + hand
    addMesh(elbow, new THREE.CylinderGeometry(0.036, 0.058, 0.20, 10), matWhite, [0, -0.10, 0]);
    addMesh(elbow, new THREE.TorusGeometry(0.044, 0.009, 8, 12), matDark, [0, -0.18, 0], [Math.PI / 2, 0, 0]);
    addMesh(elbow, new THREE.SphereGeometry(0.034, 10, 10), matSkin, [0, -0.23, 0]);

    return { shoulder, elbow };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Weapon socket attached to torso aiming assembly (CS:GO two-handed hold!)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.11, 0.28, 0.34);
  torso.add(weaponPivot);

  const weaponModels = {};
  let activeWeaponKey = 'ak47';

  function setWeapon(weaponKey, modelKey) {
    activeWeaponKey = weaponKey;
    for (const [k, m] of Object.entries(weaponModels)) {
      m.visible = k === modelKey;
    }
    if (!weaponModels[modelKey]) {
      const m = assets.clone(modelKey);
      // Orient weapon forward (+Z on character model)
      m.rotation.y = Math.PI;
      m.scale.setScalar(0.82);
      weaponPivot.add(m);
      weaponModels[modelKey] = m;
    }
    weaponModels[modelKey].visible = true;
  }

  setWeapon('ak47', 'ar_rifle');

  // Muzzle flash light for multiplayer shots
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  muzzleFlash.position.set(0, 0.03, 0.5);
  muzzleFlash.visible = false;
  weaponPivot.add(muzzleFlash);

  if (showTag && name) {
    const tag = makeNameSprite(name, accentHue);
    tag.position.set(0, 1.85, 0);
    root.add(tag);
  }

  // Apply CS:GO combat stance & animation each frame
  let walkPhase = 0;
  let flashTimer = 0;

  function triggerShot() {
    flashTimer = 0.065;
    muzzleFlash.visible = true;
    muzzleFlash.rotation.z = Math.random() * Math.PI;
  }

  function update(dt, state = {}) {
    const speed = state.speed || 0;
    const crouch = !!state.crouch;
    const pitch = THREE.MathUtils.clamp(state.pitch || 0, -1.1, 1.1);
    const recoil = state.recoil || 0;

    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) muzzleFlash.visible = false;
    }

    // CS:GO tactical stance: torso angled ~24 deg sideways, head counter-rotated straight ahead
    const isMelee = activeWeaponKey === 'axe';
    const stanceTwist = isMelee ? 0.12 : -0.40;
    torso.rotation.y = stanceTwist;
    torso.rotation.x = crouch ? 0.18 : 0.06;
    headGroup.rotation.y = -stanceTwist;
    headGroup.rotation.x = -pitch * 0.65;

    // Weapon aims with pitch + recoil
    weaponPivot.rotation.y = -stanceTwist;
    weaponPivot.rotation.x = -pitch * 0.85 - recoil * 1.8;
    weaponPivot.position.z = 0.34 - recoil * 0.14;

    // CS:GO two-handed rifle hold vs axe hold
    if (isMelee) {
      rightArm.shoulder.rotation.set(-0.75 - recoil * 3.0, 0, -0.15);
      rightArm.elbow.rotation.set(-0.6, 0, 0);
      leftArm.shoulder.rotation.set(-0.25, 0, 0.25);
      leftArm.elbow.rotation.set(-0.4, 0, 0);
    } else {
      // Right hand on grip/trigger, left hand reaching across to support barrel handguard
      rightArm.shoulder.rotation.set(-1.15 - pitch * 0.7 - recoil * 1.4, -0.15, -0.18);
      rightArm.elbow.rotation.set(-0.72, 0.18, 0);
      leftArm.shoulder.rotation.set(-1.22 - pitch * 0.7 - recoil * 1.1, 0.58, 0.22);
      leftArm.elbow.rotation.set(-0.55, -0.35, 0);
    }

    // Pelvis height & athletic CS:GO bent knees + walk/sprint stride
    const targetPelvisY = crouch ? 0.56 : 0.77;
    walkPhase += dt * (speed > 0.25 ? Math.min(12, 4.5 + speed * 1.15) : 1.6);
    const stride = speed > 0.25 ? Math.min(1, speed / 5.5) : 0;
    const bob = stride > 0 ? Math.abs(Math.sin(walkPhase)) * 0.035 * stride : Math.sin(walkPhase) * 0.008;
    pelvis.position.y = targetPelvisY + bob;

    const baseBend = crouch ? 0.82 : 0.22;
    const legSwing = Math.sin(walkPhase) * 0.65 * stride;
    leftLeg.hip.rotation.x = -baseBend + legSwing;
    leftLeg.knee.rotation.x = baseBend * 1.55 + Math.max(0, -legSwing * 0.7);
    leftLeg.hip.rotation.y = 0.14; // Athletic CS:GO foot turnout

    rightLeg.hip.rotation.x = -baseBend - legSwing;
    rightLeg.knee.rotation.x = baseBend * 1.55 + Math.max(0, legSwing * 0.7);
    rightLeg.hip.rotation.y = -0.18;

    // Gentle hair & coattail physics sway
    backHair.rotation.x = 0.08 + stride * 0.24 + Math.sin(walkPhase * 1.5) * 0.04;
  }

  // Initialize into CS:GO stance immediately
  update(0.016, {});

  return { root, setWeapon, update, triggerShot };
}

/**
 * First-Person CS:GO Viewmodel with Firefly's flared white sleeves & dark wrist ties.
 */
export function createFireflyViewmodel(assets) {
  const root = new THREE.Group();
  const holder = new THREE.Group();
  root.add(holder);

  // Subtle Firefly first-person sleeves (cream flared cuffs + dark ribbons + hands)
  const matSleeve = new THREE.MeshStandardMaterial({ color: 0xeeeff3, roughness: 0.55 });
  const matRibbon = new THREE.MeshStandardMaterial({ color: 0x25242a, roughness: 0.65 });
  const matSkin = new THREE.MeshStandardMaterial({ color: 0xfbe9e0, roughness: 0.62 });

  const rightArm = new THREE.Group();
  rightArm.position.set(0.14, -0.22, 0.26);
  rightArm.rotation.set(0.28, -0.18, 0.12);
  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.068, 0.34, 10), matSleeve);
  rSleeve.rotation.x = Math.PI / 2;
  const rTie = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 12), matRibbon);
  rTie.position.z = -0.15;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), matSkin);
  rHand.position.z = -0.19;
  rightArm.add(rSleeve, rTie, rHand);
  holder.add(rightArm);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.18, -0.23, 0.05);
  leftArm.rotation.set(0.22, 0.42, -0.15);
  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.065, 0.32, 10), matSleeve);
  lSleeve.rotation.x = Math.PI / 2;
  const lTie = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.008, 8, 12), matRibbon);
  lTie.position.z = -0.14;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 10), matSkin);
  lHand.position.z = -0.18;
  leftArm.add(lSleeve, lTie, lHand);
  holder.add(leftArm);

  const weaponMount = new THREE.Group();
  holder.add(weaponMount);

  const gunCache = {};
  let currentKey = 'ar_rifle';

  function equip(modelKey) {
    currentKey = modelKey;
    for (const [k, m] of Object.entries(gunCache)) m.visible = k === modelKey;
    if (!gunCache[modelKey]) {
      const m = assets.clone(modelKey);
      m.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      weaponMount.add(m);
      gunCache[modelKey] = m;
    }
    gunCache[modelKey].visible = true;
    leftArm.visible = modelKey !== 'axe';
  }

  equip('ar_rifle');

  // Muzzle flash sprite + dynamic point light for PS3/PS4 gun lighting
  const flashLight = new THREE.PointLight(0xffb454, 0, 10);
  flashLight.position.set(0, 0.05, -0.65);
  holder.add(flashLight);

  const flashMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe28a })
  );
  flashMesh.position.set(0, 0.04, -0.62);
  flashMesh.visible = false;
  holder.add(flashMesh);

  let recoilZ = 0;
  let recoilPitch = 0;
  let swingAnim = 0;
  let reloadAnim = 0;
  let flashTimer = 0;
  let bobPhase = 0;
  let swayX = 0;
  let swayY = 0;

  function fire(isMelee = false) {
    if (isMelee) {
      swingAnim = 1.0;
    } else {
      recoilZ = Math.min(0.14, recoilZ + 0.075);
      recoilPitch = Math.min(0.24, recoilPitch + 0.11);
      flashTimer = 0.055;
      flashLight.intensity = 5.5;
      flashMesh.visible = true;
      flashMesh.rotation.z = Math.random() * Math.PI;
    }
  }

  function triggerReload(duration) {
    reloadAnim = duration;
  }

  function addLookSway(dx, dy) {
    swayX = THREE.MathUtils.clamp(swayX - dx * 0.00018, -0.04, 0.04);
    swayY = THREE.MathUtils.clamp(swayY + dy * 0.00018, -0.03, 0.03);
  }

  function update(dt, { speed = 0, ads = false, crouch = false }) {
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) {
        flashLight.intensity = 0;
        flashMesh.visible = false;
      }
    }

    recoilZ = THREE.MathUtils.lerp(recoilZ, 0, Math.min(1, dt * 14));
    recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 12));
    swayX = THREE.MathUtils.lerp(swayX, 0, Math.min(1, dt * 10));
    swayY = THREE.MathUtils.lerp(swayY, 0, Math.min(1, dt * 10));
    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt * 3.8);
    if (reloadAnim > 0) reloadAnim = Math.max(0, reloadAnim - dt);

    bobPhase += dt * (speed > 0.3 ? 8.5 + speed * 0.45 : 1.8);
    const moveAmt = speed > 0.3 ? Math.min(1, speed / 5.5) : 0.12;
    const adsScale = ads ? 0.18 : 1.0;
    const bobX = Math.cos(bobPhase) * 0.011 * moveAmt * adsScale;
    const bobY = Math.abs(Math.sin(bobPhase)) * 0.013 * moveAmt * adsScale;

    const isAxe = currentKey === 'axe';
    const baseX = ads ? 0.0 : (isAxe ? 0.34 : 0.25);
    const baseY = ads ? -0.145 : (crouch ? -0.25 : -0.22);
    const baseZ = ads ? -0.34 : -0.46;

    const reloadDip = reloadAnim > 0 ? Math.sin(Math.min(1, reloadAnim) * Math.PI) * 0.18 : 0;
    const swingOff = swingAnim > 0 ? Math.sin(swingAnim * Math.PI) : 0;

    holder.position.set(
      THREE.MathUtils.lerp(holder.position.x, baseX + bobX + swayX - swingOff * 0.24, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(holder.position.y, baseY - bobY + swayY - reloadDip - swingOff * 0.08, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(holder.position.z, baseZ + recoilZ - swingOff * 0.14, Math.min(1, dt * 20))
    );

    holder.rotation.set(
      recoilPitch - reloadDip * 1.4 - swingOff * 1.15,
      (isAxe ? -0.3 : 0) + swingOff * 0.75,
      -swayX * 1.5 + (reloadAnim > 0 ? 0.45 : 0) + swingOff * 0.5
    );
  }

  return { root, equip, fire, triggerReload, addLookSway, update };
}
