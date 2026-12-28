/**
 * app.js — Main UI controller for PaceFlow v0.4
 * Reference Bento Neo-Brutalist UI + On-Open Motivational Quote + Custom To-Do + Running.
 */

import { store, toDateKey, addDays, parseDateKey } from './store.js';
import {
  calculateStreaks,
  computeMetrics,
  displayDistance,
  displayElevation,
  displaySpeed,
  formatDuration,
  formatPace,
  formatReadableDate,
  getAllTimeSummary,
  getShortWeekday,
  getWeeklySummary,
  parseDurationToMinutes,
  toKm,
  toMeters
} from './running.js';
import {
  getAllTimeTaskSummary,
  getCompletionStats,
  getEndOfDayVerdict,
  getTaskTrend
} from './tasks.js';
import { getQuoteOfTheDay, getRandomQuote } from './quotes.js';
import {
  calculateAge,
  calculateBMI,
  displayWeight,
  formatHeight,
  getInitials,
  getWeightHistory,
  getWeightStats,
  toKg,
  weightUnitLabel
} from './profile.js';
import {
  SPEND_FEELINGS,
  formatCurrency,
  getDaySpendSummary,
  getMonthSpendSummary,
  getSpendTrend
} from './spending.js';
import {
  getBadgesAndChallenges,
  getWeeklyWrappedData,
  renderBentoCardToDataURL
} from './wrapped.js';
import {
  cloudSync,
  getCloudStatus,
  resolveFirebaseConfig,
  subscribeCloudStatus
} from './cloud.js';
import {
  renderDistanceChart,
  renderSpendChart,
  renderSpeedChart,
  renderTaskCompletionChart,
  renderWeightChart
} from './charts.js';

let selectedDateKey = toDateKey();
let activeTab = 'today';
let historyFilter = 'all';
let taskFilter = 'all';
let spendFilter = 'all';
let heatmapMode = 'tasks';
let isEditingForm = false;
let isEditingProfile = false;
let isEditingJournal = false;
let selectedJournalMood = '';
let journalSearchQuery = '';
let draftJournalPhoto = '';
let spendNecessary = true;
let selectedSpendFeeling = 'Worth It';
let wrappedSlideIdx = 0;
let wrappedCache = null;
let shareCardMode = 'daily';
let lastShareDataUrl = '';
let speedManuallyEdited = false;
let currentQuote = getRandomQuote();

const el = (id) => document.getElementById(id);

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showToast(msg) {
  const toast = el('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2400);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  el('themeIconSun').style.display = theme === 'dark' ? 'block' : 'none';
  el('themeIconMoon').style.display = theme === 'light' ? 'block' : 'none';
}

function updateUnitLabels(unit) {
  const distUnit = unit === 'mi' ? 'mi' : 'km';
  const speedUnit = unit === 'mi' ? 'mph' : 'km/h';
  const elevUnit = unit === 'mi' ? 'ft' : 'm';
  const paceUnit = unit === 'mi' ? 'min/mi' : 'min/km';
  const wUnit = weightUnitLabel(unit);

  document.querySelectorAll('.dist-unit').forEach((n) => (n.textContent = ` ${distUnit}`));
  document.querySelectorAll('.speed-unit').forEach((n) => (n.textContent = speedUnit));
  document.querySelectorAll('.elev-unit').forEach((n) => (n.textContent = elevUnit));
  document.querySelectorAll('.pace-unit').forEach((n) => (n.textContent = paceUnit));
  document.querySelectorAll('.weight-unit').forEach((n) => (n.textContent = wUnit));
}

// ==========================================
// MOTIVATIONAL QUOTE FEATURE
// ==========================================

function renderQuoteUI(quote) {
  currentQuote = quote;
  el('bannerQuoteText').textContent = `“${quote.text}”`;
  el('bannerQuoteAuthor').textContent = `— ${quote.author}`;

  el('quoteModalTag').textContent = (quote.tag || 'Daily Boost').toUpperCase();
  el('quoteModalDate').textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });
  el('quoteModalText').textContent = `“${quote.text}”`;
  el('quoteModalAuthor').textContent = `— ${quote.author}`;
}

function openQuoteModal(useFreshRandom = false) {
  if (useFreshRandom) {
    renderQuoteUI(getRandomQuote(currentQuote?.text));
  } else {
    renderQuoteUI(currentQuote);
  }
  el('quoteModal').classList.remove('hidden');
}

function closeQuoteModal() {
  el('quoteModal').classList.add('hidden');
}

// ==========================================
// NAVIGATION & DATE STATE
// ==========================================

function setSelectedDate(dateKey) {
  selectedDateKey = dateKey;
  isEditingForm = false;
  isEditingJournal = false;
  store.syncRecurringForDate(selectedDateKey);
  renderAll();
}

function renderHeaderProfile() {
  const prof = store.getProfile();
  const displayName = prof.name?.trim() || 'PaceFlow';
  el('headerUserName').textContent = displayName;
  el('headerAvatarMark').textContent = getInitials(displayName);
}

function switchTab(tab) {
  activeTab = tab;
  if (tab !== 'profile') isEditingProfile = false;
  if (tab !== 'journal') isEditingJournal = false;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  el(`view-${tab}`).classList.add('active');

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  if (tab === 'today') renderTodayView();
  if (tab === 'tasks') renderTasksView();
  if (tab === 'spend') renderSpendView();
  if (tab === 'journal') renderJournalView();
  if (tab === 'progress') renderProgressView();
  if (tab === 'history') renderHistoryView();
  if (tab === 'profile') renderProfileView();
}

function renderAll() {
  renderHeaderProfile();
  renderTodayView();
  if (activeTab === 'tasks') renderTasksView();
  if (activeTab === 'spend') renderSpendView();
  if (activeTab === 'journal') renderJournalView();
  if (activeTab === 'progress') renderProgressView();
  if (activeTab === 'history') renderHistoryView();
  if (activeTab === 'profile') renderProfileView();
}

// ==========================================
// TODAY VIEW
// ==========================================

function renderKPIs() {
  const settings = store.getSettings();
  const logs = store.getAllLogs();
  const unit = settings.unit;

  const taskStats = getCompletionStats(store.getTasks(selectedDateKey));
  const { currentStreak, bestStreak } = calculateStreaks(logs, settings.weeklyRestAllowance);
  const week = getWeeklySummary(logs);
  const all = getAllTimeSummary(logs);

  el('kpiTaskPercent').textContent = `${taskStats.percent}%`;
  el('kpiTaskMeta').textContent =
    taskStats.total > 0
      ? `${taskStats.completed} of ${taskStats.total} done`
      : 'No tasks added yet';

  el('kpiCurrentStreak').textContent = currentStreak;
  el('kpiBestStreak').textContent = bestStreak;
  el('kpiWeekRuns').textContent = week.ranDays;
  el('kpiWeekTarget').textContent = ` / ${settings.weeklyRunTarget}`;
  el('kpiWeekRestMeta').textContent = `${week.restDays} of ${settings.weeklyRestAllowance} rest day${settings.weeklyRestAllowance === 1 ? '' : 's'} used`;

  const wkDist = displayDistance(week.distanceKm, unit) || 0;
  el('kpiWeekDist').textContent = wkDist.toFixed(1);

  const wkElev = displayElevation(week.elevationM, unit) || 0;
  el('kpiWeekElev').textContent = `${wkElev} ${unit === 'mi' ? 'ft' : 'm'} elevation`;

  const totalDist = displayDistance(all.totalDistanceKm, unit) || 0;
  el('kpiTotalSummaryChip').textContent = `${all.totalRuns} run${all.totalRuns === 1 ? '' : 's'}`;
  el('kpiAllTimeDistMeta').textContent = `${totalDist.toFixed(1)} ${unit} total`;
}

function renderWeekStrip() {
  const strip = el('weekStrip');
  const today = toDateKey();
  const logs = store.getAllLogs();

  let html = '';
  for (let i = -6; i <= 0; i++) {
    const key = addDays(today, i);
    const runStatus = logs[key]?.run?.status || '';
    const tasks = logs[key]?.tasks || [];
    const tStats = getCompletionStats(tasks);
    const d = parseDateKey(key);
    const classes = [
      'week-day',
      runStatus ? `status-${runStatus}` : '',
      key === selectedDateKey ? 'selected' : ''
    ].filter(Boolean).join(' ');

    html += `
      <button class="${classes}" type="button" data-date="${key}">
        <span class="week-day-name">${getShortWeekday(key)}</span>
        <span class="week-day-num">${d.getDate()}</span>
        <div class="week-day-indicators">
          <span class="week-day-dot" title="Run status"></span>
          ${tStats.total > 0 ? `<span class="week-day-pct">${tStats.percent}%</span>` : ''}
        </div>
      </button>
    `;
  }
  strip.innerHTML = html;

  strip.querySelectorAll('.week-day').forEach((btn) => {
    btn.addEventListener('click', () => setSelectedDate(btn.dataset.date));
  });
}

function buildTaskItemHtml(task) {
  const prioClass = `prio-${task.priority || 'normal'}`;
  return `
    <div class="task-item ${task.done ? 'is-done' : ''}" data-task-id="${task.id}">
      <button type="button" class="task-check" aria-label="${task.done ? 'Mark incomplete' : 'Mark complete'}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </button>
      <div class="task-body">
        <span class="task-title">${escapeHtml(task.title)}</span>
        <div class="task-tags">
          ${task.category ? `<span class="task-tag">${escapeHtml(task.category)}</span>` : ''}
          ${task.priority && task.priority !== 'normal' ? `<span class="task-tag ${prioClass}">${task.priority}</span>` : ''}
          ${task.recurringId ? `<span class="task-tag tag-daily">daily</span>` : ''}
        </div>
      </div>
      <button type="button" class="task-del-btn" aria-label="Delete task" title="Delete task">&times;</button>
    </div>
  `;
}

function bindTaskListEvents(container) {
  container.querySelectorAll('.task-check').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.closest('.task-item').dataset.taskId;
      store.toggleTask(selectedDateKey, id);
    });
  });

  container.querySelectorAll('.task-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.closest('.task-item').dataset.taskId;
      store.deleteTask(selectedDateKey, id);
      showToast('Task removed.');
    });
  });
}

function renderTodayTaskPreview() {
  const tasks = store.getTasks(selectedDateKey);
  const stats = getCompletionStats(tasks);

  el('todayTaskPctBadge').textContent = `${stats.percent}%`;
  el('todayTaskPctBadge').classList.toggle('is-perfect', stats.total > 0 && stats.percent === 100);
  el('todayTaskProgressFill').style.width = `${stats.percent}%`;
  el('todayTaskCountLabel').textContent =
    stats.total > 0
      ? `${stats.completed} / ${stats.total} completed`
      : 'No tasks yet — add one above';

  const list = el('todayTaskList');
  if (tasks.length === 0) {
    list.innerHTML = `<div class="empty-state-compact">Your custom to-do list for ${formatReadableDate(selectedDateKey)} is clear.</div>`;
    return;
  }

  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done));
  list.innerHTML = sorted.map(buildTaskItemHtml).join('');
  bindTaskListEvents(list);
}

