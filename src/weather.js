/* Погода: ясно / дождь / туман, влияет на управляемость и видимость */

import * as THREE from 'three';

import { CFG, G, rand, randi, pick, clamp, lerp } from './state.js';

import { scene, camera, hemiLight, flashLight } from './gfx.js';

import { AU } from './audio.js';

import { notify } from './hud.js';

var W = {
  kind: 'clear',       // clear | rain | fog
  nextIn: 75,          // секунд до смены погоды
  rain: 0,             // 0..1 плавная интенсивность дождя
  fogK: 0,             // 0..1 плавная сила тумана
  grip: 1,             // коэффициент сцепления (для физики)
  flashT: 0,           // вспышка молнии
  drops: null, mesh: null, first: true,
};

var RAIN_N = 700, RAIN_BOX = 55, RAIN_H = 34;

function initWeather() {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(RAIN_N * 3);
  for (let i = 0; i < RAIN_N; i++) {
    pos[i * 3] = rand(-RAIN_BOX, RAIN_BOX);
    pos[i * 3 + 1] = rand(0, RAIN_H);
    pos[i * 3 + 2] = rand(-RAIN_BOX, RAIN_BOX);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0x9fb8d8, size: 0.14, transparent: true, opacity: 0, depthWrite: false });
  W.mesh = new THREE.Points(g, m);
  W.mesh.visible = false;
  W.mesh.frustumCulled = false;
  W.drops = g.attributes.position;
  scene.add(W.mesh);
}

function applyWeather() {
  const far = CFG.FOG_FAR * (1 - W.fogK * 0.55 - W.rain * 0.18);
  scene.fog.far = Math.max(70, far);
  scene.fog.near = 60 * (1 - W.fogK * 0.6);
  // серая дымка поверх неба
  const gray = clamp(W.rain * 0.42 + W.fogK * 0.3, 0, 0.6);
  scene.fog.color.lerp(new THREE.Color(0x525a63), gray * 0.9);
  scene.background.lerp(new THREE.Color(0x525a63), gray * 0.7);
}

function updateWeather(dt) {
  // смена погоды
  W.nextIn -= dt;
  if (W.nextIn <= 0) {
    const kind = pick(['clear', 'clear', 'rain', 'fog']);
    W.nextIn = rand(65, 135);
    if (kind !== W.kind || W.first) {
      W.kind = kind; W.first = false;
      if (kind === 'rain') notify('Начался ливень — дороги скользкие, тормози заранее!', '');
      else if (kind === 'fog') notify('Опустился густой туман — видимость в разы хуже!', '');
      else notify('Распогодилось — ясно и сухо', '');
    }
  }
  // плавные переходы
  const wantRain = W.kind === 'rain' ? 1 : 0;
  const wantFog = W.kind === 'fog' ? 1 : 0;
  W.rain = clamp(W.rain + (wantRain - W.rain) * dt * 0.25, 0, 1);
  W.fogK = clamp(W.fogK + (wantFog - W.fogK) * dt * 0.2, 0, 1);
  W.grip = 1 - W.rain * 0.28 - W.fogK * 0.05;
  applyWeather();
  // молния
  if (W.rain > 0.75 && Math.random() < dt * 0.035) { W.flashT = 0.14; AU.thunder(); }
  if (W.flashT > 0) {
    W.flashT -= dt;
    hemiLight.intensity += 2.2;
    scene.background.lerp(new THREE.Color(0xdfe8ff), 0.5);
    scene.fog.color.lerp(new THREE.Color(0xdfe8ff), 0.5);
  }
  // дождь
  const raining = W.rain > 0.02;
  W.mesh.visible = raining;
  if (raining) {
    W.mesh.material.opacity = 0.5 * W.rain;
    W.mesh.position.set(camera.position.x, 0, camera.position.z);
    const a = W.drops.array;
    const fall = 26 * dt;
    for (let i = 0; i < RAIN_N; i++) {
      let y = a[i * 3 + 1] - fall * (0.7 + (i % 7) * 0.09);
      if (y < 0) { y = RAIN_H; a[i * 3] = rand(-RAIN_BOX, RAIN_BOX); a[i * 3 + 2] = rand(-RAIN_BOX, RAIN_BOX); }
      a[i * 3 + 1] = y;
    }
    W.drops.needsUpdate = true;
  }
  AU.rainSet(W.rain);
}

function gripNow() { return W.grip; }

export { initWeather, updateWeather, gripNow, W };
