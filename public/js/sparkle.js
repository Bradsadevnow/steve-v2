// Glitter for the cockpit: one place for the Sparkle level, star bursts, flying stars, fireworks,
// the drifting dust behind the panels, and the cursor trail. Everything is drawn on two canvases that
// never catch clicks, and nothing runs while the level is Off or the tab is hidden.

export const SPARKLE_LEVELS = ['off', 'cozy', 'max'];
const STORAGE_KEY = 'steve.sparkle';
const COLORS = ['#ffd1ee', '#ff9fdc', '#f58ad5', '#c9a6ff', '#fff3ff', '#ffd98a'];
const DUST = { cozy: 46, max: 96 };
const BURST_SCALE = { cozy: 1, max: 1.8 };
// The cursor trail: how far apart drops of glitter fall along the path, and how many each drop has.
const TRAIL = { cozy: { step: 4, per: 3, size: 3.4 }, max: { step: 3, per: 4, size: 4.4 } };
const MAX_PARTICLES = 1400;

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** The saved level; people who ask their system for less motion start with Off. */
export function sparkleLevel() {
  const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
  if (SPARKLE_LEVELS.includes(saved)) return saved;
  return reducedMotion() ? 'off' : 'cozy';
}

let level = 'off';
let overlay = null;
let backdrop = null;
let particles = [];
let dust = [];
let frame = 0;
let lastTime = 0;
let lastTrail = null;

function makeCanvas(className) {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  return canvas;
}

function fit(canvas) {
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const width = innerWidth;
  const height = innerHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

const pick = list => list[Math.floor(Math.random() * list.length)];

/** A four-pointed twinkle. */
function star(ctx, x, y, r, color, alpha, spin = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = r > 3 ? r * 2.2 : 0;   // tiny trail stars skip the blur so a thick trail stays smooth
  ctx.beginPath();
  const inner = r * 0.28;
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 ? inner : r;
    const angle = (i * Math.PI) / 4;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function seedDust() {
  const count = DUST[level] || 0;
  dust = Array.from({ length: count }, () => ({
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight,
    r: 0.6 + Math.random() * 1.9,
    drift: 4 + Math.random() * 10,
    sway: Math.random() * Math.PI * 2,
    twinkle: 0.6 + Math.random() * 1.6,
    phase: Math.random() * Math.PI * 2,
    color: pick(COLORS),
    sparkly: Math.random() < 0.22,
  }));
}

function tick(now) {
  frame = 0;
  if (level === 'off' || document.hidden) return;
  const dt = Math.min(0.05, (now - (lastTime || now)) / 1000);
  lastTime = now;
  const seconds = now / 1000;

  const back = fit(backdrop);
  back.clearRect(0, 0, innerWidth, innerHeight);
  for (const mote of dust) {
    mote.y -= mote.drift * dt;
    mote.x += Math.sin(seconds * 0.4 + mote.sway) * 6 * dt;
    if (mote.y < -6) {
      mote.y = innerHeight + 6;
      mote.x = Math.random() * innerWidth;
    }
    const glow = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(seconds * mote.twinkle + mote.phase));
    if (mote.sparkly) star(back, mote.x, mote.y, mote.r * 2.4, mote.color, glow * 0.8, seconds * 0.3 + mote.phase);
    else {
      back.globalAlpha = glow * 0.7;
      back.fillStyle = mote.color;
      back.beginPath();
      back.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      back.fill();
    }
  }
  back.globalAlpha = 1;

  const front = fit(overlay);
  front.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter(p => (p.age += dt) < p.life);
  for (const p of particles) {
    if (p.path) {
      // A flying star follows a curve and leaves a short trail.
      const t = Math.min(1, p.age / p.life);
      const ease = t * t * (3 - 2 * t);
      const x = (1 - ease) ** 2 * p.from.x + 2 * (1 - ease) * ease * p.via.x + ease ** 2 * p.to.x;
      const y = (1 - ease) ** 2 * p.from.y + 2 * (1 - ease) * ease * p.via.y + ease ** 2 * p.to.y;
      if (Math.random() < 0.7) spawn(x, y, { count: 1, speed: 18, life: 0.5, size: 2.2 });
      star(front, x, y, p.size, p.color, 1, p.age * 6);
      if (t >= 1 && !p.landed) {
        p.landed = true;
        p.onLand?.();
      }
      continue;
    }
    p.vy += p.gravity * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const fade = 1 - p.age / p.life;
    if (p.dot) {
      front.globalAlpha = fade;
      front.fillStyle = p.color;
      front.beginPath();
      front.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
      front.fill();
      front.globalAlpha = 1;
    } else star(front, p.x, p.y, p.size * (0.4 + 0.6 * fade), p.color, fade, p.spin + p.age * p.spinRate);
  }
  schedule();
}

function schedule() {
  if (!frame && level !== 'off' && !document.hidden) frame = requestAnimationFrame(tick);
}

function spawn(x, y, { count = 14, speed = 150, life = 0.9, size = 5, gravity = 60, colors = COLORS } = {}) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.35 + Math.random() * 0.65);
    particles.push({
      x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity - speed * 0.2,
      age: 0, life: life * (0.6 + Math.random() * 0.6), size: size * (0.5 + Math.random() * 0.8),
      color: pick(colors), spin: Math.random() * Math.PI, spinRate: (Math.random() - 0.5) * 8, gravity,
      dot: Math.random() < 0.35,
    });
  }
}

