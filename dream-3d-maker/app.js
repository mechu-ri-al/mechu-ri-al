/* =========================================================
   상상 3D 공작소 — app.js
   그림 + 말/글 → 3D 설계 → 직접 수정 → 공유/리믹스
   100% 정적(static). 서버 없음. 개인정보 입력칸 없음.
   ========================================================= */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ---------------------------------------------------------
   0. 작은 도우미들
   --------------------------------------------------------- */
// 오류 수집(검증·문제 신고용)
window.__dream3dErrors = window.__dream3dErrors || [];
window.addEventListener('error', ev => { window.__dream3dErrors.push('ERROR: ' + (ev.message || String(ev.error))); });
window.addEventListener('unhandledrejection', ev => { window.__dream3dErrors.push('REJECTION: ' + String(ev.reason && (ev.reason.stack || ev.reason.message || ev.reason))); });

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uidCounter = { n: 1 };
function newId() { return 'p' + Date.now().toString(36) + (uidCounter.n++).toString(36); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function toHex6(hex) {
  if (!hex) return '#cccccc';
  let h = String(hex).trim();
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-fA-F]{3}$/.test(h)) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  if (!/^#[0-9a-fA-F]{6}$/.test(h)) return '#cccccc';
  return h.toLowerCase();
}
function hexToRgb(hex) {
  const h = toHex6(hex);
  return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) };
}
function rgbToHex(r, g, b) {
  const f = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + f(r) + f(g) + f(b);
}
function shadeHex(hex, f) { // f: -1..1
  const { r, g, b } = hexToRgb(hex);
  if (f >= 0) return rgbToHex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f);
  return rgbToHex(r * (1 + f), g * (1 + f), b * (1 + f));
}

function toast(msg, kind = '') {
  const wrap = $('#toast-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  wrap.appendChild(el);
  while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3000);
}

/* ---------------------------------------------------------
   1. 색 · 재질 · 라벨 상수
   --------------------------------------------------------- */
const COLORS = [
  { name: '빨강', msg: '빨간색', hex: '#e63946', re: /빨[강간갛]|레드/g },
  { name: '파랑', msg: '파란색', hex: '#2f6fed', re: /파[랑란랗]|블루/g },
  { name: '노랑', msg: '노란색', hex: '#f4c430', re: /노[랑란랗]|옐로/g },
  { name: '초록', msg: '초록색', hex: '#3fa34d', re: /초록|녹색|그린/g },
  { name: '주황', msg: '주황색', hex: '#f28c28', re: /주황|오렌지/g },
  { name: '보라', msg: '보라색', hex: '#7b4bd6', re: /보라|퍼플/g },
  { name: '분홍', msg: '분홍색', hex: '#f472b6', re: /분홍|핑크/g },
  { name: '하양', msg: '하얀색', hex: '#f4f4f2', re: /하양|하얀|흰|화이트|백색/g },
  { name: '검정', msg: '검은색', hex: '#2b2d33', re: /검정|검은|까만|까망|블랙/g },
  { name: '회색', msg: '회색', hex: '#a0a6ad', re: /회색|은색|실버|그레이/g },
  { name: '갈색', msg: '갈색', hex: '#8a5a34', re: /갈색|밤색|브라운/g },
];
const PALETTE = ['#e63946', '#f28c28', '#f4c430', '#3fa34d', '#22b8a8', '#2f6fed', '#7b4bd6', '#f472b6', '#8a5a34', '#f4f4f2', '#9aa0ad', '#2b2d33'];

const MATERIALS = {
  '나무': { roughness: 0.72, metalness: 0.0, tex: 'wood' },
  '금속': { roughness: 0.26, metalness: 0.92, tex: 'metal' },
  '플라스틱': { roughness: 0.36, metalness: 0.04, tex: 'plastic' },
  '유리': { roughness: 0.05, metalness: 0.0, tex: null, glass: true },
  '골판지': { roughness: 0.9, metalness: 0.0, tex: 'cardboard' },
  '점토': { roughness: 0.86, metalness: 0.0, tex: 'clay' },
};
const MAT_WORDS = [
  { name: '나무', re: /나무|우드|목재/g },
  { name: '금속', re: /금속|철제|스틸|메탈|알루미늄|은색/g },
  { name: '유리', re: /유리|투명/g },
  { name: '플라스틱', re: /플라스틱|비닐|아크릴/g },
  { name: '골판지', re: /골판지|종이|판지/g },
  { name: '점토', re: /점토|찰흙|흙/g },
];

const TYPE_LABEL = {
  box: '박스', cylinder: '원기둥', cone: '원뿔', sphere: '구', prism: '삼각기둥', wheel: '바퀴',
  window: '창문', solar: '태양광', arch: '아치', star: '별', flag: '깃발', sketch: '그림 입체',
};
const ROLE_LABEL = {
  몸통: '몸체', 지붕: '지붕', 문: '문', 창문: '창문', 굴뚝: '굴뚝', 태양광: '태양광 패널', 깃발: '깃발',
  머리: '머리', 눈: '눈', 입: '입', 팔: '팔', 손: '손', 다리: '다리', 발: '발', 목: '목', 안테나: '안테나',
  바퀴: '바퀴', 헤드라이트: '헤드라이트', 날개: '날개', 불꽃: '불꽃', 꼬리: '꼬리', 엔진: '엔진',
  기둥: '기둥', 아치: '아치', 데크: '데크', 난간: '난간', 미끄럼틀: '미끄럼틀', 밧줄: '그네 줄', 그네: '그네 좌석',
  좌판: '좌판', 등받이: '등받이', 줄기: '줄기', 잎: '잎', 꽃: '꽃', 화분: '화분', 돛: '돛', 돛대: '돛대',
  선체: '선체', 상자: '상자', 뚜껑: '뚜껑', 리본: '리본', 중심: '중심', 그림판: '그림 설계도',
  구: '구', 뿔: '원뿔', 별: '별', 설계도: '그림 설계도',
};

const EXAMPLE_CHIPS = [
  '빨간 지붕 나무집',
  '바퀴 달린 파란 자동차',
  '태양광 로켓',
  '친환경 놀이터 다리',
  '로봇 친구',
];
const CMD_CHIPS = [
  '지붕을 파란색으로 바꿔',
  '더 크게',
  '나무 재질로',
  '바퀴 2개 추가',
  '위로 올려',
  '지붕 삭제',
];

/* ---------------------------------------------------------
   2. 전역 상태
   --------------------------------------------------------- */
const state = {
  title: '친환경 나무집',
  nickname: '상상 3D 공작소',
  reflection: '',
  lighting: '교실',
  mode: 'both',
  parts: [],
  fromShare: false,
};
let selectedId = null;
let undoStack = [];
let redoStack = [];
let inspectorGesture = false;

function selectedPart() { return state.parts.find(p => p.id === selectedId) || null; }

function snapshot() { return JSON.stringify({ parts: state.parts, selectedId }); }
function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > 60) undoStack.shift();
  redoStack.length = 0;
  updateUndoButtons();
}
function updateUndoButtons() {
  const u = $('#btn-undo'), r = $('#btn-redo');
  if (u) u.disabled = undoStack.length === 0;
  if (r) r.disabled = redoStack.length === 0;
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  const s = JSON.parse(undoStack.pop());
  state.parts = s.parts; selectedId = s.selectedId;
  syncAll();
  toast('되돌렸어요! (다시 실행으로 되살릴 수 있어요)');
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  const s = JSON.parse(redoStack.pop());
  state.parts = s.parts; selectedId = s.selectedId;
  syncAll();
  toast('다시 실행했어요!');
}

/* ---------------------------------------------------------
   3. Three.js 장면
   --------------------------------------------------------- */
const VIEWS = {
  '입체': { pos: [7.4, 6.0, 9.6], target: [0, 1.8, 0] },
  '앞': { pos: [0, 3.2, 12.5], target: [0, 1.9, 0] },
  '옆': { pos: [12.5, 3.2, 0.01], target: [0, 1.9, 0] },
  '위': { pos: [0, 14.5, 0.01], target: [0, 1.0, 0] },
};
const LIGHTING = {
  '교실': {
    bg: '#eef3fb', fog: '#eef3fb', hemiSky: '#ffffff', hemiGround: '#dfe6ef', hemiInt: 0.55,
    keyColor: '#ffffff', keyInt: 2.2, keyPos: [6, 11, 7],
    fillColor: '#cfe0ff', fillInt: 0.55, fillPos: [-7, 5, -4],
    rimColor: '#ffffff', rimInt: 0.35, rimPos: [-3, 6, -8],
    envInt: 0.5, exposure: 1.05, floor: '#f7f1e6', grid: 0.38, gridColor: 0x94a9c4,
  },
  '햇빛': {
    bg: '#cfeaff', fog: '#cfeaff', hemiSky: '#ffffff', hemiGround: '#e8dfc8', hemiInt: 0.75,
    keyColor: '#fff4d6', keyInt: 3.0, keyPos: [7, 13, 5],
    fillColor: '#d6ecff', fillInt: 0.6, fillPos: [-8, 5, 4],
    rimColor: '#ffffff', rimInt: 0.45, rimPos: [-2, 7, -8],
    envInt: 0.65, exposure: 1.05, floor: '#f5efdf', grid: 0.35, gridColor: 0x8fa6c4,
  },
  '노을': {
    bg: '#ffd9b5', fog: '#ffd9b5', hemiSky: '#ffd0a0', hemiGround: '#ffb37c', hemiInt: 0.5,
    keyColor: '#ff9e5e', keyInt: 2.6, keyPos: [-8, 4, 6],
    fillColor: '#ffd7b0', fillInt: 0.45, fillPos: [6, 4, 4],
    rimColor: '#8aa0ff', rimInt: 0.55, rimPos: [4, 5, -8],
    envInt: 0.45, exposure: 1.0, floor: '#f6e4cf', grid: 0.38, gridColor: 0xb08f7a,
  },
  '스튜디오': {
    bg: '#23262e', fog: '#23262e', hemiSky: '#aebcff', hemiGround: '#1a1a1f', hemiInt: 0.4,
    keyColor: '#ffffff', keyInt: 2.8, keyPos: [5, 10, 8],
    fillColor: '#7aa7ff', fillInt: 0.7, fillPos: [-7, 4, 3],
    rimColor: '#ff8fd0', rimInt: 1.3, rimPos: [-4, 4, -7],
    envInt: 0.9, exposure: 1.1, floor: '#3a3f4b', grid: 0.28, gridColor: 0x7784a0,
  },
};

let renderer, scene, camera, controls, partsGroup, floorMat, grid;
let hemi, keyLight, fillLight, rimLight;
let selHelper;
let camTween = null;
let THREE_OK = false;

function initThree() {
  const canvas = $('#scene-canvas');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
  } catch (err) {
    console.warn('WebGL init failed', err);
    const fb = $('#fallback');
    if (fb) { fb.hidden = false; $('h2', fb).textContent = '😢 이 브라우저에서는 3D(WebGL)를 켤 수 없어요'; }
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#eef3fb');

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(...VIEWS['입체'].pos);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...VIEWS['입체'].target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.5;
  controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.autoRotateSpeed = 1.1;
  controls.update();
  controls.addEventListener('start', () => { camTween = null; });

  // 환경 반사(금속·유리가 진짜처럼 보이게)
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.5;
    pmrem.dispose();
  } catch (err) { console.warn('env failed (무시하고 계속)', err); }

  hemi = new THREE.HemisphereLight(0xffffff, 0xdfe6ef, 0.55);
  scene.add(hemi);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(6, 11, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -10; keyLight.shadow.camera.right = 10;
  keyLight.shadow.camera.top = 10; keyLight.shadow.camera.bottom = -10;
  keyLight.shadow.camera.near = 0.5; keyLight.shadow.camera.far = 45;
  keyLight.shadow.bias = -0.0004; keyLight.shadow.normalBias = 0.025; keyLight.shadow.radius = 3;
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight);
  fillLight = new THREE.DirectionalLight(0xcfe0ff, 0.55);
  fillLight.position.set(-7, 5, -4);
  scene.add(fillLight);
  rimLight = new THREE.DirectionalLight(0xffffff, 0.35);
  rimLight.position.set(-3, 6, -8);
  scene.add(rimLight);

  // 작업대 (둥근 나무 무대) + 격자
  floorMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e6, roughness: 0.9, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.35, 0.42, 72), floorMat);
  floor.position.y = -0.21;
  floor.receiveShadow = true;
  scene.add(floor);
  const floorRim = new THREE.Mesh(
    new THREE.TorusGeometry(9.0, 0.08, 12, 96),
    new THREE.MeshStandardMaterial({ color: 0xc9d4e6, roughness: 0.5, metalness: 0.2 })
  );
  floorRim.rotation.x = Math.PI / 2;
  floorRim.position.y = 0.0;
  scene.add(floorRim);

  grid = new THREE.GridHelper(18, 18, 0x94a9c4, 0xc4d1e0);
  grid.position.y = 0.006;
  grid.material.transparent = true;
  grid.material.opacity = 0.38;
  grid.material.depthWrite = false;
  scene.add(grid);

  partsGroup = new THREE.Group();
  scene.add(partsGroup);

  selHelper = new THREE.BoxHelper(new THREE.Object3D(), 0xffb703);
  selHelper.visible = false;
  selHelper.material.depthTest = false;
  selHelper.material.transparent = true;
  selHelper.renderOrder = 999;
  scene.add(selHelper);

  // 클릭 선택
  let downPos = null;
  renderer.domElement.addEventListener('pointerdown', e => { downPos = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downPos) return;
    const dx = e.clientX - downPos.x, dy = e.clientY - downPos.y;
    downPos = null;
    if (Math.hypot(dx, dy) > 7) return;
    pickAt(e.clientX, e.clientY);
  });

  // 크기 맞추기
  const stageEl = $('#stage');
  const doResize = () => {
    const w = stageEl.clientWidth, h = stageEl.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(doResize).observe(stageEl);
  doResize();

  THREE_OK = true;
  return true;
}

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
function pickAt(clientX, clientY) {
  if (!THREE_OK) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(partsGroup.children, true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj && !obj.userData.partId) obj = obj.parent;
    if (obj) { selectPart(obj.userData.partId, true); return; }
  }
  selectPart(null);
}

function applyLighting(name) {
  const key = LIGHTING[name] ? name : '교실';
  const L = LIGHTING[key];
  state.lighting = key;
  if (!THREE_OK) return;
  scene.background = new THREE.Color(L.bg);
  scene.fog = new THREE.Fog(L.fog, 28, 70);
  hemi.color.set(L.hemiSky); hemi.groundColor.set(L.hemiGround); hemi.intensity = L.hemiInt;
  keyLight.color.set(L.keyColor); keyLight.intensity = L.keyInt; keyLight.position.set(...L.keyPos);
  fillLight.color.set(L.fillColor); fillLight.intensity = L.fillInt; if (L.fillPos) fillLight.position.set(...L.fillPos);
  rimLight.color.set(L.rimColor); rimLight.intensity = L.rimInt; if (L.rimPos) rimLight.position.set(...L.rimPos);
  scene.environmentIntensity = L.envInt;
  renderer.toneMappingExposure = L.exposure;
  floorMat.color.set(L.floor);
  grid.material.opacity = L.grid;
  const ls = $('#light-select'); if (ls) ls.value = key;
}

function setView(name, instant) {
  const v = VIEWS[name] || VIEWS['입체'];
  $$('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  if (!THREE_OK) return;
  if (instant) {
    camera.position.set(...v.pos);
    controls.target.set(...v.target);
    controls.update();
    camTween = null;
    return;
  }
  camTween = {
    t: 0, dur: 0.55,
    fromPos: camera.position.clone(), toPos: new THREE.Vector3(...v.pos),
    fromTarget: controls.target.clone(), toTarget: new THREE.Vector3(...v.target),
  };
}

/* ---------------------------------------------------------
   4. 절차적 텍스처 + 재질
   --------------------------------------------------------- */
const texCache = new Map();

function makeCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  return c;
}
function rnd(seedRef) { // deterministic pseudo random (always 0..1) so textures look stable
  seedRef.s = (seedRef.s * 16807) % 2147483647;
  if (seedRef.s <= 0) seedRef.s += 2147483646;
  return (seedRef.s - 1) / 2147483646;
}
function seedFromHex(hex) {
  const { r, g, b } = hexToRgb(hex);
  const v = (((r * 73856093) ^ (g * 19349663) ^ (b * 83492791)) >>> 0);
  return { s: (v % 2147483646) + 1 };
}

