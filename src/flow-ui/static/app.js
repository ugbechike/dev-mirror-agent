/**
 * DevMirror Flow Map — UI client.
 * Loads /api/flow, renders flow cards (left), step canvas (center),
 * and details panel (right). Vanilla JS — no framework required.
 */

const state = {
  mirror: null,
  selectedFlowId: null,
  selectedNodeId: null,
  filter: 'all',
};

const $ = (id) => document.getElementById(id);

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const init = async () => {
  try {
    const res = await fetch('/api/flow', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Server returned ${res.status}`);
    state.mirror = await res.json();
  } catch (err) {
    $('flow-list').innerHTML = `<div class="empty">Failed to load flow map: ${escapeHtml(err.message)}</div>`;
    return;
  }

  renderHeader();
  bindFilters();
  renderFlowList();
  renderCanvasDefault();
  renderDetailsDefault();
};

/* ---------- Header ---------- */

const renderHeader = () => {
  const { project } = state.mirror;
  const stack = (project.detectedStack || [])
    .map((s) => `<span class="chip">${escapeHtml(s)}</span>`)
    .join('');
  $('project-subtitle').innerHTML =
    `<strong>${escapeHtml(project.name)}</strong> · ` +
    `${state.mirror.flows.length} flow${state.mirror.flows.length === 1 ? '' : 's'} · ` +
    `generated ${formatDate(project.generatedAt)}` +
    (stack ? `<div class="stack">${stack}</div>` : '');
};

const formatDate = (iso) => {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
};

/* ---------- Filters ---------- */

const bindFilters = () => {
  document.querySelectorAll('.filter-button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      document.querySelectorAll('.filter-button').forEach((b) => b.classList.toggle('active', b === btn));
      renderFlowList();
    });
  });
};

/* ---------- Flow list ---------- */

const renderFlowList = () => {
  const list = $('flow-list');
  const flows = state.mirror.flows.filter((f) => state.filter === 'all' || f.type === state.filter);
  $('flow-count').textContent = `${flows.length} of ${state.mirror.flows.length}`;

  if (flows.length === 0) {
    list.innerHTML = '<div class="empty">No flows in this category.</div>';
    return;
  }

  list.innerHTML = flows.map((flow) => {
    const warnCount = (state.mirror.warnings || []).filter((w) => w.flowId === flow.id).length;
    const warnBadge = warnCount > 0 ? `<span class="badge warn">${warnCount} warning${warnCount === 1 ? '' : 's'}</span>` : '';
    const typeLabel = flow.type === 'user-interaction' ? 'user' : flow.type === 'system-service' ? 'service' : flow.type;
    const isSelected = state.selectedFlowId === flow.id;
    return `
      <div class="flow-card confidence-${escapeHtml(flow.confidence)} ${isSelected ? 'selected' : ''}" data-flow-id="${escapeHtml(flow.id)}">
        <div class="row">
          <div style="flex:1; min-width:0;">
            <div class="name">${escapeHtml(flow.name)}</div>
            <div class="meta">
              <span class="badge type-${escapeHtml(flow.type)}">${escapeHtml(typeLabel)}</span>
              <span>${flow.stepNodeIds.length} step${flow.stepNodeIds.length === 1 ? '' : 's'}</span>
              <span>${escapeHtml(flow.confidence)}</span>
              ${warnBadge}
            </div>
          </div>
          <div class="confidence-dot" title="${escapeHtml(flow.confidence)} confidence"></div>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.flow-card').forEach((el) => {
    el.addEventListener('click', () => selectFlow(el.dataset.flowId));
  });
};

/* ---------- Canvas ---------- */

const nodesForFlow = (flowId) => (state.mirror.sharedNodes || []).filter((n) => n.flowId === flowId);

const renderCanvasDefault = () => {
  $('canvas-title').textContent = 'Flow Canvas';
  $('canvas-hint').textContent = 'Click a flow to see its steps';
  $('canvas').innerHTML = `
    <div class="empty" style="padding:40px;">
      <p>Pick a flow from the left to see its step-by-step canvas.</p>
    </div>
  `;
};

