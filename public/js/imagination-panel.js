// Steve's Imagination tab: a separate scene-builder & world graph built from his dreams,
// with uniform anchor images for recurring places, inhabitants, artifacts, and events.
import { linksOf, seedPosition, stepLayout } from './memory-graph.js';

const TYPE_COLORS = {
  place: '#38c6ff',
  character: '#d17dff',
  artifact: '#ffc933',
};

const TYPE_LABELS = {
  place: 'Place',
  character: 'Character',
  artifact: 'Artifact',
};

const ROLE_GROUPS = [
  { type: 'place', title: 'Places (Sets)', open: true },
  { type: 'character', title: 'Characters (Cast)', open: true },
  { type: 'artifact', title: 'Artifacts (Props)', open: false },
];

// Lands are starting geography, not borders (Brad, 2026-12-08). Each piece begins in the land it came from:
// 'home' (made by dreams or by hand, Unicornopolis today) or the source it was seeded from ('archive').
// Every link a dream draws between lands loosens the pull on the pieces it touches, and as bridges add up
// the lands themselves drift toward each other, so the borders blur the more Steve dreams across them.
const LAND_TITLES = { home: 'Unicornopolis', archive: 'The Old Archive' };
const LAND_GLOW = { home: ['rgba(255, 120, 200, 0.20)', 'rgba(150, 80, 220, 0.07)'], archive: ['rgba(110, 220, 200, 0.18)', 'rgba(255, 200, 110, 0.07)'] };
const LAND_SPREAD = 560; // how far apart the lands start
const BRIDGES_TO_MERGE = 40; // links across lands for the lands to sit mostly together
const ROAM_BRIDGES = 2; // links across lands for one piece to roam freely
const BRIDGE_COLOR = '#ffd86b';

const landOf = node => node?.land || 'home';

/** How freely each piece may leave its land (0 stays home, 1 roams): its links across lands, eased. */
export function landPorosity(nodes, edges) {
  const land = new Map(nodes.map(node => [node.id, landOf(node)]));
  const across = new Map();
  for (const edge of edges) {
    if (!land.has(edge.from) || !land.has(edge.to) || land.get(edge.from) === land.get(edge.to)) continue;
    across.set(edge.from, (across.get(edge.from) || 0) + 1);
    across.set(edge.to, (across.get(edge.to) || 0) + 1);
  }
  return new Map(nodes.map(node => [node.id, Math.min(1, (across.get(node.id) || 0) / ROAM_BRIDGES)]));
}

/** Where each land's center sits: spread apart at first, drawn together as bridges between lands add up. */
export function landCenters(nodes, edges) {
  const lands = [...new Set(nodes.map(landOf))].sort((a, b) => (a === 'home' ? -1 : b === 'home' ? 1 : a.localeCompare(b)));
  const land = new Map(nodes.map(node => [node.id, landOf(node)]));
  const bridges = edges.filter(edge => land.has(edge.from) && land.has(edge.to) && land.get(edge.from) !== land.get(edge.to)).length;
  const closeness = 1 - 0.7 * Math.min(1, bridges / BRIDGES_TO_MERGE);
  const centers = new Map();
  lands.forEach((name, index) => {
    const spot = lands.length > 1 ? index / (lands.length - 1) * 2 - 1 : 0;
    centers.set(name, { x: spot * LAND_SPREAD * closeness, y: 0 });
  });
  return { centers, bridges };
}

export class ImaginationPanel {
  constructor(document, { onSelectNode } = {}) {
    this.document = document;
    this.onSelectNode = onSelectNode || null;
    const get = id => document.getElementById(id);
    this.panel = get('imagination-panel');
    this.tree = get('imagination-tree');
    this.skyWrap = get('imagination-sky-wrap');
    this.viewTreeBtn = get('imagination-view-tree');
    this.viewSkyBtn = get('imagination-view-sky');
    this.canvas = get('imagination-canvas');
    this.ctx = this.canvas?.getContext?.('2d') || null;
    this.search = get('imagination-search');
    this.seedBtn = get('imagination-seed');
    this.status = get('imagination-status');
    this.inspector = get('imagination-inspector');
    this.typeButtons = [...document.querySelectorAll('[data-imagination-type]')];

    this.data = { nodes: [], edges: [], constraints: [], totalNodes: 0 };
    this.view = 'sky';
    this.typeFilter = 'all';
    this.activeDreamId = null;
    this.activeDreamTitle = '';
    this.selectedId = null;
    this.hoveredId = null;
    this.visible = false;
    this.paintingId = null;
    this.paintError = '';
    this.lastPrompt = null;

    // Physics + camera state
    this.positions = new Map();
    this.heat = 0;
    this.time = 0;
    this.camera = { x: 0, y: 0, zoom: 1, manual: false };
    this.drag = null;
    this.raf = null;
    this.dust = Array.from({ length: 70 }, (_, i) => ({
      x: ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1,
      y: ((Math.sin(i * 78.233) * 24634.6345) % 1 + 1) % 1,
      r: 0.6 + (i % 4) * 0.45,
      phase: i * 0.7,
    }));

    this.bindEvents();
  }

