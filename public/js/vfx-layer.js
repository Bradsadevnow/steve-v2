import * as THREE from 'three';

const LOGO_COLORS = [
  new THREE.Color('#ff4fd8'),
  new THREE.Color('#ff8ce8'),
  new THREE.Color('#c084fc'),
  new THREE.Color('#7dd3fc'),
  new THREE.Color('#ffffff'),
];

const PASTEL_HEART_COLORS = [
  new THREE.Color('#ff70d9'),
  new THREE.Color('#f472b6'),
  new THREE.Color('#c084fc'),
  new THREE.Color('#e879f9'),
];

function createTexture(drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeSparkle4Texture() {
  return createTexture((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, 52);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(c, c);
    ctx.beginPath();
    const outer = 54;
    const inner = 11;
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / 4;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  });
}

function makeStar5Texture() {
  return createTexture((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, 46);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(c, c);
    ctx.beginPath();
    const outer = 44;
    const inner = 20;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  });
}

function makeGlitterTexture() {
  return createTexture((ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, 54);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 54, 0, Math.PI * 2);
    ctx.fill();
  });
}

function makeHeartTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2 + 6);
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.bezierCurveTo(-48, 4, -50, -36, -22, -38);
    ctx.bezierCurveTo(-8, -40, 0, -24, 0, -18);
    ctx.bezierCurveTo(0, -24, 8, -40, 22, -38);
    ctx.bezierCurveTo(50, -36, 48, 4, 0, 34);
    ctx.closePath();

    ctx.lineWidth = 10;
    ctx.strokeStyle = '#240b2c';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Cute glossy highlight matching the Steve hoodie logo
    ctx.beginPath();
    ctx.ellipse(-20, -21, 9, 5, -0.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.restore();
  });
}

function makePawTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2 + 8);

    const drawPad = (x, y, rx, ry, rot) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#240b2c';
      ctx.stroke();
      ctx.fillStyle = '#ff9ee8';
      ctx.fill();
      ctx.restore();
    };

    // Main pad
    drawPad(0, 14, 24, 18, 0);
    // Four toe beans
    drawPad(-28, -10, 9, 12, -0.35);
    drawPad(-10, -24, 9, 13, -0.12);
    drawPad(10, -24, 9, 13, 0.12);
    drawPad(28, -10, 9, 12, 0.35);
    ctx.restore();
  });
}

function makeQuestionTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.font = '900 92px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#1e1030';
    ctx.strokeText('?', s / 2, s / 2 + 4);
    const grad = ctx.createLinearGradient(0, 20, 0, 108);
    grad.addColorStop(0, '#a5f3fc');
    grad.addColorStop(0.55, '#c084fc');
    grad.addColorStop(1, '#ff77e1');
    ctx.fillStyle = grad;
    ctx.fillText('?', s / 2, s / 2 + 4);
    ctx.restore();
  });
}

function makeAngerTexture() {
  return createTexture((ctx, s) => {
    const c = s / 2;
    ctx.save();
    ctx.translate(c, c);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawCorner = (sx, sy) => {
      ctx.beginPath();
      ctx.moveTo(sx * 12, sy * 34);
      ctx.quadraticCurveTo(sx * 16, sy * 16, sx * 34, sy * 12);
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ff2e7e';
      ctx.stroke();
    };

    drawCorner(1, 1);
    drawCorner(-1, 1);
    drawCorner(1, -1);
    drawCorner(-1, -1);
    ctx.restore();
  });
}

function makeSweatTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.bezierCurveTo(26, -6, 30, 38, 0, 42);
    ctx.bezierCurveTo(-30, 38, -26, -6, 0, -44);
    ctx.closePath();

    ctx.lineWidth = 10;
    ctx.strokeStyle = '#172554';
    ctx.stroke();

    const g = ctx.createLinearGradient(0, -40, 0, 42);
    g.addColorStop(0, '#ecfeff');
    g.addColorStop(1, '#38bdf8');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(-7, 10, 5, 11, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
    ctx.restore();
  });
}

function makeShockTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(8, -46);
    ctx.lineTo(-10, -4);
    ctx.lineTo(12, -4);
    ctx.lineTo(-8, 46);
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#1e1b4b';
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#67e8f9';
    ctx.stroke();
    ctx.restore();
  });
}

function makeSteamTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
    g.addColorStop(0, 'rgba(251, 113, 133, 0.92)');
    g.addColorStop(0.55, 'rgba(190, 24, 93, 0.55)');
    g.addColorStop(1, 'rgba(136, 19, 55, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(-14, 4, 24, 0, Math.PI * 2);
    ctx.arc(14, 4, 22, 0, Math.PI * 2);
    ctx.arc(0, -12, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function makeXdTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.font = '900 54px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#4a044e';
    ctx.strokeText('XD', 0, 2);
    const g = ctx.createLinearGradient(0, -24, 0, 24);
    g.addColorStop(0, '#fde047');
    g.addColorStop(1, '#f472b6');
    ctx.fillStyle = g;
    ctx.fillText('XD', 0, 2);
    ctx.restore();
  });
}

function makeStormCloudTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.beginPath();
    ctx.arc(-22, -4, 20, 0, Math.PI * 2);
    ctx.arc(0, -14, 24, 0, Math.PI * 2);
    ctx.arc(22, -4, 19, 0, Math.PI * 2);
    ctx.arc(0, 2, 22, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1e1b2e';
    ctx.stroke();
    const g = ctx.createLinearGradient(0, -34, 0, 20);
    g.addColorStop(0, '#4c1d3d');
    g.addColorStop(1, '#1f162d');
    ctx.fillStyle = g;
    ctx.fill();

    // Little yellow lightning zap under the cloud
    ctx.beginPath();
    ctx.moveTo(4, 12);
    ctx.lineTo(-8, 28);
    ctx.lineTo(2, 28);
    ctx.lineTo(-6, 46);
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#facc15';
    ctx.stroke();
    ctx.restore();
  });
}

