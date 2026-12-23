import * as THREE from 'three';
import { buildKeyLayout, COLORWAYS, LAYERS, SWITCHES } from '../data/keyboardSpec.js';
import {
  createBrushedMetalTexture,
  createKeycapTopTexture,
  createPCBTexture,
} from './KeycapTexture.js';

// Unit scale: 1U = 1.0 world unit (19.05mm real-world)
const U = 1.0;
const KEY_GAP = 0.085;
const GRID_COLS = 16;
const GRID_ROWS = 5;
const MATRIX_W = GRID_COLS * U;
const MATRIX_D = GRID_ROWS * U;

// Case dimensions with authentic architectural bezel proportions
const BEZEL_X = 0.52;
const BEZEL_TOP = 0.52;
const BEZEL_BOTTOM = 0.48;
const CASE_W = MATRIX_W + BEZEL_X * 2;
const CASE_D = MATRIX_D + BEZEL_TOP + BEZEL_BOTTOM;
const TYPING_TILT = (6.5 * Math.PI) / 180; // 6.5° ergonomic angle

// Build a sculpted Cherry-profile keycap with tapered walls and cylindrical concave top dish.
// Returns { bodyGeo, topCapGeo } so the top face receives an undistorted crisp legend texture.
function createSculptedKeycapGeometries(widthU, profileRow) {
  const baseW = widthU * U - KEY_GAP;
  const baseD = U - KEY_GAP;

  // Cherry profile heights & slight ergonomic top tilt per row
  const rowHeights = { 1: 0.49, 2: 0.42, 3: 0.40, 4: 0.44 };
  const rowTilts = { 1: -0.055, 2: 0.015, 3: 0.055, 4: 0.025 };
  const h = rowHeights[profileRow] || 0.42;
  const tilt = rowTilts[profileRow] || 0;

  const topW = baseW - 0.19;
  const topD = baseD - 0.21;

  // 1. Tapered beveled body (6-sided frustum built cleanly via custom geometry)
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1, 6, 2, 6);
  const pos = bodyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i); // -0.5..0.5
    const ny = pos.getY(i); // -0.5..0.5
    const nz = pos.getZ(i); // -0.5..0.5

    const t = ny + 0.5; // 0 at bottom, 1 at top
    const wAtY = THREE.MathUtils.lerp(baseW, topW, Math.pow(t, 0.85));
    const dAtY = THREE.MathUtils.lerp(baseD, topD, Math.pow(t, 0.85));

    // Soft corner rounding in XZ
    const x = nx * wAtY;
    const z = nz * dAtY;

    // Cylindrical finger scoop dish on top face + ergonomic row tilt
    let y = t * h;
    if (t > 0.95) {
      const scoopX = Math.pow(Math.min(1, Math.abs(nx * 2)), 2);
      const scoopZ = Math.pow(Math.min(1, Math.abs(nz * 2)), 2);
      const dishDepth = widthU > 3 ? 0.018 : 0.032; // gentler dish on spacebar
      const dish = -dishDepth * (1 - scoopX * 0.72 - scoopZ * 0.28);
      y += dish + nz * topD * tilt;
    }

    pos.setXYZ(i, x, y, z);
  }
  bodyGeo.computeVertexNormals();

  // 2. Sculpted top legend cap surface (sits 0.004 above top face with clean planar UV)
  const topGeo = new THREE.PlaneGeometry(topW * 0.985, topD * 0.985, 8, 6);
  topGeo.rotateX(-Math.PI / 2);
  const tPos = topGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const nx = x / (topW * 0.5);
    const nz = z / (topD * 0.5);
    const dishDepth = widthU > 3 ? 0.018 : 0.032;
    const dish = -dishDepth * (1 - Math.min(1, nx * nx) * 0.72 - Math.min(1, nz * nz) * 0.28);
    const y = h + 0.004 + dish + z * tilt;
    tPos.setY(i, y);
  }
  topGeo.computeVertexNormals();

  return { bodyGeo, topGeo };
}

