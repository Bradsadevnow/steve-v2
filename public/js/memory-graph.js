const PAGE_SIZE = 8;
const GROUP_LIMIT = 9;
const SVG = 'http://www.w3.org/2000/svg';
const LENSES = {
  reaction: { label: 'Reactions', empty: 'No reaction tags on this page' },
  keyword: { label: 'Search keywords', empty: 'No search keywords on this page' },
  activity: { label: 'Activities', empty: 'No activity references on this page' },
};

export function memoryLabel(value) {
  return String(value).replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
}

function memoryTitle(memory) {
  return memory.kind === 'episode' ? memory.category : memoryLabel(memory.key);
}

function connections(memory, lens, activityLabel) {
  const tags = lens === 'activity'
    ? memory.activity_refs.map(ref => [ref.activity_id, activityLabel(ref.activity_id)])
    : lens === 'keyword' ? memory.keywords.map(word => [word, word])
      : memory.reactions.map(id => [id, memoryLabel(id)]);
  return [
    ...[...new Map(tags)].map(([key, label]) => ({
      id: `tag:${lens}:${key}`, key, label, kind: 'tag',
    })),
    ...memory.sources.map(turn => ({ id: `turn:${turn.id}`, turn, kind: 'source' })),
    ...(memory.recallHistory || []).map(turn => ({ id: `turn:${turn.id}`, turn, kind: 'recall' })),
  ];
}

function groupNodes(nodes, compare) {
  return [...nodes.values()].sort(compare).slice(0, GROUP_LIMIT);
}