// --- Running Module UI ---

function populateForm(run) {
  const unit = store.getSettings().unit;
  speedManuallyEdited = false;

  if (run && run.status === 'ran') {
    const dist = displayDistance(run.distanceKm, unit);
    const spd = displaySpeed(run.speedKmh, unit);
    const elev = displayElevation(run.elevationM, unit);

    el('inputDistance').value = dist !== null ? dist.toFixed(2).replace(/\.00$/, '') : '';
    el('inputDuration').value = run.durationMins ? formatDuration(run.durationMins) : '';
    el('inputSpeed').value = spd !== null ? spd.toFixed(1) : '';
    el('inputElevation').value = elev !== null ? elev : '';
    el('inputRunType').value = run.runType || 'Easy';
    el('inputNotes').value = run.notes || '';
  } else {
    el('inputDistance').value = '';
    el('inputDuration').value = '';
    el('inputSpeed').value = '';
    el('inputElevation').value = '';
    el('inputRunType').value = 'Easy';
    el('inputNotes').value = '';
  }
  updateLiveMetrics();
}

function updateLiveMetrics() {
  const unit = store.getSettings().unit;
  const distInput = parseFloat(el('inputDistance').value);
  const durInput = parseDurationToMinutes(el('inputDuration').value);
  const spdInput = parseFloat(el('inputSpeed').value);

  const distKm = Number.isFinite(distInput) && distInput > 0 ? toKm(distInput, unit) : null;
  const spdKmh =
    speedManuallyEdited && Number.isFinite(spdInput) && spdInput > 0
      ? unit === 'mi'
        ? spdInput * 1.60934
        : spdInput
      : null;

  const metrics = computeMetrics({
    distanceKm: distKm,
    durationMins: durInput,
    speedKmh: spdKmh
  });

  if (!speedManuallyEdited && metrics.speedKmh) {
    const shown = displaySpeed(metrics.speedKmh, unit);
    el('inputSpeed').value = shown ? shown.toFixed(1) : '';
  }

  const paceShown =
    metrics.paceMinPerKm
      ? unit === 'mi'
        ? metrics.paceMinPerKm * 1.60934
        : metrics.paceMinPerKm
      : null;
  const speedShown = metrics.speedKmh ? displaySpeed(metrics.speedKmh, unit) : null;

  el('livePace').textContent = paceShown ? formatPace(paceShown) : '—';
  el('liveSpeed').textContent = speedShown ? speedShown.toFixed(1) : '—';
}

function renderSelectedDay() {
  const unit = store.getSettings().unit;
  const run = store.getRunLog(selectedDateKey);
  const status = run?.status || null;

  el('selectedDateHeading').textContent = formatReadableDate(selectedDateKey);
  el('selectedDateSub').textContent = parseDateKey(selectedDateKey).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  el('datePicker').value = selectedDateKey;

  el('runStatusMiniLabel').textContent =
    status === 'ran' ? 'Completed' : status === 'rest' ? 'Rest Day' : status === 'missed' ? 'No Run' : 'Pending';

  el('btnStatusRan').classList.toggle('active', status === 'ran');
  el('btnStatusRest').classList.toggle('active', status === 'rest');
  el('btnStatusMissed').classList.toggle('active', status === 'missed');

  const summary = el('dayRunSummary');
  const restNote = el('dayRestNote');
  const missedNote = el('dayMissedNote');
  const form = el('runForm');
  const loggedActions = el('loggedActions');

  summary.classList.add('hidden');
  restNote.classList.add('hidden');
  missedNote.classList.add('hidden');
  form.classList.add('hidden');
  loggedActions.classList.add('hidden');

  if (isEditingForm) {
    form.classList.remove('hidden');
    el('clearDayBtn').classList.toggle('hidden', !run);
    return;
  }

  if (status === 'ran') {
    const dist = displayDistance(run.distanceKm, unit);
    const spd = displaySpeed(run.speedKmh, unit);
    const elev = displayElevation(run.elevationM, unit);
    const pace =
      run.paceMinPerKm
        ? unit === 'mi'
          ? run.paceMinPerKm * 1.60934
          : run.paceMinPerKm
        : null;

    el('sumDist').textContent = dist !== null ? `${dist.toFixed(2)} ${unit}` : '—';
    el('sumDur').textContent = run.durationMins ? formatDuration(run.durationMins) : '—';
    el('sumSpeed').textContent = spd !== null ? `${spd.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}` : '—';
    el('sumPace').textContent = pace !== null ? `${formatPace(pace)} /${unit}` : '—';
    el('sumElev').textContent = elev !== null ? `${elev} ${unit === 'mi' ? 'ft' : 'm'}` : '—';
    el('sumType').textContent = run.runType || 'Run';

    const notesEl = el('sumNotes');
    if (run.notes) {
      notesEl.textContent = run.notes;
      notesEl.classList.remove('hidden');
    } else {
      notesEl.classList.add('hidden');
    }

    summary.classList.remove('hidden');
    loggedActions.classList.remove('hidden');
    el('editRunBtn').classList.remove('hidden');
  } else if (status === 'rest') {
    restNote.classList.remove('hidden');
    loggedActions.classList.remove('hidden');
    el('editRunBtn').classList.add('hidden');
  } else if (status === 'missed') {
    missedNote.classList.remove('hidden');
    loggedActions.classList.remove('hidden');
    el('editRunBtn').classList.add('hidden');
  }
}

function countWords(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function renderTodayJournalPreview() {
  const journal = store.getJournal(selectedDateKey);
  const moodBadge = el('todayJournalMoodBadge');
  const body = el('todayJournalPreviewBody');

  if (journal && journal.mood) {
    moodBadge.textContent = journal.mood;
    moodBadge.classList.remove('hidden');
  } else {
    moodBadge.classList.add('hidden');
  }

  if (!journal) {
    body.innerHTML = `
      <div class="journal-preview-empty">
        <span>No diary entry for ${formatReadableDate(selectedDateKey)} yet.</span>
        <button type="button" class="btn-yellow" id="quickWriteJournalBtn">Name &amp; Log Day</button>
      </div>
    `;
    el('quickWriteJournalBtn').addEventListener('click', () => switchTab('journal'));
    return;
  }

  const title = journal.dayName || 'Untitled Day';
  const snippet = journal.content || (journal.photoDataUrl ? 'Photo of the Day attached.' : 'Day named — tap Open Diary to write what happened.');
  body.innerHTML = `
    <div class="journal-preview-flex">
      ${
        journal.photoDataUrl
          ? `<img class="journal-preview-thumb" src="${journal.photoDataUrl}" alt="Photo of the Day" />`
          : ''
      }
      <div class="journal-preview-text">
        <div class="journal-preview-title">${escapeHtml(title)}</div>
        <p class="journal-preview-snippet">${escapeHtml(snippet)}</p>
      </div>
    </div>
  `;
}

function compressPhotoFile(file, maxEdge = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxEdge || h > maxEdge) {
          if (w >= h) {
            h = Math.round((h * maxEdge) / w);
            w = maxEdge;
          } else {
            w = Math.round((w * maxEdge) / h);
            h = maxEdge;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function syncJournalPhotoPreviewUI() {
  const wrap = el('journalPhotoPreviewWrap');
  const img = el('journalPhotoPreviewImg');
  const label = el('journalPhotoPickerLabel');
  if (draftJournalPhoto) {
    img.src = draftJournalPhoto;
    wrap.classList.remove('hidden');
    label.textContent = 'Replace Photo of the Day';
  } else {
    img.removeAttribute('src');
    wrap.classList.add('hidden');
    label.textContent = '+ Attach 1 Photo for This Day (auto-compressed)';
  }
}

function getFeelingTone(feeling) {
  const found = SPEND_FEELINGS.find((f) => f.key === feeling);
  return found ? found.tone : 'neutral';
}

function renderTodaySpendPreview() {
  const currency = store.getSettings().currency || '₹';
  const expenses = store.getExpenses(selectedDateKey);
  const summary = getDaySpendSummary(expenses);
  el('todaySpendTotalBadge').textContent = formatCurrency(summary.total, currency);

  const body = el('todaySpendPreviewBody');
  if (expenses.length === 0) {
    body.innerHTML = `<div class="empty-state">No spending logged for this day. Tap <strong>Log Spend</strong> to track amount, necessity &amp; feeling.</div>`;
    return;
  }

  const latest = expenses.slice(-3).reverse();
  body.innerHTML = `
    <div class="spend-preview-stats">
      <span><strong>${summary.count}</strong> ${summary.count === 1 ? 'expense' : 'expenses'}</span>
      <span>&middot;</span>
      <span>Necessary: <strong>${summary.necessaryPct}%</strong> (${formatCurrency(summary.necessaryTotal, currency)})</span>
      ${summary.unnecessaryTotal > 0 ? `<span>&middot;</span><span>Not Necessary: <strong>${formatCurrency(summary.unnecessaryTotal, currency)}</strong></span>` : ''}
    </div>
    <div class="spend-list">
      ${latest
        .map((item) => {
          const tone = getFeelingTone(item.feeling);
          return `
            <div class="spend-item">
              <div class="spend-item-main">
                <span class="spend-item-title">${escapeHtml(item.place)}</span>
                <div class="spend-item-tags">
                  <span class="spend-tag">${escapeHtml(item.category)}</span>
                  <span class="spend-tag ${item.necessary ? 'tag-nec' : 'tag-unnec'}">${item.necessary ? 'Necessary' : 'Not Necessary'}</span>
                  <span class="spend-tag tag-feeling-${tone}">${escapeHtml(item.feeling)}</span>
                </div>
              </div>
              <div class="spend-item-right">
                <span class="spend-item-amt">${formatCurrency(item.amount, currency)}</span>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function syncSpendControlsUI() {
  el('btnSpendNecessary').classList.toggle('active', spendNecessary === true);
  el('btnSpendUnnecessary').classList.toggle('active', spendNecessary === false);
  document.querySelectorAll('#spendFeelingPills .feeling-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.feeling === selectedSpendFeeling);
  });
}

function renderSpendView() {
  const currency = store.getSettings().currency || '₹';
  document.querySelectorAll('.currency-symbol').forEach((n) => (n.textContent = currency));

  const logs = store.getAllLogs();
  const expenses = store.getExpenses(selectedDateKey);
  const daySum = getDaySpendSummary(expenses);
  const monthSum = getMonthSpendSummary(logs, selectedDateKey);

  const todayKey = toDateKey();
  const shortDate =
    selectedDateKey === todayKey
      ? 'Today'
      : parseDateKey(selectedDateKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  el('spendHeroDayLabel').textContent = selectedDateKey === todayKey ? "TODAY'S SPEND" : `${shortDate.toUpperCase()} SPEND`;
  el('spendDayTotal').textContent = formatCurrency(daySum.total, currency);
  el('spendDayCount').textContent = `${daySum.count} ${daySum.count === 1 ? 'expense' : 'expenses'}`;
  el('spendMonthCountChip').textContent = `${monthSum.count} logged`;
  el('spendMonthTotal').textContent = formatCurrency(monthSum.total, currency);
  el('spendNecessarySplitSub').textContent =
    monthSum.total > 0
      ? `${monthSum.necessaryPct}% necessary · ${100 - monthSum.necessaryPct}% not necessary`
      : 'No expenses this month yet';

  el('spendSelectedDateLabel').textContent = formatReadableDate(selectedDateKey);
  el('spendListDateLabel').textContent = shortDate;

  syncSpendControlsUI();

  const listEl = el('spendList');
  const filtered = expenses.filter((e) => {
    if (spendFilter === 'necessary') return e.necessary;
    if (spendFilter === 'unnecessary') return !e.necessary;
    return true;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">${
      expenses.length === 0
        ? 'No expenses logged for this day yet. Use the form above to record one!'
        : 'No expenses match this filter for the selected day.'
    }</div>`;
  } else {
    listEl.innerHTML = filtered
      .slice()
      .reverse()
      .map((item) => {
        const tone = getFeelingTone(item.feeling);
        return `
          <div class="spend-item">
            <div class="spend-item-main">
              <span class="spend-item-title">${escapeHtml(item.place)}</span>
              <div class="spend-item-tags">
                <span class="spend-tag">${escapeHtml(item.category)}</span>
                <span class="spend-tag ${item.necessary ? 'tag-nec' : 'tag-unnec'}">${item.necessary ? 'Necessary' : 'Not Necessary'}</span>
                <span class="spend-tag tag-feeling-${tone}">${escapeHtml(item.feeling)}</span>
              </div>
              ${item.note ? `<p class="spend-item-note">${escapeHtml(item.note)}</p>` : ''}
            </div>
            <div class="spend-item-right">
              <span class="spend-item-amt">${formatCurrency(item.amount, currency)}</span>
              <button type="button" class="task-del-btn spend-del-btn" data-exp-id="${item.id}" aria-label="Delete expense">&times;</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.spend-del-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.deleteExpense(selectedDateKey, btn.dataset.expId);
        showToast('Expense removed.');
      });
    });
  }

  renderSpendChart(el('spendTabChart'), getSpendTrend(logs, 14, selectedDateKey), currency);

  const unnecPct = monthSum.total > 0 ? 100 - monthSum.necessaryPct : 0;
  el('spendSplitNecLabel').textContent = `Necessary: ${formatCurrency(monthSum.necessaryTotal, currency)} (${monthSum.necessaryPct}%)`;
  el('spendSplitUnnecLabel').textContent = `Not Necessary: ${formatCurrency(monthSum.unnecessaryTotal, currency)} (${unnecPct}%)`;
  el('spendSplitNecFill').style.width = `${monthSum.necessaryPct}%`;
  el('spendSplitUnnecFill').style.width = `${unnecPct}%`;

  const feelingWrap = el('spendFeelingSummary');
  const activeFeelings = SPEND_FEELINGS.filter((f) => (monthSum.feelingCounts[f.key] || 0) > 0);
  if (activeFeelings.length === 0) {
    feelingWrap.innerHTML = `<span class="see-all-label">Log expenses to see how your spending makes you feel.</span>`;
  } else {
    feelingWrap.innerHTML = activeFeelings
      .map((f) => {
        const count = monthSum.feelingCounts[f.key];
        return `<span class="spend-tag tag-feeling-${f.tone}">${escapeHtml(f.key)}: <strong>${count}</strong></span>`;
      })
      .join('');
  }
}