// Creates a rounded rectangle extruded bevel shape for CNC case parts
function createRoundedRectShape(width, height, radius) {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export class KeyboardModel {
  constructor(initialColorway = 'obsidian', initialSwitch = 'amber') {
    this.root = new THREE.Group();
    this.tiltGroup = new THREE.Group();
    this.root.add(this.tiltGroup);

    this.colorwayId = initialColorway;
    this.switchId = initialSwitch;
    this.layout = buildKeyLayout();

    // Animation targets
    this.explodeTarget = 0;
    this.explodeCurrent = 0;
    this.xrayEnabled = false;
    this.knobAngleTarget = 0;
    this.knobAngleCurrent = 0;
    this.knobPressTarget = 0;
    this.knobPressCurrent = 0;
    this.capsLockOn = false;
    this.highlightLayerId = null;

    // Layer groups for authentic 7-layer exploded view
    this.layers = {
      bottomCase: new THREE.Group(),
      pcb: new THREE.Group(),
      plateFoam: new THREE.Group(),
      plate: new THREE.Group(),
      switches: new THREE.Group(),
      topCase: new THREE.Group(),
      keycaps: new THREE.Group(),
    };

    for (const group of Object.values(this.layers)) {
      this.tiltGroup.add(group);
    }

    // Lookup maps for interactive keys & materials
    this.keyEntries = new Map();
    this.interactiveMeshes = [];
    this.knobMeshes = [];
    this.materials = {};

    this._initMaterials();
    this._buildBottomCase();
    this._buildPCB();
    this._buildPlateFoam();
    this._buildPlateAndGaskets();
    this._buildTopCaseAndKnob();
    this._buildSwitchesAndKeycaps();

    // Position keyboard nicely centered above floor at Y=0
    this.tiltGroup.rotation.x = TYPING_TILT;
    this.tiltGroup.position.y = 0.85;
  }

  _initMaterials() {
    const cw = COLORWAYS[this.colorwayId];
    const sw = SWITCHES[this.switchId];

    this.materials.caseTop = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.caseTop),
      metalness: cw.caseMetalness,
      roughness: cw.caseRoughness,
    });

    this.materials.caseBottom = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.caseBottom),
      metalness: cw.caseMetalness,
      roughness: Math.min(0.65, cw.caseRoughness + 0.06),
    });

    this.materials.chamferAccent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.chamferAccent),
      metalness: 0.9,
      roughness: 0.24,
    });

    this.materials.weight = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: createBrushedMetalTexture(cw.weightColor, true),
      metalness: cw.weightMetalness,
      roughness: cw.weightRoughness,
    });

    this.materials.knob = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: createBrushedMetalTexture(cw.knobColor, false),
      metalness: cw.knobMetalness,
      roughness: cw.knobRoughness,
    });

    this.materials.plate = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.plateColor),
      metalness: cw.plateMetalness,
      roughness: cw.plateRoughness,
    });

    this.materials.foam = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1d1e21'),
      metalness: 0.04,
      roughness: 0.92,
    });

    this.materials.gasket = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b8b6b0'),
      metalness: 0.0,
      roughness: 0.65,
      transparent: true,
      opacity: 0.9,
    });

    this.materials.pcb = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: createPCBTexture(cw.pcbColor),
      metalness: 0.25,
      roughness: 0.45,
    });

    this.materials.switchHousing = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(sw.housingColor),
      roughness: 0.28,
      metalness: 0.05,
      transmission: 0.25,
      transparent: true,
      opacity: 0.88,
    });

    this.materials.switchStem = new THREE.MeshStandardMaterial({
      color: new THREE.Color(sw.stemColor),
      roughness: 0.35,
      metalness: 0.08,
    });

    this.materials.ledBar = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.ledColor),
      emissive: new THREE.Color(cw.ledColor),
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    this.materials.darkRubber = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#161719'),
      roughness: 0.88,
      metalness: 0.02,
    });

    this.materials.steel = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cfd4dc'),
      metalness: 0.92,
      roughness: 0.22,
    });

    // Shared keycap body materials per role
    this.materials.keyBodyAlpha = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.keycapAlphaBg),
      roughness: 0.52,
      metalness: 0.04,
      transparent: false,
      opacity: 1,
    });
    this.materials.keyBodyMod = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.keycapModBg),
      roughness: 0.54,
      metalness: 0.04,
      transparent: false,
      opacity: 1,
    });
    this.materials.keyBodyAccent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.keycapAccentBg),
      roughness: 0.48,
      metalness: 0.05,
      transparent: false,
      opacity: 1,
    });
    this.materials.keyBodySpace = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cw.keycapSpaceBg),
      roughness: 0.52,
      metalness: 0.04,
      transparent: false,
      opacity: 1,
    });
  }

  _buildBottomCase() {
    const g = this.layers.bottomCase;

    // Lower CNC monoblock housing with chamfered bevels
    const outerShape = createRoundedRectShape(CASE_W - 0.08, CASE_D - 0.08, 0.24);
    const bottomGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 4,
    });
    bottomGeo.rotateX(Math.PI / 2);
    const bottomMesh = new THREE.Mesh(bottomGeo, this.materials.caseBottom);
    bottomMesh.position.y = -0.06;
    bottomMesh.castShadow = true;
    bottomMesh.receiveShadow = true;
    g.add(bottomMesh);

    // Subtle mid-chassis brass/accent seam strip wrapping all 4 sides (signature architectural highlight)
    const seamShape = createRoundedRectShape(CASE_W - 0.02, CASE_D - 0.02, 0.24);
    const seamGeo = new THREE.ExtrudeGeometry(seamShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    seamGeo.rotateX(Math.PI / 2);
    const seamMesh = new THREE.Mesh(seamGeo, this.materials.chamferAccent);
    seamMesh.position.y = 0.04;
    seamMesh.castShadow = true;
    g.add(seamMesh);

    // Underside PVD Brushed Brass Through-Weight (visible when orbiting underneath or in "底面配重" view)
    const weightW = CASE_W * 0.68;
    const weightD = CASE_D * 0.58;
    const weightGeo = new THREE.BoxGeometry(weightW, 0.14, weightD);
    // Flip UV on bottom face so engraved text reads cleanly when viewed from below
    const weightMats = [
      this.materials.chamferAccent,
      this.materials.chamferAccent,
      this.materials.chamferAccent,
      this.materials.weight, // -Y bottom face
      this.materials.chamferAccent,
      this.materials.chamferAccent,
    ];
    const weightMesh = new THREE.Mesh(weightGeo, weightMats);
    weightMesh.position.set(0, -0.57, 0.04);
    weightMesh.castShadow = true;
    weightMesh.receiveShadow = true;
    g.add(weightMesh);

    // Rear-edge protruding weight wrap accent (classic custom board detail visible from rear angle)
    const rearLip = new THREE.Mesh(
      new THREE.BoxGeometry(weightW * 0.72, 0.22, 0.12),
      this.materials.chamferAccent
    );
    rearLip.position.set(0, -0.44, -CASE_D / 2 - 0.02);
    rearLip.castShadow = true;
    g.add(rearLip);

    // Recessed USB-C Port on rear-left edge
    const usbHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.24, 0.26),
      this.materials.darkRubber
    );
    usbHousing.position.set(-CASE_W / 2 + 2.4, -0.14, -CASE_D / 2 + 0.02);
    g.add(usbHousing);

    const usbRim = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.14, 0.28),
      this.materials.steel
    );
    usbRim.position.set(-CASE_W / 2 + 2.4, -0.14, -CASE_D / 2 + 0.01);
    g.add(usbRim);

    const usbTongue = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.04, 0.24),
      this.materials.chamferAccent
    );
    usbTongue.position.set(-CASE_W / 2 + 2.4, -0.14, -CASE_D / 2 + 0.01);
    g.add(usbTongue);

    // Four slim architectural silicone bumpon feet on the bottom
    const footGeo = new THREE.BoxGeometry(1.55, 0.08, 0.24);
    const footOffsets = [
      [-CASE_W * 0.36, -0.62, -CASE_D * 0.37],
      [CASE_W * 0.36, -0.62, -CASE_D * 0.37],
      [-CASE_W * 0.36, -0.62, CASE_D * 0.37],
      [CASE_W * 0.36, -0.62, CASE_D * 0.37],
    ];
    for (const [fx, fy, fz] of footOffsets) {
      const foot = new THREE.Mesh(footGeo, this.materials.darkRubber);
      foot.position.set(fx, fy, fz);
      g.add(foot);
    }

    // Bottom Case Poron Acoustic Foam Pad sitting inside lower tray
    const caseFoam = new THREE.Mesh(
      new THREE.BoxGeometry(MATRIX_W + 0.1, 0.08, MATRIX_D + 0.06),
      this.materials.foam
    );
    caseFoam.position.set(0, -0.02, 0.02);
    g.add(caseFoam);
  }

  _buildPCB() {
    const g = this.layers.pcb;

    const pcbMesh = new THREE.Mesh(
      new THREE.BoxGeometry(MATRIX_W + 0.16, 0.085, MATRIX_D + 0.12),
      this.materials.pcb
    );
    pcbMesh.position.set(0, 0.09, 0.02);
    pcbMesh.castShadow = true;
    pcbMesh.receiveShadow = true;
    g.add(pcbMesh);

    // Hot-swap sockets underneath PCB (InstancedMesh for ultra-fast rendering!)
    const sockGeo = new THREE.BoxGeometry(0.46, 0.075, 0.24);
    const sockInst = new THREE.InstancedMesh(sockGeo, this.materials.darkRubber, this.layout.length);
    const dummy = new THREE.Object3D();
    this.layout.forEach((k, idx) => {
      const { x, z } = this._keyWorldXZ(k);
      dummy.position.set(x, 0.02, z - 0.18);
      dummy.updateMatrix();
      sockInst.setMatrixAt(idx, dummy.matrix);
    });
    sockInst.instanceMatrix.needsUpdate = true;
    g.add(sockInst);
  }

  _buildPlateFoam() {
    const g = this.layers.plateFoam;

    // Poron Plate Foam + IXPE Switch Pad
    const foamMesh = new THREE.Mesh(
      new THREE.BoxGeometry(MATRIX_W + 0.08, 0.07, MATRIX_D + 0.06),
      this.materials.foam
    );
    foamMesh.position.set(0, 0.19, 0.02);
    foamMesh.castShadow = true;
    g.add(foamMesh);

    // Subtle thin IXPE white-grey sheen film right beneath
    const ixpeMat = new THREE.MeshStandardMaterial({
      color: '#46494e',
      roughness: 0.72,
      metalness: 0.05,
    });
    const ixpe = new THREE.Mesh(
      new THREE.BoxGeometry(MATRIX_W + 0.04, 0.02, MATRIX_D + 0.02),
      ixpeMat
    );
    ixpe.position.set(0, 0.145, 0.02);
    g.add(ixpe);
  }

  _buildPlateAndGaskets() {
    const g = this.layers.plate;

    // Flex-cut brushed brass / polycarbonate switch plate
    const plateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(MATRIX_W + 0.14, 0.075, MATRIX_D + 0.1),
      this.materials.plate
    );
    plateMesh.position.set(0, 0.29, 0.02);
    plateMesh.castShadow = true;
    plateMesh.receiveShadow = true;
    g.add(plateMesh);

    // Dark recessed grid lines hinting at switch cutouts & flex cuts
    const flexLineMat = new THREE.MeshStandardMaterial({
      color: '#111214',
      roughness: 0.85,
    });
    for (let r = 1; r < GRID_ROWS; r++) {
      const z = -MATRIX_D / 2 + r * U + 0.02;
      const cut = new THREE.Mesh(new THREE.BoxGeometry(MATRIX_W - 0.8, 0.082, 0.04), flexLineMat);
      cut.position.set(0, 0.29, z);
      g.add(cut);
    }

    // 8 Silicone Gasket Socks mounted around the perimeter tabs (signature Gasket-Mount feature)
    const gasketGeo = new THREE.BoxGeometry(0.92, 0.18, 0.28);
    const topZ = -MATRIX_D / 2 - 0.16;
    const botZ = MATRIX_D / 2 + 0.2;
    const xPositions = [-5.8, -1.9, 1.9, 5.8];
    for (const gx of xPositions) {
      const topTab = new THREE.Mesh(gasketGeo, this.materials.gasket);
      topTab.position.set(gx, 0.29, topZ);
      g.add(topTab);

      const botTab = new THREE.Mesh(gasketGeo, this.materials.gasket);
      botTab.position.set(gx, 0.29, botZ);
      g.add(botTab);
    }

    // Side gaskets
    const sideGasketGeo = new THREE.BoxGeometry(0.28, 0.18, 0.9);
    for (const sx of [-MATRIX_W / 2 - 0.16, MATRIX_W / 2 + 0.16]) {
      const sTab = new THREE.Mesh(sideGasketGeo, this.materials.gasket);
      sTab.position.set(sx, 0.29, 0.02);
      g.add(sTab);
    }
  }

  _buildTopCaseAndKnob() {
    const g = this.layers.topCase;

    // Build CNC Top Frame with genuine cutout hole for the 65% key matrix!
    const outerShape = createRoundedRectShape(CASE_W, CASE_D, 0.24);
    const holeW = MATRIX_W + 0.12;
    const holeD = MATRIX_D + 0.12;
    const hole = new THREE.Path();
    const hx = -holeW / 2;
    const hy = -holeD / 2 - 0.02;
    hole.moveTo(hx, hy);
    hole.lineTo(hx + holeW, hy);
    hole.lineTo(hx + holeW, hy + holeD);
    hole.lineTo(hx, hy + holeD);
    hole.closePath();
    outerShape.holes.push(hole);

    const topFrameGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.055,
      bevelSegments: 4,
    });
    topFrameGeo.rotateX(Math.PI / 2);

    const topFrameMesh = new THREE.Mesh(topFrameGeo, this.materials.caseTop);
    topFrameMesh.position.y = 0.52;
    topFrameMesh.castShadow = true;
    topFrameMesh.receiveShadow = true;
    g.add(topFrameMesh);

    // 0.5U Signature CNC Blocker between FN and ArrowLeft (Row 4, x = 12.5..13.0)
    const blockerX = -MATRIX_W / 2 + 12.75 * U;
    const blockerZ = -MATRIX_D / 2 + 4.5 * U + 0.02;
    const blockerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.48, U + 0.14),
      this.materials.caseTop
    );
    blockerMesh.position.set(blockerX, 0.34, blockerZ);
    blockerMesh.castShadow = true;
    blockerMesh.receiveShadow = true;
    g.add(blockerMesh);

    // Recessed brushed accent inlay + diffused warm status LED slit inside the 0.5U blocker!
    const badgeInlay = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.04, 0.66),
      this.materials.chamferAccent
    );
    badgeInlay.position.set(blockerX, 0.57, blockerZ);
    g.add(badgeInlay);

    this.ledBarMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.045, 0.48),
      this.materials.ledBar
    );
    this.ledBarMesh.position.set(blockerX, 0.576, blockerZ);
    g.add(this.ledBarMesh);

    // Subtle warm point light emanating from the status bar
    this.statusLight = new THREE.PointLight(
      new THREE.Color(COLORWAYS[this.colorwayId].ledColor),
      0.35,
      2.6
    );
    this.statusLight.position.set(blockerX, 0.72, blockerZ);
    g.add(this.statusLight);

    // Top-right Rotary Encoder Socket Collar (Row 0, x = 15..16)
    const knobX = -MATRIX_W / 2 + 15.5 * U;
    const knobZ = -MATRIX_D / 2 + 0.5 * U + 0.02;

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.47, 0.16, 36),
      this.materials.caseBottom
    );
    collar.position.set(knobX, 0.48, knobZ);
    g.add(collar);

    // Interactive Knurled CNC Rotary Knob (lives in keycaps layer so it rises with keycaps when exploded)
    this.knobGroup = new THREE.Group();
    this.knobGroup.position.set(knobX, 0.54, knobZ);

    // Main knob cylinder
    const knobBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.40, 0.42, 48),
      this.materials.knob
    );
    knobBody.position.y = 0.21;
    knobBody.castShadow = true;
    knobBody.receiveShadow = true;
    knobBody.userData = { isKnob: true };
    this.knobGroup.add(knobBody);
    this.knobMeshes.push(knobBody);

    // Top beveled cap
    const knobCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.38, 0.06, 48),
      this.materials.knob
    );
    knobCap.position.y = 0.45;
    knobCap.castShadow = true;
    knobCap.userData = { isKnob: true };
    this.knobGroup.add(knobCap);
    this.knobMeshes.push(knobCap);

    // Precision radial knurling flutes (32 micro-ribs around perimeter)
    const fluteGeo = new THREE.BoxGeometry(0.022, 0.34, 0.03);
    const fluteInst = new THREE.InstancedMesh(fluteGeo, this.materials.chamferAccent, 32);
    const fDummy = new THREE.Object3D();
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      fDummy.position.set(Math.cos(angle) * 0.39, 0.21, Math.sin(angle) * 0.39);
      fDummy.rotation.y = -angle;
      fDummy.updateMatrix();
      fluteInst.setMatrixAt(i, fDummy.matrix);
    }
    fluteInst.instanceMatrix.needsUpdate = true;
    this.knobGroup.add(fluteInst);

    // Engraved radial index line on top of the knob so rotation is clearly legible
    const indexMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.02, 0.16),
      this.materials.darkRubber
    );
    indexMarker.position.set(0, 0.482, -0.14);
    this.knobGroup.add(indexMarker);

    this.layers.keycaps.add(this.knobGroup);
  }

  _buildSwitchesAndKeycaps() {
    const cw = COLORWAYS[this.colorwayId];
    const switchBaseGeo = new THREE.BoxGeometry(0.68, 0.28, 0.68);
    const stemBarA = new THREE.BoxGeometry(0.24, 0.22, 0.075);
    const stemBarB = new THREE.BoxGeometry(0.075, 0.22, 0.24);
    const ledDotGeo = new THREE.BoxGeometry(0.16, 0.03, 0.12);

    // Cache keycap geometries by width + profileRow
    const geoCache = new Map();

    for (const key of this.layout) {
      const { x, z } = this._keyWorldXZ(key);

      // 1. Switch Assembly (housing + moving MX cross-stem + per-key SMD LED)
      const switchGroup = new THREE.Group();
      switchGroup.position.set(x, 0.45, z);

      const housing = new THREE.Mesh(switchBaseGeo, this.materials.switchHousing);
      housing.castShadow = true;
      switchGroup.add(housing);

      const stemGroup = new THREE.Group();
      stemGroup.position.y = 0.20;
      const crossA = new THREE.Mesh(stemBarA, this.materials.switchStem);
      const crossB = new THREE.Mesh(stemBarB, this.materials.switchStem);
      stemGroup.add(crossA, crossB);
      switchGroup.add(stemGroup);

      // Per-key LED indicator that flares subtly when pressed
      const ledMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(cw.ledColor),
        emissive: new THREE.Color(cw.ledColor),
        emissiveIntensity: 0.18,
        roughness: 0.3,
      });
      const ledDot = new THREE.Mesh(ledDotGeo, ledMat);
      ledDot.position.set(0, 0.145, 0.24);
      switchGroup.add(ledDot);

      // Add PCB-mount stabilizer housings & wire for wide keys
      if (key.stab) {
        const stabOffset = key.code === 'Space' ? 2.45 : key.w * 0.32;
        const stabMat = this.materials.darkRubber;
        const leftStab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.56), stabMat);
        leftStab.position.set(-stabOffset, 0.0, 0);
        const rightStab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.56), stabMat);
        rightStab.position.set(stabOffset, 0.0, 0);
        const wire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, stabOffset * 2, 8),
          this.materials.steel
        );
        wire.rotation.z = Math.PI / 2;
        wire.position.set(0, -0.05, 0.28);
        switchGroup.add(leftStab, rightStab, wire);
      }

      this.layers.switches.add(switchGroup);

      // 2. Sculpted Keycap Assembly
      const gKey = `${key.w}_${key.profileRow}`;
      if (!geoCache.has(gKey)) {
        geoCache.set(gKey, createSculptedKeycapGeometries(key.w, key.profileRow));
      }
      const { bodyGeo, topGeo } = geoCache.get(gKey);

      const capGroup = new THREE.Group();
      capGroup.position.set(x, 0.56, z);

      let bodyMat = this.materials.keyBodyAlpha;
      if (key.kind === 'mod') bodyMat = this.materials.keyBodyMod;
      else if (key.kind === 'accent') bodyMat = this.materials.keyBodyAccent;
      else if (key.kind === 'space') bodyMat = this.materials.keyBodySpace;

      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData = { keyCode: key.code, keyInfo: key };

      const topTex = createKeycapTopTexture(key, cw);
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.56,
        metalness: 0.03,
        transparent: false,
        opacity: 1,
      });
      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.receiveShadow = true;
      topMesh.userData = { keyCode: key.code, keyInfo: key };

      capGroup.add(bodyMesh, topMesh);
      this.layers.keycaps.add(capGroup);

      this.interactiveMeshes.push(bodyMesh, topMesh);
      this.keyEntries.set(key.code, {
        key,
        capGroup,
        stemGroup,
        topMat,
        ledMat,
        baseCapY: 0.56,
        baseStemY: 0.2,
        targetTravel: 0,
        currentTravel: 0,
        glowIntensity: 0.18,
      });
    }
  }

  _keyWorldXZ(key) {
    return {
      x: -MATRIX_W / 2 + key.x * U,
      z: -MATRIX_D / 2 + (key.row + 0.5) * U + 0.02,
    };
  }

  // --- Public API ---

  setColorway(colorwayId) {
    const cw = COLORWAYS[colorwayId];
    if (!cw) return;
    this.colorwayId = colorwayId;

    this.materials.caseTop.color.set(cw.caseTop);
    this.materials.caseTop.metalness = cw.caseMetalness;
    this.materials.caseTop.roughness = cw.caseRoughness;

    this.materials.caseBottom.color.set(cw.caseBottom);
    this.materials.caseBottom.metalness = cw.caseMetalness;
    this.materials.caseBottom.roughness = Math.min(0.65, cw.caseRoughness + 0.06);

    this.materials.chamferAccent.color.set(cw.chamferAccent);

    this.materials.weight.map = createBrushedMetalTexture(cw.weightColor, true);
    this.materials.weight.metalness = cw.weightMetalness;
    this.materials.weight.roughness = cw.weightRoughness;
    this.materials.weight.needsUpdate = true;

    this.materials.knob.map = createBrushedMetalTexture(cw.knobColor, false);
    this.materials.knob.metalness = cw.knobMetalness;
    this.materials.knob.roughness = cw.knobRoughness;
    this.materials.knob.needsUpdate = true;

    this.materials.plate.color.set(cw.plateColor);
    this.materials.plate.metalness = cw.plateMetalness;
    this.materials.plate.roughness = cw.plateRoughness;

    this.materials.pcb.map = createPCBTexture(cw.pcbColor);
    this.materials.pcb.needsUpdate = true;

    this.materials.ledBar.color.set(cw.ledColor);
    this.materials.ledBar.emissive.set(cw.ledColor);
    this.statusLight.color.set(cw.ledColor);

    this.materials.keyBodyAlpha.color.set(cw.keycapAlphaBg);
    this.materials.keyBodyMod.color.set(cw.keycapModBg);
    this.materials.keyBodyAccent.color.set(cw.keycapAccentBg);
    this.materials.keyBodySpace.color.set(cw.keycapSpaceBg);

    // Refresh all keycap top textures & per-key LED colors
    for (const entry of this.keyEntries.values()) {
      entry.topMat.map = createKeycapTopTexture(entry.key, cw);
      entry.topMat.needsUpdate = true;
      entry.ledMat.color.set(cw.ledColor);
      entry.ledMat.emissive.set(cw.ledColor);
    }
  }

  setSwitch(switchId) {
    const sw = SWITCHES[switchId];
    if (!sw) return;
    this.switchId = switchId;
    this.materials.switchStem.color.set(sw.stemColor);
    this.materials.switchHousing.color.set(sw.housingColor);
  }

  setExplode(value) {
    this.explodeTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  setKeycapXray(enabled) {
    this.xrayEnabled = enabled;
    const bodyMats = [
      this.materials.keyBodyAlpha,
      this.materials.keyBodyMod,
      this.materials.keyBodyAccent,
      this.materials.keyBodySpace,
    ];
    for (const m of bodyMats) {
      m.transparent = enabled;
      m.opacity = enabled ? 0.22 : 1.0;
      m.depthWrite = !enabled;
      m.needsUpdate = true;
    }
    for (const entry of this.keyEntries.values()) {
      entry.topMat.transparent = enabled;
      entry.topMat.opacity = enabled ? 0.34 : 1.0;
      entry.topMat.depthWrite = !enabled;
      entry.topMat.needsUpdate = true;
    }
  }

  pressKey(code) {
    const entry = this.keyEntries.get(code);
    if (!entry) return null;
    entry.targetTravel = 0.185; // ~3.8mm real mechanical switch travel
    entry.glowIntensity = 2.6;
    if (code === 'CapsLock') {
      this.capsLockOn = !this.capsLockOn;
    }
    return entry.key;
  }

  releaseKey(code) {
    const entry = this.keyEntries.get(code);
    if (!entry) return;
    entry.targetTravel = 0;
  }

  rotateKnob(deltaSteps = 1) {
    // 24 detents per revolution (15 degrees per step)
    this.knobAngleTarget -= deltaSteps * ((Math.PI * 2) / 24);
  }

  pressKnob() {
    this.knobPressTarget = 0.08;
    setTimeout(() => {
      this.knobPressTarget = 0;
    }, 120);
  }

  update(dt, elapsed) {
    const lerpSpeed = Math.min(1, dt * 10);

    // 1. Exploded view smooth interpolation across all 7 layers
    this.explodeCurrent = THREE.MathUtils.lerp(
      this.explodeCurrent,
      this.explodeTarget,
      Math.min(1, dt * 6.5)
    );

    for (const layerMeta of LAYERS) {
      const grp = this.layers[layerMeta.id];
      if (grp) {
        grp.position.y = layerMeta.explodeY * this.explodeCurrent;
      }
    }

    // Ease typing tilt slightly flatter when exploded for clean architectural spacing
    this.tiltGroup.rotation.x = THREE.MathUtils.lerp(TYPING_TILT, 0.04, this.explodeCurrent);
    this.tiltGroup.position.y = THREE.MathUtils.lerp(0.85, 1.45, this.explodeCurrent);

    // 2. Smooth key travel & per-key LED decay
    const travelSpeed = Math.min(1, dt * 38);
    for (const entry of this.keyEntries.values()) {
      entry.currentTravel = THREE.MathUtils.lerp(
        entry.currentTravel,
        entry.targetTravel,
        travelSpeed
      );
      entry.capGroup.position.y = entry.baseCapY - entry.currentTravel;
      entry.stemGroup.position.y = entry.baseStemY - entry.currentTravel;

      const restGlow = this.xrayEnabled ? 0.42 : 0.16;
      entry.glowIntensity = THREE.MathUtils.lerp(entry.glowIntensity, restGlow, dt * 5.2);
      entry.ledMat.emissiveIntensity = entry.glowIntensity;
    }

    // 3. Rotary knob smooth rotation & press
    this.knobAngleCurrent = THREE.MathUtils.lerp(
      this.knobAngleCurrent,
      this.knobAngleTarget,
      lerpSpeed * 1.4
    );
    this.knobPressCurrent = THREE.MathUtils.lerp(
      this.knobPressCurrent,
      this.knobPressTarget,
      travelSpeed
    );
    if (this.knobGroup) {
      this.knobGroup.rotation.y = this.knobAngleCurrent;
      this.knobGroup.position.y = 0.54 - this.knobPressCurrent;
    }

    // 4. Subtle breathing on the 0.5U status light bar
    const breath = this.capsLockOn
      ? 2.2 + Math.sin(elapsed * 5.0) * 0.45
      : 1.25 + Math.sin(elapsed * 1.8) * 0.2;
    this.materials.ledBar.emissiveIntensity = breath;
    this.statusLight.intensity = breath * 0.28;
  }
}
