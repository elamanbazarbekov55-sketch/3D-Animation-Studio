# Models

Place 3D models here (`.glb` preferred, `.gltf` with embedded buffers also works).

Files in `public/` are served as-is, so a model in this folder is available at
`./assets/models/<file>.glb`. To add a model to a scene, use the
**«Импорт модели (.glb)»** button, or load it from a script with
`loadModel()` from `src/core/ObjectFactory.js`.
