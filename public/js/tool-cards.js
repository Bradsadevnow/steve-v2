// Per-turn tool cards under Steve's replies in Chat, and the rickroll pop-up.
// A search card shows what he looked up, the Wikimedia picture he saw (with the
// credit its licence asks for), and the sources; the gate's details fold away.
// The rickroll plays once in a floating sticker player that lives outside the
// chat log, so the chat redrawing never restarts the song.
import { DECISION, bodyText, verbOf } from './tools-panel.js';
import { burstFrom, fireworks } from './sparkle.js';

export const RICKROLL_ID = 'dQw4w9WgXcQ';
// Wikimedia's picture hosts; a picture from anywhere else is never shown.
const PICTURE_HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org'];
const SEEN_KEY = 'steve.rickrolled';
const FRESH_SEC = 180;

const hostOf = url => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};
const httpsOnly = url => {
  try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
};
const queryOf = r => r.fetched?.query || /query:([^;]*)/.exec(r.nomination || '')?.[1]?.trim() || '';

function el(document, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function link(document, href, text, className) {
  const a = el(document, 'a', className, text);
  a.setAttribute('href', href);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer');
  return a;
}

/** The gate's side of the story, folded away. */
function gateDetails(document, r) {
  const more = el(document, 'details', 'tool-card-more');
  more.append(el(document, 'summary', null, 'Gate receipt'));
  more.append(el(document, 'code', null, r.nomination || ''));
  const why = r.decision === 'ACCEPT' ? 'Allowed: every check passed.' : bodyText(r);
  if (why) more.append(el(document, 'p', null, why));
  return more;
}

/** A card for one tool use on one reply. */
export function toolCard(document, r, { onReplay } = {}) {
  const verb = verbOf(r.nomination) || 'tool';
  const d = DECISION[r.decision] || { tag: 'no', word: String(r.decision || 'unknown').toLowerCase() };
  const ok = r.decision === 'ACCEPT';
  const card = el(document, 'div', 'tool-card');
  card.dataset.tag = d.tag;
  card.dataset.kind = verb === 'web_search' ? 'search' : verb === 'rickroll' ? 'rickroll' : 'tool';

  const head = el(document, 'div', 'tool-card-head');
  const icon = verb === 'web_search' ? '🔎' : verb === 'rickroll' ? '🎵' : '🛠';
  const title = verb === 'web_search' ? `Looked up “${queryOf(r)}”`
    : verb === 'rickroll' ? (ok ? 'Rickrolled you' : 'Tried to rickroll you') : verb;
  head.append(el(document, 'span', 'tool-card-icon', icon), el(document, 'span', 'tool-card-title', title));
  if (!ok) head.append(el(document, 'span', 'tool-card-badge', d.word));
  card.append(head);

  if (verb === 'web_search' && ok && r.fetched) {
    const image = r.fetched.image;
    const thumb = image?.thumb && PICTURE_HOSTS.includes(hostOf(image.thumb)) ? image.thumb : null;
    if (thumb) {
      const figure = el(document, 'figure', 'tool-card-picture');
      const img = el(document, 'img');
      img.setAttribute('src', thumb);
      img.setAttribute('alt', image.title || 'Picture from Wikimedia Commons');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('referrerpolicy', 'no-referrer');
      const page = image.page && hostOf(image.page) === 'commons.wikimedia.org' ? image.page : null;
      figure.append(page ? (() => { const a = link(document, page, null, 'tool-card-picture-link'); a.append(img); return a; })() : img);
      figure.append(el(document, 'figcaption', null, `${image.title} · ${image.author} · ${image.license} · Wikimedia Commons`));
      card.append(figure);
    } else if (r.fetched.imageWanted) {
      card.append(el(document, 'p', 'tool-card-note', `No free picture of “${r.fetched.imageWanted}” turned up.`));
    }
    if (r.fetched.error) card.append(el(document, 'p', 'tool-card-note', `The search failed: ${r.fetched.error}`));
    const sources = (r.fetched.links || []).map(l => ({ href: httpsOnly(l.url), title: l.title })).filter(l => l.href);
    if (sources.length) {
      const list = el(document, 'ul', 'tool-card-sources');
      for (const source of sources) {
        const li = el(document, 'li');
        const a = link(document, source.href, hostOf(source.href) || 'source', 'tool-card-source');
        if (source.title) a.setAttribute('title', source.title);
        li.append(a);
        list.append(li);
      }
      card.append(list);
    }
    if (r.fetched.summary) {
      const notes = el(document, 'details', 'tool-card-more');
      notes.append(el(document, 'summary', null, 'What he read'), el(document, 'p', 'tool-card-notes', r.fetched.summary));
      card.append(notes);
    }
  } else if (verb === 'rickroll' && ok) {
    const row = el(document, 'div', 'tool-card-rickroll');
    row.append(el(document, 'span', null, 'Never Gonna Give You Up'));
    const replay = el(document, 'button', 'btn sm tool-card-replay', 'Replay 🎵');
    replay.setAttribute('type', 'button');
    replay.dataset.sparkleClick = 'custom';
    replay.addEventListener('click', () => onReplay?.(replay));
    row.append(replay);
    card.append(row);
  } else if (!ok) {
    const why = bodyText(r);
    if (why) card.append(el(document, 'p', 'tool-card-note', why));
  }
  card.append(gateDetails(document, r));
  return card;
}

/** The floating rickroll player. Plays once per new prank, never on old ones. */
export class RickrollPlayer {
  constructor(document, { storage = globalThis.localStorage, now = () => Date.now() / 1000 } = {}) {
    this.document = document;
    this.storage = storage;
    this.now = now;
    this.pop = null;
    try { this.seen = new Set(JSON.parse(storage?.getItem(SEEN_KEY) || '[]')); } catch { this.seen = new Set(); }
  }

  remember(id) {
    this.seen.add(String(id));
    try { this.storage?.setItem(SEEN_KEY, JSON.stringify([...this.seen].slice(-50))); } catch { /* private mode */ }
  }

  /** Look over fresh receipts; a rickroll nobody has seen yet, made just now, plays. */
  check(receipts = []) {
    let fresh = null;
    for (const r of receipts) {
      if (r.decision !== 'ACCEPT' || verbOf(r.nomination) !== 'rickroll' || r.id == null || this.seen.has(String(r.id))) continue;
      this.remember(r.id);
      const ts = Number(r.receipt?.ts);
      if (Number.isFinite(ts) && this.now() - ts < FRESH_SEC) fresh = r;
    }
    if (fresh) this.play();
    return Boolean(fresh);
  }

  play(fromEl) {
    const doc = this.document;
    if (!doc.body) return;
    this.close();
    const pop = el(doc, 'div', 'rickroll-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Steve rickrolled you');
    const banner = el(doc, 'div', 'rickroll-banner', '🎵 YOU’VE BEEN RICKROLLED 🎵');
    const frame = el(doc, 'iframe', 'rickroll-frame');
    frame.setAttribute('src', `https://www.youtube-nocookie.com/embed/${RICKROLL_ID}?autoplay=1&rel=0&playsinline=1`);
    frame.setAttribute('title', 'Never Gonna Give You Up');
    frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    const close = el(doc, 'button', 'rickroll-close', '×');
    close.setAttribute('type', 'button');
    close.setAttribute('aria-label', 'Close the rickroll');
    close.addEventListener('click', () => this.close());
    // YouTube refuses to embed the official video in some places (it did in the
    // in-app browser on 2026-12-07), so the classic rickroll stays one click away.
    const fallback = link(doc, `https://www.youtube.com/watch?v=${RICKROLL_ID}`, 'Won’t play here? Open it on YouTube ↗', 'rickroll-link');
    pop.append(banner, frame, fallback, close);
    doc.body.append(pop);
    this.pop = pop;
    fireworks(banner);
    if (fromEl) burstFrom(fromEl, { count: 14, speed: 140 });
  }

  close() {
    this.pop?.remove();
    this.pop = null;
  }
}
