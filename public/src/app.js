import { createDetailsDialogController } from './components/details-dialog.js';
import { initAiPicksPage } from './pages/ai-picks.js';
import { initDiscoverPage } from './pages/discover.js';
import { initMyListPage } from './pages/my-list.js';
import { initSearchPage } from './pages/search.js';
import { fetchHealth } from './services/api.js';
import { loadLibrary } from './services/storage.js';
import { announce, clearNode, el } from './utils/dom.js';

const VIEWS = ['discover', 'ai', 'list', 'search'];

function updateMyListBadge(library = loadLibrary()) {
  const count = Object.keys(library.savedItems || {}).length;
  const badge = document.getElementById('my-list-count');
  if (badge) {
    badge.textContent = String(count);
  }
}

function setNavActiveState({ view = null, section = null }) {
  for (const btn of document.querySelectorAll('[data-view-target]')) {
    const target = btn.getAttribute('data-view-target');
    const isCurrent = !section && target === view;
    btn.classList.toggle('is-active', isCurrent);
    if (isCurrent) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }

  for (const btn of document.querySelectorAll('[data-section-jump]')) {
    const targetSection = btn.getAttribute('data-section-jump');
    const isCurrent = Boolean(section && targetSection === section);
    btn.classList.toggle('is-active', isCurrent);
    if (isCurrent) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
}

function setActiveView(viewName, { focusHeading = false, section = null } = {}) {
  const safeView = VIEWS.includes(viewName) ? viewName : 'discover';

  for (const name of VIEWS) {
    const sectionEl = document.getElementById(`view-${name}`);
    if (sectionEl) {
      const active = name === safeView;
      sectionEl.hidden = !active;
      sectionEl.classList.toggle('is-active', active);
    }
  }

  setNavActiveState({ view: safeView, section });

  if (window.location.hash !== `#${safeView}`) {
    window.history.replaceState({}, '', `#${safeView}${window.location.search}`);
  }

  if (!section) {
    window.scrollTo(0, 0);
  }

  if (focusHeading) {
    const activeSection = document.getElementById(`view-${safeView}`);
    const heading = activeSection?.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: false });
    }
  }

  const label = safeView === 'ai' ? 'For your mood' : safeView === 'list' ? 'My List' : safeView;
  announce(`Switched to ${label}.`);

  const siteHeader = document.getElementById('site-header');
  if (siteHeader) {
    siteHeader.classList.toggle('is-scrolled', window.scrollY > 24 || safeView !== 'discover');
  }
}

async function checkServiceCapabilities(aiController) {
  const banner = document.getElementById('service-banner');
  try {
    const health = await fetchHealth();
    const caps = health?.capabilities || {};
    aiController.setEngineStatus({
      aiConfigured: Boolean(caps.aiConfigured),
      isFallback: !caps.aiConfigured,
    });

    const messages = [];
    if (!caps.tmdbConfigured) {
      messages.push('TMDB API credentials are not configured yet on the server — live catalog shelves are paused while saved browser items remain viewable.');
    } else if (!caps.aiConfigured) {
      messages.push('AI Studio key is not configured yet — Discover, Genres, Search, and Watchlist are ready to use.');
    }

    if (messages.length > 0 && banner) {
      clearNode(banner);
      banner.hidden = false;
      banner.appendChild(el('span', {}, messages.join(' ')));
      banner.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary btn-sm',
            onClick: () => {
              banner.hidden = true;
            },
          },
          'Dismiss'
        )
      );
    }
  } catch {
    // Non-fatal: individual views already display targeted retry states
  }
}

function bootstrap() {
  updateMyListBadge();

  let myListController = null;
  let discoverController = null;

  const onLibraryChanged = (nextLib) => {
    updateMyListBadge(nextLib);
    discoverController?.refreshCards(nextLib);
    if (document.getElementById('view-list')?.classList.contains('is-active')) {
      myListController?.render();
    }
  };

  const detailsDialog = createDetailsDialogController({ onLibraryChanged });

  const searchController = initSearchPage({
    onOpenDetails: detailsDialog.open,
    onLibraryChanged,
  });

  const aiController = initAiPicksPage({
    onOpenDetails: detailsDialog.open,
    onSwitchToManualBrowse: () => {
      setActiveView('discover');
      document.getElementById('section-genres')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onLibraryChanged,
  });

  myListController = initMyListPage({
    onOpenDetails: detailsDialog.open,
    onGoDiscover: () => setActiveView('discover', { focusHeading: true }),
    onLibraryChanged,
  });

  discoverController = initDiscoverPage({
    onOpenDetails: detailsDialog.open,
    onNavigateToAi: (prompt) => {
      setActiveView('ai', { focusHeading: true });
      aiController.submitExternalPrompt(prompt);
    },
    onSearchQuery: (q) => {
      setActiveView('search');
      searchController.setQueryAndSearch(q);
      searchController.focusInput();
    },
    onLibraryChanged,
  });

  const siteHeader = document.getElementById('site-header');
  const syncHeaderScroll = () => {
    if (!siteHeader) return;
    siteHeader.classList.toggle('is-scrolled', window.scrollY > 24 || !document.getElementById('view-discover')?.classList.contains('is-active'));
  };
  window.addEventListener('scroll', syncHeaderScroll, { passive: true });
  syncHeaderScroll();

  // View navigation triggers
  for (const trigger of document.querySelectorAll('[data-view-target]')) {
    trigger.addEventListener('click', () => {
      const target = trigger.getAttribute('data-view-target');
      setActiveView(target, { focusHeading: target !== 'search' });
      if (target === 'list') myListController.render();
      if (target === 'search') searchController.focusInput();
    });
  }

  // Section jump links (Movies / Genres) on Discover
  for (const jumper of document.querySelectorAll('[data-section-jump]')) {
    jumper.addEventListener('click', () => {
      const sectionKey = jumper.getAttribute('data-section-jump');
      setActiveView('discover', { section: sectionKey });
      const targetEl = document.getElementById(`section-${sectionKey}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  document.querySelector('[data-nav="discover"]')?.addEventListener('click', (evt) => {
    evt.preventDefault();
    setActiveView('discover', { focusHeading: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Header search trigger + Ctrl+K / Cmd+K shortcut
  const headerSearchTrigger = document.getElementById('header-search-trigger');
  const openSearchExperience = () => {
    setActiveView('search');
    searchController.focusInput();
  };

  headerSearchTrigger?.addEventListener('click', openSearchExperience);

  window.addEventListener('keydown', (evt) => {
    if ((evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === 'k') {
      evt.preventDefault();
      openSearchExperience();
    }
  });

  const initialHash = window.location.hash.replace('#', '');
  const initialView = VIEWS.includes(initialHash) ? initialHash : 'discover';
  setActiveView(initialView);
  if (initialView === 'list') {
    myListController.render();
  }

  discoverController.loadAll();
  checkServiceCapabilities(aiController);
}

bootstrap();