export function buildMemoryGraph(memories, lens, activityLabel) {
  const tags = new Map();
  const turns = new Map();
  const edges = [];
  const records = memories.map(memory => ({ id: `memory:${memory.id}`, label: memoryTitle(memory), memory }));
  for (const record of records) {
    for (const link of connections(record.memory, lens, activityLabel)) {
      const group = link.kind === 'tag' ? tags : turns;
      if (!group.has(link.id)) group.set(link.id, { ...link, count: 0 });
      group.get(link.id).count++;
      edges.push({ from: record.id, to: link.id, kind: link.kind });
    }
  }
  const tagNodes = groupNodes(tags, (a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const turnNodes = groupNodes(turns, (a, b) => b.turn.number - a.turn.number);
  const visible = new Set([...tagNodes, ...turnNodes].map(node => node.id));
  return {
    tags: tagNodes, records, turns: turnNodes,
    edges: edges.filter(edge => visible.has(edge.to)),
    clipped: tags.size > tagNodes.length || turns.size > turnNodes.length,
  };
}

export class MemoryGraph {
  constructor(document, { activityLabel, renderMemory, openTurn }) {
    this.document = document;
    this.activityLabel = activityLabel;
    this.renderMemory = renderMemory;
    this.openTurn = openTurn;
    this.items = [];
    this.total = 0;
    this.page = 0;
    this.view = 'map';
    this.selected = null;
    this.focus = null;
    this.ui = Object.fromEntries([
      'map', 'map-scroll', 'map-tools', 'map-lens', 'map-note', 'map-pagination', 'map-prev', 'map-next',
      'view-map', 'view-list', 'inspector', 'status',
    ].map(id => [id, document.getElementById(`memory-${id}`)]));
    this.list = document.getElementById('facts-list');
    this.ui['map-prev'].addEventListener('click', () => this.changePage(-1));
    this.ui['map-next'].addEventListener('click', () => this.changePage(1));
    this.ui['map-lens'].addEventListener('change', () => {
      this.focus = null;
      this.draw();
    });
    for (const view of ['map', 'list']) {
      this.ui[`view-${view}`].addEventListener('click', () => {
        this.view = view;
        if (view === 'list' && !this.selected?.memory) this.selected = null;
        this.draw();
      });
    }
  }

  setMemories(items, total, recallWindow, reset = false) {
    this.items = items;
    this.total = total;
    this.recallWindow = recallWindow;
    if (reset) {
      this.page = 0;
      this.focus = null;
    }
    this.draw();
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

  changePage(delta) {
    this.page += delta;
    this.selected = null;
    this.draw();
  }

  connectionsFor(memory) {
    return connections(memory, this.ui['map-lens'].value || 'reaction', this.activityLabel);
  }

  focusedItems() {
    return this.focus ? this.items.filter(memory => this.connectionsFor(memory).some(link => link.id === this.focus.id)) : this.items;
  }

  draw() {
    const map = this.view === 'map';
    const items = this.focusedItems();
    const lastPage = Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1);
    this.page = Math.min(Math.max(0, this.page), lastPage);
    const start = this.page * PAGE_SIZE;
    const page = items.slice(start, start + PAGE_SIZE);
    this.ui['view-map'].setAttribute('aria-pressed', String(map));
    this.ui['view-list'].setAttribute('aria-pressed', String(!map));
    this.ui['map-scroll'].hidden = !map;
    this.ui['map-tools'].hidden = !map;
    this.list.hidden = map;
    this.ui['map-pagination'].hidden = lastPage === 0;
    this.ui['map-prev'].disabled = this.page === 0;
    this.ui['map-next'].disabled = this.page === lastPage;
    this.ui.status.textContent = items.length
      ? `${start + 1}–${start + page.length} of ${items.length} ${items.length === 1 ? 'memory' : 'memories'}`
      : '0 matching memories';

    const lens = this.ui['map-lens'].value || 'reaction';
    const graph = buildMemoryGraph(page, lens, this.activityLabel);
    const nodes = map ? [...graph.tags, ...graph.records, ...graph.turns] : graph.records;
    this.selected = nodes.find(node => node.id === this.selected?.id) || null;
    this.edges = graph.edges;
    this.nodeButtons = new Map();
    this.paths = [];
    this.ui.map.innerHTML = '';
    this.list.innerHTML = '';
    const target = map ? this.ui.map : this.list;
    if (!page.length) {
      target.append(this.element('p', 'memory-map-empty', this.total
        ? 'No memories match this view.'
        : 'Your map grows when you save a fact, keep an episode, or approve a memory.'));
    } else if (map) {
      this.drawMap(graph, lens);
    } else {
      for (const record of graph.records) {
        const button = this.nodeButton(record, 'memory-list-item');
        button.append(this.element('span', 'subtext', memoryLabel(record.memory.kind)));
        this.list.append(button);
      }
    }
    const note = this.ui['map-note'];
    note.innerHTML = '';
    if (this.focus) {
      note.append(this.button(`Clear focus · ${this.focus.label || `Turn #${this.focus.turn.number}`}`, () => {
        this.focus = null;
        this.page = 0;
        this.draw();
      }));
    }
    if (map && graph.clipped) {
      note.append(this.element('span', '', 'Some connections are shown only in the inspector.'));
    }
    this.showSelection();
  }

  nodeButton(node, className) {
    const button = this.button('', () => {
      this.selected = this.selected?.id === node.id ? null : node;
      this.showSelection();
    }, className);
    const label = node.label || `#${node.turn.number}`;
    button.title = label;
    button.append(this.element('span', 'memory-node-name', label));
    this.nodeButtons.set(node.id, button);
    return button;
  }

  drawMap(graph, lens) {
    const rows = Math.max(graph.tags.length, graph.records.length, graph.turns.length);
    this.ui.map.style.setProperty('--map-height', `${Math.max(230, 38 * rows)}px`);
    const paths = this.document.createElementNS(SVG, 'svg');
    paths.setAttribute('aria-hidden', 'true');
    paths.setAttribute('viewBox', '0 0 1000 1000');
    paths.setAttribute('preserveAspectRatio', 'none');
    const positions = new Map();
    this.ui.map.append(paths);
    for (const [kind, title, nodes, empty] of [
      ['tags', LENSES[lens].label, graph.tags, LENSES[lens].empty],
      ['records', 'Memories', graph.records, ''],
      ['turns', 'Turns', graph.turns, 'No linked turns on this page'],
    ]) {
      const lane = this.element('div', `memory-map-lane memory-map-lane--${kind}`);
      lane.append(this.element('h3', '', title));
      if (!nodes.length) lane.append(this.element('p', 'memory-map-lane-empty subtext', empty));
      nodes.forEach((node, index) => {
        const y = 48 + (index + 0.5) / nodes.length * 904;
        const button = this.nodeButton(node, 'memory-map-node');
        button.dataset.kind = node.memory?.kind || kind;
        if (kind === 'tags' && lens === 'reaction') button.dataset.reaction = node.key;
        button.style.top = `${y / 10}%`;
        if (node.memory) button.append(this.element('span', 'memory-node-type', memoryLabel(node.memory.kind)));
        lane.append(button);
        positions.set(node.id, y);
      });
      this.ui.map.append(lane);
    }
    for (const edge of graph.edges) {
      const isTag = edge.kind === 'tag';
      const x1 = isTag ? 240 : 650;
      const x2 = isTag ? 340 : 760;
      const offset = edge.kind === 'recall' ? 8 : 0;
      const y1 = positions.get(isTag ? edge.to : edge.from) + offset;
      const y2 = positions.get(isTag ? edge.from : edge.to) + offset;
      const path = this.document.createElementNS(SVG, 'path');
      path.setAttribute('d', `M ${x1},${y1} C ${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}`);
      path.setAttribute('data-edge', edge.kind);
      paths.append(path);
      this.paths.push({ ...edge, path });
    }
  }

  showSelection() {
    const selected = this.selected;
    const linked = new Set();
    for (const edge of this.paths) {
      const active = edge.from === selected?.id || edge.to === selected?.id;
      edge.path.setAttribute('data-highlight', selected ? (active ? 'on' : 'off') : 'idle');
      if (active) linked.add(edge.from).add(edge.to);
    }
    for (const [id, button] of this.nodeButtons) {
      button.setAttribute('aria-pressed', String(id === selected?.id));
      button.dataset.dim = String(Boolean(selected && this.view === 'map' && id !== selected.id && !linked.has(id)));
    }
    const inspector = this.ui.inspector;
    inspector.innerHTML = '';
    if (!selected) {
      inspector.append(this.element('h3', '', 'Inspect the map'), this.element('p', 'subtext',
        'Select a memory, tag, or turn to see what connects to it.'));
      return;
    }
    if (selected.memory) {
      this.renderMemory(inspector, selected.memory, this.recallWindow);
      return;
    }

    const title = selected.label || `Turn #${selected.turn.number}`;
    const memories = this.items.filter(memory => this.connectionsFor(memory).some(link => link.id === selected.id));
    inspector.append(this.element('h3', '', title));
    if (selected.turn) inspector.append(this.button('Open turn details', () => this.openTurn(selected.turn.id)));
    inspector.append(this.element('p', 'subtext', `${memories.length} connected ${memories.length === 1 ? 'memory' : 'memories'}`));
    if (this.focus?.id !== selected.id) {
      inspector.append(this.button('Focus these connections', () => {
        this.focus = selected;
        this.page = 0;
        this.draw();
        this.nodeButtons.get(selected.id)?.focus();
      }));
    }
    for (const memory of memories.slice(0, PAGE_SIZE)) {
      const reasons = this.connectionsFor(memory).filter(link => link.id === selected.id)
        .map(link => ({ tag: '', source: 'Source', recall: 'Recalled' })[link.kind]).filter(Boolean);
      const button = this.button(memoryTitle(memory), () => {
        let index = this.focusedItems().indexOf(memory);
        if (index < 0) {
          this.focus = null;
          index = this.items.indexOf(memory);
        }
        this.page = Math.floor(index / PAGE_SIZE);
        this.selected = { id: `memory:${memory.id}` };
        this.draw();
        this.nodeButtons.get(this.selected?.id)?.focus();
      }, 'memory-inspector-link');
      if (reasons.length) button.append(this.element('span', 'subtext', reasons.join(' · ')));
      inspector.append(button);
    }
  }
}
