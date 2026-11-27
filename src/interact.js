/* Взаимодействие (E): вход/выход из машины, подсказки */

import { G, dist2d } from './state.js';

import { playerPos } from './player.js';

import { pointInColliders } from './city.js';

import { addHeat } from './wanted.js';

import { notify } from './hud.js';

import { AU } from './audio.js';

import { scareArea } from './ai.js';

import { CAR_SPECS } from './entities.js';

import { chopCheck, startCourier, startChop } from './jobs.js';

import { openGunShop, openFoodShop, openHosp, openSpray } from './shops.js';

import { startRobbery } from './shops.js';

import { talkGiver } from './missions.js';

function updatePrompt() {
  let pr = null, act = null;
  const pp = playerPos();
  // идёт ограбление — показываем прогресс
  if (G.rob) {
    const pct = Math.round((1 - G.rob.t / G.rob.t0) * 100);
    pr = '<b>ГРАБИМ КАССУ: ' + pct + '%</b> — не отходи, или сорвёшь!';
    G.curInteract = null;
    const el = document.getElementById('prompt');
    if (pr) { el.innerHTML = pr; el.style.display = 'block'; } else el.style.display = 'none';
    return;
  }
  if (G.inCar) {
    // спрей доступен прямо из машины
    let sprayed = false;
    for (const mk of G.markers) {
      if (mk.poi === 'spray' && dist2d(pp.x, pp.z, mk.x, mk.z) < mk.r + 1.2 && Math.abs(G.inCar.speed) < 2) {
        pr = '<b>E</b> — перекрасить и починить машину'; act = openSpray; sprayed = true; break;
      }
    }
    if (!sprayed) {
      pr = '<b>E</b> — выйти из машины';
      act = tryEnterExitCar;
      const car = G.inCar;
      if (car.type === 'taxi' && !G.job.taxi) { pr = '<b>E</b> — выйти · <b>T</b> — начать смену таксиста'; }
      else if (car.type === 'taxi' && G.job.taxi) { pr = '<b>E</b> — выйти · <b>T</b> — закончить смену'; }
    }
  } else {
    let best = null, bd = 1e9;
    for (const mk of G.markers) {
      const d = dist2d(pp.x, pp.z, mk.x, mk.z);
      if (d < mk.r + 0.8 && d < bd) { bd = d; best = mk; }
    }
    if (best) {
      const kind = best.poi;
      if (kind === 'giver') { pr = '<b>E</b> — поговорить с Вовой'; act = talkGiver; }
      else if (kind === 'gun') { pr = '<b>E</b> — Оружейка «Барс»'; act = openGunShop; }
      else if (kind === 'food') { pr = '<b>E</b> — БургерМэтт'; act = openFoodShop; }
      else if (kind === 'hosp') { pr = '<b>E</b> — Горбольница: лечение'; act = openHosp; }
      else if (kind === 'spray') {
        if (G.inCar) { pr = '<b>E</b> — перекрасить и починить машину'; act = openSpray; }
        else pr = 'АвтоСпрей: приезжай на машине';
      }
      else if (kind === 'taxi') { pr = 'Сядь в жёлтое такси и нажми <b>T</b> — смена таксиста'; }
      else if (kind === 'pizza') { pr = '<b>E</b> — подработка курьером'; act = startCourier; }
      else if (kind === 'chop') { pr = '<b>E</b> — Гараж-Скупка: угнать машину на заказ'; act = startChop; }
      else if (kind === 'market') {
        pr = '<b>E</b> — ограбить «Продукты 24» (будет ★★★!)';
        act = () => startRobbery(best);
      }
    } else {
      let car = null, cd = 3.5;
      for (const c of G.cars) {
        if (c.blown) continue;
        const d = dist2d(pp.x, pp.z, c.mesh.position.x, c.mesh.position.z);
        if (d < cd) { cd = d; car = c; }
      }
      if (car) { pr = '<b>E</b> — сесть в машину'; act = () => enterCar(car); }
    }
  }
  G.curInteract = act;
  const el = document.getElementById('prompt');
  if (pr) { el.innerHTML = pr; el.style.display = 'block'; } else el.style.display = 'none';
}

function doInteract() { if (G.mode === 'play' && G.curInteract) G.curInteract(); }

function enterCar(car) {
  if (G.inCar || car.blown) return;
  if (car.ai === 'traffic') { addHeat(0.3, car.mesh.position.x, car.mesh.position.z); notify('Ты угнал машину!', ''); scareArea(car.mesh.position.x, car.mesh.position.z, 18); G.stats.jacked++; }
  else if (car.ai === 'police') { addHeat(0.9, car.mesh.position.x, car.mesh.position.z); notify('Ты угнал ПОЛИЦЕЙСКУЮ машину!', 'bad'); G.stats.jacked++; }
  car.ai = null; car.driver = 'player'; car.droppedCops = false;
  G.inCar = car;
  G.player.mesh.position.set(car.mesh.position.x, -100, car.mesh.position.z);
  AU.engineStart(); AU.blip();
}

function tryEnterExitCar() {
  if (G.inCar) {
    const car = G.inCar;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const spots = [[-fz, fx], [fz, -fx], [fx, fz], [-fx, -fz]];
    let px = null, pz = null;
    for (const s of spots) {
      const x = car.mesh.position.x + s[0] * 2.4, z = car.mesh.position.z + s[1] * 2.4;
      if (!pointInColliders(x, z, 0.5)) { px = x; pz = z; break; }
    }
    if (px === null) { px = car.mesh.position.x + fx * 3.4; pz = car.mesh.position.z + fz * 3.4; }
    G.player.mesh.position.set(px, 0, pz);
    G.player.vy = 0;
    car.driver = null; car.ai = 'parked';
    G.inCar = null;
    AU.engineSet(false, 0);
  } else {
    let car = null, cd = 3.5;
    const pp = playerPos();
    for (const c of G.cars) {
      if (c.blown) continue;
      const d = dist2d(pp.x, pp.z, c.mesh.position.x, c.mesh.position.z);
      if (d < cd) { cd = d; car = c; }
    }
    if (car) enterCar(car);
  }
}

export { updatePrompt, doInteract, enterCar, tryEnterExitCar };
