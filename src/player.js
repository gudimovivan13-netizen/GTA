/* Игрок: шаг, руль, камера, выбор оружия */

import * as THREE from 'three';

import { G, clamp, lerp, dist2d, angDiff, yawFromDir, rand } from './state.js';

import { INPUT, keyDown, consumeMouse } from './input.js';

import { AU } from './audio.js';

import { WEAPONS, WEAPON_ORDER, tryFirePlayer } from './combat.js';

import { camera, scene, tmpV, matOf, GEO } from './gfx.js';

import { makeHuman } from './entities.js';

import { resolveHuman, stepCarPhysics, shake } from './physics.js';

import { animateHuman } from './ai.js';

import { chopCheck } from './jobs.js';

import { refreshWeaponRow } from './hud.js';

var camYaw = 0, camPitch = 0.22, camDist = 5.2;

function makePlayer() {
  const mesh = makeHuman({ shirt: 0x23262b, pants: 0x2e3a4a, skin: 0xc8a070 });
  scene.add(mesh);
  const gun = new THREE.Mesh(GEO.box, matOf(0x1a1c20));
  gun.scale.set(0.07, 0.14, 0.34);
  gun.position.set(0, -0.7, 0.14);
  gun.visible = false;
  mesh.userData.parts.rArm.add(gun);
  G.player = { mesh, parts: mesh.userData.parts, gun, yaw: 0, vy: 0, swingT: 0, shootCd: 0, walkPhase: 0, lastX: 0, lastZ: 0, velX: 0, velZ: 0 };
}

function playerPos() {
  if (G.inCar) return G.inCar.mesh.position;
  if (G.player) return G.player.mesh.position;
  return new THREE.Vector3();
}

function playerSpeed() { return Math.hypot(G.player.velX, G.player.velZ); }

function selectWeapon(idx) {
  const w = WEAPON_ORDER[idx];
  if (!w || !G.weapons[w] || !G.weapons[w].owned) return;
  G.curWeapon = w;
  G.player.gun.visible = w !== 'fist';
  AU.ui();
  refreshWeaponRow();
}

function cycleWeapon(d) {
  let i = WEAPON_ORDER.indexOf(G.curWeapon);
  for (let n = 0; n < 4; n++) {
    i = (i + d + 4) % 4;
    if (G.weapons[WEAPON_ORDER[i]] && G.weapons[WEAPON_ORDER[i]].owned) { selectWeapon(i); return; }
  }
}

function updateCamera(dt) {
  const m = consumeMouse();
  camYaw -= m.dx * 0.0026 * G.sens;
  camPitch = clamp(camPitch + m.dy * 0.0024 * G.sens, 0.03, 1.25);
  if (INPUT.wheel !== 0) { cycleWeapon(INPUT.wheel > 0 ? 1 : -1); INPUT.wheel = 0; }
  const pp = playerPos();
  const aiming = INPUT.rmb && !G.inCar;
  const wantDist = G.inCar ? 8.6 : aiming ? 3.1 : 5.2;
  camDist = lerp(camDist, wantDist, 1 - Math.exp(-dt * 9));
  const target = tmpV.set(pp.x, (G.inCar ? 1.3 : 1.55), pp.z);
  const cx = target.x - Math.sin(camYaw) * Math.cos(camPitch) * camDist;
  const cy = target.y + Math.sin(camPitch) * camDist + 0.4;
  const cz = target.z - Math.cos(camYaw) * Math.cos(camPitch) * camDist;
  camera.position.set(cx, Math.max(0.6, cy), cz);
  if (G.shake > 0) {
    camera.position.x += rand(-1, 1) * G.shake * 0.5;
    camera.position.y += rand(-1, 1) * G.shake * 0.5;
    camera.position.z += rand(-1, 1) * G.shake * 0.5;
    G.shake = Math.max(0, G.shake - dt * 2.4);
  }
  camera.lookAt(target);
}

