import './style.css';
import { COLORWAYS, LAYERS, SWITCHES, TECH_SPECS } from './data/keyboardSpec.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { KeyboardScene } from './scene/KeyboardScene.js';

// ---------- Application State ----------
const state = {
  colorway: 'obsidian',
  switchId: 'amber',
  preset: 'hero',
  explode: 0,
  xray: false,
  activeLayer: 'keycaps',
  volumePct: 72,
  autoTyping: false,
  autoTimer: null,
};

const sound = new SoundEngine();

// ---------- DOM Elements ----------
const siteNav = document.getElementById('siteNav');
const heroStage = document.getElementById('stage');
const canvasMount = document.getElementById('canvasMount');

const hudKey = document.getElementById('hudKey');
const hudSwitch = document.getElementById('hudSwitch');
const hudVolume = document.getElementById('hudVolume');

const colorwaySwatchesEl = document.getElementById('colorwaySwatches');
const cameraPresetsEl = document.getElementById('cameraPresets');
const explodeSlider = document.getElementById('explodeSlider');
const explodePercent = document.getElementById('explodePercent');
const explodeToggleBtn = document.getElementById('explodeToggleBtn');
const xrayToggleBtn = document.getElementById('xrayToggleBtn');

const autoTypeBtn = document.getElementById('autoTypeBtn');
const autoTypeLabel = document.getElementById('autoTypeLabel');
const muteBtn = document.getElementById('muteBtn');
const soundOnIcon = document.getElementById('soundOnIcon');
const soundOffIcon = document.getElementById('soundOffIcon');

const layerListEl = document.getElementById('layerList');
const anatomySvg = document.getElementById('anatomySvg');
const bpTitle = document.getElementById('bpTitle');
const bpDesc = document.getElementById('bpDesc');
const inspectExplodedBtn = document.getElementById('inspectExplodedBtn');

const switchSelectorEl = document.getElementById('switchSelector');
const curveSwitchName = document.getElementById('curveSwitchName');
const metricActForce = document.getElementById('metricActForce');
const metricActTravel = document.getElementById('metricActTravel');
const metricTotalTravel = document.getElementById('metricTotalTravel');
const curveLine = document.getElementById('curveLine');
const curveArea = document.getElementById('curveArea');
const curveDot = document.getElementById('curveDot');
const curveDotLabel = document.getElementById('curveDotLabel');
const curveGradStop = document.getElementById('curveGradStop');

const typingPad = document.getElementById('typingPad');
const spectrumCanvas = document.getElementById('spectrumCanvas');
const testAlphaBtn = document.getElementById('testAlphaBtn');
const testSpaceBtn = document.getElementById('testSpaceBtn');
const testPhraseBtn = document.getElementById('testPhraseBtn');

const specTableEl = document.getElementById('specTable');
const summaryColorway = document.getElementById('summaryColorway');
const summarySwitch = document.getElementById('summarySwitch');
const jumpWeightBtn = document.getElementById('jumpWeightBtn');

// ---------- Mount 3D Studio Scene ----------
const studioScene = new KeyboardScene(canvasMount, {
  onKeyPress(keyInfo) {
    sound.playKeyDown(keyInfo);
    updateKeyHud(keyInfo);
  },
  onKeyRelease(keyInfo) {
    sound.playKeyUp(keyInfo);
  },
  onKnobTurn(dir) {
    sound.playKnobDetent(dir);
    state.volumePct = Math.max(10, Math.min(100, state.volumePct + dir * 4));
    sound.setVolume(state.volumePct / 100);
    hudVolume.textContent = sound.muted ? 'MUTED' : `VOL ${state.volumePct}%`;
    hudKey.textContent = 'ENCODER · +1 STEP';
  },
});

function updateKeyHud(keyInfo) {
  const display = keyInfo.code === 'Space' ? 'SPACE' : keyInfo.label || keyInfo.code;
  hudKey.textContent = `${display} · ${keyInfo.w}U`;
}

// ---------- Colorway Controls ----------
function renderColorways() {
  colorwaySwatchesEl.innerHTML = Object.values(COLORWAYS)
    .map(
      (cw) => `
      <button type="button" class="swatch-btn ${cw.id === state.colorway ? 'is-active' : ''}" data-colorway="${cw.id}">
        <span class="swatch-dot" style="background:${cw.swatchPrimary}; --dot-accent:${cw.swatchAccent};"></span>
        <span>${cw.name}</span>
      </button>
    `
    )
    .join('');

  colorwaySwatchesEl.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => selectColorway(btn.dataset.colorway));
  });
}

