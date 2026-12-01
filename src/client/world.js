import * as THREE from 'three';
import {
  WORLD_HALF,
  DAY_DURATION,
  NIGHT_DURATION,
  BUILD_PIECES,
  getCycleInfo
} from '../../shared/constants.js';
import {
  ABANDONED_HOUSES,
  getTerrainHeight,
  getRoadFactor,
  isInsideHousePad,
  generateWorldProps,
  mulberry32
} from '../../shared/worldGen.js';

function createSkyDome() {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x4b749f) },
    uHorizonColor: { value: new THREE.Color(0xb6c5cc) },
    uGroundColor: { value: new THREE.Color(0x3a3d38) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d0) },
    uStarAlpha: { value: 0.0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uStarAlpha;
      varying vec3 vWorldPos;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizonColor, uGroundColor, clamp(-h * 3.0, 0.0, 1.0));

        // Sun / Moon disc + atmospheric halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 48.0) * 0.55;
        col += uSunColor * smoothstep(0.9975, 0.9992, sunDot) * 1.4;

        // Crisp procedural night stars
        if (uStarAlpha > 0.01 && h > 0.08) {
          vec3 grid = floor(dir * 260.0);
          float s = hash(grid);
          if (s > 0.9965) {
            col += vec3(0.85, 0.92, 1.0) * uStarAlpha * smoothstep(0.08, 0.35, h);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 28, 18), mat);
  return { mesh, uniforms };
}

