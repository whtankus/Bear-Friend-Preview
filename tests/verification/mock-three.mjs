import { log, fmt, auto, vec } from './trace.mjs';

export const REGISTRY = [];   // geometries / materials / textures / renderers created
const fa = (args) => args.map(fmt).join(',');

function make(name, extra) {
  return class {
    constructor(...args) {
      if (name === 'WebGLRenderer' && globalThis.__FAIL_WEBGL) throw new Error('Error creating WebGL context.');
      log('new ' + name + '(' + fa(args) + ')');
      const store = { visible: true, children: [], __cls: name };
      const p = auto(name, null, store);
      store.position = vec(name + '.position');
      store.rotation = vec(name + '.rotation');
      store.scale = vec(name + '.scale', 1, 1, 1);
      store.add = (...objs) => { log(name + '.add(' + fa(objs) + ')'); store.children.push(...objs); return p; };
      store.traverse = (fn) => { fn(p); for (const c of store.children) if (c && c.traverse) c.traverse(fn); };
      store.dispose = () => { store.__disposed = true; };
      store.setAttribute = (n, attr) => { log(name + '.setAttribute(' + fa([n, attr]) + ')'); (store.attributes = store.attributes || {})[n] = attr; };
      if (/Geometry$/.test(name)) REGISTRY.push({ kind: 'geometry', name, store });
      else if (/Material$/.test(name)) REGISTRY.push({ kind: 'material', name, store });
      else if (name === 'CanvasTexture') REGISTRY.push({ kind: 'texture', name, store });
      else if (name === 'WebGLRenderer') REGISTRY.push({ kind: 'renderer', name, store });
      if (extra) extra(store, args, p);
      return p;
    }
  };
}
const meshLike = (s, a) => { s.geometry = a[0]; s.material = a[1]; };
const matLike = (s, a) => { if (a[0] && a[0].map) s.map = a[0].map; };

export class Vector3 { constructor(x = 0, y = 0, z = 0) { log('new Vector3(' + fa([x, y, z]) + ')'); return vec('Vector3', x, y, z); } }
export const Mesh = make('Mesh', meshLike), Points = make('Points', meshLike), Line = make('Line', meshLike);
export const InstancedMesh = make('InstancedMesh', (s, a) => { meshLike(s, a); s.isInstancedMesh = true; });
export const MeshStandardMaterial = make('MeshStandardMaterial', matLike), MeshBasicMaterial = make('MeshBasicMaterial', matLike);
export const PointsMaterial = make('PointsMaterial', matLike), LineBasicMaterial = make('LineBasicMaterial', matLike);
export const PlaneGeometry = make('PlaneGeometry', (s, a) => {
  const [w, h, ws, hs] = a; let ysum = 0;
  s.attributes = { position: { count: (ws + 1) * (hs + 1), getX: (i) => (i % (ws + 1)) * (w / ws) - w / 2,
    getZ: (i) => Math.floor(i / (ws + 1)) * (h / hs) - h / 2, setY: (i, y) => { ysum += y * ((i % 13) + 1); } } };
  s.computeVertexNormals = () => log('PlaneGeometry.computeVertexNormals ysum=' + fmt(ysum));
});
export const BufferAttribute = make('BufferAttribute', (s, a) => { s.array = a[0]; s.count = a[0].length / a[1]; });
export const BufferGeometry = make('BufferGeometry');
export const BoxGeometry = make('BoxGeometry'), CircleGeometry = make('CircleGeometry'), ConeGeometry = make('ConeGeometry');
export const CylinderGeometry = make('CylinderGeometry'), IcosahedronGeometry = make('IcosahedronGeometry'), RingGeometry = make('RingGeometry');
export const SphereGeometry = make('SphereGeometry'), TorusGeometry = make('TorusGeometry');
export const Group = make('Group'), Object3D = make('Object3D'), Scene = make('Scene'), Color = make('Color'), FogExp2 = make('FogExp2');
export const PerspectiveCamera = make('PerspectiveCamera'), HemisphereLight = make('HemisphereLight');
export const DirectionalLight = make('DirectionalLight'), PointLight = make('PointLight'), CanvasTexture = make('CanvasTexture');
export const WebGLRenderer = make('WebGLRenderer'), ShaderMaterial = make('ShaderMaterial');
export const PCFSoftShadowMap = 2, DoubleSide = 2, BackSide = 1, RepeatWrapping = 1000, AdditiveBlending = 2;
