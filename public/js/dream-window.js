// The imagination window (Brad, 2026-12-09): while Steve tells a dream, the stage becomes a window into it.
// The scene's painted picture fills the stage behind him and drifts, dissolving into the close-up partway through.
// As he names a character or a thing, its anchor materializes beside him in a glowing thought bubble: characters
// on his right, things on his left. A newcomer takes the old one's place, and a bubble fades once he stops
// talking about it. Naming a place mid-scene dissolves the backdrop into that place.

import { EMOTION_COLORS, feelingOf } from './feelings.js';

const FEELING_COLORS = { ...Object.fromEntries(Object.entries(EMOTION_COLORS).map(([id, [color]]) => [id, color])), neutral: '#ffa5dc' };
const CROSSFADE_MS = 1400;
const DETAIL_FADE_MS = 1000;
const BUBBLE_OUT_MS = 900;
/** A bubble stays this many sentences after the last time he names it. */
export const LINGER_SENTENCES = 2;

const STYLE = `
.dream-window { position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: 0; transition: opacity 1.2s ease;
  --feeling: #ffa5dc; background: #120c1a; overflow: hidden; }
.dream-window.visible { opacity: 1; }
.dream-window-slide { position: absolute; inset: -4%; opacity: 0; transition: opacity var(--dissolve, ${CROSSFADE_MS}ms) ease;
  background: radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--slide-feeling) 45%, transparent), transparent 70%),
  linear-gradient(160deg, color-mix(in srgb, var(--slide-feeling) 25%, #2a1834), #120c1a); }
.dream-window-slide.shown { opacity: 1; }
.dream-window-slide.under { z-index: 1; }
.dream-window-slide.front { z-index: 2; }
.dream-window-image { display: block; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 500ms ease;
  filter: saturate(1.08) brightness(.82) blur(1.2px); }
.dream-window-image.ready { opacity: 1; }
.dream-window-slide.drift { animation: dream-window-drift var(--drift, 16s) ease-in-out forwards; }
.dream-window-slide.drift.alt { animation-name: dream-window-drift-alt; }
@keyframes dream-window-drift { from { transform: scale(1.02) translate(0, 0); } to { transform: scale(1.1) translate(-1.8%, -1.2%); } }
@keyframes dream-window-drift-alt { from { transform: scale(1.1) translate(1.6%, 1.2%); } to { transform: scale(1.02) translate(-.4%, 0); } }
.dream-window::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none;
  background: radial-gradient(ellipse 34% 62% at 50% 62%, color-mix(in srgb, var(--feeling) 16%, transparent), transparent 100%),
  radial-gradient(ellipse at center, transparent 48%, #0d0814d0 100%); transition: background 1s ease; }
.dream-window-motes { position: absolute; inset: 0; z-index: 4; }
.dream-window-mote { position: absolute; bottom: -4vh; width: var(--size, 6px); height: var(--size, 6px); border-radius: 50%;
  background: color-mix(in srgb, var(--feeling) 70%, #fff); box-shadow: 0 0 10px var(--feeling); opacity: 0;
  animation: dream-window-mote var(--rise, 9s) linear var(--delay, 0s) infinite; }
@keyframes dream-window-mote { 0% { opacity: 0; transform: translate(0, 0); } 15% { opacity: .8; } 85% { opacity: .6; }
  100% { opacity: 0; transform: translate(var(--sway, 20px), -110vh); } }

.dream-thoughts { position: fixed; inset: 0; z-index: 35; pointer-events: none; }
.dream-thought { position: absolute; top: 15vh; width: min(30vh, 25vw); aspect-ratio: 1; --tilt: 0deg;
  opacity: 0; transform: scale(.35) rotate(var(--tilt)); filter: blur(10px);
  transition: opacity .9s ease, transform 1s cubic-bezier(.2, 1.5, .4, 1), filter .9s ease; }
.dream-thought.side-right { left: 7vw; --tilt: -4deg; }
.dream-thought.side-left { right: 7vw; --tilt: 4deg; }
.dream-thought.shown { opacity: 1; transform: scale(1) rotate(var(--tilt)); filter: blur(0); }
.dream-thought.leaving { opacity: 0; transform: translateY(-6vh) scale(.82) rotate(var(--tilt)); filter: blur(12px);
  transition: opacity ${BUBBLE_OUT_MS}ms ease, transform ${BUBBLE_OUT_MS}ms ease, filter ${BUBBLE_OUT_MS}ms ease; }
.dream-thought-float { position: absolute; inset: 0; animation: dream-thought-float 5.5s ease-in-out infinite; }
.dream-thought.side-left .dream-thought-float { animation-delay: -2.7s; }
@keyframes dream-thought-float { 50% { transform: translateY(-1.6vh) rotate(1.2deg); } }
.dream-thought-halo { position: absolute; inset: -9%; border-radius: 50%;
  background: conic-gradient(from 0deg, transparent, color-mix(in srgb, var(--feeling) 80%, #fff), transparent 30%,
  color-mix(in srgb, var(--feeling) 55%, #fff), transparent 62%, #fff8, transparent 85%);
  -webkit-mask: radial-gradient(circle, transparent 60%, #000 62%, #000 69%, transparent 71%);
          mask: radial-gradient(circle, transparent 60%, #000 62%, #000 69%, transparent 71%);
  animation: dream-thought-spin 9s linear infinite; filter: drop-shadow(0 0 8px var(--feeling)); }
@keyframes dream-thought-spin { to { transform: rotate(1turn); } }
.dream-thought-orb { position: absolute; inset: 0; border-radius: 50%; overflow: hidden;
  background: radial-gradient(circle at 50% 45%, #fff8ee 0%, #fff3e6 55%, color-mix(in srgb, var(--feeling) 45%, #fff3e6) 100%);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--feeling) 60%, #fff), 0 0 40px color-mix(in srgb, var(--feeling) 75%, transparent),
  0 0 90px color-mix(in srgb, var(--feeling) 35%, transparent), inset 0 0 40px color-mix(in srgb, var(--feeling) 40%, transparent); }
.dream-thought-orb img { position: absolute; inset: 6%; width: 88%; height: 88%; object-fit: contain;
  -webkit-mask: radial-gradient(circle, #000 52%, transparent 71%); mask: radial-gradient(circle, #000 52%, transparent 71%); }
.dream-thought-orb::after { content: ""; position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at 30% 22%, #ffffffb0, transparent 22%), radial-gradient(circle at 72% 80%, #ffffff40, transparent 18%); }
.dream-thought-tail { position: absolute; border-radius: 50%; background: #fff3e6;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--feeling) 60%, #fff), 0 0 16px var(--feeling); }
.dream-thought-tail.t1 { width: 9%; aspect-ratio: 1; bottom: -6%; }
.dream-thought-tail.t2 { width: 5.5%; aspect-ratio: 1; bottom: -15%; }
.dream-thought.side-right .dream-thought-tail.t1 { right: 6%; } .dream-thought.side-right .dream-thought-tail.t2 { right: -3%; }
.dream-thought.side-left .dream-thought-tail.t1 { left: 6%; } .dream-thought.side-left .dream-thought-tail.t2 { left: -3%; }
.dream-thought-name { position: absolute; left: 50%; bottom: -3%; transform: translate(-50%, 50%) rotate(calc(var(--tilt) * -.6));
  max-width: 120%; padding: 5px 14px; border-radius: 999px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font: 700 clamp(12px, 1.7vh, 19px)/1.25 "Shantell Sans", sans-serif; color: #2a1631;
  background: linear-gradient(120deg, #ffe0f4, #ffc6ea 50%, #e3d4ff); box-shadow: 0 0 18px #ff9bd877, 0 4px 12px #0007; }
.dream-thought-star { position: absolute; z-index: 2; font-size: var(--size, 18px); color: var(--feeling); pointer-events: none;
  text-shadow: 0 0 10px var(--feeling), 0 0 2px #fff; animation: dream-window-star 1.4s ease-out forwards; }
@keyframes dream-window-star { 0% { opacity: 0; transform: translate(0, 0) scale(.3) rotate(0deg); } 25% { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(1.1) rotate(160deg); } }

.dream-window-title { position: fixed; left: 50%; bottom: 6vh; z-index: 36; transform: translate(-50%, 30%) scale(.9); white-space: nowrap;
  padding: 8px 22px; border-radius: 999px; font: 700 clamp(15px, 2.4vh, 28px)/1.2 "Shantell Sans", sans-serif; color: #2a1631;
  background: linear-gradient(120deg, #ffe0f4, #ffc6ea 50%, #e3d4ff); box-shadow: 0 0 28px #ff9bd8aa, 0 4px 14px #0008;
  opacity: 0; pointer-events: none; transition: opacity .8s ease, transform .8s cubic-bezier(.2, 1.5, .4, 1); }
.dream-window-title.shown { opacity: 1; transform: translate(-50%, 0) rotate(-1.5deg); }
.dream-petal-entry { position: fixed; inset: 0; overflow: hidden; z-index: 34; pointer-events: none; }
.dream-petal { position: absolute; top: var(--petal-y); left: var(--petal-x);
  width: var(--petal-size); height: calc(var(--petal-size) * .66);
  border-radius: 86% 20% 75% 36%; background: linear-gradient(140deg, #fff0f9, #ffaddb 65%, #ba66a5);
  box-shadow: 0 0 9px #ffa5dc85; opacity: 0;
  animation: dream-petal-drift var(--petal-time) ease-out var(--petal-delay) both; }
@keyframes dream-petal-drift {
  0% { transform: translate(-8vw, -10vh) rotate(-40deg); opacity: 0; }
  22% { opacity: .84; }
  58% { transform: translate(18vw, 15vh) rotate(115deg); opacity: .7; }
  100% { transform: translate(33vw, 34vh) rotate(245deg); opacity: 0; }
}
:root[data-sparkle="off"] .dream-petal-entry { display: none; }
@media (prefers-reduced-motion: reduce) { .dream-petal-entry { display: none; } }
.dream-window-dots { position: fixed; left: 50%; bottom: 2.2vh; z-index: 36; transform: translateX(-50%); display: flex; gap: 9px;
  opacity: 0; transition: opacity .8s ease; pointer-events: none; }
.dream-window-dots.shown { opacity: 1; }
.dream-window-dots span { width: 9px; height: 9px; border-radius: 50%; background: #ffffff40; transition: background .5s, transform .5s, box-shadow .5s; }
.dream-window-dots span.on { background: var(--feeling); transform: scale(1.35); box-shadow: 0 0 10px var(--feeling); }
.dream-window-dots span.done { background: #ffffffa0; }
@media (prefers-reduced-motion: reduce) {
  .dream-window-slide.drift, .dream-thought-float, .dream-thought-halo, .dream-window-mote { animation: none; }
  .dream-thought, .dream-thought.leaving { transition: opacity .5s ease; transform: none; filter: none; }
}
`;

