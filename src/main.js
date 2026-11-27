/* Главный цикл и загрузка игры */

import * as THREE from 'three';

import { initThree, initMaterials, scene, camera, renderer } from './gfx.js';

import { cacheHud, updateHud, refreshWeaponRow } from './hud.js';

import { makePlayer, setCam, playerPos, selectWeapon, playerCarStep, playerFootStep, updateCamera } from './player.js';

import { buildWorld } from './city.js';

import { initWorldPickups, taxiUpdate, courierUpdate, pickupUpdate, taxiToggle, startCourier, startChop } from './jobs.js';

import { G, clamp, dist2d } from './state.js';

import { loadGame, saveGame } from './save.js';

import { initInput, INPUT } from './input.js';

import { AU } from './audio.js';

import { buildHelp, wireScreens, $ } from './ui.js';

import { pedAI, copAI, gangAI, updateCars, updateSpawns } from './ai.js';

import { updateWanted, addHeat, respawn } from './wanted.js';

import { missionUpdate, talkGiver } from './missions.js';

import { doInteract, tryEnterExitCar } from './interact.js';

import { openGunShop } from './shops.js';

import { robberyUpdate } from './shops.js';

import { updateFxAndMarkers, updateDayNight } from './daynight.js';

import { initWeather, updateWeather } from './weather.js';

import { updateHeli } from './heli.js';

import { drawRadar } from './radar.js';

var lastRAF = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastRAF) / 1000 || 0.016);
  lastRAF = now;
  if (G.mode === 'play') {
    G.t += dt;
    if (G.inCar) playerCarStep(dt); else playerFootStep(dt);
    updateCars(dt);
    for (const p of G.peds.slice()) pedAI(p, dt);
    for (const c of G.cops.slice()) copAI(c, dt);
    for (const e of G.enemies.slice()) gangAI(e, dt);
    updateWanted(dt);
    updateHeli(dt);
    updateSpawns(dt);
    missionUpdate(dt);
    taxiUpdate(dt);
    courierUpdate(dt);
    pickupUpdate(dt);
    robberyUpdate(dt);
    updateFxAndMarkers(dt);
    updateDayNight(dt);
    updateWeather(dt);
    updateCamera(dt);
    updateHud(dt);
    drawRadar(dt);
    G.saveTimer += dt;
    if (G.saveTimer > 12) { G.saveTimer = 0; saveGame(); }
  } else {
    updateHud(dt);
    if (G.mode !== 'start') { updateDayNight(dt); updateFxAndMarkers(dt); }
  }
  renderer.render(scene, camera);
}

function boot() {
  if (!THREE.REVISION) { $('fatal').style.display = 'flex'; return; }
  initThree();
  initMaterials();
  cacheHud();
  makePlayer();
  buildWorld();
  initWeather();
  initWorldPickups();
  G.weapons = { fist: { owned: true, ammo: Infinity } };
  G.player.mesh.position.set(10, 0, 30);
  setCam(Math.PI);
  G.stars = 0;
  const hasSave = loadGame();
  if (hasSave && G.spawnPos) { G.player.mesh.position.set(G.spawnPos.x, 0, G.spawnPos.z); $('btnContinue').style.display = 'inline-block'; }
  initInput(document.getElementById('gl'));
  refreshWeaponRow();
  buildHelp();
  wireScreens();
  requestAnimationFrame(animate);
}

/* Отладочный мост: доступ к ядру из консоли (для тестов и моддеров) */

window.GA5 = { G, INPUT, AU, playerPos, dist2d, clamp, addHeat, doInteract, tryEnterExitCar, selectWeapon, taxiToggle, startCourier, startChop, talkGiver, openGunShop, respawn, saveGame, loadGame, updateWeather, updateHeli, robberyUpdate };

boot();
