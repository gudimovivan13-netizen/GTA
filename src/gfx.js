/* Three.js: сцена, canvas-текстуры, материалы */

import * as THREE from 'three';

import { CFG } from './state.js';

var scene, camera, renderer, hemiLight, sunLight, flashLight;

var GEO = {};

var MAT = { cache: new Map(), facades: [], lamp: null, head: null, tail: null, barR: null, barB: null };

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function matOf(color) {
  if (!MAT.cache.has(color)) MAT.cache.set(color, new THREE.MeshLambertMaterial({ color }));
  return MAT.cache.get(color);
}

function initThree() {
  const canvas = document.getElementById('gl');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5e0);
  scene.fog = new THREE.Fog(0x87b5e0, 60, CFG.FOG_FAR);
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1300);
  hemiLight = new THREE.HemisphereLight(0xbfd6ff, 0x40483c, 0.85);
  scene.add(hemiLight);
  sunLight = new THREE.DirectionalLight(0xfff2d9, 0.85);
  sunLight.position.set(120, 160, 60);
  scene.add(sunLight);
  flashLight = new THREE.PointLight(0xffa640, 0, 34);
  flashLight.position.set(0, 2, 0);
  scene.add(flashLight);

  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  GEO.sphere = new THREE.SphereGeometry(0.5, 8, 6);
  GEO.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  GEO.tracer = new THREE.BoxGeometry(0.05, 0.05, 1);
  GEO.plane = new THREE.PlaneGeometry(1, 1);
}

function cnv(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeFacade(base, frame) {
  const winCols = ['#0d141d', '#101a26', '#0a0f16'];
  const diff = cnv(128, 128, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = frame; x.fillRect(i * 32 + 5, j * 32 + 5, 22, 20);
      x.fillStyle = winCols[(i + j) % 3]; x.fillRect(i * 32 + 7, j * 32 + 7, 18, 16);
    }
    x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, 124, w, 4); // шов этажа
  });
  const emis = cnv(128, 128, (x, w, h) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      if (Math.random() < 0.4) {
        const warm = Math.random() < 0.7 ? '#ffd98a' : '#bfe3ff';
        x.fillStyle = warm; x.fillRect(i * 32 + 7, j * 32 + 7, 18, 16);
      }
    }
  });
  const side = new THREE.MeshLambertMaterial({ map: diff, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 0 });
  const top = matOf(0x3d4046);
  return [side, side, top, top, side, side];
}

function initMaterials() {
  const bases = ['#8a8f98', '#9b8570', '#6f7b86', '#a5a09a', '#7f8a77', '#877b8a'];
  const frames = ['#565b62', '#4e463e', '#4c545c', '#5c5852', '#4a5246', '#504854'];
  for (let i = 0; i < bases.length; i++) MAT.facades.push(makeFacade(bases[i], frames[i]));
  MAT.lamp = new THREE.MeshLambertMaterial({ color: 0x3a3d42, emissive: 0xffd977, emissiveIntensity: 0 });
  MAT.head = new THREE.MeshLambertMaterial({ color: 0x222222, emissive: 0xfff2c9, emissiveIntensity: 0.35 });
  MAT.tail = new THREE.MeshLambertMaterial({ color: 0x550000, emissive: 0xff2a1a, emissiveIntensity: 0.5 });
  MAT.barR = new THREE.MeshLambertMaterial({ color: 0x550000, emissive: 0xff2222, emissiveIntensity: 1 });
  MAT.barB = new THREE.MeshLambertMaterial({ color: 0x000055, emissive: 0x2266ff, emissiveIntensity: 1 });
  MAT.glass = new THREE.MeshLambertMaterial({ color: 0x9fc4e8, transparent: true, opacity: 0.85 });
}

function makeSignTex(text, bg, fg) {
  return cnv(512, 112, (x, w, h) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(8, 8, w - 16, h - 16);
    x.fillStyle = fg; x.font = 'bold 54px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, w / 2, h / 2 + 2, w - 40);
  });
}

function makeMarkerMesh(color) {
  const m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.5, emissive: color, emissiveIntensity: 0.8, depthWrite: false });
  const mesh = new THREE.Mesh(GEO.cyl, m);
  mesh.scale.set(2.6, 1.5, 2.6);
  mesh.position.y = 0.8;
  return mesh;
}

var tmpV = new THREE.Vector3();

export { scene, camera, renderer, hemiLight, sunLight, flashLight, GEO, MAT, onResize, matOf, initThree, initMaterials, makeSignTex, makeMarkerMesh, tmpV };
