import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_MANIFEST = [
  'ar_rifle',
  'sniper',
  'shotgun',
  'pistol',
  'axe',
  'campfire',
  'medkit',
  'food_can',
  'gas_can',
  'tree_pine',
  'tree_dead',
  'bush',
  'grass_clump',
  'rock',
  'streetlight',
  'car_police',
  'car_sedan',
  'barrel',
  'crate'
];

const WEAPON_KEYS = new Set(['ar_rifle', 'sniper', 'shotgun', 'pistol', 'axe']);

function upgradeMaterialsForPS4(root, key) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.isMeshStandardMaterial) {
        if (WEAPON_KEYS.has(key)) {
          // Give guns authentic PS3/PS4 gunmetal specular sheen
          m.metalness = Math.max(m.metalness ?? 0, 0.52);
          m.roughness = Math.min(m.roughness ?? 0.6, 0.42);
        } else if (key.startsWith('car_')) {
          m.metalness = 0.35;
          m.roughness = 0.62;
          // Desaturate slightly for gritty apocalypse look
          if (m.color) m.color.lerp(new THREE.Color(0x52524a), 0.32);
        } else if (key === 'tree_pine' || key === 'bush') {
          m.roughness = 0.88;
          if (m.color) m.color.lerp(new THREE.Color(0x3a4a2c), 0.25);
        } else {
          m.roughness = Math.max(m.roughness ?? 0.7, 0.65);
        }
      }
    }
  });
}

function normalizeModel(scene, key) {
  upgradeMaterialsForPS4(scene, key);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const wrapper = new THREE.Group();
  const inner = scene;

  if (WEAPON_KEYS.has(key)) {
    // Center weapon around grip/middle & normalize longest axis to realistic length
    inner.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetLen =
      key === 'sniper' ? 1.12 :
      key === 'ar_rifle' ? 0.88 :
      key === 'shotgun' ? 0.92 :
      key === 'axe' ? 0.72 : 0.30;
    const s = targetLen / maxDim;
    inner.scale.setScalar(s);

    // Ensure longest horizontal axis aligns forward (-Z) for consistent aiming
    if (size.x > size.z * 1.15) {
      inner.rotation.y = Math.PI / 2;
    }
  } else {
    // Ground world props at y=0, centered on X/Z
    inner.position.set(-center.x, -box.min.y, -center.z);
    const maxH = Math.max(size.y, 0.001);
    const targetH =
      key === 'tree_pine' ? 9.5 :
      key === 'tree_dead' ? 7.8 :
      key === 'streetlight' ? 7.2 :
      key === 'car_police' || key === 'car_sedan' ? 1.65 :
      key === 'rock' ? 1.45 :
      key === 'bush' ? 1.35 :
      key === 'barrel' ? 1.05 :
      key === 'crate' ? 0.95 :
      key === 'campfire' ? 0.65 :
      key === 'grass_clump' ? 0.7 :
      key === 'medkit' ? 0.35 :
      key === 'food_can' ? 0.24 :
      key === 'gas_can' ? 0.45 : maxH;
    inner.scale.setScalar(targetH / maxH);
  }

  wrapper.add(inner);
  return wrapper;
}

export async function loadGameAssets(onProgress) {
  const loader = new GLTFLoader();
  const models = {};
  let loaded = 0;

  await Promise.all(
    MODEL_MANIFEST.map(async (key) => {
      try {
        const gltf = await loader.loadAsync(`/assets/models/${key}.glb`);
        models[key] = normalizeModel(gltf.scene, key);
      } catch (err) {
        console.warn(`[Assets] Fallback for ${key}:`, err.message);
        const fallback = new THREE.Mesh(
          new THREE.BoxGeometry(0.5, 0.5, 0.5),
          new THREE.MeshStandardMaterial({ color: 0x6b6f6a, roughness: 0.7 })
        );
        fallback.castShadow = true;
        const g = new THREE.Group();
        g.add(fallback);
        models[key] = g;
      } finally {
        loaded++;
        if (onProgress) onProgress(loaded / MODEL_MANIFEST.length);
      }
    })
  );

  return {
    models,
    clone(key) {
      const src = models[key];
      return src ? src.clone(true) : new THREE.Group();
    }
  };
}