function renderTodayView() {
  renderKPIs();
  renderWeekStrip();
  renderTodayTaskPreview();
  renderTodaySpendPreview();
  renderTodayJournalPreview();
  renderSelectedDay();
}

// ==========================================
// DIGITAL JOURNAL VIEW
// ==========================================

function updateJournalWordCount() {
  const words = countWords(el('journalContentInput').value);
  el('journalWordCount').textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
}

function syncMoodPillsUI() {
  document.querySelectorAll('#journalMoodPills .mood-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mood === selectedJournalMood);
  });
}

function getAllJournalEntries() {
  const logs = store.getAllLogs();
  return Object.keys(logs)
    .filter((k) => Boolean(logs[k]?.journal))
    .sort()
    .reverse()
    .map((dateKey) => ({ dateKey, ...logs[dateKey].journal }));
}

function renderJournalView() {
  const journal = store.getJournal(selectedDateKey);
  const allEntries = getAllJournalEntries();
  const readable = formatReadableDate(selectedDateKey);
  const fullDate = parseDateKey(selectedDateKey).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  el('journalHeroDateShort').textContent = readable;
  el('journalHeroMoodLabel').textContent = journal?.mood ? `Vibe: ${journal.mood}` : 'No mood set';
  el('journalTotalEntriesChip').textContent = `${allEntries.length} ${allEntries.length === 1 ? 'entry' : 'entries'}`;
  el('journalHeroFullDate').textContent = fullDate;

  const heroDayName = el('journalHeroDayName');
  if (journal?.dayName) {
    heroDayName.textContent = journal.dayName;
    heroDayName.classList.remove('is-untitled');
  } else {
    heroDayName.textContent = 'Untitled Day';
    heroDayName.classList.add('is-untitled');
  }

  el('journalCardTitle').textContent = `${readable}'s Diary`;

  const showForm = !journal || isEditingJournal;
  el('journalReadView').classList.toggle('hidden', showForm);
  el('journalForm').classList.toggle('hidden', !showForm);
  el('editJournalBtn').classList.toggle('hidden', showForm);

  if (!showForm && journal) {
    const photoWrap = el('journalReadPhotoWrap');
    const photoImg = el('journalReadPhotoImg');
    if (journal.photoDataUrl) {
      photoImg.src = journal.photoDataUrl;
      photoWrap.classList.remove('hidden');
    } else {
      photoImg.removeAttribute('src');
      photoWrap.classList.add('hidden');
    }
    const readMood = el('journalReadMood');
    if (journal.mood) {
      readMood.textContent = journal.mood;
      readMood.classList.remove('hidden');
    } else {
      readMood.classList.add('hidden');
    }
    const words = countWords(journal.content);
    el('journalReadWords').textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    el('journalReadDayName').textContent = journal.dayName || 'Untitled Day';
    el('journalReadContent').textContent = journal.content || (journal.photoDataUrl ? '' : 'No diary notes written yet.');
  } else {
    el('journalDayNameInput').value = journal?.dayName || '';
    el('journalContentInput').value = journal?.content || '';
    selectedJournalMood = journal?.mood || '';
    draftJournalPhoto = journal?.photoDataUrl || '';
    syncMoodPillsUI();
    syncJournalPhotoPreviewUI();
    updateJournalWordCount();
    el('cancelJournalBtn').classList.toggle('hidden', !journal);
    el('clearJournalBtn').classList.toggle('hidden', !journal);
  }

  renderJournalArchive(allEntries);
}

function renderJournalArchive(allEntries = getAllJournalEntries()) {
  const q = journalSearchQuery.trim().toLowerCase();
  const filtered = q
    ? allEntries.filter((e) => {
        const hay = `${e.dayName || ''} ${e.mood || ''} ${e.content || ''} ${e.dateKey}`.toLowerCase();
        return hay.includes(q);
      })
    : allEntries;

  el('journalArchiveCount').textContent = `${filtered.length} saved`;
  const list = el('journalArchiveList');

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state-compact">${
      q ? 'No journal chapters match your search.' : 'Your past named days and diary entries will appear here.'
    }</div>`;
    return;
  }

  list.innerHTML = filtered
    .map((entry) => {
      const dateStr = parseDateKey(entry.dateKey).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
      const title = entry.dayName || 'Untitled Day';
      const preview = (entry.content || '').slice(0, 110) + ((entry.content || '').length > 110 ? '...' : '');
      return `
        <div class="history-item ${entry.photoDataUrl ? 'journal-memory-card' : ''}" data-journal-date="${entry.dateKey}">
          ${
            entry.photoDataUrl
              ? `<div class="journal-archive-photo-wrap"><img class="journal-archive-photo" src="${entry.photoDataUrl}" alt="${escapeHtml(title)}" loading="lazy" /></div>`
              : ''
          }
          <div class="journal-archive-row">
            <div class="history-main">
              <span class="history-date">${escapeHtml(title)}</span>
              <span class="history-metrics">${dateStr}</span>
              ${preview ? `<span class="history-notes">${escapeHtml(preview)}</span>` : ''}
            </div>
            <div class="history-badges">
              ${entry.mood ? `<span class="history-badge badge-journal">${escapeHtml(entry.mood)}</span>` : ''}
              ${entry.photoDataUrl ? `<span class="history-badge badge-photo">Photo</span>` : ''}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.history-item').forEach((item) => {
    item.addEventListener('click', () => {
      setSelectedDate(item.dataset.journalDate);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

// ==========================================
// TASKS VIEW
// ==========================================

function renderTasksView() {
  const tasks = store.getTasks(selectedDateKey);
  const stats = getCompletionStats(tasks);
  const verdict = getEndOfDayVerdict(stats);
  const readable = formatReadableDate(selectedDateKey);

  el('tasksDateHeading').textContent = `${readable} · ${selectedDateKey}`;
  el('tasksListDateLabel').textContent = readable;
  el('eodPercent').textContent = `${stats.percent}%`;
  el('eodFraction').textContent = `${stats.completed} / ${stats.total} tasks`;
  el('eodProgressFill').style.width = `${stats.percent}%`;
  el('eodVerdictBadge').textContent = verdict.label.toUpperCase();
  el('eodVerdictMsg').textContent = verdict.message;

  const accentBlock = el('eodAccentBlock');
  accentBlock.style.background =
    stats.total > 0 && stats.percent === 100 ? 'var(--lime)' : 'var(--yellow)';

  const filtered = tasks
    .filter((t) => {
      if (taskFilter === 'pending') return !t.done;
      if (taskFilter === 'done') return t.done;
      return true;
    })
    .sort((a, b) => Number(a.done) - Number(b.done));

  const list = el('fullTaskList');
  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state">No ${taskFilter === 'all' ? '' : taskFilter + ' '}tasks for ${readable}. Add a custom task above!</div>`;
  } else {
    list.innerHTML = filtered.map(buildTaskItemHtml).join('');
    bindTaskListEvents(list);
  }

  renderRecurringTemplates();
}

function renderRecurringTemplates() {
  const recurring = store.getRecurringTasks();
  el('recurringCountBadge').textContent = `${recurring.length} daily`;
  const container = el('recurringTaskList');

  if (recurring.length === 0) {
    container.innerHTML = `<div class="empty-state-compact">Check "Repeat daily" when adding a task to auto-populate it every morning.</div>`;
    return;
  }

  container.innerHTML = recurring
    .map(
      (r) => `
      <div class="recurring-item" data-rec-id="${r.id}">
        <div class="recurring-main">
          <strong>${escapeHtml(r.title)}</strong>
          <span class="task-tag">${escapeHtml(r.category || 'General')}</span>
        </div>
        <button type="button" class="task-del-btn rec-del-btn" aria-label="Remove daily template">&times;</button>
      </div>
    `
    )
    .join('');

  container.querySelectorAll('.rec-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.closest('.recurring-item').dataset.recId;
      store.deleteRecurringTask(id);
      showToast('Daily template removed.');
    });
  });
}

