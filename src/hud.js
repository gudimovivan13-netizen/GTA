/* HUD: деньги, звёзды, полосы, цель, уведомления */

import { G, fmtMoney, fmtTime, clamp, lerp } from './state.js';

import { getZoneName } from './city.js';

import { playerPos } from './player.js';

import { WEAPONS, WEAPON_ORDER } from './combat.js';

import { updatePrompt } from './interact.js';

import { CAR_SPECS } from './entities.js';

import { $ } from './ui.js';

var dmgFlashV = 0;

var HUD = {};

function cacheHud() {
  HUD.money = $('money'); HUD.starsRow = $('starsRow');
  HUD.starEls = [...document.querySelectorAll('#starsRow .st')];
  HUD.weaponsRow = $('weaponsRow');
  HUD.objPanel = $('objPanel'); HUD.objTitle = $('objTitle'); HUD.objText = $('objText'); HUD.objTimer = $('objTimer');
  HUD.hpInner = document.querySelector('#hpBar .barInner');
  HUD.arInner = document.querySelector('#arBar .barInner');
  HUD.radar = $('radar'); HUD.radarBox = $('radarBox'); HUD.speedBox = $('speedBox');
  HUD.crosshair = $('crosshair'); HUD.dmgFlash = $('dmgFlash'); HUD.zoneName = $('zoneName');
}

function refreshWeaponRow() {
  let html = '';
  for (const w of WEAPON_ORDER) {
    const st = G.weapons[w];
    if (!st) continue;
    const owned = st.owned;
    const cur = G.curWeapon === w;
    const ammo = w === 'fist' ? '∞' : owned ? st.ammo : '—';
    html += `<div class="wslot ${owned ? 'owned' : ''} ${cur ? 'cur' : ''}">${WEAPONS[w].slot}·${WEAPONS[w].name} ${ammo}</div>`;
  }
  HUD.weaponsRow.innerHTML = html;
}

function notify(text, cls) {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + (cls || '');
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 5) box.removeChild(box.firstChild);
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 420); }, 3600);
}

function updateHud(dt) {
  G.moneyShown = Math.abs(G.money - G.moneyShown) < 1 ? G.money : lerp(G.moneyShown, G.money, Math.min(1, dt * 5));
  HUD.money.textContent = fmtMoney(G.moneyShown);
  HUD.money.style.color = G.money >= G.moneyShown ? '#8ee06a' : '#ff7a6a';
  for (let i = 0; i < 5; i++) HUD.starEls[i].className = 'st' + (i < G.stars ? ' on' : '');
  HUD.starsRow.className = G.stars > 0 ? 'hot' : '';
  HUD.hpInner.style.width = clamp(G.hp, 0, 100) + '%';
  HUD.arInner.style.width = clamp(G.armor, 0, 100) + '%';
  // цель
  const ms = G.activeMission;
  if (ms) {
    HUD.objPanel.style.display = 'block';
    HUD.objTitle.textContent = 'МИССИЯ ' + (ms.idx + 1) + ': ' + ms.def.title;
    HUD.objText.innerHTML = ms.curText || '';
    if (ms.timerOn) { HUD.objTimer.style.display = 'block'; HUD.objTimer.textContent = '⏱ ' + fmtTime(ms.timer); }
    else HUD.objTimer.style.display = 'none';
  } else if (G.job.taxi) {
    const j = G.job.taxi;
    HUD.objPanel.style.display = 'block';
    HUD.objTitle.textContent = 'ТАКСИ — смена (' + j.done + ' поездок, ' + fmtMoney(j.earned) + ')';
    HUD.objText.innerHTML = j.phase === 'pickup' ? 'Забери пассажира (жёлтая метка)' : 'Отвези пассажира (жёлтая метка)';
    HUD.objTimer.style.display = 'none';
  } else if (G.job.courier) {
    const j = G.job.courier;
    HUD.objPanel.style.display = 'block';
    HUD.objTitle.textContent = 'КУРЬЕР (' + j.idx + '/5, ' + fmtMoney(j.total) + ')';
    HUD.objText.innerHTML = 'Доставь заказ по метке';
    HUD.objTimer.style.display = 'block';
    HUD.objTimer.textContent = '⏱ ' + fmtTime(j.t);
  } else if (G.job.chop) {
    HUD.objPanel.style.display = 'block';
    HUD.objTitle.textContent = 'СКУПКА: заказ';
    HUD.objText.innerHTML = 'Угони <b>' + CAR_SPECS[G.job.chop.type].name + '</b> (синяя метка) и привези в гараж';
    HUD.objTimer.style.display = 'none';
  } else {
    HUD.objPanel.style.display = 'none';
  }
  // скорость
  if (G.inCar) { HUD.speedBox.style.display = 'block'; HUD.speedBox.textContent = Math.round(Math.abs(G.inCar.speed) * 3.6) + ' км/ч'; }
  else HUD.speedBox.style.display = 'none';
  // прицел
  const armed = G.curWeapon !== 'fist';
  HUD.crosshair.style.display = (G.mode === 'play' && armed && !G.modalOpen) ? 'block' : 'none';
  // флэш урона
  dmgFlashV = Math.max(0, dmgFlashV - dt * 1.8);
  HUD.dmgFlash.style.opacity = dmgFlashV;
  // зона
  const pp = playerPos();
  const zone = getZoneName(pp.x, pp.z);
  if (zone !== HUD.lastZone) { HUD.lastZone = zone; HUD.zoneName.textContent = zone; HUD.zoneName.style.opacity = 1; setTimeout(() => { HUD.zoneName.style.opacity = 0.75; }, 1500); }
  updatePrompt();
}

function addDmgFlash(v) { dmgFlashV = Math.min(1, dmgFlashV + v); }

export { HUD, cacheHud, refreshWeaponRow, notify, updateHud, addDmgFlash };
