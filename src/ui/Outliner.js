import { PRIMITIVES } from '../core/ObjectFactory.js';

/** Scene object list in the left panel. */
export class Outliner {
  constructor(listEl, sceneManager) {
    this.el = listEl;
    this.sm = sceneManager;
    sceneManager.on('scene-changed', () => this.render());
    sceneManager.on('selection-changed', () => this.render());
    sceneManager.on('renamed', () => this.render());
    this.render();
  }

  render() {
    this.el.innerHTML = '';
    const objects = this.sm.objects();
    if (!objects.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'Сцена пуста';
      this.el.appendChild(li);
      return;
    }
    objects.forEach((o) => {
      const li = document.createElement('li');
      if (o === this.sm.selected) li.classList.add('selected');
      const name = document.createElement('span');
      name.textContent = o.name;
      const type = document.createElement('span');
      type.className = 'type';
      const t = o.userData.studio?.type;
      type.textContent = PRIMITIVES[t]?.label || (t === 'model' ? 'Модель' : t);
      li.append(name, type);
      li.addEventListener('click', () => this.sm.select(o));
      this.el.appendChild(li);
    });
  }
}