function makeWoodTexture(colorHex) {
  const c = makeCanvas(256), x = c.getContext('2d'), R = seedFromHex(colorHex);
  x.fillStyle = toHex6(colorHex); x.fillRect(0, 0, 256, 256);
  // 세로 결
  for (let i = 0; i < 46; i++) {
    const px = rnd(R) * 256;
    const w = 1 + rnd(R) * 3;
    x.strokeStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)';
    x.lineWidth = w;
    x.beginPath();
    let y = 0, cx = px;
    x.moveTo(cx, y);
    while (y < 256) { y += 16; cx += (rnd(R) - 0.5) * 7; x.lineTo(cx, y); }
    x.stroke();
  }
  // 나뭇결 마디
  for (let i = 0; i < 3; i++) {
    const cx = rnd(R) * 256, cy = rnd(R) * 256;
    x.strokeStyle = 'rgba(0,0,0,0.14)'; x.lineWidth = 2;
    for (let k = 0; k < 3; k++) { x.beginPath(); x.ellipse(cx, cy, 5 + k * 6, 10 + k * 9, 0, 0, Math.PI * 2); x.stroke(); }
  }
  // 미세 노이즈
  for (let i = 0; i < 900; i++) {
    x.fillStyle = rnd(R) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    x.fillRect(rnd(R) * 256, rnd(R) * 256, 1.5, 1.5);
  }
  return new THREE.CanvasTexture(c);
}
function makeMetalTexture(colorHex) {
  const c = makeCanvas(256), x = c.getContext('2d'), R = seedFromHex(colorHex);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, shadeHex(colorHex, 0.18)); g.addColorStop(0.45, toHex6(colorHex)); g.addColorStop(1, shadeHex(colorHex, -0.18));
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    const y = rnd(R) * 256;
    x.strokeStyle = rnd(R) > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
    x.lineWidth = 0.6 + rnd(R) * 1.2;
    x.beginPath(); x.moveTo(0, y); x.lineTo(256, y + (rnd(R) - 0.5) * 3); x.stroke();
  }
  return new THREE.CanvasTexture(c);
}
function makePlasticTexture(colorHex) {
  const c = makeCanvas(128), x = c.getContext('2d'), R = seedFromHex(colorHex);
  x.fillStyle = toHex6(colorHex); x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = rnd(R) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
    x.beginPath(); x.arc(rnd(R) * 128, rnd(R) * 128, 1 + rnd(R) * 2, 0, Math.PI * 2); x.fill();
  }
  return new THREE.CanvasTexture(c);
}
function makeCardboardTexture(colorHex) {
  const c = makeCanvas(256), x = c.getContext('2d'), R = seedFromHex(colorHex);
  x.fillStyle = toHex6(colorHex); x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    x.fillStyle = rnd(R) > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(80,50,20,0.10)';
    const px = rnd(R) * 256, py = rnd(R) * 256;
    x.fillRect(px, py, 2 + rnd(R) * 8, 1);
  }
  // 골판지 결
  for (let y = 0; y < 256; y += 16) {
    x.strokeStyle = 'rgba(120,80,30,0.12)'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke();
  }
  return new THREE.CanvasTexture(c);
}
function makeClayTexture(colorHex) {
  const c = makeCanvas(128), x = c.getContext('2d'), R = seedFromHex(colorHex);
  x.fillStyle = toHex6(colorHex); x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    x.fillStyle = rnd(R) > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
    x.beginPath(); x.arc(rnd(R) * 128, rnd(R) * 128, 4 + rnd(R) * 12, 0, Math.PI * 2); x.fill();
  }
  return new THREE.CanvasTexture(c);
}
function makeWindowTexture(colorHex) {
  const c = makeCanvas(256), x = c.getContext('2d');
  const base = toHex6(colorHex || '#a8d8ff');
  const g = x.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, shadeHex(base, 0.35)); g.addColorStop(0.5, base); g.addColorStop(1, shadeHex(base, -0.1));
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // 유리 반사광
  x.fillStyle = 'rgba(255,255,255,0.32)';
  x.beginPath(); x.moveTo(20, 0); x.lineTo(110, 0); x.lineTo(40, 256); x.lineTo(0, 256); x.closePath(); x.fill();
  // 창틀
  x.strokeStyle = '#ffffff'; x.lineWidth = 26; x.strokeRect(13, 13, 230, 230);
  x.lineWidth = 14;
  x.beginPath(); x.moveTo(128, 8); x.lineTo(128, 248); x.moveTo(8, 128); x.lineTo(248, 128); x.stroke();
  x.strokeStyle = 'rgba(80,110,160,0.35)'; x.lineWidth = 4; x.strokeRect(4, 4, 248, 248);
  return new THREE.CanvasTexture(c);
}
function makeSolarTexture(colorHex) {
  const c = makeCanvas(256), x = c.getContext('2d');
  const base = toHex6(colorHex || '#1c3f94');
  x.fillStyle = shadeHex(base, -0.4); x.fillRect(0, 0, 256, 256);
  const cols = 4, rows = 4, pad = 6;
  const cw = (256 - pad * (cols + 1)) / cols, ch = (256 - pad * (rows + 1)) / rows;
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    const g = x.createLinearGradient(col * (cw + pad), r * (ch + pad), (col + 1) * (cw + pad), (r + 1) * (ch + pad));
    g.addColorStop(0, shadeHex(base, 0.35)); g.addColorStop(0.55, base); g.addColorStop(1, shadeHex(base, -0.15));
    x.fillStyle = g;
    x.fillRect(pad + col * (cw + pad), pad + r * (ch + pad), cw, ch);
    x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 1.5;
    x.strokeRect(pad + col * (cw + pad), pad + r * (ch + pad), cw, ch);
    x.beginPath(); x.moveTo(pad + col * (cw + pad) + cw / 2, pad + r * (ch + pad)); x.lineTo(pad + col * (cw + pad) + cw / 2, pad + r * (ch + pad) + ch); x.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function getTexture(kind, colorHex) {
  const key = kind + '|' + toHex6(colorHex);
  if (texCache.has(key)) return texCache.get(key);
  let tex = null;
  if (kind === 'wood') tex = makeWoodTexture(colorHex);
  else if (kind === 'metal') tex = makeMetalTexture(colorHex);
  else if (kind === 'plastic') tex = makePlasticTexture(colorHex);
  else if (kind === 'cardboard') tex = makeCardboardTexture(colorHex);
  else if (kind === 'clay') tex = makeClayTexture(colorHex);
  else if (kind === 'window') tex = makeWindowTexture(colorHex);
  else if (kind === 'solar') tex = makeSolarTexture(colorHex);
  if (tex) {
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (texCache.size > 260) {
      for (const t of texCache.values()) { try { t.dispose(); } catch (e) { /* noop */ } }
      texCache.clear();
    }
    texCache.set(key, tex);
  }
  return tex;
}

function createMaterial(part, kind = 'main') {
  const matName = kind === 'pole' ? '금속' : (part.material || '플라스틱');
  const M = MATERIALS[matName] || MATERIALS['플라스틱'];
  const colorHex = kind === 'pole' ? '#9aa3ad' : (part.color || '#cccccc');
  const color = new THREE.Color(colorHex);

  if (part.type === 'solar' && kind !== 'pole') {
    return new THREE.MeshStandardMaterial({
      map: getTexture('solar', colorHex), color: 0xffffff,
      roughness: 0.22, metalness: 0.55, envMapIntensity: 1.1,
    });
  }
  if (part.type === 'window' && kind !== 'pole') {
    return new THREE.MeshPhysicalMaterial({
      map: getTexture('window', colorHex), color: 0xffffff,
      roughness: 0.08, metalness: 0, transparent: true, opacity: 0.7,
      clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2,
    });
  }
  if (part.glow) {
    const c = color.clone();
    return new THREE.MeshStandardMaterial({ color: c, emissive: c.clone(), emissiveIntensity: 1.0, roughness: 0.35, metalness: 0.0 });
  }
  if (M.glass) {
    return new THREE.MeshPhysicalMaterial({
      color, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5,
      clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4, depthWrite: false,
    });
  }
  const opts = {
    color: M.tex ? 0xffffff : color,
    roughness: M.roughness, metalness: M.metalness, envMapIntensity: 1.0,
  };
  if (M.tex) opts.map = getTexture(M.tex, colorHex);
  return new THREE.MeshStandardMaterial(opts);
}
function createSketchMaterial(part) {
  const M = MATERIALS[part.material] || MATERIALS['플라스틱'];
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: Math.max(0.4, M.roughness),
    metalness: Math.min(0.45, M.metalness),
    envMapIntensity: 0.8,
  });
}

/* ---------------------------------------------------------
   5. 단위 도형(지오메트리) 캐시
   --------------------------------------------------------- */
const geoCache = {};
let geoFlagPole = null, geoFlagCloth = null;

function getGeometry(type) {
  if (type === 'window' || type === 'solar') type = 'box';
  if (geoCache[type]) return geoCache[type];
  let g;
  switch (type) {
    case 'box':
      g = new THREE.BoxGeometry(1, 1, 1); break;
    case 'cylinder':
      g = new THREE.CylinderGeometry(0.5, 0.5, 1, 40); break;
    case 'cone':
      g = new THREE.ConeGeometry(0.5, 1, 40); break;
    case 'sphere':
      g = new THREE.SphereGeometry(0.5, 32, 24); break;
    case 'prism': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.5, -0.5); shape.lineTo(0.5, -0.5); shape.lineTo(0, 0.5); shape.closePath();
      g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
      g.translate(0, 0, -0.5);
      break;
    }
    case 'wheel':
      g = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
      g.rotateZ(Math.PI / 2);
      break;
    case 'arch':
      g = new THREE.TorusGeometry(0.5, 0.14, 14, 44, Math.PI);
      g.translate(0, -0.25, 0);
      break;
    case 'star': {
      const s = new THREE.Shape();
      const spikes = 5, outer = 0.5, inner = 0.22;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = -Math.PI / 2 + (i * Math.PI) / spikes;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
      }
      s.closePath();
      g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
      g.translate(0, 0, -0.15);
      break;
    }
    default:
      g = new THREE.BoxGeometry(1, 1, 1);
  }
  geoCache[type] = g;
  return g;
}
function ensureFlagGeos() {
  if (geoFlagPole) return;
  geoFlagPole = new THREE.CylinderGeometry(0.045, 0.045, 1, 12);
  geoFlagPole.translate(-0.42, 0, 0);
  geoFlagCloth = new THREE.BoxGeometry(0.78, 0.5, 0.5);
  geoFlagCloth.translate(-0.03, 0.25, 0);
}

/* ---------------------------------------------------------
   6. 부품 → 장면 동기화
   --------------------------------------------------------- */
const partEntries = new Map(); // id -> entry

function materialKeyOf(part) {
  return (part.material || '') + '|' + (part.color || '') + '|' + (part.glow ? 1 : 0);
}

function decodeSketch(str) {
  const rowStrs = String(str || '').split('/');
  const rows = rowStrs.length;
  const cells = [];
  let cols = 0;
  rowStrs.forEach((rs, r) => {
    let c = 0, i = 0;
    while (i < rs.length) {
      const ch = rs[i];
      if (ch === '.') { i += 1; c += 1; }
      else {
        const rr = parseInt(rs[i], 16) * 17, gg = parseInt(rs[i + 1], 16) * 17, bb = parseInt(rs[i + 2], 16) * 17;
        if (!isNaN(rr) && !isNaN(gg) && !isNaN(bb)) cells.push({ r, c, rgb: [rr, gg, bb] });
        i += 3; c += 1;
      }
    }
    if (c > cols) cols = c;
  });
  return { cells, cols: Math.max(1, cols), rows: Math.max(1, rows) };
}

