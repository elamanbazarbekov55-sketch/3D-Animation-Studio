import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { EventBus } from './EventBus.js';

const DEFAULT_CAMERA_POS = new THREE.Vector3(6, 5, 8);

/**
 * Owns the renderer, camera, orbit/transform controls, selection and the
 * render loop. Studio objects live in `this.root` so helpers (grid, lights
 * of the environment) are never saved with the project.
 */
export class SceneManager extends EventBus {
  constructor(container) {
    super();
    this.container = container;
    this.selected = null;
    this._tickers = new Set();

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14161b);
    this.scene.fog = new THREE.Fog(0x14161b, 30, 80);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
    this.camera.position.copy(DEFAULT_CAMERA_POS);

    this.root = new THREE.Group();
    this.root.name = '__studio_root__';
    this.scene.add(this.root);

    this._buildEnvironment();
    this._buildControls();
    this._bindPicking();

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.resize();

    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.renderer.setAnimationLoop(() => this._frame());
  }

  _buildEnvironment() {
    const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x2a2420, 0.6);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(8, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -15;
    sun.shadow.camera.right = sun.shadow.camera.top = 15;
    this.scene.add(sun);

    const grid = new THREE.GridHelper(40, 40, 0x3b4252, 0x262a33);
    grid.material.transparent = true;
    grid.material.opacity = 0.8;
    this.scene.add(grid);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.ShadowMaterial({ opacity: 0.25 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.scene.add(new THREE.AxesHelper(1.5));
  }

  _buildControls() {
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.minDistance = 0.5;
    this.orbit.maxDistance = 150;
    this.orbit.target.set(0, 0.5, 0);

    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = !e.value;
      if (!e.value) this.emit('transform-end', this.selected);
    });
    this.transform.addEventListener('objectChange', () => this.emit('object-changed', this.selected));
    this.scene.add(this.transform.getHelper());
  }

  _bindPicking() {
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let down = null;
    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      if (!down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 4 || this.transform.dragging) return;

      const rect = el.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, this.camera);
      const hits = raycaster.intersectObjects(this.root.children, true);
      this.select(hits.length ? this.topLevelOf(hits[0].object) : null);
    });
  }

  /** Walk up to the direct child of root (so imported models select as a whole). */
  topLevelOf(obj) {
    while (obj && obj.parent && obj.parent !== this.root) obj = obj.parent;
    return obj && obj.parent === this.root ? obj : null;
  }

  add(object, { select = true } = {}) {
    this.root.add(object);
    this.emit('scene-changed');
    if (select) this.select(object);
    return object;
  }

  remove(object) {
    if (!object) return;
    if (this.selected === object) this.select(null);
    this.root.remove(object);
    object.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => m.dispose?.());
    });
    this.emit('scene-changed');
  }

  clear() {
    [...this.root.children].forEach((o) => this.remove(o));
  }

  objects() {
    return this.root.children;
  }

  select(object) {
    this.selected = object || null;
    if (this.selected) this.transform.attach(this.selected);
    else this.transform.detach();
    this.emit('selection-changed', this.selected);
  }

  setTransformMode(mode) {
    this.transform.setMode(mode);
    this.emit('mode-changed', mode);
  }

  focusSelected() {
    const target = this.selected;
    if (!target) return;
    const box = new THREE.Box3().setFromObject(target);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    const dir = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, size * 1.8 + 1);
  }

  resetCamera() {
    this.camera.position.copy(DEFAULT_CAMERA_POS);
    this.orbit.target.set(0, 0.5, 0);
  }

  getCameraState() {
    return { position: this.camera.position.toArray(), target: this.orbit.target.toArray() };
  }

  setCameraState(state) {
    if (!state) return this.resetCamera();
    this.camera.position.fromArray(state.position);
    this.orbit.target.fromArray(state.target);
  }

  /** Register a per-frame callback: fn(deltaSeconds). Returns an unsubscribe function. */
  onTick(fn) {
    this._tickers.add(fn);
    return () => this._tickers.delete(fn);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    this._tickers.forEach((fn) => fn(dt));
    this.orbit.update();
    this.renderer.render(this.scene, this.camera);
  }
}
