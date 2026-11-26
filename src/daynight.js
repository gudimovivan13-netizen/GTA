/* Цикл день/ночь и апдейтер эффектов/маркеров */

import * as THREE from 'three';

import { G, CFG, clamp, lerp } from './state.js';

import { scene, hemiLight, sunLight, flashLight, MAT } from './gfx.js';

function updateFxAndMarkers(dt) {
  for (let i = G.fx.length - 1; i >= 0; i--) {
    const f = G.fx[i];
    f.life -= dt;
    if (f.kind === 'decal') {
      if (f.life <= 0) { scene.remove(f.mesh); G.fx.splice(i, 1); }
      continue;
    }
    f.mesh.position.y += (f.vy || 0) * dt;
    const k = 1 - f.life / f.maxLife;
    if (f.kind === 'smoke') f.mesh.scale.setScalar(f.scale * (1 + k * 2.2));
    else if (f.kind === 'fire') f.mesh.scale.setScalar(f.scale * (1 + k * 1.6));
    f.mesh.material.opacity = Math.max(0, 0.9 * (1 - k));
    if (f.life <= 0) { scene.remove(f.mesh); f.mesh.material.dispose(); G.fx.splice(i, 1); }
  }
  for (let i = G.tracers.length - 1; i >= 0; i--) {
    const t = G.tracers[i];
    t.life -= dt;
    if (t.life <= 0) { scene.remove(t.mesh); G.tracers.splice(i, 1); }
  }
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 14);
  for (const mk of G.markers) {
    mk.mesh.rotation.y += dt * 1.6;
    mk.mesh.material.opacity = 0.4 + Math.sin(G.t * 3) * 0.12;
  }
  // мигалка полиции
  const flash = Math.floor(G.t * 6) % 2;
  MAT.barR.emissiveIntensity = flash ? 2.2 : 0.15;
  MAT.barB.emissiveIntensity = flash ? 0.15 : 2.2;
}

var skyDay = new THREE.Color(0x87b5e0), skyNight = new THREE.Color(0x0a0f1e), skyTmp = new THREE.Color();

function updateDayNight(dt) {
  G.dayT = (G.dayT + dt / CFG.DAY_LEN) % 1;
  const sunAngle = (G.dayT - 0.25) * Math.PI * 2;
  const sunH = Math.sin(sunAngle);
  const dayF = clamp(sunH * 1.5 + 0.15, 0.04, 1);
  skyTmp.copy(skyNight).lerp(skyDay, dayF);
  scene.background = skyTmp;
  scene.fog.color.copy(skyTmp);
  hemiLight.intensity = 0.2 + dayF * 0.62;
  sunLight.intensity = 0.08 + dayF * 0.8;
  sunLight.position.set(Math.cos(sunAngle) * 160, Math.max(24, sunH * 190), 60);
  const night = dayF < 0.38;
  MAT.lamp.emissiveIntensity = night ? 1.3 : 0;
  MAT.head.emissiveIntensity = night ? 1.5 : 0.35;
  for (const f of MAT.facades) f[0].emissiveIntensity = night ? 1.05 : 0;
}

export { updateFxAndMarkers, updateDayNight };
