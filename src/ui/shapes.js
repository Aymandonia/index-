/* ==========================================================================
   M3 EXPRESSIVE SHAPE LIBRARY & WAVY PROGRESS (Adapted from Expressive Kit)
   ========================================================================== */

function superformula(m, n, rot = 0) {
  return (t) => {
    const a = (m * (t + rot)) / 4;
    return (Math.abs(Math.cos(a)) ** n + Math.abs(Math.sin(a)) ** n) ** (-1 / n);
  };
}

function lp(a, b, pw, rot = 0) {
  return (t) => {
    const u = t + rot;
    return ((Math.abs(Math.sin(u) / a) ** pw) + (Math.abs(Math.cos(u) / b) ** pw)) ** (-1 / pw);
  };
}

const SHAPES = {
  circle: () => 1,
  cookie4: (t) => 1 + 0.08 * Math.cos(4 * t),
  cookie6: (t) => 1 + 0.12 * Math.cos(6 * t),
  cookie9: (t) => 1 + 0.075 * Math.cos(9 * t),
  clover4: (t) => 0.9 + 0.22 * (Math.abs(Math.cos(2 * t)) ** 1.6),
  flower5: (t) => 1 + 0.16 * Math.cos(5 * t),
  sunny: (t) => 1 + 0.04 * Math.cos(8 * t + 0.4),
  softBurst: (t) => 1 + 0.07 * Math.cos(10 * t),
  burst: (t) => 1 + 0.13 * Math.cos(10 * t),
  pebble: (t) => 0.94 + 0.12 * Math.cos(3 * t),
  gem: superformula(6, 3.6, Math.PI / 6),
  diamond: lp(0.82, 1, 1.25),
};

const N_PTS = 160;
const pathCache = {};

export function shapePath(name = 'cookie9') {
  if (pathCache[name]) return pathCache[name];
  const fn = SHAPES[name] || SHAPES.cookie9;
  const rs = [];
  let max = 0;
  for (let i = 0; i < N_PTS; i += 1) {
    const r = fn((i / N_PTS) * 2 * Math.PI);
    rs.push(r);
    if (r > max) max = r;
  }
  let d = '';
  for (let i = 0; i < N_PTS; i += 1) {
    const nr = rs[i] / max;
    const t = (i / N_PTS) * 2 * Math.PI;
    d += `${i ? 'L' : 'M'}${(nr * Math.sin(t)).toFixed(4)} ${(-nr * Math.cos(t)).toFixed(4)}`;
  }
  pathCache[name] = `${d}Z`;
  return pathCache[name];
}

import { icon as renderIcon } from './icons.js';

export function renderShapeAvatar({ shape = 'cookie9', size = 44, tone = 'primary-container', icon = '', text = '' } = {}) {
  const path = shapePath(shape);
  const content = icon
    ? `<span class="ex-shape-c" style="transform:scale(${(size / 48).toFixed(2)});">${renderIcon(icon, { filled: true })}</span>`
    : text
      ? `<span class="ex-shape-c" style="font-size:${Math.round(size * 0.4)}px;">${text}</span>`
      : '';
  return `
    <span class="ex-shape t-${tone}" style="width:${size}px;height:${size}px;" aria-hidden="true">
      <svg viewBox="-1 -1 2 2"><path d="${path}"></path></svg>
      ${content}
    </span>
  `;
}

export function renderWavyProgressSvg(fraction) {
  const val = Math.max(0, Math.min(1, Number(fraction) || 0));
  const W = 400;
  const amp = 3;
  const wl = 24;
  const split = W * val;
  let d = 'M2 7';
  for (let x = 2; x <= Math.max(2, split - 6); x += 2) {
    d += `L${x} ${(7 + amp * Math.sin((x / wl) * 2 * Math.PI)).toFixed(2)}`;
  }
  const waveEl = val > 0.01 ? `<path class="wave" d="${d}" vector-effect="non-scaling-stroke"></path>` : '';
  const restEl = val < 0.99
    ? `<line class="rest" x1="${Math.min(W - 2, split + 6)}" y1="7" x2="${W - 2}" y2="7" vector-effect="non-scaling-stroke"></line><circle class="stop" cx="${W - 4}" cy="7" r="2"></circle>`
    : '';
  return `<svg viewBox="0 0 ${W} 14" preserveAspectRatio="none" aria-hidden="true">${waveEl}${restEl}</svg>`;
}