const renderCanvas = (flow) => {
  const nodes = nodesForFlow(flow.id);
  $('canvas-title').textContent = flow.name;
  $('canvas-hint').textContent = `${nodes.length} step${nodes.length === 1 ? '' : 's'} · confidence: ${flow.confidence}`;

  if (nodes.length === 0) {
    $('canvas').innerHTML = `<div class="empty" style="padding:40px;"><p>No steps reconstructed for this flow.</p></div>`;
    return;
  }

  const html = nodes.map((node, idx) => {
    const sel = state.selectedNodeId === node.id ? 'selected' : '';
    const apiPart = node.apiSignals.length > 0
      ? `<div class="step-meta">${node.apiSignals.slice(0, 2).map((s) => `<code>${escapeHtml(s)}</code>`).join('')}${node.apiSignals.length > 2 ? `<span>+${node.apiSignals.length - 2} more</span>` : ''}</div>`
      : '';
    const filePart = node.relatedFiles.length > 0
      ? `<div class="step-meta"><span>${escapeHtml(node.relatedFiles[0])}</span>${node.relatedFiles.length > 1 ? `<span>+${node.relatedFiles.length - 1}</span>` : ''}</div>`
      : '';
    return `
      <div class="step confidence-${escapeHtml(node.confidence)} ${sel}" data-node-id="${escapeHtml(node.id)}">
        <div class="step-row">
          <span class="step-kind kind-${escapeHtml(node.type)}">${escapeHtml(node.type.replace('-', ' '))}</span>
          <span class="step-label">${escapeHtml(node.label)}</span>
        </div>
        <div class="step-summary">${escapeHtml(node.plainEnglishSummary)}</div>
        ${apiPart}
        ${filePart}
      </div>
      ${idx < nodes.length - 1 ? '<div class="step-arrow"></div>' : ''}
    `;
  }).join('');

  $('canvas').innerHTML = `<div class="steps">${html}</div>`;

  $('canvas').querySelectorAll('.step').forEach((el) => {
    el.addEventListener('click', () => selectNode(el.dataset.nodeId));
  });
};

/* ---------- Selection ---------- */

const selectFlow = (flowId) => {
  state.selectedFlowId = flowId;
  state.selectedNodeId = null;
  document.querySelectorAll('.flow-card').forEach((el) => {
    el.classList.toggle('selected', el.dataset.flowId === flowId);
  });
  const flow = state.mirror.flows.find((f) => f.id === flowId);
  if (!flow) return;
  renderCanvas(flow);
  renderFlowDetails(flow);
};

const selectNode = (nodeId) => {
  state.selectedNodeId = nodeId;
  document.querySelectorAll('.step').forEach((el) => {
    el.classList.toggle('selected', el.dataset.nodeId === nodeId);
  });
  const node = (state.mirror.sharedNodes || []).find((n) => n.id === nodeId);
  if (node) {
    renderNodeDetails(node);
  }
};

/* ---------- Details ---------- */

const renderDetailsDefault = () => {
  const m = state.mirror;
  const counts = {
    lifecycle: m.flows.filter((f) => f.type === 'lifecycle').length,
    user: m.flows.filter((f) => f.type === 'user-interaction').length,
    service: m.flows.filter((f) => f.type === 'system-service').length,
  };
  const warnCounts = {
    critical: m.warnings.filter((w) => w.severity === 'critical').length,
    warning: m.warnings.filter((w) => w.severity === 'warning').length,
    info: m.warnings.filter((w) => w.severity === 'info').length,
  };
  $('details').innerHTML = `
    <div class="section">
      <h3>Overview</h3>
      <p class="lead">${escapeHtml(m.project.name)}</p>
      <p class="summary">Reconstructed ${m.flows.length} application flow${m.flows.length === 1 ? '' : 's'} from static signals.</p>
      <div class="stat-row">
        <span><strong>${counts.user}</strong> user</span>
        <span><strong>${counts.lifecycle}</strong> lifecycle</span>
        <span><strong>${counts.service}</strong> service</span>
      </div>
      <div class="stat-row">
        <span><strong>${warnCounts.critical}</strong> critical</span>
        <span><strong>${warnCounts.warning}</strong> warning</span>
        <span><strong>${warnCounts.info}</strong> info</span>
      </div>
    </div>
    ${renderTopWarnings(m.warnings.slice(0, 4))}
  `;
};

const renderTopWarnings = (warnings) => {
  if (!warnings || warnings.length === 0) return '';
  return `
    <div class="section">
      <h3>Top warnings</h3>
      ${warnings.map(renderWarning).join('')}
    </div>
  `;
};

const renderWarning = (w) => `
  <div class="warning-card ${escapeHtml(w.severity)}">
    <div class="title">
      <span>${escapeHtml(w.title)}</span>
      <span class="badge ${escapeHtml(w.severity)}">${escapeHtml(w.severity)}</span>
    </div>
    <div class="body">${escapeHtml(w.explanation)}</div>
    ${w.agentCaution ? `<div class="caution"><strong>Agent caution:</strong> ${escapeHtml(w.agentCaution)}</div>` : ''}
  </div>
`;

