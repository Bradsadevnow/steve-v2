// The stage's dream frame: while Steve performs a dream, its pictures play as a slideshow in the bottom third.
// A wide shot opens each scene, then dissolves into a close-up while Steve narrates.

const FEELING_COLORS = {
  happy: '#ffd86b', amused: '#ffb27a', excited: '#ff8fd0', surprised: '#7fd4ff', curious: '#9ee6b8',
  confused: '#c6a7ff', annoyed: '#ff9c8a', nervous: '#ffc8a2', sad: '#8fa0ff', neutral: '#ffa5dc',
};
const CROSSFADE_MS = 900;
const DETAIL_FADE_MS = 640;
const FRAME_FADE_MS = 700;

const STYLE = `
.dream-frame { position: fixed; left: 50%; bottom: 3.5vh; height: 30vh; aspect-ratio: 3 / 2; z-index: 40;
  transform: translate(-50%, 0) scale(.86); opacity: 0; pointer-events: none;
  transition: opacity .7s ease, transform .7s cubic-bezier(.2, 1.4, .4, 1); --feeling: #ffa5dc; }
.dream-frame.visible { opacity: 1; transform: translate(-50%, 0) scale(1); }
.dream-frame-window { position: absolute; inset: 0; border-radius: 20px; overflow: hidden; background: #160f20;
  border: 3px solid color-mix(in srgb, var(--feeling) 70%, #fff); transition: border-color .9s ease, box-shadow .9s ease;
  box-shadow: 0 0 0 5px #1b1024cc, 0 0 34px color-mix(in srgb, var(--feeling) 60%, transparent), 0 14px 40px #000a; }
.dream-frame-slide { position: absolute; inset: 0; opacity: 0; z-index: 0; transition: opacity var(--dissolve, ${CROSSFADE_MS}ms) ease;
  background: radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--slide-feeling) 55%, transparent), transparent 62%),
  linear-gradient(140deg, color-mix(in srgb, var(--slide-feeling) 30%, #2a1834), #150f1f); }
.dream-frame-slide.shown { opacity: 1; }
.dream-frame-slide.under { z-index: 1; }
.dream-frame-slide.front { z-index: 2; }
.dream-frame-image { display: block; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 350ms ease; }
.dream-frame-image.ready { opacity: 1; }
.dream-frame-slide.drift { animation: dream-frame-drift var(--drift, 16s) ease-in-out forwards; }
.dream-frame-slide.drift.alt { animation-name: dream-frame-drift-alt; }
@keyframes dream-frame-drift { from { transform: scale(1.02) translate(0, 0); } to { transform: scale(1.12) translate(-2.2%, -1.6%); } }
@keyframes dream-frame-drift-alt { from { transform: scale(1.12) translate(2%, 1.4%); } to { transform: scale(1.03) translate(-.6%, 0); } }
.dream-frame-window::after { content: ""; position: absolute; inset: 0; pointer-events: none;
  z-index: 3; background: radial-gradient(ellipse at center, transparent 55%, #0d0814aa 100%); }
.dream-frame-title { position: absolute; left: 50%; top: -18px; transform: translate(-50%, -100%); white-space: nowrap;
  padding: 6px 16px; border-radius: 999px; font: 700 clamp(13px, 1.7vh, 20px)/1.2 "Shantell Sans", sans-serif; color: #2a1631;
  background: linear-gradient(120deg, #ffe0f4, #ffc6ea 50%, #e3d4ff); box-shadow: 0 0 22px #ff9bd877, 0 4px 12px #0007;
  opacity: 0; transition: opacity .6s ease, transform .6s ease; }
.dream-frame-title.shown { opacity: 1; transform: translate(-50%, -100%) rotate(-1.5deg); }
.dream-frame-dots { position: absolute; left: 50%; bottom: -16px; transform: translate(-50%, 100%); display: flex; gap: 8px; }
.dream-frame-dots span { width: 9px; height: 9px; border-radius: 50%; background: #ffffff40; transition: background .5s, transform .5s, box-shadow .5s; }
.dream-frame-dots span.on { background: var(--feeling); transform: scale(1.35); box-shadow: 0 0 10px var(--feeling); }
.dream-frame-dots span.done { background: #ffffffa0; }
.dream-frame.pop .dream-frame-window { animation: dream-frame-pop .6s cubic-bezier(.2, 1.6, .4, 1); }
@keyframes dream-frame-pop { 0% { transform: scale(.94); } 60% { transform: scale(1.025); } 100% { transform: scale(1); } }
.dream-frame-star { position: absolute; z-index: 2; font-size: var(--size, 18px); color: var(--feeling); pointer-events: none;
  text-shadow: 0 0 10px var(--feeling), 0 0 2px #fff; animation: dream-frame-star 1.3s ease-out forwards; }
@keyframes dream-frame-star { 0% { opacity: 0; transform: translate(0, 0) scale(.3) rotate(0deg); } 25% { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(1.1) rotate(160deg); } }
@media (prefers-reduced-motion: reduce) {
  .dream-frame { transition: opacity .4s ease; }
  .dream-frame-slide.drift, .dream-frame.pop .dream-frame-window { animation: none; }
}
`;