  bindEvents() {
    for (const btn of this.typeButtons) {
      btn.addEventListener('click', () => {
        this.typeFilter = btn.dataset.imaginationType;
        for (const b of this.typeButtons) b.setAttribute('aria-pressed', String(b === btn));
        this.renderTree();
        this.renderInspector();
        this.draw();
      });
    }
    this.viewTreeBtn?.addEventListener('click', () => this.setView('tree'));
    this.viewSkyBtn?.addEventListener('click', () => this.setView('sky'));
    this.search?.addEventListener('input', () => {
      this.renderTree();
      this.renderInspector();
      this.draw();
    });
    this.seedBtn?.addEventListener('click', () => this.seed());

    const get = id => this.document.getElementById(id);
    get('imagination-zoom-in')?.addEventListener('click', () => this.zoomBy(1.25));
    get('imagination-zoom-out')?.addEventListener('click', () => this.zoomBy(0.8));
    get('imagination-fit')?.addEventListener('click', () => this.fit());

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', e => this.onPointerDown(e));
      this.canvas.addEventListener('pointermove', e => this.onPointerMove(e));
      this.canvas.addEventListener('pointerup', e => this.onPointerUp(e));
      this.canvas.addEventListener('wheel', e => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1.12 : 0.89);
      }, { passive: false });
    }
  }

  setView(view) {
    this.view = view;
    if (this.tree) this.tree.hidden = view !== 'tree';
    if (this.skyWrap) this.skyWrap.hidden = view !== 'sky';
    this.viewTreeBtn?.setAttribute('aria-pressed', String(view === 'tree'));
    this.viewSkyBtn?.setAttribute('aria-pressed', String(view === 'sky'));
    if (view === 'sky') {
      this.resize();
      this.syncLoop();
    } else {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
      this.renderTree();
    }
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) {
      if (this.view === 'sky') this.resize();
      void this.load();
    } else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  async load() {
    try {
      const res = await fetch('/api/imagination');
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load imagination.');
      this.setData(data);
    } catch (err) {
      if (this.status) this.status.textContent = err.message;
    }
  }

  async seed() {
    if (!this.seedBtn || this.seedBtn.disabled) return;
    const reset = Boolean(this.data.nodes.length);
    this.seedBtn.disabled = true;
    if (this.status) this.status.textContent = reset ? 'Re-seeding imagination from dreams…' : 'Seeding imagination from dreams…';
    try {
      const res = await fetch('/api/imagination/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not seed imagination.');
      this.setData(data);
      if (this.status) {
        this.status.textContent = `Seeded ${data.nodes?.length ?? 0} nodes from ${data.seeded ?? 0} dreams (${data.applied ?? 0} mutations).`;
      }
    } catch (err) {
      if (this.status) this.status.textContent = err.message;
    } finally {
      this.seedBtn.disabled = false;
    }
  }

  async paintAnchor(nodeId) {
    if (this.paintingId != null) return;
    this.paintingId = nodeId;
    this.paintError = '';
    this.renderInspector();
    try {
      const res = await fetch(`/api/imagination/nodes/${nodeId}/anchor`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not paint concept art.');
      this.lastPrompt = data.prompt ? { nodeId, text: data.prompt } : null;
      this.setData(data);
      if (this.status) this.status.textContent = 'Concept art saved.';
    } catch (err) {
      this.paintError = err.message;
      if (this.status) this.status.textContent = err.message;
    } finally {
      this.paintingId = null;
      this.renderInspector();
    }
  }

  /** Ask Steve to write sheets for every node with empty sections (a snapshot is taken first). */
  async fleshOut() {
    if (this.data.fleshOut?.running) return;
    this.fleshError = '';
    try {
      const res = await fetch('/api/imagination/flesh-out', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not start fleshing out.');
      this.setData(data);
    } catch (err) {
      this.fleshError = err.message;
    }
    this.renderInspector();
  }

  /** While a flesh-out runs, reload every few seconds so the sheets fill in live. */
  watchFleshOut() {
    const running = Boolean(this.data.fleshOut?.running || this.data.anchorPaint?.running);
    if (running && !this.fleshTimer) {
      this.fleshTimer = setInterval(() => this.load(), 2500);
    } else if (!running && this.fleshTimer) {
      clearInterval(this.fleshTimer);
      this.fleshTimer = null;
    }
  }

  /** Paint an anchor for every node that has none, two at a time in the background. */
  async paintAllAnchors() {
    if (this.data.anchorPaint?.running) return;
    this.anchorError = '';
    try {
      const res = await fetch('/api/imagination/paint-anchors', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not start painting anchors.');
      this.setData(data);
    } catch (err) {
      this.anchorError = err.message;
    }
    this.renderInspector();
  }

  /** The anchor card on the overview: how many nodes still lack art, progress while painting, and the button. */
  renderAnchorCard(doc) {
    const card = doc.createElement('div');
    card.className = 'imagination-flesh imagination-anchors';
    const status = this.data.anchorPaint || {};
    const missing = this.data.nodes.filter(n => !n.anchorUrl).length;
    const line = doc.createElement('p');
    line.className = 'subtext';
    if (status.running) {
      card.dataset.running = 'true';
      const now = status.current?.length ? ` · ${status.current.join(', ')}` : '';
      line.textContent = `Painting anchors ${status.done}/${status.total}${now}…`;
      const bar = doc.createElement('div');
      bar.className = 'imagination-flesh-bar';
      bar.style.setProperty('--progress', `${Math.round(100 * (status.done || 0) / Math.max(1, status.total || 1))}%`);
      card.append(line, bar);
    } else {
      line.textContent = missing
        ? `${missing} of ${this.data.nodes.length} nodes have no anchor art yet.`
        : 'Every node has anchor art.';
      card.append(line);
      if (status.finishedAt && status.total) {
        const done = doc.createElement('p');
        done.className = 'subtext';
        done.textContent = `Last run: ${status.total - status.failed} of ${status.total} painted${status.failed ? `, ${status.failed} failed` : ''}.`;
        card.append(done);
      }
      if (missing) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'btn primary sm imagination-flesh-btn';
        btn.textContent = '🖌 Paint all missing anchors';
        btn.addEventListener('click', () => this.paintAllAnchors());
        card.append(btn);
      }
    }
    for (const error of [...(status.running ? [] : status.errors || []), this.anchorError].filter(Boolean)) {
      const e = doc.createElement('p');
      e.className = 'error-msg';
      e.textContent = error;
      card.append(e);
    }
    return card;
  }

  /** The sheet card on the overview: how many nodes still have gaps, and the button. */
  renderFleshCard(doc) {
    const card = doc.createElement('div');
    card.className = 'imagination-flesh';
    const status = this.data.fleshOut || {};
    const gaps = this.data.nodes.filter(n => n.sheetGaps?.length).length;
    const line = doc.createElement('p');
    line.className = 'subtext';
    if (status.running) {
      card.dataset.running = 'true';
      line.textContent = `Fleshing out ${status.done}/${status.total}${status.current ? ` · ${status.current}` : ''}…`;
      const bar = doc.createElement('div');
      bar.className = 'imagination-flesh-bar';
      bar.style.setProperty('--progress', `${Math.round(100 * (status.done || 0) / Math.max(1, status.total || 1))}%`);
      card.append(line, bar);
      return card;
    }
    line.textContent = gaps
      ? `${gaps} of ${this.data.nodes.length} nodes have empty sheet sections.`
      : 'Every node has a full sheet.';
    card.append(line);
    if (status.finishedAt && status.total) {
      const done = doc.createElement('p');
      done.className = 'subtext';
      done.textContent = `Last run: ${status.total - status.failed} of ${status.total} fleshed out${status.failed ? `, ${status.failed} failed` : ''}${status.snapshot ? ` · snapshot ${status.snapshot}` : ''}.`;
      card.append(done);
      for (const error of status.errors || []) {
        const e = doc.createElement('p');
        e.className = 'error-msg';
        e.textContent = error;
        card.append(e);
      }
    }
    if (gaps) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'btn primary sm imagination-flesh-btn';
      btn.textContent = '✦ Flesh out sheets';
      btn.addEventListener('click', () => this.fleshOut());
      card.append(btn);
    }
    if (this.fleshError) {
      const e = doc.createElement('p');
      e.className = 'error-msg';
      e.textContent = this.fleshError;
      card.append(e);
    }
    return card;
  }

  setData(data) {
    this.data = {
      nodes: data.nodes || [],
      edges: data.edges || [],
      constraints: data.constraints || [],
      totalNodes: data.totalNodes ?? (data.nodes || []).length,
      sections: data.sections || {},
      fleshOut: data.fleshOut || null,
      anchorPaint: data.anchorPaint || null,
    };
    this.watchFleshOut();
    const validIds = new Set(this.data.nodes.map(n => n.id));
    for (const id of [...this.positions.keys()]) {
      if (!validIds.has(id)) this.positions.delete(id);
    }
    const links = this.data.edges.map(e => ({ from: e.from, to: e.to, status: 'approved' }));
    this.porosity = landPorosity(this.data.nodes, this.data.edges);
    this.lands = landCenters(this.data.nodes, this.data.edges);
    this.degree = new Map();
    for (const edge of this.data.edges) for (const id of [edge.from, edge.to]) this.degree.set(id, (this.degree.get(id) || 0) + 1);
    let added = 0;
    for (const node of this.data.nodes) {
      if (!this.positions.has(node.id)) {
        // A piece linked to one already in the sky starts beside it; any other starts in its own land.
        const home = this.lands.centers.get(landOf(node)) || { x: 0, y: 0 };
        const linked = linksOf(links, node.id).some(item => this.positions.has(item.id));
        const seed = seedPosition(node.id, this.positions, links, this.data.nodes.length, null);
        this.positions.set(node.id, { id: node.id, x: seed.x + (linked ? 0 : home.x), y: seed.y, vx: 0, vy: 0 });
        added++;
      }
    }
    if (added) {
      for (let i = 0; i < 160; i++) {
        const h = Math.max(0.05, 1 - i / 160);
        stepLayout(this.positions, links, h);
        this.applyLandGravity(h);
      }
      this.heat = 0.2;
      if (!this.camera.manual) this.fit();
    }
    if (this.selectedId != null && !validIds.has(this.selectedId)) this.selectedId = null;
    this.renderTree();
    this.renderInspector();
    this.draw();
    if (this.view === 'sky') this.syncLoop();
  }

  selectNode(id) {
    this.selectedId = id;
    this.renderTree();
    this.renderInspector();
    this.draw();
    if (id != null) this.onSelectNode?.(id);
  }

  setDreamFilter(dreamId = null, title = '') {
    this.activeDreamId = dreamId ?? null;
    this.activeDreamTitle = title || '';
    this.renderTree();
    this.renderInspector();
    this.draw();
    if (this.status) {
      if (this.activeDreamId != null) {
        const count = this.matchingIds().size;
        const label = this.activeDreamTitle ? ` (${this.activeDreamTitle})` : '';
        this.status.textContent = `Dream #${this.activeDreamId}${label} — ${count} active node${count === 1 ? '' : 's'} highlighted.`;
      } else {
        this.status.textContent = 'Steve’s dream-world scene builder — separate from factual memory.';
      }
    }
  }

  renderTree() {
    if (!this.tree) return;
    const doc = this.document;
    this.tree.innerHTML = '';
    const matching = this.matchingIds();
    const byId = new Map(this.data.nodes.map(n => [n.id, n]));
    const places = this.data.nodes.filter(n => n.type === 'place');
    const placedIds = new Set();

    const makeCard = (titleNode, childrenByRole) => {
      const card = doc.createElement('section');
      card.className = 'card imagination-place-card';
      if (titleNode) {
        card.dataset.type = 'place';
        if (this.selectedId === titleNode.id) card.classList.add('selected');
      }

      const head = doc.createElement('div');
      head.className = 'imagination-place-head';
      if (titleNode?.anchorUrl) {
        const img = doc.createElement('img');
        img.src = titleNode.anchorUrl;
        img.alt = titleNode.name;
        img.className = 'imagination-thumb';
        head.append(img);
      }
      const titleWrap = doc.createElement('div');
      titleWrap.className = 'imagination-place-title';
      if (titleNode) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'imagination-place-btn';
        btn.textContent = titleNode.name;
        btn.addEventListener('click', () => this.selectNode(titleNode.id));
        titleWrap.append(btn);
        if (titleNode.details) {
          const p = doc.createElement('p');
          p.className = 'subtext';
          p.textContent = titleNode.details;
          titleWrap.append(p);
        }
      } else {
        const h = doc.createElement('h3');
        h.textContent = 'Unplaced (Not tied to a Place yet)';
        titleWrap.append(h);
      }
      head.append(titleWrap);
      card.append(head);

      const childWrap = doc.createElement('div');
      childWrap.className = 'imagination-place-children';
      for (const [role, items] of childrenByRole) {
        if (!items.length) continue;
        const row = doc.createElement('div');
        row.className = 'imagination-conn-group';
        row.dataset.type = role;
        const lbl = doc.createElement('span');
        lbl.className = 'subtext';
        lbl.textContent = `${TYPE_LABELS[role]}s`;
        const chips = doc.createElement('div');
        chips.className = 'imagination-links';
        for (const item of items) {
          const chip = doc.createElement('button');
          chip.type = 'button';
          chip.className = 'imagination-link-chip';
          chip.dataset.type = item.type;
          if (this.selectedId === item.id) chip.classList.add('selected');
          chip.textContent = `${item.anchorUrl ? '🖼 ' : ''}${item.name}`;
          chip.addEventListener('click', () => this.selectNode(item.id));
          chips.append(chip);
        }
        row.append(lbl, chips);
        childWrap.append(row);
      }
      if (childWrap.children.length) card.append(childWrap);
      return card;
    };

    for (const place of places) {
      const propIds = new Set();
      for (const e of this.data.edges) {
        if (e.from === place.id) propIds.add(e.to);
        else if (e.to === place.id) propIds.add(e.from);
      }
      // Places hold only their spatial props/artifacts; characters and events are free-roaming.
      const props = [...propIds]
        .map(id => byId.get(id))
        .filter(n => n && n.type === 'artifact');
      for (const p of props) placedIds.add(p.id);

      const visibleProps = props.filter(p => matching.has(p.id));
      if (!matching.has(place.id) && !visibleProps.length) continue;
      placedIds.add(place.id);

      this.tree.append(makeCard(place, [['artifact', visibleProps]]));
    }

    const freeCharacters = this.data.nodes.filter(n => n.type === 'character' && matching.has(n.id));
    if (freeCharacters.length) {
      const card = makeCard(null, [['character', freeCharacters]]);
      card.querySelector('h3').textContent = `Cast · Characters (${freeCharacters.length})`;
      this.tree.append(card);
      for (const c of freeCharacters) placedIds.add(c.id);
    }

    const unplacedProps = this.data.nodes.filter(n => n.type === 'artifact' && !placedIds.has(n.id) && matching.has(n.id));
    if (unplacedProps.length) {
      this.tree.append(makeCard(null, [['artifact', unplacedProps]]));
    }
    if (!this.tree.children.length) {
      const empty = doc.createElement('p');
      empty.className = 'subtext';
      empty.textContent = 'No matching places or nodes.';
      this.tree.append(empty);
    }
  }

  matchingIds() {
    const q = (this.search?.value || '').trim().toLowerCase();
    const set = new Set();
    for (const n of this.data.nodes) {
      if (this.activeDreamId != null) {
        const linked = (n.dreamIds || []).includes(this.activeDreamId) || n.sourceDreamId === this.activeDreamId;
        if (!linked) continue;
      }
      if (this.typeFilter !== 'all' && n.type !== this.typeFilter) continue;
      if (q) {
        const hay = `${n.name} ${n.details} ${(n.aliases || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      set.add(n.id);
    }
    return set;
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(320, Math.floor(rect.height * dpr));
    this.dpr = dpr;
    this.draw();
  }

  worldToScreen(wx, wy) {
    const w = (this.canvas?.width || 600) / (this.dpr || 1);
    const h = (this.canvas?.height || 420) / (this.dpr || 1);
    return {
      x: (wx - this.camera.x) * this.camera.zoom + w / 2,
      y: (wy - this.camera.y) * this.camera.zoom + h / 2,
    };
  }

  screenToWorld(sx, sy) {
    const w = (this.canvas?.width || 600) / (this.dpr || 1);
    const h = (this.canvas?.height || 420) / (this.dpr || 1);
    return {
      x: (sx - w / 2) / this.camera.zoom + this.camera.x,
      y: (sy - h / 2) / this.camera.zoom + this.camera.y,
    };
  }

  zoomBy(factor) {
    this.camera.manual = true;
    this.camera.zoom = Math.max(0.25, Math.min(3.5, this.camera.zoom * factor));
    this.draw();
  }

  fit() {
    this.camera.manual = false;
    if (!this.positions.size) {
      this.camera = { x: 0, y: 0, zoom: 1, manual: false };
      this.draw();
      return;
    }
    const pts = [...this.positions.values()];
    const minX = Math.min(...pts.map(p => p.x));
    const maxX = Math.max(...pts.map(p => p.x));
    const minY = Math.min(...pts.map(p => p.y));
    const maxY = Math.max(...pts.map(p => p.y));
    const w = (this.canvas?.width || 600) / (this.dpr || 1);
    const h = (this.canvas?.height || 420) / (this.dpr || 1);
    const spanX = Math.max(120, maxX - minX + 100);
    const spanY = Math.max(120, maxY - minY + 100);
    this.camera.x = (minX + maxX) / 2;
    this.camera.y = (minY + maxY) / 2;
    this.camera.zoom = Math.max(0.3, Math.min(1.6, Math.min(w / spanX, h / spanY) * 0.88));
    this.draw();
  }

  hitTest(sx, sy) {
    let best = null;
    let bestDist = 16;
    for (const node of this.data.nodes) {
      const p = this.positions.get(node.id);
      if (!p) continue;
      const sc = this.worldToScreen(p.x, p.y);
      const d = Math.hypot(sc.x - sx, sc.y - sy);
      if (d < bestDist) {
        bestDist = d;
        best = node.id;
      }
    }
    return best;
  }

  onPointerDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    this.drag = { startX: sx, startY: sy, camX: this.camera.x, camY: this.camera.y, moved: false };
  }

  onPointerMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (this.drag) {
      const dx = sx - this.drag.startX;
      const dy = sy - this.drag.startY;
      if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
      if (this.drag.moved) {
        this.camera.manual = true;
        this.camera.x = this.drag.camX - dx / this.camera.zoom;
        this.camera.y = this.drag.camY - dy / this.camera.zoom;
        this.draw();
      }
      return;
    }
    const hit = this.hitTest(sx, sy);
    if (hit !== this.hoveredId) {
      this.hoveredId = hit;
      this.canvas.style.cursor = hit != null ? 'pointer' : 'grab';
      this.draw();
    }
  }

  onPointerUp(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wasClick = this.drag && !this.drag.moved;
    this.drag = null;
    if (wasClick) {
      const hit = this.hitTest(sx, sy);
      this.selectedId = hit;
      this.renderInspector();
      this.draw();
    }
  }

  /** Each piece leans toward its land's center; links across lands loosen that pull until it roams freely. */
  applyLandGravity(heat) {
    for (const node of this.data.nodes) {
      const p = this.positions.get(node.id);
      const c = this.lands?.centers.get(landOf(node));
      if (!p || !c) continue;
      const pull = 0.006 * (1 - 0.85 * (this.porosity?.get(node.id) || 0)) * heat;
      p.vx = (p.vx || 0) + (c.x - p.x) * pull;
      p.vy = (p.vy || 0) + (c.y - p.y) * pull;
    }
  }

  syncLoop() {
    if (!this.visible || this.raf) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced && this.heat <= 0.01) return;
    const tick = () => {
      this.raf = null;
      if (!this.visible) return;
      this.time += 0.025;
      if (this.heat > 0.01) {
        const links = this.data.edges.map(e => ({ from: e.from, to: e.to, status: 'approved' }));
        stepLayout(this.positions, links, this.heat);
        this.applyLandGravity(this.heat);
        this.heat *= 0.94;
      }
      this.draw();
      if (!reduced || this.heat > 0.01) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  drawStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#fff9fd';
    ctx.beginPath();
    const spike = r * 1.9;
    const waist = r * 0.48;
    ctx.moveTo(0, -spike);
    ctx.quadraticCurveTo(waist, -waist, spike, 0);
    ctx.quadraticCurveTo(waist, waist, 0, spike);
    ctx.quadraticCurveTo(-waist, waist, -spike, 0);
    ctx.quadraticCurveTo(-waist, -waist, 0, -spike);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  draw() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const matching = this.matchingIds();
    const selectedNode = this.selectedId != null ? this.data.nodes.find(n => n.id === this.selectedId) : null;
    const selPos = selectedNode ? this.positions.get(selectedNode.id) : null;
    const glowAt = selPos ? this.worldToScreen(selPos.x, selPos.y) : { x: w / 2, y: h / 2 };
    const tint = selectedNode ? (TYPE_COLORS[selectedNode.type] || '#c6a7ff') : null;

    // Soft nebula glow
    const nebula = ctx.createRadialGradient(glowAt.x, glowAt.y, 0, w / 2, h / 2, Math.max(w, h) * 0.75);
    nebula.addColorStop(0, tint ? `${tint}38` : 'rgba(165, 86, 210, 0.30)');
    nebula.addColorStop(1, 'rgba(17, 11, 25, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    // Twinkling background starfield
    for (const s of this.dust) {
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * 1.4 + s.phase));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = '#ffe9f8';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // A chosen piece lights its own world: itself and what it links to. Everything else dims.
    const world = this.selectedId != null
      ? new Set([this.selectedId, ...this.data.edges.flatMap(e => (e.from === this.selectedId ? [e.to] : e.to === this.selectedId ? [e.from] : []))])
      : null;
    const lit = id => (matching.has(id) ? 1 : 0.18) * (!world || world.has(id) ? 1 : 0.14);
    const landOfId = new Map(this.data.nodes.map(n => [n.id, landOf(n)]));

    // Each land glows where its pieces actually are, so a land stretches toward the other as pieces roam.
    const members = new Map();
    for (const node of this.data.nodes) {
      const p = this.positions.get(node.id);
      if (!p) continue;
      const list = members.get(landOf(node)) || [];
      list.push(this.worldToScreen(p.x, p.y));
      members.set(landOf(node), list);
    }
    const landsShown = members.size > 1;
    const titles = [];
    for (const [land, points] of members) {
      if (!landsShown) break;
      const cx = points.reduce((sum, q) => sum + q.x, 0) / points.length;
      const cy = points.reduce((sum, q) => sum + q.y, 0) / points.length;
      const reach = Math.max(40, ...points.map(q => Math.hypot(q.x - cx, q.y - cy))) * 0.9 + 30;
      const [inner, outer] = LAND_GLOW[land] || LAND_GLOW.archive;
      const breathe = 1 + 0.03 * Math.sin(this.time * 0.8 + (land === 'home' ? 0 : 2));
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach * breathe);
      glow.addColorStop(0, inner);
      glow.addColorStop(0.6, outer);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, reach * breathe, 0, Math.PI * 2);
      ctx.fill();
      const bottom = Math.max(...points.map(q => q.y));
      titles.push({ land, x: cx, y: Math.min(h - 14, bottom + 26) });
    }

    // Edges with starlight shimmer on selected links; links between lands are glittering gold bridges.
    for (const edge of this.data.edges) {
      const a = this.positions.get(edge.from);
      const b = this.positions.get(edge.to);
      if (!a || !b) continue;
      const sa = this.worldToScreen(a.x, a.y);
      const sb = this.worldToScreen(b.x, b.y);
      const touchesSelected = this.selectedId != null && (edge.from === this.selectedId || edge.to === this.selectedId);
      const bothMatch = matching.has(edge.from) && matching.has(edge.to);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      const bridge = landsShown && landOfId.get(edge.from) !== landOfId.get(edge.to);
      ctx.strokeStyle = touchesSelected ? '#ff7ad9' : bridge ? BRIDGE_COLOR : '#a17cff';
      ctx.globalAlpha = touchesSelected ? 0.95 : (bothMatch ? (bridge ? 0.7 : 0.36) : 0.08) * (world ? 0.25 : 1);
      ctx.lineWidth = touchesSelected ? 2 : bridge ? 1.6 : 1;
      ctx.stroke();
      if (bridge && !touchesSelected && bothMatch && !world) {
        const t = ((this.time * 0.3 + (edge.id % 11) * 0.09) % 1);
        ctx.globalAlpha = Math.sin(t * Math.PI) * 0.9;
        this.drawStar(ctx, sa.x + (sb.x - sa.x) * t, sa.y + (sb.y - sa.y) * t, 1.6, BRIDGE_COLOR);
      }

      if (touchesSelected) {
        const t = ((this.time * 0.45 + (edge.id % 7) * 0.13) % 1);
        const px = sa.x + (sb.x - sa.x) * t;
        const py = sa.y + (sb.y - sa.y) * t;
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#fff5fb';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4-point sparkle stars
    for (const node of this.data.nodes) {
      const p = this.positions.get(node.id);
      if (!p) continue;
      const { x, y } = this.worldToScreen(p.x, p.y);
      if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue;
      const color = TYPE_COLORS[node.type] || '#c6a7ff';
      const isSelected = node.id === this.selectedId;
      const isHovered = node.id === this.hoveredId;
      const pulse = 0.92 + 0.12 * Math.sin(this.time * 2.2 + node.id * 0.8);
      // Places are landmarks; links and dreams make a piece brighter. A piece no dream has used and nothing links
      // to is soft stardust until Steve dreams with it.
      const degree = this.degree?.get(node.id) || 0;
      const stardust = !degree && !(node.dreamIds || []).length;
      const base = stardust ? 2.3 : ({ place: 5.4, character: 4.4, artifact: 3.7 }[node.type] || 4) + Math.min(3, Math.sqrt(degree) * 0.9);
      const r = (isSelected ? Math.max(7.5, base * 1.3) : isHovered ? Math.max(6.2, base * 1.15) : base) * (isSelected || isHovered ? 1.05 : pulse);

      ctx.globalAlpha = lit(node.id) * (stardust && !isSelected && !isHovered ? 0.6 : 1);
      const glowR = r * (isSelected || isHovered ? 3.8 : stardust ? 2 : 2.8);
      const halo = ctx.createRadialGradient(x, y, 0, x, y, glowR);
      halo.addColorStop(0, `${color}dd`);
      halo.addColorStop(1, `${color}00`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, glowR, 0, Math.PI * 2);
      ctx.fill();

      this.drawStar(ctx, x, y, r, color);

      if (node.anchorUrl) {
        // A painted piece wears one small gold glint.
        const angle = -0.8 + 0.25 * Math.sin(this.time * 1.3 + node.id);
        this.drawStar(ctx, x + Math.cos(angle) * (r + 4), y + Math.sin(angle) * (r + 4), 1.8, '#ffd86b');
      }
    }

    // Land titles sit under each land, over the stars.
    for (const title of titles) {
      ctx.font = '700 12px "Trebuchet MS", ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = title.land === 'home' ? '#ffc6ec' : '#bff5e8';
      ctx.fillText((LAND_TITLES[title.land] || title.land).toUpperCase().split('').join(' '), title.x, title.y);
    }
    ctx.textAlign = 'start';

    // Labels: the chosen piece and its world, the hovered piece, and the landmark places once zoomed in.
    const zoomedIn = this.camera.zoom >= 1.15;
    const placed = [];
    ctx.textAlign = 'start';
    for (const node of this.data.nodes) {
      const isSelected = node.id === this.selectedId;
      const isHovered = node.id === this.hoveredId;
      const show = isSelected || isHovered || world?.has(node.id) || (zoomedIn && !world && node.type === 'place' && matching.has(node.id));
      if (!show) continue;
      const p = this.positions.get(node.id);
      if (!p) continue;
      const { x, y } = this.worldToScreen(p.x, p.y);
      if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue;
      ctx.font = `${isSelected ? 700 : 600} ${isSelected ? 13 : 12}px system-ui, sans-serif`;
      const width = ctx.measureText(node.name).width + 12;
      const box = { x: x + 9, y: y - 9, w: width, h: 18 };
      const overlaps = () => placed.some(o => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h + 2 && o.y < box.y + box.h + 2);
      for (let step = 0; step < 6 && overlaps(); step++) box.y += 10;
      if (overlaps() && !isSelected && !isHovered) continue;
      placed.push(box);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = 'rgba(20, 14, 30, 0.78)';
      ctx.beginPath();
      ctx.roundRect?.(box.x, box.y, box.w, box.h, 8);
      ctx.fill();
      ctx.fillStyle = isSelected ? '#ffd6ef' : '#fff5fb';
      ctx.fillText(node.name, box.x + 6, box.y + 13);
    }
    ctx.restore();
  }

  renderInspector() {
    if (!this.inspector) return;
    const doc = this.document;
    this.inspector.innerHTML = '';
    const matching = this.matchingIds();

    if (this.selectedId == null) {
      const counts = { place: 0, inhabitant: 0, artifact: 0, event: 0 };
      let anchored = 0;
      for (const n of this.data.nodes) {
        if (counts[n.type] != null) counts[n.type]++;
        if (n.anchorUrl) anchored++;
      }
      const summary = doc.createElement('p');
      summary.className = 'subtext';
      summary.textContent = this.data.nodes.length
        ? `${this.data.nodes.length} nodes · ${this.data.edges.length} links · ${anchored} anchor${anchored === 1 ? '' : 's'} ready`
        : 'No imagination world yet. Click Seed from dreams to build from Steve’s dreams.';
      this.inspector.append(summary);
      if (this.data.nodes.length) this.inspector.append(this.renderFleshCard(doc), this.renderAnchorCard(doc));

      const visibleNodes = this.data.nodes.filter(n => matching.has(n.id));
      for (const group of ROLE_GROUPS) {
        if (this.typeFilter !== 'all' && this.typeFilter !== group.type) continue;
        const items = visibleNodes.filter(n => n.type === group.type);
        if (!items.length) continue;
        const details = doc.createElement('details');
        details.className = 'imagination-group';
        details.dataset.type = group.type;
        if (group.open || this.typeFilter === group.type || (this.search?.value || '').trim()) details.open = true;
        const sum = doc.createElement('summary');
        const groupAnchors = items.filter(n => n.anchorUrl).length;
        sum.textContent = groupAnchors
          ? `${group.title} (${items.length} · ${groupAnchors} with art)`
          : `${group.title} (${items.length})`;
        const list = doc.createElement('div');
        list.className = 'imagination-node-list';
        for (const n of items) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'imagination-node-row';
          btn.dataset.type = n.type;
          const name = doc.createElement('strong');
          name.textContent = n.name;
          btn.append(name);
          if (n.anchorUrl) {
            const dot = doc.createElement('span');
            dot.className = 'subtext';
            dot.textContent = '🖼';
            dot.title = 'Anchor ready';
            btn.append(dot);
          }
          btn.addEventListener('click', () => {
            this.selectedId = n.id;
            this.renderInspector();
            this.draw();
          });
          list.append(btn);
        }
        details.append(sum, list);
        this.inspector.append(details);
      }
      return;
    }

    const node = this.data.nodes.find(n => n.id === this.selectedId);
    if (!node) return;

    const top = doc.createElement('div');
    top.className = 'row starter-card-meta';
    const metaLeft = doc.createElement('div');
    metaLeft.className = 'row';
    const badge = doc.createElement('span');
    badge.className = 'activity-pill';
    badge.textContent = TYPE_LABELS[node.type] || node.type;
    metaLeft.append(badge);
    if (node.sourceDreamId) {
      const src = doc.createElement('span');
      src.className = 'subtext';
      src.textContent = `Dream #${node.sourceDreamId}`;
      metaLeft.append(src);
    }
    const back = doc.createElement('button');
    back.type = 'button';
    back.className = 'btn quiet sm';
    back.textContent = 'All nodes';
    back.addEventListener('click', () => {
      this.selectedId = null;
      this.renderInspector();
      this.draw();
    });
    top.append(metaLeft, back);

    const title = doc.createElement('h3');
    title.textContent = node.name;
    this.inspector.append(top, title);

    if (node.aliases?.length) {
      const aka = doc.createElement('p');
      aka.className = 'subtext';
      aka.textContent = `Also known as: ${node.aliases.join(', ')}`;
      this.inspector.append(aka);
    }

    // Anchor image box
    const anchorBox = doc.createElement('div');
    anchorBox.className = 'imagination-anchor-box';
    if (node.anchorUrl) {
      const img = doc.createElement('img');
      img.src = node.anchorUrl;
      img.alt = `${node.name} anchor`;
      img.className = 'imagination-anchor-img';
      anchorBox.append(img);
    }
    const paintBtn = doc.createElement('button');
    paintBtn.type = 'button';
    paintBtn.className = 'btn primary sm';
    const isPainting = this.paintingId === node.id;
    paintBtn.disabled = this.paintingId != null;
    paintBtn.textContent = isPainting ? 'Painting concept art…' : (node.anchorUrl ? 'Repaint concept art' : 'Paint concept art');
    paintBtn.addEventListener('click', () => this.paintAnchor(node.id));
    anchorBox.append(paintBtn);
    if (this.paintError) {
      const errP = doc.createElement('p');
      errP.className = 'error-msg';
      errP.textContent = this.paintError;
      anchorBox.append(errP);
    }
    this.inspector.append(anchorBox);

    const sheet = node.sheet || {};
    const sections = (this.data.sections?.[node.type] || []).filter(([key]) => sheet[key]);
    if (sections.length) {
      const dl = doc.createElement('dl');
      dl.className = 'imagination-sheet';
      dl.dataset.type = node.type;
      for (const [key, label] of sections) {
        const dt = doc.createElement('dt');
        dt.textContent = label;
        const dd = doc.createElement('dd');
        dd.textContent = sheet[key];
        dl.append(dt, dd);
      }
      this.inspector.append(dl);
    }
    if (node.sheetGaps?.length) {
      const gap = doc.createElement('p');
      gap.className = 'subtext';
      gap.textContent = `${node.sheetGaps.length} sheet section${node.sheetGaps.length === 1 ? '' : 's'} still empty.`;
      this.inspector.append(gap);
    }
    if (node.details) {
      const desc = doc.createElement('p');
      desc.className = 'imagination-details';
      desc.textContent = node.details;
      if (sections.length) {
        const older = doc.createElement('details');
        older.className = 'imagination-group';
        const sum = doc.createElement('summary');
        sum.textContent = 'Older notes';
        older.append(sum, desc);
        this.inspector.append(older);
      } else {
        this.inspector.append(desc);
      }
    }

    if (this.lastPrompt?.nodeId === node.id) {
      const pd = doc.createElement('details');
      pd.className = 'imagination-group';
      const ps = doc.createElement('summary');
      ps.textContent = 'Last concept art prompt';
      const pp = doc.createElement('p');
      pp.className = 'subtext';
      pp.textContent = this.lastPrompt.text;
      pd.append(ps, pp);
      this.inspector.append(pd);
    }

    const rules = this.data.constraints.filter(c => c.targetId === node.id);
    if (rules.length) {
      const h = doc.createElement('h4');
      h.textContent = 'Rules';
      const ul = doc.createElement('ul');
      ul.className = 'imagination-rules';
      for (const r of rules) {
        const li = doc.createElement('li');
        li.textContent = `${r.rule}: ${r.value}`;
        ul.append(li);
      }
      this.inspector.append(h, ul);
    }

    const byId = new Map(this.data.nodes.map(n => [n.id, n]));
    const related = this.data.edges.filter(e => e.from === node.id || e.to === node.id);
    if (related.length) {
      const h = doc.createElement('h4');
      h.textContent = `Connections (${related.length})`;
      this.inspector.append(h);
      for (const group of ROLE_GROUPS) {
        const edgesInGroup = related.filter(e => {
          const otherId = e.from === node.id ? e.to : e.from;
          return byId.get(otherId)?.type === group.type;
        });
        if (!edgesInGroup.length) continue;
        const sub = doc.createElement('div');
        sub.className = 'imagination-conn-group';
        sub.dataset.type = group.type;
        const label = doc.createElement('span');
        label.className = 'subtext';
        label.textContent = group.title;
        const list = doc.createElement('div');
        list.className = 'imagination-links';
        for (const e of edgesInGroup) {
          const otherId = e.from === node.id ? e.to : e.from;
          const other = byId.get(otherId);
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'imagination-link-chip';
          btn.dataset.type = other.type;
          btn.textContent = e.from === node.id ? `${e.relation} → ${other.name}` : `${other.name} → ${e.relation}`;
          btn.addEventListener('click', () => {
            this.selectedId = otherId;
            this.renderInspector();
            this.draw();
          });
          list.append(btn);
        }
        sub.append(label, list);
        this.inspector.append(sub);
      }
    }
  }
}
