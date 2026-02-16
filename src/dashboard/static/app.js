/**
 * DevMirror Dashboard Client Application
 * Handles data fetching, rendering, filtering, and user interactions
 */

// State
let currentRepo = null;
let currentDateRange = '12w';
let allSummaries = [];
let filteredSummaries = [];
let searchTerm = '';

// DOM elements
const repoSelect = document.getElementById('repo-select');
const dateRangeSelect = document.getElementById('date-range');
const searchInput = document.getElementById('search');
const statsDiv = document.getElementById('stats');
const loadingDiv = document.getElementById('loading');
const errorDiv = document.getElementById('error');
const noDataDiv = document.getElementById('no-data');
const weeklyListDiv = document.getElementById('weekly-list');
const dailyListDiv = document.getElementById('daily-list');
const tabButtons = document.querySelectorAll('.tab-button');
const weeklyTab = document.getElementById('weekly-tab');
const dailyTab = document.getElementById('daily-tab');

/**
 * Calculates date range based on selection.
 */
const getDateRange = (range) => {
  const today = new Date();
  const to = formatDate(today);
  let from;

  switch (range) {
    case '4w':
      from = formatDate(new Date(today.getTime() - 28 * 24 * 60 * 60 * 1000));
      break;
    case '12w':
      from = formatDate(new Date(today.getTime() - 84 * 24 * 60 * 60 * 1000));
      break;
    case '6mo':
      from = formatDate(new Date(today.getTime() - 180 * 24 * 60 * 60 * 1000));
      break;
    case '12mo':
      from = formatDate(new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000));
      break;
    case 'all':
      from = '2000-01-01';
      break;
    default:
      from = formatDate(new Date(today.getTime() - 84 * 24 * 60 * 60 * 1000));
  }

  return { from, to };
};

/**
 * Formats date as YYYY-MM-DD.
 */
const formatDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Formats date for display (e.g., "Jan 15, 2024").
 */