function buildSketchMesh(part) {
  const { cells, cols, rows } = decodeSketch(part.sketch);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = createSketchMaterial(part);
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cells.length));
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const cw = 1 / cols, ch = 1 / rows;
  if (!cells.length) {
    dummy.position.set(0, 0, 0); dummy.scale.set(0.0001, 0.0001, 0.0001); dummy.updateMatrix();
    mesh.setMatrixAt(0, dummy.matrix);
  } else {
    cells.forEach((cell, i) => {
      const cx = (cell.c + 0.5) * cw - 0.5;
      const cy = 0.5 - (cell.r + 0.5) * ch;
      dummy.position.set(cx, cy, 0);
      dummy.scale.set(cw * 1.05, ch * 1.05, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setRGB(cell.rgb[0] / 255, cell.rgb[1] / 255, cell.rgb[2] / 255, THREE.SRGBColorSpace);
      mesh.setColorAt(i, col);
    });
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (typeof mesh.computeBoundingBox === 'function') mesh.computeBoundingBox();
  if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
  mesh.userData.partId = part.id;
  return mesh;
}

function createEntry(part) {
  ensureFlagGeos();
  const group = new THREE.Group();
  group.userData.partId = part.id;
  const entry = { group, type: part.type, sketchData: part.sketch || null, meshes: [], matKey: null };

  if (part.type === 'sketch') {
    const mesh = buildSketchMesh(part);
    entry.meshes.push({ mesh, kind: 'sketch' });
    group.add(mesh);
  } else if (part.type === 'flag') {
    const pole = new THREE.Mesh(geoFlagPole, createMaterial({ ...part, color: '#9aa3ad', material: '금속', type: 'box', glow: false }, 'pole'));
    const cloth = new THREE.Mesh(geoFlagCloth, createMaterial(part, 'cloth'));
    pole.castShadow = true; cloth.castShadow = true; cloth.receiveShadow = true;
    pole.userData.partId = part.id; cloth.userData.partId = part.id;
    entry.meshes.push({ mesh: pole, kind: 'pole' }, { mesh: cloth, kind: 'cloth' });
    group.add(pole, cloth);
  } else {
    const mesh = new THREE.Mesh(getGeometry(part.type), createMaterial(part, 'main'));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = part.id;
    entry.meshes.push({ mesh, kind: 'main' });
    group.add(mesh);
  }
  entry.matKey = materialKeyOf(part);
  return entry;
}

function applyEntryMaterials(entry, part) {
  if (entry.type === 'sketch') {
    const m = entry.meshes[0].mesh;
    m.material.dispose();
    m.material = createSketchMaterial(part);
  } else if (entry.type === 'flag') {
    const pole = entry.meshes[0].mesh, cloth = entry.meshes[1].mesh;
    pole.material.dispose(); cloth.material.dispose();
    pole.material = createMaterial({ ...part, color: '#9aa3ad', material: '금속', type: 'box', glow: false }, 'pole');
    cloth.material = createMaterial(part, 'cloth');
  } else {
    const mesh = entry.meshes[0].mesh;
    mesh.material.dispose();
    mesh.material = createMaterial(part, 'main');
  }
  for (const { mesh } of entry.meshes) mesh.userData.baseEmissive = null;
  entry.matKey = materialKeyOf(part);
}

function removeEntry(entry) {
  partsGroup.remove(entry.group);
  for (const { mesh, kind } of entry.meshes) {
    if (mesh.material) mesh.material.dispose();
    if (kind === 'sketch') {
      if (mesh.geometry) mesh.geometry.dispose();
      if (typeof mesh.dispose === 'function') mesh.dispose();
    }
  }
}

function syncScene() {
  if (!THREE_OK) return;
  const ids = new Set(state.parts.map(p => p.id));
  for (const [id, entry] of Array.from(partEntries.entries())) {
    if (!ids.has(id)) { removeEntry(entry); partEntries.delete(id); }
  }
  for (const part of state.parts) {
    let entry = partEntries.get(part.id);
    if (entry && (entry.type !== part.type || (part.type === 'sketch' && entry.sketchData !== part.sketch))) {
      removeEntry(entry); partEntries.delete(part.id); entry = null;
    }
    if (!entry) { entry = createEntry(part); partEntries.set(part.id, entry); partsGroup.add(entry.group); }
    entry.group.position.set(part.pos.x, part.pos.y, part.pos.z);
    entry.group.rotation.set(
      THREE.MathUtils.degToRad(part.rot.x || 0),
      THREE.MathUtils.degToRad(part.rot.y || 0),
      THREE.MathUtils.degToRad(part.rot.z || 0)
    );
    entry.group.scale.set(part.size.w, part.size.h, part.size.d);
    const mk = materialKeyOf(part);
    if (entry.matKey !== mk) applyEntryMaterials(entry, part);
  }
  updateSelectionVisual();
}

function updateSelectionVisual() {
  if (!THREE_OK) return;
  for (const [id, entry] of partEntries) {
    const sel = id === selectedId;
    for (const { mesh } of entry.meshes) {
      const mat = mesh.material;
      if (!mat || !mat.emissive) continue;
      if (!mesh.userData.baseEmissive) {
        mesh.userData.baseEmissive = mat.emissive.clone();
        mesh.userData.baseIntensity = (mat.emissiveIntensity != null) ? mat.emissiveIntensity : 1;
      }
      if (sel) {
        const be = mesh.userData.baseEmissive;
        const isGlow = (be.r + be.g + be.b) > 0.05;
        if (isGlow) {
          mat.emissiveIntensity = (mesh.userData.baseIntensity || 1) * 1.6;
        } else {
          mat.emissive.set('#ffffff');
          mat.emissiveIntensity = 0.07;
        }
      } else {
        mat.emissive.copy(mesh.userData.baseEmissive);
        mat.emissiveIntensity = mesh.userData.baseIntensity;
      }
    }
  }
  const entry = selectedId ? partEntries.get(selectedId) : null;
  if (entry) {
    entry.group.updateMatrixWorld(true);
    selHelper.setFromObject(entry.group);
    selHelper.visible = true;
  } else {
    selHelper.visible = false;
  }
}

/* ---------------------------------------------------------
   7. 선택 · 인스펙터 · 부품 목록
   --------------------------------------------------------- */
const INS_SLIDERS = [
  { key: 'pos.x', label: '좌우 X', min: -8, max: 8, step: 0.05, nudge: 0.25, fmt: v => v.toFixed(2), get: p => p.pos.x, set: (p, v) => { p.pos.x = v; } },
  { key: 'pos.y', label: '높이 Y', min: -1, max: 11, step: 0.05, nudge: 0.25, fmt: v => v.toFixed(2), get: p => p.pos.y, set: (p, v) => { p.pos.y = v; } },
  { key: 'pos.z', label: '앞뒤 Z', min: -8, max: 8, step: 0.05, nudge: 0.25, fmt: v => v.toFixed(2), get: p => p.pos.z, set: (p, v) => { p.pos.z = v; } },
  { key: 'size.w', label: '너비', min: 0.05, max: 7, step: 0.05, nudge: 0.1, fmt: v => v.toFixed(2), get: p => p.size.w, set: (p, v) => { p.size.w = v; } },
  { key: 'size.h', label: '높이', min: 0.05, max: 7, step: 0.05, nudge: 0.1, fmt: v => v.toFixed(2), get: p => p.size.h, set: (p, v) => { p.size.h = v; } },
  { key: 'size.d', label: '깊이', min: 0.05, max: 7, step: 0.05, nudge: 0.1, fmt: v => v.toFixed(2), get: p => p.size.d, set: (p, v) => { p.size.d = v; } },
  { key: 'rot.y', label: 'Y 회전', min: -180, max: 180, step: 5, nudge: 15, fmt: v => Math.round(v) + '°', get: p => p.rot.y, set: (p, v) => { p.rot.y = v; } },
  { key: 'rot.x', label: 'X 기울기', min: -90, max: 90, step: 5, nudge: 10, fmt: v => Math.round(v) + '°', get: p => p.rot.x, set: (p, v) => { p.rot.x = v; } },
];

function buildInspectorDOM() {
  const groups = {
    'ins-sliders-pos': ['pos.x', 'pos.y', 'pos.z'],
    'ins-sliders-size': ['size.w', 'size.h', 'size.d'],
    'ins-sliders-rot': ['rot.y', 'rot.x'],
  };
  for (const [wrapId, keys] of Object.entries(groups)) {
    const wrap = document.getElementById(wrapId);
    if (!wrap) continue;
    wrap.innerHTML = '';
    for (const key of keys) {
      const s = INS_SLIDERS.find(x => x.key === key);
      const idSafe = key.replace('.', '-');
      const row = document.createElement('div');
      row.className = 'slider-row';
      row.innerHTML = `<span>${esc(s.label)}</span>`
        + `<button class="nudge" type="button" data-key="${key}" data-dir="-1" aria-label="${esc(s.label)} 줄이기">−</button>`
        + `<input type="range" id="ins-${idSafe}" data-key="${key}" min="${s.min}" max="${s.max}" step="${s.step}">`
        + `<button class="nudge" type="button" data-key="${key}" data-dir="1" aria-label="${esc(s.label)} 늘리기">+</button>`
        + `<output id="out-${idSafe}"></output>`;
      wrap.appendChild(row);
    }
  }
  // 색 스와치 (인스펙터)
  const sw = $('#ins-swatches');
  sw.innerHTML = '';
  for (const c of COLORS.slice(0, 10)) {
    const b = document.createElement('button');
    b.className = 'swatch swatch-sm'; b.type = 'button';
    b.dataset.color = c.hex; b.title = c.name; b.style.background = c.hex;
    b.setAttribute('aria-label', c.name);
    sw.appendChild(b);
  }
  // 왼쪽 팔레트
  const pal = $('#palette');
  pal.innerHTML = '';
  for (const hex of PALETTE) {
    const b = document.createElement('button');
    b.className = 'swatch' + (hex === '#e63946' ? ' active' : '');
    b.type = 'button'; b.dataset.color = hex; b.style.background = hex;
    b.setAttribute('aria-label', '색 ' + hex);
    pal.appendChild(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color'; custom.id = 'palette-custom'; custom.className = 'swatch-custom';
  custom.value = '#e63946'; custom.title = '직접 색 고르기';
  pal.appendChild(custom);
}

function selectPart(id, fromViewport = false) {
  selectedId = id || null;
  updateSelectionVisual();
  updateInspector();
  renderPartsList();
  if (id && fromViewport) {
    const hint = $('#stage-hint'); if (hint) hint.classList.add('hide');
  }
}

function updateInspector() {
  const part = selectedPart();
  const empty = $('#inspector-empty'), box = $('#inspector');
  if (!empty || !box) return;
  if (!part) { empty.hidden = false; box.hidden = true; return; }
  empty.hidden = true; box.hidden = false;
  updateInspectorValues();
}
function updateInspectorValues() {
  const part = selectedPart(); if (!part) return;
  $('#ins-name').textContent = part.name;
  $('#ins-role').textContent = ROLE_LABEL[part.role] || part.role || '부품';
  $('#ins-dot').style.background = part.color;
  for (const s of INS_SLIDERS) {
    const idSafe = s.key.replace('.', '-');
    const inp = document.getElementById('ins-' + idSafe);
    const out = document.getElementById('out-' + idSafe);
    if (inp) inp.value = String(s.get(part));
    if (out) out.textContent = s.fmt(s.get(part));
  }
  $('#ins-color').value = toHex6(part.color);
  $('#ins-mat').value = part.material;
  const hex = toHex6(part.color);
  $$('#ins-swatches .swatch').forEach(b => b.classList.toggle('active', b.dataset.color.toLowerCase() === hex));
}

function renderPartsList() {
  const wrap = $('#parts-list'); if (!wrap) return;
  $('#parts-count').textContent = state.parts.length;
  wrap.innerHTML = '';
  if (!state.parts.length) {
    wrap.innerHTML = '<p class="hint">아직 부품이 없어요. 왼쪽 <b>① 설계 입력</b>에서 “3D로 만들기!”를 눌러 보세요.</p>';
    return;
  }
  state.parts.forEach((part) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'part-row' + (part.id === selectedId ? ' active' : '');
    btn.dataset.partId = part.id;
    btn.innerHTML = `<span class="color-dot" style="background:${esc(part.color)}"></span>`
      + `<span class="part-name">${esc(part.name)}</span>`
      + `<span class="part-meta">${esc(part.material)} · ${esc(TYPE_LABEL[part.type] || part.type)}</span>`;
    btn.addEventListener('click', () => selectPart(part.id));
    wrap.appendChild(btn);
  });
}

function bindInspectorEvents() {
  const insp = $('#inspector');
  insp.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('input[type=range][data-key]')) {
      const part = selectedPart(); if (!part) return;
      const s = INS_SLIDERS.find(x => x.key === t.dataset.key); if (!s) return;
      if (!inspectorGesture) { pushUndo(); inspectorGesture = true; }
      const v = clamp(parseFloat(t.value), s.min, s.max);
      s.set(part, v);
      const idSafe = s.key.replace('.', '-');
      const out = document.getElementById('out-' + idSafe); if (out) out.textContent = s.fmt(v);
      syncScene();
    } else if (t.id === 'ins-color') {
      const part = selectedPart(); if (!part) return;
      if (!inspectorGesture) { pushUndo(); inspectorGesture = true; }
      part.color = t.value;
      syncScene();
      $('#ins-dot').style.background = part.color;
      const hex = toHex6(part.color);
      $$('#ins-swatches .swatch').forEach(b => b.classList.toggle('active', b.dataset.color.toLowerCase() === hex));
    }
  });
  insp.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('input[type=range]')) {
      inspectorGesture = false; renderPartsList();
    } else if (t.id === 'ins-color') {
      inspectorGesture = false; renderPartsList();
    } else if (t.id === 'ins-mat') {
      const part = selectedPart(); if (!part) return;
      pushUndo();
      part.material = t.value;
      syncScene(); renderPartsList();
      toast(`'${part.name}' 재질을 ${part.material} 재질로 바꿨어요!`);
    }
  });
  insp.addEventListener('click', e => {
    const nudge = e.target.closest('.nudge');
    if (nudge) {
      const part = selectedPart(); if (!part) return;
      const s = INS_SLIDERS.find(x => x.key === nudge.dataset.key); if (!s) return;
      pushUndo();
      const v = clamp(s.get(part) + Number(nudge.dataset.dir) * s.nudge, s.min, s.max);
      s.set(part, v);
      syncScene(); updateInspectorValues(); renderPartsList();
      return;
    }
    const sw = e.target.closest('#ins-swatches .swatch');
    if (sw) {
      const part = selectedPart(); if (!part) return;
      pushUndo();
      part.color = sw.dataset.color;
      syncScene(); updateInspectorValues(); renderPartsList();
    }
  });
  $('#btn-dup').addEventListener('click', () => {
    const part = selectedPart(); if (!part) return;
    pushUndo();
    const np = clonePart(part);
    np.pos.x += (part.size.w || 1) + 0.25;
    np.name = part.name + ' 복사';
    state.parts.push(np);
    selectedId = np.id;
    syncAll();
    toast(`'${part.name}'을(를) 복제했어요!`);
  });
  $('#btn-del').addEventListener('click', () => {
    const part = selectedPart(); if (!part) return;
    pushUndo();
    state.parts = state.parts.filter(p => p.id !== part.id);
    selectedId = null;
    syncAll();
    toast(`'${part.name}'을(를) 삭제했어요. “되돌리기”로 되살릴 수 있어요.`);
  });
}

function clonePart(part) {
  const copy = JSON.parse(JSON.stringify(part));
  copy.id = newId();
  return copy;
}

/* ---------------------------------------------------------
   10. 말/글 해석 → 3D 부품 조립
   --------------------------------------------------------- */
