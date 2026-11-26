/* Розыск, урон машин/игрока, взрывы, смерть, арест, респавн */

import { G, clamp, dist2d, rand, randi, yawFromDir } from './state.js';

import { notify, addDmgFlash } from './hud.js';

import { AU } from './audio.js';

import { roadPoint } from './city.js';

import { makeCar, addFx } from './entities.js';

import { removeCar, killHuman, removeHuman } from './combat.js';

import { missionFail, missionOnEvaded } from './missions.js';

import { playerPos, setCam } from './player.js';

import { MAT, matOf, flashLight, scene } from './gfx.js';

import { scareArea } from './ai.js';

import { shake } from './physics.js';

import { saveGame } from './save.js';

function addHeat(x, px, pz) {
  if (G.mode !== 'play') return;
  const before = Math.floor(G.heat);
  G.heat = clamp(G.heat + x, 0, 5.99);
  G.lastCrimeT = G.t;
  const after = Math.floor(G.heat);
  if (after > before) { notify(STAR_TEXT[after] || '', 'bad'); AU.alarm(); }
}

var STAR_TEXT = {
  1: '★ РОЗЫСК: полиция знает о тебе',
  2: '★★ Патрули открыли огонь!',
  3: '★★★ Усиленные наряды на улицах',
  4: '★★★★ SWAT вышел на охоту',
  5: '★★★★★ Весь город против тебя!',
};

function spawnCopCar() {
  const pp = playerPos();
  for (let tr = 0; tr < 8; tr++) {
    const rp = roadPoint(pp.x, pp.z, 70, 130);
    const d = dist2d(rp.x, rp.z, pp.x, pp.z);
    if (d < 45 || d > 180) continue;
    const car = makeCar('police');
    car.ai = 'police'; car.sirenOn = true; car.roadC = rp.C;
    car.yaw = yawFromDir(pp.x - rp.x, pp.z - rp.z);
    car.mesh.position.set(rp.x, 0, rp.z);
    car.mesh.rotation.y = car.yaw;
    scene.add(car.mesh);
    G.cars.push(car);
    return car;
  }
  return null;
}

function updateWanted(dt) {
  G.stars = Math.floor(G.heat);
  const wantCars = [0, 1, 2, 3, 4, 6][G.stars];
  let copCars = 0, nearest = 999;
  const pp = playerPos();
  for (const c of G.cars) {
    if (c.ai === 'police' && !c.blown) {
      copCars++;
      nearest = Math.min(nearest, dist2d(c.mesh.position.x, c.mesh.position.z, pp.x, pp.z));
      if (G.stars === 0 && dist2d(c.mesh.position.x, c.mesh.position.z, pp.x, pp.z) > 40) removeCar(c);
    }
  }
  G.copSpawnT = (G.copSpawnT || 0) - dt;
  if (copCars < wantCars && G.copSpawnT <= 0) { spawnCopCar(); G.copSpawnT = 3.5; }
  AU.sirenSet(G.stars > 0 && nearest < 85);
  AU.sirenTick(G.t);
  const noCrime = G.t - G.lastCrimeT > 12;
  if (G.heat > 0 && noCrime && nearest > 55) {
    const before = G.stars;
    G.heat = Math.max(0, G.heat - dt * (0.22 + G.stars * 0.04));
    if (Math.floor(G.heat) < before && Math.floor(G.heat) > 0) notify('Розыск ослабевает — отрывайся!', '');
    if (G.heat === 0) { notify('Ты ушёл от погони!', 'gold'); missionOnEvaded(); }
  }
}

function damageCar(car, dmg, byPlayer) {
  if (car.blown) return;
  car.hp -= dmg;
  if (car.hp <= 0) explodeCar(car, byPlayer);
}

