import * as THREE from 'three';

// Hemisphere fill light plus the shadow-casting sun. DayNightCycle drives both.
export function createLighting(scene) {
  const hemi = new THREE.HemisphereLight(0xf6ece8, 0x557a46, .68);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1e0, .78);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.0004;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -54;
  sc.right = sc.top = 54;
  sc.near = 1;
  sc.far = 175;
  scene.add(sun, sun.target);
  return { hemi, sun };
}
