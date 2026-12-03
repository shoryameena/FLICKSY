export const DEFAULT_CLIENT_IMAGE_CONFIG = Object.freeze({
  secureBaseUrl: 'https://image.tmdb.org/t/p/',
  posterSizes: ['w185', 'w342', 'w500', 'w780', 'original'],
  backdropSizes: ['w300', 'w780', 'w1280', 'original'],
});

/**
 * Safe DOM element builder. Text strings are always assigned via textContent (never innerHTML).
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') {
      node.className = value;
    } else if (key === 'dataset' && typeof value === 'object') {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv !== undefined && dv !== null) {
          node.dataset[dk] = String(dv);
        }
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }

  return node;
}

export function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function announce(message) {
  const region = document.getElementById('live-announcer');
  if (!region) return;
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}

export function showToast(message, { actionLabel = null, onAction = null, durationMs = 4500 } = {}) {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const toast = el('div', { className: 'toast', role: 'status' }, el('span', {}, message));

  if (actionLabel && typeof onAction === 'function') {
    const btn = el(
      'button',
      {
        type: 'button',
        className: 'btn-secondary btn-sm',
        onClick: () => {
          onAction();
          toast.remove();
        },
      },
      actionLabel
    );
    toast.appendChild(btn);
  }

  region.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, durationMs);
}

export function buildPosterUrl(posterPath, imageConfig = DEFAULT_CLIENT_IMAGE_CONFIG, preferredSize = 'w342') {
  if (!posterPath) return '/assets/poster-fallback.svg';
  const base = imageConfig?.secureBaseUrl || DEFAULT_CLIENT_IMAGE_CONFIG.secureBaseUrl;
  const sizes = imageConfig?.posterSizes || DEFAULT_CLIENT_IMAGE_CONFIG.posterSizes;
  const size = sizes.includes(preferredSize) ? preferredSize : sizes[Math.min(2, sizes.length - 1)] || 'w342';
  return `${base}${size}${posterPath}`;
}

export function buildBackdropUrl(backdropPath, imageConfig = DEFAULT_CLIENT_IMAGE_CONFIG, preferredSize = 'w1280') {
  if (!backdropPath) return null;
  const base = imageConfig?.secureBaseUrl || DEFAULT_CLIENT_IMAGE_CONFIG.secureBaseUrl;
  const sizes = imageConfig?.backdropSizes || DEFAULT_CLIENT_IMAGE_CONFIG.backdropSizes;
  const size = sizes.includes(preferredSize) ? preferredSize : sizes[sizes.length - 1] || 'w1280';
  return `${base}${size}${backdropPath}`;
}

export function createSvgIcon(paths, { size = 16, viewBox = '0 0 24 24', fill = 'none', stroke = 'currentColor' } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', fill);
  svg.setAttribute('stroke', stroke);
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ui-icon');

  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

export function createThumbUpIcon(size = 15) {
  return createSvgIcon(
    [
      'M7 10v12',
      'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z',
    ],
    { size }
  );
}

export function createThumbDownIcon(size = 15) {
  return createSvgIcon(
    [
      'M17 14V2',
      'M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z',
    ],
    { size }
  );
}

export function createPlayIcon(size = 15) {
  return createSvgIcon(['M6 4l14 8-14 8V4z'], { size, fill: 'currentColor', stroke: 'none' });
}

export function createExternalIcon(size = 14) {
  return createSvgIcon(['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'], { size });
}

export function createStateBox({ title, message, isError = false, actionLabel = null, onAction = null, extraNode = null }) {
  return el(
    'div',
    { className: `state-box${isError ? ' state-box-error' : ''}` },
    el('strong', {}, title),
    message ? el('p', { className: 'section-caption' }, message) : null,
    extraNode,
    actionLabel && typeof onAction === 'function'
      ? el('button', { type: 'button', className: 'btn-primary', onClick: onAction }, actionLabel)
      : null
  );
}
