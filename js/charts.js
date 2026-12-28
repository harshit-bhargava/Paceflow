/**
 * charts.js — Reference-inspired Neo-Brutalist Capsule/Pill Bar Charts + Speed & Weight Line Charts.
 */

import { displayDistance, displaySpeed } from './running.js';
import { displayWeight, weightUnitLabel } from './profile.js';
import { parseDateKey } from './store.js';

function shortLabel(dateKey) {
  const d = parseDateKey(dateKey);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function renderWeightChart(container, history, goalWeightKg = null, unit = 'km') {
  const slice = history.slice(-20);
  if (slice.length === 0) {
    container.innerHTML = `<div class="chart-empty">Log your weight in Profile to start your weight trend graph.</div>`;
    return;
  }

  const width = 560;
  const height = 220;
  const pad = { top: 26, right: 24, bottom: 36, left: 46 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const wUnit = weightUnitLabel(unit);
  const values = slice.map((h) => displayWeight(h.weightKg, unit) || 0);
  const goalDisp = goalWeightKg ? displayWeight(goalWeightKg, unit) : null;

  const allVals = goalDisp ? [...values, goalDisp] : values;
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(maxVal - minVal, 2);
  const yMin = Math.floor((minVal - span * 0.2) * 10) / 10;
  const yMax = Math.ceil((maxVal + span * 0.2) * 10) / 10;

  const xFor = (i) =>
    slice.length === 1
      ? pad.left + innerW / 2
      : pad.left + (i / (slice.length - 1)) * innerW;
  const yFor = (v) => pad.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;

  const gridLines = [0, 0.5, 1]
    .map((t) => {
      const val = yMin + (yMax - yMin) * t;
      const y = pad.top + innerH - t * innerH;
      return `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid" />
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-text">${val.toFixed(1)}</text>
    `;
    })
    .join('');

  let goalLineHtml = '';
  if (goalDisp && goalDisp >= yMin && goalDisp <= yMax) {
    const gy = yFor(goalDisp);
    goalLineHtml = `
      <line x1="${pad.left}" y1="${gy}" x2="${width - pad.right}" y2="${gy}" class="chart-goal-line" />
      <text x="${width - pad.right}" y="${gy - 6}" text-anchor="end" class="chart-goal-label">Goal ${goalDisp.toFixed(1)} ${wUnit}</text>
    `;
  }

  const points = slice.map((h, i) => ({
    x: xFor(i),
    y: yFor(values[i]),
    v: values[i],
    dateKey: h.dateKey
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    slice.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${pad.top + innerH} L ${points[0].x} ${pad.top + innerH} Z`
      : '';

  const dots = points
    .map((p, i) => {
      const showLabel = slice.length <= 8 || i % 2 === 0 || i === slice.length - 1;
      const showVal = slice.length <= 7 || i === 0 || i === slice.length - 1;
      return `
      <circle cx="${p.x}" cy="${p.y}" r="5.5" class="chart-weight-dot">
        <title>${p.dateKey}: ${p.v.toFixed(1)} ${wUnit}</title>
      </circle>
      ${showVal ? `<text x="${p.x}" y="${p.y - 10}" text-anchor="middle" class="chart-value-text">${p.v.toFixed(1)}</text>` : ''}
      ${showLabel ? `<text x="${p.x}" y="${height - 12}" text-anchor="middle" class="chart-axis-text">${shortLabel(p.dateKey)}</text>` : ''}
    `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Weight tracker graph in ${wUnit}">
      <defs>
        <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--yellow)" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="var(--yellow)" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridLines}
      ${goalLineHtml}
      ${areaPath ? `<path d="${areaPath}" fill="url(#weightAreaGrad)" />` : ''}
      ${slice.length > 1 ? `<path d="${linePath}" class="chart-line" />` : ''}
      ${dots}
    </svg>
  `;
}

export function renderTaskCompletionChart(container, trendData) {
  const hasAny = trendData.some((d) => d.total > 0);
  if (!hasAny) {
    container.innerHTML = `<div class="chart-empty">Add and check off tasks to see your daily completion % trend.</div>`;
    return;
  }

  const width = 560;
  const height = 225;
  const pad = { top: 24, right: 14, bottom: 38, left: 14 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const slotW = innerW / trendData.length;
  const trackW = Math.min(18, slotW * 0.48);

  let highlightIdx = trendData.length - 1;
  for (let i = trendData.length - 1; i >= 0; i--) {
    if (trendData[i].total > 0) {
      highlightIdx = i;
      break;
    }
  }

  const bars = trendData
    .map((d, i) => {
      const cx = pad.left + i * slotW + slotW / 2;
      const x = cx - trackW / 2;
      const isHi = i === highlightIdx;
      const showLabel = i % 2 === 0 || i === trendData.length - 1 || isHi;
      const fillH = d.total > 0 ? Math.max(8, (d.percent / 100) * innerH) : 0;
      const fillY = pad.top + innerH - fillH;

      return `
      <g class="capsule-group">
        ${isHi ? `<rect x="${x - 6}" y="${pad.top - 6}" width="${trackW + 12}" height="${innerH + 12}" rx="8" class="capsule-highlight-frame" />` : ''}
        <rect x="${x}" y="${pad.top}" width="${trackW}" height="${innerH}" rx="4" class="capsule-track">
          <title>${d.dateKey}: ${d.total > 0 ? `${d.completed}/${d.total} (${d.percent}%)` : 'No tasks'}</title>
        </rect>
        ${fillH > 0 ? `<rect x="${x}" y="${fillY}" width="${trackW}" height="${fillH}" rx="4" class="capsule-fill">
          <title>${d.dateKey}: ${d.completed}/${d.total} (${d.percent}%)</title>
        </rect>` : ''}
        ${d.total > 0 && (isHi || trendData.length <= 10) ? `<text x="${cx}" y="${pad.top - 10}" text-anchor="middle" class="chart-value-text">${d.percent}%</text>` : ''}
        ${showLabel ? `<text x="${cx}" y="${height - 10}" text-anchor="middle" class="chart-axis-text ${isHi ? 'is-bold' : ''}">${shortLabel(d.dateKey)}</text>` : ''}
      </g>
    `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Daily task completion percentage">
      ${bars}
    </svg>
  `;
}

export function renderDistanceChart(container, runs, unit = 'km') {
  const slice = runs.filter((r) => Number(r.distanceKm) > 0).slice(-10);
  if (slice.length === 0) {
    container.innerHTML = `<div class="chart-empty">Log a run with distance to see your distance trend.</div>`;
    return;
  }

  const width = 560;
  const height = 225;
  const pad = { top: 26, right: 16, bottom: 38, left: 16 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = slice.map((r) => displayDistance(r.distanceKm, unit) || 0);
  const maxVal = Math.max(...values, 1);
  const yMax = maxVal * 1.15;

  const slotW = innerW / slice.length;
  const trackW = Math.min(20, slotW * 0.45);
  const highlightIdx = values.indexOf(maxVal);

  const bars = slice
    .map((r, i) => {
      const v = values[i];
      const cx = pad.left + i * slotW + slotW / 2;
      const x = cx - trackW / 2;
      const isHi = i === highlightIdx;
      const fillH = Math.max(8, (v / yMax) * innerH);
      const fillY = pad.top + innerH - fillH;

      return `
      <g class="capsule-group">
        ${isHi ? `<rect x="${x - 6}" y="${pad.top - 6}" width="${trackW + 12}" height="${innerH + 12}" rx="8" class="capsule-highlight-frame" />` : ''}
        <rect x="${x}" y="${pad.top}" width="${trackW}" height="${innerH}" rx="4" class="capsule-track">
          <title>${r.dateKey}: ${v.toFixed(2)} ${unit}</title>
        </rect>
        <rect x="${x}" y="${fillY}" width="${trackW}" height="${fillH}" rx="4" class="capsule-fill">
          <title>${r.dateKey}: ${v.toFixed(2)} ${unit}</title>
        </rect>
        <text x="${cx}" y="${pad.top - 10}" text-anchor="middle" class="chart-value-text">${v.toFixed(1)}</text>
        <text x="${cx}" y="${height - 10}" text-anchor="middle" class="chart-axis-text ${isHi ? 'is-bold' : ''}">${shortLabel(r.dateKey)}</text>
      </g>
    `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Distance per run in ${unit}">
      ${bars}
    </svg>
  `;
}

export function renderSpeedChart(container, runs, unit = 'km') {
  const slice = runs.filter((r) => Number(r.speedKmh) > 0).slice(-14);
  if (slice.length === 0) {
    container.innerHTML = `<div class="chart-empty">Log distance + duration (or speed) to see your speed trend.</div>`;
    return;
  }

  const width = 560;
  const height = 210;
  const pad = { top: 24, right: 20, bottom: 36, left: 42 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const speedUnit = unit === 'mi' ? 'mph' : 'km/h';
  const values = slice.map((r) => displaySpeed(r.speedKmh, unit) || 0);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(maxVal - minVal, 1);
  const yMin = Math.max(0, Math.floor((minVal - range * 0.25) * 10) / 10);
  const yMax = Math.ceil((maxVal + range * 0.25) * 10) / 10;

  const xFor = (i) =>
    slice.length === 1
      ? pad.left + innerW / 2
      : pad.left + (i / (slice.length - 1)) * innerW;
  const yFor = (v) => pad.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;

  const gridLines = [0, 0.5, 1]
    .map((t) => {
      const val = yMin + (yMax - yMin) * t;
      const y = pad.top + innerH - t * innerH;
      return `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid" />
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-axis-text">${val.toFixed(1)}</text>
    `;
    })
    .join('');

  const points = slice.map((r, i) => ({ x: xFor(i), y: yFor(values[i]), v: values[i], dateKey: r.dateKey }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  const dots = points
    .map((p, i) => {
      const showLabel = slice.length <= 8 || i % 2 === 0 || i === slice.length - 1;
      return `
      <circle cx="${p.x}" cy="${p.y}" r="5" class="chart-dot">
        <title>${p.dateKey}: ${p.v.toFixed(1)} ${speedUnit}</title>
      </circle>
      ${showLabel ? `<text x="${p.x}" y="${height - 12}" text-anchor="middle" class="chart-axis-text">${shortLabel(p.dateKey)}</text>` : ''}
    `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Average speed trend in ${speedUnit}">
      ${gridLines}
      ${slice.length > 1 ? `<path d="${linePath}" class="chart-line" />` : ''}
      ${dots}
    </svg>
  `;
}

export function renderSpendChart(container, trendData, currencySymbol = '₹') {
  const hasAny = trendData.some((d) => d.total > 0);
  if (!hasAny) {
    container.innerHTML = `<div class="chart-empty">Log expenses to see your 14-day Necessary vs. Not Necessary spending trend.</div>`;
    return;
  }

  const width = 560;
  const height = 225;
  const pad = { top: 26, right: 14, bottom: 38, left: 14 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...trendData.map((d) => d.total), 1);
  const yMax = maxVal * 1.15;

  const slotW = innerW / trendData.length;
  const trackW = Math.min(18, slotW * 0.48);

  let highlightIdx = trendData.length - 1;
  let peakVal = -1;
  trendData.forEach((d, i) => {
    if (d.total >= peakVal && d.total > 0) {
      peakVal = d.total;
      highlightIdx = i;
    }
  });

  const bars = trendData
    .map((d, i) => {
      const cx = pad.left + i * slotW + slotW / 2;
      const x = cx - trackW / 2;
      const isHi = i === highlightIdx;
      const showLabel = i % 2 === 0 || i === trendData.length - 1 || isHi;

      const totalH = d.total > 0 ? Math.max(8, (d.total / yMax) * innerH) : 0;
      const necH = d.total > 0 ? (d.necessaryTotal / d.total) * totalH : 0;
      const unnecH = Math.max(0, totalH - necH);

      const necY = pad.top + innerH - necH;
      const unnecY = necY - unnecH;

      const titleText =
        d.total > 0
          ? `${d.dateKey}: ${currencySymbol}${Math.round(d.total)} (Necessary: ${currencySymbol}${Math.round(d.necessaryTotal)}, Not Necessary: ${currencySymbol}${Math.round(d.unnecessaryTotal)})`
          : `${d.dateKey}: No spend`;

      return `
      <g class="capsule-group">
        ${isHi ? `<rect x="${x - 6}" y="${pad.top - 6}" width="${trackW + 12}" height="${innerH + 12}" rx="8" class="capsule-highlight-frame" />` : ''}
        <rect x="${x}" y="${pad.top}" width="${trackW}" height="${innerH}" rx="4" class="capsule-track">
          <title>${titleText}</title>
        </rect>
        ${necH > 0 ? `<rect x="${x}" y="${necY}" width="${trackW}" height="${necH}" rx="3" class="capsule-fill-nec">
          <title>${titleText}</title>
        </rect>` : ''}
        ${unnecH > 0 ? `<rect x="${x}" y="${unnecY}" width="${trackW}" height="${unnecH}" rx="3" class="capsule-fill-unnec">
          <title>${titleText}</title>
        </rect>` : ''}
        ${isHi && d.total > 0 ? `<text x="${cx}" y="${pad.top - 10}" text-anchor="middle" class="chart-value-text">${currencySymbol}${Math.round(d.total)}</text>` : ''}
        ${showLabel ? `<text x="${cx}" y="${height - 10}" text-anchor="middle" class="chart-axis-text ${isHi ? 'is-bold' : ''}">${shortLabel(d.dateKey)}</text>` : ''}
      </g>
    `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="14-day spending trend">
      ${bars}
    </svg>
  `;
}
