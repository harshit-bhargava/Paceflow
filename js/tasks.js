/**
 * tasks.js — Custom To-Do list logic, completion % calculations,
 * recurring daily tasks, and end-of-day summaries.
 */

import { addDays, toDateKey } from './store.js';

export function getCompletionStats(tasks = []) {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.done).length;
  const pending = total - completed;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, pending, percent };
}

export function getEndOfDayVerdict(stats) {
  if (stats.total === 0) {
    return {
      label: 'No tasks yet',
      message: 'Add your custom tasks for the day to start tracking your completion rate.',
      tone: 'neutral'
    };
  }
  if (stats.percent === 100) {
    return {
      label: '100% Locked In',
      message: `All ${stats.total} task${stats.total === 1 ? '' : 's'} crushed today. Clean sweep!`,
      tone: 'perfect'
    };
  }
  if (stats.percent >= 75) {
    return {
      label: 'Strong Finish',
      message: `${stats.completed} of ${stats.total} done (${stats.percent}%). Just ${stats.pending} left to wrap up.`,
      tone: 'good'
    };
  }
  if (stats.percent >= 40) {
    return {
      label: 'Solid Progress',
      message: `${stats.completed} of ${stats.total} completed (${stats.percent}%). Keep the momentum rolling.`,
      tone: 'mid'
    };
  }
  return {
    label: 'Getting Started',
    message: `${stats.completed} of ${stats.total} done (${stats.percent}%). Knock out one quick win next.`,
    tone: 'low'
  };
}

export function getTaskTrend(logs, days = 14, referenceDateKey = toDateKey()) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(referenceDateKey, -i);
    const tasks = logs[key]?.tasks || [];
    const stats = getCompletionStats(tasks);
    result.push({
      dateKey: key,
      ...stats
    });
  }
  return result;
}

export function getAllTimeTaskSummary(logs) {
  let daysWithTasks = 0;
  let totalTasks = 0;
  let totalCompleted = 0;
  let perfectDays = 0;
  let percentSum = 0;

  Object.keys(logs).forEach((key) => {
    const tasks = logs[key]?.tasks;
    if (Array.isArray(tasks) && tasks.length > 0) {
      const s = getCompletionStats(tasks);
      daysWithTasks += 1;
      totalTasks += s.total;
      totalCompleted += s.completed;
      percentSum += s.percent;
      if (s.percent === 100) perfectDays += 1;
    }
  });

  const avgPercent = daysWithTasks > 0 ? Math.round(percentSum / daysWithTasks) : 0;

  return {
    daysWithTasks,
    totalTasks,
    totalCompleted,
    perfectDays,
    avgPercent
  };
}
