import { SceneManager } from './core/SceneManager.js';
import { AnimationSystem } from './core/AnimationSystem.js';
import { PRIMITIVES, createPrimitive, defaultStudioData, loadModel, base64ToArrayBuffer } from './core/ObjectFactory.js';
import * as storage from './core/ProjectStorage.js';
import { Outliner } from './ui/Outliner.js';
import { Inspector } from './ui/Inspector.js';
import { registerScripts } from './scripts/index.js';

const $ = (sel) => document.querySelector(sel);

class Studio {
  constructor() {
    this.projectId = crypto.randomUUID();
    this.nameInput = $('#project-name');

    this.sm = new SceneManager($('#viewport'));
    this.anim = new AnimationSystem(this.sm);

    this.outliner = new Outliner($('#outliner'), this.sm);
    this.inspector = new Inspector($('#inspector'), {
      sceneManager: this.sm,
      animation: this.anim,
      onDuplicate: (o) => this.duplicate(o),
      onDelete: (o) => this.delete(o),
      onChange: () => this.markDirty(),
    });

    this._bindToolbar();
    this._bindTimeline();
    this._bindKeyboard();
    this._bindGizmoLock();

    this.sm.on('transform-end', () => this.markDirty());
    this.sm.on('scene-changed', () => this.anim.refresh());
    this.nameInput.addEventListener('change', () => this.markDirty());

    registerScripts(this);
    this._restoreOrDemo();
  }

  /* ---------- Objects ---------- */

  addPrimitive(type) {
    const object = createPrimitive(type);
    // Spread new objects a little so they don't all overlap at the origin.
    const n = this.sm.objects().length;
    object.position.x = ((n % 5) - 2) * 1.6;
    object.position.z = Math.floor(n / 5) * -1.6;
    this.sm.add(object);
    this.markDirty();
    return object;
  }

  async importModel(file) {
    try {
      this.status(`Загрузка ${file.name}…`);
      const object = await loadModel(await file.arrayBuffer(), file.name);
      this.sm.add(object);
      this.markDirty();
      this.status(`Модель «${object.name}» добавлена`);
    } catch (err) {
      console.error(err);
      this.status(`Ошибка импорта: ${err.message}`, true);
    }
  }

  async duplicate(o) {
    const s = structuredClone(o.userData.studio);
    s.animation = { ...s.animation };
    const copy =
      s.type === 'model' ? await loadModel(base64ToArrayBuffer(s.source), s.fileName, s) : createPrimitive(s.type, s);
    const pose = this.anim.basePoseOf(o);
    copy.position.copy(pose.position).add({ x: 1, y: 0, z: 1 });
    copy.rotation.copy(pose.rotation);
    copy.scale.copy(pose.scale);
    copy.name = `${o.name} копия`;
    this.sm.add(copy);
    this.markDirty();
  }

  delete(o) {
    this.sm.remove(o);
    this.markDirty();
  }

  /* ---------- Projects ---------- */

  snapshot() {
    return storage.serializeProject({
      sceneManager: this.sm,
      animation: this.anim,
      name: this.nameInput.value.trim(),
      id: this.projectId,
    });
  }

  save() {
    try {
      storage.saveToBrowser(this.snapshot());
      this.dirty = false;
      this.status(`Сохранено: ${new Date().toLocaleTimeString()}`);
    } catch (err) {
      this.status(err.message, true);
    }
  }

  async open(project) {
    try {
      await storage.loadProject(project, { sceneManager: this.sm, animation: this.anim });
      this.projectId = project.autosavedFrom || project.id;
      this.nameInput.value = project.name;
      $('#duration-input').value = this.anim.duration;
      this.dirty = false;
      this.status(`Открыт проект «${project.name}»`);
    } catch (err) {
      console.error(err);
      this.status(err.message, true);
    }
  }

  newProject() {
    if (this.dirty && !confirm('Несохранённые изменения будут потеряны. Продолжить?')) return;
    this.anim.stop();
    this.sm.clear();
    this.sm.resetCamera();
    this.projectId = crypto.randomUUID();
    this.nameInput.value = 'Новый проект';
    this.dirty = false;
    storage.autosave(this.snapshot());
    this.status('Новый проект');
  }

  showOpenDialog() {
    const dialog = $('#open-dialog');
    const list = $('#saved-list');
    const render = () => {
      list.innerHTML = '';
      const items = storage.listSavedProjects();
      if (!items.length) list.innerHTML = '<li class="muted">Нет сохранённых проектов</li>';
      items.forEach((p) => {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = p.name;
        const meta = document.createElement('small');
        meta.textContent = `${new Date(p.savedAt).toLocaleString()} · объектов: ${p.objects}`;
        label.appendChild(meta);
        const openBtn = document.createElement('button');
        openBtn.textContent = 'Открыть';
        openBtn.addEventListener('click', async () => {
          dialog.close();
          await this.open(storage.readFromBrowser(p.id));
        });
        const delBtn = document.createElement('button');
        delBtn.textContent = '✕';
        delBtn.className = 'danger';
        delBtn.title = 'Удалить из браузера';
        delBtn.addEventListener('click', () => {
          if (confirm(`Удалить «${p.name}» из браузера?`)) {
            storage.deleteFromBrowser(p.id);
            render();
          }
        });
        li.append(label, openBtn, delBtn);
        list.appendChild(li);
      });
    };
    render();
    dialog.showModal();
  }