const formatDisplayDate = (dateStr) => {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

/**
 * Extracts initiative titles from summary content.
 */
const extractInitiatives = (content) => {
  const lines = content.split('\n');
  const initiatives = [];
  
  for (const line of lines) {
    // Look for lines that start with bold markers or are standalone titles
    if (line.match(/^[A-Z][^.!?]*:/) || line.match(/^#{2,3}\s/)) {
      const cleaned = line.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
      if (cleaned.length > 0 && cleaned.length < 80) {
        initiatives.push(cleaned);
      }
    }
  }
  
  return initiatives.slice(0, 3); // Max 3 initiatives for preview
};

/**
 * Gets preview text from summary content.
 */
const getPreview = (content) => {
  const initiatives = extractInitiatives(content);
  if (initiatives.length > 0) {
    return initiatives.join(' • ');
  }
  
  // Fallback: first non-empty line
  const lines = content.split('\n').filter(l => l.trim().length > 0);
  return lines[0] || 'No content';
};

/**
 * Copies text to clipboard.
 */
const copyToClipboard = async (text, button) => {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied!';
    button.classList.add('copied');
    
    setTimeout(() => {
      button.textContent = 'Copy to Clipboard';
      button.classList.remove('copied');
    }, 2000);
  } catch (error) {
    console.error('Failed to copy:', error);
    button.textContent = 'Failed to copy';
    setTimeout(() => {
      button.textContent = 'Copy to Clipboard';
    }, 2000);
  }
};

/**
 * Fetches repositories from API.
 */
const fetchRepos = async () => {
  const response = await fetch('/api/repos');
  const data = await response.json();
  return data.repos;
};

/**
 * Fetches summaries from API.
 */
const fetchSummaries = async (repoId, from, to) => {
  const response = await fetch(`/api/summaries?repoId=${repoId}&from=${from}&to=${to}`);
  const data = await response.json();
  return data.summaries;
};

/**
 * Initializes repositories dropdown.
 */
const initRepos = async () => {
  try {
    const repos = await fetchRepos();
    
    if (repos.length === 0) {
      repoSelect.innerHTML = '<option value="">No repositories registered</option>';
      showError('No repositories found. Run "devmirror init" to register a repository.');
      return;
    }

    repoSelect.innerHTML = repos.map(repo => 
      `<option value="${repo.id}">${repo.label}</option>`
    ).join('');

    currentRepo = repos[0].id;
    repoSelect.value = currentRepo;

    await loadSummaries();
  } catch (error) {
    console.error('Error loading repos:', error);
    showError('Failed to load repositories. Is the server running?');
  }
};

/**
 * Loads summaries for current repo and date range.
 */
const loadSummaries = async () => {
  if (!currentRepo) return;

  showLoading();

  try {
    const { from, to } = getDateRange(currentDateRange);
    const summaries = await fetchSummaries(currentRepo, from, to);

    allSummaries = summaries;
    applyFilters();
    renderSummaries();
    updateStats();
  } catch (error) {
    console.error('Error loading summaries:', error);
    showError('Failed to load summaries. Please try again.');
  }
};

/**
 * Applies search filter to summaries.
 */
const applyFilters = () => {
  if (!searchTerm) {
    filteredSummaries = allSummaries;
    return;
  }

  const term = searchTerm.toLowerCase();
  filteredSummaries = allSummaries.filter(summary => 
    summary.content.toLowerCase().includes(term) ||
    summary.summary_date.includes(term)
  );
};

/**
 * Updates statistics display.
 */
const updateStats = () => {
  const dailyCount = filteredSummaries.filter(s => s.metadata?.type === 'daily').length;
  const weeklyCount = filteredSummaries.filter(s => s.metadata?.type === 'weekly').length;
  const totalCommits = filteredSummaries.reduce((sum, s) => sum + (s.metadata?.commits?.length || 0), 0);
  const totalFiles = filteredSummaries.reduce((sum, s) => sum + (s.metadata?.totals?.files || 0), 0);

  statsDiv.innerHTML = `
    <strong>${filteredSummaries.length}</strong> summaries 
    (${dailyCount} daily, ${weeklyCount} weekly) • 
    <strong>${totalCommits}</strong> commits • 
    <strong>${totalFiles}</strong> files changed
  `;
};

/**
 * Renders summaries based on active tab.
 */
const renderSummaries = () => {
  hideLoading();
  hideError();

  if (filteredSummaries.length === 0) {
    showNoData();
    return;
  }

  hideNoData();

  const activeTab = document.querySelector('.tab-button.active').dataset.tab;
  if (activeTab === 'weekly') {
    renderWeeklySummaries();
  } else {
    renderDailySummaries();
  }
};

/**
 * Renders weekly summaries list.
 */
const renderWeeklySummaries = () => {
  const weeklySummaries = filteredSummaries
    .filter(s => s.metadata?.type === 'weekly')
    .sort((a, b) => b.summary_date.localeCompare(a.summary_date));

  if (weeklySummaries.length === 0) {
    weeklyListDiv.innerHTML = '<div class="no-data"><p>No weekly summaries generated</p></div>';
    return;
  }

  weeklyListDiv.innerHTML = weeklySummaries.map(summary => {
    const metadata = summary.metadata || {};
    const commits = metadata.commits?.length || 0;
    const files = metadata.totals?.files || 0;
    const preview = getPreview(summary.content);

    return `
      <div class="weekly-item" data-id="${summary.id}">
        <div class="weekly-header">
          <div class="weekly-date">${formatDisplayDate(summary.summary_date)}</div>
          <div class="weekly-evidence">${commits} commits • ${files} files</div>
        </div>
        <div class="weekly-preview">${preview}</div>
        <div class="weekly-content">
          <div class="summary-text">${escapeHtml(summary.content)}</div>
          <button class="copy-button" data-content="${escapeHtml(summary.content)}">Copy to Clipboard</button>
        </div>
      </div>
    `;
  }).join('');

  // Add click handlers
  weeklyListDiv.querySelectorAll('.weekly-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (!e.target.classList.contains('copy-button')) {
        item.classList.toggle('expanded');
      }
    });
  });

  weeklyListDiv.querySelectorAll('.copy-button').forEach(button => {
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      const content = button.getAttribute('data-content');
      copyToClipboard(unescapeHtml(content), button);
    });
  });
};

/**
 * Renders daily summaries grouped by week.
 */