export class DreamFrame {
  constructor(document, { sparkle = () => 'cozy' } = {}) {
    this.document = document;
    this.sparkle = sparkle;
    this.show = null;
    this.slides = [];
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    this.root = this.make('div', 'dream-frame');
    this.root.setAttribute('aria-hidden', 'true');
    this.window = this.make('div', 'dream-frame-window');
    this.title = this.make('div', 'dream-frame-title');
    this.dots = this.make('div', 'dream-frame-dots');
    this.root.append(this.window, this.title, this.dots);
    document.body.append(this.root);
  }

  make(tag, className) {
    const node = this.document.createElement(tag);
    node.className = className;
    return node;
  }

  get active() { return Boolean(this.show); }

  /** A show is starting: preload its pictures and get the frame ready, still hidden until scene 1. */
  start({ showId, title, scenes }) {
    this.end(true);
    this.show = { showId, scenes };
    this.window.querySelectorAll('.dream-frame-slide').forEach(node => node.remove());
    this.sceneSlides = scenes.map(scene => {
      const wide = this.makeSlide(scene.image || scene.detailImage, scene.reaction);
      const detail = scene.image && scene.detailImage ? this.makeSlide(scene.detailImage, scene.reaction) : null;
      return { wide, detail };
    });
    this.title.textContent = `💭 ${title || 'A dream'}`;
    this.dots.replaceChildren(...scenes.map(() => this.document.createElement('span')));
  }

  makeSlide(url, reaction) {
    const slide = this.make('div', 'dream-frame-slide');
    slide.style.setProperty('--slide-feeling', FEELING_COLORS[reaction] ?? FEELING_COLORS.neutral);
    if (url) {
      const img = this.make('img', 'dream-frame-image');
      img.alt = '';
      img.addEventListener('load', () => img.classList.add('ready'), { once: true });
      slide.append(img);
      img.src = url;
    }
    this.window.append(slide);
    this.slides.push(slide);
    return slide;
  }

