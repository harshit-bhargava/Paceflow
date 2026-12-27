/**
 * profile.js — User profile calculations (Age, BMI, unit conversions, weight history & stats).
 */

const LBS_PER_KG = 2.20462;

export function displayWeight(weightKg, unit = 'km') {
  if (weightKg === null || weightKg === undefined || weightKg === '') return null;
  const val = Number(weightKg);
  if (!Number.isFinite(val) || val <= 0) return null;
  return unit === 'mi' ? val * LBS_PER_KG : val;
}

export function toKg(weightVal, unit = 'km') {
  if (weightVal === null || weightVal === undefined || weightVal === '') return null;
  const val = Number(weightVal);
  if (!Number.isFinite(val) || val <= 0) return null;
  return unit === 'mi' ? val / LBS_PER_KG : val;
}

export function weightUnitLabel(unit = 'km') {
  return unit === 'mi' ? 'lbs' : 'kg';
}

export function formatHeight(heightCm, unit = 'km') {
  if (!heightCm || Number(heightCm) <= 0) return '—';
  const cm = Number(heightCm);
  if (unit === 'mi') {
    const totalInches = cm / 2.54;
    const ft = Math.floor(totalInches / 12);
    const inches = Math.round(totalInches % 12);
    return `${ft}'${inches}"`;
  }
  return `${Math.round(cm)} cm`;
}

export function calculateAge(dobStr) {
  if (!dobStr) return null;
  const parts = dobStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? age : null;
}

export function calculateBMI(weightKg, heightCm) {
  const w = Number(weightKg);
  const h = Number(heightCm);
  if (!w || !h || w <= 0 || h <= 0) return null;
  const meters = h / 100;
  const bmi = w / (meters * meters);
  let category = 'Normal';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi < 25) category = 'Normal';
  else if (bmi < 30) category = 'Overweight';
  else category = 'Obese';
  return {
    bmi: Number(bmi.toFixed(1)),
    category
  };
}

export function getWeightHistory(logs) {
  return Object.keys(logs)
    .filter((k) => logs[k]?.weight && Number(logs[k].weight.weightKg) > 0)
    .sort()
    .map((k) => ({
      dateKey: k,
      weightKg: Number(logs[k].weight.weightKg),
      note: logs[k].weight.note || ''
    }));
}

export function getWeightStats(history, goalWeightKg = null) {
  if (!history || history.length === 0) {
    return {
      latest: null,
      start: null,
      changeKg: null,
      minKg: null,
      maxKg: null,
      toGoalKg: null
    };
  }
  const latest = history[history.length - 1];
  const start = history[0];
  const weights = history.map((h) => h.weightKg);
  const changeKg = history.length > 1 ? latest.weightKg - start.weightKg : 0;
  const toGoalKg =
    goalWeightKg && Number(goalWeightKg) > 0
      ? latest.weightKg - Number(goalWeightKg)
      : null;

  return {
    latest,
    start,
    changeKg,
    minKg: Math.min(...weights),
    maxKg: Math.max(...weights),
    toGoalKg
  };
}

export function getInitials(name) {
  if (!name || !name.trim()) return 'PF';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