function explodeCar(car, byPlayer) {
  if (car.blown) return;
  car.blown = true;
  car.hp = 0;
  const pos = car.mesh.position;
  AU.boom();
  shake(1);
  flashLight.position.set(pos.x, 1.5, pos.z);
  flashLight.intensity = 6;
  addFx('fire', pos.x, 1.2, pos.z, 2.6, 0.5);
  addFx('fire', pos.x, 1.8, pos.z, 1.8, 0.4);
  for (let i = 0; i < 6; i++) addFx('smoke', pos.x + rand(-1.5, 1.5), 1.4, pos.z + rand(-1.5, 1.5), rand(1, 1.8), rand(0.8, 1.6), 2.4);
  car.mesh.traverse((m) => {
    if (m.isMesh && m.material !== MAT.glass && m.material !== matOf(0x181a1e)) m.material = matOf(0x161616);
  });
  // урон вокруг
  for (const h of G.peds) if (!h.dead && dist2d(h.mesh.position.x, h.mesh.position.z, pos.x, pos.z) < 7) killHuman(h, byPlayer);
  for (const h of G.cops) if (!h.dead && dist2d(h.mesh.position.x, h.mesh.position.z, pos.x, pos.z) < 7) killHuman(h, byPlayer);
  for (const h of G.enemies) if (!h.dead && dist2d(h.mesh.position.x, h.mesh.position.z, pos.x, pos.z) < 7) { h.hp -= 90; if (h.hp <= 0) killHuman(h, byPlayer); }
  if (!G.inCar && G.mode === 'play' && dist2d(playerPos().x, playerPos().z, pos.x, pos.z) < 7) damagePlayer(70, 'boom');
  for (const c of G.cars) if (c !== car && !c.blown && dist2d(c.mesh.position.x, c.mesh.position.z, pos.x, pos.z) < 6.5) damageCar(c, 60, byPlayer);
  if (byPlayer) { addHeat(0.55, pos.x, pos.z); G.stats.carsBlown++; scareArea(pos.x, pos.z, 35); }
  if (G.inCar === car) { damagePlayer(200, 'boom'); }
  if (car.missionHook) car.missionHook();
  if (G.job.chop && G.job.chop.car === car) { G.job.chop = null; notify('Заказная машина уничтожена — заказ сорван!', 'bad'); }
}

function damagePlayer(dmg, src) {
  if (G.mode !== 'play' || dmg <= 0) return;
  if (G.armor > 0) { const absorb = Math.min(G.armor, dmg * 0.7); G.armor -= absorb; dmg -= absorb; }
  G.hp -= dmg;
  AU.hurt();
  dmgFlashV = Math.min(1, dmgFlashV + dmg / 40);
  if (G.hp <= 0) { G.hp = 0; wasted(); }
}

function wasted() {
  if (G.mode !== 'play') return;
  G.mode = 'dead';
  AU.engineSet(false, 0); AU.sirenSet(false);
  if (G.activeMission) missionFail('Ты погиб');
  G.money = Math.max(0, G.money - 300);
  document.getElementById('screenDead').style.display = 'flex';
  document.exitPointerLock && document.exitPointerLock();
}

function busted() {
  if (G.mode !== 'play') return;
  G.mode = 'busted';
  AU.engineSet(false, 0); AU.sirenSet(false);
  if (G.activeMission) missionFail('Тебя поймали');
  G.money = Math.max(0, G.money - 400);
  document.getElementById('screenBusted').style.display = 'flex';
  document.exitPointerLock && document.exitPointerLock();
}

function clearWanted() {
  G.heat = 0; G.stars = 0; G.lastCrimeT = -999;
  for (let i = G.cops.length - 1; i >= 0; i--) removeHuman(G.cops, G.cops[i]);
  for (let i = G.cars.length - 1; i >= 0; i--) if (G.cars[i].ai === 'police') removeCar(G.cars[i]);
  AU.sirenSet(false);
}

function respawn(kind) {
  document.getElementById('screenDead').style.display = 'none';
  document.getElementById('screenBusted').style.display = 'none';
  const poi = kind === 'busted' ? G.pois.police : G.pois.hosp;
  if (G.inCar) { G.inCar.driver = null; G.inCar.ai = 'parked'; G.inCar = null; }
  AU.engineSet(false, 0);
  clearWanted();
  G.hp = 100; G.armor = 0;
  G.player.mesh.position.set(poi.x + 2, 0, poi.z + 3);
  G.player.vy = 0;
  setCam(0, 0.22);
  G.mode = 'play';
  saveGame();
  notify('Кликни мышью, чтобы вернуть управление', '');
}

export { addHeat, spawnCopCar, updateWanted, damageCar, explodeCar, damagePlayer, wasted, busted, clearWanted, respawn };
