import * as THREE from 'three';

// Procedural crisp Canvas textures for PBT keycaps, brushed brass weight, and ENIG gold PCB.
// Zero external image dependencies — always razor-sharp and instant to render.

const textureCache = new Map();

export function createKeycapTopTexture(key, colorway) {
  const cacheKey = `${colorway.id}_${key.code}_${key.w}`;
  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const widthPx = Math.round(Math.min(512, 256 * Math.max(1, key.w * 0.72)));
  const heightPx = 256;
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');

  // Determine keycap colors by kind
  let bg = colorway.keycapAlphaBg;
  let fg = colorway.keycapAlphaFg;
  if (key.kind === 'mod') {
    bg = colorway.keycapModBg;
    fg = colorway.keycapModFg;
  } else if (key.kind === 'accent') {
    bg = colorway.keycapAccentBg;
    fg = colorway.keycapAccentFg;
  } else if (key.kind === 'space') {
    bg = colorway.keycapSpaceBg;
    fg = colorway.keycapModFg;
  }

  // Base fill
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Subtle concave spherical dish lighting gradient (gives authentic sculpted PBT look)
  const dishGrad = ctx.createRadialGradient(
    widthPx * 0.5,
    heightPx * 0.48,
    heightPx * 0.08,
    widthPx * 0.5,
    heightPx * 0.5,
    Math.max(widthPx, heightPx) * 0.62
  );
  dishGrad.addColorStop(0, 'rgba(0, 0, 0, 0.08)');
  dishGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.01)');
  dishGrad.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
  ctx.fillStyle = dishGrad;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Subtle PBT micro-grain texture
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 240; i++) {
    const gx = (i * 73) % widthPx;
    const gy = (i * 137) % heightPx;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Top edge rim whisper highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, widthPx - 8, heightPx - 8);

  // Draw crisp legends
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';

  if (key.code === 'Escape') {
    // Custom Meridian horological meridian emblem on ESC
    const cx = widthPx * 0.5;
    const cy = heightPx * 0.5;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy);
    ctx.lineTo(cx + 56, cy);
    ctx.moveTo(cx, cy - 56);
    ctx.lineTo(cx, cy + 56);
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (key.code === 'Space') {
    // Minimal centered engraved dash on spacebar
    ctx.fillStyle = fg;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(widthPx * 0.5 - 42, heightPx * 0.5 - 3, 84, 6);
    ctx.globalAlpha = 1;
  } else if (key.kind === 'alpha' && !key.sub) {
    // Clean Swiss-aligned top-left alpha legend
    ctx.font = '600 84px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(key.label, 42, 104);

    // Subtle homing bar on F and J
    if (key.homing) {
      ctx.fillStyle = fg;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(widthPx * 0.5 - 34, heightPx - 46, 68, 7);
      ctx.globalAlpha = 1;
    }
  } else if (key.kind === 'alpha' && key.sub) {
    // Number / punctuation key with crisp sub-legend
    ctx.font = '600 64px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(key.label, 42, 166);

    ctx.globalAlpha = 0.62;
    ctx.font = '500 44px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(key.sub, 44, 78);
    ctx.globalAlpha = 1;
  } else {
    // Modifiers / Arrows / Enter / Backspace
    const isArrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key.code);
    if (isArrow) {
      ctx.font = '600 82px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(key.label, widthPx * 0.5, heightPx * 0.52);
    } else {
      const fontSize = key.label.length >= 5 ? 42 : key.label.length >= 4 ? 46 : 50;
      ctx.font = `600 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(key.label, 38, heightPx * 0.54);

      if (key.sub) {
        ctx.globalAlpha = 0.68;
        ctx.font = '500 42px "Inter", "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(key.sub, widthPx - 38, heightPx * 0.54);
        ctx.globalAlpha = 1;
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  textureCache.set(cacheKey, texture);
  return texture;
}

export function createBrushedMetalTexture(baseHex, isEngravedWeight = false) {
  const cacheKey = `metal_${baseHex}_${isEngravedWeight}`;
  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Fine horizontal CNC hairline brushed grain
  for (let y = 0; y < canvas.height; y += 2) {
    const alpha = 0.02 + Math.random() * 0.045;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(0, y, canvas.width, 1);
  }

  if (isEngravedWeight) {
    // Rotate 180° so engraving reads right-side-up on the -Y underside face from the weight camera
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-canvas.width / 2, -canvas.height / 2);

    // Subtle horological meridian engraving & precision serial markings on bottom weight
    ctx.strokeStyle = 'rgba(20, 16, 10, 0.38)';
    ctx.fillStyle = 'rgba(20, 16, 10, 0.48)';

    // Outer recessed frame
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

    // Fluted horizontal ribs on left and right sides
    ctx.lineWidth = 4;
    for (let i = 0; i < 9; i++) {
      const y = 92 + i * 40;
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(270, y);
      ctx.moveTo(canvas.width - 270, y);
      ctx.lineTo(canvas.width - 64, y);
      ctx.stroke();
    }

    // Center horological emblem
    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.44;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, 34, 78, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 108, cy);
    ctx.lineTo(cx + 108, cy);
    ctx.moveTo(cx, cy - 98);
    ctx.lineTo(cx, cy + 98);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '700 32px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText('MERIDIAN · 65', cx, cy + 132);

    ctx.font = '500 18px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('EDITION 01   //   NO. 001 / 250   //   BY GEMINI 4 NEON (HIGH)', cx, cy + 168);

    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  textureCache.set(cacheKey, texture);
  return texture;
}

export function createPCBTexture(pcbHex = '#13161b') {
  const cacheKey = `pcb_${pcbHex}`;
  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  // Matte black/midnight solder mask
  ctx.fillStyle = pcbHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle dark fiberglass weave
  ctx.strokeStyle = 'rgba(255,255,255,0.025)';
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.height; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // ENIG Gold copper trace buses
  ctx.strokeStyle = 'rgba(205, 167, 89, 0.42)';
  ctx.lineWidth = 2;
  for (let r = 0; r < 5; r++) {
    const ry = 42 + r * 72;
    ctx.beginPath();
    ctx.moveTo(28, ry);
    ctx.lineTo(canvas.width - 28, ry);
    ctx.stroke();

    // Diagonal traces and gold pads per switch column
    for (let c = 0; c < 16; c++) {
      const cx = 36 + c * 62;
      // Switch center hole
      ctx.fillStyle = '#08090c';
      ctx.beginPath();
      ctx.arc(cx, ry, 7, 0, Math.PI * 2);
      ctx.fill();

      // ENIG gold solder pads
      ctx.fillStyle = '#d4af5c';
      ctx.fillRect(cx - 16, ry - 12, 8, 6);
      ctx.fillRect(cx + 8, ry - 12, 8, 6);

      // Gold routing trace
      ctx.beginPath();
      ctx.moveTo(cx + 12, ry - 9);
      ctx.lineTo(cx + 22, ry - 20);
      ctx.lineTo(cx + 42, ry - 20);
      ctx.stroke();
    }
  }

  // MCU IC chip silkscreen & package
  ctx.fillStyle = '#0a0b0e';
  ctx.fillRect(468, 148, 88, 88);
  ctx.strokeStyle = '#d4af5c';
  ctx.lineWidth = 2;
  ctx.strokeRect(468, 148, 88, 88);

  // Gold silkscreen lettering
  ctx.fillStyle = 'rgba(232, 206, 142, 0.72)';
  ctx.font = '600 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillText('MERIDIAN-65  PCB  REV 2.4  //  ENIG GOLD  //  QMK + VIA', 40, 366);
  ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
  ctx.fillText('ARM-M4', 485, 196);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  textureCache.set(cacheKey, texture);
  return texture;
}
