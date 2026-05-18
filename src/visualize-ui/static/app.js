/**
 * DevMirror System Mirror — UI client.
 * Loads /api/mirror, renders module cards (left), system flow graph (centre),
 * and insight panel (right). Vanilla JS — no framework required.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const state = {
  mirror: null,
  selectedModuleId: null,
};

const $ = (id) => document.getElementById(id);

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/* ---------- Bootstrapping ---------- */

const init = async () => {
  try {
    const res = await fetch('/api/mirror', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }
    state.mirror = await res.json();
  } catch (err) {
    $('module-list').innerHTML = `<div class="empty">Failed to load system mirror: ${escapeHtml(err.message)}</div>`;
    return;
  }

  renderHeader();
  renderModules();
  renderGraph();
  renderInsightDefault();
};

/* ---------- Header ---------- */

const renderHeader = () => {
  const { project } = state.mirror;
  const stack = project.detectedStack
    .map((s) => `<span class="chip">${escapeHtml(s)}</span>`)
    .join('');
  $('project-subtitle').innerHTML =
    `<strong>${escapeHtml(project.name)}</strong> · ${project.fileCount} files · ` +
    `generated ${formatDate(project.generatedAt)}` +
    (stack ? `<div class="stack">${stack}</div>` : '');
};

const formatDate = (iso) => {
  try {
    const d = new Date(iso);
    return d.toLocaleString();
  } catch {
    return iso;
  }
};

/* ---------- Modules (left pane) ---------- */

