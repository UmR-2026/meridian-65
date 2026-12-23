import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { KeyboardModel } from './KeyboardModel.js';

export const CAMERA_PRESETS = {
  hero: {
    pos: [12.4, 13.8, 20.6],
    target: [0, 0.65, 0.35],
  },
  top: {
    pos: [0, 27.2, 3.0],
    target: [0, 0.35, 0.45],
  },
  side: {
    pos: [-22.0, 3.8, 9.2],
    target: [0, 0.55, 0.2],
  },
  weight: {
    pos: [5.2, -16.8, -20.8],
    target: [0, 0.1, -0.35],
  },
  knob: {
    pos: [13.2, 6.4, 2.4],
    target: [6.4, 1.0, -1.6],
  },
  exploded: {
    pos: [16.8, 10.6, 25.4],
    target: [0, 1.35, 0.25],
  },
};

export class KeyboardScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 120);
    this.camera.position.set(...CAMERA_PRESETS.hero.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Studio softbox reflections via procedural RoomEnvironment (no external HDR needed)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this._setupLighting();
    this._setupFloor();

    // Build the 7-layer MERIDIAN 65 mechanical keyboard
    this.keyboard = new KeyboardModel('obsidian', 'amber');
    this.scene.add(this.keyboard.root);

    // Smooth damped OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 42;
    this.controls.maxPolarAngle = Math.PI * 0.92; // Allow orbiting underneath to see brass weight!
    this.controls.minPolarAngle = 0.08;
    this.controls.target.set(...CAMERA_PRESETS.hero.target);
    this.controls.update();

    // Camera transition state
    this.camAnim = null;
    this.controls.addEventListener('start', () => {
      // Cancel preset flight if user grabs orbit manually
      this.camAnim = null;
    });

    // Raycasting for direct 3D key clicking & rotary knob interaction
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };
    this.activeClickedKey = null;
    this.isHoveringInteractive = false;

    this._bindPointerEvents();

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this._onResize());
    this.resizeObserver.observe(container);

    // Animation loop
    this.clock = new THREE.Clock();
    this._raf = null;
    this._animate();
  }

  _setupLighting() {
    // Soft architectural ambient fill
    const hemi = new THREE.HemisphereLight('#fffdf8', '#8d8880', 0.65);
    this.scene.add(hemi);

    // Primary overhead-front studio softbox key light (casts soft grounded contact shadow)
    const keyLight = new THREE.DirectionalLight('#fff8ee', 2.05);
    keyLight.position.set(7.5, 15.5, 9.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    const d = 12.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.radius = 4;
    this.scene.add(keyLight);

    // Cool architectural rim light catching CNC top bevels & aluminum edges
    const rimLight = new THREE.DirectionalLight('#d8e6ff', 1.15);
    rimLight.position.set(-11, 8, -10);
    this.scene.add(rimLight);

    // Warm under-fill bounce light so the engraved brass weight gleams when inspecting bottom view
    const underLight = new THREE.DirectionalLight('#ffe4bc', 0.72);
    underLight.position.set(3, -10, -6);
    this.scene.add(underLight);
  }

  _setupFloor() {
    // Invisible shadow-catching studio cyclorama floor
    const floorGeo = new THREE.PlaneGeometry(60, 60);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.ShadowMaterial({
      opacity: 0.24,
      color: new THREE.Color('#14120f'),
    });
    this.floor = new THREE.Mesh(floorGeo, this.floorMat);
    this.floor.position.y = 0.0;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
  }

  _bindPointerEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointermove', (e) => {
      const hit = this._raycast(e);
      const hovering = Boolean(hit);
      if (hovering !== this.isHoveringInteractive) {
        this.isHoveringInteractive = hovering;
        dom.style.cursor = hovering ? 'pointer' : 'grab';
      }
    });

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };

      const hit = this._raycast(e);
      if (!hit) return;

      if (hit.object.userData?.isKnob) {
        this.keyboard.rotateKnob(1);
        this.keyboard.pressKnob();
        this.callbacks.onKnobTurn?.(1);
        return;
      }

      const code = hit.object.userData?.keyCode;
      if (code) {
        this.activeClickedKey = code;
        const info = this.keyboard.pressKey(code);
        if (info) {
          this.callbacks.onKeyPress?.(info);
        }
      }
    });

    window.addEventListener('pointerup', () => {
      if (this.activeClickedKey) {
        const code = this.activeClickedKey;
        const entry = this.keyboard.keyEntries.get(code);
        this.keyboard.releaseKey(code);
        if (entry) {
          this.callbacks.onKeyRelease?.(entry.key);
        }
        this.activeClickedKey = null;
      }
    });
  }

  _raycast(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets = [...this.keyboard.knobMeshes, ...this.keyboard.interactiveMeshes];
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0] : null;
  }

  setStageTone(tone) {
    this.floorMat.opacity = tone === 'dark' ? 0.44 : 0.22;
    this.renderer.toneMappingExposure = tone === 'dark' ? 1.18 : 1.1;
  }

  flyToPreset(presetName, duration = 0.85) {
    const preset = CAMERA_PRESETS[presetName];
    if (!preset) return;
    this.camAnim = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...preset.pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      elapsed: 0,
      duration,
    };
  }

  _onResize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    this._raf = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Smooth camera preset flight (cubic ease-in-out)
    if (this.camAnim) {
      this.camAnim.elapsed += dt;
      const t = Math.min(1, this.camAnim.elapsed / this.camAnim.duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.camera.position.lerpVectors(this.camAnim.startPos, this.camAnim.endPos, eased);
      this.controls.target.lerpVectors(this.camAnim.startTarget, this.camAnim.endTarget, eased);

      if (t >= 1) {
        this.camAnim = null;
      }
    }

    // Subtle organic hover breathing only when exploded
    if (this.keyboard.explodeCurrent > 0.05) {
      this.keyboard.root.position.y = Math.sin(elapsed * 1.4) * 0.06 * this.keyboard.explodeCurrent;
    } else {
      this.keyboard.root.position.y = THREE.MathUtils.lerp(this.keyboard.root.position.y, 0, dt * 6);
    }

    this.keyboard.update(dt, elapsed);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
  }
}