function findAllColors(text) {
  const out = [];
  for (const c of COLORS) {
    const rx = new RegExp(c.re.source, 'g');
    let m;
    while ((m = rx.exec(text)) !== null) {
      out.push({ idx: m.index, end: m.index + m[0].length, hex: c.hex, name: c.name, msg: c.msg });
      if (m[0].length === 0) rx.lastIndex++;
    }
  }
  out.sort((a, b) => a.idx - b.idx);
  return out;
}
function findAllMaterials(text) {
  const out = [];
  for (const m of MAT_WORDS) {
    const rx = new RegExp(m.re.source, 'g');
    let mm;
    while ((mm = rx.exec(text)) !== null) {
      out.push({ idx: mm.index, end: mm.index + mm[0].length, name: m.name });
      if (mm[0].length === 0) rx.lastIndex++;
    }
  }
  out.sort((a, b) => a.idx - b.idx);
  return out;
}
function nextWord(text, pos) {
  const m = text.slice(pos).match(/^\s*([^\s.,!?~"'“”]+)/);
  return m ? m[1] : '';
}
function prevWord(text, pos) {
  const m = text.slice(0, pos).match(/([^\s.,!?~"'“”]+)\s*$/);
  return m ? m[1] : '';
}
const PART_ROLE_KWS = [
  ['태양광', /태양광|솔라|패널/],
  ['창문', /창문|유리창/],
  ['지붕', /지붕|뚜껑/],
  ['바퀴', /바퀴|휠/],
  ['문', /^(?:문|출입문|성문|도어)$/],
  ['굴뚝', /굴뚝/],
  ['깃발', /깃발/],
  ['머리', /머리/],
  ['몸통', /몸통|본체/],
  ['날개', /날개/],
  ['기둥', /기둥/],
  ['데크', /데크|바닥|발판/],
  ['난간', /난간/],
  ['돛대', /돛대/],
  ['돛', /^돛$/],
  ['줄기', /줄기/],
  ['잎', /잎|나뭇잎/],
  ['꽃', /꽃/],
  ['화분', /화분/],
  ['불꽃', /불꽃/],
  ['선체', /선체/],
  ['리본', /리본/],
  ['상자', /상자/],
  ['팔', /팔/],
  ['손', /손/],
  ['눈', /눈/],
  ['입', /입/],
  ['미끄럼틀', /미끄럼틀/],
  ['그네', /그네/],
  ['좌판', /좌판/],
  ['등받이', /등받이/],
  ['아치', /아치/],
];
function roleFromWord(word) {
  if (!word) return null;
  let w = word.replace(/^(색깔|색|빛|인|은|는|이|가|을|를|으로|로|의|도|과|와|만|한|한\s*)/, '');
  w = w.replace(/(에는|으로는|에서는|은|는|이|가|을|를|으로|로|의|도|과|와|만)$/, '');
  for (const [role, re] of PART_ROLE_KWS) {
    if (re.test(w)) return role;
  }
  return null;
}

function makeBuildContext(text, chosenMaterial) {
  const colors = findAllColors(text);
  const mats = findAllMaterials(text);
  const partColors = {}, partMats = {};
  let mainColor = null;
  let mainMaterial = chosenMaterial || null;
  if (!mainMaterial && mats.length) mainMaterial = mats[0].name;
  for (const c of colors) {
    const after = nextWord(text, c.end);
    const before = prevWord(text, c.idx);
    const role = roleFromWord(after) || roleFromWord(before);
    if (role) { if (!partColors[role]) partColors[role] = c.hex; }
    else if (!mainColor) mainColor = c.hex;
  }
  for (const m of mats) {
    const after = nextWord(text, m.end);
    const before = prevWord(text, m.idx);
    const role = roleFromWord(after) || roleFromWord(before);
    if (role && !partMats[role]) partMats[role] = m.name;
  }
  return { text, mainColor, mainMaterial, partColors, partMats, has: re => re.test(text) };
}

function makeP() {
  return function P(role, name, type, color, material, pos, size, rot, extra) {
    return Object.assign({
      id: newId(), role, name, type, color, material,
      pos: { x: pos[0], y: pos[1], z: pos[2] },
      size: { w: size[0], h: size[1], d: size[2] },
      rot: rot ? { x: rot[0], y: rot[1], z: rot[2] } : { x: 0, y: 0, z: 0 },
      glow: false,
    }, extra || {});
  };
}

function boundsOf(parts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of parts) {
    const w = Math.abs(p.size.w), h = Math.abs(p.size.h), d = Math.abs(p.size.d);
    minX = Math.min(minX, p.pos.x - w / 2); maxX = Math.max(maxX, p.pos.x + w / 2);
    minY = Math.min(minY, p.pos.y - h / 2); maxY = Math.max(maxY, p.pos.y + h / 2);
    minZ = Math.min(minZ, p.pos.z - d / 2); maxZ = Math.max(maxZ, p.pos.z + d / 2);
  }
  if (!isFinite(minX)) return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, cx: 0, cy: 0, cz: 0, w: 0, h: 0, d: 0 };
  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, cz: (minZ + maxZ) / 2,
    w: maxX - minX, h: maxY - minY, d: maxZ - minZ,
  };
}

/* ---------- 개별 오브젝트 빌더 ---------- */
function buildHouse(ctx, P) {
  const parts = [];
  const wallColor = ctx.mainColor || '#f3e2c2';
  const wallMat = ctx.mainMaterial || '나무';
  const roofColor = ctx.partColors['지붕'] || '#e63946';
  const roofMat = ctx.partMats['지붕'] || wallMat;
  const winColor = ctx.partColors['창문'] || '#a8d8ff';
  parts.push(P('몸통', '몸통', 'box', wallColor, wallMat, [0, 1.0, 0], [3.0, 2.0, 2.4]));
  parts.push(P('지붕', '지붕', 'prism', roofColor, roofMat, [0, 2.75, 0], [3.5, 1.5, 2.9]));
  parts.push(P('문', '문', 'box', ctx.partColors['문'] || '#8a5a34', ctx.partMats['문'] || '나무', [-0.75, 0.55, 1.22], [0.75, 1.1, 0.1]));
  parts.push(P('창문', '창문 1', 'window', winColor, '유리', [0.7, 1.3, 1.22], [0.75, 0.75, 0.1]));
  parts.push(P('창문', '창문 2', 'window', winColor, '유리', [-1.52, 1.3, 0], [0.1, 0.75, 0.8]));
  parts.push(P('창문', '창문 3', 'window', winColor, '유리', [1.52, 1.3, 0], [0.1, 0.75, 0.8]));
  parts.push(P('굴뚝', '굴뚝', 'box', ctx.partColors['굴뚝'] || '#b06a4f', '점토', [0.85, 2.85, -0.45], [0.4, 1.0, 0.4]));
  if (ctx.has(/태양광|솔라|패널/)) {
    parts.push(P('태양광', '태양광 패널', 'solar', ctx.partColors['태양광'] || '#1c3f94', '금속', [-0.8, 2.85, 0.80], [1.3, 0.07, 1.0], [44, 0, 0]));
  }
  if (ctx.has(/깃발/)) {
    parts.push(P('깃발', '깃발', 'flag', ctx.partColors['깃발'] || '#f4c430', '플라스틱', [0, 4.2, 0], [0.9, 1.4, 0.22]));
  }
  return parts;
}

function buildCar(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#2f6fed';
  const mat = ctx.mainMaterial || '플라스틱';
  const wheelColor = ctx.partColors['바퀴'] || '#26282e';
  parts.push(P('몸통', '차 몸통', 'box', main, mat, [0, 0.85, 0], [3.4, 0.8, 1.6]));
  parts.push(P('몸통', '운전석', 'box', main, mat, [-0.25, 1.55, 0], [1.9, 0.65, 1.4]));
  parts.push(P('창문', '앞 유리', 'window', '#a8d8ff', '유리', [0.72, 1.55, 0], [0.08, 0.45, 1.15]));
  parts.push(P('창문', '뒤 유리', 'window', '#a8d8ff', '유리', [-1.22, 1.55, 0], [0.08, 0.45, 1.15]));
  parts.push(P('창문', '옆 유리 1', 'window', '#a8d8ff', '유리', [-0.25, 1.55, 0.71], [1.25, 0.42, 0.06]));
  parts.push(P('창문', '옆 유리 2', 'window', '#a8d8ff', '유리', [-0.25, 1.55, -0.71], [1.25, 0.42, 0.06]));
  for (const [x, z] of [[-1.05, 0.82], [1.05, 0.82], [-1.05, -0.82], [1.05, -0.82]]) {
    parts.push(P('바퀴', '바퀴', 'wheel', wheelColor, '플라스틱', [x, 0.48, z], [0.36, 0.95, 0.95]));
  }
  parts.push(P('헤드라이트', '헤드라이트 1', 'sphere', '#fff2a8', '플라스틱', [1.72, 0.95, 0.5], [0.22, 0.22, 0.22], null, { glow: true }));
  parts.push(P('헤드라이트', '헤드라이트 2', 'sphere', '#fff2a8', '플라스틱', [1.72, 0.95, -0.5], [0.22, 0.22, 0.22], null, { glow: true }));
  if (ctx.has(/태양광|솔라|패널/)) {
    parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [-0.25, 1.92, 0], [1.3, 0.06, 1.1]));
  }
  return parts;
}

function buildRocket(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#f2f4f7';
  const mat = ctx.mainMaterial || '금속';
  parts.push(P('몸통', '로켓 몸통', 'cylinder', main, mat, [0, 2.3, 0], [1.3, 2.8, 1.3]));
  parts.push(P('머리', '로켓 머리', 'cone', ctx.partColors['머리'] || ctx.partColors['지붕'] || '#e63946', ctx.partMats['머리'] || '금속', [0, 4.3, 0], [1.3, 1.2, 1.3]));
  parts.push(P('창문', '우주선 창문', 'sphere', ctx.partColors['창문'] || '#9ad8ff', '유리', [0, 3.0, 0.55], [0.65, 0.65, 0.35]));
  const finColor = ctx.partColors['날개'] || '#e63946';
  for (let i = 0; i < 4; i++) {
    const a = i * 90 + 45;
    const rad = (a * Math.PI) / 180;
    parts.push(P('날개', '날개 ' + (i + 1), 'box', finColor, ctx.partMats['날개'] || mat, [Math.sin(rad) * 0.95, 1.15, Math.cos(rad) * 0.95], [0.14, 1.25, 0.9], [0, a, 0]));
  }
  parts.push(P('불꽃', '불꽃', 'cone', '#ff9d2e', '플라스틱', [0, 0.55, 0], [0.8, 1.2, 0.8], [180, 0, 0], { glow: true }));
  if (ctx.has(/태양광|솔라|패널/)) {
    parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [0, 2.2, 0.68], [0.55, 0.8, 0.08]));
  }
  return parts;
}

function buildRobot(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#8fb8de';
  const mat = ctx.mainMaterial || '금속';
  parts.push(P('몸통', '몸통', 'box', main, mat, [0, 2.2, 0], [1.6, 1.4, 1.1]));
  parts.push(P('머리', '머리', 'box', main, mat, [0, 3.4, 0], [1.15, 0.9, 0.95]));
  parts.push(P('목', '목', 'cylinder', '#9aa0ad', '금속', [0, 2.95, 0], [0.45, 0.2, 0.45]));
  parts.push(P('눈', '눈 1', 'sphere', '#7ee8ff', '플라스틱', [0.27, 3.48, 0.5], [0.26, 0.26, 0.14], null, { glow: true }));
  parts.push(P('눈', '눈 2', 'sphere', '#7ee8ff', '플라스틱', [-0.27, 3.48, 0.5], [0.26, 0.26, 0.14], null, { glow: true }));
  parts.push(P('입', '입', 'box', '#2b2d33', '플라스틱', [0, 3.17, 0.5], [0.45, 0.09, 0.08]));
  parts.push(P('안테나', '안테나', 'cylinder', '#9aa0ad', '금속', [0, 4.1, 0], [0.07, 0.55, 0.07]));
  parts.push(P('안테나', '안테나 공', 'sphere', '#ff5a5a', '플라스틱', [0, 4.45, 0], [0.22, 0.22, 0.22], null, { glow: true }));
  parts.push(P('팔', '팔 1', 'cylinder', main, mat, [1.08, 2.2, 0], [0.32, 1.25, 0.32], [0, 0, -22]));
  parts.push(P('팔', '팔 2', 'cylinder', main, mat, [-1.08, 2.2, 0], [0.32, 1.25, 0.32], [0, 0, 22]));
  parts.push(P('손', '손 1', 'sphere', ctx.partColors['손'] || '#ffcc4d', '플라스틱', [1.32, 1.65, 0], [0.4, 0.4, 0.4]));
  parts.push(P('손', '손 2', 'sphere', ctx.partColors['손'] || '#ffcc4d', '플라스틱', [-1.32, 1.65, 0], [0.4, 0.4, 0.4]));
  if (ctx.has(/바퀴|휠/)) {
    for (const x of [-0.45, 0.45]) parts.push(P('바퀴', '바퀴', 'wheel', ctx.partColors['바퀴'] || '#26282e', '플라스틱', [x, 0.48, 0], [0.36, 0.95, 0.95]));
  } else {
    parts.push(P('다리', '다리 1', 'cylinder', main, mat, [0.42, 0.75, 0], [0.42, 1.5, 0.42]));
    parts.push(P('다리', '다리 2', 'cylinder', main, mat, [-0.42, 0.75, 0], [0.42, 1.5, 0.42]));
    parts.push(P('발', '발 1', 'box', '#3a3f4b', '플라스틱', [0.42, 0.15, 0.15], [0.62, 0.3, 0.85]));
    parts.push(P('발', '발 2', 'box', '#3a3f4b', '플라스틱', [-0.42, 0.15, 0.15], [0.62, 0.3, 0.85]));
  }
  if (ctx.has(/깃발/)) parts.push(P('깃발', '깃발', 'flag', '#f4c430', '플라스틱', [0, 5.1, 0], [0.8, 1.2, 0.2]));
  if (ctx.has(/태양광|솔라|패널/)) parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [0, 2.25, 0.57], [0.9, 0.7, 0.07]));
  return parts;
}

function buildBridge(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#c9975b';
  const mat = ctx.mainMaterial || '나무';
  for (const [x, z] of [[-1.7, 0.55], [1.7, 0.55], [-1.7, -0.55], [1.7, -0.55]]) {
    parts.push(P('기둥', '기둥', 'cylinder', main, mat, [x, 0.75, z], [0.4, 1.5, 0.4]));
  }
  parts.push(P('아치', '아치', 'arch', ctx.partColors['아치'] || main, ctx.partMats['아치'] || mat, [0, 0.72, 0], [2.7, 1.44, 0.5]));
  parts.push(P('데크', '데크', 'box', ctx.partColors['데크'] || main, ctx.partMats['데크'] || mat, [0, 1.64, 0], [4.4, 0.28, 1.35]));
  for (const x of [-1.9, 0, 1.9]) {
    for (const z of [0.62, -0.62]) parts.push(P('난간', '난간 기둥', 'cylinder', main, mat, [x, 2.18, z], [0.14, 0.8, 0.14]));
  }
  for (const z of [0.62, -0.62]) parts.push(P('난간', '난간 손잡이', 'box', main, mat, [0, 2.62, z], [4.4, 0.13, 0.15]));
  if (ctx.has(/지붕/) || ctx.has(/놀이터/)) {
    for (const [x, z] of [[-0.9, 0.55], [0.9, 0.55], [-0.9, -0.55], [0.9, -0.55]]) {
      parts.push(P('기둥', '지붕 기둥', 'cylinder', main, mat, [x, 2.65, z], [0.16, 1.7, 0.16]));
    }
    parts.push(P('지붕', '지붕', 'prism', ctx.partColors['지붕'] || '#3fa34d', ctx.partMats['지붕'] || mat, [0, 3.95, 0], [2.6, 0.95, 1.7]));
  }
  if (ctx.has(/태양광|솔라|패널/)) {
    if (ctx.has(/지붕/)) {
      parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [0, 4.05, 0.52], [1.25, 0.06, 0.85], [38, 0, 0]));
    } else {
      for (const x of [-0.8, 0.8]) parts.push(P('기둥', '패널 기둥', 'cylinder', '#9aa0ad', '금속', [x, 2.95, 0], [0.13, 2.3, 0.13]));
      parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [0, 4.15, 0], [2.2, 0.08, 1.3], [10, 0, 0]));
    }
  }
  if (ctx.has(/놀이터|미끄럼/)) {
    parts.push(P('미끄럼틀', '미끄럼틀', 'box', ctx.partColors['미끄럼틀'] || '#f4c430', '플라스틱', [3.15, 0.98, 0.15], [2.65, 0.14, 0.85], [0, 0, -37]));
    parts.push(P('기둥', '미끄럼틀 받침', 'cylinder', '#f4c430', '플라스틱', [4.2, 0.15, 0.15], [0.24, 0.3, 0.24]));
    for (const z of [0.6, -0.6]) parts.push(P('기둥', '그네 기둥', 'cylinder', main, mat, [-3.4, 1.25, z], [0.18, 2.5, 0.18]));
    parts.push(P('기둥', '그네 윗대', 'cylinder', main, mat, [-3.4, 2.55, 0], [0.15, 1.5, 0.15], [90, 0, 0]));
    for (const dx of [-0.22, 0.22]) parts.push(P('밧줄', '그네 줄', 'cylinder', '#8a5a34', '골판지', [-3.4 + dx, 1.95, 0], [0.05, 1.15, 0.05]));
    parts.push(P('그네', '그네 좌석', 'box', ctx.partColors['그네'] || '#e63946', '플라스틱', [-3.4, 1.35, 0], [0.62, 0.09, 0.42]));
  }
  return parts;
}

function buildChair(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#e0a84f';
  const mat = ctx.mainMaterial || '나무';
  parts.push(P('좌판', '좌판', 'box', main, mat, [0, 1.0, 0], [1.4, 0.16, 1.4]));
  parts.push(P('등받이', '등받이', 'box', main, mat, [0, 1.75, -0.62], [1.4, 1.3, 0.16]));
  for (const [x, z] of [[-0.58, 0.58], [0.58, 0.58], [-0.58, -0.58], [0.58, -0.58]]) {
    parts.push(P('다리', '다리', 'cylinder', main, mat, [x, 0.46, z], [0.16, 0.92, 0.16]));
  }
  if (ctx.has(/바퀴|휠/)) {
    for (const [x, z] of [[-0.58, 0.58], [0.58, 0.58], [-0.58, -0.58], [0.58, -0.58]]) {
      parts.push(P('바퀴', '바퀴', 'wheel', '#26282e', '플라스틱', [x, 0.18, z], [0.2, 0.36, 0.36]));
    }
  }
  return parts;
}

function buildTree(ctx, P) {
  const parts = [];
  const leaf = ctx.mainColor || ctx.partColors['잎'] || '#3fa34d';
  const leafMat = ctx.mainMaterial || '플라스틱';
  parts.push(P('줄기', '줄기', 'cylinder', ctx.partColors['줄기'] || '#8a5a34', ctx.partMats['줄기'] || '나무', [0, 1.0, 0], [0.7, 2.0, 0.7]));
  parts.push(P('잎', '잎 1', 'sphere', leaf, leafMat, [0, 3.0, 0], [2.4, 2.0, 2.4]));
  parts.push(P('잎', '잎 2', 'sphere', leaf, leafMat, [0.8, 2.4, 0.3], [1.5, 1.3, 1.5]));
  parts.push(P('잎', '잎 3', 'sphere', leaf, leafMat, [-0.8, 2.35, -0.3], [1.5, 1.3, 1.5]));
  if (ctx.has(/꽃/)) {
    const fc = ctx.partColors['꽃'] || '#f472b6';
    for (const [x, y, z] of [[0.9, 3.3, 0.5], [-1.0, 2.9, 0.6], [0.2, 3.9, 0.2]]) {
      parts.push(P('꽃', '꽃', 'sphere', fc, '플라스틱', [x, y, z], [0.4, 0.4, 0.4]));
    }
  }
  return parts;
}

