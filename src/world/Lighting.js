import * as THREE from 'three';

// Hemisphere fill light plus the shadow-casting sun. DayNightCycle drives both.
export function createLighting(scene) {
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x7aa660, .86);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff5e8, .92);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .022;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -48;
  sc.right = sc.top = 48;
  sc.near = 1;
  sc.far = 160;
  scene.add(sun, sun.target);
  return { hemi, sun };
}
