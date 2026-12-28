/**
 * store.js — Centralized multi-module data layer keyed by YYYY-MM-DD (local time).
 * Supports Profile + Weight Logs, Running, Custom To-Do Tasks (+ Daily Recurring Templates).
 * Persists immediately to localStorage and exposes hooks for Firebase Firestore sync.
 */

const STORAGE_KEY = 'paceflow_data_v1';

export function toDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateKey, delta) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function getWeekStart(dateKey) {
  const d = parseDateKey(dateKey);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toDateKey(d);
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultState() {
  return {
    version: 4,
    lastModifiedAt: null,
    profile: {
      name: '',
      dob: '',
      heightCm: null,
      goalWeightKg: null,
      gender: '',
      activityLevel: 'Active',
      fitnessGoal: 'Improve Endurance'
    },
    settings: {
      theme: 'light',
      unit: 'km',
      currency: '₹',
      weeklyRunTarget: 6,
      weeklyRestAllowance: 1,
      showQuoteOnOpen: true,
      firebaseConfig: null
    },
    recurringTasks: [],
    challenges: [],
    logs: {}
  };
}

class Store {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
    this.onCloudPush = null;
    this.syncStatus = this.state.settings.firebaseConfig ? 'configured' : 'local';
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getDefaultState();
      const parsed = JSON.parse(raw);
      return {
        ...getDefaultState(),
        ...parsed,
        profile: {
          ...getDefaultState().profile,
          ...(parsed.profile || {})
        },
        settings: {
          ...getDefaultState().settings,
          ...(parsed.settings || {})
        },
        recurringTasks: Array.isArray(parsed.recurringTasks) ? parsed.recurringTasks : [],
        challenges: Array.isArray(parsed.challenges) ? parsed.challenges : [],
        logs: parsed.logs || {}
      };
    } catch {
      return getDefaultState();
    }
  }

  save() {
    this.state.lastModifiedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('Failed to save to localStorage:', err);
    }
    this.emit();
    this.queueCloudSync();
  }

  applyRemoteState(remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return;
    const localFbCfg = this.state.settings?.firebaseConfig || null;
    this.state = {
      ...getDefaultState(),
      ...remoteState,
      profile: {
        ...getDefaultState().profile,
        ...(remoteState.profile || {})
      },
      settings: {
        ...getDefaultState().settings,
        ...(remoteState.settings || {}),
        firebaseConfig: localFbCfg || remoteState.settings?.firebaseConfig || null
      },
      recurringTasks: Array.isArray(remoteState.recurringTasks) ? remoteState.recurringTasks : [],
      challenges: Array.isArray(remoteState.challenges) ? remoteState.challenges : [],
      logs: remoteState.logs || {}
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('Failed to persist remote state:', err);
    }
    this.emit();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    this.listeners.forEach((fn) => fn(this.state));
  }

  // --- Profile & Weight Module ---

  getProfile() {
    return this.state.profile || getDefaultState().profile;
  }

  updateProfile(partial) {
    this.state.profile = { ...this.getProfile(), ...partial };
    this.save();
  }

  getWeightLog(dateKey) {
    return this.state.logs[dateKey]?.weight || null;
  }

  setWeightLog(dateKey, weightKg, note = '') {
    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    this.state.logs[dateKey].weight = {
      weightKg: Number(Number(weightKg).toFixed(2)),
      note: String(note || '').trim(),
      updatedAt: new Date().toISOString()
    };
    this.save();
  }

  deleteWeightLog(dateKey) {
    if (!this.state.logs[dateKey]) return;
    delete this.state.logs[dateKey].weight;
    this.cleanupDay(dateKey);
    this.save();
  }

  // --- Settings ---

  getSettings() {
    return this.state.settings;
  }

  updateSettings(partial) {
    this.state.settings = { ...this.state.settings, ...partial };
    this.syncStatus = this.state.settings.firebaseConfig ? 'configured' : 'local';
    this.save();
  }

  getDayLog(dateKey) {
    return this.state.logs[dateKey] || {};
  }

  // --- Running Module ---

  getRunLog(dateKey) {
    return this.state.logs[dateKey]?.run || null;
  }

  setRunLog(dateKey, runData) {
    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    this.state.logs[dateKey].run = {
      ...runData,
      updatedAt: new Date().toISOString()
    };
    this.save();
  }

  clearRunLog(dateKey) {
    if (!this.state.logs[dateKey]) return;
    delete this.state.logs[dateKey].run;
    this.cleanupDay(dateKey);
    this.save();
  }

  // --- Digital Journal Module ---

  getJournal(dateKey) {
    return this.state.logs[dateKey]?.journal || null;
  }

  setJournal(dateKey, { dayName = '', mood = '', content = '', photoDataUrl = '' }) {
    const cleanName = String(dayName || '').trim();
    const cleanMood = String(mood || '').trim();
    const cleanContent = String(content || '').trim();
    const cleanPhoto = typeof photoDataUrl === 'string' && photoDataUrl.startsWith('data:image/') ? photoDataUrl : '';

    if (!cleanName && !cleanMood && !cleanContent && !cleanPhoto) {
      this.clearJournal(dateKey);
      return;
    }

    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    this.state.logs[dateKey].journal = {
      dayName: cleanName,
      mood: cleanMood,
      content: cleanContent,
      photoDataUrl: cleanPhoto,
      updatedAt: new Date().toISOString()
    };
    this.save();
  }

  clearJournal(dateKey) {
    if (!this.state.logs[dateKey]) return;
    delete this.state.logs[dateKey].journal;
    this.cleanupDay(dateKey);
    this.save();
  }

  // --- Spending Tracker Module ---

  getExpenses(dateKey) {
    return this.state.logs[dateKey]?.expenses || [];
  }

  addExpense(dateKey, { amount, place, category = 'Food', necessary = true, feeling = 'Worth It', note = '' }) {
    const numAmt = Number(amount);
    const cleanPlace = String(place || '').trim();
    if (!Number.isFinite(numAmt) || numAmt <= 0 || !cleanPlace) return null;

    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    if (!Array.isArray(this.state.logs[dateKey].expenses)) {
      this.state.logs[dateKey].expenses = [];
    }

    const expense = {
      id: makeId('exp'),
      amount: Number(numAmt.toFixed(2)),
      place: cleanPlace,
      category: String(category || 'Other').trim() || 'Other',
      necessary: Boolean(necessary),
      feeling: String(feeling || 'Neutral').trim(),
      note: String(note || '').trim(),
      createdAt: new Date().toISOString()
    };

    this.state.logs[dateKey].expenses.push(expense);
    this.save();
    return expense;
  }

  deleteExpense(dateKey, expenseId) {
    const day = this.state.logs[dateKey];
    if (!day || !Array.isArray(day.expenses)) return;
    day.expenses = day.expenses.filter((e) => e.id !== expenseId);
    this.cleanupDay(dateKey);
    this.save();
  }

  // --- Custom Challenges & Milestones ---

  getChallenges() {
    return this.state.challenges || [];
  }

  addChallenge({ title, metric = 'month_dist', target = 50 }) {
    const cleanTitle = String(title || '').trim();
    const numTarget = Number(target);
    if (!cleanTitle || !Number.isFinite(numTarget) || numTarget <= 0) return null;
    if (!Array.isArray(this.state.challenges)) this.state.challenges = [];
    const ch = {
      id: makeId('ch'),
      title: cleanTitle,
      metric,
      target: numTarget,
      createdAt: new Date().toISOString()
    };
    this.state.challenges.push(ch);
    this.save();
    return ch;
  }

  deleteChallenge(challengeId) {
    this.state.challenges = (this.state.challenges || []).filter((c) => c.id !== challengeId);
    this.save();
  }

  // --- Custom To-Do Module ---

  getRecurringTasks() {
    return this.state.recurringTasks || [];
  }

  addRecurringTask({ title, category = 'General', priority = 'normal' }) {
    const rec = {
      id: makeId('rec'),
      title: title.trim(),
      category: category.trim() || 'General',
      priority,
      createdAt: new Date().toISOString()
    };
    this.state.recurringTasks.push(rec);
    this.save();
    return rec;
  }

  deleteRecurringTask(recId) {
    this.state.recurringTasks = this.state.recurringTasks.filter((r) => r.id !== recId);
    this.save();
  }

  syncRecurringForDate(dateKey) {
    const recurring = this.getRecurringTasks();
    if (recurring.length === 0) return;

    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    if (!Array.isArray(this.state.logs[dateKey].tasks)) {
      this.state.logs[dateKey].tasks = [];
    }
    if (!Array.isArray(this.state.logs[dateKey].dismissedRecurring)) {
      this.state.logs[dateKey].dismissedRecurring = [];
    }

    const existingRecIds = new Set(
      this.state.logs[dateKey].tasks.map((t) => t.recurringId).filter(Boolean)
    );
    const dismissed = new Set(this.state.logs[dateKey].dismissedRecurring);

    let added = false;
    recurring.forEach((rec) => {
      if (!existingRecIds.has(rec.id) && !dismissed.has(rec.id)) {
        this.state.logs[dateKey].tasks.push({
          id: makeId('task'),
          title: rec.title,
          category: rec.category,
          priority: rec.priority,
          done: false,
          recurringId: rec.id,
          createdAt: new Date().toISOString()
        });
        added = true;
      }
    });

    if (added) {
      this.save();
    }
  }

  getTasks(dateKey) {
    return this.state.logs[dateKey]?.tasks || [];
  }

  addTask(dateKey, { title, category = 'General', priority = 'normal', makeRecurring = false }) {
    const cleanTitle = title.trim();
    if (!cleanTitle) return null;

    let recurringId = null;
    if (makeRecurring) {
      const rec = {
        id: makeId('rec'),
        title: cleanTitle,
        category: category.trim() || 'General',
        priority,
        createdAt: new Date().toISOString()
      };
      this.state.recurringTasks.push(rec);
      recurringId = rec.id;
    }

    if (!this.state.logs[dateKey]) {
      this.state.logs[dateKey] = {};
    }
    if (!Array.isArray(this.state.logs[dateKey].tasks)) {
      this.state.logs[dateKey].tasks = [];
    }

    const task = {
      id: makeId('task'),
      title: cleanTitle,
      category: category.trim() || 'General',
      priority,
      done: false,
      recurringId,
      createdAt: new Date().toISOString()
    };

    this.state.logs[dateKey].tasks.push(task);
    this.save();
    return task;
  }

  toggleTask(dateKey, taskId) {
    const tasks = this.state.logs[dateKey]?.tasks;
    if (!Array.isArray(tasks)) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    task.completedAt = task.done ? new Date().toISOString() : null;
    this.save();
  }

  deleteTask(dateKey, taskId) {
    const day = this.state.logs[dateKey];
    if (!day || !Array.isArray(day.tasks)) return;
    const target = day.tasks.find((t) => t.id === taskId);
    if (target?.recurringId) {
      if (!Array.isArray(day.dismissedRecurring)) day.dismissedRecurring = [];
      if (!day.dismissedRecurring.includes(target.recurringId)) {
        day.dismissedRecurring.push(target.recurringId);
      }
    }
    day.tasks = day.tasks.filter((t) => t.id !== taskId);
    this.cleanupDay(dateKey);
    this.save();
  }

  carryOverUnfinished(fromDateKey, toDateKeyStr) {
    const prevTasks = this.getTasks(fromDateKey).filter((t) => !t.done);
    if (prevTasks.length === 0) return 0;

    if (!this.state.logs[toDateKeyStr]) {
      this.state.logs[toDateKeyStr] = {};
    }
    if (!Array.isArray(this.state.logs[toDateKeyStr].tasks)) {
      this.state.logs[toDateKeyStr].tasks = [];
    }

    const existingTitles = new Set(
      this.state.logs[toDateKeyStr].tasks.map((t) => t.title.toLowerCase())
    );

    let count = 0;
    prevTasks.forEach((t) => {
      if (!existingTitles.has(t.title.toLowerCase())) {
        this.state.logs[toDateKeyStr].tasks.push({
          id: makeId('task'),
          title: t.title,
          category: t.category || 'General',
          priority: t.priority || 'normal',
          done: false,
          recurringId: null,
          createdAt: new Date().toISOString()
        });
        count += 1;
      }
    });

    if (count > 0) this.save();
    return count;
  }

  cleanupDay(dateKey) {
    const day = this.state.logs[dateKey];
    if (!day) return;
    const hasRun = Boolean(day.run);
    const hasWeight = Boolean(day.weight);
    const hasJournal = Boolean(day.journal);
    const hasTasks = Array.isArray(day.tasks) && day.tasks.length > 0;
    const hasExpenses = Array.isArray(day.expenses) && day.expenses.length > 0;
    const hasDismissed = Array.isArray(day.dismissedRecurring) && day.dismissedRecurring.length > 0;
    if (!hasRun && !hasWeight && !hasJournal && !hasTasks && !hasExpenses && !hasDismissed) {
      delete this.state.logs[dateKey];
    }
  }

  getAllLogs() {
    return this.state.logs;
  }

  exportJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.logs) {
      throw new Error('Invalid PaceFlow backup format.');
    }
    this.state = {
      ...getDefaultState(),
      ...parsed,
      profile: {
        ...getDefaultState().profile,
        ...(parsed.profile || {})
      },
      settings: {
        ...getDefaultState().settings,
        ...(parsed.settings || {})
      },
      recurringTasks: Array.isArray(parsed.recurringTasks) ? parsed.recurringTasks : [],
      challenges: Array.isArray(parsed.challenges) ? parsed.challenges : [],
      logs: parsed.logs
    };
    this.save();
  }

  resetAll() {
    this.state = getDefaultState();
    this.save();
  }

  loadDemoData() {
    const today = toDateKey();
    const base = getDefaultState();
    base.profile = {
      name: 'Alex',
      dob: '2001-06-15',
      heightCm: 176,
      goalWeightKg: 70,
      gender: 'Male',
      activityLevel: 'Active',
      fitnessGoal: 'Improve Endurance'
    };
    base.recurringTasks = [
      { id: makeId('rec'), title: 'Drink 3L water', category: 'Health', priority: 'normal', createdAt: new Date().toISOString() },
      { id: makeId('rec'), title: 'Read 15 pages', category: 'Focus', priority: 'low', createdAt: new Date().toISOString() }
    ];
    base.challenges = [
      { id: makeId('ch'), title: 'Run 30 km this month', metric: 'month_dist', target: 30, createdAt: new Date().toISOString() },
      { id: makeId('ch'), title: 'Complete 20 tasks this month', metric: 'month_tasks', target: 20, createdAt: new Date().toISOString() }
    ];

    const demoDays = [
      { offset: -6, run: { status: 'ran', distanceKm: 4.2, durationMins: 25, speedKmh: 10.1, paceMinPerKm: 5.95, elevationM: 32, runType: 'Easy', notes: 'Crisp morning loop.' }, weight: 73.1, tasksDone: 3, tasksTotal: 4, dayName: 'Fresh Start Monday', mood: 'Good', journal: 'Kicked off the week early. Legs felt a bit tight on km 1 but opened up nicely.' },
      { offset: -5, run: { status: 'ran', distanceKm: 5.5, durationMins: 31, speedKmh: 10.6, paceMinPerKm: 5.64, elevationM: 48, runType: 'Tempo', notes: 'Strong negative split.' }, weight: 72.8, tasksDone: 4, tasksTotal: 4, dayName: 'Locked In Tuesday', mood: 'Focused', journal: 'Cleared every single task on the list and hit a faster tempo pace than last week.' },
      { offset: -4, run: { status: 'rest' }, weight: 72.7, tasksDone: 3, tasksTotal: 3, dayName: 'Cozy Recovery Day', mood: 'Chill', journal: 'Took my weekly rest day, stretched for 20 minutes, and caught up with friends.' },
      { offset: -3, run: { status: 'ran', distanceKm: 6.0, durationMins: 34.5, speedKmh: 10.4, paceMinPerKm: 5.75, elevationM: 55, runType: 'Easy', notes: 'Sunset jog with good music.' }, weight: 72.4, tasksDone: 4, tasksTotal: 5, dayName: 'Golden Hour 6K', mood: 'Great', journal: 'Best weather all week. Really noticing the streak momentum carrying into work.' },
      { offset: -2, run: { status: 'ran', distanceKm: 8.2, durationMins: 46, speedKmh: 10.7, paceMinPerKm: 5.61, elevationM: 84, runType: 'Long Run', notes: 'Longest run this month!' }, weight: 72.1, tasksDone: 4, tasksTotal: 4, dayName: 'The 8K Milestone', mood: 'Great', journal: 'Pushed past my comfort zone on the hills and felt unstoppable after.' },
      { offset: -1, run: { status: 'ran', distanceKm: 5.0, durationMins: 27.5, speedKmh: 10.9, paceMinPerKm: 5.5, elevationM: 40, runType: 'Intervals', notes: 'Fast 5K finish.' }, weight: 71.9, tasksDone: 3, tasksTotal: 4, dayName: 'Speedwork Saturday', mood: 'Focused', journal: 'Quick 5K intervals before lunch. Almost at my target weight trend.' },
      { offset: 0, run: { status: 'ran', distanceKm: 5.2, durationMins: 29, speedKmh: 10.8, paceMinPerKm: 5.58, elevationM: 44, runType: 'Easy', notes: '7-day streak alive!' }, weight: 71.7, tasksDone: 2, tasksTotal: 4, dayName: 'Streak Mode Sunday', mood: 'Great', journal: 'Testing out PaceFlow with friends today. Loving how clean the daily check-in feels.' }
    ];

    const sampleTaskTitles = [
      { title: 'Drink 3L water', category: 'Health', priority: 'normal' },
      { title: 'Read 15 pages', category: 'Focus', priority: 'low' },
      { title: 'Deep work sprint (90m)', category: 'Work', priority: 'high' },
      { title: '10-min post-run stretch', category: 'Health', priority: 'normal' },
      { title: 'Plan tomorrow priorities', category: 'Personal', priority: 'low' }
    ];

    demoDays.forEach((d) => {
      const key = addDays(today, d.offset);
      const tasks = sampleTaskTitles.slice(0, d.tasksTotal).map((t, idx) => ({
        id: makeId('task'),
        title: t.title,
        category: t.category,
        priority: t.priority,
        done: idx < d.tasksDone,
        recurringId: idx < 2 ? base.recurringTasks[idx].id : null,
        createdAt: new Date().toISOString()
      }));

      const demoExpensesByOffset = {
        [-6]: [
          { amount: 240, place: 'Fresh Fruit & Oats', category: 'Food', necessary: true, feeling: 'Worth It', note: 'Weekly breakfast prep' }
        ],
        [-5]: [
          { amount: 180, place: 'Metro & Auto', category: 'Transport', necessary: true, feeling: 'Neutral', note: 'Commute' },
          { amount: 320, place: 'Iced Coffee & Pastry', category: 'Food', necessary: false, feeling: 'Guilty', note: 'Impulse afternoon break' }
        ],
        [-4]: [
          { amount: 650, place: 'Dinner with Friends', category: 'Fun', necessary: false, feeling: 'Happy', note: 'Great catch-up' }
        ],
        [-3]: [
          { amount: 499, place: 'Running Socks (2-pack)', category: 'Fitness', necessary: true, feeling: 'Worth It', note: 'No more blisters' }
        ],
        [-2]: [
          { amount: 890, place: 'Late-night Online Order', category: 'Shopping', necessary: false, feeling: 'Regret', note: 'Did not really need this' }
        ],
        [-1]: [
          { amount: 350, place: 'Groceries & Eggs', category: 'Food', necessary: true, feeling: 'Worth It', note: 'Meal prep' }
        ],
        [0]: [
          { amount: 160, place: 'Post-run Coconut Water & Lunch', category: 'Food', necessary: true, feeling: 'Worth It', note: '' },
          { amount: 220, place: 'Cold Brew with Friends', category: 'Fun', necessary: false, feeling: 'Happy', note: 'Reviewing PaceFlow together' }
        ]
      };
      const expenses = (demoExpensesByOffset[d.offset] || []).map((e) => ({
        id: makeId('exp'),
        ...e,
        createdAt: new Date().toISOString()
      }));

      base.logs[key] = {
        run: { ...d.run, updatedAt: new Date().toISOString() },
        weight: { weightKg: d.weight, note: 'Morning weigh-in', updatedAt: new Date().toISOString() },
        tasks,
        expenses,
        journal: {
          dayName: d.dayName,
          mood: d.mood,
          content: d.journal,
          updatedAt: new Date().toISOString()
        }
      };
    });

    this.state = base;
    this.save();
  }

  queueCloudSync() {
    if (typeof this.onCloudPush === 'function') {
      this.onCloudPush();
    }
  }
}

export const store = new Store();