/** Which bubble a world piece goes in: characters on one side, things on the other. Places become the backdrop. */
export function thoughtSide(type) {
  if (type === 'place') return null;
  return type === 'character' ? 'right' : 'left';
}

export class DreamWindow {
  constructor(document, { sparkle = () => 'cozy', onActive = () => {} } = {}) {
    this.document = document;
    this.sparkle = sparkle;
    this.onActive = onActive;
    this.show = null;
    this.slides = [];
    this.bubbles = { left: null, right: null };
    this.timers = [];
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    this.root = this.make('div', 'dream-window');
    this.root.setAttribute('aria-hidden', 'true');
    this.motes = this.make('div', 'dream-window-motes');
    this.root.append(this.motes);
    this.thoughts = this.make('div', 'dream-thoughts');
    this.thoughts.setAttribute('aria-hidden', 'true');
    this.title = this.make('div', 'dream-window-title');
    this.dots = this.make('div', 'dream-window-dots');
    document.body.append(this.root, this.thoughts, this.title, this.dots);
  }

  make(tag, className) {
    const node = this.document.createElement(tag);
    node.className = className;
    return node;
  }

  get active() { return Boolean(this.show); }

  get reducedMotion() {
    return Boolean(this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  /** A show is starting: preload its pictures; the stage turns into the dream at scene 1. */
  start({ showId, title, scenes }) {
    this.end(true);
    this.show = { showId, scenes };
    this.sceneSlides = scenes.map(scene => {
      const wide = this.makeSlide(scene.image || scene.detailImage, scene.reaction);
      const detail = scene.image && scene.detailImage ? this.makeSlide(scene.detailImage, scene.reaction) : null;
      return { wide, detail };
    });
    this.placeSlides = new Map();
    this.title.textContent = `💭 ${title || 'A dream'}`;
    this.dots.replaceChildren(...scenes.map(() => this.document.createElement('span')));
  }

  makeSlide(url, reaction) {
    const slide = this.make('div', 'dream-window-slide');
    slide.style.setProperty('--slide-feeling', FEELING_COLORS[feelingOf(reaction)] ?? FEELING_COLORS.neutral);
    if (url) {
      const img = this.make('img', 'dream-window-image');
      img.alt = '';
      img.addEventListener('load', () => img.classList.add('ready'), { once: true });
      slide.append(img);
      img.src = url;
    }
    this.root.append(slide);
    this.slides.push(slide);
    return slide;
  }

  /** Each scene: its picture fills the stage, then its sentences bring his thoughts in and out. */
  scene({ showId, n, turnId, durationMs = 15000, detailAtMs, sentenceStartsMs = [], mentions = [] }, { waitForVoice = false } = {}) {
    if (this.show?.showId !== showId) return;
    const index = n - 1;
    const scene = this.show.scenes[index];
    if (!scene) return;
    this.clearTimers();
    clearTimeout(this.titleTimer);
    const { wide, detail } = this.sceneSlides[index];
    const feeling = FEELING_COLORS[feelingOf(scene.reaction)] ?? FEELING_COLORS.neutral;
    for (const node of [this.root, this.thoughts, this.dots]) node.style.setProperty('--feeling', feeling);
    const slack = waitForVoice ? 450 : 0;
    const cut = detail && Number.isFinite(detailAtMs) && detailAtMs > 0 && detailAtMs < durationMs ? detailAtMs : null;
    this.fadeTo(wide, CROSSFADE_MS, cut ?? durationMs, index % 2 === 1);
    if (cut !== null) this.later(cut + slack, () => {
      // Keep the wide shot if the close-up is still loading or failed to load.
      if (detail.firstElementChild?.naturalWidth) this.fadeTo(detail, DETAIL_FADE_MS, durationMs - cut, true);
    });
    this.beat = { turnId, heard: new Set(), mentions: new Map(mentions.map(item => [item.sentence, item.pieces])), sceneStartsAt: index };
    this.clearBubbles();
    const starts = sentenceStartsMs.length ? sentenceStartsMs : mentions.map(item => item.atMs ?? 0);
    const sentences = sentenceStartsMs.length ? sentenceStartsMs.map((_, i) => i + 1) : mentions.map(item => item.sentence);
    sentences.forEach((sentence, i) => this.later((starts[i] ?? 0) + slack, () => this.say(turnId, sentence)));
    [...this.dots.children].forEach((dot, i) => {
      dot.classList.toggle('on', i === index);
      dot.classList.toggle('done', i < index);
    });
    if (!this.root.classList.contains('visible')) {
      this.root.classList.add('visible');
      this.dots.classList.add('shown');
      this.spawnMotes();
      this.spawnEntryPetals();
      this.onActive(true);
    }
    this.title.classList.toggle('shown', index === 0);
    if (index === 0) this.titleTimer = setTimeout(() => this.title.classList.remove('shown'), 4800);
  }

  /** The audio-owning stage hears each sentence as it starts, which beats the clock when the voice runs late. */
  hear(turnId, sentence) {
    this.say(turnId, sentence);
  }

  /** One sentence begins: whatever it names appears, and whatever he's stopped talking about drifts away. */
  say(turnId, sentence) {
    const beat = this.beat;
    if (!beat || beat.turnId !== turnId || beat.heard.has(sentence)) return;
    beat.heard.add(sentence);
    const pieces = beat.mentions.get(sentence) || [];
    for (const side of ['left', 'right']) {
      const named = pieces.filter(piece => thoughtSide(piece.type) === side);
      const current = this.bubbles[side];
      // Still talking about the one already showing: it stays. Otherwise the first one he names takes the spot.
      if (current && named.some(piece => piece.id === current.piece.id)) current.lastSentence = sentence;
      else if (named.length) this.showBubble(side, named[0], sentence);
    }
    const place = pieces.find(piece => piece.type === 'place');
    if (place && sentence > 1) this.showPlace(place);
    for (const side of ['left', 'right']) {
      const bubble = this.bubbles[side];
      if (bubble && sentence - bubble.lastSentence > LINGER_SENTENCES) this.dropBubble(side);
    }
  }

  showBubble(side, piece, sentence) {
    this.dropBubble(side);
    const node = this.make('div', `dream-thought side-${side}`);
    node.dataset.piece = String(piece.id);
    const float = this.make('div', 'dream-thought-float');
    const orb = this.make('div', 'dream-thought-orb');
    const img = this.make('img', '');
    img.alt = '';
    img.src = piece.anchor;
    orb.append(img);
    const name = this.make('div', 'dream-thought-name');
    name.textContent = piece.name;
    float.append(this.make('div', 'dream-thought-halo'), orb, this.make('div', 'dream-thought-tail t1'),
      this.make('div', 'dream-thought-tail t2'), name);
    node.append(float);
    this.thoughts.append(node);
    this.bubbles[side] = { node, piece, lastSentence: sentence };
    // Read its layout once so the entrance runs from the hidden state. Animation frames would stall in a background tab.
    void node.getBoundingClientRect?.();
    node.classList.add('shown');
    this.stars(node);
  }

  dropBubble(side) {
    const bubble = this.bubbles[side];
    if (!bubble) return;
    this.bubbles[side] = null;
    bubble.node.classList.remove('shown');
    bubble.node.classList.add('leaving');
    setTimeout(() => bubble.node.remove(), BUBBLE_OUT_MS);
  }

  clearBubbles() {
    this.dropBubble('left');
    this.dropBubble('right');
  }

  /** He names a place mid-scene: the stage dissolves into it. */
  showPlace(piece) {
    let slide = this.placeSlides.get(piece.id);
    if (!slide) {
      slide = this.makeSlide(piece.anchor, this.show?.scenes?.[0]?.reaction);
      this.placeSlides.set(piece.id, slide);
    }
    this.fadeTo(slide, CROSSFADE_MS, 12000, false);
  }

  later(ms, fn) {
    this.timers.push(setTimeout(fn, Math.max(0, ms)));
  }

  clearTimers() {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers = [];
  }

  fadeTo(slide, ms, durationMs, pullBack) {
    if (this.current === slide) return;
    clearTimeout(this.fadeTimer);
    const previous = this.current;
    for (const other of this.slides) {
      if (other !== previous) other.classList.remove('shown', 'under', 'front', 'drift');
    }
    if (previous) {
      previous.classList.remove('front');
      previous.classList.add('under');
    }
    slide.style.setProperty('--dissolve', `${ms}ms`);
    slide.style.setProperty('--drift', `${Math.max(4000, durationMs + 1600)}ms`);
    slide.classList.toggle('alt', pullBack);
    slide.classList.add('front', 'shown', 'drift');
    this.current = slide;
    if (previous) this.fadeTimer = setTimeout(() => previous.classList.remove('shown', 'under', 'drift'), ms);
  }

  /** Glowing motes drifting up through the dream. */
  spawnEntryPetals() {
    const level = this.sparkle();
    if (level === 'off' || this.reducedMotion) return;
    const layer = this.make('div', 'dream-petal-entry');
    layer.setAttribute('aria-hidden', 'true');
    this.entryPetals = layer;
    const count = level === 'max' ? 18 : 10;
    // A short sweep along the sides of the stage, clear of the title and captions.
    for (let i = 0; i < count; i++) {
      const petal = this.make('span', 'dream-petal');
      petal.style.setProperty('--petal-x', (5 + ((i * 17) % 82)) + '%');
      petal.style.setProperty('--petal-y', (4 + ((i * 11) % 39)) + '%');
      petal.style.setProperty('--petal-size', (8 + i % 6) + 'px');
      petal.style.setProperty('--petal-delay', (i * 23) + 'ms');
      petal.style.setProperty('--petal-time', (1050 + (i % 5) * 65) + 'ms');
      layer.append(petal);
    }
    this.document.body.append(layer);
    this.entryPetalTimer = setTimeout(() => {
      layer.remove();
      if (this.entryPetals === layer) this.entryPetals = null;
    }, 1800);
  }

  spawnMotes() {
    this.motes.replaceChildren();
    const level = this.sparkle();
    if (level === 'off' || this.reducedMotion) return;
    const count = level === 'max' ? 34 : 18;
    for (let i = 0; i < count; i++) {
      const mote = this.make('span', 'dream-window-mote');
      mote.style.left = `${Math.random() * 100}%`;
      mote.style.setProperty('--size', `${3 + Math.random() * 6}px`);
      mote.style.setProperty('--rise', `${7 + Math.random() * 8}s`);
      mote.style.setProperty('--delay', `${-Math.random() * 12}s`);
      mote.style.setProperty('--sway', `${Math.random() * 80 - 40}px`);
      this.motes.append(mote);
    }
  }

  /** A burst of stars as a thought materializes. */
  stars(node) {
    const level = this.sparkle();
    if (level === 'off' || this.reducedMotion) return;
    const count = level === 'max' ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const star = this.make('span', 'dream-thought-star');
      star.textContent = i % 3 ? '✦' : '✧';
      const angle = (i / count) * Math.PI * 2 + Math.random() * .4;
      star.style.left = `${50 + Math.cos(angle) * 42}%`;
      star.style.top = `${50 + Math.sin(angle) * 42}%`;
      star.style.setProperty('--dx', `${Math.cos(angle) * (60 + Math.random() * 50)}px`);
      star.style.setProperty('--dy', `${Math.sin(angle) * (60 + Math.random() * 50) - 20}px`);
      star.style.setProperty('--size', `${12 + Math.random() * 14}px`);
      star.style.animationDelay = `${120 + Math.random() * 260}ms`;
      star.addEventListener('animationend', () => star.remove());
      node.append(star);
    }
  }

  /** The show finished or was stopped: the dream fades and his own stage comes back. */
  end(now = false) {
    if (!this.show && !now) return;
    const wasVisible = this.root.classList.contains('visible');
    clearTimeout(this.entryPetalTimer);
    this.entryPetals?.remove();
    this.entryPetals = null;
    this.show = null;
    this.current = null;
    this.beat = null;
    this.clearTimers();
    clearTimeout(this.fadeTimer);
    clearTimeout(this.titleTimer);
    this.clearBubbles();
    this.root.classList.remove('visible');
    this.dots.classList.remove('shown');
    this.title.classList.remove('shown');
    clearTimeout(this.clearTimer);
    const slides = this.slides;
    this.slides = [];
    this.sceneSlides = [];
    this.placeSlides = new Map();
    if (now) {
      slides.forEach(slide => slide.remove());
      this.thoughts.replaceChildren();
    } else {
      this.clearTimer = setTimeout(() => { slides.forEach(slide => slide.remove()); this.motes.replaceChildren(); }, 1300);
    }
    if (wasVisible) this.onActive(false);
  }
}