const renderFlowDetails = (flow) => {
  const m = state.mirror;
  const nodes = nodesForFlow(flow.id);
  const allApis = Array.from(new Set(nodes.flatMap((n) => n.apiSignals)));
  const allModules = Array.from(new Set(nodes.flatMap((n) => n.relatedModules)));
  const allFiles = Array.from(new Set(flow.relatedFiles));
  const downstream = (flow.downstreamFlowIds || []).map((id) => m.flows.find((f) => f.id === id)).filter(Boolean);
  const warnings = m.warnings.filter((w) => w.flowId === flow.id);

  $('details').innerHTML = `
    <div class="section">
      <h3>Flow</h3>
      <p class="lead">${escapeHtml(flow.name)}</p>
      <p class="summary">${escapeHtml(flow.plainEnglishSummary)}</p>
      <div class="stat-row">
        <span><strong>${flow.stepNodeIds.length}</strong> steps</span>
        <span>type: <strong>${escapeHtml(flow.type)}</strong></span>
        <span>confidence: <strong>${escapeHtml(flow.confidence)}</strong></span>
      </div>
    </div>

    ${allApis.length > 0 ? `
      <div class="section">
        <h3>APIs involved</h3>
        <ul class="api-list">${allApis.slice(0, 12).map((a) => `<li>${escapeHtml(a)}</li>`).join('')}${allApis.length > 12 ? `<li>+${allApis.length - 12} more</li>` : ''}</ul>
      </div>
    ` : ''}

    ${allModules.length > 0 ? `
      <div class="section">
        <h3>Modules involved</h3>
        <div>${allModules.map((m) => `<span class="badge type-user-interaction" style="font-size:11px;padding:2px 8px;">${escapeHtml(m)}</span>`).join(' ')}</div>
      </div>
    ` : ''}

    ${allFiles.length > 0 ? `
      <div class="section">
        <h3>Related files</h3>
        <ul class="file-list">${allFiles.slice(0, 12).map((f) => `<li title="${escapeHtml(f)}">${escapeHtml(f)}</li>`).join('')}${allFiles.length > 12 ? `<li>+${allFiles.length - 12} more</li>` : ''}</ul>
      </div>
    ` : ''}

    ${downstream.length > 0 ? `
      <div class="section">
        <h3>Possible next flows</h3>
        <ul class="downstream-list">${downstream.map((f) => `<li data-flow-id="${escapeHtml(f.id)}"><span>${escapeHtml(f.name)}</span><span class="muted">${escapeHtml(f.type)}</span></li>`).join('')}</ul>
      </div>
    ` : ''}

    ${warnings.length > 0 ? `
      <div class="section">
        <h3>Warnings &amp; agent caution</h3>
        ${warnings.map(renderWarning).join('')}
      </div>
    ` : ''}

    ${flow.agentCautions && flow.agentCautions.length > 0 ? `
      <div class="section">
        <h3>Agent cautions</h3>
        <ul class="reason-list">${flow.agentCautions.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
      </div>
    ` : ''}
  `;

  $('details').querySelectorAll('.downstream-list li').forEach((el) => {
    el.addEventListener('click', () => selectFlow(el.dataset.flowId));
  });
};

const renderNodeDetails = (node) => {
  const flow = state.mirror.flows.find((f) => f.id === node.flowId);
  const apis = node.apiSignals;
  const files = node.relatedFiles;
  const modules = node.relatedModules;
  $('details').innerHTML = `
    <div class="section">
      <h3>Step</h3>
      <p class="lead">${escapeHtml(node.label)}</p>
      <p class="summary">${escapeHtml(node.plainEnglishSummary)}</p>
      <div class="stat-row">
        <span>type: <strong>${escapeHtml(node.type)}</strong></span>
        <span>confidence: <strong>${escapeHtml(node.confidence)}</strong></span>
        ${flow ? `<span>in: <strong>${escapeHtml(flow.name)}</strong></span>` : ''}
      </div>
    </div>
    ${apis.length > 0 ? `
      <div class="section">
        <h3>APIs involved</h3>
        <ul class="api-list">${apis.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
      </div>
    ` : ''}
    ${modules.length > 0 ? `
      <div class="section">
        <h3>Modules</h3>
        <div>${modules.map((m) => `<span class="badge type-user-interaction" style="font-size:11px;padding:2px 8px;">${escapeHtml(m)}</span>`).join(' ')}</div>
      </div>
    ` : ''}
    ${files.length > 0 ? `
      <div class="section">
        <h3>Related files</h3>
        <ul class="file-list">${files.map((f) => `<li title="${escapeHtml(f)}">${escapeHtml(f)}</li>`).join('')}</ul>
      </div>
    ` : ''}
  `;
};

init();