  /** The wide shot comes up on entry. The close-up uses the timing of the recorded narration. */
  scene({ showId, n, turnId, durationMs = 15000, detailAtMs }, { waitForVoice = false } = {}) {
    if (this.show?.showId !== showId) return;
    const index = n - 1;
    const scene = this.show.scenes[index];
    if (!scene) return;
    clearTimeout(this.detailTimer);
    clearTimeout(this.titleTimer);
    const { wide, detail } = this.sceneSlides[index];
    const feeling = FEELING_COLORS[scene.reaction] ?? FEELING_COLORS.neutral;
    this.root.style.setProperty('--feeling', feeling);
    const cut = detail && Number.isFinite(detailAtMs) && detailAtMs > 0 && detailAtMs < durationMs ? detailAtMs : null;
    this.fadeTo(wide, CROSSFADE_MS, cut ?? durationMs, index % 2 === 1);
    this.cut = cut === null ? null : { turnId, detail, atMs: cut, remainingMs: durationMs - cut, heard: false };
    if (this.cut) this.scheduleDetail(cut + (waitForVoice ? 450 : 0));
    [...this.dots.children].forEach((dot, i) => {
      dot.classList.toggle('on', i === index);
      dot.classList.toggle('done', i < index);
    });
    this.root.classList.add('visible');
    this.title.classList.toggle('shown', index === 0);
    this.root.classList.toggle('pop', index === 0);
    if (index === 0) this.titleTimer = setTimeout(() => this.title.classList.remove('shown'), 4200);
    this.stars();
  }

  /** The audio-owning stage aligns the cut to the first audible sentence. Other stages use the scene clock. */
  hear(turnId, sentence) {
    if (!this.cut || this.cut.turnId !== turnId || this.cut.heard || sentence !== 1) return;
    this.cut.heard = true;
    this.scheduleDetail(this.cut.atMs);
  }

  scheduleDetail(delay) {
    clearTimeout(this.detailTimer);
    const cut = this.cut;
    this.detailTimer = setTimeout(() => {
      if (this.cut !== cut) return;
      this.cut = null;
      // Keep the wide shot if this picture is still loading or failed to load.
      if (cut.detail.firstElementChild?.naturalWidth) this.fadeTo(cut.detail, DETAIL_FADE_MS, cut.remainingMs, true);
    }, delay);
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
    slide.style.setProperty('--drift', `${Math.max(3400, durationMs + 1400)}ms`);
    slide.classList.toggle('alt', pullBack);
    slide.classList.add('front', 'shown', 'drift');
    this.current = slide;
    if (previous) this.fadeTimer = setTimeout(() => previous.classList.remove('shown', 'under', 'drift'), ms);
  }

  /** A little burst of stars around the frame on each new picture. */
  stars() {
    const level = this.sparkle();
    if (level === 'off' || this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const count = level === 'max' ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const star = this.make('span', 'dream-frame-star');
      star.textContent = i % 3 ? '✦' : '✧';
      const edge = i % 4;
      const along = Math.random() * 100;
      const [left, top] = edge === 0 ? [along, 0] : edge === 1 ? [100, along] : edge === 2 ? [along, 100] : [0, along];
      star.style.left = `${left}%`;
      star.style.top = `${top}%`;
      star.style.setProperty('--dx', `${(left - 50) * 0.9 + (Math.random() * 30 - 15)}px`);
      star.style.setProperty('--dy', `${(top - 50) * 0.9 - 20 - Math.random() * 30}px`);
      star.style.setProperty('--size', `${12 + Math.random() * 14}px`);
      star.style.animationDelay = `${Math.random() * 220}ms`;
      star.addEventListener('animationend', () => star.remove());
      this.root.append(star);
    }
  }

  /** The show finished or was stopped: fade the frame out and put the stage back as it was. */
  end(now = false) {
    if (!this.show && !now) return;
    this.show = null;
    this.current = null;
    this.cut = null;
    clearTimeout(this.detailTimer);
    clearTimeout(this.fadeTimer);
    clearTimeout(this.titleTimer);
    this.root.classList.remove('visible', 'pop');
    this.title.classList.remove('shown');
    clearTimeout(this.clearTimer);
    const slides = this.slides;
    this.slides = [];
    this.sceneSlides = [];
    if (now) {
      slides.forEach(slide => slide.remove());
      this.root.querySelectorAll('.dream-frame-star').forEach(star => star.remove());
    } else {
      this.clearTimer = setTimeout(() => slides.forEach(slide => slide.remove()), FRAME_FADE_MS);
    }
  }
}
