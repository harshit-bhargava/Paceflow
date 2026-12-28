/**
 * wrapped.js — Weekly "Wrapped" Flashcards data, Milestones & Badges engine,
 * and crisp 1080x1920 Neo-Brutalist PNG Story Card generator (Canvas API, 100% offline).
 */

import { addDays, parseDateKey, toDateKey } from './store.js';
import {
  calculateStreaks,
  displayDistance,
  displayElevation,
  displaySpeed,
  formatPace
} from './running.js';
import { getCompletionStats } from './tasks.js';
import { displayWeight, getWeightHistory, weightUnitLabel } from './profile.js';
import { formatCurrency, getDaySpendSummary } from './spending.js';

// ==========================================
// WEEKLY WRAPPED DATA (Rolling 7 Days)
// ==========================================

export function getWeeklyWrappedData(logs, settings, profile, endDateKey = toDateKey()) {
  const unit = settings.unit || 'km';
  const currency = settings.currency || '₹';
  const startDateKey = addDays(endDateKey, -6);

  const days = [];
  let totalDistKm = 0;
  let totalRuns = 0;
  let totalRestDays = 0;
  let totalElevM = 0;
  let longestRunKm = 0;
  let speedSum = 0;
  let speedCount = 0;

  let tasksDoneTotal = 0;
  let tasksCountTotal = 0;
  let perfectTaskDays = 0;
  let taskDaysWithItems = 0;
  let taskPctSum = 0;

  let spendTotal = 0;
  let spendNecessary = 0;
  let spendUnnecessary = 0;
  let spendCount = 0;
  const feelingCounts = {};
  const moodCounts = {};

  let activeDays = 0;

  for (let i = 0; i < 7; i++) {
    const key = addDays(startDateKey, i);
    const day = logs[key] || {};
    const dObj = parseDateKey(key);
    const weekday = dObj.toLocaleDateString('en-US', { weekday: 'short' });
    const shortDate = dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const run = day.run || null;
    const tasks = Array.isArray(day.tasks) ? day.tasks : [];
    const journal = day.journal || null;
    const expenses = Array.isArray(day.expenses) ? day.expenses : [];
    const weight = day.weight || null;

    const hasAnything = Boolean(run?.status || tasks.length || journal || expenses.length || weight);
    if (hasAnything) activeDays += 1;

    if (run?.status === 'ran') {
      totalRuns += 1;
      const dist = Number(run.distanceKm || 0);
      totalDistKm += dist;
      if (dist > longestRunKm) longestRunKm = dist;
      totalElevM += Number(run.elevationM || 0);
      if (Number(run.speedKmh) > 0) {
        speedSum += Number(run.speedKmh);
        speedCount += 1;
      }
    } else if (run?.status === 'rest') {
      totalRestDays += 1;
    }

    const tStats = getCompletionStats(tasks);
    if (tStats.total > 0) {
      tasksDoneTotal += tStats.completed;
      tasksCountTotal += tStats.total;
      taskDaysWithItems += 1;
      taskPctSum += tStats.percent;
      if (tStats.percent === 100) perfectTaskDays += 1;
    }

    const sStats = getDaySpendSummary(expenses);
    spendTotal += sStats.total;
    spendNecessary += sStats.necessaryTotal;
    spendUnnecessary += sStats.unnecessaryTotal;
    spendCount += sStats.count;
    expenses.forEach((e) => {
      if (e.feeling) feelingCounts[e.feeling] = (feelingCounts[e.feeling] || 0) + 1;
    });

    if (journal?.mood) {
      moodCounts[journal.mood] = (moodCounts[journal.mood] || 0) + 1;
    }

    days.push({
      dateKey: key,
      weekday,
      shortDate,
      dayName: journal?.dayName || '',
      mood: journal?.mood || '',
      hasJournal: Boolean(journal),
      runStatus: run?.status || null,
      runDistKm: run?.status === 'ran' ? Number(run.distanceKm || 0) : 0,
      taskPct: tStats.total > 0 ? tStats.percent : null,
      spendTotal: sStats.total,
      weightKg: weight?.weightKg ?? null
    });
  }

  // Weight delta across the 7-day window
  const loggedWeights = days.filter((d) => d.weightKg !== null);
  let weightStartKg = null;
  let weightEndKg = null;
  let weightDeltaKg = null;
  if (loggedWeights.length >= 2) {
    weightStartKg = loggedWeights[0].weightKg;
    weightEndKg = loggedWeights[loggedWeights.length - 1].weightKg;
    weightDeltaKg = Number((weightEndKg - weightStartKg).toFixed(2));
  } else if (loggedWeights.length === 1) {
    weightEndKg = loggedWeights[0].weightKg;
  }

  const topMood =
    Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Steady';
  const topFeeling =
    Object.entries(feelingCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Balanced';

  const avgTaskPct = taskDaysWithItems > 0 ? Math.round(taskPctSum / taskDaysWithItems) : 0;
  const avgSpeedKmh = speedCount > 0 ? speedSum / speedCount : 0;
  const necessaryPct = spendTotal > 0 ? Math.round((spendNecessary / spendTotal) * 100) : 0;

  const streaks = calculateStreaks(logs, settings.weeklyRestAllowance ?? 1);
  const startLabel = parseDateKey(startDateKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endLabel = parseDateKey(endDateKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return {
    userName: profile?.name?.trim() || 'PaceFlow Runner',
    dateRangeLabel: `${startLabel} – ${endLabel}`,
    startDateKey,
    endDateKey,
    unit,
    currency,
    activeDays,
    currentStreak: streaks.current,
    bestStreak: streaks.best,
    totalRuns,
    totalRestDays,
    totalDistKm,
    totalDistDisplay: displayDistance(totalDistKm, unit),
    longestRunDisplay: displayDistance(longestRunKm, unit),
    totalElevDisplay: displayElevation(totalElevM, unit),
    avgSpeedDisplay: displaySpeed(avgSpeedKmh, unit),
    tasksDoneTotal,
    tasksCountTotal,
    avgTaskPct,
    perfectTaskDays,
    spendTotal,
    spendNecessary,
    spendUnnecessary,
    spendCount,
    necessaryPct,
    topFeeling,
    topMood,
    weightStartKg,
    weightEndKg,
    weightDeltaKg,
    weightUnit: weightUnitLabel(unit),
    days
  };
}

// ==========================================
// MILESTONES, BADGES & CUSTOM CHALLENGES
// ==========================================

function getConsecutivePerfectTaskDays(logs) {
  const keys = Object.keys(logs).sort();
  if (keys.length === 0) return 0;
  let best = 0;
  let curr = 0;
  let prevKey = null;

  keys.forEach((k) => {
    const tasks = logs[k]?.tasks;
    const stats = getCompletionStats(tasks || []);
    const isPerfect = stats.total > 0 && stats.percent === 100;
    if (isPerfect) {
      if (prevKey && addDays(prevKey, 1) === k) {
        curr += 1;
      } else {
        curr = 1;
      }
      if (curr > best) best = curr;
      prevKey = k;
    } else {
      curr = 0;
      prevKey = null;
    }
  });
  return best;
}

export function getBadgesAndChallenges(logs, settings, customChallenges = [], refDateKey = toDateKey()) {
  const unit = settings.unit || 'km';
  const monthPrefix = refDateKey.slice(0, 7);

  let monthDistKm = 0;
  let monthRunDays = 0;
  let monthTasksDone = 0;
  let monthJournalCount = 0;
  let allTimeJournalNamed = 0;
  let allTimeExpenses = 0;
  let allTimeSpendTotal = 0;
  let allTimeSpendNec = 0;

  Object.keys(logs).forEach((key) => {
    const day = logs[key] || {};
    const inMonth = key.startsWith(monthPrefix);

    if (day.run?.status === 'ran') {
      if (inMonth) {
        monthRunDays += 1;
        monthDistKm += Number(day.run.distanceKm || 0);
      }
    }

    if (Array.isArray(day.tasks) && inMonth) {
      monthTasksDone += day.tasks.filter((t) => t.done).length;
    }

    if (day.journal) {
      if (inMonth) monthJournalCount += 1;
      if (day.journal.dayName || day.journal.content) allTimeJournalNamed += 1;
    }

    if (Array.isArray(day.expenses) && day.expenses.length > 0) {
      day.expenses.forEach((e) => {
        const amt = Number(e.amount || 0);
        allTimeExpenses += 1;
        allTimeSpendTotal += amt;
        if (e.necessary) allTimeSpendNec += amt;
      });
    }
  });

  const streaks = calculateStreaks(logs, settings.weeklyRestAllowance ?? 1);
  const bestTaskStreak = getConsecutivePerfectTaskDays(logs);
  const weightCount = getWeightHistory(logs).length;
  const necPct = allTimeSpendTotal > 0 ? Math.round((allTimeSpendNec / allTimeSpendTotal) * 100) : 0;

  const monthDistDisp = Number(displayDistance(monthDistKm, unit).toFixed(1));
  const fiftyTarget = unit === 'mi' ? 30 : 50;

  const builtIn = [
    {
      id: 'badge_month_dist',
      title: `Run ${fiftyTarget} ${unit} This Month`,
      desc: `Monthly distance milestone (${monthPrefix})`,
      tag: 'RUNNING',
      current: monthDistDisp,
      target: fiftyTarget,
      unit,
      percent: Math.min(100, Math.round((monthDistDisp / fiftyTarget) * 100)),
      unlocked: monthDistDisp >= fiftyTarget,
      isCustom: false
    },
    {
      id: 'badge_7_streak',
      title: '7-Day Run Streak',
      desc: 'Stay consistent for 7 days (rest days protected)',
      tag: 'STREAK',
      current: Math.max(streaks.current, streaks.best),
      target: 7,
      unit: 'days',
      percent: Math.min(100, Math.round((Math.max(streaks.current, streaks.best) / 7) * 100)),
      unlocked: Math.max(streaks.current, streaks.best) >= 7,
      isCustom: false
    },
    {
      id: 'badge_5_perfect_tasks',
      title: '5 Straight 100% Task Days',
      desc: 'Finish every task 5 days in a row',
      tag: 'EXECUTION',
      current: bestTaskStreak,
      target: 5,
      unit: 'days',
      percent: Math.min(100, Math.round((bestTaskStreak / 5) * 100)),
      unlocked: bestTaskStreak >= 5,
      isCustom: false
    },
    {
      id: 'badge_7_chapters',
      title: 'Chapter Keeper',
      desc: 'Log & name 7 days in your Digital Journal',
      tag: 'JOURNAL',
      current: allTimeJournalNamed,
      target: 7,
      unit: 'entries',
      percent: Math.min(100, Math.round((allTimeJournalNamed / 7) * 100)),
      unlocked: allTimeJournalNamed >= 7,
      isCustom: false
    },
    {
      id: 'badge_mindful_spender',
      title: 'Mindful Spender',
      desc: 'Log 5+ expenses with ≥70% Necessary spend',
      tag: 'SPENDING',
      current: allTimeExpenses >= 5 ? necPct : allTimeExpenses,
      target: allTimeExpenses >= 5 ? 70 : 5,
      unit: allTimeExpenses >= 5 ? '% nec.' : 'logs',
      percent:
        allTimeExpenses >= 5
          ? Math.min(100, Math.round((necPct / 70) * 100))
          : Math.min(100, Math.round((allTimeExpenses / 5) * 100)),
      unlocked: allTimeExpenses >= 5 && necPct >= 70,
      isCustom: false
    },
    {
      id: 'badge_weight_tracker',
      title: 'Scale Consistent',
      desc: 'Log 7 weight check-ins to build your trend',
      tag: 'BODY',
      current: weightCount,
      target: 7,
      unit: 'logs',
      percent: Math.min(100, Math.round((weightCount / 7) * 100)),
      unlocked: weightCount >= 7,
      isCustom: false
    }
  ];

  const custom = (Array.isArray(customChallenges) ? customChallenges : []).map((ch) => {
    const target = Math.max(1, Number(ch.target || 1));
    let current = 0;
    let metricUnit = '';
    let desc = '';

    if (ch.metric === 'month_dist') {
      current = monthDistDisp;
      metricUnit = unit;
      desc = `Monthly running distance target`;
    } else if (ch.metric === 'month_runs') {
      current = monthRunDays;
      metricUnit = 'runs';
      desc = `Monthly run days target`;
    } else if (ch.metric === 'perfect_task_streak') {
      current = bestTaskStreak;
      metricUnit = 'days';
      desc = `Consecutive 100% task days`;
    } else if (ch.metric === 'month_tasks') {
      current = monthTasksDone;
      metricUnit = 'tasks';
      desc = `Tasks completed this month`;
    } else if (ch.metric === 'month_journal') {
      current = monthJournalCount;
      metricUnit = 'entries';
      desc = `Journal chapters this month`;
    }

    const percent = Math.min(100, Math.round((current / target) * 100));
    return {
      id: ch.id,
      title: ch.title,
      desc,
      tag: 'CUSTOM',
      current,
      target,
      unit: metricUnit,
      percent,
      unlocked: current >= target,
      isCustom: true
    };
  });

  return [...custom, ...builtIn];
}

// ==========================================
// NEO-BRUTALIST 1080x1920 PNG STORY GENERATOR
// ==========================================

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawNeoCard(ctx, x, y, w, h, fill = '#FFFFFF', radius = 32, shadowOffset = 10) {
  // Hard Neo-Brutalist lip shadow
  drawRoundRect(ctx, x, y + shadowOffset, w, h, radius);
  ctx.fillStyle = '#0E0E10';
  ctx.fill();

  // Main card
  drawRoundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0E0E10';
  ctx.stroke();
}

function drawPill(ctx, x, y, text, bg = '#F4D849', fg = '#0E0E10') {
  ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const tw = ctx.measureText(text).width;
  const pw = tw + 44;
  const ph = 52;
  drawRoundRect(ctx, x, y, pw, ph, 26);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0E0E10';
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.fillText(text, x + 22, y + 36);
  return pw;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let lineNum = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineNum * lineHeight);
      line = words[i];
      lineNum += 1;
      if (lineNum >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        let clipped = rest;
        while (ctx.measureText(`${clipped}…`).width > maxWidth && clipped.length > 4) {
          clipped = clipped.slice(0, -1);
        }
        ctx.fillText(clipped.length < rest.length ? `${clipped}…` : clipped, x, y + lineNum * lineHeight);
        return (lineNum + 1) * lineHeight;
      }
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineNum * lineHeight);
    lineNum += 1;
  }
  return lineNum * lineHeight;
}

