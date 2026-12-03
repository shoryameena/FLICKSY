import { createMediaCard, createSkeletonRow } from '../components/card.js';
import { fetchCatalog } from '../services/api.js';
import {
  clearReactions,
  clearSavedList,
  computePreferenceProfile,
  loadLibrary,
  restoreLibrarySnapshot,
} from '../services/storage.js';
import { announce, clearNode, createStateBox, el, showToast } from '../utils/dom.js';

export function initMyListPage({ onOpenDetails, onGoDiscover, onLibraryChanged }) {
  const listRoot = document.getElementById('list-grid-region');
  const sortSelect = document.getElementById('list-sort');
  const clearListBtn = document.getElementById('clear-list-btn');
  const resetReactionsBtn = document.getElementById('reset-reactions-btn');
  const mediaButtons = [...document.querySelectorAll('[data-list-media]')];

  const tasteSection = document.getElementById('taste-shelf-section');
  const tasteReason = document.getElementById('taste-shelf-reason');
  const tasteGrid = document.getElementById('taste-shelf-grid');

  let mediaFilter = 'all';
  let tasteAbort = null;
  let lastTasteSignature = '';

  for (const btn of mediaButtons) {
    btn.addEventListener('click', () => {
      mediaFilter = btn.getAttribute('data-list-media') || 'all';
      for (const b of mediaButtons) {
        b.classList.toggle('is-active', b === btn);
      }
      render();
    });
  }

  sortSelect.addEventListener('change', () => render());

  clearListBtn.addEventListener('click', () => {
    const { previous } = clearSavedList();
    render();
    onLibraryChanged(loadLibrary());
    showToast('Saved list cleared from this browser.', {
      actionLabel: 'Undo',
      onAction: () => {
        const restored = restoreLibrarySnapshot(previous);
        render();
        onLibraryChanged(restored);
      },
    });
  });

  resetReactionsBtn.addEventListener('click', () => {
    const { previous } = clearReactions();
    render();
    onLibraryChanged(loadLibrary());
    showToast('Likes and dislikes reset.', {
      actionLabel: 'Undo',
      onAction: () => {
        const restored = restoreLibrarySnapshot(previous);
        render();
        onLibraryChanged(restored);
      },
    });
  });

  async function renderTasteShelf(library) {
    const profile = computePreferenceProfile(library);
    if (profile.likedGenres.length === 0 && profile.preferredLanguages.length === 0) {
      tasteSection.hidden = true;
      lastTasteSignature = '';
      return;
    }

    const targetMedia = profile.preferredMediaTypes[0] || 'movie';
    const topGenres = profile.likedGenres.slice(0, 2);
    const sig = `${targetMedia}:${topGenres.join(',')}:${profile.preferredLanguages[0] || ''}`;

    tasteSection.hidden = false;
    if (sig === lastTasteSignature && tasteGrid.childElementCount > 0) {
      return;
    }
    lastTasteSignature = sig;

    if (tasteAbort) tasteAbort.abort();
    tasteAbort = new AbortController();

    tasteReason.textContent = `Based on your local likes & saved ${targetMedia === 'tv' ? 'series' : 'movies'} in this browser.`;
    clearNode(tasteGrid);
    tasteGrid.appendChild(createSkeletonRow(4));

    try {
      const data = await fetchCatalog(
        {
          shelf: 'discover',
          media: targetMedia,
          genre: topGenres.join(','),
          language: profile.preferredLanguages[0] || '',
          sort: 'top_rated',
          page: 1,
        },
        tasteAbort.signal
      );

      clearNode(tasteGrid);
      const excluded = new Set([
        ...Object.keys(library.savedItems),
        ...profile.excludedKeys,
      ]);
      const picks = (data.items || []).filter((item) => !excluded.has(item.key)).slice(0, 8);

      if (picks.length === 0) {
        tasteSection.hidden = true;
        return;
      }

      for (const item of picks) {
        tasteGrid.appendChild(
          createMediaCard(item, data.imageConfig, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, data.imageConfig),
            onLibraryChanged,
          })
        );
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      clearNode(tasteGrid);
      tasteGrid.appendChild(
        createStateBox({
          title: 'Taste shelf paused',
          message: 'Live TMDB suggestions are unavailable right now, while your saved list stays intact above.',
          isError: false,
        })
      );
    }
  }

  function render() {
    const library = loadLibrary();
    const allSaved = Object.values(library.savedItems);
    const filtered = allSaved.filter((entry) => mediaFilter === 'all' || entry.mediaType === mediaFilter);

    const sortKey = sortSelect.value;
    filtered.sort((a, b) => {
      if (sortKey === 'title') {
        return a.titleSnapshot.localeCompare(b.titleSnapshot);
      }
      if (sortKey === 'releaseDate') {
        return String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
      }
      return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
    });

    clearNode(listRoot);

    if (allSaved.length === 0) {
      listRoot.appendChild(
        createStateBox({
          title: 'Your watchlist is empty',
          message: 'Save films or series from Discover, Genre Exploration, or AI Studio to build your collection.',
          actionLabel: 'Explore Discover',
          onAction: onGoDiscover,
        })
      );
    } else if (filtered.length === 0) {
      listRoot.appendChild(
        createStateBox({
          title: `No saved ${mediaFilter === 'tv' ? 'TV series' : 'movies'} yet`,
          message: 'Switch back to All or discover more titles.',
          actionLabel: 'Show All Saved',
          onAction: () => {
            mediaFilter = 'all';
            for (const b of mediaButtons) {
              b.classList.toggle('is-active', b.getAttribute('data-list-media') === 'all');
            }
            render();
          },
        })
      );
    } else {
      const grid = el('div', { className: 'poster-grid' });
      for (const savedItem of filtered) {
        const cardItem = {
          ...savedItem,
          title: savedItem.titleSnapshot,
        };
        grid.appendChild(
          createMediaCard(cardItem, null, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, null),
            onLibraryChanged: (nextLib) => {
              onLibraryChanged(nextLib);
              render();
            },
          })
        );
      }
      listRoot.appendChild(grid);
    }

    announce(`Showing ${filtered.length} saved titles.`);
    renderTasteShelf(library);
  }

  return { render };
}
