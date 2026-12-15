/**
 * Material Symbols Rounded inline SVG icon set (0ms paint, offline-safe, RTL-aware).
 */
const PATHS = {
  grid_view: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  category: '<path d="M12 3.5 6 12.5h12L12 3.5z"/><circle cx="17.5" cy="17.5" r="3.5"/><rect x="4" y="14" width="6.5" height="6.5" rx="1.5"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.2" r="0.6" fill="currentColor"/>',
  bookmark: '<path d="M6 4.5A2 2 0 0 1 8 2.5h8a2 2 0 0 1 2 2v16.5l-6-3.6-6 3.6V4.5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  play_arrow: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.24.67l10.2-6.8a.8.8 0 0 0 0-1.34l-10.2-6.8A.8.8 0 0 0 8 5.2z"/>',
  dark_mode: '<path d="M20.35 15.35A9 9 0 0 1 8.65 3.65 9 9 0 1 0 20.35 15.35z"/>',
  light_mode: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  tune: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8M4 12h16"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  menu_book: '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v16H4.5A2.5 2.5 0 0 0 2 21V5.5zM22 5.5A2.5 2.5 0 0 0 19.5 3H12v16h7.5a2.5 2.5 0 0 1 2.5 2V5.5z"/>',
  computer: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9 16v4M15 16v4"/>',
  translate: '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
  auto_awesome: '<path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="m19 15 .9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9L19 15z"/>',
  local_fire_department: '<path d="M12 2.5c1.5 3.1 5 5.3 5 9.3a5 5 0 0 1-10 0c0-1.9.9-3.5 2-4.8-.2 1.4.6 2.4 1.8 2.4 1.1 0 1.7-1 1.2-2.6-.3-1.1-.5-2.6 0-4.3z"/>',
  arrow_back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrow_forward: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  lightbulb: '<path d="M9 18h6M10 21.5h4M12 2.5a6.8 6.8 0 0 0-3.9 12.4c.6.5 1 1.2 1 2v.1h5.8v-.1c0-.8.4-1.5 1-2A6.8 6.8 0 0 0 12 2.5z"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4c2.5-1.2 5 .8 7.5 0S17.5 3 19 4v9c-1.5-1-4 .8-6.5 0S7.5 12 5 13"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  delete: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14"/>',
  star: '<path d="m12 2.5 2.85 5.8 6.4.93-4.62 4.5 1.1 6.37L12 17.1l-5.73 3 1.1-6.37-4.62-4.5 6.4-.93L12 2.5z"/>',
  check_circle: '<circle cx="12" cy="12" r="9"/><path d="m8.8 12.2 2.2 2.2 4.4-4.6"/>',
  cancel: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
};

const DIRECTIONAL = new Set(['arrow_back', 'arrow_forward']);

export function icon(name, { filled = false, directional = DIRECTIONAL.has(name), cls = '' } = {}) {
  const body = PATHS[name] || '';
  const classes = [
    'ex-icon',
    filled ? 'is-filled' : '',
    directional ? 'is-directional' : '',
    cls,
  ]
    .filter(Boolean)
    .join(' ');
  const fillAttr = filled ? 'currentColor' : 'none';
  const strokeAttr = filled ? 'none' : 'currentColor';
  // For icons with internal strokes when filled (like error/check_circle/cancel/lightbulb), keep stroke cleanly
  const isComposite = filled && (name === 'error' || name === 'check_circle' || name === 'cancel' || name === 'lightbulb');
  const svgAttrs = isComposite
    ? 'fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"'
    : `fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`;
  if (filled && name === 'lightbulb') {
    const bulbBody = '<path d="M12 2.5a6.8 6.8 0 0 0-3.9 12.4c.6.5 1 1.2 1 2v.1h5.8v-.1c0-.8.4-1.5 1-2A6.8 6.8 0 0 0 12 2.5z" fill="currentColor"/><path d="M9 19h6M10 21.5h4"/>';
    return `<span class="${classes}" aria-hidden="true"><svg viewBox="0 0 24 24" ${svgAttrs}>${bulbBody}</svg></span>`;
  }
  return `<span class="${classes}" aria-hidden="true"><svg viewBox="0 0 24 24" ${svgAttrs}>${body}</svg></span>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const name = el.dataset.icon;
    const filled = el.dataset.filled === 'true';
    const sm = el.dataset.sm === 'true';
    const extraCls = el.dataset.iconClass || '';
    const cls = [sm ? 'sm' : '', extraCls].filter(Boolean).join(' ');
    el.outerHTML = icon(name, { filled, cls });
  });
}

export const Icons = {
  moon: icon('dark_mode'),
  sun: icon('light_mode'),
  starFilled: icon('star', { filled: true, cls: 'sm' }),
  starOutline: icon('star', { cls: 'sm' }),
  bookmarkFilled: icon('bookmark', { filled: true }),
  bookmarkOutline: icon('bookmark'),
  flagFilled: icon('flag', { filled: true }),
  flagOutline: icon('flag'),
  checkCircle: icon('check_circle', { filled: true }),
  crossCircle: icon('cancel', { filled: true }),
  bulb: icon('lightbulb', { filled: true }),
  trash: icon('delete'),
  play: icon('play_arrow', { filled: true }),
  flame: icon('local_fire_department', { filled: true, cls: 'sm' }),
};