function centerOf(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

const onScreen = element => {
  if (!element || element.closest('[hidden]')) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.bottom > 0 && rect.top < innerHeight;
};

/** The feeling family behind a reaction id like "curious" or "curious.unexplored_consequence". */
export function feelingOf(reaction) {
  return String(reaction || '').split('.')[0].toLowerCase();
}

/** A burst of stars at a point. */
export function burst(x, y, options = {}) {
  if (level === 'off') return;
  const scale = BURST_SCALE[level];
  spawn(x, y, { ...options, count: Math.round((options.count ?? 14) * scale) });
  schedule();
}

/** A burst from the middle of an element, if it's on screen. */
export function burstFrom(element, options = {}) {
  if (level === 'off' || !onScreen(element)) return;
  const { x, y } = centerOf(element);
  burst(x, y, options);
}

/** A star that flies from one element to another and bursts where it lands. */
export function flyStar(from, to, { onLand } = {}) {
  if (level === 'off' || !onScreen(from)) {
    onLand?.();
    return;
  }
  const start = centerOf(from);
  const end = onScreen(to) ? centerOf(to) : { x: start.x, y: -20 };
  particles.push({
    path: true, from: start, to: end,
    via: { x: (start.x + end.x) / 2 + (Math.random() - 0.5) * 160, y: Math.min(start.y, end.y) - 120 },
    age: 0, life: 0.95, size: 8, color: '#ffe9a8',
    onLand: () => {
      burst(end.x, end.y, { count: 18, speed: 170 });
      if (onScreen(to)) {
        to.classList.remove('sparkle-catch');
        void to.offsetWidth;
        to.classList.add('sparkle-catch');
      }
      onLand?.();
    },
  });
  schedule();
}

/** An approved memory flies up into the constellation, or into the Memory tab when the map isn't showing. */
export function sendToSky(from) {
  const sky = document.getElementById('memory-sky');
  flyStar(from, onScreen(sky) ? sky : document.querySelector('.view-btn[data-view="memory"]'));
}

/** A shower of bursts across an element for about a second and a half. */
export function fireworks(element) {
  if (level === 'off' || !onScreen(element)) return;
  const rect = element.getBoundingClientRect();
  const shots = level === 'max' ? 9 : 5;
  for (let i = 0; i < shots; i++) {
    setTimeout(() => {
      const x = rect.left + rect.width * (0.15 + Math.random() * 0.7);
      const y = rect.top + rect.height * (0.15 + Math.random() * 0.6);
      burst(x, y, { count: 22, speed: 230, life: 1.3, size: 6, gravity: 90 });
    }, i * 170 + Math.random() * 120);
  }
}

/** One drop of trail glitter: mostly tiny dots, some twinkling stars, drifting down as they fade. */
function trailDrop(x, y, { per, size }) {
  for (let i = 0; i < per; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 8 + Math.random() * 30;
    particles.push({
      x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed + 10,
      age: 0, life: 0.7 + Math.random() * 0.8, size: size * (0.45 + Math.random() * 0.9),
      color: pick(COLORS), spin: Math.random() * Math.PI, spinRate: (Math.random() - 0.5) * 10, gravity: 55,
      dot: Math.random() < 0.55,
    });
  }
}

function onPointerMove(event) {
  const trail = TRAIL[level];
  if (!trail || event.pointerType === 'touch') return;
  // Every point the pointer passed through since the last event, so fast moves leave an unbroken trail.
  const points = event.getCoalescedEvents?.().length ? event.getCoalescedEvents() : [event];
  for (const { clientX: x, clientY: y } of points) {
    if (!lastTrail) {
      lastTrail = { x, y };
      continue;
    }
    const distance = Math.hypot(x - lastTrail.x, y - lastTrail.y);
    if (distance > 160) {
      lastTrail = { x, y };   // the pointer jumped (left the window and came back): don't draw a line across
      continue;
    }
    const steps = Math.floor(distance / trail.step);
    for (let i = 1; i <= steps; i++) {
      const t = (i * trail.step) / distance;
      trailDrop(lastTrail.x + (x - lastTrail.x) * t, lastTrail.y + (y - lastTrail.y) * t, trail);
    }
    if (steps) lastTrail = { x, y };
  }
  if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
  schedule();
}

function apply(next) {
  level = next;
  document.documentElement.dataset.sparkle = level;
  if (level === 'off') {
    particles = [];
    dust = [];
    for (const canvas of [overlay, backdrop]) canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  overlay ??= makeCanvas('sparkle-overlay');
  backdrop ??= makeCanvas('sparkle-dust');
  seedDust();
  schedule();
}

/** Save a new level and switch to it everywhere at once. */
export function setSparkleLevel(next) {
  if (!SPARKLE_LEVELS.includes(next)) return;
  globalThis.localStorage?.setItem(STORAGE_KEY, next);
  apply(next);
  document.dispatchEvent(new CustomEvent('sparklechange', { detail: { level: next } }));
}

/** Starts the glitter at the saved level. Call once when the page loads. */
export function initSparkle() {
  apply(sparkleLevel());
  addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', () => { lastTrail = null; });
  addEventListener('resize', () => { if (level !== 'off') seedDust(); });
  // A frame asked for while the tab was hidden may never come, so start the loop afresh when it shows.
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    schedule();
  });
  addEventListener('pageshow', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    schedule();
  });
}