// ==========================================
// PROGRESS VIEW
// ==========================================

function renderProgressView() {
  const settings = store.getSettings();
  const unit = settings.unit;
  const logs = store.getAllLogs();
  const allRuns = getAllTimeSummary(logs);
  const allTasks = getAllTimeTaskSummary(logs);
  const taskTrend = getTaskTrend(logs, 14);

  el('statAvgTaskPct').textContent = `${allTasks.avgPercent}%`;
  el('statPerfectDays').textContent = `${allTasks.perfectDays}`;

  const longest = displayDistance(allRuns.longestRunKm, unit);
  el('statLongestRun').textContent = longest > 0 ? `${longest.toFixed(2)} ${unit}` : '—';

  const avgSpeed = displaySpeed(allRuns.avgSpeedKmh, unit);
  el('statAvgSpeed').textContent = avgSpeed > 0 ? `${avgSpeed.toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}` : '—';

  const prof = store.getProfile();
  const weightHistory = getWeightHistory(logs);
  const currency = settings.currency || '₹';
  renderWeightChart(el('progressWeightChart'), weightHistory, prof.goalWeightKg, unit);
  renderTaskCompletionChart(el('taskCompletionChart'), taskTrend);
  renderDistanceChart(el('distanceChart'), allRuns.recentRuns, unit);
  renderSpeedChart(el('speedChart'), allRuns.recentRuns, unit);
  renderSpendChart(el('progressSpendChart'), getSpendTrend(logs, 14), currency);
  renderHeatmap();
}

function renderHeatmap() {
  const grid = el('heatmapGrid');
  const legend = el('heatmapLegend');
  const logs = store.getAllLogs();
  const today = toDateKey();
  const unit = store.getSettings().unit;

  if (heatmapMode === 'tasks') {
    legend.innerHTML = `
      <span class="legend-item"><i class="dot task-100"></i>100%</span>
      <span class="legend-item"><i class="dot task-high"></i>70%+</span>
      <span class="legend-item"><i class="dot task-mid"></i>1–69%</span>
      <span class="legend-item"><i class="dot missed"></i>0%</span>
    `;
  } else {
    legend.innerHTML = `
      <span class="legend-item"><i class="dot ran"></i>Ran</span>
      <span class="legend-item"><i class="dot rest"></i>Rest</span>
      <span class="legend-item"><i class="dot missed"></i>Missed</span>
    `;
  }

  let html = '';
  for (let i = 29; i >= 0; i--) {
    const key = addDays(today, -i);
    const d = parseDateKey(key);
    let cls = 'heat-cell';
    let title = `${key}: No log`;

    if (heatmapMode === 'tasks') {
      const tasks = logs[key]?.tasks || [];
      if (tasks.length > 0) {
        const s = getCompletionStats(tasks);
        title = `${key}: ${s.completed}/${s.total} tasks (${s.percent}%)`;
        if (s.percent === 100) cls += ' status-task-100';
        else if (s.percent >= 70) cls += ' status-task-high';
        else if (s.percent > 0) cls += ' status-task-mid';
        else cls += ' status-missed';
      }
    } else {
      const run = logs[key]?.run || null;
      if (run?.status === 'ran') {
        const dist = Number(run.distanceKm || 0);
        cls += ' status-ran';
        if (dist >= 10) cls += ' intensity-3';
        else if (dist >= 5) cls += ' intensity-2';
        const shown = displayDistance(dist, unit);
        title = `${key}: Ran${shown ? ` (${shown.toFixed(1)} ${unit})` : ''}`;
      } else if (run?.status === 'rest') {
        cls += ' status-rest';
        title = `${key}: Rest Day`;
      } else if (run?.status === 'missed') {
        cls += ' status-missed';
        title = `${key}: No Run`;
      }
    }

    html += `<button type="button" class="${cls}" data-date="${key}" title="${title}">${d.getDate()}</button>`;
  }

  grid.innerHTML = html;
  grid.querySelectorAll('.heat-cell').forEach((cell) => {
    cell.addEventListener('click', () => {
      setSelectedDate(cell.dataset.date);
      switchTab(heatmapMode === 'tasks' ? 'tasks' : 'today');
    });
  });
}

// ==========================================
// HISTORY VIEW
// ==========================================

function renderHistoryView() {
  const list = el('historyList');
  const settings = store.getSettings();
  const unit = settings.unit;
  const currency = settings.currency || '₹';
  const logs = store.getAllLogs();

  const entries = Object.keys(logs)
    .filter((k) => {
      const day = logs[k];
      const hasRun = Boolean(day?.run?.status);
      const hasTasks = Array.isArray(day?.tasks) && day.tasks.length > 0;
      const hasJournal = Boolean(day?.journal);
      const hasExpenses = Array.isArray(day?.expenses) && day.expenses.length > 0;
      if (!hasRun && !hasTasks && !hasJournal && !hasExpenses) return false;
      if (historyFilter === 'tasks') return hasTasks;
      if (historyFilter === 'spend') return hasExpenses;
      if (historyFilter === 'journal') return hasJournal;
      if (historyFilter === 'ran') return day?.run?.status === 'ran';
      if (historyFilter === 'rest') return day?.run?.status === 'rest';
      return true;
    })
    .sort()
    .reverse();

  if (entries.length === 0) {
    list.innerHTML = `<div class="empty-state">No entries yet for this filter. Add tasks, log spending, write a journal entry, or log a run!</div>`;
    return;
  }

  list.innerHTML = entries
    .map((key) => {
      const day = logs[key];
      const run = day.run;
      const journal = day.journal;
      const tasks = Array.isArray(day.tasks) ? day.tasks : [];
      const expenses = Array.isArray(day.expenses) ? day.expenses : [];
      const tStats = getCompletionStats(tasks);
      const sStats = getDaySpendSummary(expenses);

      const dateStr = parseDateKey(key).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });

      const lines = [];
      if (journal) {
        const jTitle = journal.dayName ? `“${journal.dayName}”` : 'Diary entry';
        lines.push(`Journal: ${jTitle}${journal.mood ? ` · ${journal.mood}` : ''}`);
      }
      if (sStats.count > 0) {
        lines.push(`Spend: ${formatCurrency(sStats.total, currency)} (${sStats.count} ${sStats.count === 1 ? 'item' : 'items'} · ${sStats.necessaryPct}% necessary)`);
      }
      if (tStats.total > 0) {
        lines.push(`Tasks: ${tStats.completed}/${tStats.total} done (${tStats.percent}%)`);
      }

      if (run?.status === 'ran') {
        const parts = [];
        if (run.distanceKm) parts.push(`${displayDistance(run.distanceKm, unit).toFixed(2)} ${unit}`);
        if (run.durationMins) parts.push(formatDuration(run.durationMins));
        if (run.speedKmh) parts.push(`${displaySpeed(run.speedKmh, unit).toFixed(1)} ${unit === 'mi' ? 'mph' : 'km/h'}`);
        if (run.elevationM) parts.push(`+${displayElevation(run.elevationM, unit)} ${unit === 'mi' ? 'ft' : 'm'}`);
        if (run.runType) parts.push(run.runType);
        lines.push(`Run: ${parts.join(' · ') || 'Completed'}`);
      } else if (run?.status === 'rest') {
        lines.push('Run: Rest Day');
      } else if (run?.status === 'missed') {
        lines.push('Run: No Run');
      }

      const badges = [];
      if (journal) {
        badges.push(`<span class="history-badge badge-journal">Journal</span>`);
      }
      if (sStats.count > 0) {
        badges.push(`<span class="history-badge badge-spend">${formatCurrency(sStats.total, currency)}</span>`);
      }
      if (tStats.total > 0) {
        badges.push(`<span class="history-badge badge-task">${tStats.percent}% tasks</span>`);
      }
      if (run?.status) {
        const label = run.status === 'ran' ? 'Ran' : run.status === 'rest' ? 'Rest' : 'Missed';
        badges.push(`<span class="history-badge badge-${run.status}">${label}</span>`);
      }

      const notePreview = journal?.content
        ? journal.content.slice(0, 95) + (journal.content.length > 95 ? '...' : '')
        : run?.notes || '';

      return `
        <div class="history-item" data-date="${key}">
          <div class="history-main">
            <span class="history-date">${dateStr}</span>
            ${lines.map((l) => `<span class="history-metrics">${escapeHtml(l)}</span>`).join('')}
            ${notePreview ? `<span class="history-notes">${escapeHtml(notePreview)}</span>` : ''}
          </div>
          <div class="history-badges">${badges.join('')}</div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.history-item').forEach((item) => {
    item.addEventListener('click', () => {
      setSelectedDate(item.dataset.date);
      switchTab(historyFilter === 'journal' ? 'journal' : 'today');
    });
  });
}

// ==========================================
// EVENT BINDINGS
// ==========================================

// ==========================================
// PROFILE VIEW & WEIGHT TRACKER
// ==========================================

function renderProfileView() {
  const prof = store.getProfile();
  const unit = store.getSettings().unit;
  const wUnit = weightUnitLabel(unit);
  const history = getWeightHistory(store.getAllLogs());
  const stats = getWeightStats(history, prof.goalWeightKg);

  const displayName = prof.name?.trim() || 'Set up your profile';
  el('profileAvatarBox').textContent = getInitials(prof.name?.trim() || 'PF');
  el('profileDisplayName').textContent = displayName;

  const age = calculateAge(prof.dob);
  const metaParts = [];
  if (age !== null) metaParts.push(`${age} yrs`);
  if (prof.heightCm) metaParts.push(formatHeight(prof.heightCm, unit));
  if (prof.gender) metaParts.push(prof.gender);
  if (prof.activityLevel) metaParts.push(prof.activityLevel);
  el('profileMetaLine').textContent = metaParts.length > 0 ? metaParts.join(' · ') : 'Add your height, weight & DOB below';

  const latestDisp = stats.latest ? displayWeight(stats.latest.weightKg, unit) : null;
  el('profileCurrentWeightNum').textContent = latestDisp ? `${latestDisp.toFixed(1)} ${wUnit}` : '—';

  const bmiInfo = stats.latest && prof.heightCm ? calculateBMI(stats.latest.weightKg, prof.heightCm) : null;
  el('profileBmiChip').textContent = bmiInfo ? `BMI: ${bmiInfo.bmi} (${bmiInfo.category})` : 'BMI: —';

  const goalDisp = prof.goalWeightKg ? displayWeight(prof.goalWeightKg, unit) : null;
  el('profileGoalChip').textContent = goalDisp ? `Goal: ${goalDisp.toFixed(1)} ${wUnit}` : 'Goal: —';

  if (stats.changeKg !== null && history.length > 1) {
    const chDisp = displayWeight(Math.abs(stats.changeKg), unit) || 0;
    const sign = stats.changeKg > 0 ? '+' : stats.changeKg < 0 ? '-' : '';
    el('profileChangeChip').textContent = `Change: ${sign}${chDisp.toFixed(1)} ${wUnit}`;
  } else {
    el('profileChangeChip').textContent = 'Change: —';
  }

  el('weightEntryCountLabel').textContent = `${history.length} ${history.length === 1 ? 'entry' : 'entries'}`;
  renderWeightChart(el('profileWeightChart'), history, prof.goalWeightKg, unit);

  if (!el('weightDateInput').value) {
    el('weightDateInput').value = toDateKey();
  }

  el('readProfName').textContent = prof.name?.trim() || 'Not set';
  el('readProfDob').textContent = prof.dob
    ? `${prof.dob}${age !== null ? ` (${age} yrs)` : ''}`
    : 'Not set';
  el('readProfHeight').textContent = prof.heightCm ? formatHeight(prof.heightCm, unit) : 'Not set';
  el('readProfGoalWeight').textContent = goalDisp ? `${goalDisp.toFixed(1)} ${wUnit}` : 'Not set';
  el('readProfGender').textContent = prof.gender || 'Not set';
  el('readProfActivity').textContent = prof.activityLevel || 'Not set';
  el('readProfGoal').textContent = prof.fitnessGoal || 'Not set';

  el('profileDetailsReadView').classList.toggle('hidden', isEditingProfile);
  el('profileDetailsForm').classList.toggle('hidden', !isEditingProfile);
  el('editProfileBtn').textContent = isEditingProfile ? 'Cancel' : 'Edit Details';

  if (isEditingProfile) {
    el('profNameInput').value = prof.name || '';
    el('profDobInput').value = prof.dob || '';
    el('profHeightInput').value = prof.heightCm || '';
    el('profGoalWeightInput').value = goalDisp ? goalDisp.toFixed(1) : '';
    el('profGenderSelect').value = prof.gender || '';
    el('profActivitySelect').value = prof.activityLevel || 'Active';
    el('profGoalSelect').value = prof.fitnessGoal || 'Improve Endurance';
  }

  renderBadgesAndChallenges();

  const list = el('weightHistoryList');
  if (history.length === 0) {
    list.innerHTML = `<div class="empty-state-compact">No weight entries logged yet. Add your first weigh-in above!</div>`;
    return;
  }

  list.innerHTML = [...history]
    .reverse()
    .map((h) => {
      const dStr = parseDateKey(h.dateKey).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
      const wDisp = displayWeight(h.weightKg, unit);
      return `
        <div class="history-item" data-weight-date="${h.dateKey}">
          <div class="history-main">
            <span class="history-date">${wDisp.toFixed(1)} ${wUnit}</span>
            <span class="history-metrics">${dStr}${h.note ? ` · ${escapeHtml(h.note)}` : ''}</span>
          </div>
          <button type="button" class="task-del-btn weight-del-btn" aria-label="Delete weight entry">&times;</button>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.weight-del-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dateKey = btn.closest('.history-item').dataset.weightDate;
      store.deleteWeightLog(dateKey);
      showToast('Weight entry deleted.');
    });
  });
}

