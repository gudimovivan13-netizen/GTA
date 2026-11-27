/* Подработки (такси, курьер, скупка) и пикапы */

import { G, CFG, rand, randi, clamp, dist2d, pick, fmtMoney, mulberry32 } from './state.js';

import { notify } from './hud.js';

import { AU } from './audio.js';

import { sidewalkPoint, roadPoint, sidewalkPointFromRng } from './city.js';

import { playerPos } from './player.js';

import { CAR_SPECS, spawnParkedCar, addPickup } from './entities.js';

import { removeCar } from './combat.js';

import { tryEnterExitCar } from './interact.js';

import { saveGame } from './save.js';

function taxiToggle() {
  if (G.mode !== 'play') return;
  if (!G.inCar || G.inCar.type !== 'taxi') { notify('Смена таксиста: сядь в жёлтое такси и нажми T', ''); return; }
  if (G.job.taxi) {
    const j = G.job.taxi;
    notify('Смена окончена. Перевезено пассажиров: ' + j.done + ', заработано: ' + fmtMoney(j.earned), 'gold');
    G.job.taxi = null;
    return;
  }
  G.job.taxi = { phase: 'pickup', done: 0, earned: 0 };
  newTaxiClient();
  notify('Смена началась! Вези по жёлтой метке', 'gold');
}

function newTaxiClient() {
  const j = G.job.taxi;
  const pp = playerPos();
  const p = sidewalkPoint(pp.x, pp.z, 120, 260);
  j.x = p.x; j.z = p.z; j.phase = 'pickup';
}

function taxiUpdate(dt) {
  const j = G.job.taxi;
  if (!j || !G.inCar || G.inCar.type !== 'taxi') return;
  const car = G.inCar;
  const d = dist2d(car.mesh.position.x, car.mesh.position.z, j.x, j.z);
  if (j.phase === 'pickup' && d < 6 && Math.abs(car.speed) < 1.5) {
    const dest = sidewalkPoint(j.x, j.z, 180, 380);
    j.dist0 = dist2d(j.x, j.z, dest.x, dest.z);
    j.x = dest.x; j.z = dest.z; j.phase = 'ride';
    AU.blip();
    notify('Пассажир сел! Вези по метке', 'gold');
  } else if (j.phase === 'ride' && d < 6 && Math.abs(car.speed) < 1.5) {
    const fare = Math.round(30 + j.dist0 * 0.22);
    G.money += fare; j.earned += fare; j.done++;
    G.stats.fares++;
    AU.cash();
    notify('+' + fmtMoney(fare) + ' — поездка ' + j.done, 'money');
    newTaxiClient();
    saveGame();
  }
}

function startCourier() {
  if (G.job.courier) { notify('Ты уже на смене! Метки на радаре', ''); return; }
  const pp = playerPos();
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const p = sidewalkPoint(pp.x, pp.z, 90 + i * 40, 200 + i * 60);
    pts.push(p);
  }
  G.job.courier = { pts, idx: 0, t: 240, total: 0 };
  AU.blip();
  notify('Курьер: 5 доставок за 4 минуты! +$120 за каждую', 'gold');
}

function courierUpdate(dt) {
  const j = G.job.courier;
  if (!j) return;
  j.t -= dt;
  if (j.t <= 0) { G.job.courier = null; notify('Смена курьера провалена — время вышло!', 'bad'); return; }
  const pp = playerPos();
  const p = j.pts[j.idx];
  if (dist2d(pp.x, pp.z, p.x, p.z) < 3.5) {
    G.money += 120; j.total += 120; j.idx++;
    AU.cash();
    notify('+' + fmtMoney(120) + ' (' + j.idx + '/5)', 'money');
    if (j.idx >= 5) {
      G.money += 300; j.total += 300;
      G.stats.deliveries++;
      notify('Смена закрыта! Итого ' + fmtMoney(j.total) + ' (+$300 бонус)', 'gold');
      G.job.courier = null;
      saveGame();
    }
  }
}

var CHOP_PRICES = { sedan: 500, taxi: 600, truck: 800, police: 900, sports: 1200 };

