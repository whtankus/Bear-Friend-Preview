import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';

const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Loads and instantiates Blender-authored GLB/GLTF character assets. Geometry,
// materials and source clips are cached; each character receives its own
// skeleton-safe scene clone and AnimationMixer.
export class GLBCharacterLoader {
  constructor({ loader = new GLTFLoader() } = {}) {
    this.loader = loader;
    this.cache = new Map();
  }

  async _load(url) {
    if (!this.cache.has(url)) {
      const request = this.loader.loadAsync(url).catch((error) => {
        this.cache.delete(url);
        throw new Error(`Could not load character asset "${url}": ${error.message || error}`);
      });
      this.cache.set(url, request);
    }
    return this.cache.get(url);
  }

  async create(url, { parent = null, name = 'bear-character' } = {}) {
    const gltf = await this._load(url);
    const source = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!source) throw new Error(`Character asset "${url}" has no scene root`);

    const root = SkeletonUtils.clone(source);
    root.name = name;
    root.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        if (node.geometry) node.geometry.computeBoundingSphere();
      }
    });

    const mixer = new THREE.AnimationMixer(root);
    const clips = new Map();
    for (const clip of gltf.animations || []) {
      const key = normalizeName(clip.name);
      if (key && !clips.has(key)) clips.set(key, clip);
    }

    const instance = new GLBCharacterInstance({ root, mixer, clips, parent });
    if (parent) parent.add(root);
    return instance;
  }
}

export class GLBCharacterInstance {
  constructor({ root, mixer, clips, parent }) {
    this.root = root;
    this.mixer = mixer;
    this.clips = clips;
    this.parent = parent;
    this.currentAction = null;
    this.currentState = null;
    this.disposed = false;
  }

  // Returns false when an asset does not contain the requested named clip.
  play(state, { fadeDuration = .18, loop = true } = {}) {
    if (this.disposed) return false;
    const clip = this.clips.get(normalizeName(state));
    if (!clip) return false;

    const next = this.mixer.clipAction(clip, this.root);
    if (next === this.currentAction) return true;
    next.reset();
    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    if (this.currentAction) this.currentAction.fadeOut(Math.max(0, fadeDuration));
    next.fadeIn(Math.max(0, fadeDuration)).play();
    this.currentAction = next;
    this.currentState = normalizeName(state);
    return true;
  }

  update(dt) {
    if (!this.disposed) this.mixer.update(Math.max(0, dt));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.currentAction = null;
    if (this.root.parent) this.root.parent.remove(this.root);
    // Do not dispose mesh resources here: cloned instances intentionally share
    // cached GLTF geometries and materials. The owning asset cache manages them.
  }
}