// ==========================================
// MILESTONES, BADGES & CUSTOM CHALLENGES
// ==========================================

function renderBadgesAndChallenges() {
  const logs = store.getAllLogs();
  const settings = store.getSettings();
  const custom = store.getChallenges();
  const items = getBadgesAndChallenges(logs, settings, custom, toDateKey());

  const unlockedCount = items.filter((b) => b.unlocked).length;
  el('badgesUnlockedChip').textContent = `${unlockedCount} / ${items.length} unlocked`;

  const grid = el('badgesGrid');
  grid.innerHTML = items
    .map((b) => {
      const progressText = `${b.current} / ${b.target} ${b.unit}`.trim();
      return `
        <div class="badge-card ${b.unlocked ? 'is-unlocked' : ''}">
          <div class="badge-card-top">
            <span class="badge-tag-pill">${escapeHtml(b.tag)}</span>
            ${
              b.unlocked
                ? `<span class="badge-status-stamp">UNLOCKED</span>`
                : b.isCustom
                ? `<button type="button" class="task-del-btn challenge-del-btn" data-ch-id="${b.id}" aria-label="Delete challenge">&times;</button>`
                : `<span class="see-all-label">${b.percent}%</span>`
            }
          </div>
          <div class="badge-title">${escapeHtml(b.title)}</div>
          <p class="badge-desc">${escapeHtml(b.desc)}</p>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${b.percent}%"></div>
          </div>
          <div class="badge-progress-meta">
            <span>${escapeHtml(progressText)}</span>
            ${
              b.isCustom && b.unlocked
                ? `<button type="button" class="task-del-btn challenge-del-btn" data-ch-id="${b.id}" aria-label="Delete challenge">&times;</button>`
                : `<span>${b.percent}%</span>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  grid.querySelectorAll('.challenge-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.deleteChallenge(btn.dataset.chId);
      showToast('Custom challenge removed.');
    });
  });
}

// ==========================================
// WEEKLY WRAPPED INTERACTIVE FLASHCARDS
// ==========================================

