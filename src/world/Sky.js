import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

// 大气散射天空（黄金时刻黄昏氛围）。返回太阳方向供平行光对齐。
export function createSky(scene, { elevation = 11, azimuth = -128, turbidity = 9, rayleigh = 2.4 } = {}) {
  const sky = new Sky();
  sky.scale.setScalar(12000);
  scene.add(sky);

  const u = sky.material.uniforms;
  u.turbidity.value = turbidity;
  u.rayleigh.value = rayleigh;
  u.mieCoefficient.value = 0.006;
  u.mieDirectionalG.value = 0.86;

  const phi = THREE.MathUtils.degToRad(90 - elevation);
  const theta = THREE.MathUtils.degToRad(azimuth);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  u.sunPosition.value.copy(sunDir);

  return { sky, sunDir };
}