function startChop() {
  if (G.job.chop) { notify('Заказ уже в работе! Машина помечена на радаре', ''); return; }
  const type = pick(['sedan', 'sedan', 'taxi', 'truck', 'police', 'sports']);
  const pp = playerPos();
  const rp = roadPoint(pp.x, pp.z, 100, 240);
  const car = spawnParkedCar(type, rp.x, rp.z, rand(0, Math.PI * 2));
  car.isMissionCar = true;
  G.job.chop = { car, base: CHOP_PRICES[type], type };
  AU.blip();
  notify('Заказ: угнать ' + CAR_SPECS[type].name + ' и привезти в гараж. Синяя метка!', 'gold');
}

function chopCheck() {
  const j = G.job.chop;
  if (!j) return;
  const car = G.inCar;
  if (car !== j.car) return;
  if (dist2d(car.mesh.position.x, car.mesh.position.z, G.pois.chop.x, G.pois.chop.z) < 7 && Math.abs(car.speed) < 1.5) {
    const cond = clamp(car.hp / car.maxHp, 0.3, 1);
    const pay = Math.round(j.base * cond);
    tryEnterExitCar();
    removeCar(j.car);
    G.money += pay;
    AU.cash();
    notify('Скупка приняла машину: +' + fmtMoney(pay), 'money');
    G.job.chop = null;
    saveGame();
  }
}

function pickupUpdate(dt) {
  const pp = playerPos();
  for (const pk of G.pickups) {
    if (pk.taken) {
      if (pk.respawnT > 0) { pk.respawnT -= dt; if (pk.respawnT <= 0 && pk.oneTime !== true) { pk.taken = false; pk.mesh.visible = true; } }
      continue;
    }
    pk.mesh.rotation.y += dt * 2.4;
    pk.mesh.position.y = pk.baseY + Math.sin(G.t * 3 + pk.baseY) * 0.12;
    const d = dist2d(pp.x, pp.z, pk.mesh.position.x, pk.mesh.position.z);
    if (d > 1.6) continue;
    if (pk.kind === 'cash') {
      G.money += pk.val; AU.cash(); notify('+' + fmtMoney(pk.val), 'money'); pk.taken = true; pk.oneTime = true; pk.mesh.visible = false;
    } else if (pk.kind === 'package') {
      G.packagesGot++;
      G.money += 150; AU.cash();
      notify('Скрытый пакет ' + G.packagesGot + '/' + CFG.PACKAGES + '! +$150', 'gold');
      if (G.packagesGot >= CFG.PACKAGES) { G.money += 1000; notify('ВСЕ ПАКЕТЫ НАЙДЕНЫ! Бонус +$1000!', 'gold'); }
      pk.taken = true; pk.oneTime = true; pk.mesh.visible = false; saveGame();
    } else if (pk.kind === 'health') {
      if (G.hp >= 100) continue;
      G.hp = Math.min(100, G.hp + 50); AU.blip(); notify('+50 HP', 'money'); pk.taken = true; pk.respawnT = 45; pk.mesh.visible = false;
    } else if (pk.kind === 'armor') {
      if (G.armor >= 100) continue;
      G.armor = 100; AU.blip(); notify('Броня 100', 'money'); pk.taken = true; pk.respawnT = 45; pk.mesh.visible = false;
    } else if (pk.kind === 'ammo') {
      if (G.weapons.pistol && G.weapons.pistol.owned) G.weapons.pistol.ammo += 12;
      if (G.weapons.smg && G.weapons.smg.owned) G.weapons.smg.ammo += 24;
      AU.blip(); notify('Патроны подобраны', 'money'); pk.taken = true; pk.respawnT = 40; pk.mesh.visible = false;
    }
  }
}

function initWorldPickups() {
  const rng = mulberry32(4242);
  for (let i = 0; i < 8; i++) { const p = sidewalkPointFromRng(rng); addPickup('health', p.x, p.z, 0); }
  for (let i = 0; i < 5; i++) { const p = sidewalkPointFromRng(rng); addPickup('armor', p.x, p.z, 0); }
  for (let i = 0; i < 6; i++) { const p = sidewalkPointFromRng(rng); addPickup('ammo', p.x, p.z, 0); }
}

export { taxiToggle, taxiUpdate, courierUpdate, startCourier, startChop, chopCheck, pickupUpdate, initWorldPickups };
