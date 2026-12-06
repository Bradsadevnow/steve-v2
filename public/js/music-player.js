// Cockpit-side YouTube IFrame Player wrapper for Steve's music deck.
// Lives strictly on the cockpit side (never on /stage) so music plays out of
// the operator's speakers rather than inside the captured stage tab.

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_IFRAME_API = 'https://www.youtube.com/iframe_api';

let apiPromise = null;

/** Extract an 11-character YouTube video ID from a raw ID or YouTube URL. */
export function extractYouTubeId(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (YT_ID_RE.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (!host.includes('youtube.com') && !host.includes('youtu.be') && !host.includes('youtube-nocookie.com')) {
      return null;
    }
    if (host.includes('youtu.be')) {
      const id = url.pathname.split('/').filter(Boolean)[0] || '';
      return YT_ID_RE.test(id) ? id : null;
    }
    const v = url.searchParams.get('v');
    if (v && YT_ID_RE.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    const marker = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live' || p === 'v');
    if (marker !== -1 && parts[marker + 1] && YT_ID_RE.test(parts[marker + 1])) {
      return parts[marker + 1];
    }
  } catch {
    return null;
  }
  return null;
}

function loadYouTubeApi() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') {
        try { prev(); } catch { /* ignore prior callback errors */ }
      }
      resolve(window.YT);
    };
    const existing = document.querySelector(`script[src="${YT_IFRAME_API}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.src = YT_IFRAME_API;
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error('Could not load the YouTube player script.'));
      };
      (document.head || document.body).append(script);
    }
  });
  return apiPromise;
}

const ERROR_TEXT = {
  2: 'Invalid YouTube video ID.',
  5: 'This video cannot play in the embedded player.',
  100: 'Video not found or private.',
  101: 'The uploader disabled embedded playback for this video.',
  150: 'The uploader disabled embedded playback for this video.',
  153: 'YouTube rejected the embed referrer/origin.',
};

function formatPlayerError(code) {
  const base = ERROR_TEXT[code] || 'YouTube playback hit an error.';
  const withCode = code != null ? `${base} (error ${code})` : base;
  if (typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1' && (code === 101 || code === 150 || code === 153)) {
    const port = window.location.port ? `:${window.location.port}` : '';
    return `${withCode} Try opening the cockpit at http://localhost${port}/controls instead of 127.0.0.1.`;
  }
  return withCode;
}

export class CockpitMusicPlayer {
  constructor({ mountEl = null, onEnded = null, onStatus = null } = {}) {
    this.mountEl = mountEl;
    this.onEnded = onEnded;
    this.onStatus = onStatus;
    this.player = null;
    this.ready = false;
    this.loading = false;
    this.pendingDeck = null;
    this.currentId = null;
    this.currentPaused = null;
    this.currentVolume = null;
  }

  sync(deck) {
    this.pendingDeck = deck ? { ...deck } : null;
    if (!deck || !this.mountEl || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    if (!this.player) {
      if (!deck.playing || this.loading) return;
      this.ensurePlayer();
      return;
    }
    if (!this.ready) return;
    this.apply(deck);
  }

  async ensurePlayer() {
    if (this.loading || this.player || !this.mountEl) return;
    this.loading = true;
    try {
      const YT = await loadYouTubeApi();
      if (!YT || !this.mountEl || this.player) return;

      const initial = this.pendingDeck;
      const origin = window.location?.origin;
      const params = new URLSearchParams({
        enablejsapi: '1',
        autoplay: initial?.playing && !initial?.paused ? '1' : '0',
        controls: '1',
        rel: '0',
        playsinline: '1',
      });
      if (origin && origin !== 'null') params.set('origin', origin);

      const iframe = document.createElement('iframe');
      iframe.id = 'tools-yt-iframe';
      iframe.className = 'tools-player-slot';
      iframe.title = 'YouTube music player';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(initial.playing)}?${params.toString()}`;
      this.mountEl.replaceChildren(iframe);

      this.player = new YT.Player(iframe, {
        events: {
          onReady: () => {
            this.ready = true;
            if (this.pendingDeck) {
              if (this.pendingDeck.playing) {
                this.currentId = this.pendingDeck.playing;
                this.currentPaused = Boolean(this.pendingDeck.paused);
              }
              this.apply(this.pendingDeck, { initial: true });
            }
          },
          onStateChange: (event) => {
            // 0 = ENDED, 1 = PLAYING
            if (event?.data === 0 && typeof this.onEnded === 'function') {
              this.onEnded();
            } else if (event?.data === 1 && typeof this.onStatus === 'function') {
              this.onStatus('');
            }
          },
          onError: (event) => {
            if (typeof this.onStatus === 'function') {
              this.onStatus(formatPlayerError(event?.data));
            }
          },
        },
      });
    } catch (error) {
      if (typeof this.onStatus === 'function') this.onStatus(error.message);
    } finally {
      this.loading = false;
    }
  }

  apply(deck, { initial = false } = {}) {
    if (!this.player || !this.ready || !deck) return;
    const targetId = deck.playing || null;
    const targetPaused = Boolean(deck.paused);
    const targetVolume = Number.isFinite(Number(deck.volume)) ? Number(deck.volume) : 50;

    if (this.currentVolume !== targetVolume) {
      this.player.setVolume?.(targetVolume);
      this.currentVolume = targetVolume;
    }

    if (!targetId) {
      if (this.currentId !== null) {
        this.player.stopVideo?.();
        this.currentId = null;
        this.currentPaused = true;
      }
      return;
    }

    if (initial) {
      if (targetPaused) this.player.cueVideoById?.(targetId);
      else this.player.playVideo?.();
      this.currentId = targetId;
      this.currentPaused = targetPaused;
      return;
    }

    if (targetId !== this.currentId) {
      if (targetPaused) this.player.cueVideoById?.(targetId);
      else this.player.loadVideoById?.(targetId);
      this.currentId = targetId;
      this.currentPaused = targetPaused;
      return;
    }

    if (targetPaused !== this.currentPaused) {
      if (targetPaused) this.player.pauseVideo?.();
      else this.player.playVideo?.();
      this.currentPaused = targetPaused;
    }
  }
}
