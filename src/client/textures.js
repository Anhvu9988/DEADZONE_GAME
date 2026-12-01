import * as THREE from 'three';

function makeCanvas(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  return c;
}

function toTex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function addGrimeNoise(ctx, w, h, alpha = 0.08, seed = 13) {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967295;
  };
  for (let i = 0; i < 3200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1 + rand() * 3.5;
    const dark = rand() > 0.45 ? 0 : 255;
    ctx.fillStyle = `rgba(${dark},${dark},${dark},${alpha * rand()})`;
    ctx.fillRect(x, y, r, r);
  }
}

export function createPBRTextures() {
  // 1. Terrain micro-detail + bump map (subtle soil, pebbles, cracks)
  const terrainDiff = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8c8c0';
    ctx.fillRect(0, 0, w, h);
    addGrimeNoise(ctx, w, h, 0.22, 42);
    // Subtle cracks & grass soil flecks
    ctx.strokeStyle = 'rgba(40,42,34,0.16)';
    for (let i = 0; i < 90; i++) {
      ctx.lineWidth = 1 + (i % 2);
      ctx.beginPath();
      const x = (i * 73) % w;
      const y = (i * 137) % h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + ((i % 7) - 3) * 8, y + ((i % 5) - 2) * 8);
      ctx.stroke();
    }
  });

  // 2. Weathered Concrete (PS3/CS:GO Dust/Overpass vibe)
  const concreteCanvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#7b7c76';
    ctx.fillRect(0, 0, w, h);
    // Panel seams & water streaks
    ctx.strokeStyle = 'rgba(30,30,28,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    // Rain grime drips
    for (let i = 0; i < 40; i++) {
      const gx = (i * 41) % w;
      const g = ctx.createLinearGradient(gx, 0, gx, 160 + (i % 5) * 40);
      g.addColorStop(0, 'rgba(28,32,26,0.38)');
      g.addColorStop(1, 'rgba(28,32,26,0)');
      ctx.fillStyle = g;
      ctx.fillRect(gx, 0, 6 + (i % 8), 260);
    }
    addGrimeNoise(ctx, w, h, 0.18, 99);
  });

  // 3. Abandoned Red-Brown Weathered Brick
  const brickCanvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#4a453f';
    ctx.fillRect(0, 0, w, h);
    const rows = 12;
    const cols = 6;
    const bh = h / rows;
    const bw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const shade = ((r * 17 + c * 31) % 24) - 12;
        ctx.fillStyle = `rgb(${112 + shade},${68 + Math.floor(shade * 0.6)},${54 + Math.floor(shade * 0.4)})`;
        ctx.fillRect(c * bw + off + 3, r * bh + 3, bw - 6, bh - 6);
      }
    }
    // Moss/soot near bottom
    const moss = ctx.createLinearGradient(0, h * 0.65, 0, h);
    moss.addColorStop(0, 'rgba(30,40,24,0)');
    moss.addColorStop(1, 'rgba(26,34,20,0.65)');
    ctx.fillStyle = moss;
    ctx.fillRect(0, h * 0.65, w, h * 0.35);
    addGrimeNoise(ctx, w, h, 0.2, 202);
  });

  // 4. Peeling Plaster (derelict clinic / villa)
  const plasterCanvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#9b9687';
    ctx.fillRect(0, 0, w, h);
    // Exposed dark patches
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(72,62,52,0.55)';
      ctx.beginPath();
      ctx.ellipse((i * 83) % w, (i * 119) % h, 26 + (i % 4) * 14, 18 + (i % 3) * 10, i, 0, Math.PI * 2);
      ctx.fill();
    }
    addGrimeNoise(ctx, w, h, 0.22, 303);
  });

  // 5. Weathered Wood Planks (for houses & player Raft/Rust building!)
  const woodCanvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5c432c';
    ctx.fillRect(0, 0, w, h);
    const planks = 8;
    const ph = h / planks;
    for (let p = 0; p < planks; p++) {
      const tone = ((p * 29) % 24) - 12;
      ctx.fillStyle = `rgb(${108 + tone},${78 + tone},${49 + Math.floor(tone * 0.6)})`;
      ctx.fillRect(0, p * ph + 2, w, ph - 4);
      // Grain lines
      ctx.strokeStyle = 'rgba(35,22,12,0.28)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        const gy = p * ph + 6 + g * ((ph - 10) / 6);
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.33, gy + ((p + g) % 3) - 1, w * 0.66, gy - ((p + g) % 3) + 1, w, gy);
        ctx.stroke();
      }
      // Nail heads
      ctx.fillStyle = '#2b2826';
      ctx.fillRect(14, p * ph + ph * 0.35, 5, 5);
      ctx.fillRect(w - 20, p * ph + ph * 0.6, 5, 5);
    }
    addGrimeNoise(ctx, w, h, 0.14, 404);
  });

  // 6. Rusted Corrugated Metal (warehouse walls, roofs, barricades)
  const metalCanvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#52595e';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 24) {
      const g = ctx.createLinearGradient(x, 0, x + 24, 0);
      g.addColorStop(0, '#3a4045');
      g.addColorStop(0.5, '#697278');
      g.addColorStop(1, '#32373b');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 24, h);
    }
    // Rust patches
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = `rgba(125,58,28,${0.25 + (i % 4) * 0.1})`;
      ctx.beginPath();
      ctx.ellipse((i * 67) % w, (i * 97) % h, 24 + (i % 5) * 12, 16 + (i % 4) * 14, i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    addGrimeNoise(ctx, w, h, 0.15, 505);
  });

  // 7. Firefly Face Texture (expressive anime eyes matching skowt.cc reference)
  const fireflyFace = makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fbe9e0';
    ctx.fillRect(0, 0, w, h);
    // Soft blush
    ctx.fillStyle = 'rgba(244,162,158,0.28)';
    ctx.beginPath(); ctx.ellipse(76, 152, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(180, 152, 18, 9, 0, 0, Math.PI * 2); ctx.fill();

    // Eyes (Firefly iconic teal-indigo to pink-violet gradient iris!)
    const drawEye = (cx) => {
      // Sclera
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(cx, 126, 20, 17, 0, 0, Math.PI * 2); ctx.fill();
      // Gradient iris
      const ig = ctx.createLinearGradient(cx, 112, cx, 142);
      ig.addColorStop(0, '#34497a');
      ig.addColorStop(0.5, '#4eb4c4');
      ig.addColorStop(1, '#e89ec2');
      ctx.fillStyle = ig;
      ctx.beginPath(); ctx.ellipse(cx, 127, 13, 15, 0, 0, Math.PI * 2); ctx.fill();
      // Pupil
      ctx.fillStyle = '#1d2238';
      ctx.beginPath(); ctx.arc(cx, 127, 6, 0, Math.PI * 2); ctx.fill();
      // Highlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - 5, 121, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 5, 133, 2.2, 0, Math.PI * 2); ctx.fill();
      // Eyelash arc
      ctx.strokeStyle = '#2d262b';
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(cx, 128, 21, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      // Delicate brow
      ctx.strokeStyle = '#7e7c85';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, 114, 22, Math.PI * 1.25, Math.PI * 1.75); ctx.stroke();
    };
    drawEye(84);
    drawEye(172);

    // Subtle nose & determined mouth
    ctx.fillStyle = '#d7ab9b';
    ctx.fillRect(127, 146, 2, 5);
    ctx.strokeStyle = '#b97b74';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(118, 168);
    ctx.quadraticCurveTo(128, 172, 138, 168);
    ctx.stroke();
  });

  // 8. Firefly Skirt Gradient + Wing Motif Texture (cream -> teal -> pale mint hem)
  const fireflyDress = makeCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f3f1ea');
    g.addColorStop(0.45, '#d2ece3');
    g.addColorStop(0.75, '#72c5b6');
    g.addColorStop(1, '#d8efe5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Pleats & gold/teal wing motifs around skirt
    for (let i = 0; i < 8; i++) {
      const x = (i / 8) * w;
      ctx.fillStyle = 'rgba(42,126,122,0.45)';
      ctx.beginPath();
      ctx.moveTo(x + 16, 40);
      ctx.lineTo(x + 28, 165);
      ctx.lineTo(x + 16, 195);
      ctx.lineTo(x + 4, 165);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Gold trim line near hem
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(x, h - 18, w / 8, 4);
    }
  });

  // 9. Necrotic Zombie Skin & Bloodstained Cloth
  const zombieSkin = makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#68735b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 25; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(110,22,22,0.42)' : 'rgba(45,54,38,0.45)';
      ctx.beginPath();
      ctx.ellipse((i * 43) % w, (i * 71) % h, 14 + (i % 4) * 8, 10 + (i % 3) * 6, i, 0, Math.PI * 2);
      ctx.fill();
    }
    addGrimeNoise(ctx, w, h, 0.25, 777);
  });

  return {
    terrainDetail: toTex(terrainDiff, 42, 42, true),
    terrainBump: toTex(terrainDiff, 42, 42, false),
    concrete: toTex(concreteCanvas, 2, 1, true),
    concreteBump: toTex(concreteCanvas, 2, 1, false),
    brick: toTex(brickCanvas, 2, 1, true),
    brickBump: toTex(brickCanvas, 2, 1, false),
    plaster: toTex(plasterCanvas, 2, 1, true),
    wood: toTex(woodCanvas, 1, 1, true),
    woodBump: toTex(woodCanvas, 1, 1, false),
    metal: toTex(metalCanvas, 2, 1, true),
    metalBump: toTex(metalCanvas, 2, 1, false),
    fireflyFace: toTex(fireflyFace, 1, 1, true),
    fireflyDress: toTex(fireflyDress, 1, 1, true),
    zombieSkin: toTex(zombieSkin, 1, 1, true)
  };
}
