/**
 * User scripts.
 *
 * Every module in this folder can extend the studio. Export a function that
 * receives the `studio` instance and register it below. Useful handles:
 *   studio.sm      – SceneManager (scene, camera, renderer, selection, onTick)
 *   studio.anim    – AnimationSystem (play, pause, setTime, duration)
 *   studio.addPrimitive(type) – add 'box', 'sphere', 'cylinder', 'cone',
 *                                'torus', 'torusKnot', 'plane', 'pointLight'
 *
 * The studio is also exposed as `window.studio` for quick experiments in the
 * browser console.
 */
import { exampleScript } from './example-script.js';

const scripts = [exampleScript];

export function registerScripts(studio) {
  scripts.forEach((script) => {
    try {
      script(studio);
    } catch (err) {
      console.error(`Script "${script.name}" failed:`, err);
    }
  });
}
