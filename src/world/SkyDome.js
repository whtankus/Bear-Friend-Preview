import * as THREE from 'three';

// A large gradient sky sphere that follows the camera. DayNightCycle drives the
// colours: a deep zenith blue fading to a pale, hazy horizon that matches the fog,
// plus a soft sun glow and disc that sink below the horizon at dusk.
const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 glow;
uniform vec3 sunDir;
uniform float glowAmt;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(horizon, zenith, pow(h, 0.5));
  // warm haze hugging the horizon on the sun's side of the sky
  float s = max(dot(d, normalize(sunDir)), 0.0);
  float haze = (1.0 - h) * (1.0 - h);
  col += glow * pow(s, 4.0) * haze * 0.32 * glowAmt;
  col += glow * pow(s, 24.0) * 0.30 * glowAmt;
  col += glow * pow(s, 220.0) * 0.55 * glowAmt;
  float disc = smoothstep(0.99935, 0.99975, s);
  col = mix(col, vec3(1.0, 0.97, 0.88), disc * glowAmt);
  gl_FragColor = vec4(col, 1.0);
}`;

export class SkyDome {
  constructor(scene) {
    this.uniforms = {
      zenith: { value: new THREE.Color(0x6fb0e6) },
      horizon: { value: new THREE.Color(0xd4ebfa) },
      glow: { value: new THREE.Color(0xfff0c8) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      glowAmt: { value: 1 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), material);
    this.mesh.name = 'sky-dome';
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  follow(position) {
    this.mesh.position.set(position.x, position.y, position.z);
  }
}