function buildWindmill(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#f2e2c4';
  const mat = ctx.mainMaterial || '나무';
  parts.push(P('몸통', '풍차 탑', 'cylinder', main, mat, [0, 1.5, 0], [1.5, 3.0, 1.5]));
  parts.push(P('지붕', '지붕', 'cone', ctx.partColors['지붕'] || '#e63946', ctx.partMats['지붕'] || mat, [0, 3.65, 0], [2.0, 1.3, 2.0]));
  parts.push(P('문', '문', 'box', ctx.partColors['문'] || '#8a5a34', '나무', [0, 0.5, 0.76], [0.55, 1.0, 0.1]));
  parts.push(P('창문', '창문', 'window', '#a8d8ff', '유리', [0, 2.0, 0.77], [0.5, 0.55, 0.1]));
  const bladeColor = ctx.partColors['날개'] || '#f4f4f2';
  for (let i = 0; i < 4; i++) {
    const a = i * 90;
    const rad = (a * Math.PI) / 180;
    parts.push(P('날개', '날개 ' + (i + 1), 'box', bladeColor, ctx.partMats['날개'] || mat, [Math.sin(rad) * 0.95, 3.0 + Math.cos(rad) * 0.95, 0.95], [0.34, 2.1, 0.1], [0, 0, -a]));
  }
  parts.push(P('중심', '날개 중심', 'sphere', '#f4c430', '플라스틱', [0, 3.0, 1.0], [0.36, 0.36, 0.36]));
  return parts;
}

function buildBoat(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#8a5a34';
  const mat = ctx.mainMaterial || '나무';
  parts.push(P('선체', '선체', 'box', main, mat, [0, 0.55, 0], [3.8, 0.85, 1.5]));
  parts.push(P('선체', '뱃머리', 'prism', main, mat, [2.42, 0.55, 0], [1.5, 0.85, 1.1], [0, 90, 0]));
  parts.push(P('데크', '갑판', 'box', '#d9b382', '나무', [0, 1.02, 0], [3.3, 0.12, 1.3]));
  parts.push(P('돛대', '돛대', 'cylinder', '#8a5a34', '나무', [-0.3, 2.25, 0], [0.15, 2.4, 0.15]));
  parts.push(P('돛', '돛', 'box', ctx.partColors['돛'] || '#f4f4f2', ctx.partMats['돛'] || '골판지', [0.45, 2.35, 0], [1.5, 1.9, 0.08], [0, 0, -4]));
  if (ctx.has(/깃발/)) parts.push(P('깃발', '깃발', 'flag', '#e63946', '플라스틱', [-0.3, 4.1, 0], [0.7, 1.0, 0.18]));
  return parts;
}

function buildPlane(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#f2f4f7';
  const mat = ctx.mainMaterial || '금속';
  parts.push(P('몸통', '몸통', 'cylinder', main, mat, [0, 1.6, 0], [0.75, 3.4, 0.75], [0, 0, 90]));
  parts.push(P('날개', '주 날개', 'box', ctx.partColors['날개'] || main, ctx.partMats['날개'] || mat, [0.15, 1.55, 0], [1.15, 0.12, 4.2]));
  parts.push(P('꼬리', '꼬리 날개', 'box', main, mat, [-1.5, 1.55, 0], [0.55, 0.1, 1.6]));
  parts.push(P('꼬리', '수직 꼬리', 'box', main, mat, [-1.45, 1.95, 0], [0.6, 0.85, 0.12]));
  parts.push(P('창문', '조종석 유리', 'sphere', '#a8d8ff', '유리', [1.15, 1.95, 0], [0.55, 0.5, 0.55]));
  parts.push(P('엔진', '엔진 1', 'cylinder', '#9aa0ad', '금속', [0.4, 1.05, 1.4], [0.45, 1.0, 0.45]));
  parts.push(P('엔진', '엔진 2', 'cylinder', '#9aa0ad', '금속', [0.4, 1.05, -1.4], [0.45, 1.0, 0.45]));
  for (const [x, z] of [[0.9, 0.55], [0.9, -0.55], [-0.9, 0]]) {
    parts.push(P('바퀴', '바퀴', 'wheel', '#26282e', '플라스틱', [x, 0.3, z], [0.22, 0.6, 0.6]));
  }
  return parts;
}

function buildTower(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#d8cfc0';
  const mat = ctx.mainMaterial || '점토';
  parts.push(P('몸통', '탑 몸통', 'cylinder', main, mat, [0, 1.6, 0], [1.7, 3.2, 1.7]));
  parts.push(P('지붕', '지붕', 'cone', ctx.partColors['지붕'] || '#e63946', ctx.partMats['지붕'] || mat, [0, 3.95, 0], [2.1, 1.5, 2.1]));
  for (const s of [-1, 1]) {
    parts.push(P('몸통', '작은 탑', 'cylinder', main, mat, [s * 1.3, 1.0, 0], [0.85, 2.0, 0.85]));
    parts.push(P('지붕', '작은 지붕', 'cone', ctx.partColors['지붕'] || '#e63946', ctx.partMats['지붕'] || mat, [s * 1.3, 2.47, 0], [1.1, 0.95, 1.1]));
  }
  parts.push(P('문', '성문', 'box', ctx.partColors['문'] || '#8a5a34', '나무', [0, 0.65, 0.86], [0.75, 1.3, 0.1]));
  parts.push(P('창문', '창문', 'window', '#a8d8ff', '유리', [0, 2.2, 0.87], [0.5, 0.6, 0.1]));
  parts.push(P('깃발', '깃발', 'flag', ctx.partColors['깃발'] || '#f4c430', '플라스틱', [0, 5.25, 0], [0.9, 1.3, 0.22]));
  if (ctx.has(/태양광|솔라|패널/)) parts.push(P('태양광', '태양광 패널', 'solar', '#1c3f94', '금속', [0, 4.05, 0.6], [0.9, 0.06, 0.8], [42, 0, 0]));
  return parts;
}

function buildPot(ctx, P) {
  const parts = [];
  const potColor = ctx.partColors['화분'] || ctx.mainColor || '#c96f4a';
  parts.push(P('화분', '화분', 'cylinder', potColor, ctx.mainMaterial || '점토', [0, 0.5, 0], [1.35, 1.0, 1.35]));
  parts.push(P('줄기', '줄기', 'cylinder', '#3fa34d', '플라스틱', [0, 1.5, 0], [0.13, 1.0, 0.13]));
  parts.push(P('잎', '잎 1', 'sphere', '#3fa34d', '플라스틱', [0.45, 1.45, 0], [0.85, 0.32, 0.5], [0, 0, 25]));
  parts.push(P('잎', '잎 2', 'sphere', '#3fa34d', '플라스틱', [-0.45, 1.45, 0], [0.85, 0.32, 0.5], [0, 0, -25]));
  parts.push(P('꽃', '꽃', 'sphere', ctx.partColors['꽃'] || '#f472b6', '플라스틱', [0, 2.35, 0], [1.0, 1.0, 1.0]));
  parts.push(P('꽃', '꽃 중심', 'sphere', '#f4c430', '플라스틱', [0, 2.35, 0.5], [0.45, 0.45, 0.2]));
  return parts;
}

function buildBox(ctx, P) {
  const parts = [];
  const main = ctx.mainColor || '#d9a15b';
  const mat = ctx.mainMaterial || '골판지';
  parts.push(P('상자', '상자', 'box', main, mat, [0, 0.85, 0], [1.9, 1.7, 1.9]));
  parts.push(P('뚜껑', '뚜껑', 'box', shadeHex(main, -0.08), mat, [0, 1.78, 0], [2.02, 0.22, 2.02]));
  if (ctx.has(/선물|리본/)) {
    parts.push(P('리본', '리본 1', 'box', ctx.partColors['리본'] || '#e63946', '플라스틱', [0, 1.93, 0], [2.06, 0.08, 0.32]));
    parts.push(P('리본', '리본 2', 'box', ctx.partColors['리본'] || '#e63946', '플라스틱', [0, 1.93, 0], [0.32, 0.08, 2.06]));
  }
  return parts;
}

function detectObject(t) {
  if (/(로켓|우주선)/.test(t)) return 'rocket';
  if (/(로봇|로보)/.test(t)) return 'robot';
  if (/(비행기|항공기|제트기)/.test(t)) return 'plane';
  if (/풍차/.test(t)) return 'windmill';
  if (/(자동차|트럭|버스|기차)/.test(t) || /(^|\s)[^\s]*차(\s|$)/.test(t)) return 'car';
  if (/(집|하우스|주택)/.test(t)) return 'house';
  if (/(다리|교량|브리지)/.test(t)) return 'bridge';
  if (/(놀이터|미끄럼틀)/.test(t)) return 'bridge';
  if (/(의자|체어)/.test(t)) return 'chair';
  if (/(화분|화초)/.test(t)) return 'pot';
  if (/(보트|요트|돛단배)/.test(t) || /(^|\s)(하얀|빨간|파란|노란|예쁜|작은|큰)?\s*배(를|가|는|도|\s|$)/.test(t)) return 'boat';
  if (/(탑|타워|성곽|성(?!장)|캐슬)/.test(t)) return 'tower';
  if (/(나무|트리)/.test(t)) return 'tree';
  if (/(상자|박스|선물|큐브)/.test(t)) return 'box';
  return null;
}

function augmentExtras(parts, ctx, P) {
  const hasRole = r => parts.some(p => p.role === r);
  const b = boundsOf(parts);
  if (ctx.has(/태양광|솔라|패널/) && !hasRole('태양광')) {
    parts.push(P('태양광', '태양광 패널', 'solar', ctx.partColors['태양광'] || '#1c3f94', '금속', [b.cx, b.maxY + 0.14, b.cz], [clamp(b.w * 0.6, 0.9, 1.7), 0.08, 1.0], [12, 0, 0]));
  }
  if (ctx.has(/깃발/) && !hasRole('깃발')) {
    parts.push(P('깃발', '깃발', 'flag', ctx.partColors['깃발'] || '#f4c430', '플라스틱', [b.cx, b.maxY + 0.7, b.cz], [0.8, 1.35, 0.2]));
  }
  if (ctx.has(/바퀴|휠/) && !hasRole('바퀴')) {
    const wc = ctx.partColors['바퀴'] || '#26282e';
    const xs = [b.cx - Math.max(0, b.w / 2 - 0.4), b.cx + Math.max(0, b.w / 2 - 0.4)];
    for (const x of xs) parts.push(P('바퀴', '바퀴', 'wheel', wc, '플라스틱', [x, 0.35, b.cz], [0.3, 0.7, 0.7]));
  }
  return parts;
}

function buildFromText(text, chosenMaterial) {
  const t = String(text || '').trim();
  if (!t) return [];
  const ctx = makeBuildContext(t, chosenMaterial);
  const P = makeP();
  const obj = detectObject(t) || (/(지붕|문|창문)/.test(t) ? 'house' : 'box');
  let parts;
  switch (obj) {
    case 'rocket': parts = buildRocket(ctx, P); break;
    case 'robot': parts = buildRobot(ctx, P); break;
    case 'plane': parts = buildPlane(ctx, P); break;
    case 'car': parts = buildCar(ctx, P); break;
    case 'windmill': parts = buildWindmill(ctx, P); break;
    case 'house': parts = buildHouse(ctx, P); break;
    case 'bridge': parts = buildBridge(ctx, P); break;
    case 'chair': parts = buildChair(ctx, P); break;
    case 'pot': parts = buildPot(ctx, P); break;
    case 'boat': parts = buildBoat(ctx, P); break;
    case 'tower': parts = buildTower(ctx, P); break;
    case 'tree': parts = buildTree(ctx, P); break;
    default: parts = buildBox(ctx, P); break;
  }
  return augmentExtras(parts, ctx, P);
}

/* ---------------------------------------------------------
   11. “3D로 만들기!” — 그림 + 말 조합
   --------------------------------------------------------- */
function makeSketchPart(sample, pos, maxDim) {
  // 가장 긴 변이 maxDim 이 되도록 비율을 지켜 맞춘다
  const c = Math.max(1, sample.cols), r = Math.max(1, sample.rows);
  let w, h;
  if (c >= r) { w = maxDim; h = maxDim * (r / c); }
  else { h = maxDim; w = maxDim * (c / r); }
  w = clamp(w, 0.4, maxDim); h = clamp(h, 0.4, maxDim);
  const part = {
    id: newId(), role: '그림판', name: '그림 설계도', type: 'sketch',
    color: '#ffffff', material: '플라스틱',
    pos: { x: pos[0], y: pos[1], z: pos[2] },
    size: { w, h, d: pos[3] },
    rot: { x: 0, y: 0, z: 0 },
    glow: false,
    sketch: sample.str,
  };
  return part;
}

function build3D() {
  if (!state.parts) return;
  const text = ($('#design-text').value || '').trim();
  const chosenMat = $('#build-material').value || '';
  const mode = state.mode;
  const sample = sampleSketchToGrid(28);
  const textParts = (mode !== 'sketch' && text) ? buildFromText(text, chosenMat) : [];

  let newParts = [];
  if (mode === 'sketch') {
    if (!sample) { toast('먼저 그림을 그리거나 사진을 올려 주세요!', 'warn'); return; }
    const sp = makeSketchPart(sample, [0, 0, 0, 1.0], 3.6);
    sp.pos.y = sp.size.h / 2 + 0.25;
    newParts.push(sp);
  } else if (mode === 'text') {
    if (!text) { toast('만들고 싶은 것을 글로 적거나 아래 예시를 눌러 보세요!', 'warn'); return; }
    newParts = textParts;
  } else { // both
    if (textParts.length) {
      newParts = textParts;
      if (sample) {
        // 그림은 모델 뒤쪽에 세워진 ‘설계도 판’으로
        const sp = makeSketchPart(sample, [0, 0, -3.0, 0.4], 3.0);
        sp.pos.y = sp.size.h / 2 + 0.1;
        sp.name = '그림 설계도 판';
        newParts.push(sp);
      }
    } else if (sample) {
      const sp = makeSketchPart(sample, [0, 0, 0, 1.0], 3.6);
      sp.pos.y = sp.size.h / 2 + 0.25;
      newParts.push(sp);
    } else {
      toast('그림을 그리거나, 만들고 싶은 것을 말·글로 설명해 주세요!', 'warn');
      return;
    }
  }
  if (!newParts.length) { toast('만들 재료가 없어요. 그림이나 글을 넣어 주세요!', 'warn'); return; }

  pushUndo();
  state.parts = newParts;
  selectedId = null;

  // 제목 자동 채우기 (기본 제목이거나 비어 있을 때만)
  const titleInput = $('#title-input');
  const curTitle = (titleInput.value || '').trim();
  if ((!curTitle || curTitle === '친환경 나무집') && text){
    titleInput.value = text.length > 24 ? text.slice(0, 24) + '…' : text;
    state.title = titleInput.value;
  } else {
    state.title = curTitle || '내 3D 설계';
    titleInput.value = state.title;
  }

  syncAll();
  const hint = $('#stage-hint');
  if (hint) { hint.textContent = '🖱 부품을 클릭하면 선택돼요 · “말/글로 고치기”로도 고칠 수 있어요'; hint.classList.remove('hide'); }
  toast(`✨ 3D 모델 완성! 부품 ${newParts.length}개 — 클릭해서 마음대로 고쳐 보세요.`, 'good');
}

/* ---------------------------------------------------------
   12. 말/글로 고치기 (명령 해석)
   --------------------------------------------------------- */