  markDirty() {
    this.dirty = true;
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(() => storage.autosave(this.snapshot()), 1500);
  }

  async _restoreOrDemo() {
    const auto = storage.readAutosave();
    if (auto && auto.objects?.length) {
      await this.open(auto);
      this.dirty = true;
      this.status('Восстановлен последний сеанс');
      return;
    }
    const demo = [
      ['box', { animation: { preset: 'spin', speed: 0.5 } }, [-2, 0.5, 0]],
      ['sphere', { animation: { preset: 'bounce', speed: 1 }, metalness: 0.6, roughness: 0.2 }, [0, 0.6, 0]],
      ['torusKnot', { animation: { preset: 'float', speed: 1 } }, [2, 1, 0]],
      ['pointLight', { color: '#ffd29a', intensity: 25 }, [0, 3, 2]],
    ];
    demo.forEach(([type, overrides, pos]) => {
      const o = createPrimitive(type, defaultStudioData(type, overrides));
      o.position.fromArray(pos);
      this.sm.add(o, { select: false });
    });
    this.dirty = false;
    this.status('Демо-сцена · нажмите ▶');
  }

  status(text, isError = false) {
    const el = $('#status');
    el.textContent = text;
    el.style.color = isError ? 'var(--danger)' : '';
  }

  /* ---------- UI bindings ---------- */

  _bindToolbar() {
    const addWrap = $('#add-buttons');
    Object.entries(PRIMITIVES).forEach(([type, spec]) => {
      const b = document.createElement('button');
      b.textContent = spec.label;
      b.dataset.add = type;
      b.addEventListener('click', () => this.addPrimitive(type));
      addWrap.appendChild(b);
    });

    const projectFile = $('#file-project');
    const modelFile = $('#file-model');
    projectFile.addEventListener('change', async () => {
      const file = projectFile.files[0];
      projectFile.value = '';
      if (!file) return;
      try {
        const project = await storage.readProjectFile(file);
        project.id = crypto.randomUUID();
        await this.open(project);
      } catch (err) {
        this.status(err.message, true);
      }
    });
    modelFile.addEventListener('change', () => {
      const file = modelFile.files[0];
      modelFile.value = '';
      if (file) this.importModel(file);
    });

    const actions = {
      new: () => this.newProject(),
      save: () => this.save(),
      open: () => this.showOpenDialog(),
      export: () => storage.downloadProject(this.snapshot()),
      import: () => projectFile.click(),
      'import-model': () => modelFile.click(),
      focus: () => this.sm.focusSelected(),
      'reset-camera': () => this.sm.resetCamera(),
    };
    document.querySelectorAll('[data-action]').forEach((el) =>
      el.addEventListener('click', () => actions[el.dataset.action]?.())
    );

    const modeButtons = document.querySelectorAll('[data-mode]');
    modeButtons.forEach((b) => b.addEventListener('click', () => this.sm.setTransformMode(b.dataset.mode)));
    this.sm.on('mode-changed', (mode) =>
      modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode))
    );
  }

  _bindTimeline() {
    const play = $('#play-btn');
    const slider = $('#time-slider');
    const label = $('#time-label');
    const duration = $('#duration-input');

    play.addEventListener('click', () => this.anim.toggle());
    $('#stop-btn').addEventListener('click', () => this.anim.stop());
    slider.addEventListener('input', () => {
      this.anim.pause();
      this.anim.setTime(parseFloat(slider.value));
    });
    duration.addEventListener('change', () => {
      this.anim.setDuration(duration.value);
      this.markDirty();
    });

    this.anim.on('time', (t) => {
      slider.value = t;
      label.textContent = `${t.toFixed(2)} s`;
    });
    this.anim.on('state', ({ playing, duration: d }) => {
      play.textContent = playing ? '❚❚' : '▶';
      slider.max = d;
    });
  }

  /** The gizmo is only available at t = 0, where the authored pose lives. */
  _bindGizmoLock() {
    const sync = () => {
      if (!this.anim.atRest) this.sm.transform.detach();
      else if (this.sm.selected) this.sm.transform.attach(this.sm.selected);
    };
    this.sm.on('selection-changed', sync);
    this.anim.on('rest-changed', sync);
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.save();
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'd' && this.sm.selected) {
        e.preventDefault();
        this.duplicate(this.sm.selected);
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'w': this.sm.setTransformMode('translate'); break;
        case 'e': this.sm.setTransformMode('rotate'); break;
        case 'r': this.sm.setTransformMode('scale'); break;
        case 'f': this.sm.focusSelected(); break;
        case 'escape': this.sm.select(null); break;
        case 'delete':
        case 'backspace':
          if (this.sm.selected) this.delete(this.sm.selected);
          break;
        case ' ':
          e.preventDefault();
          this.anim.toggle();
          break;
      }
    });
    window.addEventListener('beforeunload', () => storage.autosave(this.snapshot()));
  }
}

window.studio = new Studio();
