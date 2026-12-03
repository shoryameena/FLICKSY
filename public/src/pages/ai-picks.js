import { createMediaCard, createSkeletonRow } from '../components/card.js';
import { postRecommend } from '../services/api.js';
import { computePreferenceProfile, loadLibrary } from '../services/storage.js';
import { announce, clearNode, createStateBox, el } from '../utils/dom.js';

const GENRE_OPTIONS = [
  'action', 'adventure', 'animation', 'comedy', 'crime', 'documentary',
  'drama', 'family', 'fantasy', 'history', 'horror', 'kids', 'music',
  'mystery', 'romance', 'sci-fi', 'thriller', 'war', 'western',
];

export function initAiPicksPage({ onOpenDetails, onSwitchToManualBrowse, onLibraryChanged }) {
  const form = document.getElementById('ai-prompt-form');
  const promptInput = document.getElementById('ai-prompt-input');
  const charCount = document.getElementById('ai-char-count');
  const usePrefsCheckbox = document.getElementById('ai-use-preferences');
  const submitBtn = document.getElementById('ai-submit-btn');
  const fallbackBrowseBtn = document.getElementById('ai-fallback-browse-btn');
  const criteriaPanel = document.getElementById('ai-criteria-panel');
  const resultsRegion = document.getElementById('ai-results-region');
  const engineBadge = document.getElementById('ai-engine-badge');
  const moodPills = [...document.querySelectorAll('#ai-mood-pills .mood-pill')];

  let currentCriteria = null;
  let activeAbort = null;
  let selectedMood = null;
  let lastMoodPromptText = '';

  function updateCount() {
    charCount.textContent = `${promptInput.value.length} / 500`;
  }

  function setEngineStatus({ aiConfigured = true, isFallback = false } = {}) {
    if (!engineBadge) return;
    const fallbackActive = !aiConfigured || isFallback;
    engineBadge.classList.toggle('is-fallback', fallbackActive);
    engineBadge.textContent = fallbackActive
      ? 'Rule-Based / Manual Filter Mode'
      : 'Groq AI + TMDB Grounded';
  }

  promptInput.addEventListener('input', updateCount);
  updateCount();

  for (const pill of moodPills) {
    pill.addEventListener('click', () => {
      const mood = pill.getAttribute('data-mood') || '';
      const moodPrompt = pill.getAttribute('data-mood-prompt') || '';
      const togglingOff = selectedMood === mood;

      selectedMood = togglingOff ? null : mood;
      for (const p of moodPills) {
        const active = p === pill && !togglingOff;
        p.classList.toggle('is-active', active);
        p.setAttribute('aria-pressed', String(active));
      }

      const currentVal = promptInput.value.trim();
      if (!togglingOff) {
        if (!currentVal || currentVal === lastMoodPromptText) {
          promptInput.value = moodPrompt;
          lastMoodPromptText = moodPrompt;
        } else if (!currentVal.toLowerCase().includes(mood.toLowerCase())) {
          promptInput.value = `${currentVal} (Mood: ${mood})`.slice(0, 500);
        }
      } else if (currentVal === lastMoodPromptText) {
        promptInput.value = '';
        lastMoodPromptText = '';
      }
      updateCount();
      promptInput.focus();
    });
  }

  fallbackBrowseBtn.addEventListener('click', () => {
    onSwitchToManualBrowse();
  });

  for (const btn of document.querySelectorAll('[data-ai-sample]')) {
    btn.addEventListener('click', () => {
      promptInput.value = btn.getAttribute('data-ai-sample') || '';
      lastMoodPromptText = '';
      updateCount();
      runRecommend({ prompt: promptInput.value });
    });
  }

  function buildPayload(base) {
    const payload = { ...base };
    if (usePrefsCheckbox.checked) {
      const profile = computePreferenceProfile(loadLibrary());
      if (profile.signalCount > 0) {
        payload.preferences = {
          likedGenres: profile.likedGenres,
          dislikedGenres: profile.dislikedGenres,
          preferredMediaTypes: profile.preferredMediaTypes,
          preferredLanguages: profile.preferredLanguages,
          excludedKeys: profile.excludedKeys,
        };
      }
    }
    return payload;
  }

  function renderCriteriaEditor(criteria) {
    currentCriteria = structuredClone(criteria);
    criteriaPanel.hidden = false;
    clearNode(criteriaPanel);

    const mediaSelect = el(
      'select',
      { id: 'crit-media' },
      el('option', { value: 'both', selected: criteria.mediaTypes.length === 2 }, 'Movies & TV'),
      el('option', { value: 'movie', selected: criteria.mediaTypes.length === 1 && criteria.mediaTypes[0] === 'movie' }, 'Movies only'),
      el('option', { value: 'tv', selected: criteria.mediaTypes.length === 1 && criteria.mediaTypes[0] === 'tv' }, 'TV Series only')
    );

    const genreSelect = el(
      'select',
      { id: 'crit-genre' },
      el('option', { value: '' }, 'Any genre'),
      ...GENRE_OPTIONS.map((g) =>
        el('option', { value: g, selected: criteria.genres[0] === g }, g.toUpperCase())
      )
    );

    const maxYearLimit = new Date().getUTCFullYear() + 1;
    const yearMinInput = el('input', {
      id: 'crit-year-min',
      type: 'number',
      min: 1900,
      max: maxYearLimit,
      placeholder: 'From year',
      value: criteria.yearMin ?? '',
    });

    const yearMaxInput = el('input', {
      id: 'crit-year-max',
      type: 'number',
      min: 1900,
      max: maxYearLimit,
      placeholder: 'To year',
      value: criteria.yearMax ?? '',
    });

    const runtimeInput = el('input', {
      id: 'crit-runtime',
      type: 'number',
      min: 15,
      max: 360,
      placeholder: 'Max minutes',
      value: criteria.runtimeMaxMinutes ?? '',
    });

    const languageInput = el('input', {
      id: 'crit-lang',
      type: 'text',
      maxlength: 2,
      placeholder: 'e.g. en, ko, ja',
      value: criteria.language ?? '',
    });

    const ratingInput = el('input', {
      id: 'crit-rating',
      type: 'number',
      step: '0.5',
      min: 0,
      max: 9.5,
      placeholder: 'e.g. 7.0',
      value: criteria.minimumRating ?? '',
    });

    const sortSelect = el(
      'select',
      { id: 'crit-sort' },
      el('option', { value: 'relevance', selected: criteria.sortIntent === 'relevance' }, 'Best Fit'),
      el('option', { value: 'top_rated', selected: criteria.sortIntent === 'top_rated' }, 'Top Rated'),
      el('option', { value: 'newest', selected: criteria.sortIntent === 'newest' }, 'Newest'),
      el('option', { value: 'popular', selected: criteria.sortIntent === 'popular' }, 'Popular')
    );

    const moodSummary =
      criteria.moods.length > 0 || criteria.mustAvoid.length > 0
        ? el(
            'p',
            { className: 'section-caption' },
            [
              criteria.moods.length ? `Moods: ${criteria.moods.join(', ')}` : null,
              criteria.mustAvoid.length ? `Avoiding: ${criteria.mustAvoid.join(', ')}` : null,
            ]
              .filter(Boolean)
              .join(' · ')
          )
        : null;

    const rerunBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn-primary btn-sm',
        onClick: () => {
          const mediaVal = mediaSelect.value;
          const nextCriteria = {
            ...currentCriteria,
            mediaTypes: mediaVal === 'both' ? ['movie', 'tv'] : [mediaVal],
            genres: genreSelect.value
              ? [genreSelect.value, ...currentCriteria.genres.filter((g) => g !== genreSelect.value)].slice(0, 3)
              : [],
            yearMin: yearMinInput.value ? Number(yearMinInput.value) : null,
            yearMax: yearMaxInput.value ? Number(yearMaxInput.value) : null,
            runtimeMaxMinutes: runtimeInput.value ? Number(runtimeInput.value) : null,
            language: languageInput.value.trim() ? languageInput.value.trim().toLowerCase() : null,
            minimumRating: ratingInput.value ? Number(ratingInput.value) : null,
            sortIntent: sortSelect.value,
            clarificationNeeded: false,
            clarificationQuestion: null,
          };
          runRecommend({ criteriaOverride: nextCriteria });
        },
      },
      'Apply Criteria'
    );

    criteriaPanel.append(
      el('div', { className: 'section-header' }, el('h2', { className: 'section-title' }, 'Interpreted Criteria'), moodSummary),
      el(
        'div',
        { className: 'criteria-grid' },
        el('div', { className: 'field' }, el('label', { for: 'crit-media' }, 'Format'), mediaSelect),
        el('div', { className: 'field' }, el('label', { for: 'crit-genre' }, 'Primary Genre'), genreSelect),
        el('div', { className: 'field' }, el('label', { for: 'crit-year-min' }, 'Year From'), yearMinInput),
        el('div', { className: 'field' }, el('label', { for: 'crit-year-max' }, 'Year To'), yearMaxInput),
        el('div', { className: 'field' }, el('label', { for: 'crit-runtime' }, 'Max Runtime (min)'), runtimeInput),
        el('div', { className: 'field' }, el('label', { for: 'crit-lang' }, 'Language (ISO)'), languageInput),
        el('div', { className: 'field' }, el('label', { for: 'crit-rating' }, 'Min TMDB Score'), ratingInput),
        el('div', { className: 'field' }, el('label', { for: 'crit-sort' }, 'Ranking Focus'), sortSelect)
      ),
      el('div', { className: 'criteria-actions' }, el('span', { className: 'privacy-note' }, 'Edit any constraint to re-query TMDB directly without re-running AI.'), rerunBtn)
    );
  }

  async function runRecommend({ prompt = null, criteriaOverride = null }) {
    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();

    if (!criteriaOverride && (!prompt || !prompt.trim())) {
      clearNode(resultsRegion);
      resultsRegion.appendChild(
        createStateBox({
          title: 'Describe a mood or select a preset above',
          message: 'Enter a prompt, pick a mood pill, or choose an example to generate TMDB-grounded picks.',
        })
      );
      return;
    }

    submitBtn.disabled = true;
    clearNode(resultsRegion);
    resultsRegion.appendChild(el('div', { className: 'poster-grid poster-grid-wide' }, createSkeletonRow(6)));

    try {
      const payload = buildPayload(
        criteriaOverride ? { criteriaOverride } : { prompt: prompt.trim() }
      );
      const data = await postRecommend(payload, activeAbort.signal);

      setEngineStatus({ aiConfigured: true, isFallback: !data.aiProvider });
      renderCriteriaEditor(data.criteria);
      clearNode(resultsRegion);

      if (data.criteria?.clarificationNeeded && data.items.length === 0) {
        resultsRegion.appendChild(
          el(
            'div',
            { className: 'clarify-box' },
            el('strong', {}, 'A little more detail will narrow this down'),
            el('p', { className: 'section-caption' }, data.criteria.clarificationQuestion),
            el(
              'button',
              {
                type: 'button',
                className: 'btn-secondary btn-sm',
                onClick: () => promptInput.focus(),
              },
              'Refine Prompt'
            )
          )
        );
        return;
      }

      if (!data.items || data.items.length === 0) {
        const relaxButtons = el(
          'div',
          { className: 'relax-row' },
          ...(data.relaxationSuggestions || []).map((sug) =>
            el(
              'button',
              {
                type: 'button',
                className: 'sample-link',
                onClick: () => runRecommend({ criteriaOverride: { ...data.criteria, ...sug.patch } }),
              },
              sug.label
            )
          )
        );

        resultsRegion.appendChild(
          createStateBox({
            title: 'No TMDB titles matched all of those constraints',
            message: 'Relax one of the tighter filters below or edit criteria above.',
            extraNode: relaxButtons,
            actionLabel: 'Open Manual Filters',
            onAction: onSwitchToManualBrowse,
          })
        );
        return;
      }

      const grid = el('div', { className: 'poster-grid poster-grid-wide' });
      for (const item of data.items) {
        grid.appendChild(
          createMediaCard(item, data.imageConfig, {
            showReasons: true,
            onOpenDetails: (it, tr) => onOpenDetails(it, tr, data.imageConfig),
            onLibraryChanged,
          })
        );
      }
      resultsRegion.appendChild(grid);

      if (data.relaxationSuggestions?.length > 0) {
        resultsRegion.appendChild(
          el(
            'div',
            { className: 'criteria-actions' },
            el('span', { className: 'section-caption' }, 'Want a broader selection?'),
            el(
              'div',
              { className: 'relax-row' },
              ...data.relaxationSuggestions.map((sug) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'sample-link',
                    onClick: () => runRecommend({ criteriaOverride: { ...data.criteria, ...sug.patch } }),
                  },
                  sug.label
                )
              )
            )
          )
        );
      }

      announce(`Found ${data.items.length} grounded recommendations.`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.code === 'AI_UNCONFIGURED') {
        setEngineStatus({ aiConfigured: false, isFallback: true });
      }
      clearNode(resultsRegion);
      resultsRegion.appendChild(
        createStateBox({
          title: err?.code === 'AI_UNCONFIGURED' ? 'AI Picks key is not configured yet' : 'AI Studio could not complete',
          message: err?.message || 'Please retry or switch to manual TMDB filters.',
          isError: true,
          extraNode: el(
            'button',
            { type: 'button', className: 'btn-secondary btn-sm', onClick: onSwitchToManualBrowse },
            'Continue with manual Genre & Filter discovery'
          ),
          actionLabel: err?.code === 'AI_UNCONFIGURED' ? null : 'Retry',
          onAction: () => runRecommend({ prompt, criteriaOverride }),
        })
      );
    } finally {
      submitBtn.disabled = false;
    }
  }

  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    runRecommend({ prompt: promptInput.value });
  });

  function submitExternalPrompt(promptText) {
    promptInput.value = promptText || '';
    lastMoodPromptText = '';
    updateCount();
    if (promptInput.value.trim()) {
      runRecommend({ prompt: promptInput.value });
    } else {
      promptInput.focus();
    }
  }

  return { submitExternalPrompt, setEngineStatus };
}