function buildWrappedSlides(w) {
  const speedUnit = w.unit === 'mi' ? 'mph' : 'km/h';
  const elevUnit = w.unit === 'mi' ? 'ft' : 'm';

  let weightHeadline = '—';
  let weightSub = 'Log weight in Profile to track weekly trend';
  if (w.weightDeltaKg !== null) {
    const absDisp = displayWeight(Math.abs(w.weightDeltaKg), w.unit);
    const sign = w.weightDeltaKg > 0 ? '+' : w.weightDeltaKg < 0 ? '-' : '';
    weightHeadline = `${sign}${absDisp.toFixed(1)} ${w.weightUnit}`;
    weightSub = `Latest check-in: ${displayWeight(w.weightEndKg, w.unit).toFixed(1)} ${w.weightUnit}`;
  } else if (w.weightEndKg !== null) {
    weightHeadline = `${displayWeight(w.weightEndKg, w.unit).toFixed(1)} ${w.weightUnit}`;
    weightSub = '1 weigh-in logged this week';
  }

  return [
    {
      theme: 'wrapped-theme-yellow',
      html: `
        <div>
          <span class="wrapped-pill">PACEFLOW WRAPPED</span>
          <h3 class="wrapped-headline" style="margin-top:18px;">${escapeHtml(w.userName)}'s<br/>Weekly Recap</h3>
          <p class="wrapped-sub" style="margin-top:8px;">${escapeHtml(w.dateRangeLabel)}</p>
        </div>
        <div>
          <div class="wrapped-mega-num">${w.activeDays} / 7</div>
          <p class="wrapped-sub">Active days logged this week</p>
        </div>
        <div class="wrapped-mini-grid">
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Run Streak</span>
            <span class="wrapped-mini-val">${w.currentStreak} days</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Top Mood</span>
            <span class="wrapped-mini-val">${escapeHtml(w.topMood)}</span>
          </div>
        </div>
        <div class="wrapped-tap-hint">Tap flashcard to continue &rarr;</div>
      `
    },
    {
      theme: 'wrapped-theme-blue',
      html: `
        <div>
          <span class="wrapped-pill">CARD 2 · MILES LOGGED</span>
          <h3 class="wrapped-headline" style="margin-top:16px;">You kept moving.</h3>
        </div>
        <div>
          <div class="wrapped-mega-num">${w.totalDistDisplay.toFixed(1)} ${w.unit}</div>
          <p class="wrapped-sub">${w.totalRuns} ${w.totalRuns === 1 ? 'run' : 'runs'} completed · ${w.totalRestDays} rest ${w.totalRestDays === 1 ? 'day' : 'days'}</p>
        </div>
        <div class="wrapped-mini-grid">
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Longest Run</span>
            <span class="wrapped-mini-val">${w.longestRunDisplay > 0 ? `${w.longestRunDisplay.toFixed(1)} ${w.unit}` : '—'}</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Avg Speed</span>
            <span class="wrapped-mini-val">${w.avgSpeedDisplay > 0 ? `${w.avgSpeedDisplay.toFixed(1)} ${speedUnit}` : '—'}</span>
          </div>
          <div class="wrapped-mini-box" style="grid-column: 1 / -1;">
            <span class="wrapped-mini-label">Total Elevation Gain</span>
            <span class="wrapped-mini-val">+${w.totalElevDisplay} ${elevUnit}</span>
          </div>
        </div>
        <div class="wrapped-tap-hint">Tap for Tasks Execution &rarr;</div>
      `
    },
    {
      theme: 'wrapped-theme-lime',
      html: `
        <div>
          <span class="wrapped-pill">CARD 3 · EXECUTION</span>
          <h3 class="wrapped-headline" style="margin-top:16px;">Daily To-Do Discipline</h3>
        </div>
        <div>
          <div class="wrapped-mega-num">${w.avgTaskPct}%</div>
          <p class="wrapped-sub">Average End-of-Day completion score</p>
        </div>
        <div class="wrapped-mini-grid">
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Tasks Crushed</span>
            <span class="wrapped-mini-val">${w.tasksDoneTotal} / ${w.tasksCountTotal}</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">100% Perfect Days</span>
            <span class="wrapped-mini-val">${w.perfectTaskDays} days</span>
          </div>
        </div>
        <div class="wrapped-tap-hint">Tap for Spending &amp; Body &rarr;</div>
      `
    },
    {
      theme: 'wrapped-theme-coral',
      html: `
        <div>
          <span class="wrapped-pill">CARD 4 · MINDFUL SPEND &amp; BODY</span>
          <h3 class="wrapped-headline" style="margin-top:16px;">Where your money &amp; body went</h3>
        </div>
        <div>
          <div class="wrapped-mega-num">${formatCurrency(w.spendTotal, w.currency)}</div>
          <p class="wrapped-sub">${w.spendCount} ${w.spendCount === 1 ? 'expense' : 'expenses'} · ${w.necessaryPct}% Necessary · Top feeling: ${escapeHtml(w.topFeeling)}</p>
        </div>
        <div class="wrapped-mini-grid">
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Necessary Spend</span>
            <span class="wrapped-mini-val">${formatCurrency(w.spendNecessary, w.currency)}</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Weight Trend</span>
            <span class="wrapped-mini-val">${escapeHtml(weightHeadline)}</span>
          </div>
        </div>
        <p class="wrapped-sub" style="font-size:0.78rem;">${escapeHtml(weightSub)}</p>
        <div class="wrapped-tap-hint">Tap for Your 7 Named Days &rarr;</div>
      `
    },
    {
      theme: 'wrapped-theme-dark',
      html: `
        <div>
          <span class="wrapped-pill">CARD 5 · YOUR 7 CHAPTERS</span>
          <h3 class="wrapped-headline" style="margin-top:14px;">Every day, named.</h3>
        </div>
        <div class="wrapped-chapters-list">
          ${w.days
            .map((d) => {
              const label =
                d.dayName ||
                (d.runStatus === 'ran'
                  ? `Ran ${displayDistance(d.runDistKm, w.unit).toFixed(1)} ${w.unit}`
                  : d.taskPct !== null
                  ? `${d.taskPct}% tasks done`
                  : 'Quiet day');
              return `
                <div class="wrapped-chapter-row">
                  <span class="wrapped-chapter-day">${escapeHtml(d.weekday)}</span>
                  <span class="wrapped-chapter-name">${escapeHtml(label)}</span>
                  ${d.mood ? `<span class="wrapped-chapter-mood">${escapeHtml(d.mood)}</span>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="wrapped-tap-hint">Tap for Final Share Card &rarr;</div>
      `
    },
    {
      theme: 'wrapped-theme-paper',
      html: `
        <div>
          <span class="wrapped-pill">CARD 6 · THAT'S A WRAP</span>
          <h3 class="wrapped-headline" style="margin-top:14px;">Ready to share with friends?</h3>
          <p class="wrapped-sub" style="margin-top:4px;">${escapeHtml(w.dateRangeLabel)}</p>
        </div>
        <div class="wrapped-mini-grid">
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Distance</span>
            <span class="wrapped-mini-val">${w.totalDistDisplay.toFixed(1)} ${w.unit}</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Avg Tasks</span>
            <span class="wrapped-mini-val">${w.avgTaskPct}%</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Mindful Spend</span>
            <span class="wrapped-mini-val">${w.necessaryPct}% nec.</span>
          </div>
          <div class="wrapped-mini-box">
            <span class="wrapped-mini-label">Top Mood</span>
            <span class="wrapped-mini-val">${escapeHtml(w.topMood)}</span>
          </div>
        </div>
        <p class="wrapped-sub" style="font-size:0.84rem;">Tap <strong>Share PNG</strong> below to generate a crisp 1080&times;1920 story card for WhatsApp or Instagram.</p>
        <div class="wrapped-tap-hint">Tap flashcard to replay from Card 1 &#8635;</div>
      `
    }
  ];
}

function renderWrappedSlide() {
  if (!wrappedCache) return;
  const slides = buildWrappedSlides(wrappedCache);
  const total = slides.length;
  wrappedSlideIdx = ((wrappedSlideIdx % total) + total) % total;

  el('wrappedProgressBars').innerHTML = slides
    .map((_, idx) => {
      const cls = idx < wrappedSlideIdx ? 'is-done' : idx === wrappedSlideIdx ? 'is-active' : '';
      return `<div class="wrapped-seg ${cls}"><div class="wrapped-seg-fill"></div></div>`;
    })
    .join('');

  el('wrappedSlideCounter').textContent = `${wrappedSlideIdx + 1} / ${total}`;
  el('wrappedPrevBtn').disabled = wrappedSlideIdx === 0;
  el('wrappedNextBtn').textContent = wrappedSlideIdx === total - 1 ? 'Replay ↻' : 'Next →';

  const current = slides[wrappedSlideIdx];
  el('wrappedStage').innerHTML = `<div class="wrapped-card ${current.theme}">${current.html}</div>`;
}

function openWrappedModal() {
  wrappedCache = getWeeklyWrappedData(
    store.getAllLogs(),
    store.getSettings(),
    store.getProfile(),
    selectedDateKey
  );
  wrappedSlideIdx = 0;
  renderWrappedSlide();
  el('wrappedModal').classList.remove('hidden');
}

function closeWrappedModal() {
  el('wrappedModal').classList.add('hidden');
}

// ==========================================
// SHAREABLE BENTO CARD (1080x1920 PNG)
// ==========================================

function buildDailySharePayload() {
  const settings = store.getSettings();
  const profile = store.getProfile();
  const logs = store.getAllLogs();
  const unit = settings.unit || 'km';
  const currency = settings.currency || '₹';

  const dayLog = store.getDayLog(selectedDateKey);
  const tStats = getCompletionStats(dayLog.tasks || []);
  const sStats = getDaySpendSummary(dayLog.expenses || []);
  const streaks = calculateStreaks(logs, settings.weeklyRestAllowance ?? 1);

  let runHeadline = 'Rest / Off';
  let runSub = 'Recovery keeps streaks alive';
  if (dayLog.run?.status === 'ran') {
    const dist = displayDistance(dayLog.run.distanceKm, unit);
    runHeadline = dist > 0 ? `${dist.toFixed(1)} ${unit}` : 'Ran!';
    const parts = [];
    if (dayLog.run.paceMinPerKm) parts.push(`${formatPace(dayLog.run.paceMinPerKm, unit)} /${unit}`);
    if (dayLog.run.runType) parts.push(dayLog.run.runType);
    runSub = parts.join(' · ') || 'Run completed';
  } else if (dayLog.run?.status === 'rest') {
    runHeadline = 'Rest Day';
    runSub = 'Streak protected';
  }

  const spendHeadline = formatCurrency(sStats.total, currency);
  const spendSub =
    sStats.count > 0
      ? `${sStats.necessaryPct}% necessary · ${sStats.count} ${sStats.count === 1 ? 'item' : 'items'}`
      : 'No spend logged';

  const quote = getQuoteOfTheDay(selectedDateKey);
  const journal = dayLog.journal;

  return {
    userName: profile?.name?.trim() || 'PaceFlow Runner',
    dateLabel: parseDateKey(selectedDateKey).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    }),
    dayName: journal?.dayName || 'Showing Up Daily',
    mood: journal?.mood || '',
    taskPct: tStats.percent,
    taskSub: tStats.total > 0 ? `${tStats.completed} of ${tStats.total} completed` : 'No tasks logged',
    streak: streaks.current,
    bestStreak: streaks.best,
    runHeadline,
    runSub,
    spendHeadline,
    spendSub,
    noteLabel: journal?.content ? 'FROM MY DIARY' : 'DAILY MOTIVATION',
    noteText: journal?.content ? journal.content : `“${quote.text}” — ${quote.author}`
  };
}

function renderShareCardPreview(mode = shareCardMode) {
  shareCardMode = mode;
  document.querySelectorAll('.share-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.shareMode === mode);
  });

  const payload =
    mode === 'weekly'
      ? getWeeklyWrappedData(store.getAllLogs(), store.getSettings(), store.getProfile(), selectedDateKey)
      : buildDailySharePayload();

  lastShareDataUrl = renderBentoCardToDataURL(mode, payload);
  el('shareCardPreviewImg').src = lastShareDataUrl;
}

function openShareCardModal(mode = 'daily') {
  renderShareCardPreview(mode);
  el('shareCardModal').classList.remove('hidden');
}

function closeShareCardModal() {
  el('shareCardModal').classList.add('hidden');
}

function downloadLastShareCard() {
  if (!lastShareDataUrl) return;
  const a = document.createElement('a');
  a.href = lastShareDataUrl;
  a.download = `paceflow-${shareCardMode}-${selectedDateKey}.png`;
  a.click();
  showToast('Story PNG downloaded!');
}

