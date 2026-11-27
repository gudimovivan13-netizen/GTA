/* Оружие, стрельба, пули, урон и смерть людей */

import * as THREE from 'three';

import { G, rand, randi, clamp, dist2d, angDiff, yawFromDir } from './state.js';

import { INPUT } from './input.js';

import { AU } from './audio.js';

import { camera, flashLight, tmpV, scene } from './gfx.js';

import { addFx, addTracer, addBloodDecal, addPickup } from './entities.js';

import { addHeat, damageCar, damagePlayer } from './wanted.js';

import { notify } from './hud.js';

import { playerPos, playerSpeed, camYaw, addRecoil } from './player.js';

import { rayAABB, raySphere } from './physics.js';

import { scareArea, scarePed } from './ai.js';

import { missionOnGangKilled } from './missions.js';

import { getHeli, heliHit } from './heli.js';

var WEAPONS = {
  fist:   { name: 'Кулаки',            slot: 1, melee: true, dmg: 12, cd: 0.42 },
  pistol: { name: 'Пистолет',          slot: 2, dmg: 26, cd: 0.34, spread: 0.018, auto: false, price: 400,  ammoPrice: 60,  ammoPack: 24, range: 130 },
  smg:    { name: 'Пистолет-пулемёт',  slot: 3, dmg: 16, cd: 0.09, spread: 0.042, auto: true,  price: 1400, ammoPrice: 120, ammoPack: 60, range: 100 },
  rifle:  { name: 'Винтовка',          slot: 4, dmg: 40, cd: 0.16, spread: 0.022, auto: true,  price: 3600, ammoPrice: 200, ammoPack: 60, range: 170 },
};

var WEAPON_ORDER = ['fist', 'pistol', 'smg', 'rifle'];

function tryFirePlayer(dt) {
  const w = WEAPONS[G.curWeapon];
  const wpn = G.weapons[G.curWeapon];
  G.player.shootCd -= dt;
  if (!INPUT.lmb) return;
  if (w.melee) {
    if (G.player.swingT <= 0) {
      G.player.swingT = 0.38;
      AU.punch();
      doMeleeHit();
    }
    return;
  }
  if (!wpn || wpn.ammo <= 0) { if (INPUT.lmb && G.player.shootCd <= 0) { AU.ui(); notify('Нет патронов! Купи в Оружейке', 'bad'); G.player.shootCd = 0.4; } return; }
  if (!w.auto && G.player.shootCd > 0) return;
  if (G.player.shootCd > 0) return;
  G.player.shootCd = w.cd;
  wpn.ammo--;
  const origin = new THREE.Vector3();
  const pp = playerPos();
  origin.set(pp.x, 1.4, pp.z);
  if (G.inCar) {
    const side = new THREE.Vector3(Math.cos(G.inCar.yaw), 0, -Math.sin(G.inCar.yaw));
    origin.add(side.multiplyScalar(1.4)).add(new THREE.Vector3(Math.sin(G.inCar.yaw), 0, Math.cos(G.inCar.yaw)).multiplyScalar(0.5));
    origin.y = 1.3;
  } else {
    origin.add(new THREE.Vector3(Math.sin(G.player.yaw), 0, Math.cos(G.player.yaw)).multiplyScalar(0.5));
  }
  // направление — камера
  camera.getWorldDirection(tmpV);
  const dir = tmpV.clone();
  // автодоводка по врагам
  const target = aimAssist(origin, dir);
  if (target) {
    const tp = target.mesh.position;
    dir.set(tp.x - origin.x, (tp.y + 1.1) - origin.y, tp.z - origin.z).normalize();
  } else {
    const sp = w.spread + (playerSpeed() > 1 ? 0.02 : 0);
    dir.x += (Math.random() - 0.5) * sp * 2; dir.y += (Math.random() - 0.5) * sp; dir.z += (Math.random() - 0.5) * sp * 2;
    dir.normalize();
  }
  AU.gun(G.curWeapon);
  addFx('muzzle', origin.x + dir.x, origin.y + dir.y, origin.z + dir.z, 0.35, 0.05);
  flashLight.position.copy(origin); flashLight.intensity = 2.2;
  addHeat(0.015, pp.x, pp.z);
  fireBullet(origin, dir, w.dmg, 'player');
  camPitch = clamp(camPitch + 0.01, 0.02, 1.25);
}

