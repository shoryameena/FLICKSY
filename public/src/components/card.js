import { getItemReaction, isItemSaved, loadLibrary, setItemReaction, toggleSaveItem } from '../services/storage.js';
import { announce, buildPosterUrl, createThumbDownIcon, createThumbUpIcon, el } from '../utils/dom.js';

export function createSkeletonRow(count = 6) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    frag.appendChild(
      el(
        'div',
        { className: 'media-card skeleton-card', 'aria-hidden': 'true' },
        el('div', { className: 'skeleton-poster' }),
        el('div', { className: 'skeleton-line' }),
        el('div', { className: 'skeleton-line', style: 'width:60%' })
      )
    );
  }
  return frag;
}

export function createMediaCard(item, imageConfig, options = {}) {
  const { showReasons = false, onOpenDetails = null, onLibraryChanged = null } = options;
  const library = options.library || loadLibrary();

  const title = item.title || item.titleSnapshot || 'Untitled';
  const year = item.year || (item.releaseDate ? String(item.releaseDate).slice(0, 4) : null);
  const mediaLabel = item.mediaType === 'tv' ? 'TV' : 'Movie';
  const ratingLabel =
    item.voteAverage !== null && item.voteAverage !== undefined && Number(item.voteAverage) > 0
      ? `★ ${Number(item.voteAverage).toFixed(1)}`
      : null;

  let saved = isItemSaved(item.key, library);
  let reaction = getItemReaction(item.key, library);

  const posterImg = el('img', {
    className: 'card-poster',
    src: buildPosterUrl(item.posterPath, imageConfig, 'w342'),
    alt: `${title} (${mediaLabel}) poster`,
    loading: 'lazy',
    width: 342,
    height: 513,
  });
  posterImg.addEventListener('error', () => {
    posterImg.src = '/assets/poster-fallback.svg';
  }, { once: true });

  const openTrigger = (evt) => {
    if (typeof onOpenDetails === 'function') {
      onOpenDetails(item, evt.currentTarget);
    }
  };

  const posterBtn = el(
    'button',
    {
      type: 'button',
      className: 'card-poster-btn',
      'aria-label': `Open details for ${title}`,
      onClick: openTrigger,
    },
    posterImg,
    el('div', { className: 'card-poster-gradient', 'aria-hidden': 'true' }),
    el(
      'div',
      { className: 'card-badges' },
      el('span', { className: 'pill-badge' }, mediaLabel),
      ratingLabel ? el('span', { className: 'pill-badge pill-rating' }, ratingLabel) : null
    )
  );

  const titleBtn = el(
    'button',
    {
      type: 'button',
      className: 'card-title-btn',
      onClick: openTrigger,
    },
    title
  );

  const metaParts = [];
  if (year) metaParts.push(year);
  if (Array.isArray(item.genreNames) && item.genreNames.length > 0) {
    metaParts.push(item.genreNames.slice(0, 2).join(' · '));
  } else if (item.originalLanguage) {
    metaParts.push(item.originalLanguage.toUpperCase());
  }

  const reasonsNode =
    showReasons && Array.isArray(item.reasons) && item.reasons.length > 0
      ? el(
          'div',
          { className: 'card-reasons', 'aria-label': 'Why it fits' },
          ...item.reasons.map((reason) => el('span', { className: 'reason-tag' }, reason))
        )
      : null;

  const saveBtn = el(
    'button',
    {
      type: 'button',
      className: `action-btn action-btn-save${saved ? ' is-saved' : ''}`,
      'aria-pressed': String(saved),
      'aria-label': `${saved ? 'Remove' : 'Save'} ${title}`,
    },
    saved ? 'Saved' : '+ Save'
  );

  const likeBtn = el(
    'button',
    {
      type: 'button',
      className: `action-btn${reaction === 'like' ? ' is-liked' : ''}`,
      'aria-pressed': String(reaction === 'like'),
      'aria-label': `Like ${title}`,
      title: 'Like',
    },
    createThumbUpIcon(14)
  );

  const dislikeBtn = el(
    'button',
    {
      type: 'button',
      className: `action-btn${reaction === 'dislike' ? ' is-disliked' : ''}`,
      'aria-pressed': String(reaction === 'dislike'),
      'aria-label': `Dislike ${title}`,
      title: 'Dislike',
    },
    createThumbDownIcon(14)
  );

  const triggerPop = (btn) => {
    btn.classList.remove('is-pop');
    void btn.offsetWidth;
    btn.classList.add('is-pop');
  };

  const syncButtons = () => {
    saveBtn.className = `action-btn action-btn-save${saved ? ' is-saved' : ''}`;
    saveBtn.setAttribute('aria-pressed', String(saved));
    saveBtn.setAttribute('aria-label', `${saved ? 'Remove' : 'Save'} ${title}`);
    saveBtn.textContent = saved ? 'Saved' : '+ Save';

    likeBtn.className = `action-btn${reaction === 'like' ? ' is-liked' : ''}`;
    likeBtn.setAttribute('aria-pressed', String(reaction === 'like'));

    dislikeBtn.className = `action-btn${reaction === 'dislike' ? ' is-disliked' : ''}`;
    dislikeBtn.setAttribute('aria-pressed', String(reaction === 'dislike'));
  };

  saveBtn.addEventListener('click', () => {
    const res = toggleSaveItem(item);
    saved = res.saved;
    syncButtons();
    triggerPop(saveBtn);
    announce(`${title} ${saved ? 'added to' : 'removed from'} My List.`);
    if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
  });

  likeBtn.addEventListener('click', () => {
    const res = setItemReaction(item, 'like');
    reaction = res.action;
    syncButtons();
    triggerPop(likeBtn);
    announce(reaction === 'like' ? `Liked ${title}.` : `Cleared reaction for ${title}.`);
    if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
  });

  dislikeBtn.addEventListener('click', () => {
    const res = setItemReaction(item, 'dislike');
    reaction = res.action;
    syncButtons();
    triggerPop(dislikeBtn);
    announce(reaction === 'dislike' ? `Disliked ${title}.` : `Cleared reaction for ${title}.`);
    if (typeof onLibraryChanged === 'function') onLibraryChanged(res.library);
  });

  return el(
    'article',
    { className: 'media-card', dataset: { key: item.key } },
    posterBtn,
    el(
      'div',
      { className: 'card-body' },
      titleBtn,
      metaParts.length > 0 ? el('div', { className: 'card-meta' }, metaParts.join(' · ')) : null,
      reasonsNode,
      el('div', { className: 'card-actions' }, saveBtn, likeBtn, dislikeBtn)
    )
  );
}