async function nativeShareLastCard() {
  if (!lastShareDataUrl) return;
  try {
    const res = await fetch(lastShareDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `paceflow-${shareCardMode}-${selectedDateKey}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: shareCardMode === 'weekly' ? 'My PaceFlow Weekly Wrapped' : 'My PaceFlow Daily Card',
        text: 'Tracked with PaceFlow',
        files: [file]
      });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  downloadLastShareCard();
}

function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  el('headerProfileBtn').addEventListener('click', () => switchTab('profile'));
  el('openTasksTabBtn').addEventListener('click', () => switchTab('tasks'));
  el('openJournalTabBtn').addEventListener('click', () => switchTab('journal'));
  el('progressOpenProfileBtn').addEventListener('click', () => switchTab('profile'));

  // Digital Journal interactions
  document.querySelectorAll('#journalMoodPills .mood-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedJournalMood = selectedJournalMood === btn.dataset.mood ? '' : btn.dataset.mood;
      syncMoodPillsUI();
    });
  });

  el('journalContentInput').addEventListener('input', updateJournalWordCount);

  el('journalPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      draftJournalPhoto = await compressPhotoFile(file, 900, 0.72);
      syncJournalPhotoPreviewUI();
      showToast('Photo attached & compressed!');
    } catch (err) {
      showToast(err.message || 'Could not load photo.');
    }
    e.target.value = '';
  });

  el('removeJournalPhotoBtn').addEventListener('click', () => {
    draftJournalPhoto = '';
    syncJournalPhotoPreviewUI();
  });

  el('journalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const dayName = el('journalDayNameInput').value.trim();
    const content = el('journalContentInput').value.trim();
    if (!dayName && !content && !selectedJournalMood && !draftJournalPhoto) {
      showToast('Add a day name, note, mood, or photo first.');
      return;
    }
    isEditingJournal = false;
    store.setJournal(selectedDateKey, {
      dayName,
      mood: selectedJournalMood,
      content,
      photoDataUrl: draftJournalPhoto
    });
    showToast('Journal entry saved!');
  });

  const startEditJournal = () => {
    isEditingJournal = true;
    renderJournalView();
    el('journalDayNameInput').focus();
  };
  el('editJournalBtn').addEventListener('click', startEditJournal);
  el('journalReadEditBtn').addEventListener('click', startEditJournal);

  el('cancelJournalBtn').addEventListener('click', () => {
    isEditingJournal = false;
    renderJournalView();
  });

  const handleClearJournal = () => {
    if (confirm('Delete this journal entry?')) {
      isEditingJournal = false;
      store.clearJournal(selectedDateKey);
      showToast('Journal entry deleted.');
    }
  };
  el('clearJournalBtn').addEventListener('click', handleClearJournal);
  el('journalReadClearBtn').addEventListener('click', handleClearJournal);

  el('journalSearchInput').addEventListener('input', (e) => {
    journalSearchQuery = e.target.value;
    renderJournalArchive();
  });

  // Profile Edit toggle & save
  el('editProfileBtn').addEventListener('click', () => {
    isEditingProfile = !isEditingProfile;
    renderProfileView();
    if (isEditingProfile) el('profNameInput').focus();
  });

  el('cancelEditProfileBtn').addEventListener('click', () => {
    isEditingProfile = false;
    renderProfileView();
  });

  el('profileDetailsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const unit = store.getSettings().unit;
    const hVal = parseFloat(el('profHeightInput').value);
    const gVal = parseFloat(el('profGoalWeightInput').value);

    isEditingProfile = false;
    store.updateProfile({
      name: el('profNameInput').value.trim(),
      dob: el('profDobInput').value,
      heightCm: Number.isFinite(hVal) && hVal > 0 ? hVal : null,
      goalWeightKg: Number.isFinite(gVal) && gVal > 0 ? toKg(gVal, unit) : null,
      gender: el('profGenderSelect').value,
      activityLevel: el('profActivitySelect').value,
      fitnessGoal: el('profGoalSelect').value
    });
    showToast('Profile updated!');
  });

  // Weight log save
  el('weightLogForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const unit = store.getSettings().unit;
    const dateKey = el('weightDateInput').value || toDateKey();
    const wVal = parseFloat(el('weightValInput').value);
    if (!Number.isFinite(wVal) || wVal <= 0) {
      showToast('Enter a valid weight.');
      return;
    }
    const wKg = toKg(wVal, unit);
    const note = el('weightNoteInput').value.trim();
    store.setWeightLog(dateKey, wKg, note);
    el('weightValInput').value = '';
    el('weightNoteInput').value = '';
    showToast('Weight logged! Graph updated.');
  });

  // Motivational Quote actions
  el('openQuoteBtn').addEventListener('click', () => openQuoteModal(true));
  el('shuffleBannerQuoteBtn').addEventListener('click', () => {
    renderQuoteUI(getRandomQuote(currentQuote?.text));
  });
  el('shuffleQuoteBtn').addEventListener('click', () => {
    renderQuoteUI(getRandomQuote(currentQuote?.text));
  });
  el('dismissQuoteBtn').addEventListener('click', closeQuoteModal);
  el('quoteBackdrop').addEventListener('click', closeQuoteModal);

  // Theme toggle
  el('themeToggleBtn').addEventListener('click', () => {
    const next = store.getSettings().theme === 'dark' ? 'light' : 'dark';
    store.updateSettings({ theme: next });
    applyTheme(next);
  });

  // Date navigation
  const goToday = () => setSelectedDate(toDateKey());
  const goPrev = () => setSelectedDate(addDays(selectedDateKey, -1));
  const goNext = () => setSelectedDate(addDays(selectedDateKey, 1));

  el('jumpTodayBtn').addEventListener('click', goToday);
  el('prevDayBtn').addEventListener('click', goPrev);
  el('nextDayBtn').addEventListener('click', goNext);
  el('tasksTodayBtn').addEventListener('click', goToday);
  el('tasksPrevDayBtn').addEventListener('click', goPrev);
  el('tasksNextDayBtn').addEventListener('click', goNext);
  el('journalTodayBtn').addEventListener('click', goToday);
  el('journalPrevDayBtn').addEventListener('click', goPrev);
  el('journalNextDayBtn').addEventListener('click', goNext);

  el('datePicker').addEventListener('change', (e) => {
    if (e.target.value) setSelectedDate(e.target.value);
  });

  // Quick Task Add
  el('quickTaskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = el('quickTaskInput');
    const title = input.value.trim();
    if (!title) return;
    store.addTask(selectedDateKey, { title, category: 'Focus', priority: 'normal' });
    input.value = '';
    showToast('Task added!');
  });

  // Full Task Builder
  el('fullTaskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const titleInput = el('taskTitleInput');
    const title = titleInput.value.trim();
    if (!title) return;

    const category = el('taskCategoryInput').value.trim() || 'General';
    const priority = el('taskPrioritySelect').value;
    const makeRecurring = el('taskRecurringCheck').checked;

    store.addTask(selectedDateKey, { title, category, priority, makeRecurring });
    titleInput.value = '';
    el('taskRecurringCheck').checked = false;
    showToast(makeRecurring ? 'Daily recurring task added!' : 'Custom task added!');
  });

  // Carry over unfinished tasks
  el('carryOverBtn').addEventListener('click', () => {
    const prevKey = addDays(selectedDateKey, -1);
    const added = store.carryOverUnfinished(prevKey, selectedDateKey);
    if (added > 0) {
      showToast(`Carried over ${added} unfinished task${added === 1 ? '' : 's'}.`);
    } else {
      showToast('No unfinished tasks from the previous day.');
    }
  });

  // Task filters
  document.querySelectorAll('.task-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      taskFilter = btn.dataset.taskFilter;
      document.querySelectorAll('.task-filter-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      renderTasksView();
    });
  });

  // Heatmap mode toggle
  document.querySelectorAll('.heatmap-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      heatmapMode = btn.dataset.hm;
      document.querySelectorAll('.heatmap-mode-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      renderHeatmap();
    });
  });

  // Running status buttons
  el('btnStatusRan').addEventListener('click', () => {
    const existing = store.getRunLog(selectedDateKey);
    populateForm(existing);
    isEditingForm = true;
    renderSelectedDay();
    el('inputDistance').focus();
  });

  el('btnStatusRest').addEventListener('click', () => {
    store.setRunLog(selectedDateKey, { status: 'rest' });
    isEditingForm = false;
    showToast('Rest day logged — streak protected.');
  });

  el('btnStatusMissed').addEventListener('click', () => {
    store.setRunLog(selectedDateKey, { status: 'missed' });
    isEditingForm = false;
    showToast('Day marked as no run.');
  });

  // Live run metrics
  el('inputDistance').addEventListener('input', () => {
    speedManuallyEdited = false;
    updateLiveMetrics();
  });
  el('inputDuration').addEventListener('input', () => {
    speedManuallyEdited = false;
    updateLiveMetrics();
  });
  el('inputSpeed').addEventListener('input', () => {
    speedManuallyEdited = el('inputSpeed').value.trim() !== '';
    updateLiveMetrics();
  });

  // Run form save
  el('runForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const unit = store.getSettings().unit;
    const distVal = parseFloat(el('inputDistance').value);
    const durMins = parseDurationToMinutes(el('inputDuration').value);
    const spdVal = parseFloat(el('inputSpeed').value);
    const elevVal = parseFloat(el('inputElevation').value);

    const distKm = Number.isFinite(distVal) && distVal > 0 ? toKm(distVal, unit) : null;
    const spdKmh =
      Number.isFinite(spdVal) && spdVal > 0
        ? unit === 'mi'
          ? spdVal * 1.60934
          : spdVal
        : null;
    const elevM = Number.isFinite(elevVal) && elevVal >= 0 ? toMeters(elevVal, unit) : null;

    const metrics = computeMetrics({
      distanceKm: distKm,
      durationMins: durMins,
      speedKmh: spdKmh
    });

    store.setRunLog(selectedDateKey, {
      status: 'ran',
      distanceKm: metrics.distanceKm,
      durationMins: metrics.durationMins,
      speedKmh: metrics.speedKmh,
      paceMinPerKm: metrics.paceMinPerKm,
      elevationM: elevM,
      runType: el('inputRunType').value,
      notes: el('inputNotes').value.trim()
    });

    isEditingForm = false;
    showToast('Run saved! Streak updated.');
  });

  el('cancelFormBtn').addEventListener('click', () => {
    isEditingForm = false;
    renderSelectedDay();
  });

  el('editRunBtn').addEventListener('click', () => {
    populateForm(store.getRunLog(selectedDateKey));
    isEditingForm = true;
    renderSelectedDay();
  });

  const handleClearRun = () => {
    store.clearRunLog(selectedDateKey);
    isEditingForm = false;
    showToast('Run entry cleared.');
  };
  el('clearDayBtn').addEventListener('click', handleClearRun);
  el('clearLoggedBtn').addEventListener('click', handleClearRun);

  // History filters
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      historyFilter = btn.dataset.filter;
      document.querySelectorAll('.filter-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      renderHistoryView();
    });
  });

  // Settings modal
  const openSettings = () => {
    const s = store.getSettings();
    el('settingShowQuoteOnOpen').checked = s.showQuoteOnOpen !== false;
    el('settingUnit').value = s.unit;
    el('settingCurrency').value = s.currency || '₹';
    el('settingWeeklyTarget').value = s.weeklyRunTarget;
    el('settingRestAllowance').value = s.weeklyRestAllowance;
    el('settingsModal').classList.remove('hidden');
  };
  const closeSettings = () => el('settingsModal').classList.add('hidden');

  el('settingsBtn').addEventListener('click', openSettings);
  el('closeSettingsBtn').addEventListener('click', closeSettings);
  el('settingsBackdrop').addEventListener('click', closeSettings);

  el('settingShowQuoteOnOpen').addEventListener('change', (e) => {
    store.updateSettings({ showQuoteOnOpen: e.target.checked });
  });

  el('settingUnit').addEventListener('change', (e) => {
    store.updateSettings({ unit: e.target.value });
    updateUnitLabels(e.target.value);
    showToast(`Units set to ${e.target.value === 'mi' ? 'Imperial' : 'Metric'}`);
  });

  el('settingCurrency').addEventListener('change', (e) => {
    store.updateSettings({ currency: e.target.value });
    showToast(`Currency set to ${e.target.value}`);
  });

  // --- Mindful Spending Events ---
  el('openSpendTabBtn').addEventListener('click', () => switchTab('spend'));
  el('progressOpenSpendBtn').addEventListener('click', () => switchTab('spend'));
  el('spendPrevDayBtn').addEventListener('click', () => selectDate(addDays(selectedDateKey, -1)));
  el('spendNextDayBtn').addEventListener('click', () => selectDate(addDays(selectedDateKey, 1)));
  el('spendTodayBtn').addEventListener('click', () => selectDate(toDateKey()));

  el('btnSpendNecessary').addEventListener('click', () => {
    spendNecessary = true;
    syncSpendControlsUI();
  });
  el('btnSpendUnnecessary').addEventListener('click', () => {
    spendNecessary = false;
    syncSpendControlsUI();
  });

  document.querySelectorAll('#spendFeelingPills .feeling-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSpendFeeling = btn.dataset.feeling;
      syncSpendControlsUI();
    });
  });

  el('spendForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = Number(el('spendAmountInput').value);
    const place = el('spendPlaceInput').value.trim();
    const category = el('spendCategoryInput').value.trim() || 'Other';
    const note = el('spendNoteInput').value.trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Enter a valid amount greater than 0.');
      return;
    }
    if (!place) {
      showToast('Enter where you spent it.');
      return;
    }

    store.addExpense(selectedDateKey, {
      amount,
      place,
      category,
      necessary: spendNecessary,
      feeling: selectedSpendFeeling,
      note
    });

    el('spendAmountInput').value = '';
    el('spendPlaceInput').value = '';
    el('spendNoteInput').value = '';
    showToast('Expense logged!');
  });

  document.querySelectorAll('.spend-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      spendFilter = btn.dataset.spendFilter;
      document.querySelectorAll('.spend-filter-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderSpendView();
    });
  });

  el('settingWeeklyTarget').addEventListener('change', (e) => {
    const v = Math.min(7, Math.max(1, Number(e.target.value) || 6));
    e.target.value = v;
    store.updateSettings({ weeklyRunTarget: v });
  });

  el('settingRestAllowance').addEventListener('change', (e) => {
    const v = Math.min(3, Math.max(0, Number(e.target.value) || 0));
    e.target.value = v;
    store.updateSettings({ weeklyRestAllowance: v });
  });

  // Load Demo Data (for quick testing / friend previews)
  el('loadDemoBtn').addEventListener('click', () => {
    if (confirm('Load 7 days of sample runs, tasks, weight logs, and named journal chapters? (Replaces current local data)')) {
      store.loadDemoData();
      isEditingForm = false;
      isEditingJournal = false;
      isEditingProfile = false;
      closeSettings();
      showToast('Demo data loaded! Explore all tabs.');
    }
  });

  // Export JSON
  el('exportBtn').addEventListener('click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paceflow-backup-${toDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported.');
  });

  // Import JSON
  el('importInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      store.importJSON(text);
      showToast('Backup imported successfully.');
      closeSettings();
    } catch (err) {
      showToast(err.message || 'Could not import file.');
    }
    e.target.value = '';
  });

  // --- Weekly Wrapped Flashcards Events ---
  el('openWrappedBtn').addEventListener('click', openWrappedModal);
  el('closeWrappedBtn').addEventListener('click', closeWrappedModal);
  el('wrappedBackdrop').addEventListener('click', closeWrappedModal);

  el('wrappedStage').addEventListener('click', () => {
    wrappedSlideIdx += 1;
    renderWrappedSlide();
  });

  el('wrappedPrevBtn').addEventListener('click', () => {
    if (wrappedSlideIdx > 0) {
      wrappedSlideIdx -= 1;
      renderWrappedSlide();
    }
  });

  el('wrappedNextBtn').addEventListener('click', () => {
    wrappedSlideIdx += 1;
    renderWrappedSlide();
  });

  el('wrappedShareBtn').addEventListener('click', () => {
    closeWrappedModal();
    openShareCardModal('weekly');
  });

  document.addEventListener('keydown', (e) => {
    if (el('wrappedModal').classList.contains('hidden')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      wrappedSlideIdx += 1;
      renderWrappedSlide();
    } else if (e.key === 'ArrowLeft') {
      if (wrappedSlideIdx > 0) {
        wrappedSlideIdx -= 1;
        renderWrappedSlide();
      }
    } else if (e.key === 'Escape') {
      closeWrappedModal();
    }
  });

  // --- Shareable Bento Card Events ---
  el('openShareCardBtn').addEventListener('click', () => openShareCardModal('daily'));
  el('closeShareCardBtn').addEventListener('click', closeShareCardModal);
  el('shareCardBackdrop').addEventListener('click', closeShareCardModal);
  el('downloadShareCardBtn').addEventListener('click', downloadLastShareCard);
  el('nativeShareCardBtn').addEventListener('click', nativeShareLastCard);

  document.querySelectorAll('.share-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => renderShareCardPreview(btn.dataset.shareMode));
  });

  // --- Custom Challenges Events (Profile) ---
  el('toggleChallengeFormBtn').addEventListener('click', () => {
    el('challengeForm').classList.toggle('hidden');
  });

  el('cancelChallengeBtn').addEventListener('click', () => {
    el('challengeForm').classList.add('hidden');
  });

  el('challengeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el('challengeTitleInput').value.trim();
    const metric = el('challengeMetricSelect').value;
    const target = Number(el('challengeTargetInput').value);
    if (!title || !Number.isFinite(target) || target <= 0) {
      showToast('Enter a challenge name and positive target.');
      return;
    }
    store.addChallenge({ title, metric, target });
    el('challengeTitleInput').value = '';
    el('challengeForm').classList.add('hidden');
    showToast('Custom challenge added!');
  });

  // Reset all
  el('resetAllBtn').addEventListener('click', () => {
    if (confirm('Delete all locally stored tasks, runs, and settings?')) {
      store.resetAll();
      isEditingForm = false;
      closeSettings();
      showToast('All local data cleared.');
    }
  });
}

function renderCloudStatusUI(st = getCloudStatus()) {
  const dot = el('cloudStatusDot');
  dot.className = `cloud-status-dot is-${st.state}`;

  const badge = el('cloudModalBadge');
  const sub = el('cloudModalSub');
  const errBox = el('cloudErrorBox');
  const signedInView = el('cloudSignedInView');
  const authView = el('cloudAuthView');
  const cfgForm = el('firebaseConfigForm');

  if (st.error) {
    errBox.textContent = st.error;
    errBox.classList.remove('hidden');
  } else {
    errBox.classList.add('hidden');
  }

  if (!st.configured) {
    badge.textContent = 'LOCAL ONLY';
    sub.textContent = 'Paste a Firebase Web Config below to enable real-time sync';
    signedInView.classList.add('hidden');
    authView.classList.add('hidden');
    cfgForm.classList.remove('hidden');
  } else if (st.user) {
    badge.textContent = st.state === 'syncing' ? 'SYNCING...' : st.state === 'error' ? 'SYNC ERROR' : 'CLOUD SYNCED';
    sub.textContent = 'Your laptop & phone stay synced automatically';
    el('cloudUserEmail').textContent = st.user.email || st.user.displayName;
    el('cloudLastSynced').textContent = st.lastSyncedAt
      ? new Date(st.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Connected';
    signedInView.classList.remove('hidden');
    authView.classList.add('hidden');
  } else {
    badge.textContent = st.state === 'connecting' ? 'CONNECTING...' : 'SIGN IN READY';
    sub.textContent = 'Sign in with Google or Email to sync across devices';
    signedInView.classList.add('hidden');
    authView.classList.remove('hidden');
  }
}

function bindCloudEvents() {
  const openCloud = () => {
    const cfg = store.getSettings().firebaseConfig;
    if (cfg) {
      el('firebaseConfigInput').value = JSON.stringify(cfg, null, 2);
    }
    renderCloudStatusUI();
    el('cloudModal').classList.remove('hidden');
  };
  const closeCloud = () => el('cloudModal').classList.add('hidden');

  el('cloudSyncBtn').addEventListener('click', openCloud);
  el('closeCloudBtn').addEventListener('click', closeCloud);
  el('cloudBackdrop').addEventListener('click', closeCloud);

  el('toggleCloudConfigBtn').addEventListener('click', () => {
    el('firebaseConfigForm').classList.toggle('hidden');
  });

  el('firebaseConfigForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = el('firebaseConfigInput').value.trim();
    if (!raw) {
      showToast('Paste your Firebase config JSON first.');
      return;
    }
    try {
      // Allow both strict JSON and JS object snippet copied from Firebase Console
      const normalized = raw
        .replace(/const\s+firebaseConfig\s*=\s*/i, '')
        .replace(/;\s*$/, '')
        .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
        .replace(/'/g, '"');
      const parsed = JSON.parse(normalized);
      if (!parsed.apiKey || !parsed.projectId) {
        throw new Error('Config must include apiKey and projectId.');
      }
      store.updateSettings({ firebaseConfig: parsed });
      el('firebaseConfigForm').classList.add('hidden');
      const ok = await cloudSync.init(parsed);
      if (ok) showToast('Firebase connected! You can now sign in.');
    } catch (err) {
      showToast(err.message || 'Invalid Firebase config JSON.');
    }
  });

  el('clearFirebaseConfigBtn').addEventListener('click', async () => {
    await cloudSync.signOutUser();
    store.updateSettings({ firebaseConfig: null });
    el('firebaseConfigInput').value = '';
    await cloudSync.init(null);
    showToast('Disconnected from Firebase (local mode active).');
  });

  el('cloudGoogleBtn').addEventListener('click', async () => {
    try {
      await cloudSync.signInWithGoogle();
      showToast('Signed in with Google!');
    } catch (err) {
      showToast(err?.message || 'Google sign-in failed.');
    }
  });

  el('cloudEmailForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = el('cloudEmailInput').value.trim();
    const pass = el('cloudPasswordInput').value;
    try {
      await cloudSync.signInWithEmail(email, pass);
      el('cloudPasswordInput').value = '';
      showToast('Signed in!');
    } catch (err) {
      showToast(err?.message || 'Sign-in failed. Check email & password.');
    }
  });

  el('cloudEmailSignUpBtn').addEventListener('click', async () => {
    const email = el('cloudEmailInput').value.trim();
    const pass = el('cloudPasswordInput').value;
    if (!email || pass.length < 6) {
      showToast('Enter a valid email and 6+ character password.');
      return;
    }
    try {
      await cloudSync.signUpWithEmail(email, pass);
      el('cloudPasswordInput').value = '';
      showToast('Account created & synced!');
    } catch (err) {
      showToast(err?.message || 'Could not create account.');
    }
  });

  el('cloudPushNowBtn').addEventListener('click', async () => {
    const ok = await cloudSync.pushNow();
    showToast(ok ? 'Pushed latest data to cloud!' : 'Push failed.');
  });

  el('cloudPullNowBtn').addEventListener('click', async () => {
    const ok = await cloudSync.pullNow();
    showToast(ok ? 'Pulled latest cloud data!' : 'No cloud backup found yet.');
  });

  el('cloudSignOutBtn').addEventListener('click', async () => {
    await cloudSync.signOutUser();
    showToast('Signed out.');
  });
}

function init() {
  const settings = store.getSettings();
  applyTheme(settings.theme);
  updateUnitLabels(settings.unit);

  store.syncRecurringForDate(selectedDateKey);
  bindEvents();
  bindCloudEvents();

  // Attach real-time Firebase Cloud Sync manager
  cloudSync.attachStore(store);
  store.onCloudPush = () => cloudSync.schedulePush();
  subscribeCloudStatus(renderCloudStatusUI);
  const initialFbCfg = resolveFirebaseConfig(settings.firebaseConfig);
  if (initialFbCfg) {
    cloudSync.init(initialFbCfg);
  }

  store.subscribe(() => {
    const s = store.getSettings();
    applyTheme(s.theme);
    updateUnitLabels(s.unit);
    renderAll();
  });

  // Initialize quote & show on-open motivational popup
  renderQuoteUI(getQuoteOfTheDay(selectedDateKey));
  if (settings.showQuoteOnOpen !== false) {
    openQuoteModal(false);
  }

  renderAll();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