const PART_WORDS = [
  { re: /그림\s*(?:설계도|판)|스케치|그림/, match: p => p.role === '그림판' },
  { re: /태양광|솔라|패널/, match: p => p.role === '태양광' },
  { re: /미끄럼틀|미끄럼/, match: p => p.role === '미끄럼틀' },
  { re: /헤드라이트|전조등/, match: p => p.role === '헤드라이트' },
  { re: /창문|유리창/, match: p => p.role === '창문' },
  { re: /지붕/, match: p => p.role === '지붕' },
  { re: /바퀴|휠/, match: p => p.role === '바퀴' },
  { re: /굴뚝/, match: p => p.role === '굴뚝' },
  { re: /깃발/, match: p => p.role === '깃발' },
  { re: /안테나/, match: p => p.role === '안테나' },
  { re: /몸통|본체/, match: p => p.role === '몸통' },
  { re: /날개/, match: p => p.role === '날개' },
  { re: /불꽃|불길/, match: p => p.role === '불꽃' },
  { re: /꼬리/, match: p => p.role === '꼬리' },
  { re: /엔진/, match: p => p.role === '엔진' },
  { re: /아치/, match: p => p.role === '아치' },
  { re: /데크|발판|바닥/, match: p => p.role === '데크' },
  { re: /난간/, match: p => p.role === '난간' },
  { re: /그네/, match: p => p.role === '그네' || p.role === '밧줄' },
  { re: /기둥/, match: p => p.role === '기둥' },
  { re: /좌판/, match: p => p.role === '좌판' },
  { re: /등받이/, match: p => p.role === '등받이' },
  { re: /뚜껑/, match: p => p.role === '뚜껑' },
  { re: /리본|끈/, match: p => p.role === '리본' },
  { re: /화분/, match: p => p.role === '화분' },
  { re: /줄기/, match: p => p.role === '줄기' },
  { re: /잎|나뭇잎/, match: p => p.role === '잎' },
  { re: /꽃/, match: p => p.role === '꽃' },
  { re: /돛대/, match: p => p.role === '돛대' },
  { re: /돛/, match: p => p.role === '돛' },
  { re: /선체|배\s*몸/, match: p => p.role === '선체' },
  { re: /상자/, match: p => p.role === '상자' },
  { re: /머리/, match: p => p.role === '머리' },
  { re: /팔/, match: p => p.role === '팔' },
  { re: /손/, match: p => p.role === '손' },
  { re: /다리/, match: p => p.role === '다리' },
  { re: /발/, match: p => p.role === '발' },
  { re: /눈/, match: p => p.role === '눈' },
  { re: /입/, match: p => p.role === '입' },
  { re: /목/, match: p => p.role === '목' },
  { re: /별/, match: p => p.role === '별' },
  { re: /원뿔/, match: p => p.role === '뿔' },
  { re: /(?:^|\s)문(?:짝|을|이|은|가|도|만|\s|$)|출입문|도어|성문/, match: p => p.role === '문' },
];

function findNamedTargets(text, parts) {
  const found = [];
  for (const pw of PART_WORDS) {
    const rx = new RegExp(pw.re.source, 'g');
    let m;
    while ((m = rx.exec(text)) !== null) {
      if (m[0].length === 0) { rx.lastIndex++; continue; }
      found.push({ start: m.index, end: m.index + m[0].length, pw });
    }
  }
  found.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const kept = [];
  for (const f of found) {
    if (kept.some(k => f.start < k.end && f.end > k.start)) continue;
    kept.push(f);
  }
  const matched = [];
  for (const k of kept) if (!matched.includes(k.pw)) matched.push(k.pw);
  const targets = parts.filter(p => matched.some(pw => pw.match(p)));
  return { targets, matched };
}

const KO_NUM = { '한': 1, '하나': 1, '두': 2, '둘': 2, '세': 3, '셋': 3, '네': 4, '넷': 4, '다섯': 5, '여섯': 6, '일곱': 7, '여덟': 8, '아홉': 9, '열': 10 };
function parseCount(text, def = 1) {
  const m = text.match(/(\d+)\s*(개|칸|번|대|층|만큼)?/);
  if (m) return clamp(parseInt(m[1], 10), 1, 12);
  for (const [k, v] of Object.entries(KO_NUM)) {
    if (text.includes(k + '개') || text.includes(k + ' 칸') || text.includes(k + '칸')) return v;
  }
  return def;
}

const ADD_DEFS = {
  box: { label: '박스', ic: '📦', role: '상자', name: '상자', type: 'box', color: '#f4c430', material: '골판지', size: [1.2, 1.2, 1.2] },
  cylinder: { label: '원기둥', ic: '🥫', role: '기둥', name: '원기둥', type: 'cylinder', color: '#9aa0ad', material: '금속', size: [0.8, 1.6, 0.8] },
  prism: { label: '삼각지붕', ic: '🏠', role: '지붕', name: '삼각지붕', type: 'prism', color: '#e63946', material: '플라스틱', size: [1.8, 1.0, 1.6] },
  sphere: { label: '구', ic: '🔮', role: '구', name: '구', type: 'sphere', color: '#7b4bd6', material: '플라스틱', size: [1.0, 1.0, 1.0] },
  wheel: { label: '바퀴', ic: '⚙️', role: '바퀴', name: '바퀴', type: 'wheel', color: '#26282e', material: '플라스틱', size: [0.34, 0.9, 0.9] },
  window: { label: '창문', ic: '🪟', role: '창문', name: '창문', type: 'window', color: '#a8d8ff', material: '유리', size: [0.75, 0.75, 0.12] },
  door: { label: '문', ic: '🚪', role: '문', name: '문', type: 'box', color: '#8a5a34', material: '나무', size: [0.8, 1.3, 0.12] },
  solar: { label: '태양광', ic: '☀️', role: '태양광', name: '태양광 패널', type: 'solar', color: '#1c3f94', material: '금속', size: [1.3, 0.07, 1.0] },
  cone: { label: '원뿔', ic: '🎉', role: '뿔', name: '원뿔', type: 'cone', color: '#f28c28', material: '플라스틱', size: [1.0, 1.3, 1.0] },
  arch: { label: '아치', ic: '🌈', role: '아치', name: '아치', type: 'arch', color: '#c9975b', material: '나무', size: [1.6, 0.9, 0.4] },
  star: { label: '별', ic: '⭐', role: '별', name: '별 장식', type: 'star', color: '#f4c430', material: '플라스틱', size: [0.7, 0.7, 0.3] },
  flag: { label: '깃발', ic: '🚩', role: '깃발', name: '깃발', type: 'flag', color: '#f4c430', material: '플라스틱', size: [0.9, 1.4, 0.22] },
};
const ADD_KEYWORDS = [
  { key: 'solar', re: /태양광|솔라|패널/ },
  { key: 'window', re: /창문|유리창/ },
  { key: 'flag', re: /깃발/ },
  { key: 'wheel', re: /바퀴|휠/ },
  { key: 'prism', re: /삼각\s*지붕|지붕|뚜껑/ },
  { key: 'door', re: /출입문|도어|성문|(?:^|\s)문(?:짝|을|이|은|가|도|만|\s|$)/ },
  { key: 'arch', re: /아치|무지개|다리/ },
  { key: 'star', re: /별|장식/ },
  { key: 'cone', re: /원뿔|고깔|콘/ },
  { key: 'cylinder', re: /원기둥|기둥|막대/ },
  { key: 'sphere', re: /공|구슬|동그라미|원형|(?:^|\s)구(?:\s|를|을|가|이|하나|\d|$)/ },
  { key: 'box', re: /박스|상자|큐브|네모/ },
];

function computeAddPos(def, size, index, count) {
  const others = state.parts.filter(p => p.type !== 'sketch');
  if (!others.length) return [0, size[1] / 2 + 0.02, 0];
  const b = boundsOf(others);
  const spread = (count > 1) ? (index - (count - 1) / 2) * Math.max(size[0] + 0.25, 1.0) : 0;
  if (def.role === '바퀴') {
    const wSpread = (count > 1) ? (index - (count - 1) / 2) * Math.max(size[0] + 0.3, Math.min(Math.max(b.w * 0.55, 1.0), 1.8)) : 0;
    return [b.cx + wSpread, size[1] / 2 + 0.01, b.maxZ + 0.06];
  }
  if (def.role === '창문') return [b.cx + spread, Math.max(0.7, b.cy), b.maxZ + size[2] / 2 + 0.02];
  if (def.role === '문') return [b.cx + spread, size[1] / 2 + 0.02, b.maxZ + size[2] / 2 + 0.02];
  return [b.cx + spread, b.maxY + size[1] / 2 + 0.02, b.cz];
}

function addPartByKey(key, opts = {}) {
  const def = ADD_DEFS[key];
  if (!def) return null;
  const count = clamp(opts.count || 1, 1, 8);
  const color = opts.color || def.color;
  const material = opts.material || def.material;
  const created = [];
  for (let i = 0; i < count; i++) {
    const size = def.size.slice();
    const pos = opts.pos ? opts.pos(i) : computeAddPos(def, size, i, count);
    created.push({
      id: newId(), role: def.role,
      name: count > 1 ? `${def.name} ${i + 1}` : def.name,
      type: def.type, color, material,
      pos: { x: pos[0], y: pos[1], z: pos[2] },
      size: { w: size[0], h: size[1], d: size[2] },
      rot: opts.rot || { x: 0, y: 0, z: 0 },
      glow: false,
    });
  }
  state.parts.push(...created);
  return created;
}

function applyCommand(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  if (!state.parts.length) { toast('먼저 “3D로 만들기!”로 모델을 만들어 주세요.', 'warn'); return; }
  const sel = selectedPart();
  const addVerb = /(추가|넣어|넣기|놓아|놓기|올려줘|만들어줘|더\s*놓|붙여)/.test(text);
  const delVerb = /(삭제|지워|지우|빼|없애|제거|떼어)/.test(text);
  const dupVerb = /(복제|복사|하나\s*더|더\s*하나|똑같이)/.test(text);
  const colors = findAllColors(text);
  const mats = findAllMaterials(text);
  const named = findNamedTargets(text, state.parts);

  /* --- 추가 --- */
  if (addVerb && !delVerb) {
    let key = null;
    for (const k of ADD_KEYWORDS) { if (k.re.test(text)) { key = k.key; break; } }
    if (!key && sel) { key = addKeyFromPart(sel); }
    if (key) {
      const count = parseCount(text, 1);
      pushUndo();
      const created = addPartByKey(key, { count, color: colors[0]?.hex, material: mats[0]?.name });
      selectedId = created[0].id;
      syncAll();
      toast(`${ADD_DEFS[key].label} ${count}개를 추가했어요!`, 'good');
      return;
    }
    if (sel) { // "이거 하나 더" → 복제
      pushUndo();
      const np = clonePart(sel);
      np.pos.x += (sel.size.w || 1) + 0.25;
      np.name = sel.name + ' 복사';
      state.parts.push(np); selectedId = np.id; syncAll();
      toast(`'${sel.name}'을(를) 하나 더 추가했어요!`, 'good');
      return;
    }
    toast('무엇을 추가할까요? 예: “바퀴 2개 추가”, “창문 추가”, “깃발 올려줘”', 'warn');
    return;
  }

  /* --- 삭제 --- */
  if (delVerb) {
    let targets = named.targets;
    if (!targets.length && sel) targets = [sel];
    if (!targets.length) { toast('무엇을 지울까요? 예: “지붕 삭제” (부품을 먼저 클릭해도 돼요)', 'warn'); return; }
    pushUndo();
    const ids = new Set(targets.map(p => p.id));
    state.parts = state.parts.filter(p => !ids.has(p.id));
    if (selectedId && ids.has(selectedId)) selectedId = null;
    syncAll();
    toast(targets.length === 1 ? `'${targets[0].name}'을(를) 삭제했어요!` : `부품 ${targets.length}개를 삭제했어요!`, 'good');
    return;
  }

  /* --- 복제 --- */
  if (dupVerb) {
    let targets = named.targets.length ? named.targets : (sel ? [sel] : []);
    if (!targets.length) { toast('무엇을 복제할까요? 부품을 먼저 클릭하거나 “지붕 복제”처럼 말해 주세요.', 'warn'); return; }
    pushUndo();
    const created = targets.map(t => {
      const np = clonePart(t);
      np.pos.x += (t.size.w || 1) + 0.25;
      np.name = t.name + ' 복사';
      state.parts.push(np);
      return np;
    });
    selectedId = created[0].id;
    syncAll();
    toast(targets.length === 1 ? `'${targets[0].name}'을(를) 복제했어요!` : `부품 ${targets.length}개를 복제했어요!`, 'good');
    return;
  }

  /* --- 부품 변형 (색·재질·크기·이동·회전) --- */
  let targets = named.targets;
  let targetNote = '';
  if (!targets.length) {
    if (/(전체|모두|전부)/.test(text)) { targets = state.parts.slice(); targetNote = '전체'; }
    else if (sel) { targets = [sel]; }
    else if (colors.length === 0 && mats.length === 0 && /(크게|작게|커지|작아|키워|줄여|돌려|회전|기울)/.test(text)) {
      targets = state.parts.slice(); targetNote = '전체 모델';
    }
  }
  if (!targets.length) {
    toast('어떤 부품을 바꿀지 알려 주세요. 예: “지붕을 파란색으로”, 또는 부품을 먼저 클릭하세요.', 'warn');
    return;
  }
  const tLabel = targetNote || (targets.length === 1 ? `'${targets[0].name}'` : `부품 ${targets.length}개`);

  const ops = [];
  const msgs = [];

  // 색
  if (colors.length) {
    const c = colors[0];
    ops.push(() => { for (const t of targets) t.color = c.hex; });
    msgs.push(`${tLabel} 색을 ${c.msg}으로 바꿨어요`);
  }
  // 재질
  if (mats.length) {
    const m = mats[0];
    ops.push(() => { for (const t of targets) t.material = m.name; });
    msgs.push(`${tLabel} 재질을 ${m.name} 재질로 바꿨어요`);
  }
  // 크기
  const scaleDim = (fn, desc) => {
    ops.push(() => {
      for (const t of targets) {
        const before = { w: t.size.w, h: t.size.h, d: t.size.d };
        const next = fn(before, t);
        t.size.w = clamp(next.w, 0.05, 12);
        t.size.h = clamp(next.h, 0.05, 12);
        t.size.d = clamp(next.d, 0.05, 12);
        // 바닥을 기준으로 커지고 작아지게
        t.pos.y += (t.size.h - before.h) / 2;
      }
    });
    msgs.push(`${tLabel} ${desc}`);
  };
  if (/(더\s*크게|크게|커지|커져|키워|키우|늘려|늘리)/.test(text)) {
    scaleDim(b => ({ w: b.w * 1.25, h: b.h * 1.25, d: b.d * 1.25 }), '크기를 25% 키웠어요');
  } else if (/(더\s*작게|작게|작아|줄여|줄이)/.test(text)) {
    scaleDim(b => ({ w: b.w * 0.8, h: b.h * 0.8, d: b.d * 0.8 }), '크기를 20% 줄였어요');
  } else {
    let sized = false;
    if (/(높이|높게|높여|높아)/.test(text) && !/(위로|올려|올리)/.test(text)) {
      scaleDim(b => ({ w: b.w, h: b.h * 1.3, d: b.d }), '높이를 높였어요'); sized = true;
    }
    if (/(너비|넓게|넓혀|넓어|가로)/.test(text)) { scaleDim(b => ({ w: b.w * 1.3, h: b.h, d: b.d }), '너비를 넓혔어요'); sized = true; }
    if (/(깊이|깊게|깊어|두껍게|두꺼워|두께)/.test(text)) { scaleDim(b => ({ w: b.w, h: b.h, d: b.d * 1.3 }), '깊이를 두껍게 했어요'); sized = true; }
    if (/(길게|길이|길어|세로)/.test(text) && !/(높이|세로\s*높)/.test(text)) { scaleDim(b => ({ w: b.w * 1.3, h: b.h, d: b.d }), '길게 늘였어요'); sized = true; }
    if (/(얇게|얇아|엷게)/.test(text)) { scaleDim(b => ({ w: b.w, h: b.h, d: b.d * 0.7 }), '얇게 만들었어요'); sized = true; }
    if (!sized && /(낮춰|낮추|낮게|낮아)/.test(text)) scaleDim(b => ({ w: b.w, h: b.h * 0.75, d: b.d }), '높이를 낮췄어요');
  }
  // 이동
  const n = parseCount(text, 1);
  const step = 0.4 * n;
  const move = (dx, dy, dz, desc) => {
    ops.push(() => { for (const t of targets) { t.pos.x = clamp(t.pos.x + dx, -12, 12); t.pos.y = clamp(t.pos.y + dy, -2, 14); t.pos.z = clamp(t.pos.z + dz, -12, 12); } });
    msgs.push(`${tLabel}을 ${desc} 옮겼어요`);
  };
  if (/(위로|위쪽|올려|올리)/.test(text)) move(0, step, 0, '위로');
  if (/(아래로|아래쪽|내려|내리)/.test(text) && !/(떨어|흘러)/.test(text)) move(0, -step, 0, '아래로');
  if (/(왼쪽|왼편|좌측)/.test(text)) move(-step, 0, 0, '왼쪽으로');
  if (/(오른쪽|오른편|우측)/.test(text)) move(step, 0, 0, '오른쪽으로');
  if (/(앞으로|앞쪽|앞에)/.test(text)) move(0, 0, step, '앞으로');
  if (/(뒤로|뒤쪽|뒤에|뒤편)/.test(text)) move(0, 0, -step, '뒤로');
  // 회전
  if (/(돌려|돌리|회전)/.test(text)) {
    ops.push(() => { for (const t of targets) t.rot.y = clamp(t.rot.y + 45 * n, -360, 360); });
    msgs.push(`${tLabel}을 돌려 놓았어요`);
  }
  if (/(기울여|기울기|기울어|틸트)/.test(text)) {
    ops.push(() => { for (const t of targets) t.rot.x = clamp(t.rot.x + 15 * n, -180, 180); });
    msgs.push(`${tLabel}을 기울였어요`);
  }

  if (!ops.length) {
    toast('이 말은 아직 잘 몰라요. 예: “지붕을 파란색으로”, “더 크게”, “나무 재질로”, “위로 올려”, “바퀴 2개 추가”', 'warn');
    return;
  }
  pushUndo();
  for (const op of ops) op();
  if (targets.length === 1) selectedId = targets[0].id;
  syncAll();
  toast(msgs.join(', ') + '!', 'good');
}