function playerFootStep(dt) {
  const p = G.player;
  const m = G.mode === 'play' && !G.modalOpen;
  let mx = 0, mz = 0;
  if (m) {
    const f = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    if (keyDown('KeyW')) { mx += f.x; mz += f.z; }
    if (keyDown('KeyS')) { mx -= f.x; mz -= f.z; }
    if (keyDown('KeyD')) { mx += r.x; mz += r.z; }
    if (keyDown('KeyA')) { mx -= r.x; mz -= r.z; }
  }
  const len = Math.hypot(mx, mz);
  const aiming = INPUT.rmb;
  const spd = len > 0 ? (keyDown('ShiftLeft') || keyDown('ShiftRight') ? (aiming ? 4.4 : 6.5) : 3.1) : 0;
  if (len > 0) { mx /= len; mz /= len; }
  p.lastX = p.mesh.position.x; p.lastZ = p.mesh.position.z;
  const pos = p.mesh.position;
  if (spd > 0) {
    const res = resolveHuman(pos.x + mx * spd * dt, pos.z + mz * spd * dt, 0.42);
    pos.x = res[0]; pos.z = res[1];
    if (!aiming) p.yaw = lerp(p.yaw, p.yaw + angDiff(yawFromDir(mx, mz), p.yaw), 1 - Math.exp(-dt * 10));
  }
  if (aiming) p.yaw = lerp(p.yaw, p.yaw + angDiff(camYaw, p.yaw), 1 - Math.exp(-dt * 12));
  // прыжок/гравитация
  if (m && keyDown('Space') && p.vy === 0) p.vy = 6.4;
  if (p.vy !== 0 || pos.y > 0) {
    p.vy -= 18 * dt;
    pos.y = Math.max(0, pos.y + p.vy * dt);
    if (pos.y === 0) p.vy = 0;
  }
  // анимация
  p.walkPhase += spd * dt * 2.6;
  p.swingT = Math.max(0, p.swingT - dt);
  animateHuman(p, spd, dt);
  const parts = p.parts;
  if (aiming || G.curWeapon !== 'fist' && (INPUT.lmb || INPUT.rmb)) parts.rArm.rotation.x = -1.35;
  if (p.swingT > 0) parts.rArm.rotation.x = -2.4 * Math.sin((0.38 - p.swingT) / 0.38 * Math.PI);
  p.velX = (pos.x - p.lastX) / Math.max(dt, 0.001);
  p.velZ = (pos.z - p.lastZ) / Math.max(dt, 0.001);
  p.mesh.rotation.y = p.yaw;
  // стрельба
  if (m) tryFirePlayer(dt);
}

function playerCarStep(dt) {
  const car = G.inCar;
  if (!car) return;
  const m = G.mode === 'play' && !G.modalOpen;
  let throttle = 0, steer = 0;
  if (m) {
    if (keyDown('KeyW')) throttle += 1;
    if (keyDown('KeyS')) throttle -= 1;
    if (keyDown('KeyA')) steer += 1;
    if (keyDown('KeyD')) steer -= 1;
  }
  const hand = m && keyDown('Space');
  const wasSpeed = car.speed;
  stepCarPhysics(car, dt, throttle, steer, hand);
  AU.engineSet(true, car.speed);
  camYaw += angDiff(car.yaw, camYaw) * Math.min(1, dt * (Math.abs(car.speed) > 2 ? 1.3 : 0));
  // drive-by
  if (m && INPUT.lmb && (G.curWeapon === 'pistol' || G.curWeapon === 'smg')) tryFirePlayer(dt);
  G.player.mesh.position.set(car.mesh.position.x, -100, car.mesh.position.z);
  if (G.job.chop && car === G.job.chop.car) chopCheck();
}

function addRecoil() { camPitch = clamp(camPitch + 0.01, 0.02, 1.25); }

function setCam(yaw, pitch) { camYaw = yaw; camPitch = pitch !== undefined ? pitch : 0.22; }

export { camYaw, makePlayer, playerPos, playerSpeed, selectWeapon, cycleWeapon, updateCamera, playerFootStep, playerCarStep, addRecoil, setCam };
