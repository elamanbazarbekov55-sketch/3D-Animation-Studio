import { EventBus } from './EventBus.js';

/**
 * Procedural animation presets evaluated against a shared timeline.
 * At time 0 every object is in its "base pose" (what the user edited and what
 * gets saved). For t > 0 the presets are applied on top of that base pose, so
 * scrubbing and playback never destroy the user's layout.
 */
export const ANIMATION_PRESETS = {
  none: { label: 'Нет' },
  spin: { label: 'Вращение' },
  bounce: { label: 'Прыжки' },
  float: { label: 'Парение' },
  orbit: { label: 'Орбита' },
  pulse: { label: 'Пульсация' },
  wobble: { label: 'Покачивание' },
};

export class AnimationSystem extends EventBus {
  constructor(sceneManager) {
    super();
    this.sm = sceneManager;
    this.time = 0;
    this.duration = 10;
    this.playing = false;
    this.loop = true;
    this._base = new Map();

    sceneManager.onTick((dt) => {
      if (!this.playing) return;
      let t = this.time + dt;
      if (t >= this.duration) {
        if (this.loop) t %= this.duration;
        else { t = this.duration; this.pause(); }
      }
      this.setTime(t);
    });
  }

  play() {
    if (this.playing) return;
    this.playing = true;
    this.emit('state', this.state());
  }

  pause() {
    this.playing = false;
    this.emit('state', this.state());
  }

  toggle() {
    this.playing ? this.pause() : this.play();
  }

  stop() {
    this.playing = false;
    this.setTime(0);
    this.emit('state', this.state());
  }

  setDuration(seconds) {
    this.duration = Math.max(1, Number(seconds) || 10);
    if (this.time > this.duration) this.setTime(this.duration);
    this.emit('state', this.state());
  }

  /** Is the scene currently showing the base pose (i.e. editable)? */
  get atRest() {
    return this.time === 0;
  }

  setTime(t) {
    const wasAtRest = this.atRest;
    this.time = Math.max(0, Math.min(t, this.duration));

    if (wasAtRest && !this.atRest) this._captureBase();
    if (this.atRest) this._restoreBase();
    else this._evaluate();

    this.emit('time', this.time);
    if (wasAtRest !== this.atRest) this.emit('rest-changed', this.atRest);
  }

  /** Call when objects are added/removed so the base pose stays in sync. */
  refresh() {
    if (!this.atRest) {
      this.sm.objects().forEach((o) => {
        if (!this._base.has(o)) this._base.set(o, this._pose(o));
      });
      this._evaluate();
    }
  }

  /** The pose the user authored (unaffected by the current animation time). */
  basePoseOf(o) {
    const base = this._base.get(o);
    return base
      ? { position: base.p, rotation: base.r, scale: base.s }
      : { position: o.position, rotation: o.rotation, scale: o.scale };
  }

  _pose(o) {
    return { p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone() };
  }

  _captureBase() {
    this._base.clear();
    this.sm.objects().forEach((o) => this._base.set(o, this._pose(o)));
  }

  _restoreBase() {
    this._base.forEach((pose, o) => {
      o.position.copy(pose.p);
      o.rotation.copy(pose.r);
      o.scale.copy(pose.s);
    });
    this._base.clear();
  }

  _evaluate() {
    const t = this.time;
    this._base.forEach((pose, o) => {
      o.position.copy(pose.p);
      o.rotation.copy(pose.r);
      o.scale.copy(pose.s);
      const anim = o.userData.studio?.animation;
      if (!anim || anim.preset === 'none') return;
      const k = t * (anim.speed ?? 1);
      switch (anim.preset) {
        case 'spin':
          o.rotation.y = pose.r.y + k * Math.PI;
          break;
        case 'bounce':
          o.position.y = pose.p.y + Math.abs(Math.sin(k * Math.PI)) * 1.2;
          break;
        case 'float':
          o.position.y = pose.p.y + Math.sin(k * 2) * 0.3;
          o.rotation.z = pose.r.z + Math.sin(k * 1.3) * 0.1;
          break;
        case 'orbit': {
          const radius = 1.5;
          o.position.x = pose.p.x + Math.cos(k) * radius - radius;
          o.position.z = pose.p.z + Math.sin(k) * radius;
          break;
        }
        case 'pulse': {
          const f = 1 + Math.sin(k * Math.PI * 2) * 0.15;
          o.scale.set(pose.s.x * f, pose.s.y * f, pose.s.z * f);
          break;
        }
        case 'wobble':
          o.rotation.x = pose.r.x + Math.sin(k * 3) * 0.25;
          o.rotation.z = pose.r.z + Math.cos(k * 2.4) * 0.2;
          break;
      }
    });
  }

  state() {
    return { playing: this.playing, time: this.time, duration: this.duration };
  }
}
