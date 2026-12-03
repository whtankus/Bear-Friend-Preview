import * as THREE from 'three';

// Geometry and material factory shared by the characters and the living room
// (the same unit sphere and 0.85-roughness standard material the prototype used).
export function createShared() {
  return {
    sphere: new THREE.SphereGeometry(1, 20, 14),
    mat: (color) => new THREE.MeshStandardMaterial({ color, roughness: .85 }),
  };
}
