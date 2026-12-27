/**
 * running.js — Streak calculation, pace/speed math, and running stats.
 */

import { addDays, getWeekStart, toDateKey, parseDateKey } from './store.js';

const KM_PER_MILE = 1.60934;
const M_PER_FT = 0.3048;

export function parseDurationToMinutes(input) {
  if (input === null || input === undefined) return null;
  const str = String(input).trim();
  if (!str) return null;

  // Support "hh:mm:ss" or "mm:ss"
  if (str.includes(':')) {
    const parts = str.split(':').map((p) => Number(p));
    if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
    if (parts.length === 2) {
      return parts[0] + parts[1] / 60;
    }
    if (parts.length === 3) {
      return parts[0] * 60 + parts[1] + parts[2] / 60;
    }
    return null;
  }

  const mins = Number(str);
  if (Number.isNaN(mins) || mins < 0) return null;
  return mins;
}

export function formatDuration(totalMins) {
  if (!totalMins || totalMins <= 0) return '—';
  const totalSeconds = Math.round(totalMins * 60);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatPace(minPerUnit) {
  if (!minPerUnit || !Number.isFinite(minPerUnit) || minPerUnit <= 0) return '—';
  const totalSeconds = Math.round(minPerUnit * 60);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function displayDistance(distanceKm, unit = 'km') {
  if (distanceKm === null || distanceKm === undefined || distanceKm === '') return null;
  const val = Number(distanceKm);
  if (!Number.isFinite(val)) return null;
  return unit === 'mi' ? val / KM_PER_MILE : val;
}

export function toKm(distanceVal, unit = 'km') {
  if (distanceVal === null || distanceVal === undefined || distanceVal === '') return null;
  const val = Number(distanceVal);
  if (!Number.isFinite(val) || val < 0) return null;
  return unit === 'mi' ? val * KM_PER_MILE : val;
}

export function displaySpeed(speedKmh, unit = 'km') {
  if (!speedKmh || !Number.isFinite(Number(speedKmh))) return null;
  return unit === 'mi' ? Number(speedKmh) / KM_PER_MILE : Number(speedKmh);
}

export function displayElevation(elevationM, unit = 'km') {
  if (elevationM === null || elevationM === undefined || elevationM === '') return null;
  const val = Number(elevationM);
  if (!Number.isFinite(val)) return null;
  return unit === 'mi' ? Math.round(val / M_PER_FT) : Math.round(val);
}

export function toMeters(elevationVal, unit = 'km') {
  if (elevationVal === null || elevationVal === undefined || elevationVal === '') return null;
  const val = Number(elevationVal);
  if (!Number.isFinite(val) || val < 0) return null;
  return unit === 'mi' ? Math.round(val * M_PER_FT) : Math.round(val);
}

export function computeMetrics({ distanceKm, durationMins, speedKmh }) {
  const dist = Number(distanceKm) > 0 ? Number(distanceKm) : null;
  let dur = Number(durationMins) > 0 ? Number(durationMins) : null;
  let spd = Number(speedKmh) > 0 ? Number(speedKmh) : null;
  let pace = null;

  if (dist && dur) {
    spd = dist / (dur / 60);
    pace = dur / dist;
  } else if (dist && spd) {
    dur = (dist / spd) * 60;
    pace = 60 / spd;
  } else if (dur && spd) {
    pace = 60 / spd;
  }

  return {
    distanceKm: dist ? Number(dist.toFixed(2)) : null,
    durationMins: dur ? Number(dur.toFixed(2)) : null,
    speedKmh: spd ? Number(spd.toFixed(2)) : null,
    paceMinPerKm: pace ? Number(pace.toFixed(2)) : null
  };
}

/**
 * Counts streaks walking backward from today.
 * Rest days preserve the streak without breaking it (and count toward recovery
 * inside the weekly allowance); only missed days break a streak.
 * We track streak in "completed run days" so rest days keep your streak alive
 * without artificially inflating your run count.
 */
export function calculateStreaks(logs, weeklyRestAllowance = 1, referenceDateKey = toDateKey()) {
  const restUsedByWeek = {};
  const isProtectedRest = (key) => {
    const wk = getWeekStart(key);
    restUsedByWeek[wk] = (restUsedByWeek[wk] || 0) + 1;
    return restUsedByWeek[wk] <= weeklyRestAllowance;
  };

  // Current streak (start from today if logged, otherwise allow today to be pending)
  let currentStreak = 0;
  let cursor = referenceDateKey;
  const todayStatus = logs[cursor]?.run?.status;
  if (!todayStatus) {
    cursor = addDays(cursor, -1);
  }

  while (true) {
    const status = logs[cursor]?.run?.status;
    if (status === 'ran') {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else if (status === 'rest') {
      if (isProtectedRest(cursor)) {
        cursor = addDays(cursor, -1);
      } else {
        break;
      }
    } else {
      break;
    }
  }

  // Best streak across full history
  const keys = Object.keys(logs)
    .filter((k) => logs[k]?.run?.status)
    .sort();

  let bestStreak = 0;
  if (keys.length > 0) {
    const bestRestByWeek = {};
    let running = 0;
    let d = keys[0];
    const end = keys[keys.length - 1] > referenceDateKey ? keys[keys.length - 1] : referenceDateKey;

    while (d <= end) {
      const status = logs[d]?.run?.status;
      if (status === 'ran') {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else if (status === 'rest') {
        const wk = getWeekStart(d);
        bestRestByWeek[wk] = (bestRestByWeek[wk] || 0) + 1;
        if (bestRestByWeek[wk] > weeklyRestAllowance) {
          running = 0;
        }
      } else {
        running = 0;
      }
      d = addDays(d, 1);
    }
  }

  return { currentStreak, bestStreak };
}

export function getWeeklySummary(logs, referenceDateKey = toDateKey()) {
  const start = getWeekStart(referenceDateKey);
  let ranDays = 0;
  let restDays = 0;
  let distanceKm = 0;
  let elevationM = 0;
  let durationMins = 0;
  const days = [];

  for (let i = 0; i < 7; i++) {
    const key = addDays(start, i);
    const run = logs[key]?.run || null;
    if (run?.status === 'ran') {
      ranDays += 1;
      distanceKm += Number(run.distanceKm || 0);
      elevationM += Number(run.elevationM || 0);
      durationMins += Number(run.durationMins || 0);
    } else if (run?.status === 'rest') {
      restDays += 1;
    }
    days.push({ key, run });
  }

  return { start, ranDays, restDays, distanceKm, elevationM, durationMins, days };
}

export function getAllTimeSummary(logs) {
  let totalRuns = 0;
  let totalDistanceKm = 0;
  let totalElevationM = 0;
  let totalDurationMins = 0;
  let longestRunKm = 0;
  let fastestSpeedKmh = 0;

  const recentRuns = [];

  Object.keys(logs)
    .sort()
    .forEach((key) => {
      const run = logs[key]?.run;
      if (run?.status === 'ran') {
        totalRuns += 1;
        const dist = Number(run.distanceKm || 0);
        const elev = Number(run.elevationM || 0);
        const dur = Number(run.durationMins || 0);
        const spd = Number(run.speedKmh || 0);

        totalDistanceKm += dist;
        totalElevationM += elev;
        totalDurationMins += dur;
        if (dist > longestRunKm) longestRunKm = dist;
        if (spd > fastestSpeedKmh) fastestSpeedKmh = spd;

        recentRuns.push({ dateKey: key, ...run });
      }
    });

  const avgSpeedKmh = totalDurationMins > 0 ? totalDistanceKm / (totalDurationMins / 60) : 0;
  const avgPaceMinPerKm = totalDistanceKm > 0 ? totalDurationMins / totalDistanceKm : 0;

  return {
    totalRuns,
    totalDistanceKm,
    totalElevationM,
    totalDurationMins,
    longestRunKm,
    fastestSpeedKmh,
    avgSpeedKmh,
    avgPaceMinPerKm,
    recentRuns
  };
}

export function formatReadableDate(dateKey) {
  const today = toDateKey();
  const yesterday = addDays(today, -1);
  if (dateKey === today) return 'Today';
  if (dateKey === yesterday) return 'Yesterday';
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });
}

export function getShortWeekday(dateKey) {
  return parseDateKey(dateKey).toLocaleDateString('en-US', { weekday: 'short' });
}
