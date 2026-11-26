/* Модалки, пауза, стартовые экраны, справка */

import { G } from './state.js';

import { AU } from './audio.js';

import { tryLock } from './input.js';

import { resetSave, saveGame } from './save.js';

import { respawn } from './wanted.js';

import { notify } from './hud.js';

var $ = (id) => document.getElementById(id);

var modalBuyCb = null;

function showModal(title, html, buttons, buyCb) {
  G.modalOpen = true;
  G.mode = 'modal';
  modalBuyCb = buyCb || null;
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = html;
  const btns = $('modalBtns');
  btns.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.textContent = b.label;
    if (b.cls) el.className = b.cls;
    el.addEventListener('click', () => { AU.ui(); b.fn(); });
    btns.appendChild(el);
  }
  $('modal').style.display = 'flex';
  document.exitPointerLock && document.exitPointerLock();
  document.querySelectorAll('#modalBody button[data-i]').forEach((b) => {
    b.addEventListener('click', () => { AU.ui(); if (modalBuyCb) modalBuyCb(parseInt(b.dataset.i)); });
  });
}

function closeModal() {
  $('modal').style.display = 'none';
  G.modalOpen = false;
  if (G.mode === 'modal') G.mode = 'play';
  const canvas = document.getElementById('gl');
  tryLock(canvas);
}

function openPause() {
  if (G.mode !== 'play') return;
  G.mode = 'pause';
  AU.engineSet(false, 0); AU.sirenSet(false);
  $('screenPause').style.display = 'flex';
}

function resumeGame() {
  $('screenPause').style.display = 'none';
  $('screenHelp').style.display = 'none';
  G.mode = 'play';
  const canvas = document.getElementById('gl');
  tryLock(canvas);
}

function onEscKey() {
  if (G.modalOpen) { closeModal(); return; }
  if (G.mode === 'play') openPause();
  else if (G.mode === 'pause') resumeGame();
}

function buildHelp() {
  $('helpGrid').innerHTML = document.querySelector('#screenStart .controlsGrid').innerHTML;
  $('legendBox').innerHTML =
    '<span class="dot" style="background:#ffd23f"></span>Жёлтый «V» — миссии дяди Вовы (6 сюжетных)<br>' +
    '<span class="dot" style="background:#ff8c1a"></span>Оружейка «Барс» — оружие, патроны, броня<br>' +
    '<span class="dot" style="background:#7fe06a"></span>БургерМэтт — еда лечит · <span class="dot" style="background:#ff5a5a"></span>Больница — лечение<br>' +
    '<span class="dot" style="background:#6ad8e0"></span>АвтоСпрей — сброс розыска и ремонт машины<br>' +
    '<span class="dot" style="background:#ffd23f"></span>Таксопарк — садись в такси, жми T · <span class="dot" style="background:#ff8ac2"></span>Пиццерия — смена курьера<br>' +
    '<span class="dot" style="background:#b0b8c4"></span>Гараж-Скупка — угон машин на заказ<br>' +
    '<span class="dot" style="background:#2fae5f"></span>12 скрытых пакетов по городу ($150 + $1000 бонус)<br>' +
    '<span class="dot" style="background:#4f8cff"></span>Полиция: 1★ арест, 2★ стреляют, 4★ SWAT, 5★ весь город';
}

function wireScreens() {
  const canvas = document.getElementById('gl');
  const startPlay = () => {
    AU.init(); AU.resume();
    $('screenStart').style.display = 'none';
    G.mode = 'play';
    tryLock(canvas);
    notify('Метка «V» на радаре — миссии. Прогресс сохраняется сам.', 'gold');
  };
  $('btnPlay').addEventListener('click', startPlay);
  $('btnContinue').addEventListener('click', startPlay);
  $('btnResume').addEventListener('click', resumeGame);
  $('btnHelp').addEventListener('click', () => { $('screenPause').style.display = 'none'; $('screenHelp').style.display = 'flex'; });
  $('btnHelpBack').addEventListener('click', () => { $('screenHelp').style.display = 'none'; if (G.mode === 'pause') $('screenPause').style.display = 'flex'; else $('screenStart').style.display = 'flex'; });
  $('btnReset').addEventListener('click', () => { if (confirm('Точно стереть сохранение и начать заново?')) resetSave(); });
  $('screenDead').addEventListener('click', () => respawn('dead'));
  $('screenBusted').addEventListener('click', () => respawn('busted'));
  window.addEventListener('beforeunload', () => { if (G.mode !== 'start') saveGame(); });
}

export { $, showModal, closeModal, openPause, resumeGame, onEscKey, buildHelp, wireScreens };