function selectColorway(id) {
  const cw = COLORWAYS[id];
  if (!cw) return;
  state.colorway = id;

  studioScene.keyboard.setColorway(id);
  studioScene.setStageTone(cw.stageTone);

  heroStage.dataset.stageTone = cw.stageTone;
  siteNav.dataset.stageTone = cw.stageTone;
  heroStage.style.setProperty('--stage-top', cw.stageBgTop);
  heroStage.style.setProperty('--stage-bottom', cw.stageBgBottom);

  colorwaySwatchesEl.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.colorway === id);
  });

  summaryColorway.textContent = `${cw.name} · ${cw.enName}`;
}

// ---------- Camera Preset Controls ----------
cameraPresetsEl.querySelectorAll('.chip-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.preset;
    state.preset = preset;
    cameraPresetsEl.querySelectorAll('.chip-btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    studioScene.flyToPreset(preset);
  });
});

// ---------- Exploded View & X-Ray Controls ----------
function setExplodeValue(pct, flyIfNeeded = false) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  state.explode = clamped;
  explodeSlider.value = String(clamped);
  explodePercent.textContent = `${clamped}%`;
  explodeToggleBtn.classList.toggle('is-active', clamped > 10);
  explodeToggleBtn.textContent = clamped > 10 ? '复原' : '拆解';

  studioScene.keyboard.setExplode(clamped / 100);
  if (flyIfNeeded) {
    studioScene.flyToPreset(clamped > 10 ? 'exploded' : 'hero');
  }
}

explodeSlider.addEventListener('input', (e) => {
  setExplodeValue(Number(e.target.value), false);
});

explodeToggleBtn.addEventListener('click', () => {
  const next = state.explode > 10 ? 0 : 88;
  setExplodeValue(next, true);
});

xrayToggleBtn.addEventListener('click', () => {
  state.xray = !state.xray;
  xrayToggleBtn.classList.toggle('is-active', state.xray);
  studioScene.keyboard.setKeycapXray(state.xray);
});

// ---------- Seven-Layer Structural Anatomy Section ----------
function renderLayerAnatomy() {
  layerListEl.innerHTML = LAYERS.map(
    (l) => `
      <button type="button" class="layer-item ${l.id === state.activeLayer ? 'is-active' : ''}" data-layer="${l.id}">
        <span class="layer-num">${l.index}</span>
        <div>
          <div class="layer-title-row">
            <span class="layer-name">${l.name}</span>
            <span class="layer-en">${l.en}</span>
          </div>
          <p class="layer-summary">${l.summary}</p>
        </div>
      </button>
    `
  ).join('');

  layerListEl.querySelectorAll('.layer-item').forEach((item) => {
    item.addEventListener('mouseenter', () => focusLayer(item.dataset.layer));
    item.addEventListener('click', () => focusLayer(item.dataset.layer));
  });

  anatomySvg.querySelectorAll('.bp-layer').forEach((g) => {
    g.addEventListener('mouseenter', () => focusLayer(g.dataset.layer));
    g.addEventListener('click', () => focusLayer(g.dataset.layer));
  });

  focusLayer('keycaps');
}

function focusLayer(layerId) {
  const layer = LAYERS.find((l) => l.id === layerId);
  if (!layer) return;
  state.activeLayer = layerId;

  anatomySvg.classList.add('has-focus');
  anatomySvg.querySelectorAll('.bp-layer').forEach((g) => {
    g.classList.toggle('is-active', g.dataset.layer === layerId);
  });

  layerListEl.querySelectorAll('.layer-item').forEach((el) => {
    el.classList.toggle('is-active', el.dataset.layer === layerId);
  });

  bpTitle.textContent = `${layer.index} · ${layer.name}`;
  bpDesc.textContent = layer.summary;
}

inspectExplodedBtn.addEventListener('click', () => {
  document.getElementById('stage').scrollIntoView({ behavior: 'smooth' });
  setExplodeValue(90, true);
});

// ---------- Switch Acoustic Lab & Force-Travel Curve ----------
function renderSwitchCards() {
  switchSelectorEl.innerHTML = Object.values(SWITCHES)
    .map(
      (sw) => `
      <button
        type="button"
        class="switch-card ${sw.id === state.switchId ? 'is-active' : ''}"
        style="--sw-color:${sw.stemColor};"
        data-switch="${sw.id}"
      >
        <div class="switch-card-head">
          <div class="switch-title-wrap">
            <span class="switch-stem-badge"></span>
            <h3>${sw.name}</h3>
          </div>
          <span class="switch-tag">${sw.tag}</span>
        </div>
        <div class="switch-meta">${sw.type} · ${sw.actuationForce} / ${sw.totalTravel}</div>
        <p>${sw.description}</p>
      </button>
    `
    )
    .join('');

  switchSelectorEl.querySelectorAll('.switch-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectSwitch(card.dataset.switch);
      // Play a clean sample tap when switching switch profiles
      sound.playKeyDown({ code: 'KeyF', w: 1 });
    });
  });
}