const renderModules = () => {
  const list = $('module-list');
  const modules = state.mirror.modules;
  $('module-count').textContent = `${modules.length} module${modules.length === 1 ? '' : 's'}`;

  if (modules.length === 0) {
    list.innerHTML = '<div class="empty">No modules detected.</div>';
    return;
  }

  list.innerHTML = modules
    .map((mod) => {
      const reasonStr = mod.reasons.length > 0
        ? mod.reasons[0]
        : `${mod.fileCount} file${mod.fileCount === 1 ? '' : 's'} · ${mod.totalLines} lines`;
      return `
        <div class="module-card ${mod.status}" data-module-id="${escapeHtml(mod.id)}">
          <div class="row">
            <div>
              <div class="name">${escapeHtml(mod.name)}</div>
              <div class="meta">${escapeHtml(reasonStr)}</div>
            </div>
            <div class="status-dot" title="${escapeHtml(mod.status)}"></div>
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.module-card').forEach((el) => {
    el.addEventListener('click', () => selectModule(el.dataset.moduleId));
  });
};

/* ---------- Graph (centre pane) ---------- */

const renderGraph = () => {
  const container = $('graph');
  container.innerHTML = '';
  const modules = state.mirror.modules;
  const edges = state.mirror.edges;

  if (modules.length === 0) {
    container.innerHTML = '<div class="empty">No graph to render.</div>';
    return;
  }

  const width = container.clientWidth || 800;
  const height = container.clientHeight || 600;

  const positions = layoutCircular(modules, width, height);

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  // Defs for arrowhead
  const defs = document.createElementNS(SVG_NS, 'defs');
  defs.innerHTML = `
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="currentColor"></path>
    </marker>
  `;
  svg.appendChild(defs);

  const edgeGroup = document.createElementNS(SVG_NS, 'g');
  edgeGroup.setAttribute('stroke', 'currentColor');
  for (const edge of edges) {
    const src = positions.get(edge.source);
    const dst = positions.get(edge.target);
    if (!src || !dst) continue;
    const path = document.createElementNS(SVG_NS, 'path');
    const d = `M ${src.cx} ${src.cy} C ${(src.cx + dst.cx) / 2} ${src.cy}, ${(src.cx + dst.cx) / 2} ${dst.cy}, ${dst.cx} ${dst.cy}`;
    path.setAttribute('d', d);
    path.setAttribute('class', 'gedge');
    path.setAttribute('marker-end', 'url(#arrow)');
    path.dataset.source = edge.source;
    path.dataset.target = edge.target;
    edgeGroup.appendChild(path);
  }
  svg.appendChild(edgeGroup);

  const nodeGroup = document.createElementNS(SVG_NS, 'g');
  for (const mod of modules) {
    const pos = positions.get(`mod:${mod.id}`);
    if (!pos) continue;
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'gnode');
    g.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
    g.dataset.moduleId = mod.id;

    const fill = statusFill(mod.status);
    const stroke = statusStroke(mod.status);

    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('width', String(pos.w));
    rect.setAttribute('height', String(pos.h));
    rect.setAttribute('fill', fill);
    rect.setAttribute('stroke', stroke);
    if (mod.status === 'warning') {
      rect.setAttribute('stroke-dasharray', '4 3');
    }
    g.appendChild(rect);

    const label = document.createElementNS(SVG_NS, 'text');
    label.setAttribute('x', String(pos.w / 2));
    label.setAttribute('y', String(pos.h / 2 - 2));
    label.setAttribute('text-anchor', 'middle');
    label.textContent = mod.name;
    g.appendChild(label);

    const meta = document.createElementNS(SVG_NS, 'text');
    meta.setAttribute('class', 'meta');
    meta.setAttribute('x', String(pos.w / 2));
    meta.setAttribute('y', String(pos.h / 2 + 14));
    meta.setAttribute('text-anchor', 'middle');
    meta.textContent = `${mod.fileCount} files`;
    g.appendChild(meta);

    g.addEventListener('click', () => selectModule(mod.id));
    nodeGroup.appendChild(g);
  }
  svg.appendChild(nodeGroup);

  container.appendChild(svg);
};

const statusFill = (status) => {
  const styles = getComputedStyle(document.documentElement);
  if (status === 'critical') return styles.getPropertyValue('--critical').trim() || '#fee2e2';
  if (status === 'warning')  return styles.getPropertyValue('--warning').trim()  || '#fef3c7';
  return styles.getPropertyValue('--healthy').trim() || '#ffffff';
};
const statusStroke = (status) => {
  const styles = getComputedStyle(document.documentElement);
  if (status === 'critical') return styles.getPropertyValue('--critical-border').trim() || '#dc2626';
  if (status === 'warning')  return styles.getPropertyValue('--warning-border').trim()  || '#f59e0b';
  return styles.getPropertyValue('--healthy-border').trim() || '#d1d5db';
};

/**
 * Lay nodes out on a circle. Simple, deterministic, never overlaps as long
 * as the count fits the perimeter. For a v1 visualization this is plenty —
 * a force-directed layout can come later if it earns its keep.
 */
const layoutCircular = (modules, width, height) => {
  const positions = new Map();
  const cx = width / 2;
  const cy = height / 2;
  const nodeW = 130;
  const nodeH = 56;
  const radius = Math.max(120, Math.min(width, height) / 2 - 80);

  if (modules.length === 1) {
    const x = cx - nodeW / 2;
    const y = cy - nodeH / 2;
    positions.set(`mod:${modules[0].id}`, { x, y, w: nodeW, h: nodeH, cx: x + nodeW / 2, cy: y + nodeH / 2 });
    return positions;
  }

  modules.forEach((mod, idx) => {
    const angle = (idx / modules.length) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * radius - nodeW / 2;
    const y = cy + Math.sin(angle) * radius - nodeH / 2;
    positions.set(`mod:${mod.id}`, { x, y, w: nodeW, h: nodeH, cx: x + nodeW / 2, cy: y + nodeH / 2 });
  });

  return positions;
};

const highlightEdgesFor = (moduleId) => {
  const svg = $('graph').querySelector('svg');
  if (!svg) return;
  svg.querySelectorAll('.gedge').forEach((p) => {
    const isMatch = !moduleId
      ? false
      : p.dataset.source === `mod:${moduleId}` || p.dataset.target === `mod:${moduleId}`;
    p.classList.toggle('highlight', isMatch);
  });
  svg.querySelectorAll('.gnode').forEach((g) => {
    g.classList.toggle('selected', g.dataset.moduleId === moduleId);
  });
};

/* ---------- Selection + Insight ---------- */

const selectModule = (moduleId) => {
  state.selectedModuleId = moduleId;
  document.querySelectorAll('.module-card').forEach((el) => {
    el.classList.toggle('selected', el.dataset.moduleId === moduleId);
  });
  highlightEdgesFor(moduleId);
  renderInsightForModule(moduleId);
};

const renderInsightDefault = () => {
  const { mirror } = state;
  const summary = `
    <div class="section">
      <h3>System overview</h3>
      <p class="lead">${escapeHtml(mirror.project.name)} contains ${mirror.modules.length} module${mirror.modules.length === 1 ? '' : 's'} across ${mirror.project.fileCount} source files.</p>
      <div class="stat-row">
        <span><strong>${countByStatus(mirror.modules, 'critical')}</strong> critical</span>
        <span><strong>${countByStatus(mirror.modules, 'warning')}</strong> warning</span>
        <span><strong>${countByStatus(mirror.modules, 'healthy')}</strong> healthy</span>
      </div>
    </div>
  `;

  const dupes = renderDuplicates(mirror.duplicates.slice(0, 3));
  const couplings = renderCouplings(mirror.couplings.slice(0, 3));
  const refactors = renderRefactors(mirror.refactors);

  $('insight').innerHTML = summary + dupes + couplings + refactors || summary;
};

const countByStatus = (modules, status) => modules.filter((m) => m.status === status).length;

const renderInsightForModule = (moduleId) => {
  const { mirror } = state;
  const mod = mirror.modules.find((m) => m.id === moduleId);
  if (!mod) {
    renderInsightDefault();
    return;
  }

  const related = mirror.duplicates.filter((d) => d.files.some((f) => mod.files.includes(f)));
  const couplings = mirror.couplings.filter((c) => c.fromModule === moduleId || c.toModule === moduleId);
  const risks = mirror.risks.filter((r) => r.moduleId === moduleId);
  const outboundThreads = sortThreadsForModule(
    mirror.threads.filter((thread) => thread.sourceModuleId === moduleId && thread.targetModuleId !== moduleId),
    moduleId,
    'outbound',
  );
  const inboundThreads = sortThreadsForModule(
    mirror.threads.filter((thread) => thread.targetModuleId === moduleId && thread.sourceModuleId !== moduleId),
    moduleId,
    'inbound',
  );
  const filesShown = mod.files.slice(0, 12);

  const summary = `
    <div class="section">
      <h3>Module</h3>
      <p class="lead">${escapeHtml(mod.name)}</p>
      <p class="muted" style="font-size:12px; margin-top:2px;">${escapeHtml(mod.description)}</p>
      <div class="stat-row">
        <span><strong>${mod.fileCount}</strong> files</span>
        <span><strong>${mod.totalLines}</strong> lines</span>
        <span>status: <strong>${escapeHtml(mod.status)}</strong></span>
      </div>
      ${mod.reasons.length > 0 ? `
        <ul class="reason-list" style="margin-top:8px;">
          ${mod.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
        </ul>` : ''}
    </div>
  `;

  const filesSection = `
    <div class="section">
      <h3>Files</h3>
      <ul class="file-list">
        ${filesShown.map((f) => `<li title="${escapeHtml(f)}">${escapeHtml(f)}</li>`).join('')}
        ${mod.files.length > filesShown.length ? `<li class="muted">+${mod.files.length - filesShown.length} more</li>` : ''}
      </ul>
    </div>
  `;

  const dupSection = related.length > 0
    ? `<div class="section"><h3>Duplicate logic detected</h3>${renderDuplicateCards(related)}</div>`
    : '';
  const threadSection = outboundThreads.length > 0 || inboundThreads.length > 0
    ? `
      <div class="section">
        <h3>Import threads</h3>
        ${renderThreadSection('Imports from other modules', outboundThreads, 'outbound')}
        ${renderThreadSection('Imported by other modules', inboundThreads, 'inbound')}
      </div>
    `
    : '';
  const couplingSection = couplings.length > 0
    ? `<div class="section"><h3>Coupling</h3>${renderCouplingCards(couplings)}</div>`
    : '';
  const riskSection = risks.length > 0
    ? `<div class="section"><h3>Risks &amp; agent caution</h3>${renderRiskCards(risks)}</div>`
    : '';

  $('insight').innerHTML = summary + filesSection + dupSection + threadSection + couplingSection + riskSection;
};

const renderDuplicates = (dupes) => {
  if (dupes.length === 0) return '';
  return `
    <div class="section">
      <h3>Top duplicates</h3>
      ${renderDuplicateCards(dupes)}
    </div>
  `;
};

const renderDuplicateCards = (dupes) =>
  dupes
    .map(
      (d) => `
        <div class="insight-card warning">
          <div class="title">
            <span>${escapeHtml(d.signature)}</span>
            <span class="badge warning">${escapeHtml(d.kind.replace('_', ' '))}</span>
          </div>
          <div class="body">${escapeHtml(d.explanation)}</div>
          <div class="body"><strong>Evidence:</strong> ${escapeHtml(d.basis)} · ${Math.round(d.confidence * 100)}% confidence</div>
          <div class="examples">
            ${d.files.slice(0, 4).map((f) => `<div>${escapeHtml(f)}</div>`).join('')}
            ${d.files.length > 4 ? `<div class="muted">+${d.files.length - 4} more</div>` : ''}
          </div>
          <div class="suggestion">${escapeHtml(d.suggestion)}</div>
        </div>
      `,
    )
    .join('');

const renderCouplings = (couplings) => {
  if (couplings.length === 0) return '';
  return `
    <div class="section">
      <h3>Top coupling alerts</h3>
      ${renderCouplingCards(couplings)}
    </div>
  `;
};

const renderCouplingCards = (couplings) =>
  couplings
    .map((c) => {
      const fromName = state.mirror.modules.find((m) => m.id === c.fromModule)?.name || c.fromModule;
      const toName = state.mirror.modules.find((m) => m.id === c.toModule)?.name || c.toModule;
      return `
        <div class="insight-card warning">
          <div class="title">
            <span>${escapeHtml(fromName)} → ${escapeHtml(toName)}</span>
            <span class="badge warning">${c.importCount} imports</span>
          </div>
          <div class="body">${escapeHtml(c.explanation)}</div>
          ${c.examples.length > 0 ? `<div class="examples">${c.examples.slice(0, 3).map((e) => `<div>${escapeHtml(e)}</div>`).join('')}</div>` : ''}
          <div class="suggestion">${escapeHtml(c.suggestion)}</div>
        </div>
      `;
    })
    .join('');

const sortThreadsForModule = (threads, moduleId, direction) => {
  const stats = new Map();
  for (const thread of threads) {
    const counterpartModuleId = direction === 'outbound' ? thread.targetModuleId : thread.sourceModuleId;
    const counterpartFile = direction === 'outbound' ? thread.targetFile : thread.sourceFile;
    const entry = stats.get(counterpartModuleId) || { count: 0, files: new Set() };
    entry.count += 1;
    entry.files.add(counterpartFile);
    stats.set(counterpartModuleId, entry);
  }

  return [...threads].sort((a, b) => {
    const aCounterpart = direction === 'outbound' ? a.targetModuleId : a.sourceModuleId;
    const bCounterpart = direction === 'outbound' ? b.targetModuleId : b.sourceModuleId;
    const aStats = stats.get(aCounterpart);
    const bStats = stats.get(bCounterpart);
    const countDiff = (bStats?.count || 0) - (aStats?.count || 0);
    if (countDiff !== 0) return countDiff;
    const distinctDiff = (bStats?.files.size || 0) - (aStats?.files.size || 0);
    if (distinctDiff !== 0) return distinctDiff;
    const aLabel = direction === 'outbound' ? `${a.sourceFile} -> ${a.targetFile}` : `${a.sourceFile} -> ${a.targetFile}`;
    const bLabel = direction === 'outbound' ? `${b.sourceFile} -> ${b.targetFile}` : `${b.sourceFile} -> ${b.targetFile}`;
    return aLabel.localeCompare(bLabel);
  });
};

const renderThreadSection = (title, threads, direction) => {
  if (threads.length === 0) {
    return '';
  }

  return `
    <div class="thread-block">
      <div class="thread-title">${escapeHtml(title)}</div>
      <div class="thread-list">
        ${threads
          .map((thread) => {
            const counterpartModuleId = direction === 'outbound' ? thread.targetModuleId : thread.sourceModuleId;
            const counterpartName = state.mirror.modules.find((mod) => mod.id === counterpartModuleId)?.name || counterpartModuleId;
            return `
              <div class="thread-row">
                <div class="thread-path">${escapeHtml(thread.sourceFile)} <span class="arrow">→</span> ${escapeHtml(thread.targetFile)}</div>
                <div class="thread-meta">${escapeHtml(counterpartName)} · ${escapeHtml(thread.via)}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
};

const renderRiskCards = (risks) =>
  risks
    .map(
      (r) => `
        <div class="insight-card ${escapeHtml(r.severity)}">
          <div class="title">
            <span>${escapeHtml(r.file)}</span>
            <span class="badge ${escapeHtml(r.severity)}">${escapeHtml(r.kind.replace('_', ' '))}</span>
          </div>
          <div class="body"><strong>What:</strong> ${escapeHtml(r.explanation)}</div>
          <div class="body"><strong>Impact:</strong> ${escapeHtml(r.impact)}</div>
          <div class="suggestion"><strong>Agent caution:</strong> ${escapeHtml(r.caution)}</div>
        </div>
      `,
    )
    .join('');

const renderRefactors = (refactors) => {
  if (!refactors || refactors.length === 0) return '';
  return `
    <div class="section">
      <h3>Refactor suggestions</h3>
      ${refactors
        .map(
          (r) => `
            <div class="insight-card">
              <div class="title">
                <span>${escapeHtml(r.title)}</span>
                <span class="badge">${escapeHtml(r.effort)} effort</span>
              </div>
              <div class="body">${escapeHtml(r.detail)}</div>
              ${r.files.length > 0 ? `<div class="examples">${r.files.slice(0, 3).map((f) => `<div>${escapeHtml(f)}</div>`).join('')}</div>` : ''}
            </div>
          `,
        )
        .join('')}
    </div>
  `;
};

window.addEventListener('resize', () => {
  if (state.mirror) {
    renderGraph();
    if (state.selectedModuleId) {
      highlightEdgesFor(state.selectedModuleId);
    }
  }
});

init();