function makeThoughtBubbleTexture() {
  return createTexture((ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.beginPath();
    ctx.arc(-18, -4, 18, 0, Math.PI * 2);
    ctx.arc(0, -14, 22, 0, Math.PI * 2);
    ctx.arc(18, -4, 18, 0, Math.PI * 2);
    ctx.arc(0, 4, 20, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();
    const g = ctx.createLinearGradient(0, -34, 0, 22);
    g.addColorStop(0, '#f8fafc');
    g.addColorStop(1, '#bae6fd');
    ctx.fillStyle = g;
    ctx.fill();
    for (const dx of [-13, 0, 13]) {
      ctx.beginPath();
      ctx.arc(dx, -4, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(-18, 28, 6, 0, Math.PI * 2);
    ctx.arc(-26, 40, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
    ctx.restore();
  });
}

// Stage sparkle follows the cockpit's Sparkle level and tints itself with Steve's mood.
const SPARKLE_RATE = { off: 0, cozy: 1, max: 2.2 };
const MOOD_COLORS = {
  warm: ['#ff9fdc', '#ffd1ee', '#f58ad5', '#ffffff'],
  hyped: ['#ffd98a', '#ffe9a8', '#ff9ef0', '#ffffff'],
  steady: ['#c9a6ff', '#e5d4ff', '#ffa5dc', '#ffffff'],
  stressed: ['#f6a36b', '#ffd1a8', '#c9a6ff', '#ffffff'],
  irritated: ['#ff7a8a', '#ffb3bd', '#ffd98a', '#ffffff'],
};
// Where each body part's gestures happen, relative to the head anchor.
const REGION_SPOTS = {
  head: [[0, 0.16]], face: [[0, 0.1]], brows: [[0, 0.2]], gaze: [[-0.08, 0.16], [0.08, 0.16]],
  arms: [[-0.26, -0.34], [0.26, -0.34]], torso: [[0, -0.32]],
};

export class SteveVfxLayer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.enabled = true;
    this.anchorY = 1.32;
    this.activePoseId = 'neutral';
    this.effectsConfig = {};

    this.textures = {
      sparkle4: makeSparkle4Texture(),
      star5: makeStar5Texture(),
      glitter: makeGlitterTexture(),
      heart: makeHeartTexture(),
      paw: makePawTexture(),
      question: makeQuestionTexture(),
      anger: makeAngerTexture(),
      sweat: makeSweatTexture(),
      shock: makeShockTexture(),
      steam: makeSteamTexture(),
      xd: makeXdTexture(),
      storm: makeStormCloudTexture(),
      thoughtBubble: makeThoughtBubbleTexture(),
    };

    this.particles = [];
    this.maxParticles = 460;
    this.sparkleRate = SPARKLE_RATE.cozy;
    this.moodColors = MOOD_COLORS.steady.map(hex => new THREE.Color(hex));
    this.sparkleTimers = { ambient: 0, speech: 0 };
    this.pendingBursts = [];

    this.timers = {
      glitter: 0,
      sparkle: 0,
      heart: 0,
      paw: 0,
      firework: 0,
      thought: 0,
      confused: 0,
      annoyed: 0,
      scared: 0,
    };
  }

  /** Off, cozy or max, from the cockpit's Sparkle setting. */
  setSparkleLevel(level) {
    this.sparkleRate = SPARKLE_RATE[level] ?? SPARKLE_RATE.cozy;
  }

  setMood(mood) {
    const colors = MOOD_COLORS[mood];
    if (colors) this.moodColors = colors.map(hex => new THREE.Color(hex));
  }

  moodColor() {
    return this.moodColors[Math.floor(Math.random() * this.moodColors.length)];
  }

  /** A swirl of glitter rising around Steve as he starts to talk. */
  speechSwirl() {
    if (!this.enabled || !this.sparkleRate) return;
    const count = Math.round(16 * this.sparkleRate);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 0.3 + Math.random() * 0.08;
      this.spawnParticle({
        texKey: i % 3 === 0 ? 'sparkle4' : 'glitter', additive: true,
        x: Math.cos(angle) * radius, y: this.anchorY - 0.5 + (i / count) * 0.2, z: Math.sin(angle) * radius * 0.6,
        vx: -Math.sin(angle) * 0.22, vy: 0.42 + Math.random() * 0.2, vz: Math.cos(angle) * 0.12, drag: 0.9,
        size: 0.05 + Math.random() * 0.04, endSize: 0.012, life: 1.3 + Math.random() * 0.5,
        color: this.moodColor(), twinkle: true, spin: (Math.random() - 0.5) * 3, opacity: 0.9,
      });
    }
  }

  /** A little twinkle where a gesture is happening. */
  cueTwinkle(regions = []) {
    if (!this.enabled || !this.sparkleRate) return;
    const spots = [...new Set(regions)].flatMap(region => REGION_SPOTS[region] || []).slice(0, 3);
    for (const [sx, sy] of spots) {
      const count = Math.round(5 * this.sparkleRate);
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        this.spawnParticle({
          texKey: i === 0 ? 'sparkle4' : 'glitter', additive: true,
          x: sx + (Math.random() - 0.5) * 0.08, y: this.anchorY + sy + (Math.random() - 0.5) * 0.06, z: 0.16,
          vx: Math.cos(angle) * 0.18, vy: Math.sin(angle) * 0.18 + 0.06, drag: 2.4,
          size: i === 0 ? 0.075 : 0.035 + Math.random() * 0.025, endSize: 0.01, life: 0.6 + Math.random() * 0.3,
          color: this.moodColor(), twinkle: true, opacity: 0.95,
        });
      }
    }
  }

  /** Called every frame: mood-tinted glitter drifting around him, and sparkles off his words while he talks. */
  emitSparkle(dt, mouth = 0) {
    if (!this.sparkleRate) return;
    this.sparkleTimers.ambient += dt * 2.6 * this.sparkleRate;
    while (this.sparkleTimers.ambient >= 1) {
      this.sparkleTimers.ambient -= 1;
      const behind = Math.random() < 0.5;
      this.spawnParticle({
        texKey: Math.random() < 0.25 ? 'sparkle4' : 'glitter', additive: true,
        x: (Math.random() - 0.5) * (behind ? 1.4 : 1.0), y: this.anchorY - 0.7 + Math.random() * 1.1,
        z: behind ? -0.4 + Math.random() * 0.2 : 0.18 + Math.random() * 0.12,
        vx: (Math.random() - 0.5) * 0.03, vy: 0.04 + Math.random() * 0.05, wobble: 1.2,
        size: 0.02 + Math.random() * 0.03, endSize: 0.008, life: 3 + Math.random() * 2.5,
        color: this.moodColor(), twinkle: true, opacity: 0.55 + Math.random() * 0.3,
      });
    }
    if (mouth > 0.08) {
      this.sparkleTimers.speech += dt * mouth * 14 * this.sparkleRate;
      while (this.sparkleTimers.speech >= 1) {
        this.sparkleTimers.speech -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.spawnParticle({
          texKey: Math.random() < 0.3 ? 'sparkle4' : 'glitter', additive: true,
          x: side * (0.03 + Math.random() * 0.05), y: this.anchorY + 0.06 + Math.random() * 0.04, z: 0.16,
          vx: side * (0.12 + Math.random() * 0.14), vy: 0.08 + Math.random() * 0.14, vz: 0.06, drag: 1.6,
          size: 0.018 + Math.random() * 0.024, endSize: 0.006, life: 0.7 + Math.random() * 0.5,
          color: this.moodColor(), twinkle: true, opacity: 0.85,
        });
      }
    } else this.sparkleTimers.speech = 0;
  }

  setAnchorY(headWorldY) {
    if (Number.isFinite(headWorldY)) {
      this.anchorY = headWorldY - 0.14;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.group.visible = this.enabled;
    if (!this.enabled) {
      this.clearAll();
    }
  }

  clearAll() {
    for (const p of this.particles) {
      this.group.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.particles.length = 0;
    this.pendingBursts.length = 0;
  }

  setPose(poseId, effectsConfig = {}, retrigger = false) {
    const changed = this.activePoseId !== poseId;
    this.activePoseId = poseId;
    this.effectsConfig = effectsConfig || {};

    if (!this.enabled) return;

    if (changed || retrigger) {
      this.pendingBursts.length = 0;
      if (this.effectsConfig.burstOnEnter) {
        this.triggerBurst(this.effectsConfig.burstOnEnter);
      }
      if (poseId === 'scared') {
        for (let i = 0; i < 14; i++) {
          const angle = (-Math.PI * 0.92) + (i / 13) * (Math.PI * 0.84);
          const dir = Math.cos(angle);
          this.spawnParticle({
            texKey: 'shock',
            additive: false,
            x: dir * (0.2 + Math.random() * 0.16),
            y: this.anchorY + 0.12 + Math.sin(angle) * 0.18,
            z: 0.16,
            vx: dir * (0.38 + Math.random() * 0.28),
            vy: 0.18 + Math.random() * 0.24,
            drag: 2.0,
            size: 0.085 + Math.random() * 0.04,
            endSize: 0.035,
            life: 0.72 + Math.random() * 0.2,
            baseRot: -dir * 0.55,
            opacity: 0.98,
          });
        }
        for (let i = 0; i < 12; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'sweat',
            additive: false,
            x: side * (0.2 + Math.random() * 0.14),
            y: this.anchorY + 0.12 + Math.random() * 0.18,
            z: 0.16,
            vx: side * (0.12 + Math.random() * 0.14),
            vy: -0.14 - Math.random() * 0.12,
            gravity: -0.22,
            size: 0.068 + Math.random() * 0.02,
            endSize: 0.055,
            life: 0.9 + Math.random() * 0.25,
            opacity: 0.96,
          });
        }
      } else if (poseId === 'annoyed') {
        for (const ox of [-0.14, 0.04, 0.18]) {
          this.spawnParticle({
            texKey: 'storm',
            additive: false,
            x: ox,
            y: this.anchorY + 0.34 + Math.random() * 0.08,
            z: 0.14,
            vy: 0.015,
            wobble: 1.8,
            size: 0.15 + Math.random() * 0.04,
            endSize: 0.18,
            life: 1.55,
            opacity: 0.96,
          });
        }
        for (let i = 0; i < 4; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'anger',
            additive: false,
            x: side * (0.2 + Math.random() * 0.12),
            y: this.anchorY + 0.18 + Math.random() * 0.14,
            z: 0.18,
            vx: side * 0.06,
            vy: 0.08,
            size: 0.085,
            endSize: 0.11,
            life: 1.15,
            twinkle: true,
            baseRot: side * 0.2,
            opacity: 0.98,
          });
        }
        for (let i = 0; i < 14; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'steam',
            additive: false,
            x: side * (0.18 + Math.random() * 0.14),
            y: this.anchorY + 0.1 + Math.random() * 0.18,
            z: 0.14,
            vx: side * (0.16 + Math.random() * 0.18),
            vy: 0.24 + Math.random() * 0.2,
            drag: 1.35,
            size: 0.08 + Math.random() * 0.04,
            endSize: 0.17,
            life: 0.95 + Math.random() * 0.25,
            opacity: 0.88,
          });
        }
      } else if (poseId === 'laughing') {
        for (let i = 0; i < 10; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'xd',
            additive: false,
            x: side * (0.18 + Math.random() * 0.18),
            y: this.anchorY + 0.1 + Math.random() * 0.2,
            z: 0.16,
            vx: side * (0.22 + Math.random() * 0.22),
            vy: 0.3 + Math.random() * 0.22,
            gravity: -0.22,
            drag: 1.4,
            size: 0.085 + Math.random() * 0.025,
            endSize: 0.115,
            life: 1.0 + Math.random() * 0.25,
            baseRot: side * (0.15 + Math.random() * 0.2),
            opacity: 0.98,
          });
        }
        for (let i = 0; i < 20; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: i % 2 === 0 ? 'glitter' : 'star5',
            additive: true,
            x: side * (0.14 + Math.random() * 0.24),
            y: this.anchorY + 0.08 + Math.random() * 0.24,
            z: 0.15,
            vx: side * (0.2 + Math.random() * 0.26),
            vy: 0.32 + Math.random() * 0.26,
            gravity: -0.2,
            drag: 1.3,
            size: 0.065 + Math.random() * 0.03,
            endSize: 0.02,
            life: 1.15,
            color: LOGO_COLORS[i % LOGO_COLORS.length],
            twinkle: true,
            opacity: 0.98,
          });
        }
      } else if (poseId === 'happy') {
        const happyKeys = ['glitter', 'glitter', 'sparkle4', 'star5', 'heart'];
        for (let i = 0; i < 36; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const texKey = happyKeys[i % happyKeys.length];
          this.spawnParticle({
            texKey,
            additive: texKey !== 'heart',
            x: side * (0.14 + Math.random() * 0.24),
            y: this.anchorY + 0.06 + Math.random() * 0.24,
            z: 0.14 + Math.random() * 0.08,
            vx: side * (0.18 + Math.random() * 0.26),
            vy: 0.32 + Math.random() * 0.28,
            gravity: -0.18,
            drag: 1.25,
            size: texKey === 'heart' ? 0.095 : texKey === 'glitter' ? 0.065 : 0.085,
            endSize: 0.02,
            life: 1.15 + Math.random() * 0.35,
            color: texKey === 'heart'
              ? PASTEL_HEART_COLORS[i % PASTEL_HEART_COLORS.length]
              : LOGO_COLORS[i % LOGO_COLORS.length],
            twinkle: true,
            opacity: 0.98,
          });
        }
      } else if (poseId === 'thinking') {
        for (const bx of [0.22, -0.24, 0.06]) {
          this.spawnParticle({
            texKey: 'thoughtBubble',
            additive: false,
            x: bx,
            y: this.anchorY + 0.28 + Math.random() * 0.12,
            z: 0.16,
            vy: 0.05 + Math.random() * 0.04,
            wobble: 2.0,
            size: 0.13 + Math.random() * 0.03,
            endSize: 0.155,
            life: 1.5,
            opacity: 0.96,
          });
        }
        for (let i = 0; i < 18; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: i % 2 === 0 ? 'sparkle4' : 'star5',
            additive: true,
            x: side * (0.16 + Math.random() * 0.2),
            y: this.anchorY + 0.08 + Math.random() * 0.24,
            z: 0.15,
            vx: side * (0.12 + Math.random() * 0.14),
            vy: 0.22 + Math.random() * 0.18,
            drag: 1.4,
            size: 0.065 + Math.random() * 0.03,
            endSize: 0.015,
            life: 1.15,
            color: LOGO_COLORS[i % 2 === 0 ? 3 : 2],
            twinkle: true,
            opacity: 0.95,
          });
        }
      } else if (poseId === 'confused') {
        for (let i = 0; i < 14; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'question',
            additive: false,
            x: side * (0.18 + Math.random() * 0.18),
            y: this.anchorY + 0.1 + Math.random() * 0.22,
            z: 0.16,
            vx: side * (0.16 + Math.random() * 0.18),
            vy: 0.22 + Math.random() * 0.18,
            drag: 1.5,
            size: 0.075 + Math.random() * 0.025,
            endSize: 0.07,
            life: 1.2 + Math.random() * 0.25,
            wobble: 4.0,
            baseRot: side * (0.18 + Math.random() * 0.25),
            opacity: 0.96,
          });
        }
        for (let i = 0; i < 12; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: 'glitter',
            additive: true,
            x: side * (0.18 + Math.random() * 0.2),
            y: this.anchorY + 0.08 + Math.random() * 0.22,
            z: 0.15,
            vx: side * (0.18 + Math.random() * 0.16),
            vy: 0.24 + Math.random() * 0.16,
            drag: 1.4,
            size: 0.065,
            endSize: 0.015,
            life: 1.0,
            color: LOGO_COLORS[3],
            twinkle: true,
            opacity: 0.95,
          });
        }
      } else if (poseId === 'excited') {
        const excitedKeys = ['star5', 'sparkle4', 'glitter', 'paw', 'heart'];
        for (let i = 0; i < 30; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const texKey = excitedKeys[i % excitedKeys.length];
          this.spawnParticle({
            texKey,
            additive: texKey !== 'paw' && texKey !== 'heart',
            x: side * (0.14 + Math.random() * 0.24),
            y: this.anchorY + 0.08 + Math.random() * 0.24,
            z: 0.15 + Math.random() * 0.06,
            vx: side * (0.24 + Math.random() * 0.26),
            vy: 0.34 + Math.random() * 0.26,
            gravity: -0.2,
            drag: 1.3,
            size: texKey === 'paw' || texKey === 'heart' ? 0.095 : 0.08,
            endSize: 0.025,
            life: 1.1 + Math.random() * 0.3,
            color: LOGO_COLORS[i % LOGO_COLORS.length],
            twinkle: true,
            opacity: 0.98,
          });
        }
      } else if (poseId === 'speaking') {
        for (let i = 0; i < 18; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          this.spawnParticle({
            texKey: i % 2 === 0 ? 'sparkle4' : 'glitter',
            additive: true,
            x: side * (0.16 + Math.random() * 0.22),
            y: this.anchorY + 0.08 + Math.random() * 0.22,
            z: 0.14,
            vx: side * (0.16 + Math.random() * 0.16),
            vy: 0.22 + Math.random() * 0.16,
            drag: 1.5,
            size: 0.065 + Math.random() * 0.025,
            endSize: 0.015,
            life: 1.0,
            color: LOGO_COLORS[i % LOGO_COLORS.length],
            twinkle: true,
            opacity: 0.95,
          });
        }
      }
    }
  }

  triggerBurst(kind = 'fireworks') {
    if (!this.enabled) return;

    if (kind === 'fireworks_joy') {
      this.spawnFireworkAt(-0.34, this.anchorY + 0.28, -0.24, true);
      this.pendingBursts.push({ delay: 0.22, x: 0.36, y: this.anchorY + 0.34, z: -0.22, withHearts: true });
      this.pendingBursts.push({ delay: 0.52, x: 0.0, y: this.anchorY + 0.46, z: -0.28, withHearts: true });
      return;
    }

    this.spawnFireworkAt(-0.36, this.anchorY + 0.32, -0.24, true);
    this.pendingBursts.push({ delay: 0.24, x: 0.36, y: this.anchorY + 0.36, z: -0.22, withHearts: true });
  }

  spawnParticle({
    texKey,
    additive = false,
    x,
    y,
    z,
    vx = 0,
    vy = 0,
    vz = 0,
    gravity = 0,
    drag = 0,
    size = 0.08,
    endSize = null,
    life = 1.4,
    color = null,
    twinkle = false,
    wobble = 0,
    spin = 0,
    baseRot = 0,
    opacity = 1.0,
  }) {
    if (this.particles.length >= this.maxParticles) {
      const oldest = this.particles.shift();
      this.group.remove(oldest.sprite);
      oldest.sprite.material.dispose();
    }

    const mat = new THREE.SpriteMaterial({
      map: this.textures[texKey],
      color: color ? color.clone() : new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    mat.rotation = baseRot;

    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size, 1);
    this.group.add(sprite);

    this.particles.push({
      sprite,
      vx,
      vy,
      vz,
      gravity,
      drag,
      size,
      endSize: endSize ?? size,
      age: 0,
      life,
      twinkle,
      twinklePhase: Math.random() * Math.PI * 2,
      wobble,
      spin,
      maxOpacity: opacity,
    });
  }

  spawnFireworkAt(cx, cy, cz, withHearts = false) {
    const count = 24;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 0.42 + Math.random() * 0.48;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed + 0.08;
      const vz = (Math.random() - 0.5) * 0.16;
      const useStar = i % 3 === 0;
      const color = LOGO_COLORS[i % LOGO_COLORS.length];

      this.spawnParticle({
        texKey: useStar ? 'star5' : 'sparkle4',
        additive: true,
        x: cx,
        y: cy,
        z: cz,
        vx,
        vy,
        vz,
        gravity: -0.45,
        drag: 1.6,
        size: useStar ? 0.09 : 0.11,
        endSize: 0.02,
        life: 0.85 + Math.random() * 0.45,
        color,
        twinkle: true,
        spin: (Math.random() - 0.5) * 3.0,
        opacity: 1.0,
      });
    }

    // Inner glitter dust puff
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.15 + Math.random() * 0.28;
      this.spawnParticle({
        texKey: 'glitter',
        additive: true,
        x: cx,
        y: cy,
        z: cz - 0.02,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        gravity: -0.18,
        drag: 1.2,
        size: 0.075,
        endSize: 0.015,
        life: 0.9 + Math.random() * 0.5,
        color: LOGO_COLORS[i % LOGO_COLORS.length],
        twinkle: true,
        opacity: 0.9,
      });
    }

    if (withHearts) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        this.spawnParticle({
          texKey: 'heart',
          additive: false,
          x: cx,
          y: cy,
          z: cz + 0.04,
          vx: Math.cos(a) * 0.28,
          vy: Math.sin(a) * 0.25 + 0.14,
          gravity: -0.12,
          drag: 1.0,
          size: 0.075,
          endSize: 0.06,
          life: 1.25,
          color: PASTEL_HEART_COLORS[i % PASTEL_HEART_COLORS.length],
          wobble: 2.5,
          opacity: 0.95,
        });
      }
    }
  }

  sideSpawnX(minRadius = 0.24, maxRadius = 0.58) {
    const sign = Math.random() < 0.5 ? -1 : 1;
    return sign * (minRadius + Math.random() * (maxRadius - minRadius));
  }

  emitContinuous(dt) {
    const cfg = this.effectsConfig;

    // 1. Ambient holographic glitter
    const glitterRate = cfg.ambientGlitter || 0;
    if (glitterRate > 0) {
      this.timers.glitter += dt * (6 + glitterRate * 55);
      while (this.timers.glitter >= 1) {
        this.timers.glitter -= 1;
        const behind = Math.random() < 0.45;
        const x = behind ? (Math.random() - 0.5) * 1.15 : this.sideSpawnX(0.22, 0.62);
        const y = this.anchorY - 0.35 + Math.random() * 0.9;
        const z = behind ? -0.35 + Math.random() * 0.2 : 0.12 + Math.random() * 0.14;
        this.spawnParticle({
          texKey: Math.random() < 0.35 ? 'sparkle4' : 'glitter',
          additive: true,
          x,
          y,
          z,
          vx: (Math.random() - 0.5) * 0.06,
          vy: 0.09 + Math.random() * 0.12,
          size: 0.045 + Math.random() * 0.055,
          endSize: 0.012,
          life: 1.5 + Math.random() * 1.1,
          color: LOGO_COLORS[Math.floor(Math.random() * LOGO_COLORS.length)],
          twinkle: true,
          opacity: 0.65 + glitterRate * 0.35,
        });
      }
    }

    // 2. Crisp 4-point sparkles & stars
    if (cfg.sparkles) {
      this.timers.sparkle += dt * 4.5;
      while (this.timers.sparkle >= 1) {
        this.timers.sparkle -= 1;
        const behind = Math.random() < 0.5;
        this.spawnParticle({
          texKey: Math.random() < 0.7 ? 'sparkle4' : 'star5',
          additive: true,
          x: behind ? (Math.random() - 0.5) * 0.95 : this.sideSpawnX(0.28, 0.55),
          y: this.anchorY - 0.18 + Math.random() * 0.65,
          z: behind ? -0.22 : 0.15,
          vy: 0.08 + Math.random() * 0.08,
          size: 0.065 + Math.random() * 0.05,
          endSize: 0.02,
          life: 0.95 + Math.random() * 0.5,
          color: LOGO_COLORS[Math.floor(Math.random() * LOGO_COLORS.length)],
          twinkle: true,
          spin: (Math.random() - 0.5) * 1.5,
          opacity: 0.95,
        });
      }
    }

    // 3. Pastel hearts (happy, excited, laughing)
    if (cfg.hearts) {
      this.timers.heart += dt * 2.2;
      while (this.timers.heart >= 1) {
        this.timers.heart -= 1;
        this.spawnParticle({
          texKey: 'heart',
          additive: false,
          x: this.sideSpawnX(0.27, 0.52),
          y: this.anchorY - 0.25 + Math.random() * 0.3,
          z: 0.14,
          vy: 0.18 + Math.random() * 0.1,
          size: 0.068 + Math.random() * 0.025,
          endSize: 0.055,
          life: 1.7,
          color: PASTEL_HEART_COLORS[Math.floor(Math.random() * PASTEL_HEART_COLORS.length)],
          wobble: 3.0,
          opacity: 0.95,
        });
      }
    }

    // 4. Cute paw prints (happy, excited)
    if (cfg.paws) {
      this.timers.paw += dt * 0.85;
      while (this.timers.paw >= 1) {
        this.timers.paw -= 1;
        this.spawnParticle({
          texKey: 'paw',
          additive: false,
          x: this.sideSpawnX(0.32, 0.54),
          y: this.anchorY - 0.26,
          z: 0.12,
          vy: 0.16,
          size: 0.075,
          endSize: 0.065,
          life: 1.8,
          wobble: 2.2,
          baseRot: (Math.random() - 0.5) * 0.45,
          opacity: 0.92,
        });
      }
    }

    // 5. Looping fireworks for Excited
    if (cfg.fireworksLoop) {
      this.timers.firework += dt;
      if (this.timers.firework >= 1.35) {
        this.timers.firework = 0;
        const fx = this.sideSpawnX(0.24, 0.44);
        const fy = this.anchorY + 0.18 + Math.random() * 0.24;
        this.spawnFireworkAt(fx, fy, -0.24, Math.random() < 0.6);
      }
    }

    // 6. Thinking sparkles drifting up-right
    if (cfg.thoughtSparkles) {
      this.timers.thought += dt * 2.6;
      while (this.timers.thought >= 1) {
        this.timers.thought -= 1;
        this.spawnParticle({
          texKey: Math.random() < 0.55 ? 'sparkle4' : 'glitter',
          additive: true,
          x: 0.2 + Math.random() * 0.24,
          y: this.anchorY + 0.16 + Math.random() * 0.18,
          z: 0.12,
          vx: 0.07,
          vy: 0.12,
          size: 0.06,
          endSize: 0.02,
          life: 1.25,
          color: Math.random() < 0.5 ? LOGO_COLORS[2] : LOGO_COLORS[3],
          twinkle: true,
          opacity: 0.9,
        });
      }
    }

    // 7. Confused floating question marks
    if (cfg.confusedMarks) {
      this.timers.confused += dt * 1.15;
      while (this.timers.confused >= 1) {
        this.timers.confused -= 1;
        this.spawnParticle({
          texKey: 'question',
          additive: false,
          x: (Math.random() < 0.5 ? -1 : 1) * (0.23 + Math.random() * 0.1),
          y: this.anchorY + 0.2 + Math.random() * 0.12,
          z: 0.16,
          vy: 0.1,
          size: 0.08,
          endSize: 0.075,
          life: 1.45,
          wobble: 3.5,
          baseRot: (Math.random() - 0.5) * 0.35,
          opacity: 0.95,
        });
      }
    }

    // 8. Annoyed comic irritation mark + rising steam puffs
    if (cfg.annoyedMark) {
      this.timers.annoyed += dt * 1.15;
      if (this.timers.annoyed >= 1) {
        this.timers.annoyed = 0;
        this.spawnParticle({
          texKey: 'anger',
          additive: false,
          x: -0.22 + (Math.random() - 0.5) * 0.04,
          y: this.anchorY + 0.24 + (Math.random() - 0.5) * 0.04,
          z: 0.18,
          vy: 0.02,
          size: 0.085,
          endSize: 0.105,
          life: 1.05,
          twinkle: true,
          baseRot: 0.15,
          opacity: 0.96,
        });
        const side = Math.random() < 0.5 ? -1 : 1;
        this.spawnParticle({
          texKey: 'storm',
          additive: false,
          x: (Math.random() - 0.5) * 0.08,
          y: this.anchorY + 0.35,
          z: 0.14,
          vy: 0.015,
          wobble: 1.8,
          size: 0.15,
          endSize: 0.17,
          life: 1.35,
          opacity: 0.94,
        });
        this.spawnParticle({
          texKey: 'steam',
          additive: false,
          x: side * (0.22 + Math.random() * 0.05),
          y: this.anchorY + 0.15,
          z: 0.14,
          vx: side * 0.09,
          vy: 0.22,
          drag: 1.1,
          size: 0.075,
          endSize: 0.145,
          life: 0.95,
          opacity: 0.78,
        });
      }
    }

    // 9. Scared anime sweatdrop + spook scatter
    if (cfg.scaredDrops) {
      this.timers.scared += dt * 2.4;
      while (this.timers.scared >= 1) {
        this.timers.scared -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.spawnParticle({
          texKey: 'sweat',
          additive: false,
          x: side * (0.23 + Math.random() * 0.06),
          y: this.anchorY + 0.22,
          z: 0.16,
          vx: side * (0.04 + Math.random() * 0.05),
          vy: -0.16,
          gravity: -0.18,
          size: 0.072,
          endSize: 0.062,
          life: 0.95,
          opacity: 0.96,
        });
      }
    }
  }

  update(dt) {
    if (!this.enabled) return;

    // Staggered burst queue
    for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
      this.pendingBursts[i].delay -= dt;
      if (this.pendingBursts[i].delay <= 0) {
        const b = this.pendingBursts.splice(i, 1)[0];
        this.spawnFireworkAt(b.x, b.y, b.z, b.withHearts);
      }
    }

    this.emitContinuous(dt);

    // Integrate & animate active sprites
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.age / p.life;
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.vz *= damp;
      }
      p.vy += p.gravity * dt;

      const wob = p.wobble ? Math.sin(p.age * 5.0 + p.twinklePhase) * p.wobble * 0.025 : 0;
      p.sprite.position.x += (p.vx + wob) * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;

      const s = THREE.MathUtils.lerp(p.size, p.endSize, t);
      const twinkleMult = p.twinkle ? 0.65 + 0.35 * Math.sin(p.age * 14 + p.twinklePhase) : 1.0;
      p.sprite.scale.set(s * twinkleMult, s * twinkleMult, 1);

      if (p.spin) {
        p.sprite.material.rotation += p.spin * dt;
      }

      // Smooth fade-in and fade-out envelope
      const fadeIn = Math.min(1, t / 0.16);
      const fadeOut = Math.min(1, (1 - t) / 0.3);
      p.sprite.material.opacity = p.maxOpacity * fadeIn * fadeOut * (p.twinkle ? 0.72 + 0.28 * Math.sin(p.age * 16 + p.twinklePhase) : 1);
    }
  }
}
