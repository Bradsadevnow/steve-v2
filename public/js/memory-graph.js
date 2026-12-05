// Steve's memory constellation. Every memory is a star and every link a glittering thread.
// A gentle physics layout pulls linked memories together, so the sky grows into its own shape
// as Steve learns. Click a star to light up its links and open its card.
export const RELATIONS = {
  explains: { label: 'explains', color: '#ffa5dc' },
  context_for: { label: 'context for', color: '#c9a6ff' },
  related: { label: 'related to', color: '#8ce5b6' },
};
const REPLACED_COLOR = '#f6c780';
const LABEL_ALL_UNDER = 24;
const LABEL_LIMIT = 30;
const MAX_GLITTER = 500;

export function memoryLabel(value) {
  return String(value).replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
}

export function memoryTitle(memory) {
  return memory.kind === 'episode' ? memory.category : memoryLabel(memory.key);
}

const clip = text => (text.length > LABEL_LIMIT ? `${text.slice(0, LABEL_LIMIT - 1).trimEnd()}…` : text);
const statusRank = link => (link.status === 'approved' ? 0 : 1);

// A steady pseudo-random number in [0, 1) for each seed, so stars keep their places between visits.
function hash(seed) {
  const value = Math.sin(Number(seed) * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

/** Memories linked to one memory, approved links first. */
export function linksOf(links, id) {
  return links.filter(link => link.from === id || link.to === id)
    .map(link => ({ id: link.from === id ? link.to : link.from, link }))
    .sort((a, b) => statusRank(a.link) - statusRank(b.link) || a.id - b.id);
}

/** Seed a position for a new star: beside a star it links to, or on the outskirts. */
export function seedPosition(id, positions, links, count) {
  const anchor = linksOf(links, id).map(item => positions.get(item.id)).find(Boolean);
  const angle = hash(id) * Math.PI * 2;
  if (anchor) return { x: anchor.x + Math.cos(angle) * 40, y: anchor.y + Math.sin(angle) * 40 };
  const radius = 60 + Math.sqrt(count) * 34 * (0.6 + hash(id + 9) * 0.4);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/**
 * One step of the layout. Stars push each other apart, links pull like springs, and a soft
 * gravity keeps the whole sky centered. `heat` cools toward zero as the layout settles.
 */
export function stepLayout(nodes, links, heat) {
  const list = [...nodes.values()];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        dx = hash(a.id + b.id) - 0.5;
        dy = hash(a.id * 3 + b.id) - 0.5;
        d2 = 1;
      }
      if (d2 > 160000) continue;
      const push = Math.min(9, 2600 / d2) * heat;
      const d = Math.sqrt(d2);
      a.vx -= dx / d * push; a.vy -= dy / d * push;
      b.vx += dx / d * push; b.vy += dy / d * push;
    }
  }
  for (const link of links) {
    const a = nodes.get(link.from);
    const b = nodes.get(link.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    const approved = link.status === 'approved';
    const pull = (d - (approved ? 95 : 125)) * (approved ? 0.05 : 0.02) * heat;
    a.vx += dx / d * pull; a.vy += dy / d * pull;
    b.vx -= dx / d * pull; b.vy -= dy / d * pull;
  }
  for (const node of list) {
    node.vx -= node.x * 0.006 * heat;
    node.vy -= node.y * 0.006 * heat;
    if (node.pinned) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx *= 0.82;
    node.vy *= 0.82;
    node.x += node.vx;
    node.y += node.vy;
  }
}

export class MemoryGraph {
  constructor(document, { renderDetails, reload }) {
    this.document = document;
    this.renderDetails = renderDetails;
    this.reload = reload;
    this.items = [];
    this.all = [];
    this.links = [];
    this.replaced = [];
    this.view = 'map';
    this.selected = null;
    this.hover = null;
    this.visible = false;
    this.nodes = new Map();
    this.heat = 1;
    this.glitter = [];
    this.bursts = [];
    this.camera = { x: 0, y: 0, scale: 1, tx: 0, ty: 0, tscale: 1, manual: false };
    this.ui = Object.fromEntries([
      'sky', 'sky-canvas', 'sky-hint', 'popup', 'fit', 'zoom-in', 'zoom-out', 'view-map', 'view-list', 'status',
      'find-links', 'link-review', 'link-list', 'link-status',
    ].map(id => [id, document.getElementById(`memory-${id}`)]));
    this.list = document.getElementById('facts-list');
    this.canvas = this.ui['sky-canvas'];
    this.ctx = this.canvas?.getContext?.('2d') || null;
    this.reduced = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.stars = Array.from({ length: 170 }, (_, index) => ({
      x: hash(index + 1), y: hash(index + 1000), r: hash(index + 2000) * 1.2 + 0.25,
      phase: hash(index + 3000) * 6.28, speed: hash(index + 4000) * 1.4 + 0.4,
    }));
    for (const view of ['map', 'list']) {
      this.ui[`view-${view}`].addEventListener('click', () => {
        this.view = view;
        this.draw();
        this.syncLoop();
      });
    }
    this.ui['find-links'].addEventListener('click', () => this.findLinks());
    this.ui.fit.addEventListener('click', () => this.fit(true));
    this.ui['zoom-in'].addEventListener('click', () => this.zoom(1.3));
    this.ui['zoom-out'].addEventListener('click', () => this.zoom(1 / 1.3));
    this.ui.popup.addEventListener('keydown', event => { if (event.key === 'Escape') this.select(null); });
    if (this.ctx) {
      this.canvas.addEventListener('pointerdown', event => this.pointerDown(event));
      this.canvas.addEventListener('pointermove', event => this.pointerMove(event));
      this.canvas.addEventListener('pointerup', event => this.pointerUp(event));
      this.canvas.addEventListener('pointerleave', () => { this.hover = null; this.dirty = true; });
      this.canvas.addEventListener('wheel', event => this.wheel(event), { passive: false });
      globalThis.ResizeObserver && new ResizeObserver(() => this.resize()).observe(this.ui.sky);
      document.addEventListener?.('visibilitychange', () => this.syncLoop());
    }
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) this.resize();
    this.syncLoop();
  }

  setLibrary({ items, all, links = [], replaced = [], recallWindow, findingLinks = false }) {
    const approvedBefore = this.seenLinks;
    this.items = items;
    this.all = all;
    this.recallWindow = recallWindow;
    this.byId = new Map(all.map(memory => [memory.id, memory]));
    this.matching = new Set(items.map(memory => memory.id));
    this.links = links.filter(link => this.byId.has(link.from) && this.byId.has(link.to));
    this.replaced = replaced;
    this.seenLinks = new Set(this.links.filter(link => link.status === 'approved').map(link => link.id));
    const positions = new Map([...this.nodes].map(([id, node]) => [id, node]));
    for (const id of [...this.nodes.keys()]) if (!this.byId.has(id)) this.nodes.delete(id);
    let added = 0;
    for (const memory of all) {
      if (this.nodes.has(memory.id)) continue;
      const seed = seedPosition(memory.id, positions, this.links, all.length);
      const node = { id: memory.id, ...seed, vx: 0, vy: 0, born: this.time || 0 };
      this.nodes.set(memory.id, node);
      positions.set(memory.id, node);
      added++;
    }
    if (added || this.linkSignature !== this.signature()) this.heat = Math.max(this.heat, added === all.length ? 1 : 0.7);
    this.linkSignature = this.signature();
    if (this.reduced || added === all.length) this.settle(added === all.length ? 320 : 120);
    if (this.selected != null && !this.byId.has(this.selected)) this.selected = null;
    if (approvedBefore) for (const link of this.links) if (link.status === 'approved' && !approvedBefore.has(link.id)) this.celebrate(link);
    if (findingLinks) this.ui['link-status'].textContent = 'Steve is looking for links…';
    this.draw();
    if (!this.camera.manual) this.fit(added === all.length);
    this.syncLoop();
  }

  signature() {
    return this.links.map(link => `${link.id}:${link.status}`).join(',');
  }

  settle(steps) {
    for (let index = 0; index < steps; index++) stepLayout(this.nodes, this.links, Math.max(0.05, 1 - index / steps));
    this.heat = this.reduced ? 0 : 0.15;
  }

  degree(id) {
    return this.links.filter(link => link.status === 'approved' && (link.from === id || link.to === id)).length;
  }

  element(tag, className, content) {
    const el = this.document.createElement(tag);
    if (className) el.className = className;
    if (content !== undefined) el.textContent = content;
    return el;
  }

  button(label, activate, className = 'btn sm quiet') {
    const button = this.element('button', className, label);
    button.type = 'button';
    button.addEventListener('click', activate);
    return button;
  }

  // ---- Page structure -------------------------------------------------------------------

  draw() {
    const map = this.view === 'map';
    this.ui['view-map'].setAttribute('aria-pressed', String(map));
    this.ui['view-list'].setAttribute('aria-pressed', String(!map));
    this.ui.sky.hidden = !map;
    this.list.hidden = map;
    const approved = this.links.filter(link => link.status === 'approved').length;
    const filtered = this.items.length !== this.all.length;
    this.ui.status.textContent = this.all.length
      ? `${filtered ? `${this.items.length} of ` : ''}${this.all.length} ${this.all.length === 1 ? 'memory' : 'memories'} · ${approved} ${approved === 1 ? 'link' : 'links'}`
      : 'No memories yet';
    this.ui['sky-hint'].textContent = !this.all.length ? 'Steve’s sky fills in as you approve memories.'
      : filtered && !this.items.length ? 'No memories match these filters.'
        : this.links.length ? 'Click a star to see its links. Drag to move around, pinch or Ctrl+scroll to zoom.'
          : 'No links yet. Find links to let Steve suggest some.';
    this.renderList();
    this.renderReview();
    this.renderPopup();
    this.dirty = true;
  }

  renderList() {
    this.list.innerHTML = '';
    for (const memory of this.items) {
      const count = this.degree(memory.id);
      const card = this.button('', () => this.select(memory.id, { focus: true, switchView: true }), 'memory-list-item');
      card.append(this.element('span', 'memory-list-title', memoryTitle(memory)));
      card.append(this.element('span', 'memory-list-fact', memory.fact));
      card.append(this.element('span', 'subtext', [memoryLabel(memory.kind), count ? `${count} ${count === 1 ? 'link' : 'links'}` : ''].filter(Boolean).join(' · ')));
      this.list.append(card);
    }
  }

  linkSentence(link) {
    const name = id => (this.byId.get(id) ? memoryTitle(this.byId.get(id)) : `#${id}`);
    return `${name(link.from)} ${RELATIONS[link.relation].label} ${name(link.to)}`;
  }

  linkActions(link) {
    const row = this.element('div', 'row memory-link-actions');
    if (link.status === 'pending') {
      row.append(this.button('Approve', () => this.review(link, 'approved'), 'btn sm primary'));
      row.append(this.button('Dismiss', () => this.review(link, 'dismissed')));
    } else {
      row.append(this.button('Unlink', () => this.unlink(link)));
    }
    return row;
  }

  renderReview() {
    const pending = this.links.filter(link => link.status === 'pending');
    this.ui['link-review'].hidden = !pending.length;
    this.ui['link-list'].innerHTML = '';
    for (const link of pending) {
      const row = this.element('article', 'memory-link-row is-pending');
      row.dataset.relation = link.relation;
      row.append(this.button(this.linkSentence(link), () => this.select(link.from, { switchView: true }), 'memory-link-title'));
      row.append(this.element('p', 'subtext', link.reason), this.linkActions(link));
      this.ui['link-list'].append(row);
    }
  }

  select(id, { focus = false, switchView = false } = {}) {
    if (id != null && !this.byId?.has(id)) return;
    this.selected = id;
    if (switchView && this.view !== 'map') {
      this.view = 'map';
      this.draw();
    } else {
      this.renderPopup();
    }
    this.dirty = true;
    this.syncLoop();
    const node = this.nodes.get(id);
    if (node) {
      this.burst(node.x, node.y, 26);
      if (this.camera.manual) this.centerOn(node);
    }
    if (focus && id != null) this.ui.popup.querySelector?.('h3')?.focus?.();
  }

  renderPopup() {
    const popup = this.ui.popup;
    popup.innerHTML = '';
    const memory = this.byId?.get(this.selected);
    popup.hidden = !memory || this.view !== 'map';
    if (!memory) return;
    const head = this.element('div', 'memory-popup-head');
    const title = this.element('h3', '', memoryTitle(memory));
    title.tabIndex = -1;
    const close = this.button('×', () => this.select(null), 'memory-popup-close');
    close.setAttribute('aria-label', 'Close');
    head.append(title, close);
    popup.append(head, this.element('p', 'memory-popup-fact', memory.fact));

    const mine = linksOf(this.links, memory.id);
    const section = this.element('section', 'memory-links');
    if (!mine.length) section.append(this.element('p', 'subtext', 'Not linked to anything yet.'));
    for (const { id: otherId, link } of mine) {
      const other = this.byId.get(otherId);
      const row = this.element('article', `memory-link-row${link.status === 'pending' ? ' is-pending' : ''}`);
      row.dataset.relation = link.relation;
      const phrase = link.from === memory.id
        ? `${RELATIONS[link.relation].label} →`
        : `← ${link.relation === 'related' ? 'related to' : `${RELATIONS[link.relation].label} this`}`;
      row.append(this.element('span', 'memory-link-relation', link.status === 'pending' ? `Suggested · ${phrase}` : phrase));
      row.append(this.button(other ? memoryTitle(other) : `Memory #${otherId}`, () => this.select(otherId), 'memory-link-title'));
      if (link.reason) row.append(this.element('p', 'subtext', link.reason));
      row.append(this.linkActions(link));
      section.append(row);
    }
    for (const old of this.replaced.filter(item => item.replacedBy === memory.id)) {
      const row = this.element('article', 'memory-link-row is-replaced');
      row.append(this.element('span', 'memory-link-relation', 'Replaced'), this.element('p', 'subtext', old.fact));
      section.append(row);
    }
    popup.append(section);

    const linking = this.element('details', 'memory-popup-more');
    linking.append(this.element('summary', '', 'Link to another memory'), this.linkForm(memory));
    const details = this.element('details', 'memory-popup-more');
    details.append(this.element('summary', '', 'Details'));
    this.renderDetails(details, memory, this.recallWindow);
    popup.append(linking, details);
    this.placePopup();
  }

  linkForm(memory) {
    const form = this.element('form', 'memory-link-form');
    const relation = this.element('select');
    relation.setAttribute('aria-label', 'How they relate');
    for (const [id, { label }] of Object.entries(RELATIONS)) {
      const option = this.element('option', '', `This ${label}…`);
      option.value = id;
      relation.append(option);
    }
    const target = this.element('select');
    target.setAttribute('aria-label', 'Memory to link');
    for (const other of this.all.filter(item => item.id !== memory.id)) {
      const option = this.element('option', '', clip(memoryTitle(other)));
      option.value = String(other.id);
      target.append(option);
    }
    const reason = this.element('input');
    reason.type = 'text';
    reason.maxLength = 160;
    reason.placeholder = 'Why they connect (optional)';
    reason.setAttribute('aria-label', 'Why they connect');
    const add = this.element('button', 'btn sm', 'Link');
    add.type = 'submit';
    const error = this.element('p', 'subtext memory-link-error');
    form.append(relation, target, reason, add, error);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!target.value) {
        error.textContent = 'Choose a memory to link.';
        return;
      }
      error.textContent = '';
      await this.request('/api/memory/links', 'POST', { from: memory.id, to: Number(target.value), relation: relation.value, reason: reason.value },
        message => { error.textContent = message; });
    });
    return form;
  }

  // Keep the card beside its star, on whichever side has room.
  placePopup() {
    const popup = this.ui.popup;
    const node = this.nodes.get(this.selected);
    if (popup.hidden || !node || !this.width) return;
    const { x, y } = this.toScreen(node);
    const width = popup.offsetWidth || 300;
    const height = popup.offsetHeight || 200;
    const gap = 22;
    const left = x + gap + width < this.width - 8 ? x + gap : Math.max(8, x - gap - width);
    const top = Math.min(Math.max(8, y - 40), Math.max(8, this.height - height - 8));
    if (left !== this.popupLeft || top !== this.popupTop) {
      popup.style.left = `${Math.round(left)}px`;
      popup.style.top = `${Math.round(top)}px`;
      this.popupLeft = left;
      this.popupTop = top;
    }
  }

  // ---- Link actions -----------------------------------------------------------------------

  async request(url, method, body, onError = message => { this.ui['link-status'].textContent = message; }) {
    try {
      const response = await fetch(url, {
        method, headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'That didn’t work. Try again.');
      await this.reload();
      return data;
    } catch (error) {
      onError(error.message);
      return null;
    }
  }

  review(link, decision) {
    return this.request(`/api/memory/links/${link.id}/review`, 'POST', { decision });
  }

  unlink(link) {
    return this.request(`/api/memory/links/${link.id}`, 'DELETE');
  }

  async findLinks() {
    const button = this.ui['find-links'];
    button.disabled = true;
    this.ui['link-status'].textContent = 'Steve is looking for links…';
    const data = await this.request('/api/memory/links/suggest', 'POST');
    button.disabled = false;
    if (data) {
      this.ui['link-status'].textContent = data.added
        ? `Found ${data.added} new ${data.added === 1 ? 'link' : 'links'} to review.`
        : 'No new links this time.';
    }
  }

  // ---- Camera -----------------------------------------------------------------------------

  toScreen(node) {
    const { x, y, scale } = this.camera;
    return { x: this.width / 2 + (node.x - x) * scale, y: this.height / 2 + (node.y - y) * scale };
  }

  toWorld(sx, sy) {
    const { x, y, scale } = this.camera;
    return { x: x + (sx - this.width / 2) / scale, y: y + (sy - this.height / 2) / scale };
  }

  fit(instant = false) {
    const camera = this.camera;
    camera.manual = false;
    this.ui.fit.hidden = true;
    if (!this.width || !this.nodes.size) return;
    const xs = [...this.nodes.values()].map(node => node.x);
    const ys = [...this.nodes.values()].map(node => node.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    camera.tx = (minX + maxX) / 2;
    camera.ty = (minY + maxY) / 2;
    camera.tscale = Math.min(1.8, (this.width - 140) / Math.max(1, maxX - minX), (this.height - 110) / Math.max(1, maxY - minY));
    if (instant || this.reduced) Object.assign(camera, { x: camera.tx, y: camera.ty, scale: camera.tscale });
    this.dirty = true;
  }

  takeCamera() {
    this.camera.manual = true;
    this.ui.fit.hidden = false;
  }

  zoom(factor, around) {
    const camera = this.camera;
    const focus = around || { x: this.width / 2, y: this.height / 2 };
    const before = this.toWorld(focus.x, focus.y);
    camera.scale = camera.tscale = Math.min(4, Math.max(0.2, camera.scale * factor));
    const after = this.toWorld(focus.x, focus.y);
    camera.x = camera.tx = camera.x + before.x - after.x;
    camera.y = camera.ty = camera.y + before.y - after.y;
    this.takeCamera();
    this.dirty = true;
    this.placePopup();
  }

  centerOn(node) {
    this.camera.tx = node.x;
    this.camera.ty = node.y;
  }

  // ---- Pointer ----------------------------------------------------------------------------

  point(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  nodeAt(point) {
    let best = null;
    let distance = Infinity;
    for (const node of this.nodes.values()) {
      const screen = this.toScreen(node);
      const d = Math.hypot(screen.x - point.x, screen.y - point.y);
      if (d < Math.max(14, this.radius(node) * 2) && d < distance) {
        distance = d;
        best = node;
      }
    }
    return best;
  }

  pointerDown(event) {
    const point = this.point(event);
    const node = this.nodeAt(point);
    this.drag = { start: point, last: point, node, moved: false };
    if (node) node.pinned = true;
    this.canvas.setPointerCapture?.(event.pointerId);
  }

  pointerMove(event) {
    const point = this.point(event);
    const drag = this.drag;
    if (drag) {
      if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > 4) drag.moved = true;
      if (drag.moved && drag.node) {
        const world = this.toWorld(point.x, point.y);
        drag.node.x = world.x;
        drag.node.y = world.y;
        this.heat = Math.max(this.heat, 0.35);
      } else if (drag.moved) {
        this.camera.x = this.camera.tx = this.camera.x - (point.x - drag.last.x) / this.camera.scale;
        this.camera.y = this.camera.ty = this.camera.y - (point.y - drag.last.y) / this.camera.scale;
        this.takeCamera();
      }
      drag.last = point;
      this.dirty = true;
      this.syncLoop();
      return;
    }
    const node = this.nodeAt(point);
    const id = node?.id ?? null;
    if (id !== this.hover) {
      this.hover = id;
      this.dirty = true;
    }
    this.canvas.style.cursor = node ? 'pointer' : 'grab';
  }

  pointerUp() {
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    if (drag.node) drag.node.pinned = false;
    if (drag.moved) return;
    if (drag.node) this.select(drag.node.id === this.selected ? null : drag.node.id);
    else this.select(null);
  }

  wheel(event) {
    // Plain scrolling keeps scrolling the page; pinch and Ctrl+scroll zoom the sky.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    this.zoom(Math.exp(-event.deltaY * 0.0025), this.point(event));
  }

  // ---- Painting ---------------------------------------------------------------------------

  resize() {
    if (!this.ctx) return;
    const rect = this.ui.sky.getBoundingClientRect?.();
    if (!rect?.width) return;
    const ratio = globalThis.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * ratio);
    this.canvas.height = Math.round(rect.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!this.camera.manual) this.fit(true);
    this.dirty = true;
    this.syncLoop();
  }

  syncLoop() {
    const run = this.ctx && this.visible && this.view === 'map' && this.document.visibilityState !== 'hidden';
    if (run && !this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(time => this.tick(time));
    } else if (!run && this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }

  tick(time) {
    this.frame = null;
    const dt = Math.min(0.05, (time - this.last) / 1000);
    this.last = time;
    this.time = (this.time || 0) + dt;
    if (this.heat > 0.01) {
      stepLayout(this.nodes, this.links, this.heat);
      this.heat *= 0.985;
      if (!this.camera.manual) this.fit();
      this.dirty = true;
    }
    if (!this.reduced || this.dirty) this.paint(dt);
    this.dirty = false;
    this.syncLoop();
  }

  radius(node) {
    return Math.min(13, 5 + Math.sqrt(this.degree(node.id)) * 2.4) * (node.id === this.selected ? 1.35 : 1);
  }

  celebrate(link) {
    const a = this.nodes.get(link.from);
    const b = this.nodes.get(link.to);
    if (!a || !b) return;
    for (let step = 0; step <= 1; step += 0.25) this.burst(a.x + (b.x - a.x) * step, a.y + (b.y - a.y) * step, 10);
  }

  burst(x, y, count) {
    if (this.reduced) return;
    for (let index = 0; index < count; index++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      this.bursts.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1,
        color: Math.random() < 0.5 ? '#ffa5dc' : '#c9a6ff' });
    }
  }

  sparkle(x, y, radius, color, alpha) {
    const ctx = this.ctx;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let index = 0; index < 8; index++) {
      const r = index % 2 ? radius * 0.26 : radius;
      const angle = index * Math.PI / 4;
      ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    ctx.fill();
  }

  curve(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return { cx: (a.x + b.x) / 2 - dy * 0.12, cy: (a.y + b.y) / 2 + dx * 0.12 };
  }

  paint(dt) {
    const ctx = this.ctx;
    const { width, height } = this;
    if (!width) return;
    const t = this.time;
    const camera = this.camera;
    const ease = this.reduced ? 1 : 1 - Math.exp(-dt * 4);
    camera.x += (camera.tx - camera.x) * ease;
    camera.y += (camera.ty - camera.y) * ease;
    camera.scale += (camera.tscale - camera.scale) * ease;

    const focus = this.selected != null ? new Set([this.selected, ...linksOf(this.links, this.selected).map(item => item.id)]) : null;
    const lit = id => (!focus || focus.has(id) ? 1 : 0.16) * (this.matching.has(id) ? 1 : 0.22);
    const screen = new Map([...this.nodes].map(([id, node]) => [id, this.toScreen(node)]));

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#120d18';
    ctx.fillRect(0, 0, width, height);
    const glowAt = this.selected != null ? screen.get(this.selected) : { x: width / 2, y: height / 2 };
    const nebula = ctx.createRadialGradient(glowAt.x, glowAt.y, 0, width / 2, height / 2, Math.max(width, height) * 0.75);
    nebula.addColorStop(0, 'rgba(150, 60, 140, 0.38)');
    nebula.addColorStop(0.45, 'rgba(70, 40, 110, 0.2)');
    nebula.addColorStop(1, 'rgba(18, 13, 24, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, width, height);
    for (const star of this.stars) {
      const alpha = this.reduced ? 0.5 : 0.2 + 0.6 * Math.abs(Math.sin(t * star.speed + star.phase));
      const sx = ((star.x * width - camera.x * 0.08) % width + width) % width;
      const sy = ((star.y * height - camera.y * 0.08) % height + height) % height;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffeefe';
      ctx.beginPath();
      ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
      ctx.fill();
      if (star.r > 1.25 && alpha > 0.72) this.sparkle(sx, sy, 4, '#ffffff', alpha * 0.5);
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const link of this.links) {
      const a = screen.get(link.from);
      const b = screen.get(link.to);
      if (!a || !b) continue;
      const touches = focus && (link.from === this.selected || link.to === this.selected);
      const alpha = (focus ? (touches ? 1 : 0.07) : 0.6) * Math.min(this.matching.has(link.from) ? 1 : 0.3, this.matching.has(link.to) ? 1 : 0.3);
      const { color } = RELATIONS[link.relation];
      const bend = this.curve(a, b);
      const approved = link.status === 'approved';
      ctx.strokeStyle = color;
      ctx.setLineDash(approved ? [] : [3, 7]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(bend.cx, bend.cy, b.x, b.y);
      if (approved) {
        ctx.globalAlpha = (touches ? 0.3 : 0.14) * alpha;
        ctx.lineWidth = touches ? 11 : 7;
        ctx.stroke();
      }
      ctx.globalAlpha = (approved ? 0.8 : 0.5) * alpha;
      ctx.lineWidth = approved ? (touches ? 2.2 : 1.5) : 1.2;
      ctx.stroke();
      const rate = touches ? 14 : focus ? 0 : 3.5;
      if (approved && !this.reduced && this.glitter.length < MAX_GLITTER && Math.random() < dt * rate) {
        const forward = link.relation !== 'related' || Math.random() < 0.5;
        this.glitter.push({ link, t: 0, speed: 0.22 + Math.random() * 0.3, forward, size: 1.4 + Math.random() * 2.2, color });
      }
    }
    ctx.setLineDash([]);

    const live = new Set(this.links);
    this.glitter = this.glitter.filter(spark => spark.t < 1 && live.has(spark.link));
    for (const spark of this.glitter) {
      spark.t += spark.speed * dt;
      const from = screen.get(spark.link.from);
      const to = screen.get(spark.link.to);
      if (!from || !to) continue;
      const [a, b] = spark.forward ? [from, to] : [to, from];
      const bend = this.curve(from, to);
      const u = 1 - spark.t;
      const x = u * u * a.x + 2 * u * spark.t * bend.cx + spark.t * spark.t * b.x;
      const y = u * u * a.y + 2 * u * spark.t * bend.cy + spark.t * spark.t * b.y;
      const touches = focus && (spark.link.from === this.selected || spark.link.to === this.selected);
      this.sparkle(x + Math.sin(spark.t * 38) * 2, y, spark.size * 2, spark.color, Math.sin(spark.t * Math.PI) * (focus && !touches ? 0.1 : 1));
    }

    // Memories a correction replaced orbit their replacement as faint gold ghosts.
    if (this.selected != null) {
      const center = screen.get(this.selected);
      const ghosts = this.replaced.filter(item => item.replacedBy === this.selected);
      ghosts.forEach((ghost, index) => {
        const angle = t * 0.4 + (index / ghosts.length) * Math.PI * 2;
        const x = center.x + Math.cos(angle) * 34;
        const y = center.y + Math.sin(angle) * 34;
        ctx.strokeStyle = REPLACED_COLOR;
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.setLineDash([]);
        this.sparkle(x, y, 5, REPLACED_COLOR, 0.7);
      });
    }

    for (const [id, node] of this.nodes) {
      const { x, y } = screen.get(id);
      const alpha = lit(id) * Math.min(1, ((t - (node.born || 0)) * 1.5) || 1);
      if (alpha < 0.02) continue;
      const isSelected = id === this.selected;
      const hovered = this.hover === id;
      const r = this.radius(node);
      const pulse = this.reduced ? 1 : 1 + 0.08 * Math.sin(t * 2 + hash(id) * 6);
      const color = isSelected ? '#ff74c8' : '#ffa5dc';
      const glow = r * (hovered || isSelected ? 4 : 3) * pulse;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, glow);
      halo.addColorStop(0, color);
      halo.addColorStop(0.35, 'rgba(255, 116, 200, 0.3)');
      halo.addColorStop(1, 'rgba(255, 116, 200, 0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, glow, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3ff';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.4, r * 0.42), 0, Math.PI * 2);
      ctx.fill();
      this.sparkle(x, y, r * 1.35 * pulse, '#ffffff', alpha * (this.reduced ? 0.4 : 0.35 + 0.25 * Math.sin(t * 3 + hash(id) * 9)));
    }

    this.bursts = this.bursts.filter(spark => spark.life > 0);
    for (const spark of this.bursts) {
      spark.x += spark.vx * dt / camera.scale;
      spark.y += spark.vy * dt / camera.scale;
      spark.vx *= 1 - dt * 2.2;
      spark.vy *= 1 - dt * 2.2;
      spark.life -= dt * 0.9;
      const at = this.toScreen(spark);
      this.sparkle(at.x, at.y, 3.5, spark.color, spark.life);
    }

    ctx.globalCompositeOperation = 'source-over';
    const labelAll = this.nodes.size <= LABEL_ALL_UNDER;
    for (const [id, node] of this.nodes) {
      const show = labelAll || this.hover === id || focus?.has(id);
      const alpha = lit(id);
      if (!show || alpha < 0.15) continue;
      const memory = this.byId.get(id);
      if (!memory) continue;
      const { x, y } = screen.get(id);
      const text = clip(memoryTitle(memory));
      const big = id === this.selected;
      ctx.font = `${big ? 15 : 12}px "Trebuchet MS", ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      const w = ctx.measureText(text).width + 14;
      const top = y + this.radius(node) * 1.9 + 4;
      ctx.globalAlpha = Math.min(1, alpha + (this.hover === id ? 0.4 : 0));
      ctx.fillStyle = 'rgba(20, 16, 27, 0.78)';
      ctx.beginPath();
      ctx.roundRect?.(x - w / 2, top, w, big ? 22 : 19, 9);
      ctx.fill();
      ctx.fillStyle = big ? '#ffd6ef' : '#fff3ff';
      ctx.fillText(text, x, top + (big ? 16 : 13.5));
    }
    ctx.globalAlpha = 1;
    this.placePopup();
  }
}