const renderDailySummaries = () => {
  const dailySummaries = filteredSummaries
    .filter(s => s.metadata?.type === 'daily')
    .sort((a, b) => b.summary_date.localeCompare(a.summary_date));

  if (dailySummaries.length === 0) {
    dailyListDiv.innerHTML = '<div class="no-data"><p>No daily summaries generated</p></div>';
    return;
  }

  // Group by week
  const weeks = groupByWeek(dailySummaries);

  dailyListDiv.innerHTML = weeks.map(week => {
    const totalCommits = week.days.reduce((sum, s) => sum + (s.metadata?.commits?.length || 0), 0);
    const totalFiles = week.days.reduce((sum, s) => sum + (s.metadata?.totals?.files || 0), 0);

    return `
      <div class="week-group">
        <div class="week-header">
          <div class="week-title">${week.label}</div>
          <div class="week-stats">${week.days.length} days • ${totalCommits} commits • ${totalFiles} files</div>
        </div>
        <div class="week-days">
          ${week.days.map(summary => {
            const metadata = summary.metadata || {};
            const commits = metadata.commits?.length || 0;
            const files = metadata.totals?.files || 0;
            const backfilled = metadata.backfilled ? '<span class="badge">backfilled</span>' : '';
            const preview = getPreview(summary.content);

            return `
              <div class="daily-item" data-id="${summary.id}">
                <div class="daily-header">
                  <div class="daily-date">${formatDisplayDate(summary.summary_date)}${backfilled}</div>
                  <div class="daily-evidence">${commits} commits • ${files} files</div>
                </div>
                <div class="daily-preview">${preview}</div>
                <div class="daily-content">
                  <div class="summary-text">${escapeHtml(summary.content)}</div>
                  <button class="copy-button" data-content="${escapeHtml(summary.content)}">Copy to Clipboard</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  // Add click handlers
  dailyListDiv.querySelectorAll('.week-header').forEach(header => {
    header.addEventListener('click', () => {
      header.parentElement.classList.toggle('expanded');
    });
  });

  dailyListDiv.querySelectorAll('.daily-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (!e.target.classList.contains('copy-button')) {
        item.classList.toggle('expanded');
      }
    });
  });

  dailyListDiv.querySelectorAll('.copy-button').forEach(button => {
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      const content = button.getAttribute('data-content');
      copyToClipboard(unescapeHtml(content), button);
    });
  });
};

/**
 * Groups summaries by week (Monday-Sunday).
 */
const groupByWeek = (summaries) => {
  const weeks = new Map();

  summaries.forEach(summary => {
    const date = new Date(summary.summary_date + 'T00:00:00');
    const weekStart = getWeekStart(date);
    const weekKey = formatDate(weekStart);

    if (!weeks.has(weekKey)) {
      const weekEnd = new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000);
      weeks.set(weekKey, {
        label: `${formatDisplayDate(formatDate(weekStart))} - ${formatDisplayDate(formatDate(weekEnd))}`,
        days: [],
      });
    }

    weeks.get(weekKey).days.push(summary);
  });

  return Array.from(weeks.values());
};

/**
 * Gets Monday of the week for a given date.
 */
const getWeekStart = (date) => {
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Adjust to Monday
  const weekStart = new Date(date);
  weekStart.setDate(date.getDate() + diff);
  return weekStart;
};

/**
 * Escapes HTML to prevent XSS. Escapes &, <, >, ", ' for safe use in
 * both element content and attribute values (e.g. data-content="...").
 */
const escapeHtml = (text) => {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

/**
 * Unescapes HTML by reversing escapeHtml replacements.
 * Order matters: &amp; must be replaced last so that sequences like
 * &amp;quot; correctly decode to " (not &quot;).
 */
const unescapeHtml = (html) => {
  return String(html)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
};

/**
 * Shows loading state.
 */
const showLoading = () => {
  loadingDiv.style.display = 'block';
  errorDiv.style.display = 'none';
  noDataDiv.style.display = 'none';
  weeklyListDiv.innerHTML = '';
  dailyListDiv.innerHTML = '';
};

/**
 * Hides loading state.
 */
const hideLoading = () => {
  loadingDiv.style.display = 'none';
};

/**
 * Shows error message.
 */
const showError = (message) => {
  errorDiv.textContent = message;
  errorDiv.style.display = 'block';
  loadingDiv.style.display = 'none';
  noDataDiv.style.display = 'none';
};

/**
 * Hides error message.
 */
const hideError = () => {
  errorDiv.style.display = 'none';
};

/**
 * Shows no data message.
 */
const showNoData = () => {
  noDataDiv.style.display = 'block';
  weeklyListDiv.innerHTML = '';
  dailyListDiv.innerHTML = '';
};

/**
 * Hides no data message.
 */
const hideNoData = () => {
  noDataDiv.style.display = 'none';
};

// Event listeners
repoSelect.addEventListener('change', (e) => {
  currentRepo = e.target.value;
  loadSummaries();
});

dateRangeSelect.addEventListener('change', (e) => {
  currentDateRange = e.target.value;
  loadSummaries();
});

searchInput.addEventListener('input', (e) => {
  searchTerm = e.target.value;
  applyFilters();
  renderSummaries();
  updateStats();
});

tabButtons.forEach(button => {
  button.addEventListener('click', () => {
    // Update active tab button
    tabButtons.forEach(btn => btn.classList.remove('active'));
    button.classList.add('active');

    // Update active tab content
    const tab = button.dataset.tab;
    if (tab === 'weekly') {
      weeklyTab.classList.add('active');
      dailyTab.classList.remove('active');
    } else {
      dailyTab.classList.add('active');
      weeklyTab.classList.remove('active');
    }

    renderSummaries();
  });
});

// Initialize on page load
initRepos();
