import { MathUtils } from 'three';
import { applyStudioData } from '../core/ObjectFactory.js';
import { ANIMATION_PRESETS } from '../core/AnimationSystem.js';

const r2 = (v) => Math.round(v * 1000) / 1000;

/** Properties panel for the selected object. */
export class Inspector {
  constructor(el, { sceneManager, animation, onDuplicate, onDelete, onChange }) {
    this.el = el;
    this.sm = sceneManager;
    this.anim = animation;
    this.onDuplicate = onDuplicate;
    this.onDelete = onDelete;
    this.onChange = onChange;
    this.fields = null;

    sceneManager.on('selection-changed', () => this.render());
    sceneManager.on('object-changed', () => this.syncTransform());
    animation.on('rest-changed', () => this.render());
    this.render();
  }

  render() {
    const o = this.sm.selected;
    this.el.innerHTML = '';
    this.fields = null;
    if (!o) {
      this.el.innerHTML = '<p class="muted">Выберите объект в сцене или в списке слева</p>';
      return;
    }
    const s = o.userData.studio;
    const editable = this.anim.atRest;
    const f = (this.fields = {});

    // Name
    f.name = this._input('text', o.name);
    f.name.addEventListener('change', () => {
      o.name = f.name.value.trim() || o.name;
      this.sm.emit('renamed', o);
      this.onChange();
    });
    this._row('Имя', f.name);

    // Transform
    this.el.appendChild(this._heading('Трансформация'));
    // Show the authored (base) pose, not the in-between animated one.
    const pose = this.anim.basePoseOf(o);
    f.position = this._vec(pose.position.toArray(), 0.1, (v) => o.position.fromArray(v));
    f.rotation = this._vec(
      [pose.rotation.x, pose.rotation.y, pose.rotation.z].map((a) => MathUtils.radToDeg(a)),
      5,
      (v) => o.rotation.set(...v.map((d) => MathUtils.degToRad(d)))
    );
    f.scale = this._vec(pose.scale.toArray(), 0.1, (v) => o.scale.fromArray(v));
    this._row('Позиция', f.position.wrap);
    this._row('Поворот °', f.rotation.wrap);
    this._row('Масштаб', f.scale.wrap);
    if (!editable) {
      [f.position, f.rotation, f.scale].forEach((vec) => vec.inputs.forEach((i) => (i.disabled = true)));
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = 'Трансформация редактируется на 0 s (нажмите ■).';
      this.el.appendChild(note);
    }

    // Material / light
    if (s.type !== 'model') {
      this.el.appendChild(this._heading(s.type === 'pointLight' ? 'Свет' : 'Материал'));
      const color = this._input('color', s.color);
      color.addEventListener('input', () => this._set('color', color.value));
      this._row('Цвет', color);

      if (s.type === 'pointLight') {
        this._row('Яркость', this._slider(s.intensity, 0, 200, 1, (v) => this._set('intensity', v)));
      } else {
        this._row('Металл', this._slider(s.metalness, 0, 1, 0.01, (v) => this._set('metalness', v)));
        this._row('Шероховат.', this._slider(s.roughness, 0, 1, 0.01, (v) => this._set('roughness', v)));
      }
    } else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = `Файл: ${s.fileName}`;
      this.el.appendChild(p);
    }

    // Animation
    this.el.appendChild(this._heading('Анимация'));
    const preset = document.createElement('select');
    Object.entries(ANIMATION_PRESETS).forEach(([key, { label }]) => {
      const opt = new Option(label, key, false, key === s.animation.preset);
      preset.add(opt);
    });
    preset.addEventListener('change', () => {
      s.animation.preset = preset.value;
      this.anim.refresh();
      this.onChange();
    });
    this._row('Пресет', preset);
    this._row(
      'Скорость',
      this._slider(s.animation.speed, 0.1, 5, 0.1, (v) => {
        s.animation.speed = v;
        this.anim.refresh();
        this.onChange();
      })
    );

    // Actions
    const buttons = document.createElement('div');
    buttons.className = 'buttons';
    const dup = document.createElement('button');
    dup.textContent = 'Дублировать';
    dup.addEventListener('click', () => this.onDuplicate(o));
    const del = document.createElement('button');
    del.textContent = 'Удалить';
    del.className = 'danger';
    del.addEventListener('click', () => this.onDelete(o));
    buttons.append(dup, del);
    this.el.appendChild(buttons);
  }

  /** Update transform fields after gizmo drags without rebuilding the panel. */
  syncTransform() {
    const o = this.sm.selected;
    if (!o || !this.fields) return;
    const set = (vec, values) =>
      vec.inputs.forEach((input, i) => {
        if (document.activeElement !== input) input.value = r2(values[i]);
      });
    set(this.fields.position, o.position.toArray());
    set(this.fields.rotation, [o.rotation.x, o.rotation.y, o.rotation.z].map((a) => MathUtils.radToDeg(a)));
    set(this.fields.scale, o.scale.toArray());
  }

  _set(key, value) {
    const o = this.sm.selected;
    o.userData.studio[key] = value;
    applyStudioData(o);
    this.onChange();
  }

  _row(label, control) {
    const row = document.createElement('div');
    row.className = 'row';
    const l = document.createElement('label');
    l.textContent = label;
    row.append(l, control);
    this.el.appendChild(row);
  }

  _heading(text) {
    const h = document.createElement('h4');
    h.textContent = text;
    return h;
  }

  _input(type, value) {
    const i = document.createElement('input');
    i.type = type;
    i.value = value;
    return i;
  }

  _slider(value, min, max, step, onInput) {
    const i = this._input('range', value);
    Object.assign(i, { min, max, step });
    i.value = value;
    i.addEventListener('input', () => onInput(parseFloat(i.value)));
    return i;
  }

  _vec(values, step, apply) {
    const wrap = document.createElement('div');
    wrap.className = 'vec';
    const inputs = values.map((v) => {
      const i = this._input('number', r2(v));
      i.step = step;
      i.addEventListener('input', () => {
        const nums = inputs.map((x) => parseFloat(x.value));
        if (nums.some(Number.isNaN)) return;
        apply(nums);
        this.onChange();
      });
      wrap.appendChild(i);
      return i;
    });
    return { wrap, inputs };
  }
}
