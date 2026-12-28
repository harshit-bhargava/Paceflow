/**
 * spending.js — Mindful Spending Tracker calculations & formatting.
 * Tracks amount, where spent, Necessary vs Not Necessary, and post-spend feeling.
 */

import { addDays, toDateKey } from './store.js';

export const SPEND_FEELINGS = [
  { key: 'Worth It', tone: 'positive' },
  { key: 'Happy', tone: 'positive' },
  { key: 'Neutral', tone: 'neutral' },
  { key: 'Guilty', tone: 'negative' },
  { key: 'Regret', tone: 'negative' }
];

export function formatCurrency(amount, symbol = '₹') {
  const num = Number(amount || 0);
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
  const formatted = num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  });
  return `${symbol}${formatted}`;
}

export function getDaySpendSummary(expenses = []) {
  const list = Array.isArray(expenses) ? expenses : [];
  let total = 0;
  let necessaryTotal = 0;
  let unnecessaryTotal = 0;

  list.forEach((item) => {
    const amt = Number(item.amount || 0);
    total += amt;
    if (item.necessary) {
      necessaryTotal += amt;
    } else {
      unnecessaryTotal += amt;
    }
  });

  const necessaryPct = total > 0 ? Math.round((necessaryTotal / total) * 100) : 0;
  return {
    total,
    necessaryTotal,
    unnecessaryTotal,
    necessaryPct,
    count: list.length
  };
}

export function getMonthSpendSummary(logs, refDateKey = toDateKey()) {
  const monthPrefix = refDateKey.slice(0, 7); // YYYY-MM
  let total = 0;
  let necessaryTotal = 0;
  let unnecessaryTotal = 0;
  let count = 0;
  const feelingCounts = {};

  Object.keys(logs).forEach((key) => {
    if (!key.startsWith(monthPrefix)) return;
    const list = logs[key]?.expenses;
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      const amt = Number(item.amount || 0);
      total += amt;
      count += 1;
      if (item.necessary) necessaryTotal += amt;
      else unnecessaryTotal += amt;
      if (item.feeling) {
        feelingCounts[item.feeling] = (feelingCounts[item.feeling] || 0) + 1;
      }
    });
  });

  const necessaryPct = total > 0 ? Math.round((necessaryTotal / total) * 100) : 0;
  return {
    total,
    necessaryTotal,
    unnecessaryTotal,
    necessaryPct,
    count,
    feelingCounts
  };
}

export function getSpendTrend(logs, days = 14, endDateKey = toDateKey()) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const dateKey = addDays(endDateKey, -i);
    const s = getDaySpendSummary(logs[dateKey]?.expenses || []);
    result.push({
      dateKey,
      total: s.total,
      necessaryTotal: s.necessaryTotal,
      unnecessaryTotal: s.unnecessaryTotal,
      count: s.count
    });
  }
  return result;
}
