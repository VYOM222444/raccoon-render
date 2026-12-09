// The raccoon film's light: golden-hour sunset on Palm Boulevard (bright, saturated: the reference measures brightness
// 0.37 to 0.50 and saturation 0.40 to 0.52, skill-lab-ricksclips-2026-12-08). Our palette, not theirs: brand orange,
// hot pink and teal against a violet-to-tangerine sky.
import * as THREE from 'three';
import { Grade } from '../../engine/core';
import { SUN_DIR } from './world';

export type Mode = 'sunset';
export type EnvKind = 'sunset';
export interface SkyLook { top: string; horizon: string; bottom: string; clouds: number; cloudCol: string; stars: number; moon: number; bands: number }
export interface Look {
  hemiSky: string; hemiGround: string; hemi: number;
  envKind: EnvKind; env: number;
  key: number; keyColor: string; keyDir: THREE.Vector3;
  fog: string; fogDensity: number; clear: string;
  tint: [number, number, number];
  ink: number; bloom: number; bloomThreshold: number;
  grade: Partial<Grade>;
  shadow: [number, number, number];
  sky: SkyLook;
  lamp: number;
}
export const SUNSET: Look = {
  hemiSky: '#ffd8c4', hemiGround: '#34498a', hemi: 1.0, envKind: 'sunset', env: 1.0,
  key: 2.4, keyColor: '#ffb070', keyDir: SUN_DIR.clone().setY(0.45).normalize(),
  fog: '#d9a8b8', fogDensity: 0.0028, clear: '#d9a8b8', tint: [0.96, 0.97, 1.06],
  ink: 0.7, bloom: 0.4, bloomThreshold: 1.0,
  grade: { exposure: 0.82, lift: 0.03, gain: 1.0, sat: 0.93, contrast: 1.1, liftTint: [0.9, 0.95, 1.15] },
  shadow: [0, 0, 6],
  sky: { top: '#2f3aa6', horizon: '#ff9a5a', bottom: '#e0a8b8', clouds: 0.5, cloudCol: '#ff8ac0', stars: 0, moon: 0, bands: 0 },
  lamp: 1,
};
export const LOOKS: Record<Mode, Look> = { sunset: SUNSET };
export const TRIM: Record<Mode, Partial<Grade>> = { sunset: { exposure: 1, gamma: 1.3, lift: 1, contrast: 1, sat: 1.12 } }; // round 2: sat 0.364→~0.41, bright 0.50→~0.45

export function skyLight(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  const dome = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: new THREE.Color('#5a3aa8') }, uHor: { value: new THREE.Color('#ffa86a') }, uGround: { value: new THREE.Color('#5a3a5a') } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uTop, uHor, uGround; varying vec3 vDir;
      void main(){ float y = normalize(vDir).y;
        vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.55)) : mix(uHor, uGround, smoothstep(0.0, 0.12, -y));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), dome));
  for (const [dir, color, size, i] of [[SUN_DIR, '#ffd090', 5, 3.0], [new THREE.Vector3(0.6, 0.3, 1), '#ff7ab0', 6, 0.8]] as [THREE.Vector3, string, number, number][]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) }));
    m.position.copy(dir).setLength(40);
    s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return { sunset: tex };
}