function selectSwitch(switchId) {
  const sw = SWITCHES[switchId];
  if (!sw) return;
  state.switchId = switchId;

  studioScene.keyboard.setSwitch(switchId);
  sound.setSwitchType(switchId);

  switchSelectorEl.querySelectorAll('.switch-card').forEach((c) => {
    c.classList.toggle('is-active', c.dataset.switch === switchId);
  });

  // Update HUD & Build Summary
  hudSwitch.textContent = `${sw.name} · ${sw.actuationForce}`;
  summarySwitch.textContent = `${sw.name} · ${sw.actuationForce}`;

  // Update Force-Travel Curve SVG
  curveSwitchName.textContent = `${sw.name} · ${sw.enName}`;
  metricActForce.textContent = sw.actuationForce;
  metricActTravel.textContent = sw.actuationTravel;
  metricTotalTravel.textContent = sw.totalTravel;

  const mapX = (mm) => 48 + (mm / 4.0) * 404;
  const mapY = (gf) => 180 - (gf / 80) * 150;

  const pts = sw.curvePoints.map(([mm, gf]) => [mapX(mm), mapY(gf)]);
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev[0] + curr[0]) / 2).toFixed(1);
    d += ` Q ${prev[0].toFixed(1)} ${prev[1].toFixed(1)}, ${midX} ${((prev[1] + curr[1]) / 2).toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;

  const areaD = `${d} L ${last[0].toFixed(1)} 180 L ${pts[0][0].toFixed(1)} 180 Z`;

  curveLine.setAttribute('d', d);
  curveLine.setAttribute('stroke', sw.stemColor);
  curveArea.setAttribute('d', areaD);
  curveGradStop.setAttribute('stop-color', sw.stemColor);

  const actMm = parseFloat(sw.actuationTravel);
  const actGf = parseFloat(sw.actuationForce);
  const dotX = mapX(actMm);
  const dotY = mapY(actGf);
  curveDot.setAttribute('cx', dotX.toFixed(1));
  curveDot.setAttribute('cy', dotY.toFixed(1));
  curveDot.setAttribute('fill', sw.stemColor);
  curveDotLabel.setAttribute('text-anchor', 'end');
  curveDotLabel.setAttribute('x', (dotX - 10).toFixed(1));
  curveDotLabel.setAttribute('y', Math.max(24, dotY - 12).toFixed(1));
  curveDotLabel.textContent = `触发 ${sw.actuationTravel} · ${sw.actuationForce}`;
}

// ---------- Physical Keyboard Live Sync ----------
const heldKeys = new Set();

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const code = e.code;
  heldKeys.add(code);

  const keyInfo = studioScene.keyboard.pressKey(code);
  if (keyInfo) {
    sound.playKeyDown(keyInfo);
    updateKeyHud(keyInfo);
  } else if (document.activeElement === typingPad) {
    sound.playKeyDown({ code, w: 1 });
  }
});

window.addEventListener('keyup', (e) => {
  const code = e.code;
  if (!heldKeys.has(code)) return;
  heldKeys.delete(code);

  const entry = studioScene.keyboard.keyEntries.get(code);
  studioScene.keyboard.releaseKey(code);
  if (entry) {
    sound.playKeyUp(entry.key);
  }
});

// ---------- Auto-Typing Demo Sequence ----------
const DEMO_SEQUENCE = [
  'KeyM', 'KeyE', 'KeyR', 'KeyI', 'KeyD', 'KeyI', 'KeyA', 'KeyN', 'Space',
  'Digit6', 'Digit5', 'Space',
  'KeyC', 'KeyR', 'KeyA', 'KeyF', 'KeyT', 'KeyE', 'KeyD', 'Space',
  'KeyF', 'KeyO', 'KeyR', 'Space',
  'KeyT', 'KeyA', 'KeyC', 'KeyT', 'KeyI', 'KeyL', 'KeyE', 'Space',
  'KeyP', 'KeyE', 'KeyA', 'KeyC', 'KeyE', 'Enter',
];

function triggerVirtualTap(code, holdMs = 82) {
  const info = studioScene.keyboard.pressKey(code);
  if (!info) return;
  sound.playKeyDown(info);
  updateKeyHud(info);
  setTimeout(() => {
    studioScene.keyboard.releaseKey(code);
    sound.playKeyUp(info);
  }, holdMs);
}

function toggleAutoType() {
  state.autoTyping = !state.autoTyping;
  autoTypeBtn.classList.toggle('is-active', state.autoTyping);
  autoTypeLabel.textContent = state.autoTyping ? '停止试打' : '自动试打';

  if (!state.autoTyping) {
    clearTimeout(state.autoTimer);
    state.autoTimer = null;
    return;
  }

  let idx = 0;
  const step = () => {
    if (!state.autoTyping) return;
    const code = DEMO_SEQUENCE[idx % DEMO_SEQUENCE.length];
    triggerVirtualTap(code, 76);
    idx += 1;
    const delay = code === 'Space' ? 190 : code === 'Enter' ? 480 : 105 + Math.random() * 65;
    state.autoTimer = setTimeout(step, delay);
  };
  step();
}

autoTypeBtn.addEventListener('click', toggleAutoType);

// Quick acoustic lab buttons
testAlphaBtn.addEventListener('click', () => {
  const chord = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'];
  chord.forEach((c, i) => setTimeout(() => triggerVirtualTap(c, 70), i * 110));
});

testSpaceBtn.addEventListener('click', () => {
  [0, 220, 440].forEach((ms) => setTimeout(() => triggerVirtualTap('Space', 90), ms));
});

testPhraseBtn.addEventListener('click', () => {
  const sample = 'MERIDIAN 65 — PRECISION TACTILE ACOUSTICS';
  typingPad.value = '';
  const codes = [
    'KeyM', 'KeyE', 'KeyR', 'KeyI', 'KeyD', 'KeyI', 'KeyA', 'KeyN', 'Space',
    'Digit6', 'Digit5', 'Space', 'Minus', 'Space',
    'KeyP', 'KeyR', 'KeyE', 'KeyC', 'KeyI', 'KeyS', 'KeyI', 'KeyO', 'KeyN', 'Space',
    'KeyT', 'KeyA', 'KeyC', 'KeyT', 'KeyI', 'KeyL', 'KeyE', 'Space',
    'KeyA', 'KeyC', 'KeyO', 'KeyU', 'KeyS', 'KeyT', 'KeyI', 'KeyC', 'KeyS',
  ];
  codes.forEach((code, i) => {
    setTimeout(() => {
      triggerVirtualTap(code, 68);
      typingPad.value = sample.slice(0, i + 1);
    }, i * 85);
  });
});

// Mute toggle
muteBtn.addEventListener('click', () => {
  const nextMuted = !sound.muted;
  sound.setMuted(nextMuted);
  soundOnIcon.hidden = nextMuted;
  soundOffIcon.hidden = !nextMuted;
  hudVolume.textContent = nextMuted ? 'MUTED' : `VOL ${state.volumePct}%`;
});

// ---------- Live Acoustic Spectrum Canvas ----------
const specCtx = spectrumCanvas.getContext('2d');
const freqBins = new Uint8Array(64);

function drawSpectrum() {
  requestAnimationFrame(drawSpectrum);
  const w = spectrumCanvas.width;
  const h = spectrumCanvas.height;
  specCtx.clearRect(0, 0, w, h);

  sound.getSpectrum(freqBins);
  const swColor = SWITCHES[state.switchId]?.stemColor || '#d98a36';

  const barCount = 44;
  const gap = 4;
  const barW = (w - gap * (barCount - 1)) / barCount;

  for (let i = 0; i < barCount; i++) {
    const val = freqBins[i] / 255;
    const barH = Math.max(3, val * (h - 8));
    const x = i * (barW + gap);
    const y = h - barH;
    specCtx.fillStyle = val > 0.04 ? swColor : 'rgba(237, 234, 227, 0.14)';
    specCtx.fillRect(x, y, barW, barH);
  }
}
drawSpectrum();

// ---------- Specs Table & Navigation Scroll ----------
function renderSpecs() {
  specTableEl.innerHTML = TECH_SPECS.map(
    (s) => `
      <div class="spec-row">
        <dt>${s.label}</dt>
        <dd>${s.value}</dd>
      </div>
    `
  ).join('');
}

jumpWeightBtn.addEventListener('click', () => {
  document.getElementById('stage').scrollIntoView({ behavior: 'smooth' });
  setExplodeValue(0, false);
  studioScene.flyToPreset('weight');
  cameraPresetsEl.querySelectorAll('.chip-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.preset === 'weight');
  });
});

window.addEventListener(
  'scroll',
  () => {
    siteNav.classList.toggle('is-scrolled', window.scrollY > heroStage.clientHeight - 90);
  },
  { passive: true }
);

// ---------- Boot ----------
renderColorways();
renderLayerAnatomy();
renderSwitchCards();
renderSpecs();
selectColorway('obsidian');
selectSwitch('amber');
