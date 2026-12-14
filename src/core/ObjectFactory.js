import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Catalogue of primitives the studio can create. Every studio object keeps its
 * editable description in `object.userData.studio`, which is what gets saved.
 */
export const PRIMITIVES = {
  box: { label: 'Куб', geometry: () => new THREE.BoxGeometry(1, 1, 1), lift: 0.5 },
  sphere: { label: 'Сфера', geometry: () => new THREE.SphereGeometry(0.6, 48, 32), lift: 0.6 },
  cylinder: { label: 'Цилиндр', geometry: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 48), lift: 0.6 },
  cone: { label: 'Конус', geometry: () => new THREE.ConeGeometry(0.6, 1.2, 48), lift: 0.6 },
  torus: { label: 'Тор', geometry: () => new THREE.TorusGeometry(0.5, 0.18, 24, 64), lift: 0.7 },
  torusKnot: { label: 'Узел', geometry: () => new THREE.TorusKnotGeometry(0.45, 0.14, 160, 24), lift: 0.8 },
  plane: { label: 'Плоскость', geometry: () => new THREE.PlaneGeometry(2, 2), lift: 0.01, rotateX: -Math.PI / 2 },
  pointLight: { label: 'Свет', light: true, lift: 2.5 },
};

const PALETTE = ['#4f8cff', '#ff7a59', '#4cc38a', '#f2c14e', '#b07cff', '#ff5fa2', '#3fc1d0'];
let paletteIndex = 0;
const counters = {};

export function defaultStudioData(type, overrides = {}) {
  return {
    type,
    color: PALETTE[paletteIndex++ % PALETTE.length],
    metalness: 0.1,
    roughness: 0.5,
    intensity: 30,
    animation: { preset: 'none', speed: 1 },
    ...overrides,
  };
}

function nextName(type) {
  counters[type] = (counters[type] || 0) + 1;
  const label = PRIMITIVES[type]?.label || 'Модель';
  return `${label} ${counters[type]}`;
}

export function resetNameCounters() {
  Object.keys(counters).forEach((k) => delete counters[k]);
  paletteIndex = 0;
}

/** Create a primitive or a light. Returns a THREE.Object3D ready for the scene. */
export function createPrimitive(type, studio = defaultStudioData(type)) {
  const spec = PRIMITIVES[type];
  if (!spec) throw new Error(`Unknown object type: ${type}`);

  let object;
  if (spec.light) {
    object = new THREE.Group();
    const light = new THREE.PointLight(studio.color, studio.intensity, 0, 2);
    light.castShadow = true;
    light.name = 'light';
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 16, 12),
      new THREE.MeshBasicMaterial({ color: studio.color })
    );
    bulb.name = 'bulb';
    object.add(light, bulb);
  } else {
    const material = new THREE.MeshStandardMaterial({
      color: studio.color,
      metalness: studio.metalness,
      roughness: studio.roughness,
      side: type === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
    });
    object = new THREE.Mesh(spec.geometry(), material);
    object.castShadow = true;
    object.receiveShadow = true;
    if (spec.rotateX) object.rotation.x = spec.rotateX;
  }

  object.name = nextName(type);
  object.position.y = spec.lift;
  object.userData.studio = studio;
  return object;
}

/** Re-apply material / light parameters from userData.studio to the object. */
export function applyStudioData(object) {
  const s = object.userData.studio;
  if (!s) return;
  if (s.type === 'pointLight') {
    const light = object.getObjectByName('light');
    const bulb = object.getObjectByName('bulb');
    light.color.set(s.color);
    light.intensity = s.intensity;
    bulb.material.color.set(s.color);
  } else if (s.type !== 'model' && object.material) {
    object.material.color.set(s.color);
    object.material.metalness = s.metalness;
    object.material.roughness = s.roughness;
  }
}

/** Load a GLB/GLTF from an ArrayBuffer. The source is kept (base64) so projects can be saved. */
export async function loadModel(arrayBuffer, fileName = 'model.glb', studioOverrides = {}) {
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(arrayBuffer, '');
  const object = gltf.scene;
  object.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  object.name = fileName.replace(/\.(glb|gltf)$/i, '') || nextName('model');
  object.userData.studio = defaultStudioData('model', {
    fileName,
    source: arrayBufferToBase64(arrayBuffer),
    ...studioOverrides,
  });
  object.userData.gltfAnimations = gltf.animations;
  return object;
}

export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