export function renderBentoCardToDataURL(mode, payload) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#F8F8F6';
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle dot grid texture
  ctx.fillStyle = '#E2E1DC';
  for (let gx = 48; gx < 1080; gx += 44) {
    for (let gy = 48; gy < 1920; gy += 44) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Brand Header
  drawNeoCard(ctx, 72, 84, 96, 96, '#F4D849', 22, 6);
  ctx.fillStyle = '#0E0E10';
  ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('PF', 94, 148);

  ctx.fillStyle = '#0E0E10';
  ctx.font = '900 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('PaceFlow', 194, 134);

  ctx.fillStyle = '#6B6A64';
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    mode === 'weekly' ? `WEEKLY WRAPPED · ${payload.dateRangeLabel}` : `DAILY SNAPSHOT · ${payload.dateLabel}`,
    194,
    172
  );

  if (mode === 'daily') {
    // Hero Chapter Banner
    drawNeoCard(ctx, 72, 240, 936, 360, '#F4D849', 36, 12);
    drawPill(ctx, 112, 282, payload.mood ? `MOOD · ${payload.mood.toUpperCase()}` : 'DAY CHAPTER', '#0E0E10', '#F4D849');

    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 72px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapText(ctx, payload.dayName || 'Showing Up Daily', 112, 422, 856, 84, 2);

    ctx.fillStyle = '#2B2B2E';
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`by ${payload.userName}`, 112, 560);

    // 2x2 Bento Stat Grid
    // Top-Left: Task %
    drawNeoCard(ctx, 72, 650, 448, 340, '#FFFFFF', 32, 10);
    drawPill(ctx, 108, 690, 'TASKS DONE', '#9AE66E', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 116px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.taskPct}%`, 108, 868);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.taskSub, 108, 940);

    // Top-Right: Streak
    drawNeoCard(ctx, 560, 650, 448, 340, '#FFFFFF', 32, 10);
    drawPill(ctx, 596, 690, 'STREAK', '#F4D849', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 116px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.streak}`, 596, 868);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`days · Best ${payload.bestStreak}`, 596, 940);

    // Bottom-Left: Run
    drawNeoCard(ctx, 72, 1036, 448, 340, '#FFFFFF', 32, 10);
    drawPill(ctx, 108, 1076, 'RUNNING', '#6FA8FF', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 84px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.runHeadline, 108, 1244);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.runSub, 108, 1324);

    // Bottom-Right: Mindful Spend
    drawNeoCard(ctx, 560, 1036, 448, 340, '#FFFFFF', 32, 10);
    drawPill(ctx, 596, 1076, 'SPENDING', '#FF7A8A', '#FFFFFF');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 74px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.spendHeadline, 596, 1244);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.spendSub, 596, 1324);

    // Quote / Diary Footer Card
    drawNeoCard(ctx, 72, 1424, 936, 280, '#0E0E10', 32, 10);
    ctx.fillStyle = '#F4D849';
    ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(payload.noteLabel, 112, 1486);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 36px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    wrapText(ctx, payload.noteText, 112, 1554, 856, 48, 3);
  } else {
    // WEEKLY WRAPPED STORY CARD
    drawNeoCard(ctx, 72, 232, 936, 250, '#F4D849', 36, 12);
    drawPill(ctx, 112, 268, `${payload.activeDays}/7 ACTIVE DAYS`, '#0E0E10', '#F4D849');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 66px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.userName}'s Week`, 112, 396);
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`Top Mood: ${payload.topMood} · Streak: ${payload.currentStreak} days`, 112, 446);

    // 4-Box Bento Summary
    // Distance
    drawNeoCard(ctx, 72, 524, 448, 256, '#FFFFFF', 30, 10);
    drawPill(ctx, 104, 556, 'DISTANCE', '#6FA8FF', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 76px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.totalDistDisplay.toFixed(1)} ${payload.unit}`, 104, 696);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.totalRuns} runs · +${payload.totalElevDisplay}${payload.unit === 'mi' ? 'ft' : 'm'}`, 104, 746);

    // Tasks
    drawNeoCard(ctx, 560, 524, 448, 256, '#FFFFFF', 30, 10);
    drawPill(ctx, 592, 556, 'AVG TASKS', '#9AE66E', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 84px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.avgTaskPct}%`, 592, 696);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.tasksDoneTotal}/${payload.tasksCountTotal} done · ${payload.perfectTaskDays} perfect`, 592, 746);

    // Spend
    drawNeoCard(ctx, 72, 816, 448, 230, '#FFFFFF', 30, 10);
    drawPill(ctx, 104, 848, 'MINDFUL SPEND', '#FF7A8A', '#FFFFFF');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 62px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(formatCurrency(payload.spendTotal, payload.currency), 104, 968);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${payload.necessaryPct}% necessary · ${payload.topFeeling}`, 104, 1014);

    // Weight
    drawNeoCard(ctx, 560, 816, 448, 230, '#FFFFFF', 30, 10);
    drawPill(ctx, 592, 848, 'WEIGHT TREND', '#F4D849', '#0E0E10');
    ctx.fillStyle = '#0E0E10';
    ctx.font = '900 62px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    let wMain = '—';
    let wSub = 'No weigh-ins this week';
    if (payload.weightDeltaKg !== null) {
      const dVal = displayWeight(Math.abs(payload.weightDeltaKg), payload.unit);
      const sign = payload.weightDeltaKg > 0 ? '+' : payload.weightDeltaKg < 0 ? '-' : '';
      wMain = `${sign}${dVal.toFixed(1)} ${payload.weightUnit}`;
      wSub = `Latest: ${displayWeight(payload.weightEndKg, payload.unit).toFixed(1)} ${payload.weightUnit}`;
    } else if (payload.weightEndKg !== null) {
      wMain = `${displayWeight(payload.weightEndKg, payload.unit).toFixed(1)} ${payload.weightUnit}`;
      wSub = '1 weigh-in logged';
    }
    ctx.fillText(wMain, 592, 968);
    ctx.fillStyle = '#6B6A64';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(wSub, 592, 1014);

    // 7 Named Chapters Card
    drawNeoCard(ctx, 72, 1084, 936, 626, '#0E0E10', 34, 12);
    ctx.fillStyle = '#F4D849';
    ctx.font = '900 32px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('7 DAYS · YOUR CHAPTERS', 112, 1148);

    payload.days.forEach((d, idx) => {
      const rowY = 1206 + idx * 72;
      ctx.fillStyle = '#F4D849';
      ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(d.weekday.toUpperCase(), 112, rowY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const chapter = d.dayName || (d.runStatus === 'ran' ? `Ran ${displayDistance(d.runDistKm, payload.unit).toFixed(1)} ${payload.unit}` : 'Logged Day');
      const clipped = chapter.length > 34 ? `${chapter.slice(0, 33)}…` : chapter;
      ctx.fillText(clipped, 224, rowY);

      if (d.mood) {
        ctx.fillStyle = '#9AE66E';
        ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(d.mood, 968, rowY);
        ctx.textAlign = 'left';
      }
    });
  }

  // Footer
  ctx.fillStyle = '#6B6A64';
  ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('BUILT WITH PACEFLOW · DAILY HABIT & RUNNING OS', 72, 1812);

  return canvas.toDataURL('image/png');
}