function doMeleeHit() {
  const pp = playerPos();
  const list = [];
  for (const h of G.peds) list.push(h);
  for (const h of G.cops) list.push(h);
  for (const h of G.enemies) list.push(h);
  let hitAny = false;
  for (const h of list) {
    if (h.dead) continue;
    const hp = h.mesh.position;
    const d = dist2d(hp.x, hp.z, pp.x, pp.z);
    if (d < 1.9) {
      const ang = angDiff(yawFromDir(hp.x - pp.x, hp.z - pp.z), G.inCar ? G.inCar.yaw : camYaw);
      if (Math.abs(ang) < 1) {
        damageHuman(h, WEAPONS.fist.dmg, true);
        addFx('blood', hp.x, 1.2, hp.z, 0.3, 0.3);
        if (h.type === 'ped') { scarePed(h, pp.x, pp.z); addHeat(0.1, pp.x, pp.z); }
        else addHeat(0.25, pp.x, pp.z);
        hitAny = true;
        break;
      }
    }
  }
  if (!hitAny) for (const p of G.peds) if (!p.dead && dist2d(p.mesh.position.x, p.mesh.position.z, pp.x, pp.z) < 8) scarePed(p, pp.x, pp.z);
}

function aimAssist(origin, dir) {
  let best = null, bestDot = 0.965;
  const scan = (list) => {
    for (const h of list) {
      if (h.dead) continue;
      const hp = h.mesh.position;
      const to = new THREE.Vector3(hp.x - origin.x, hp.y + 1.0 - origin.y, hp.z - origin.z);
      const d = to.length();
      if (d > 90) continue;
      to.normalize();
      const dot = to.dot(dir);
      if (dot > bestDot) { bestDot = dot; best = h; }
    }
  };
  scan(G.cops); scan(G.enemies);
  const H = getHeli();
  if (H && H.crashT <= 0) {
    const hp = H.mesh.position;
    const to = new THREE.Vector3(hp.x - origin.x, hp.y + 0.6 - origin.y, hp.z - origin.z);
    const d = to.length();
    if (d < 120) { to.normalize(); const dot = to.dot(dir); if (dot > bestDot) { bestDot = dot; best = H; } }
  }
  return best;
}