function buildTerrainMesh(textures) {
  const size = WORLD_HALF * 2;
  const segs = 148;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrassA = new THREE.Color(0x525e3b);
  const cGrassB = new THREE.Color(0x6b6a45);
  const cDirt = new THREE.Color(0x615646);
  const cRoad = new THREE.Color(0x3b3e40);
  const cHill = new THREE.Color(0x5d5c54);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const road = getRoadFactor(x, z);
    const pad = isInsideHousePad(x, z, 1.5) ? 1 : 0;
    const elev = THREE.MathUtils.clamp((y + 3) / 11, 0, 1);

    tmp.copy(cGrassA).lerp(cGrassB, elev);
    if (y > 4.2) tmp.lerp(cHill, THREE.MathUtils.clamp((y - 4.2) / 5, 0, 0.85));
    if (pad) tmp.lerp(cDirt, 0.72);
    if (road > 0) tmp.lerp(cRoad, road * 0.92);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    bumpMap: textures.terrainBump,
    bumpScale: 0.22,
    roughness: 0.94,
    metalness: 0.02
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildGrassField(uTime) {
  const COUNT = 8500;
  // Build a crisp 3-crossed-blade grass tuft BufferGeometry
  const positions = [];
  const normals = [];
  const colors = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const bladeH = 0.58;
  const bladeW = 0.14;

  for (const ang of angles) {
    const cx = Math.cos(ang) * bladeW;
    const cz = Math.sin(ang) * bladeW;
    const tiltX = Math.cos(ang + 1.2) * 0.08;
    const tiltZ = Math.sin(ang + 1.2) * 0.08;
    // Triangle blade (base left, base right, tip)
    positions.push(-cx, 0, -cz, cx, 0, cz, tiltX, bladeH, tiltZ);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    // Darker AO base -> olive-straw sun tip
    colors.push(0.22, 0.27, 0.14, 0.22, 0.27, 0.14, 0.54, 0.60, 0.34);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide
  });

  // GPU wind sway shader
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float tip = smoothstep(0.05, 0.55, position.y);
      float wave = sin(uTime * 2.1 + instPos.x * 0.18 + instPos.z * 0.15) * 0.16;
      transformed.x += wave * tip;
      transformed.z += cos(uTime * 1.6 + instPos.z * 0.22) * 0.09 * tip;
      `
    );
  };

  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  inst.receiveShadow = true;

  const rng = mulberry32(9901);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  let placed = 0;

  for (let i = 0; i < COUNT * 2 && placed < COUNT; i++) {
    const x = (rng() * 2 - 1) * (WORLD_HALF - 14);
    const z = (rng() * 2 - 1) * (WORLD_HALF - 14);
    if (getRoadFactor(x, z) > 0.15 || isInsideHousePad(x, z, 1.6)) continue;
    const y = getTerrainHeight(x, z);
    if (y > 5.8) continue;

    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.75 + rng() * 0.95;
    dummy.scale.set(sc, sc * (0.85 + rng() * 0.55), sc);
    dummy.updateMatrix();
    inst.setMatrixAt(placed, dummy.matrix);

    const shade = 0.8 + rng() * 0.35;
    c.setRGB(shade, shade * (0.95 + rng() * 0.1), shade * 0.85);
    inst.setColorAt(placed, c);
    placed++;
  }
  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return inst;
}

function buildAbandonedHouses(textures) {
  const group = new THREE.Group();
  const nightLights = [];

  const wallMats = {
    brick: new THREE.MeshStandardMaterial({ map: textures.brick, bumpMap: textures.brickBump, bumpScale: 0.18, roughness: 0.88 }),
    concrete: new THREE.MeshStandardMaterial({ map: textures.concrete, bumpMap: textures.concreteBump, bumpScale: 0.16, roughness: 0.86 }),
    plaster: new THREE.MeshStandardMaterial({ map: textures.plaster, bumpMap: textures.concreteBump, bumpScale: 0.12, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ map: textures.metal, bumpMap: textures.metalBump, bumpScale: 0.15, roughness: 0.62, metalness: 0.45 }),
    wood: new THREE.MeshStandardMaterial({ map: textures.wood, bumpMap: textures.woodBump, bumpScale: 0.14, roughness: 0.88 })
  };

  const floorMat = new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0x6c6c67, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ map: textures.metal, color: 0x4b4a48, roughness: 0.72, metalness: 0.35 });
  const boardMat = new THREE.MeshStandardMaterial({ map: textures.wood, color: 0x735b42, roughness: 0.9 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.85 });

  const wallT = 0.42;
  const doorW = 2.6;
  const doorH = 2.75;

  for (const h of ABANDONED_HOUSES) {
    const houseGroup = new THREE.Group();
    const baseY = getTerrainHeight(h.x, h.z);
    houseGroup.position.set(h.x, baseY, h.z);

    const wMat = wallMats[h.style] || wallMats.concrete;

    // Foundation slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.6, 0.6, h.d + 0.6), floorMat);
    slab.position.y = -0.22;
    slab.receiveShadow = true;
    slab.castShadow = true;
    houseGroup.add(slab);

    const hw = h.w / 2;
    const hd = h.d / 2;

    const addWallSegment = (cx, cy, cz, sx, sy, sz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wMat);
      m.position.set(cx, cy, cz);
      m.castShadow = true;
      m.receiveShadow = true;
      houseGroup.add(m);
    };

    const addSideWall = (isNS, fixedPos, span, hasDoor) => {
      const half = span / 2;
      if (hasDoor) {
        const sideLen = (span - doorW) / 2;
        if (isNS) {
          addWallSegment(-half + sideLen / 2, h.h / 2, fixedPos, sideLen, h.h, wallT);
          addWallSegment(half - sideLen / 2, h.h / 2, fixedPos, sideLen, h.h, wallT);
          // Door lintel
          const lintelH = h.h - doorH;
          if (lintelH > 0.1) addWallSegment(0, doorH + lintelH / 2, fixedPos, doorW, lintelH, wallT);
        } else {
          addWallSegment(fixedPos, h.h / 2, -half + sideLen / 2, wallT, h.h, sideLen);
          addWallSegment(fixedPos, h.h / 2, half - sideLen / 2, wallT, h.h, sideLen);
          const lintelH = h.h - doorH;
          if (lintelH > 0.1) addWallSegment(fixedPos, doorH + lintelH / 2, 0, wallT, lintelH, doorW);
        }
      } else {
        // Wall with a broken window opening & nailed wooden planks
        const winW = 2.2;
        const sillH = 1.2;
        const winTop = 2.75;
        const sideLen = (span - winW) / 2;
        if (isNS) {
          addWallSegment(-half + sideLen / 2, h.h / 2, fixedPos, sideLen, h.h, wallT);
          addWallSegment(half - sideLen / 2, h.h / 2, fixedPos, sideLen, h.h, wallT);
          addWallSegment(0, sillH / 2, fixedPos, winW, sillH, wallT);
          addWallSegment(0, winTop + (h.h - winTop) / 2, fixedPos, winW, h.h - winTop, wallT);
          // Crooked boarded-up planks across broken window
          const p1 = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.3, 0.22, 0.08), boardMat);
          p1.position.set(0, 1.75, fixedPos + (fixedPos > 0 ? 0.22 : -0.22));
          p1.rotation.z = 0.09;
          p1.castShadow = true;
          houseGroup.add(p1);
          const p2 = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.2, 0.2, 0.08), boardMat);
          p2.position.set(0, 2.28, fixedPos + (fixedPos > 0 ? 0.22 : -0.22));
          p2.rotation.z = -0.07;
          p2.castShadow = true;
          houseGroup.add(p2);
        } else {
          addWallSegment(fixedPos, h.h / 2, -half + sideLen / 2, wallT, h.h, sideLen);
          addWallSegment(fixedPos, h.h / 2, half - sideLen / 2, wallT, h.h, sideLen);
          addWallSegment(fixedPos, sillH / 2, 0, wallT, sillH, winW);
          addWallSegment(fixedPos, winTop + (h.h - winTop) / 2, 0, wallT, h.h - winTop, winW);
          const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, winW + 0.3), boardMat);
          p1.position.set(fixedPos + (fixedPos > 0 ? 0.22 : -0.22), 1.82, 0);
          p1.rotation.x = 0.11;
          p1.castShadow = true;
          houseGroup.add(p1);
        }
      }
    };

    addSideWall(true, -hd, h.w, h.doorSide === 'north');
    addSideWall(true, hd, h.w, h.doorSide === 'south');
    addSideWall(false, -hw, h.d, h.doorSide === 'west');
    addSideWall(false, hw, h.d, h.doorSide === 'east');

    // Roof (gable or weathered flat industrial roof)
    if (h.roof === 'gable') {
      const slopeLen = Math.hypot(hw + 0.6, 1.9);
      const slopeAng = Math.atan2(1.9, hw + 0.6);
      const rL = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.22, h.d + 1.0), roofMat);
      rL.position.set(-hw * 0.5, h.h + 0.92, 0);
      rL.rotation.z = slopeAng;
      rL.castShadow = true;
      rL.receiveShadow = true;
      const rR = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.22, h.d + 1.0), roofMat);
      rR.position.set(hw * 0.5, h.h + 0.92, 0);
      rR.rotation.z = -slopeAng;
      rR.castShadow = true;
      rR.receiveShadow = true;
      houseGroup.add(rL, rR);
    } else {
      const flatRoof = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.7, 0.35, h.d + 0.7), roofMat);
      flatRoof.position.y = h.h + 0.15;
      flatRoof.castShadow = true;
      flatRoof.receiveShadow = true;
      houseGroup.add(flatRoof);
    }

    // Interior dilapidated table / barricade detail + weathered corner pillars
    for (const sx of [-hw, hw]) {
      for (const sz of [-hd, hd]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, h.h + 0.1, 0.55), frameMat);
        col.position.set(sx, h.h / 2, sz);
        col.castShadow = true;
        houseGroup.add(col);
      }
    }

    // Dim eerie interior lamp that glows softly at night
    const lamp = new THREE.PointLight(0xffa458, 0, 15, 1.6);
    lamp.position.set(0, h.h - 0.6, 0);
    houseGroup.add(lamp);
    nightLights.push({ light: lamp, maxIntensity: 2.2, flicker: Math.random() * 10 });

    group.add(houseGroup);
  }

  return { group, nightLights };
}

export function createBuildingMesh(pieceType, textures, assets, isGhost = false) {
  const piece = BUILD_PIECES[pieceType];
  const g = new THREE.Group();
  if (!piece) return g;

  const woodMat = isGhost
    ? new THREE.MeshBasicMaterial({ color: 0x3be898, transparent: true, opacity: 0.45, depthWrite: false })
    : new THREE.MeshStandardMaterial({ map: textures.wood, bumpMap: textures.woodBump, bumpScale: 0.14, roughness: 0.85 });

  const metalMat = isGhost
    ? woodMat
    : new THREE.MeshStandardMaterial({ map: textures.metal, roughness: 0.55, metalness: 0.55 });

  const [w, h, d] = piece.size;

  if (pieceType === 'floor') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    m.position.y = h / 2;
    m.castShadow = !isGhost;
    m.receiveShadow = !isGhost;
    g.add(m);
  } else if (pieceType === 'wall') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    m.position.y = h / 2;
    m.castShadow = !isGhost;
    m.receiveShadow = !isGhost;
    g.add(m);
    if (!isGhost) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.22, d + 0.08), metalMat);
      brace.position.y = h * 0.52;
      g.add(brace);
    }
  } else if (pieceType === 'doorway') {
    const pillarW = 1.05;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(pillarW, h, d), woodMat);
    pL.position.set(-(w / 2 - pillarW / 2), h / 2, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(pillarW, h, d), woodMat);
    pR.position.set(w / 2 - pillarW / 2, h / 2, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, d), woodMat);
    top.position.set(0, h - 0.36, 0);
    for (const m of [pL, pR, top]) {
      m.castShadow = !isGhost;
      m.receiveShadow = !isGhost;
      g.add(m);
    }
  } else if (pieceType === 'ramp') {
    const len = Math.hypot(d, h);
    const ang = Math.atan2(h, d);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, len), woodMat);
    slab.position.set(0, h * 0.5, 0);
    slab.rotation.x = -ang;
    slab.castShadow = !isGhost;
    slab.receiveShadow = !isGhost;
    g.add(slab);
  } else if (pieceType === 'barricade') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, d), woodMat);
    base.position.y = 0.28;
    base.castShadow = !isGhost;
    base.receiveShadow = !isGhost;
    g.add(base);
    // Angled defensive wooden/iron spikes
    for (let i = -2; i <= 2; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, 1.35, 6), metalMat);
      sp.position.set(i * 0.65, 0.72, 0.1);
      sp.rotation.x = 0.55;
      sp.castShadow = !isGhost;
      g.add(sp);
    }
  } else if (pieceType === 'campfire') {
    if (isGhost) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.5, 10), woodMat);
      m.position.y = 0.25;
      g.add(m);
    } else {
      const cf = assets.clone('campfire');
      cf.scale.setScalar(1.3);
      g.add(cf);

      // Flickering flame core + dynamic warm point light
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.72, 7),
        new THREE.MeshBasicMaterial({ color: 0xff8c24 })
      );
      flame.position.y = 0.48;
      g.add(flame);

      const light = new THREE.PointLight(0xff7d2b, 5.2, 18, 1.4);
      light.position.y = 0.95;
      g.add(light);
      g.userData.campfireFlame = flame;
      g.userData.campfireLight = light;
    }
  }

  return g;
}

export function createWorld(scene, textures, assets) {
  const uTime = { value: 0 };

  // Atmospheric Fog & Sky Dome
  const fog = new THREE.FogExp2(0x9ca7a9, 0.0068);
  scene.fog = fog;

  const sky = createSkyDome();
  scene.add(sky.mesh);

  // Lighting rig (Sun/Moon Directional + Hemisphere + subtle fill)
  const hemiLight = new THREE.HemisphereLight(0xaac4d8, 0x3b3830, 0.62);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 220;
  const shadowSpan = 68;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Terrain + Swaying Grass + 8 Enterable Abandoned Houses
  const terrain = buildTerrainMesh(textures);
  scene.add(terrain);

  const grass = buildGrassField(uTime);
  scene.add(grass);

  const houses = buildAbandonedHouses(textures);
  scene.add(houses.group);

  // World Props & Harvestable Resource Nodes
  const props = generateWorldProps();
  const harvestables = [];
  const staticObstacles = [];
  const streetLampLights = [];

  for (const t of props.trees) {
    const m = assets.clone(t.kind);
    m.position.set(t.x, t.y - 0.15, t.z);
    m.rotation.y = t.rot;
    m.scale.setScalar(t.scale);
    scene.add(m);
    harvestables.push({ id: t.id, x: t.x, y: t.y, z: t.z, radius: 1.8, resource: 'wood', amount: 3, mesh: m, hp: 100 });
    staticObstacles.push({ x: t.x, z: t.z, r: 0.65 * t.scale });
  }

  for (const r of props.rocks) {
    const m = assets.clone('rock');
    m.position.set(r.x, r.y - 0.1, r.z);
    m.rotation.y = r.rot;
    m.scale.setScalar(r.scale);
    scene.add(m);
    harvestables.push({ id: r.id, x: r.x, y: r.y, z: r.z, radius: 2.1, resource: 'stone', amount: 3, mesh: m, hp: 100 });
    staticObstacles.push({ x: r.x, z: r.z, r: 0.9 * r.scale });
  }

  for (const c of props.cars) {
    const m = assets.clone(c.kind);
    m.position.set(c.x, c.y, c.z);
    m.rotation.y = c.rot;
    m.scale.setScalar(1.25);
    scene.add(m);
    harvestables.push({ id: c.id, x: c.x, y: c.y, z: c.z, radius: 2.6, resource: 'scrap', amount: 3, mesh: m, hp: 100 });
    staticObstacles.push({ x: c.x, z: c.z, r: 1.85 });
  }

  for (const b of props.barrels) {
    const m = assets.clone(b.kind);
    m.position.set(b.x, b.y, b.z);
    m.rotation.y = b.rot;
    scene.add(m);
    harvestables.push({
      id: b.id,
      x: b.x,
      y: b.y,
      z: b.z,
      radius: 1.6,
      resource: b.kind === 'crate' ? 'wood' : 'scrap',
      amount: 2,
      mesh: m,
      hp: 80
    });
    staticObstacles.push({ x: b.x, z: b.z, r: 0.65 });
  }

  for (const sl of props.streetlights) {
    const m = assets.clone('streetlight');
    m.position.set(sl.x, sl.y, sl.z);
    m.rotation.y = sl.rot;
    scene.add(m);
    if (sl.lit) {
      const pt = new THREE.PointLight(0xffb86b, 0, 22, 1.5);
      pt.position.set(sl.x, sl.y + 6.4, sl.z);
      scene.add(pt);
      streetLampLights.push({ light: pt, maxIntensity: 3.4, flicker: Math.random() * 12 });
    }
  }

  // Reusable colors for smooth Day (10m) / Dusk / Night (5m) / Dawn transitions
  const cDayTop = new THREE.Color(0x4b749e);
  const cDayHor = new THREE.Color(0xb8c5cb);
  const cDuskTop = new THREE.Color(0x2c2b48);
  const cDuskHor = new THREE.Color(0xd96b43);
  const cNightTop = new THREE.Color(0x060a14);
  const cNightHor = new THREE.Color(0x131e30);
  const cSunDay = new THREE.Color(0xfff1d6);
  const cSunDusk = new THREE.Color(0xff7e3a);
  const cMoon = new THREE.Color(0x9fc2f5);

  function updateEnvironment(dt, worldTime, playerPos) {
    uTime.value += dt;
    const info = getCycleInfo(worldTime);
    const t = info.cycleTime;

    let sunElev = 0.5;
    let sunAzim = 0.6;
    let nightBlend = 0; // 0 = full day, 1 = full night
    let duskBlend = 0;  // peaks near dawn & sunset

    if (!info.isNight) {
      // 0..600s -> sun arcs from east (0) across zenith (PI/2) to west (PI)
      const p = t / DAY_DURATION;
      sunElev = Math.sin(p * Math.PI);
      sunAzim = p * Math.PI;
      if (p < 0.08) duskBlend = 1 - p / 0.08;
      else if (p > 0.88) duskBlend = (p - 0.88) / 0.12;
      nightBlend = duskBlend * 0.25;
    } else {
      // 600..900s -> moon arcs across dark sky
      const p = (t - DAY_DURATION) / NIGHT_DURATION;
      sunElev = Math.sin(p * Math.PI) * 0.72 + 0.18;
      sunAzim = p * Math.PI + Math.PI;
      if (p < 0.08) {
        duskBlend = 1 - p / 0.08;
        nightBlend = 0.55 + (p / 0.08) * 0.45;
      } else if (p > 0.92) {
        duskBlend = (p - 0.92) / 0.08;
        nightBlend = 1 - duskBlend * 0.45;
      } else {
        nightBlend = 1.0;
      }
    }

    const sunDir = new THREE.Vector3(
      Math.cos(sunAzim) * Math.cos(sunElev * 1.15),
      Math.max(0.14, sunElev),
      Math.sin(sunAzim) * 0.65
    ).normalize();

    // Anchor directional shadow frustum smoothly around player
    const px = playerPos ? playerPos.x : 0;
    const pz = playerPos ? playerPos.z : 0;
    sunLight.target.position.set(px, 0, pz);
    sunLight.position.set(px + sunDir.x * 95, sunDir.y * 95, pz + sunDir.z * 95);
    sky.mesh.position.set(px, 0, pz);

    // Blend Sky + Fog + Light colors
    const topCol = cDayTop.clone().lerp(cDuskTop, duskBlend).lerp(cNightTop, nightBlend);
    const horCol = cDayHor.clone().lerp(cDuskHor, duskBlend).lerp(cNightHor, nightBlend);
    const lightCol = info.isNight
      ? cMoon.clone().lerp(cSunDusk, duskBlend)
      : cSunDay.clone().lerp(cSunDusk, duskBlend);

    sky.uniforms.uTopColor.value.copy(topCol);
    sky.uniforms.uHorizonColor.value.copy(horCol);
    sky.uniforms.uSunDir.value.copy(sunDir);
    sky.uniforms.uSunColor.value.copy(lightCol);
    sky.uniforms.uStarAlpha.value = THREE.MathUtils.clamp((nightBlend - 0.35) / 0.65, 0, 1);

    sunLight.color.copy(lightCol);
    sunLight.intensity = info.isNight
      ? 0.68 + (1 - nightBlend) * 0.4
      : 1.35 + sunElev * 1.45;

    hemiLight.color.copy(horCol);
    hemiLight.intensity = info.isNight ? 0.34 : 0.66;

    fog.color.copy(horCol);
    fog.density = info.isNight ? 0.0145 : 0.0062 + duskBlend * 0.0028;

    // Flicker streetlamps & abandoned house lamps on at night
    const lampFactor = THREE.MathUtils.clamp(nightBlend * 1.15, 0, 1);
    for (const item of [...houses.nightLights, ...streetLampLights]) {
      const flk = 0.86 + Math.sin(uTime.value * 9 + item.flicker) * 0.14;
      item.light.intensity = lampFactor * item.maxIntensity * flk;
    }

    return info;
  }

  return {
    harvestables,
    staticObstacles,
    updateEnvironment
  };
}
