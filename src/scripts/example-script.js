/**
 * Example script: press "G" to drop a grid of cubes into the scene.
 * Use it as a template for your own tools.
 */
export function exampleScript(studio) {
  window.addEventListener('keydown', (e) => {
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
    if (typing || e.key.toLowerCase() !== 'g' || e.ctrlKey || e.metaKey) return;

    for (let x = 0; x < 3; x++) {
      for (let z = 0; z < 3; z++) {
        const cube = studio.addPrimitive('box');
        cube.position.set((x - 1) * 1.5, 0.5, (z - 1) * 1.5 - 4);
        cube.userData.studio.animation = { preset: 'bounce', speed: 0.5 + (x + z) * 0.15 };
      }
    }
    studio.sm.select(null);
    studio.status('Скрипт: добавлена сетка кубов 3×3');
  });
}