function addKeyFromPart(part) {
  const map = {
    상자: 'box', 기둥: 'cylinder', 지붕: 'prism', 구: 'sphere', 바퀴: 'wheel', 창문: 'window', 문: 'door',
    태양광: 'solar', 뿔: 'cone', 아치: 'arch', 별: 'star', 깃발: 'flag',
  };
  if (part.type === 'box') return 'box';
  if (part.type === 'cylinder') return 'cylinder';
  if (part.type === 'prism') return 'prism';
  if (part.type === 'sphere') return 'sphere';
  if (part.type === 'wheel') return 'wheel';
  if (part.type === 'window') return 'window';
  if (part.type === 'cone') return 'cone';
  if (part.type === 'arch') return 'arch';
  if (part.type === 'star') return 'star';
  if (part.type === 'flag') return 'flag';
  if (part.type === 'solar') return 'solar';
  return map[part.role] || 'box';
}

/* ---------------------------------------------------------
   13. 2D 스케치 캔버스 · 사진
   --------------------------------------------------------- */
const SW = 560, SH = 560;
const GRID_COLS = 28;
let sketchCanvas, sctx, photoCanvas, pctx, photoImgEl;
let sketchTool = 'pen', sketchColor = '#e63946', brushSize = 10;
let sketchUndoStack = [];
let sketchDrawing = false, lastPt = null, shapeStart = null, shapeBase = null;
let hasPhoto = false;

function initSketch() {
  sketchCanvas = $('#sketch-canvas');
  sctx = sketchCanvas.getContext('2d', { willReadFrequently: true });
  photoCanvas = document.createElement('canvas'); photoCanvas.width = SW; photoCanvas.height = SH;
  pctx = photoCanvas.getContext('2d', { willReadFrequently: true });
  photoImgEl = $('#sketch-photo');

  // 팔레트
  $('#palette').addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (!b) return;
    sketchColor = b.dataset.color;
    $$('#palette .swatch').forEach(x => x.classList.toggle('active', x === b));
  });
  $('#palette').addEventListener('input', e => {
    if (e.target.id === 'palette-custom') {
      sketchColor = e.target.value;
      $$('#palette .swatch').forEach(x => x.classList.remove('active'));
    }
  });
  // 도구
  $('#draw-tools').addEventListener('click', e => {
    const b = e.target.closest('.tool-btn'); if (!b) return;
    sketchTool = b.dataset.tool;
    $$('#draw-tools .tool-btn').forEach(x => x.classList.toggle('active', x === b));
  });
  $('#brush-size').addEventListener('input', e => {
    brushSize = parseInt(e.target.value, 10) || 10;
    $('#brush-size-val').textContent = brushSize;
  });
  $('#grid-toggle').addEventListener('change', e => {
    $('#grid-overlay').classList.toggle('show', e.target.checked);
  });
  $('#btn-sketch-undo').addEventListener('click', sketchUndo);
  $('#btn-sketch-clear').addEventListener('click', () => {
    pushSketchUndo();
    sctx.clearRect(0, 0, SW, SH);
    toast('그림을 지웠어요. (그림 되돌리기로 되살릴 수 있어요)');
  });
  $('#btn-photo').addEventListener('click', () => $('#sketch-photo-input').click());
  $('#sketch-photo-input').addEventListener('change', handlePhotoFile);
  $('#btn-photo-remove').addEventListener('click', () => {
    hasPhoto = false;
    pctx.clearRect(0, 0, SW, SH);
    if (photoImgEl.src && photoImgEl.src.startsWith('blob:')) { try { URL.revokeObjectURL(photoImgEl.src); } catch (e) { /* noop */ } }
    photoImgEl.removeAttribute('src'); photoImgEl.hidden = true;
    $('#btn-photo-remove').hidden = true;
    toast('사진을 뺐어요.');
  });

  // 그리기 이벤트
  sketchCanvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { sketchCanvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    const pt = canvasPoint(e);
    pushSketchUndo();
    sketchDrawing = true;
    if (sketchTool === 'pen' || sketchTool === 'eraser') {
      lastPt = pt; drawDot(pt);
    } else {
      shapeStart = pt; shapeBase = sctx.getImageData(0, 0, SW, SH);
      drawShape(sctx, pt, pt, sketchColor);
    }
  });
  sketchCanvas.addEventListener('pointermove', e => {
    if (!sketchDrawing) return;
    e.preventDefault();
    const pt = canvasPoint(e);
    if (sketchTool === 'pen' || sketchTool === 'eraser') {
      drawLine(lastPt, pt); lastPt = pt;
    } else if (shapeStart) {
      if (shapeBase) sctx.putImageData(shapeBase, 0, 0);
      drawShape(sctx, shapeStart, pt, sketchColor);
    }
  });
  const endDraw = e => {
    if (!sketchDrawing) return;
    sketchDrawing = false;
    shapeStart = null; shapeBase = null; lastPt = null;
  };
  sketchCanvas.addEventListener('pointerup', endDraw);
  sketchCanvas.addEventListener('pointercancel', endDraw);
  sketchCanvas.addEventListener('pointerleave', () => { if (sketchDrawing && (sketchTool === 'pen' || sketchTool === 'eraser')) { sketchDrawing = false; lastPt = null; } });
}

function canvasPoint(e) {
  const rect = sketchCanvas.getBoundingClientRect();
  return {
    x: clamp(((e.clientX - rect.left) / rect.width) * SW, 0, SW),
    y: clamp(((e.clientY - rect.top) / rect.height) * SH, 0, SH),
  };
}
function pushSketchUndo() {
  try {
    sketchUndoStack.push(sctx.getImageData(0, 0, SW, SH));
    if (sketchUndoStack.length > 12) sketchUndoStack.shift();
  } catch (e) { /* noop */ }
}
function sketchUndo() {
  if (!sketchUndoStack.length) { toast('되돌릴 그림이 더 없어요.'); return; }
  const img = sketchUndoStack.pop();
  sctx.putImageData(img, 0, 0);
}
function drawDot(pt) {
  sctx.save();
  if (sketchTool === 'eraser') {
    sctx.globalCompositeOperation = 'destination-out';
    sctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    sctx.fillStyle = sketchColor;
  }
  sctx.beginPath();
  sctx.arc(pt.x, pt.y, Math.max(1, brushSize / 2), 0, Math.PI * 2);
  sctx.fill();
  sctx.restore();
}
function drawLine(a, b) {
  sctx.save();
  sctx.lineCap = 'round'; sctx.lineJoin = 'round';
  sctx.lineWidth = brushSize;
  if (sketchTool === 'eraser') {
    sctx.globalCompositeOperation = 'destination-out';
    sctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    sctx.strokeStyle = sketchColor;
  }
  sctx.beginPath(); sctx.moveTo(a.x, a.y); sctx.lineTo(b.x, b.y); sctx.stroke();
  sctx.restore();
}
function drawShape(ctx, a, b, color) {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, brushSize * 0.6);
  ctx.lineJoin = 'round';
  if (sketchTool === 'square') {
    ctx.fillRect(x0, y0, w, h);
  } else if (sketchTool === 'circle') {
    ctx.beginPath();
    ctx.ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (sketchTool === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(x0 + w / 2, y0);
    ctx.lineTo(x0 + w, y0 + h);
    ctx.lineTo(x0, y0 + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function handlePhotoFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('사진(이미지) 파일만 올릴 수 있어요.', 'warn'); e.target.value = ''; return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    try {
      pctx.clearRect(0, 0, SW, SH);
      const s = Math.min(SW / img.width, SH / img.height);
      const w = img.width * s, h = img.height * s;
      pctx.drawImage(img, (SW - w) / 2, (SH - h) / 2, w, h);
      hasPhoto = true;
      if (photoImgEl.src && photoImgEl.src.startsWith('blob:')) { try { URL.revokeObjectURL(photoImgEl.src); } catch (err) { /* noop */ } }
      photoImgEl.src = url;
      photoImgEl.hidden = false;
      $('#btn-photo-remove').hidden = false;
      toast('사진을 올렸어요! 위에 따라 그리거나, 그대로 3D로 만들어 보세요.', 'good');
    } catch (err) {
      toast('사진을 읽을 수 없어요. 다른 사진을 골라 주세요.', 'warn');
    }
    e.target.value = '';
  };
  img.onerror = () => { toast('사진을 읽을 수 없어요. 다른 사진을 골라 주세요.', 'warn'); e.target.value = ''; };
  img.src = url;
}

function drawLayerHasInk(data) {
  let cnt = 0;
  for (let i = 3; i < data.length; i += 4) { if (data[i] > 30) { cnt++; if (cnt > 15) return true; } }
  return false;
}

function sampleSketchToGrid(cols = GRID_COLS) {
  const drawData = sctx.getImageData(0, 0, SW, SH).data;
  const useDraw = drawLayerHasInk(drawData);
  let data = null, thresholdWhite = false;
  if (useDraw) data = drawData;
  else if (hasPhoto) { data = pctx.getImageData(0, 0, SW, SH).data; thresholdWhite = true; }
  else return null;

  const cell = SW / cols;
  const grid = [];
  let minC = cols, maxC = -1, minR = cols, maxR = -1;
  for (let r = 0; r < cols; r++) {
    grid[r] = [];
    for (let c = 0; c < cols; c++) {
      let cnt = 0, sr = 0, sg = 0, sb = 0;
      const x0 = Math.floor(c * cell), x1 = Math.floor((c + 1) * cell);
      const y0 = Math.floor(r * cell), y1 = Math.floor((r + 1) * cell);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * SW + x) * 4;
          if (data[idx + 3] < 60) continue;
          const rr = data[idx], gg = data[idx + 1], bb = data[idx + 2];
          if (thresholdWhite && rr > 228 && gg > 228 && bb > 228) continue;
          cnt++; sr += rr; sg += gg; sb += bb;
        }
      }
      const area = (x1 - x0) * (y1 - y0);
      if (cnt >= Math.max(4, area * 0.07)) {
        const rgb = [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)];
        grid[r][c] = rgb;
        if (c < minC) minC = c; if (c > maxC) maxC = c;
        if (r < minR) minR = r; if (r > maxR) maxR = r;
      } else grid[r][c] = null;
    }
  }
  if (maxC < 0) return null;
  const hex = v => clamp(Math.round(v / 17), 0, 15).toString(16);
  const rowStrs = [];
  for (let r = minR; r <= maxR; r++) {
    let s = '';
    for (let c = minC; c <= maxC; c++) {
      const rgb = grid[r][c];
      s += rgb ? (hex(rgb[0]) + hex(rgb[1]) + hex(rgb[2])) : '.';
    }
    rowStrs.push(s);
  }
  return { str: rowStrs.join('/'), cols: maxC - minC + 1, rows: maxR - minR + 1 };
}

/* ---------------------------------------------------------
   14. 음성 인식(마이크)
   --------------------------------------------------------- */
function attachMic(btn, input) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null, listening = false;
  btn.addEventListener('click', () => {
    if (!SR) {
      toast('이 브라우저는 음성 인식을 지원하지 않아요. 글로 적어 주세요! (Chrome·Edge에서 마이크 사용 가능)', 'warn');
      return;
    }
    if (listening && recog) { try { recog.stop(); } catch (e) { /* noop */ } return; }
    try { recog = new SR(); } catch (e) { toast('마이크를 켤 수 없어요. 글로 적어 주세요.', 'warn'); return; }
    recog.lang = 'ko-KR';
    recog.interimResults = true;
    recog.continuous = false;
    recog.maxAlternatives = 1;
    const base = (input.value || '').trim();
    listening = true;
    btn.classList.add('listening');
    recog.onresult = ev => {
      let txt = '';
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
      input.value = (base ? base + ' ' : '') + txt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    recog.onerror = ev => {
      const err = ev.error || '';
      if (err === 'not-allowed' || err === 'service-not-allowed') toast('마이크 사용을 허락해 주세요. 주소창 옆 마이크 아이콘에서 허용할 수 있어요.', 'warn');
      else if (err === 'no-speech') toast('소리가 잘 안 들렸어요. 다시 눌러서 말해 보세요.', 'warn');
      else toast('음성 인식에 문제가 생겼어요. 글로 적어 주세요.', 'warn');
    };
    recog.onend = () => { listening = false; btn.classList.remove('listening'); };
    try { recog.start(); } catch (err) { listening = false; btn.classList.remove('listening'); }
  });
}

/* ---------------------------------------------------------
   15. 공유 링크(해시) · 리믹스
   --------------------------------------------------------- */
function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }
function serializeState() {
  return {
    v: 1,
    t: state.title || '',
    n: state.nickname || '',
    r: state.reflection || '',
    l: state.lighting || '교실',
    p: state.parts.map(p => {
      const o = {
        t: p.type, rl: p.role || '', nm: p.name || '',
        c: p.color || '#cccccc', m: p.material || '플라스틱',
        p: [round2(p.pos.x), round2(p.pos.y), round2(p.pos.z)],
        s: [round2(p.size.w), round2(p.size.h), round2(p.size.d)],
        o: [Math.round(p.rot.x || 0), Math.round(p.rot.y || 0), Math.round(p.rot.z || 0)],
      };
      if (p.glow) o.g = 1;
      if (p.sketch) o.k = p.sketch;
      return o;
    }),
  };
}
function deserializeState(obj) {
  const parts = (obj.p || []).map(p => ({
    id: newId(), role: p.rl || '부품', name: p.nm || '부품', type: p.t || 'box',
    color: p.c || '#cccccc', material: p.m || '플라스틱',
    pos: { x: Number(p.p?.[0]) || 0, y: Number(p.p?.[1]) || 0, z: Number(p.p?.[2]) || 0 },
    size: { w: Math.max(0.05, Number(p.s?.[0]) || 1), h: Math.max(0.05, Number(p.s?.[1]) || 1), d: Math.max(0.05, Number(p.s?.[2]) || 1) },
    rot: { x: Number(p.o?.[0]) || 0, y: Number(p.o?.[1]) || 0, z: Number(p.o?.[2]) || 0 },
    glow: !!p.g,
    ...(p.k ? { sketch: p.k } : {}),
  }));
  return { title: obj.t || '', nickname: obj.n || '', reflection: obj.r || '', lighting: obj.l || '교실', parts };
}

function toBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(str) {
  let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
async function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const stream = new Blob([bytes]).stream().pipeThrough(cs);
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      return 'z1.' + toBase64Url(buf);
    } catch (err) { console.warn('deflate 실패, 일반 인코딩으로', err); }
  }
  return 'b1.' + toBase64Url(bytes);
}
async function decodeShare(str) {
  const dot = str.indexOf('.');
  if (dot < 0) throw new Error('bad share payload');
  const tag = str.slice(0, dot), data = str.slice(dot + 1);
  let bytes = fromBase64Url(data);
  if (tag === 'z1') {
    if (typeof DecompressionStream === 'undefined') throw new Error('decompress not supported');
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function applyPayload(payload) {
  const d = deserializeState(payload);
  state.title = d.title || '공유된 설계';
  state.nickname = d.nickname || '';
  state.reflection = d.reflection || '';
  state.parts = d.parts;
  selectedId = null;
  $('#title-input').value = state.title;
  $('#nickname-input').value = state.nickname;
  $('#reflection-input').value = state.reflection;
  applyLighting(d.lighting);
  syncAll();
  setView('입체', true);
}

async function makeShareLink() {
  if (!state.parts.length) { toast('먼저 3D 모델을 만들어 주세요!', 'warn'); return; }
  const payload = serializeState();
  const enc = await encodeShare(payload);
  const url = location.origin + location.pathname + '#d=' + enc;
  const urlBox = $('#share-url');
  urlBox.value = url;
  $('#share-length').textContent = `링크 길이: ${url.length.toLocaleString()}자`;
  $('#btn-open-link').href = url;
  openModal('#modal-share');
}
async function copyShareLink() {
  const urlBox = $('#share-url');
  urlBox.focus(); urlBox.select();
  try {
    await navigator.clipboard.writeText(urlBox.value);
    toast('링크를 복사했어요! 패들렛·채팅에 붙여 넣으세요.', 'good');
  } catch (err) {
    try {
      document.execCommand('copy');
      toast('링크를 복사했어요!', 'good');
    } catch (e2) {
      toast('복사가 안 되면 링크를 길게 눌러 직접 복사해 주세요.', 'warn');
    }
  }
}

async function tryLoadFromHash() {
  const h = location.hash || '';
  if (!h.startsWith('#d=')) return false;
  try {
    const payload = await decodeShare(h.slice(3));
    applyPayload(payload);
    state.fromShare = true;
    const who = state.nickname ? ` (${state.nickname})` : '';
    const bt = $('#share-banner-text');
    bt.textContent = `🔗 친구가 공유한 설계를 보고 있어요 — “${state.title}”${who}`;
    $('#share-banner').hidden = false;
    toast('공유된 3D 설계를 불러왔어요! 리믹스해서 내 방식대로 고쳐 보세요.', 'good');
    return true;
  } catch (err) {
    console.warn('share decode failed', err);
    toast('공유 링크를 읽지 못했어요. 링크가 잘렸는지 확인해 주세요.', 'warn');
    return false;
  }
}

function remix() {
  state.fromShare = false;
  $('#share-banner').hidden = true;
  pushUndo();
  if (state.title && !/리믹스/.test(state.title)) {
    state.title = state.title + ' (내 리믹스)';
    $('#title-input').value = state.title;
  }
  toast('이제 내 방식대로 고쳐 보세요! 원본 링크는 그대로 남아 있어요.', 'good');
}

/* ---------------------------------------------------------
   16. 이 기기 갤러리 (localStorage)
   --------------------------------------------------------- */
const GALLERY_KEY = 'dream3d.gallery.v1';
function loadGallery() {
  try { return JSON.parse(localStorage.getItem(GALLERY_KEY) || '[]'); } catch (e) { return []; }
}
function writeGallery(list) {
  try { localStorage.setItem(GALLERY_KEY, JSON.stringify(list)); return true; } catch (e) {
    toast('저장 공간이 가득 찼어요. 오래된 작품을 지워 주세요.', 'warn'); return false;
  }
}
function canvasThumb(canvas, maxSize, type, q) {
  try {
    const c = document.createElement('canvas');
    const s = Math.min(1, maxSize / Math.max(canvas.width, canvas.height));
    c.width = Math.max(1, Math.round(canvas.width * s));
    c.height = Math.max(1, Math.round(canvas.height * s));
    const x = c.getContext('2d');
    if (type === 'image/jpeg') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL(type, q);
  } catch (e) { return null; }
}
function saveCurrentToGallery() {
  const list = loadGallery();
  const entry = {
    id: 'g' + Date.now().toString(36),
    savedAt: new Date().toISOString(),
    title: state.title || '제목 없는 작품',
    nickname: state.nickname || '',
    payload: serializeState(),
    thumb: canvasThumb(sketchCanvas, 240, 'image/png'),
    drawImg: canvasThumb(sketchCanvas, 560, 'image/png'),
    photoImg: hasPhoto ? canvasThumb(photoCanvas, 560, 'image/jpeg', 0.78) : null,
  };
  list.unshift(entry);
  while (list.length > 30) list.pop();
  if (writeGallery(list)) toast(`“${entry.title}”을(를) 이 기기에 저장했어요!`, 'good');
  renderGallery();
}
function renderGallery() {
  const wrap = $('#gallery-list'); if (!wrap) return;
  const list = loadGallery();
  if (!list.length) { wrap.innerHTML = '<p class="hint">아직 저장한 작품이 없어요. 위의 “지금 작품 저장하기”를 눌러 보세요.</p>'; return; }
  wrap.innerHTML = '';
  for (const g of list) {
    const card = document.createElement('div');
    card.className = 'gallery-card';
    const when = new Date(g.savedAt);
    const whenStr = `${when.getMonth() + 1}월 ${when.getDate()}일 ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
    card.innerHTML = `${g.thumb ? `<img alt="" src="${g.thumb}">` : '<div style="width:56px;height:56px;border-radius:9px;background:#e6edf8;display:grid;place-items:center;font-size:22px">🧊</div>'}`
      + `<div class="g-info"><div class="g-title">${esc(g.title)}</div><div class="g-meta">${esc(g.nickname || '닉네임 없음')} · ${whenStr} · 부품 ${g.payload?.p?.length || 0}개</div></div>`
      + `<button class="mini-btn" data-load="${g.id}" type="button">불러오기</button>`
      + `<button class="mini-btn danger" data-del="${g.id}" type="button">삭제</button>`;
    wrap.appendChild(card);
  }
}
async function loadGalleryEntry(id) {
  const list = loadGallery();
  const g = list.find(x => x.id === id);
  if (!g) return;
  pushUndo();
  state.fromShare = false;
  $('#share-banner').hidden = true;
  applyPayload(g.payload);
  // 그림·사진 복원
  sctx.clearRect(0, 0, SW, SH);
  sketchUndoStack = [];
  if (g.drawImg) { try { await drawDataUrlOn(sctx, g.drawImg); } catch (e) { /* noop */ } }
  hasPhoto = !!g.photoImg;
  pctx.clearRect(0, 0, SW, SH);
  if (g.photoImg) {
    try {
      await drawDataUrlOn(pctx, g.photoImg);
      photoImgEl.src = g.photoImg; photoImgEl.hidden = false; $('#btn-photo-remove').hidden = false;
    } catch (e) { hasPhoto = false; }
  } else {
    photoImgEl.removeAttribute('src'); photoImgEl.hidden = true; $('#btn-photo-remove').hidden = true;
  }
  closeModals();
  toast(`“${g.title}”을(를) 불러왔어요!`, 'good');
}
function delGalleryEntry(id) {
  if (!window.confirm('이 작품을 이 기기 목록에서 삭제할까요?')) return;
  const list = loadGallery().filter(x => x.id !== id);
  writeGallery(list);
  renderGallery();
  toast('삭제했어요.');
}
function drawDataUrlOn(ctx, dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { ctx.clearRect(0, 0, SW, SH); ctx.drawImage(img, 0, 0, SW, SH); resolve(); };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

/* ---------------------------------------------------------
   17. PNG 사진 저장
   --------------------------------------------------------- */
function exportPNG() {
  if (!THREE_OK) return;
  try {
    const canvas = renderer.domElement;
    const stageEl = $('#stage');
    const prevW = stageEl.clientWidth, prevH = stageEl.clientHeight;
    const prevSelVis = selHelper.visible;
    selHelper.visible = false;
    // 2배 해상도로 선명하게
    renderer.setPixelRatio(1);
    renderer.setSize(prevW * 2, prevH * 2, false);
    camera.aspect = (prevW * 2) / (prevH * 2);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    canvas.toBlob(blob => {
      if (blob) {
        const a = document.createElement('a');
        const safe = (state.title || '상상3D').replace(/[\\/:*?"<>|]/g, '').trim() || '상상3D';
        a.href = URL.createObjectURL(blob);
        a.download = safe + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('3D 사진(PNG)을 저장했어요! 패들렛·수업 화면에 붙여 보세요.', 'good');
      }
      // 원래 크기 복원
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(prevW, prevH, false);
      camera.aspect = prevW / prevH;
      camera.updateProjectionMatrix();
      selHelper.visible = prevSelVis;
    }, 'image/png');
  } catch (err) {
    console.warn('export failed', err);
    toast('사진 저장에 실패했어요. 다시 한 번 눌러 보세요.', 'warn');
  }
}

/* ---------------------------------------------------------
   18. 모달 · 탭 · 기타 UI 연결
   --------------------------------------------------------- */
function openModal(sel) { const m = $(sel); if (m) m.hidden = false; }
function closeModals() { $$('.modal-backdrop').forEach(m => { if (m.id !== 'fallback') m.hidden = true; }); }

function bindUI() {
  // 탭
  $$('.tabs .tab').forEach(t => t.addEventListener('click', () => {
    $$('.tabs .tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.tab-body').forEach(b => b.classList.toggle('active', b.id === 'tab-' + t.dataset.tab));
  }));

  // 상단 필드
  $('#title-input').addEventListener('input', e => { state.title = e.target.value; });
  $('#nickname-input').addEventListener('input', e => { state.nickname = e.target.value; });
  $('#reflection-input').addEventListener('input', e => { state.reflection = e.target.value; });

  // 상단 버튼
  $('#btn-guide').addEventListener('click', () => openModal('#modal-guide'));
  $('#btn-share').addEventListener('click', makeShareLink);
  $('#btn-png').addEventListener('click', exportPNG);
  $('#btn-gallery').addEventListener('click', () => { renderGallery(); openModal('#modal-gallery'); });
  $('#btn-copy-link').addEventListener('click', copyShareLink);
  $('#btn-remix').addEventListener('click', remix);
  $('#btn-save-current').addEventListener('click', saveCurrentToGallery);

  // 모달 닫기
  $$('.modal-backdrop').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.hidden = true; });
  });
  $$('[data-close]').forEach(b => b.addEventListener('click', () => { const m = b.closest('.modal-backdrop'); if (m) m.hidden = true; }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModals(); });

  // 갤러리 목록 클릭(위임)
  $('#gallery-list').addEventListener('click', e => {
    const load = e.target.closest('[data-load]');
    if (load) { loadGalleryEntry(load.dataset.load); return; }
    const del = e.target.closest('[data-del]');
    if (del) delGalleryEntry(del.dataset.del);
  });

  // 예시 칩
  const chips = $('#example-chips');
  chips.innerHTML = '';
  for (const ex of EXAMPLE_CHIPS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = ex;
    b.addEventListener('click', () => {
      $('#design-text').value = ex;
      const prev = state.mode;
      setMode('text');
      build3D();
      setMode(prev);
    });
    chips.appendChild(b);
  }
  // 명령 칩
  const cchips = $('#cmd-chips');
  cchips.innerHTML = '';
  for (const c of CMD_CHIPS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = c;
    b.addEventListener('click', () => { $('#cmd-input').value = c; applyCommand(c); });
    cchips.appendChild(b);
  }

  // 모드 세그먼트
  $('#mode-seg').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]'); if (!b) return;
    setMode(b.dataset.mode);
  });

  // 3D로 만들기
  $('#btn-build').addEventListener('click', build3D);
  // 마이크
  attachMic($('#mic-design'), $('#design-text'));
  attachMic($('#cmd-mic'), $('#cmd-input'));
  // 명령 실행
  $('#cmd-run').addEventListener('click', () => {
    const v = $('#cmd-input').value;
    applyCommand(v);
    $('#cmd-input').value = '';
  });
  $('#cmd-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value; applyCommand(v); e.target.value = ''; }
  });

  // 부품 추가 버튼
  const addGrid = $('#add-grid');
  addGrid.innerHTML = '';
  for (const [key, def] of Object.entries(ADD_DEFS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'add-btn'; b.dataset.add = key;
    b.innerHTML = `<span class="ic" aria-hidden="true">${def.ic}</span><span>${esc(def.label)}</span>`;
    b.addEventListener('click', () => {
      pushUndo();
      const created = addPartByKey(key, { count: 1 });
      if (created && created[0]) {
        selectedId = created[0].id;
        syncAll();
        toast(`${def.label}을(를) 추가했어요! 인스펙터에서 색·크기를 바꿔 보세요.`, 'good');
      }
    });
    addGrid.appendChild(b);
  }

  // 되돌리기/다시 실행
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-redo').addEventListener('click', redo);

  // 뷰 버튼
  $('#view-btns').addEventListener('click', e => {
    const b = e.target.closest('.view-btn'); if (!b) return;
    setView(b.dataset.view);
  });
  // 조명
  $('#light-select').addEventListener('change', e => applyLighting(e.target.value));
  // 자동 회전
  $('#auto-rotate').addEventListener('change', e => { if (THREE_OK) controls.autoRotate = e.target.checked; });

  window.addEventListener('hashchange', async () => {
    if ((location.hash || '').startsWith('#d=')) await tryLoadFromHash();
  });
}

function setMode(mode) {
  state.mode = mode;
  $$('#mode-seg button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
}

/* ---------------------------------------------------------
   19. 예제 · 전체 동기화 · 시작
   --------------------------------------------------------- */
function syncAll() {
  syncScene();
  renderPartsList();
  updateInspector();
  updateUndoButtons();
}

function loadExample() {
  const exText = '태양광 패널과 깃발이 있는 친환경 나무집, 굴뚝과 창문';
  state.title = '친환경 나무집';
  state.nickname = '상상 3D 공작소';
  state.reflection = '';
  state.lighting = '교실';
  state.parts = buildFromText(exText, '');
  selectedId = null;
  $('#title-input').value = state.title;
  $('#nickname-input').value = state.nickname;
  $('#design-text').value = '태양광 패널과 깃발이 있는 나무집';
}

let clockLast = 0;
function animate(t) {
  requestAnimationFrame(animate);
  if (!THREE_OK) return;
  const now = (typeof t === 'number' ? t : performance.now()) / 1000;
  const dt = Math.min(0.05, now - clockLast || 0.016);
  clockLast = now;
  if (camTween) {
    camTween.t += dt / camTween.dur;
    const k = camTween.t >= 1 ? 1 : 1 - Math.pow(1 - camTween.t, 3);
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, k);
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, k);
    if (camTween.t >= 1) camTween = null;
  }
  controls.update();
  if (selectedId) {
    const entry = partEntries.get(selectedId);
    if (entry) { entry.group.updateMatrixWorld(true); selHelper.setFromObject(entry.group); selHelper.visible = true; }
    else selHelper.visible = false;
  } else selHelper.visible = false;
  renderer.render(scene, camera);
}

async function main() {
  try {
    buildInspectorDOM();
    bindUI();
    bindInspectorEvents();
    initSketch();
    const ok = initThree();
    if (ok) {
      const fromHash = await tryLoadFromHash();
      if (!fromHash) loadExample();
      applyLighting(state.lighting);
      setView('입체', true);
      syncAll();
      requestAnimationFrame(animate);
    } else {
      syncAll();
    }
    const fb = $('#fallback'); if (fb && ok) fb.hidden = true;
  } catch (err) {
    console.error('초기화 오류', err);
    const fb = $('#fallback');
    if (fb) {
      fb.hidden = false;
      const h = $('h2', fb);
      if (h) h.textContent = '😢 3D 화면을 준비하다가 문제가 생겼어요';
    }
    return;
  }
  window.__DREAM3D_READY__ = true;
  window.__dream3d = {
    state, buildFromText, applyCommand, build3D, selectPart, syncAll, serializeState, encodeShare, decodeShare,
    errors: () => window.__dream3dErrors.slice(),
    drawTestSketch() {
      sctx.clearRect(0, 0, SW, SH);
      sctx.save();
      // 지붕
      sctx.fillStyle = '#e63946';
      sctx.beginPath(); sctx.moveTo(280, 120); sctx.lineTo(470, 250); sctx.lineTo(90, 250); sctx.closePath(); sctx.fill();
      // 몸통
      sctx.fillStyle = '#f4c430';
      sctx.fillRect(120, 250, 320, 230);
      // 문
      sctx.fillStyle = '#8a5a34';
      sctx.fillRect(245, 340, 70, 140);
      // 창문
      sctx.fillStyle = '#2f6fed';
      sctx.fillRect(150, 285, 65, 65);
      sctx.fillRect(345, 285, 65, 65);
      sctx.restore();
      return true;
    },
  };
}

main();
