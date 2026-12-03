import { createMediaCard, createSkeletonRow } from '../components/card.js';
import { fetchCatalog } from '../services/api.js';
import { isItemSaved, loadLibrary, toggleSaveItem } from '../services/storage.js';
import {
  announce,
  buildBackdropUrl,
  clearNode,
  createStateBox,
  createSvgIcon,
  el,
} from '../utils/dom.js';

const GENRE_CARDS = [
  { slug: 'action', name: 'Action', note: 'High-stakes kinetic', accent: '#f97316', icon: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'] },
  { slug: 'adventure', name: 'Adventure', note: 'Grand expeditions', accent: '#eab308', icon: ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M16.24 7.76l-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z'] },
  { slug: 'sci-fi', name: 'Sci-Fi', note: 'Future & cosmic noir', accent: '#38bdf8', icon: ['M12 2a4 10 0 1 0 0 20 4 10 0 1 0 0-20z', 'M2 12a10 4 0 1 0 20 0 10 4 0 1 0-20 0z'] },
  { slug: 'thriller', name: 'Thriller', note: 'Tension & twists', accent: '#a78bfa', icon: ['M2 12h4l3-7 6 14 3-7h4'] },
  { slug: 'horror', name: 'Horror', note: 'Midnight dread', accent: '#ef4444', icon: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'] },
  { slug: 'romance', name: 'Romance', note: 'Intimate chemistry', accent: '#ec4899', icon: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'] },
  { slug: 'comedy', name: 'Comedy', note: 'Wit & levity', accent: '#f59e0b', icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M8 14s1.5 2 4 2 4-2 4-2', 'M9 9h.01', 'M15 9h.01'] },
  { slug: 'drama', name: 'Drama', note: 'Human stories', accent: '#8b5cf6', icon: ['M4 4h16v16H4z', 'M4 9h16', 'M9 4v16'] },
  { slug: 'fantasy', name: 'Fantasy', note: 'Mythic realms', accent: '#6366f1', icon: ['M12 3l1.9 5.8L20 10l-5.2 3.2L16.5 19 12 15.6 7.5 19l1.7-5.8L4 10l6.1-1.2L12 3z'] },
  { slug: 'mystery', name: 'Mystery', note: 'Slow-burn puzzles', accent: '#14b8a6', icon: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'] },
  { slug: 'animation', name: 'Animation', note: 'Stylized worlds', accent: '#22c55e', icon: ['M12 2 2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'] },
  { slug: 'crime', name: 'Crime', note: 'Heists & noir', accent: '#94a3b8', icon: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'] },
  { slug: 'documentary', name: 'Documentary', note: 'Real perspectives', accent: '#06b6d4', icon: ['M23 7l-7 5 7 5V7z', 'M1 5h15v14H1z'] },
  { slug: 'musical', name: 'Musical', note: 'Score & rhythm', accent: '#d946ef', icon: ['M9 18V5l12-2v13', 'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M18 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'] },
  { slug: 'family', name: 'Family', note: 'Shared favorites', accent: '#10b981', icon: ['M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'] },
];

const CATALOG_TABS = {
  'popular-movie': { shelf: 'popular', media: 'movie', title: 'Popular Movies' },
  'top-rated-movie': { shelf: 'top-rated', media: 'movie', title: 'Top Rated Movies' },
  'now-playing-movie': { shelf: 'now-playing', media: 'movie', title: 'In Theaters Now' },
  'popular-tv': { shelf: 'popular', media: 'tv', title: 'Popular TV Series' },
};

export function initDiscoverPage({ onOpenDetails, onNavigateToAi, onSearchQuery, onLibraryChanged }) {
  // Hero elements
  const heroBackdrop = document.getElementById('hero-backdrop');
  const heroMetaText = document.getElementById('hero-meta-text');
  const tonightTitle = document.getElementById('tonight-title');
  const heroOverview = document.getElementById('hero-featured-overview');
  const heroExploreBtn = document.getElementById('hero-explore-btn');
  const heroExploreMoviesBtn = document.getElementById('hero-explore-movies-btn');
  const heroWatchlistBtn = document.getElementById('hero-watchlist-btn');
  const heroOpenAiBtn = document.getElementById('hero-open-ai-btn');
  const heroDots = document.getElementById('hero-dots');
  const heroPrevBtn = document.getElementById('hero-prev-btn');
  const heroNextBtn = document.getElementById('hero-next-btn');

  // Centered command search / AI dock
  const heroCommandForm = document.getElementById('hero-command-form');
  const heroInput = document.getElementById('hero-mood-input');
  const dockAiBtn = document.getElementById('dock-ai-btn');

  // Trending rail
  const trendingRail = document.getElementById('trending-rail');
  const trendingStatus = document.getElementById('trending-status');
  const trendingPrevBtn = document.getElementById('trending-prev-btn');
  const trendingNextBtn = document.getElementById('trending-next-btn');

  // Popular grid & tabs
  const popularHeading = document.getElementById('popular-heading');
  const popularRegion = document.getElementById('popular-movies-region');
  const catalogTabBtns = [...document.querySelectorAll('[data-catalog-tab]')];

  // Genre atelier & filters
  const genreGrid = document.getElementById('genre-cards-grid');
  const filterForm = document.getElementById('discover-filter-form');
  const clearFiltersBtn = document.getElementById('clear-filters-btn');
  const activeChipsRoot = document.getElementById('active-filter-chips');
  const filteredRegion = document.getElementById('filtered-results-region');

  let imageConfig = null;
  let heroItems = [];
  let heroIndex = 0;
  let heroTimer = null;

  let activeCatalogTab = 'popular-movie';
  let catalogAbort = null;

  let filterAbort = null;
  let filterPage = 1;
  let currentFilteredItems = [];

  // ------------------------------------------------------------------------
  // Hero Carousel
  // ------------------------------------------------------------------------
  function syncHeroWatchlistButton() {
    const item = heroItems[heroIndex];
    if (!item) return;
    const saved = isItemSaved(item.key, loadLibrary());
    heroWatchlistBtn.textContent = saved ? 'Saved' : '+ Save';
    heroWatchlistBtn.classList.toggle('is-saved', saved);
    heroWatchlistBtn.setAttribute('aria-pressed', String(saved));
  }

  function renderHeroSlide(index) {
    if (heroItems.length === 0) return;
    heroIndex = (index + heroItems.length) % heroItems.length;
    const item = heroItems[heroIndex];

    const bgUrl = buildBackdropUrl(item.backdropPath, imageConfig, 'w1280');
    if (bgUrl) {
      heroBackdrop.style.backgroundImage = `url("${bgUrl}")`;
    }

    const parts = [
      item.year || null,
      item.genreNames?.[0] || (item.mediaType === 'tv' ? 'TV Series' : 'Movie'),
      item.voteAverage !== null && item.voteAverage > 0 ? `★ ${item.voteAverage.toFixed(1)}` : null,
    ].filter(Boolean);

    heroMetaText.textContent = parts.join('  ·  ');
    if (tonightTitle) tonightTitle.textContent = item.title;
    heroOverview.textContent = item.overview || 'Explore verified TMDB credits, rating, and trailer.';

    syncHeroWatchlistButton();

    for (const [idx, dot] of [...heroDots.children].entries()) {
      dot.classList.toggle('is-active', idx === heroIndex);
    }
  }

  function startHeroAutoplay() {
    clearInterval(heroTimer);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (heroItems.length <= 1) return;
    heroTimer = setInterval(() => {
      renderHeroSlide(heroIndex + 1);
    }, 8500);
  }

  function setupHero(items) {
    const curated = items
      .filter((it) => it.backdropPath && (it.voteCount || 0) >= 100 && (it.voteAverage || 0) >= 7.0)
      .sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    const fallbackWithBackdrop = items.filter((it) => it.backdropPath);
    heroItems = (curated.length >= 3 ? curated : fallbackWithBackdrop).slice(0, 5);
    if (heroItems.length === 0) heroItems = items.slice(0, 5);
    clearNode(heroDots);

    heroItems.forEach((item, idx) => {
      heroDots.appendChild(
        el('button', {
          type: 'button',
          className: `hero-dot${idx === 0 ? ' is-active' : ''}`,
          'aria-label': `Show featured title ${idx + 1}: ${item.title}`,
          onClick: () => {
            renderHeroSlide(idx);
            startHeroAutoplay();
          },
        })
      );
    });

    renderHeroSlide(0);
    startHeroAutoplay();
  }

  heroExploreBtn.addEventListener('click', (evt) => {
    const item = heroItems[heroIndex];
    if (item) onOpenDetails(item, evt.currentTarget, imageConfig);
  });

  heroExploreMoviesBtn?.addEventListener('click', () => {
    document.getElementById('section-trending')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  heroWatchlistBtn.addEventListener('click', () => {
    const item = heroItems[heroIndex];
    if (!item) return;
    const res = toggleSaveItem(item);
    syncHeroWatchlistButton();
    announce(`${item.title} ${res.saved ? 'added to' : 'removed from'} My List.`);
    onLibraryChanged(res.library);
  });

  heroOpenAiBtn.addEventListener('click', () => onNavigateToAi(''));

  heroPrevBtn.addEventListener('click', () => {
    renderHeroSlide(heroIndex - 1);
    startHeroAutoplay();
  });

  heroNextBtn.addEventListener('click', () => {
    renderHeroSlide(heroIndex + 1);
    startHeroAutoplay();
  });

  heroCommandForm?.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const val = heroInput.value.trim();
    if (typeof onSearchQuery === 'function') {
      onSearchQuery(val);
    }
  });

  dockAiBtn?.addEventListener('click', () => {
    onNavigateToAi(heroInput.value.trim());
  });

  // ------------------------------------------------------------------------
  // Trending Carousel
  // ------------------------------------------------------------------------
  trendingPrevBtn.addEventListener('click', () => {
    trendingRail.scrollBy({ left: -560, behavior: 'smooth' });
  });
  trendingNextBtn.addEventListener('click', () => {
    trendingRail.scrollBy({ left: 560, behavior: 'smooth' });
  });
  trendingRail.addEventListener('keydown', (evt) => {
    if (evt.key === 'ArrowRight') trendingRail.scrollBy({ left: 320, behavior: 'smooth' });
    else if (evt.key === 'ArrowLeft') trendingRail.scrollBy({ left: -320, behavior: 'smooth' });
  });

  async function loadTrending() {
    clearNode(trendingStatus);
    clearNode(trendingRail);
    trendingRail.hidden = false;
    trendingRail.appendChild(createSkeletonRow(7));

    try {
      const data = await fetchCatalog({ shelf: 'trending', media: 'all', page: 1 });
      imageConfig = data.imageConfig || imageConfig;
      clearNode(trendingRail);

      if (!data.items || data.items.length === 0) {
        trendingRail.hidden = true;
        trendingStatus.appendChild(
          createStateBox({
            title: 'No trending titles available',
            message: 'Please retry in a moment.',
            actionLabel: 'Retry',
            onAction: loadTrending,
          })
        );
        return;
      }

      setupHero(data.items);

      for (const item of data.items) {
        trendingRail.appendChild(
          createMediaCard(item, imageConfig, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, imageConfig),
            onLibraryChanged: (lib) => {
              syncHeroWatchlistButton();
              onLibraryChanged(lib);
            },
          })
        );
      }
    } catch (err) {
      trendingRail.hidden = true;
      clearNode(trendingRail);
      trendingStatus.appendChild(
        createStateBox({
          title: 'Could not load Trending titles',
          message: err?.message || 'Catalog request failed.',
          isError: true,
          actionLabel: 'Retry',
          onAction: loadTrending,
        })
      );
    }
  }

  // ------------------------------------------------------------------------
  // Popular Movies Grid + Shelf Tabs
  // ------------------------------------------------------------------------
  async function loadCatalogTab(tabKey = activeCatalogTab) {
    activeCatalogTab = CATALOG_TABS[tabKey] ? tabKey : 'popular-movie';
    const def = CATALOG_TABS[activeCatalogTab];
    popularHeading.textContent = def.title;

    for (const btn of catalogTabBtns) {
      btn.classList.toggle('is-active', btn.getAttribute('data-catalog-tab') === activeCatalogTab);
    }

    if (catalogAbort) catalogAbort.abort();
    catalogAbort = new AbortController();

    clearNode(popularRegion);
    popularRegion.appendChild(el('div', { className: 'poster-grid' }, createSkeletonRow(8)));

    try {
      const data = await fetchCatalog(
        { shelf: def.shelf, media: def.media, page: 1 },
        catalogAbort.signal
      );
      imageConfig = data.imageConfig || imageConfig;
      clearNode(popularRegion);

      if (!data.items || data.items.length === 0) {
        popularRegion.appendChild(
          createStateBox({
            title: `No titles returned for ${def.title}`,
            actionLabel: 'Retry',
            onAction: () => loadCatalogTab(activeCatalogTab),
          })
        );
        return;
      }

      const grid = el('div', { className: 'poster-grid' });
      for (const item of data.items.slice(0, 12)) {
        grid.appendChild(
          createMediaCard(item, imageConfig, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, imageConfig),
            onLibraryChanged: (lib) => {
              syncHeroWatchlistButton();
              onLibraryChanged(lib);
            },
          })
        );
      }
      popularRegion.appendChild(grid);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      clearNode(popularRegion);
      popularRegion.appendChild(
        createStateBox({
          title: `Could not load ${def.title}`,
          message: err?.message || 'TMDB request failed.',
          isError: true,
          actionLabel: 'Retry',
          onAction: () => loadCatalogTab(activeCatalogTab),
        })
      );
    }
  }

  for (const btn of catalogTabBtns) {
    btn.addEventListener('click', () => {
      loadCatalogTab(btn.getAttribute('data-catalog-tab'));
    });
  }

  // ------------------------------------------------------------------------
  // Genre Atelier & Filters
  // ------------------------------------------------------------------------
  function syncGenreCardHighlight(selectedGenre) {
    for (const card of genreGrid.querySelectorAll('.genre-card')) {
      const active = card.getAttribute('data-genre') === selectedGenre;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    }
  }

  function renderGenreCards() {
    clearNode(genreGrid);
    for (const g of GENRE_CARDS) {
      const btn = el(
        'button',
        {
          type: 'button',
          className: 'genre-card',
          style: `--genre-accent: ${g.accent}`,
          dataset: { genre: g.slug },
          'aria-pressed': 'false',
          onClick: () => {
            const genreSelect = filterForm.elements.namedItem('genre');
            if (!genreSelect) return;
            genreSelect.value = genreSelect.value === g.slug ? '' : g.slug;
            applyFilters(1);
          },
        },
        el(
          'div',
          { className: 'genre-card-top' },
          el('span', { className: 'genre-card-icon', 'aria-hidden': 'true' }, createSvgIcon(g.icon, { size: 13 })),
          el('span', { className: 'genre-card-dot', 'aria-hidden': 'true' })
        ),
        el('span', { className: 'genre-card-name' }, g.name),
        el('span', { className: 'genre-card-note' }, g.note)
      );
      btn.addEventListener('pointermove', (evt) => {
        const rect = btn.getBoundingClientRect();
        btn.style.setProperty('--mx', `${evt.clientX - rect.left}px`);
        btn.style.setProperty('--my', `${evt.clientY - rect.top}px`);
      });
      genreGrid.appendChild(btn);
    }
  }

  function getFiltersFromForm() {
    const data = new FormData(filterForm);
    const era = String(data.get('era') || '');
    const [yearMin, yearMax] = era ? era.split('-') : ['', ''];

    return {
      media: String(data.get('media') || 'movie'),
      genre: String(data.get('genre') || ''),
      era,
      yearMin,
      yearMax,
      language: String(data.get('language') || ''),
      minRating: String(data.get('minRating') || ''),
      runtimeMax: String(data.get('runtimeMax') || ''),
      sort: String(data.get('sort') || 'popular'),
    };
  }

  function hasActiveFilters(filters) {
    return Boolean(
      filters.genre ||
        filters.era ||
        filters.language ||
        filters.minRating ||
        filters.runtimeMax ||
        filters.media !== 'movie' ||
        filters.sort !== 'popular'
    );
  }

  function syncUrlWithFilters(filters) {
    const url = new URL(window.location.href);
    const keys = ['media', 'genre', 'era', 'language', 'minRating', 'runtimeMax', 'sort'];
    for (const k of keys) url.searchParams.delete(k);

    if (hasActiveFilters(filters)) {
      for (const k of keys) {
        if (filters[k]) url.searchParams.set(k, filters[k]);
      }
    }
    window.history.replaceState({}, '', url);
  }

  function restoreFiltersFromUrl() {
    const url = new URL(window.location.href);
    const fields = ['media', 'genre', 'era', 'language', 'minRating', 'runtimeMax', 'sort'];
    let restored = false;
    for (const name of fields) {
      const val = url.searchParams.get(name);
      const input = filterForm.elements.namedItem(name);
      if (val && input) {
        input.value = val;
        restored = true;
      }
    }
    return restored;
  }

  function renderActiveChips(filters) {
    clearNode(activeChipsRoot);
    const active = hasActiveFilters(filters);
    clearFiltersBtn.hidden = !active;
    syncGenreCardHighlight(filters.genre);

    if (!active) return;

    const chipDefs = [
      { key: 'media', label: `Format: ${filters.media === 'tv' ? 'TV Series' : 'Movies'}`, defaultVal: 'movie' },
      filters.genre ? { key: 'genre', label: `Genre: ${filters.genre}`, defaultVal: '' } : null,
      filters.era ? { key: 'era', label: `Era: ${filters.era}`, defaultVal: '' } : null,
      filters.language ? { key: 'language', label: `Language: ${filters.language.toUpperCase()}`, defaultVal: '' } : null,
      filters.minRating ? { key: 'minRating', label: `Score: ${filters.minRating}+`, defaultVal: '' } : null,
      filters.runtimeMax ? { key: 'runtimeMax', label: `Under ${filters.runtimeMax} min`, defaultVal: '' } : null,
      filters.sort !== 'popular' ? { key: 'sort', label: `Sort: ${filters.sort}`, defaultVal: 'popular' } : null,
    ].filter(Boolean);

    for (const chip of chipDefs) {
      activeChipsRoot.appendChild(
        el(
          'span',
          { className: 'active-chip' },
          chip.label,
          el(
            'button',
            {
              type: 'button',
              'aria-label': `Remove ${chip.label} filter`,
              onClick: () => {
                const input = filterForm.elements.namedItem(chip.key);
                if (input) input.value = chip.defaultVal;
                applyFilters(1);
              },
            },
            '×'
          )
        )
      );
    }
  }

  async function applyFilters(page = 1) {
    const filters = getFiltersFromForm();
    renderActiveChips(filters);
    syncUrlWithFilters(filters);

    if (!hasActiveFilters(filters)) {
      filteredRegion.hidden = true;
      clearNode(filteredRegion);
      return;
    }

    if (filterAbort) filterAbort.abort();
    filterAbort = new AbortController();
    filterPage = page;
    filteredRegion.hidden = false;

    if (page === 1) {
      currentFilteredItems = [];
      clearNode(filteredRegion);
      filteredRegion.appendChild(el('div', { className: 'poster-grid' }, createSkeletonRow(8)));
    } else {
      const existingBtn = filteredRegion.querySelector('.load-more-wrap button');
      if (existingBtn) {
        existingBtn.dataset.loading = '1';
        existingBtn.setAttribute('aria-busy', 'true');
        existingBtn.textContent = 'Loading more…';
      }
    }

    try {
      const data = await fetchCatalog(
        {
          shelf: 'discover',
          media: filters.media,
          genre: filters.genre,
          yearMin: filters.yearMin,
          yearMax: filters.yearMax,
          language: filters.language,
          minRating: filters.minRating,
          runtimeMax: filters.runtimeMax,
          sort: filters.sort,
          page,
        },
        filterAbort.signal
      );

      imageConfig = data.imageConfig || imageConfig;
      const newItems = data.items || [];
      currentFilteredItems = page === 1 ? newItems : [...currentFilteredItems, ...newItems];

      if (page === 1) {
        clearNode(filteredRegion);

        if (currentFilteredItems.length === 0) {
          filteredRegion.appendChild(
            createStateBox({
              title: 'No titles matched those constraints',
              message: 'Try loosening era, runtime, or minimum score.',
              actionLabel: 'Clear filters',
              onAction: resetFilters,
            })
          );
          return;
        }

        const grid = el('div', { className: 'poster-grid' });
        filteredRegion.appendChild(grid);
      }

      const grid = filteredRegion.querySelector('.poster-grid');
      const existingKeys = new Set([...grid.children].map((n) => n.getAttribute('data-key')));
      for (const item of newItems) {
        if (existingKeys.has(item.key)) continue;
        grid.appendChild(
          createMediaCard(item, imageConfig, {
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, imageConfig),
            onLibraryChanged: (lib) => {
              syncHeroWatchlistButton();
              onLibraryChanged(lib);
            },
          })
        );
      }

      let loadMoreWrap = filteredRegion.querySelector('.load-more-wrap');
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
                applyFilters(filterPage + 1);
              },
            })
          );
          filteredRegion.appendChild(loadMoreWrap);
        }
        const btn = loadMoreWrap.querySelector('button');
        btn.dataset.loading = '0';
        btn.removeAttribute('aria-busy');
        btn.textContent = `Load more (${currentFilteredItems.length} shown)`;
      } else if (loadMoreWrap) {
        loadMoreWrap.remove();
      }

      announce(`Showing ${currentFilteredItems.length} filtered titles.`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (page > 1) {
        const existingBtn = filteredRegion.querySelector('.load-more-wrap button');
        if (existingBtn) {
          existingBtn.dataset.loading = '0';
          existingBtn.removeAttribute('aria-busy');
          existingBtn.textContent = 'Retry loading more';
        }
        return;
      }
      clearNode(filteredRegion);
      filteredRegion.appendChild(
        createStateBox({
          title: 'Filter lookup failed',
          message: err?.message || 'Unable to query TMDB with these filters.',
          isError: true,
          actionLabel: 'Retry',
          onAction: () => applyFilters(page),
        })
      );
    }
  }

  function resetFilters() {
    filterForm.reset();
    applyFilters(1);
  }

  filterForm.addEventListener('change', () => applyFilters(1));
  clearFiltersBtn.addEventListener('click', resetFilters);
  renderGenreCards();

  function loadAll() {
    loadTrending();
    loadCatalogTab(activeCatalogTab);
    if (restoreFiltersFromUrl()) {
      applyFilters(1);
    }
  }

  function syncAllCardStates(library = loadLibrary()) {
    syncHeroWatchlistButton();
    for (const card of document.querySelectorAll('.media-card[data-key]')) {
      const key = card.getAttribute('data-key');
      const saved = Boolean(library.savedItems?.[key]);
      const reaction = library.reactions?.[key]?.action || null;
      const saveBtn = card.querySelector('.action-btn-save');
      if (saveBtn) {
        saveBtn.className = `action-btn action-btn-save${saved ? ' is-saved' : ''}`;
        saveBtn.setAttribute('aria-pressed', String(saved));
        saveBtn.textContent = saved ? 'Saved' : '+ Save';
      }
      const actionBtns = card.querySelectorAll('.card-actions .action-btn:not(.action-btn-save)');
      if (actionBtns[0]) {
        actionBtns[0].className = `action-btn${reaction === 'like' ? ' is-liked' : ''}`;
        actionBtns[0].setAttribute('aria-pressed', String(reaction === 'like'));
      }
      if (actionBtns[1]) {
        actionBtns[1].className = `action-btn${reaction === 'dislike' ? ' is-disliked' : ''}`;
        actionBtns[1].setAttribute('aria-pressed', String(reaction === 'dislike'));
      }
    }
  }

  function refreshCards(library) {
    syncAllCardStates(library);
  }

  return { loadAll, refreshCards };
}
