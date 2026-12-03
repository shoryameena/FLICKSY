import { createMediaCard, createSkeletonRow } from '../components/card.js';
import { fetchSearch } from '../services/api.js';
import { announce, clearNode, createStateBox, el } from '../utils/dom.js';

const STARTER_SEARCHES = ['Inception', 'Knives Out', 'Interstellar', 'Severance', 'Parasite'];

export function initSearchPage({ onOpenDetails, onLibraryChanged }) {
  const form = document.getElementById('page-search-form');
  const input = document.getElementById('page-search-input');
  const clearBtn = document.getElementById('search-clear-btn');
  const resultsRoot = document.getElementById('search-results-region');
  const mediaBtns = [...document.querySelectorAll('[data-search-media]')];

  let currentMedia = 'multi';
  let debounceTimer = null;
  let activeAbort = null;
  let requestSeq = 0;
  let currentItems = [];
  let currentPage = 1;
  let lastQuery = '';
  let imageConfig = null;

  function syncClearButton() {
    if (clearBtn) {
      clearBtn.hidden = input.value.trim().length === 0;
    }
  }

  for (const btn of mediaBtns) {
    btn.addEventListener('click', () => {
      currentMedia = btn.getAttribute('data-search-media') || 'multi';
      for (const b of mediaBtns) {
        b.classList.toggle('is-active', b === btn);
      }
      if (input.value.trim()) {
        executeSearch(input.value.trim(), 1);
      }
    });
  }

  function renderEmptyPromptState() {
    clearNode(resultsRoot);
    const starterRow = el(
      'div',
      { className: 'relax-row' },
      ...STARTER_SEARCHES.map((term) =>
        el(
          'button',
          {
            type: 'button',
            className: 'sample-link',
            onClick: () => setQueryAndSearch(term),
          },
          term
        )
      )
    );
    resultsRoot.appendChild(
      createStateBox({
        title: 'Search the TMDB catalog',
        message: 'Start typing a film or series title above, or try one of these:',
        extraNode: starterRow,
      })
    );
  }

  async function executeSearch(query, page = 1) {
    const trimmed = query.trim();
    syncClearButton();

    if (!trimmed) {
      if (activeAbort) activeAbort.abort();
      renderEmptyPromptState();
      return;
    }

    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();
    const mySeq = ++requestSeq;
    lastQuery = trimmed;
    currentPage = page;

    if (page === 1) {
      currentItems = [];
      clearNode(resultsRoot);
      resultsRoot.appendChild(el('div', { className: 'poster-grid' }, createSkeletonRow(8)));
    } else {
      const existingBtn = resultsRoot.querySelector('.load-more-wrap button');
      if (existingBtn) {
        existingBtn.dataset.loading = '1';
        existingBtn.setAttribute('aria-busy', 'true');
        existingBtn.textContent = 'Loading more…';
      }
    }

    try {
      const data = await fetchSearch(
        { q: trimmed, media: currentMedia, page },
        activeAbort.signal
      );

      if (mySeq !== requestSeq) return;

      imageConfig = data.imageConfig || imageConfig;
      const newItems = data.items || [];
      currentItems = page === 1 ? newItems : [...currentItems, ...newItems];

      if (page === 1) {
        clearNode(resultsRoot);
        if (currentItems.length === 0) {
          resultsRoot.appendChild(
            createStateBox({
              title: `No results found for "${trimmed}"`,
              message: 'Check the spelling or switch between All, Movies, and TV Series.',
              actionLabel: 'Clear search',
              onAction: () => setQueryAndSearch(''),
            })
          );
          return;
        }
        resultsRoot.appendChild(el('div', { className: 'poster-grid' }));
      }

      const grid = resultsRoot.querySelector('.poster-grid');
      const existingKeys = new Set([...grid.children].map((n) => n.getAttribute('data-key')));
      for (const item of newItems) {
        if (existingKeys.has(item.key)) continue;
        grid.appendChild(
          createMediaCard(item, imageConfig, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, imageConfig),
            onLibraryChanged,
          })
        );
      }

      let loadMoreWrap = resultsRoot.querySelector('.load-more-wrap');
      if (data.page < data.totalPages) {
        if (!loadMoreWrap) {
          loadMoreWrap = el(
            'div',
            { className: 'load-more-wrap' },
            el('button', {
              type: 'button',
              className: 'btn-secondary',
              onClick: (evt) => {
                if (evt.currentTarget.dataset.loading === '1') return;
                executeSearch(lastQuery, currentPage + 1);
              },
            })
          );
          resultsRoot.appendChild(loadMoreWrap);
        }
        const btn = loadMoreWrap.querySelector('button');
        btn.dataset.loading = '0';
        btn.removeAttribute('aria-busy');
        btn.textContent = `Load more (${currentItems.length} shown)`;
      } else if (loadMoreWrap) {
        loadMoreWrap.remove();
      }

      announce(`Found ${currentItems.length} results for ${trimmed}.`);
    } catch (err) {
      if (err?.name === 'AbortError' || mySeq !== requestSeq) return;
      if (page > 1) {
        const existingBtn = resultsRoot.querySelector('.load-more-wrap button');
        if (existingBtn) {
          existingBtn.dataset.loading = '0';
          existingBtn.removeAttribute('aria-busy');
          existingBtn.textContent = 'Retry loading more';
        }
        return;
      }
      clearNode(resultsRoot);
      resultsRoot.appendChild(
        createStateBox({
          title: 'Search failed',
          message: err?.message || 'Unable to complete search.',
          isError: true,
          actionLabel: 'Retry',
          onAction: () => executeSearch(trimmed, page),
        })
      );
    }
  }

  input.addEventListener('input', () => {
    syncClearButton();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      executeSearch(input.value, 1);
    }, 280);
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    syncClearButton();
    executeSearch('', 1);
    input.focus();
  });

  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    clearTimeout(debounceTimer);
    executeSearch(input.value, 1);
  });

  function setQueryAndSearch(q) {
    input.value = q || '';
    syncClearButton();
    executeSearch(input.value, 1);
  }

  function focusInput() {
    input.focus();
    input.select();
  }

  executeSearch('', 1);

  return { setQueryAndSearch, focusInput };
}
