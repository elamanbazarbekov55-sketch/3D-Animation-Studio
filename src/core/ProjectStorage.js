import { createPrimitive, loadModel, base64ToArrayBuffer, resetNameCounters } from './ObjectFactory.js';

export const PROJECT_FORMAT = '3d-animation-studio';
export const PROJECT_VERSION = 1;

const INDEX_KEY = 'studio:projects';
const PROJECT_KEY = (id) => `studio:project:${id}`;
const AUTOSAVE_ID = '__autosave__';

/** Turn the current scene into a plain JSON-serialisable project object. */
export function serializeProject({ sceneManager, animation, name, id }) {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    id: id || crypto.randomUUID(),
    name: name || 'Без названия',
    savedAt: new Date().toISOString(),
    camera: sceneManager.getCameraState(),
    timeline: { duration: animation.duration },
    // Always save the base pose, even if the timeline is mid-animation.
    objects: sceneManager.objects().map((o) => {
      const pose = animation.basePoseOf(o);
      return {
        name: o.name,
        studio: structuredClone(o.userData.studio),
        position: pose.position.toArray(),
        rotation: [pose.rotation.x, pose.rotation.y, pose.rotation.z],
        scale: pose.scale.toArray(),
      };
    }),
  };
}

/** Rebuild a scene from a project object (clears the current scene first). */
export async function loadProject(project, { sceneManager, animation }) {
  validateProject(project);
  animation.stop();
  sceneManager.clear();
  resetNameCounters();

  for (const item of project.objects) {
    let object;
    try {
      if (item.studio.type === 'model') {
        object = await loadModel(base64ToArrayBuffer(item.studio.source), item.studio.fileName, item.studio);
      } else {
        object = createPrimitive(item.studio.type, item.studio);
      }
    } catch (err) {
      console.warn(`Skipping object "${item.name}":`, err);
      continue;
    }
    object.name = item.name;
    object.position.fromArray(item.position);
    object.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
    object.scale.fromArray(item.scale);
    sceneManager.add(object, { select: false });
  }

  sceneManager.setCameraState(project.camera);
  animation.setDuration(project.timeline?.duration ?? 10);
  sceneManager.select(null);
}

export function validateProject(project) {
  if (!project || project.format !== PROJECT_FORMAT) {
    throw new Error('Файл не является проектом 3D Animation Studio');
  }
  if (project.version > PROJECT_VERSION) {
    throw new Error(`Проект создан в более новой версии (v${project.version})`);
  }
  if (!Array.isArray(project.objects)) throw new Error('Повреждённый проект: нет списка объектов');
}

/* ---------- Browser storage (localStorage) ---------- */

function readIndex() {
  try {
    return JSON.parse(localStorage.getItem(INDEX_KEY)) || [];
  } catch {
    return [];
  }
}

function writeIndex(index) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

/** Save to localStorage. Throws a readable error if the browser quota is exceeded. */
export function saveToBrowser(project) {
  try {
    localStorage.setItem(PROJECT_KEY(project.id), JSON.stringify(project));
  } catch (err) {
    throw new Error('Не хватает места в хранилище браузера. Используйте «Экспорт» в файл.', { cause: err });
  }
  if (project.id === AUTOSAVE_ID) return;
  const index = readIndex().filter((p) => p.id !== project.id);
  index.unshift({ id: project.id, name: project.name, savedAt: project.savedAt, objects: project.objects.length });
  writeIndex(index);
}

export function listSavedProjects() {
  return readIndex();
}

export function readFromBrowser(id) {
  const raw = localStorage.getItem(PROJECT_KEY(id));
  if (!raw) throw new Error('Проект не найден');
  return JSON.parse(raw);
}

export function deleteFromBrowser(id) {
  localStorage.removeItem(PROJECT_KEY(id));
  writeIndex(readIndex().filter((p) => p.id !== id));
}

export function autosave(project) {
  try {
    saveToBrowser({ ...project, id: AUTOSAVE_ID, autosavedFrom: project.id });
    return true;
  } catch {
    return false;
  }
}

export function readAutosave() {
  try {
    return readFromBrowser(AUTOSAVE_ID);
  } catch {
    return null;
  }
}

/* ---------- Files ---------- */

export function downloadProject(project) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(project.name || 'project').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'project'}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readProjectFile(file) {
  const project = JSON.parse(await file.text());
  validateProject(project);
  return project;
}
