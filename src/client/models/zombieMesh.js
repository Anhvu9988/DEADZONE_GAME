import * as THREE from 'three';

/**
 * Gritty PS3/PS4 Articulated 3D Zombie with separate head/body hitboxes for CS:GO headshots.
 */
export function createZombieMesh(id, type, textures) {
  const root = new THREE.Group();
  const isBrute = type === 'brute';
  const isRunner = type === 'runner';
  const scale = isBrute ? 1.32 : isRunner ? 0.94 : 1.02;
  root.scale.setScalar(scale);

  const skinTint = isBrute ? 0x545d4a : isRunner ? 0x7b6e66 : 0x67755b;
  const clothColor = isBrute ? 0x2f2927 : isRunner ? 0x4b2626 : 0x353c3d;
  const pantsColor = isBrute ? 0x222327 : 0x2a2d30;

  const matSkin = new THREE.MeshStandardMaterial({
    map: textures.zombieSkin,
    color: skinTint,
    roughness: 0.78
  });
  const matCloth = new THREE.MeshStandardMaterial({ color: clothColor, roughness: 0.92 });
  const matPants = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.9 });
  const matBlood = new THREE.MeshStandardMaterial({ color: 0x6e1414, roughness: 0.45 });
  const matEye = new THREE.MeshStandardMaterial({
    color: isRunner ? 0xff4433 : 0xe5d85c,
    emissive: isRunner ? 0xff2211 : 0xd9c238,
    emissiveIntensity: 1.4
  });

  const tagHit = (mesh, isHead) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.zombieId = id;
    mesh.userData.isHead = isHead;
    return mesh;
  };

  // Pelvis
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.85;
  root.add(pelvis);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0, 0);
  pelvis.add(leftLeg);
  leftLeg.add(tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.82, 0.16), matPants), false));
  leftLeg.children[0].position.y = -0.41;

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0, 0);
  pelvis.add(rightLeg);
  rightLeg.add(tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.82, 0.16), matPants), false));
  rightLeg.children[0].position.y = -0.41;

  // Hunched Torso
  const torso = new THREE.Group();
  torso.position.y = 0.05;
  torso.rotation.x = isRunner ? 0.34 : 0.22;
  pelvis.add(torso);

  const chestW = isBrute ? 0.56 : 0.44;
  const chest = tagHit(new THREE.Mesh(new THREE.BoxGeometry(chestW, 0.62, 0.27), matCloth), false);
  chest.position.y = 0.31;
  torso.add(chest);

  // Bloodied wound patch on torso
  const wound = tagHit(new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.48, 0.24, 0.285), matBlood), false);
  wound.position.set(0.05, 0.32, 0);
  torso.add(wound);

  // Head (generous CS:GO-fair headshot collider)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.74, 0.06);
  headGroup.rotation.z = isRunner ? 0.16 : -0.14;
  torso.add(headGroup);

  const skull = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.30, 0.27), matSkin), true);
  headGroup.add(skull);

  // Glowing zombie eyes (vivid in the dark 5-minute night!)
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.028, 0.02);
  const eyeL = new THREE.Mesh(eyeGeo, matEye);
  eyeL.position.set(-0.06, 0.03, 0.135);
  const eyeR = new THREE.Mesh(eyeGeo, matEye);
  eyeR.position.set(0.06, 0.03, 0.135);
  const jaw = tagHit(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.04), matBlood), true);
  jaw.position.set(0, -0.08, 0.13);
  headGroup.add(eyeL, eyeR, jaw);

  // Outstretched zombie arms
  const armGeo = new THREE.BoxGeometry(0.13, 0.68, 0.13);
  const leftArm = new THREE.Group();
  leftArm.position.set(-chestW * 0.62, 0.54, 0);
  const lMesh = tagHit(new THREE.Mesh(armGeo, matSkin), false);
  lMesh.position.y = -0.30;
  leftArm.add(lMesh);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(chestW * 0.62, 0.54, 0);
  const rMesh = tagHit(new THREE.Mesh(armGeo, matSkin), false);
  rMesh.position.y = -0.30;
  rightArm.add(rMesh);
  torso.add(rightArm);

  // World-space subtle HP bar (hidden until damaged)
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide })
  );
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xd93838, side: THREE.DoubleSide })
  );
  hpFill.position.z = 0.005;
  hpBg.add(hpFill);
  hpBg.position.set(0, 1.98, 0);
  hpBg.visible = false;
  root.add(hpBg);

  let phase = Math.random() * 10;
  let hitFlash = 0;

  function flashHit(hp, maxHp) {
    hitFlash = 0.14;
    matSkin.emissive.setHex(0x881111);
    matCloth.emissive.setHex(0x661111);
    if (hp < maxHp) {
      hpBg.visible = true;
      const pct = Math.max(0.01, hp / maxHp);
      hpFill.scale.x = pct;
      hpFill.position.x = -(1 - pct) * 0.33;
    }
  }

  function update(dt, state, isNight, cameraPos) {
    if (hitFlash > 0) {
      hitFlash -= dt;
      if (hitFlash <= 0) {
        matSkin.emissive.setHex(0x000000);
        matCloth.emissive.setHex(0x000000);
      }
    }

    matEye.emissiveIntensity = isNight ? 2.6 : 0.7;

    const rate = state === 2 ? 12 : state === 1 ? (isRunner ? 11.5 : 6.8) : 2.8;
    phase += dt * rate;

    const legAmp = state === 1 ? (isRunner ? 0.75 : 0.45) : 0.18;
    leftLeg.rotation.x = Math.sin(phase) * legAmp;
    rightLeg.rotation.x = -Math.sin(phase) * legAmp;
    pelvis.position.y = 0.85 + Math.abs(Math.sin(phase)) * (state === 1 ? 0.06 : 0.015);
    torso.rotation.z = Math.sin(phase * 0.5) * 0.12;

    if (state === 2) {
      // Aggressive swiping attack
      leftArm.rotation.x = -1.6 + Math.sin(phase * 1.4) * 0.85;
      rightArm.rotation.x = -1.6 - Math.sin(phase * 1.4) * 0.85;
    } else {
      // Iconic outstretched zombie reach
      leftArm.rotation.x = -1.35 + Math.sin(phase) * 0.18;
      rightArm.rotation.x = -1.25 - Math.sin(phase) * 0.18;
    }

    if (hpBg.visible && cameraPos) {
      hpBg.lookAt(cameraPos);
    }
  }

  return { root, flashHit, update };
}
