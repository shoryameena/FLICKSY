import { fetchDetails } from '../services/api.js';
import { getItemReaction, isItemSaved, loadLibrary, setItemReaction, toggleSaveItem } from '../services/storage.js';
import {
  announce,
  buildBackdropUrl,
  buildPosterUrl,
  clearNode,
  createExternalIcon,
  createPlayIcon,
  createStateBox,
  createThumbDownIcon,
  createThumbUpIcon,
  el,
} from '../utils/dom.js';

export function createDetailsDialogController({ onLibraryChanged }) {
  const dialog = document.getElementById('details-dialog');
  const body = document.getElementById('details-body');
  const closeBtn = document.getElementById('details-close-btn');

  let lastTrigger = null;
  let activeAbort = null;

  function close() {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    clearNode(body);
    if (dialog.open) {
      dialog.close();
    }
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
      lastTrigger = null;
    }
  }

  closeBtn.addEventListener('click', close);

  dialog.addEventListener('click', (evt) => {
    if (evt.target === dialog) {
      close();
    }
  });

  dialog.addEventListener('cancel', (evt) => {
    evt.preventDefault();
    close();
  });

  function renderDetails(detail, imageConfig, fallbackNotice = null) {
    clearNode(body);

    const library = loadLibrary();
    let saved = isItemSaved(detail.key, library);
    let reaction = getItemReaction(detail.key, library);

    const title = detail.title || detail.titleSnapshot || 'Untitled';
    const mediaLabel = detail.mediaType === 'tv' ? 'TV Series' : 'Movie';

    const bannerUrl = buildBackdropUrl(detail.backdropPath, imageConfig, 'w1280');
    const banner = el('div', {
      className: 'details-banner',
      style: bannerUrl ? `background-image: url("${bannerUrl}")` : undefined,
    });

    const poster = el('img', {
      className: 'details-poster',
      src: buildPosterUrl(detail.posterPath, imageConfig, 'w500'),
      alt: `${title} poster`,
      width: 300,
      height: 450,
    });
    poster.addEventListener('error', () => {
      poster.src = '/assets/poster-fallback.svg';
    }, { once: true });

    const facts = [
      el('span', { className: 'pill-badge' }, mediaLabel),
      detail.releaseDate ? el('span', { className: 'pill-badge' }, detail.releaseDate) : null,
      detail.runtimeMinutes ? el('span', { className: 'pill-badge' }, `${detail.runtimeMinutes} min`) : null,
      detail.numberOfSeasons ? el('span', { className: 'pill-badge' }, `${detail.numberOfSeasons} season${detail.numberOfSeasons > 1 ? 's' : ''}`) : null,
      detail.voteAverage !== null && detail.voteAverage !== undefined
        ? el('span', { className: 'pill-badge pill-rating' }, `★ ${Number(detail.voteAverage).toFixed(1)} (${detail.voteCount || 0} votes)`)
        : null,
      detail.originalLanguage ? el('span', { className: 'pill-badge' }, detail.originalLanguage.toUpperCase()) : null,
      ...(detail.genreNames || []).map((g) => el('span', { className: 'pill-badge' }, g)),
    ].filter(Boolean);

    const saveBtn = el(
      'button',
      {
        type: 'button',
        className: `btn-primary${saved ? ' is-saved-primary' : ''}`,
        'aria-pressed': String(saved),
      },
      saved ? 'Saved in Watchlist' : '+ Save to Watchlist'
    );

    const likeLabel = el('span', {}, reaction === 'like' ? 'Liked' : 'Like');
    const likeBtn = el(
      'button',
      {
        type: 'button',
        className: `btn-react${reaction === 'like' ? ' is-liked' : ''}`,
        'aria-pressed': String(reaction === 'like'),
      },
      createThumbUpIcon(15),
      likeLabel
    );

    const dislikeLabel = el('span', {}, reaction === 'dislike' ? 'Disliked' : 'Dislike');
    const dislikeBtn = el(
      'button',
      {
        type: 'button',
        className: `btn-react${reaction === 'dislike' ? ' is-disliked' : ''}`,
        'aria-pressed': String(reaction === 'dislike'),
      },
      createThumbDownIcon(15),
      dislikeLabel
    );

    const triggerPop = (btn) => {
      btn.classList.remove('is-pop');
      void btn.offsetWidth;
      btn.classList.add('is-pop');
    };

    const syncButtons = () => {
      saveBtn.textContent = saved ? 'Saved in Watchlist' : '+ Save to Watchlist';
      saveBtn.className = `btn-primary${saved ? ' is-saved-primary' : ''}`;
      saveBtn.setAttribute('aria-pressed', String(saved));

      likeLabel.textContent = reaction === 'like' ? 'Liked' : 'Like';
      likeBtn.setAttribute('aria-pressed', String(reaction === 'like'));
      likeBtn.className = `btn-react${reaction === 'like' ? ' is-liked' : ''}`;

      dislikeLabel.textContent = reaction === 'dislike' ? 'Disliked' : 'Dislike';
      dislikeBtn.setAttribute('aria-pressed', String(reaction === 'dislike'));
      dislikeBtn.className = `btn-react${reaction === 'dislike' ? ' is-disliked' : ''}`;
    };

    saveBtn.addEventListener('click', () => {
      const res = toggleSaveItem(detail);
      saved = res.saved;
      syncButtons();
      triggerPop(saveBtn);
      announce(`${title} ${saved ? 'saved to' : 'removed from'} My Watchlist.`);
      if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
    });

    likeBtn.addEventListener('click', () => {
      const res = setItemReaction(detail, 'like');
      reaction = res.action;
      syncButtons();
      triggerPop(likeBtn);
      if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
    });

    dislikeBtn.addEventListener('click', () => {
      const res = setItemReaction(detail, 'dislike');
      reaction = res.action;
      syncButtons();
      triggerPop(dislikeBtn);
      if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
    });

    const primaryTrailer =
      Array.isArray(detail.trailers) && detail.trailers.length > 0 ? detail.trailers[0] : null;
    const validYouTubeKey =
      primaryTrailer && /^[A-Za-z0-9_-]{6,20}$/.test(primaryTrailer.key || '')
        ? primaryTrailer.key
        : null;

    const trailerStage = el('div', { className: 'details-trailer-stage', hidden: true });
    let trailerOpen = false;

    let trailerBtn = null;
    if (primaryTrailer && validYouTubeKey) {
      const trailerBtnLabel = el('span', {}, `Watch ${primaryTrailer.type}`);
      trailerBtn = el(
        'button',
        {
          type: 'button',
          className: 'btn-trailer',
          'aria-expanded': 'false',
        },
        createPlayIcon(14),
        trailerBtnLabel
      );

      const renderTrailerPlayer = () => {
        clearNode(trailerStage);
        if (!trailerOpen) {
          trailerStage.hidden = true;
          trailerBtnLabel.textContent = `Watch ${primaryTrailer.type}`;
          trailerBtn.setAttribute('aria-expanded', 'false');
          return;
        }

        trailerStage.hidden = false;
        trailerBtnLabel.textContent = `Hide ${primaryTrailer.type}`;
        trailerBtn.setAttribute('aria-expanded', 'true');

        const frame = el('iframe', {
          className: 'details-trailer-iframe',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(validYouTubeKey)}?autoplay=1&rel=0`,
          title: `${title} — ${primaryTrailer.name || primaryTrailer.type}`,
          allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
          allowfullscreen: true,
          loading: 'lazy',
          referrerpolicy: 'strict-origin-when-cross-origin',
        });

        const bar = el(
          'div',
          { className: 'details-trailer-bar' },
          el('span', { className: 'details-trailer-name' }, primaryTrailer.name || `Official ${primaryTrailer.type}`),
          el(
            'div',
            { className: 'details-trailer-bar-actions' },
            el(
              'a',
              {
                href: primaryTrailer.url,
                target: '_blank',
                rel: 'noopener noreferrer',
                className: 'btn-subtle btn-sm',
              },
              el('span', {}, 'Open on YouTube'),
              createExternalIcon(13)
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                onClick: () => {
                  trailerOpen = false;
                  renderTrailerPlayer();
                  trailerBtn.focus();
                },
              },
              'Close Player'
            )
          )
        );

        trailerStage.append(
          bar,
          el('div', { className: 'details-trailer-frame-wrap' }, frame)
        );
        trailerStage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };

      trailerBtn.addEventListener('click', () => {
        trailerOpen = !trailerOpen;
        renderTrailerPlayer();
      });
    } else if (primaryTrailer) {
      trailerBtn = el(
        'a',
        {
          href: primaryTrailer.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'btn-trailer',
        },
        createPlayIcon(14),
        el('span', {}, `Watch ${primaryTrailer.type}`)
      );
    }

    const tmdbLink = el(
      'a',
      {
        href: detail.tmdbUrl || `https://www.themoviedb.org/${detail.mediaType}/${detail.id}`,
        target: '_blank',
        rel: 'noopener noreferrer',
        className: 'btn-secondary',
      },
      el('span', {}, 'View on TMDB'),
      createExternalIcon(14)
    );

    const castText =
      Array.isArray(detail.cast) && detail.cast.length > 0
        ? `Cast: ${detail.cast.map((c) => c.name).join(', ')}`
        : null;

    const directorLine = detail.director
      ? el(
          'p',
          { className: 'details-director' },
          el('span', {}, detail.mediaType === 'tv' ? 'Created by: ' : 'Director: '),
          detail.director
        )
      : null;

    const infoColumn = el(
      'div',
      {},
      fallbackNotice ? el('p', { className: 'service-banner' }, fallbackNotice) : null,
      el('h2', { id: 'details-title', className: 'details-title' }, title),
      detail.originalTitle && detail.originalTitle !== title
        ? el('p', { className: 'section-caption' }, `Original title: ${detail.originalTitle}`)
        : null,
      detail.tagline ? el('p', { className: 'details-tagline' }, detail.tagline) : null,
      el('div', { className: 'details-facts' }, ...facts),
      directorLine,
      el(
        'p',
        { className: 'details-overview' },
        detail.overview || 'Overview unavailable for this title on TMDB.'
      ),
      el('div', { className: 'details-actions' }, saveBtn, likeBtn, dislikeBtn, trailerBtn, tmdbLink),
      castText ? el('p', { className: 'details-cast' }, castText) : null
    );

    body.appendChild(banner);
    body.appendChild(el('div', { className: 'details-content' }, poster, infoColumn));
    body.appendChild(trailerStage);
  }

  async function open(item, triggerEl = null, imageConfig = null) {
    lastTrigger = triggerEl || document.activeElement;
    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();

    clearNode(body);
    body.appendChild(
      createStateBox({
        title: `Loading ${item.title || item.titleSnapshot || 'title'}…`,
        message: 'Fetching verified metadata from TMDB.',
      })
    );

    if (!dialog.open) {
      dialog.showModal();
    }
    closeBtn.focus();

    try {
      const data = await fetchDetails(item.mediaType, item.id, activeAbort.signal);
      renderDetails(data.item, data.imageConfig || imageConfig);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      // If we have a local snapshot (e.g. from My List during TMDB outage), display it gracefully
      if (item.titleSnapshot || item.title) {
        renderDetails(
          {
            ...item,
            title: item.title || item.titleSnapshot,
          },
          imageConfig,
          'Live TMDB details are temporarily unavailable. Showing your locally saved snapshot.'
        );
      } else {
        clearNode(body);
        body.appendChild(
          createStateBox({
            title: 'Could not load details',
            message: err?.message || 'TMDB did not respond in time.',
            isError: true,
            actionLabel: 'Retry',
            onAction: () => open(item, lastTrigger, imageConfig),
          })
        );
      }
    }
  }

  return { open, close };
}