function fireBullet(origin, dir, dmg, shooter) {
  const byPlayer = shooter === 'player';
  const range = 140;
  let tHit = range, hitKind = null, hitObj = null;
  for (const box of G.colliders) {
    const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, box, tHit);
    if (t !== null && t < tHit) { tHit = t; hitKind = 'wall'; }
  }
  const scanCars = (list) => {
    for (const c of list) {
      if (byPlayer && c === G.inCar) continue;
      if (shooter !== 'player' && c === shooter.carRef) continue;
      const cp = c.mesh.position;
      const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, cp.x, cp.y + 0.7, cp.z, 2.2);
      if (t !== null && t < tHit) { tHit = t; hitKind = 'car'; hitObj = c; }
    }
  };
  scanCars(G.cars);
  const scanHum = (list) => {
    for (const h of list) {
      if (h.dead || h === shooter) continue;
      const hp = h.mesh.position;
      const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hp.x, hp.y + 0.95, hp.z, 0.55);
      if (t !== null && t < tHit) { tHit = t; hitKind = 'human'; hitObj = h; }
    }
  };
  scanHum(G.peds); scanHum(G.cops); scanHum(G.enemies);
  // вертолёт — крупная цель в небе, только пули игрока
  const H = getHeli();
  if (byPlayer && H && H.crashT <= 0) {
    const hp = H.mesh.position;
    const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hp.x, hp.y + 0.6, hp.z, 3.1);
    if (t !== null && t < tHit) { tHit = t; hitKind = 'heli'; }
  }
  if (!byPlayer && !G.player.dead) {
    const pp = G.player.mesh.position;
    const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, pp.x, pp.y + 0.95, pp.z, 0.55);
    if (t !== null && t < tHit) { tHit = t; hitKind = 'player'; }
  }
  const hx = origin.x + dir.x * tHit, hy = origin.y + dir.y * tHit, hz = origin.z + dir.z * tHit;
  addTracer(origin, new THREE.Vector3(hx, hy, hz));
  if (hitKind === 'human') {
    addFx('blood', hx, hy, hz, 0.35, 0.35);
    damageHuman(hitObj, dmg, byPlayer);
    if (byPlayer) {
      if (hitObj.type === 'ped') addHeat(0.14, hx, hz);
      else if (hitObj.type === 'cop' || hitObj.type === 'swat') addHeat(0.2, hx, hz);
    }
  } else if (hitKind === 'car') {
    addFx('spark', hx, hy, hz, 0.25, 0.2);
    damageCar(hitObj, dmg * 0.55, byPlayer);
    if (byPlayer) addHeat(0.01, hx, hz);
  } else if (hitKind === 'player') {
    damagePlayer(dmg, 'cop');
    addFx('blood', hx, hy, hz, 0.3, 0.3);
  } else if (hitKind === 'heli') {
    heliHit(dmg * 1.3, hx, hy, hz);
  } else if (hitKind === 'wall') {
    addFx('spark', hx, hy, hz, 0.2, 0.15);
  }
}

function damageHuman(h, dmg, byPlayer) {
  if (h.dead) return;
  h.hp -= dmg;
  if (h.type === 'ped' && !byPlayer) return;
  if (h.type === 'ped') scarePed(h, playerPos().x, playerPos().z);
  if ((h.type === 'cop' || h.type === 'swat') && !h.aggroShot) h.aggroShot = true;
  if (h.type === 'gang') h.aggro = true;
  if (h.hp <= 0) killHuman(h, byPlayer);
}

function killHuman(h, byPlayer) {
  if (h.dead) return;
  h.dead = true; h.deadT = 0; h.state = 'dead';
  addBloodDecal(h.mesh.position.x, h.mesh.position.z);
  const pp = playerPos();
  if (h.type === 'ped') {
    if (byPlayer) { G.stats.kills++; addHeat(0.7, pp.x, pp.z); }
    if (Math.random() < 0.55) addPickup('cash', h.mesh.position.x + rand(-1, 1), h.mesh.position.z + rand(-1, 1), randi(10, 80));
  } else if (h.type === 'cop' || h.type === 'swat') {
    if (byPlayer) { G.stats.copKills++; addHeat(1.1, pp.x, pp.z); }
    addPickup('ammo', h.mesh.position.x, h.mesh.position.z, 12);
    if (Math.random() < 0.6) addPickup('cash', h.mesh.position.x + rand(-1, 1), h.mesh.position.z + rand(-1, 1), randi(20, 60));
  } else if (h.type === 'gang') {
    if (byPlayer) { addHeat(0.25, pp.x, pp.z); missionOnGangKilled(h); }
    if (Math.random() < 0.7) addPickup('cash', h.mesh.position.x + rand(-1, 1), h.mesh.position.z + rand(-1, 1), randi(40, 120));
  }
  scareArea(h.mesh.position.x, h.mesh.position.z, 26);
}

function removeHuman(list, h) {
  scene.remove(h.mesh);
  const i = list.indexOf(h);
  if (i >= 0) list.splice(i, 1);
}

function removeCar(car) {
  scene.remove(car.mesh);
  const i = G.cars.indexOf(car);
  if (i >= 0) G.cars.splice(i, 1);
  if (G.inCar === car) { G.inCar = null; AU.engineSet(false, 0); }
}

export { WEAPONS, WEAPON_ORDER, tryFirePlayer, doMeleeHit, fireBullet, damageHuman, killHuman, removeHuman, removeCar };
