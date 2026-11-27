/* Магазины: оружейка, фастфуд, больница, автоспрей + ограбления */

import { AU } from './audio.js';

import { G, fmtMoney, dist2d, randi } from './state.js';

import { showModal, closeModal } from './ui.js';

import { notify, refreshWeaponRow } from './hud.js';

import { clearWanted, addHeat } from './wanted.js';

import { scareArea } from './ai.js';

import { playerPos } from './player.js';

import { saveGame } from './save.js';

function shopLine(name, price, action, disabled, note) {
  return { name, price, action, disabled, note };
}

function openGunShop() {
  AU.ui();
  const has = (w) => G.weapons[w] && G.weapons[w].owned;
  const items = [];
  if (!has('pistol')) items.push(shopLine('Пистолет «МTurn» (24 патр.)', 400, () => { G.weapons.pistol = { owned: true, ammo: 24 }; }));
  if (!has('smg')) items.push(shopLine('ПП «Оса-9» (60 патр.)', 1400, () => { G.weapons.smg = { owned: true, ammo: 60 }; }));
  if (!has('rifle')) items.push(shopLine('Винтовка «Хищник» (60 патр.)', 3600, () => { G.weapons.rifle = { owned: true, ammo: 60 }; }));
  if (has('pistol')) items.push(shopLine('Патроны к пистолету ×24', 60, () => { G.weapons.pistol.ammo += 24; }));
  if (has('smg')) items.push(shopLine('Патроны к ПП ×60', 120, () => { G.weapons.smg.ammo += 60; }));
  if (has('rifle')) items.push(shopLine('Патроны к винтовке ×60', 200, () => { G.weapons.rifle.ammo += 60; }));
  items.push(shopLine('Бронежилет (100)', 500, () => { G.armor = 100; }, G.armor >= 100));
  let html = '';
  for (const it of items) {
    const can = G.money >= it.price && !it.disabled;
    html += `<div class="shopItem"><span class="nm">${it.name}</span><span class="pr">${fmtMoney(it.price)}</span><button data-i="${items.indexOf(it)}" ${can ? '' : 'disabled'}>Купить</button></div>`;
  }
  showModal('Оружейка «Барс»', html + '<div style="margin-top:8px;color:#8a95a3">Наличные: ' + fmtMoney(G.money) + '</div>', [{ label: 'Уйти', cls: 'bye', fn: closeModal }], (idx) => {
    const it = items[idx];
    if (!it || G.money < it.price || it.disabled) return;
    G.money -= it.price;
    it.action();
    AU.cash();
    notify('Куплено: ' + it.name, 'money');
    refreshWeaponRow();
    saveGame();
    openGunShop();
  });
}

function openFoodShop() {
  AU.ui();
  const items = [
    shopLine('Бургер (+40 HP)', 25, () => { G.hp = Math.min(100, G.hp + 40); }),
    shopLine('Комбо-обед (полное HP)', 60, () => { G.hp = 100; }, G.hp >= 100),
  ];
  let html = '';
  for (const it of items) {
    const can = G.money >= it.price && !it.disabled;
    html += `<div class="shopItem"><span class="nm">${it.name}</span><span class="pr">${fmtMoney(it.price)}</span><button data-i="${items.indexOf(it)}" ${can ? '' : 'disabled'}>Купить</button></div>`;
  }
  showModal('БургерМэтт', html, [{ label: 'Уйти', cls: 'bye', fn: closeModal }], (idx) => {
    const it = items[idx];
    if (!it || G.money < it.price || it.disabled) return;
    G.money -= it.price; it.action(); AU.cash();
    notify('Вкусно! HP: ' + Math.round(G.hp), 'money');
    saveGame(); openFoodShop();
  });
}

function openHosp() {
  AU.ui();
  if (G.hp >= 100) { showModal('Горбольница', 'Ты абсолютно здоров. Чего разболтался?', [{ label: 'Уйти', cls: 'bye', fn: closeModal }]); return; }
  showModal('Горбольница', 'Полное лечение: <b>$80</b>. У тебя ' + Math.round(G.hp) + ' HP.',
    [{ label: fmtMoney(80) + ' — вылечить', fn: () => { if (G.money >= 80) { G.money -= 80; G.hp = 100; AU.cash(); notify('Здоров как бык!', 'money'); saveGame(); } closeModal(); } },
     { label: 'Уйти', cls: 'bye', fn: closeModal }]);
}

function openSpray() {
  const car = G.inCar;
  if (!car) return;
  if (car.blown) { notify('Это уже не машина, а гроб...', 'bad'); return; }
  const cost = 200 + G.stars * 300;
  const need = G.stars > 0 || car.hp < car.maxHp;
  if (!need) { notify('Машина и так в идеале', ''); return; }
  showModal('АвтоСпрей', (G.stars > 0 ? 'Смываем розыск и красим машину заново. ' : 'Полный ремонт и покраска. ') + 'Цена: <b>' + fmtMoney(cost) + '</b>',
    [{ label: fmtMoney(cost) + ' — вперёд', fn: () => {
        if (G.money >= cost) {
          G.money -= cost; clearWanted(); car.hp = car.maxHp;
          AU.cash(); notify('Машина как новая, полиция ослепла!', 'gold'); saveGame();
        } else notify('Не хватает денег!', 'bad');
        closeModal();
      } },
     { label: 'Уйти', cls: 'bye', fn: closeModal }]);
}

function startRobbery(mk) {
  if (G.rob) return;
  if (G.t < mk.robCd) { notify('Продукты 24 закрыты после проверки — приходи позже', 'bad'); return; }
  const pp = playerPos();
  G.rob = { mk, x: pp.x, z: pp.z, t: 3.2, t0: 3.2 };
  AU.alarm();
  scareArea(pp.x, pp.z, 30);
  notify('ГРАБИМ КАССУ! Держись рядом, не дай сорвать', 'bad');
}

function robberyUpdate(dt) {
  const rob = G.rob;
  if (!rob) return;
  const pp = playerPos();
  if (dist2d(pp.x, pp.z, rob.x, rob.z) > 7.5) {
    G.rob = null;
    notify('Ограбление сорвано — кассу уже не открыть', 'bad');
    return;
  }
  rob.t -= dt;
  if (rob.t <= 0) {
    const loot = randi(240, 620) + G.stars * 40;
    G.money += loot;
    addHeat(3.05, rob.x, rob.z);
    AU.cash();
    notify('В кармане ' + fmtMoney(loot) + '! Сработала тревога — уходи от погони!', 'gold');
    rob.mk.robCd = G.t + 120;
    G.rob = null;
    G.stats.robberies = (G.stats.robberies || 0) + 1;
    saveGame();
  }
}

export { openGunShop, openFoodShop, openHosp, openSpray, startRobbery, robberyUpdate };
