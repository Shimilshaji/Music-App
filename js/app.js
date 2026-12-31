/**
 * Sonaro — Spotify-style Free Music Player
 * Main UI controller, routing, queue, playlists, online discovery,
 * live radio, local file import, 5-band EQ, visualizer, and shortcuts.
 */

import { CURATED_RADIO_PRESETS, makeCoverSvg } from './synth-tracks.js';
import { AudioEngine, EQ_BANDS, EQ_PRESETS } from './audio-engine.js';
import { fetchTrendingOnlineTracks, searchOnlineTracks, searchLiveRadioStations, fetchLanguageFullTracks } from './online-api.js';
import { Visualizer } from './visualizer.js';
import { loadState, saveState } from './store.js';
import { showLyrics, syncLyrics } from './lyrics.js';
import { askPreferences, fetchForYou, recordPlay, tasteQueries } from './foryou.js';
import { parseYouTubeUrl, fetchYouTubeMeta, getYouTubeThumb, searchYouTubeWithKey, fetchYouTubeLanguageSongs } from './youtube-engine.js';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

const BROWSE_CATEGORIES = [
  { label: 'Lo-Fi', query: 'lofi', color: 'linear-gradient(135deg,#312e81,#6366f1)' },
  { label: 'Electronic', query: 'electronic', color: 'linear-gradient(135deg,#0f766e,#1db954)' },
  { label: 'Synthwave', query: 'synthwave', color: 'linear-gradient(135deg,#9d174d,#f59e0b)' },
  { label: 'Ambient', query: 'ambient', color: 'linear-gradient(135deg,#0c4a6e,#06b6d4)' },
  { label: 'Hip-Hop', query: 'hip hop', color: 'linear-gradient(135deg,#7c2d12,#ea580c)' },
  { label: 'Jazz', query: 'jazz', color: 'linear-gradient(135deg,#14532d,#16a34a)' },
  { label: 'Acoustic', query: 'acoustic', color: 'linear-gradient(135deg,#4c1d95,#a855f7)' },
  { label: 'Pop', query: 'pop', color: 'linear-gradient(135deg,#be123c,#fb7185)' },
];

const HOME_MOODS = ['All', 'Lo-Fi', 'Synthwave', 'Ambient', 'Jazz Hop', 'Focus', 'Chillout', 'Acoustic', 'Electronic'];
const LANGUAGES = [
  { id: 'Malayalam', label: 'Malayalam' },
  { id: 'Tamil', label: 'Tamil' },
  { id: 'Hindi', label: 'Hindi' },
  { id: 'Telugu', label: 'Telugu' },
  { id: 'Kannada', label: 'Kannada' },
  { id: 'English', label: 'English' },
  { id: 'All', label: 'All Languages' },
];

const state = loadState();
const engine = new AudioEngine();
const visualizer = new Visualizer(engine);

// Runtime state
let localTracks = [];
let onlineTracks = [];
let onlineLoading = false;
let onlineError = '';
let onlineGenre = 'All';
let onlineQuery = '';

let radioStations = [...CURATED_RADIO_PRESETS];
let radioLoading = false;
let radioError = '';
let radioTag = 'All';
let radioQuery = '';

let ytSearchResults = [];
let ytSearchLoading = false;
let ytSearchError = '';
let ytSearchQuery = '';

let langTracks = [];
let langRadio = [];
let langYtTracks = [];
let langLoading = false;
let langError = '';
let selectedLanguage = state.language || 'Malayalam';

let currentView = 'home'; // 'home' | 'discover' | 'radio' | 'liked' | 'local' | 'playlist'
let activePlaylistId = null;
let viewHistory = [{ view: 'home', playlistId: null }];
let historyIndex = 0;

let homeMood = 'All';
let searchFilter = '';
let libFilter = 'all';

let queue = [];
let currentTrack = null;
let extendingQueue = false;
let hasStartedOnce = false;
let isSeeking = false;
let sleepTimerId = null;
let sleepEndsAt = 0;
let atpTrackId = null;
let pendingNotice = '';

// Helpers
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

let forYouTracks = [];

async function loadForYou() {
  try {
    forYouTracks = await fetchForYou(state.ytApiKey);
  } catch (_) {
    forYouTracks = []; // suggestions are optional; search still shows any API error
  }
  if (currentView === 'home') renderMain();
}

function allKnownTracks() {
  const map = new Map();
  for (const list of [Object.values(state.savedTracks || {}), state.customTracks, state.youtubeTracks, ytSearchResults, langYtTracks, langTracks, langRadio, localTracks, onlineTracks, CURATED_RADIO_PRESETS, radioStations, queue, forYouTracks, state.recentTracks || []]) {
    for (const t of list) {
      if (t && t.id && !map.has(t.id)) map.set(t.id, t);
    }
  }
  return map;
}

function findTrackById(id) {
  return allKnownTracks().get(id) || null;
}

function isLiked(id) {
  return state.likedIds.includes(id);
}

function toast(msg) {
  const box = $('#toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function announce(msg) {
  const el = $('#live-announcer');
  if (el) el.textContent = msg;
}

// ============================================================================
// Playback Controls
// ============================================================================

async function playTrack(track, newQueue = null) {
  if (document.body.classList.contains('app-off')) return;
  if (!track) return;
  if (Array.isArray(newQueue) && newQueue.length) {
    queue = [...newQueue];
  } else if (!queue.some((t) => t.id === track.id)) {
    queue.push(track);
  }

  currentTrack = track;
  hasStartedOnce = true;
  pendingNotice = '';

  // Record in recents
  state.recentIds = [track.id, ...state.recentIds.filter((id) => id !== track.id)].slice(0, 20);
  // Local files cannot be reopened later, so they are not kept.
  if (track.source !== 'local') {
    const lang = track.lang || (selectedLanguage === 'All' ? '' : selectedLanguage);
      state.recentTracks = [{ ...track, lang }, ...(state.recentTracks || []).filter((t) => t.id !== track.id)].slice(0, 40);
  }
  saveState(state);

  recordPlay(track, selectedLanguage);

  updatePlayerUI();
  renderSidebar();
  renderDrawer();
  highlightActiveTrack();
  announce(`Now playing ${track.title} by ${track.artist}`);

  try {
    await engine.loadAndPlay(track);
  } catch (_) {
    toast('Could not play this track. Try another source.');
  }
  updatePlayButtons();
  updateMediaSession();
}

window.addEventListener('sonaro:off', () => { engine.pause(); updatePlayButtons(); });

function togglePlayPause() {
  if (!currentTrack || document.body.classList.contains('app-off')) return;
  if (!hasStartedOnce) {
    playTrack(currentTrack);
    return;
  }
  if (engine.isPlaying()) {
    engine.pause();
  } else {
    engine.play();
  }
  updatePlayButtons();
}

function playNext(auto = false) {
  if (!queue.length) return;
  if (auto && state.repeat === 'one' && currentTrack) {
    engine.seek(0);
    engine.play();
    updatePlayButtons();
    return;
  }

  const idx = queue.findIndex((t) => t.id === currentTrack?.id);
  if (state.shuffle && queue.length > 1) {
    let nextIdx = idx;
    while (nextIdx === idx) {
      nextIdx = Math.floor(Math.random() * queue.length);
    }
    playTrack(queue[nextIdx]);
    return;
  }

  const nextIdx = idx + 1;
  if (nextIdx < queue.length) {
    playTrack(queue[nextIdx]);
  } else if (state.repeat === 'all' || !auto) {
    playTrack(queue[0]);
  } else {
    playSimilar();
  }
}

// Queue finished: carry on with more songs by the same artist or in the same language.
async function playSimilar() {
  if (extendingQueue || localStorage.getItem('sonaro_autoplay') === 'off') return;
  extendingQueue = true;
  const after = currentTrack;
  try {
    const lang = selectedLanguage === 'All' ? '' : selectedLanguage;
    const known = new Set([...queue.map((t) => t.id), ...(state.recentTracks || []).map((t) => t.id)]);
    const query = after?.source === 'youtube' ? `${after.artist} songs` : `${lang} songs`.trim();
    const found = state.ytApiKey ? await searchYouTubeWithKey(query, state.ytApiKey, 12, selectedLanguage) : [];
    const fresh = found.filter((t) => !known.has(t.id));
    if (currentTrack !== after) return; // another song was chosen meanwhile
    if (fresh.length) {
      queue.push(...fresh);
      playTrack(fresh[0]);
      return;
    }
  } catch (_) { /* no network or quota: just stop */ } finally {
    extendingQueue = false;
  }
  engine.pause();
  updatePlayButtons();
}

function playPrev() {
  if (!queue.length) return;
  if (engine.getCurrentTime() > 3 && !currentTrack?.isLive) {
    engine.seek(0);
    return;
  }
  const idx = queue.findIndex((t) => t.id === currentTrack?.id);
  const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
  playTrack(queue[prevIdx]);
}

function rememberTrack(id) {
  const t = findTrackById(id);
  if (t && t.source !== 'local') state.savedTracks = { ...state.savedTracks, [id]: t };
}

function toggleLike(id) {
  rememberTrack(id);
  if (!id) return;
  const idx = state.likedIds.indexOf(id);
  if (idx >= 0) {
    state.likedIds.splice(idx, 1);
    toast('Removed from Liked Songs');
  } else {
    state.likedIds.unshift(id);
    toast('Added to Liked Songs');
  }
  saveState(state);
  updatePlayerUI();
  renderSidebar();
  if (currentView === 'liked') renderMain();
  else refreshLikeButtons(id);
  renderDrawer();
}

function refreshLikeButtons(id) {
  const liked = isLiked(id);
  $$(`[data-like="${CSS.escape(id)}"]`).forEach((btn) => {
    btn.classList.toggle('is-liked', liked);
    btn.setAttribute('aria-pressed', String(liked));
  });
}

function toggleShuffle() {
  state.shuffle = !state.shuffle;
  saveState(state);
  updateModeButtons();
  toast(state.shuffle ? 'Shuffle on' : 'Shuffle off');
}

function cycleRepeat() {
  const order = ['off', 'all', 'one'];
  state.repeat = order[(order.indexOf(state.repeat) + 1) % order.length];
  saveState(state);
  updateModeButtons();
  const labels = { off: 'Repeat off', all: 'Repeat all', one: 'Repeat one' };
  toast(labels[state.repeat]);
}

function cycleSpeed() {
  const idx = SPEED_OPTIONS.indexOf(state.playbackRate);
  state.playbackRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
  engine.setPlaybackRate(state.playbackRate);
  saveState(state);
  const btn = $('#speed-btn');
  btn.textContent = `${state.playbackRate}x`;
  btn.setAttribute('aria-label', `Playback speed: ${state.playbackRate}x`);
}

function updatePlayButtons() {
  const playing = engine.isPlaying();
  document.body.classList.toggle('is-playing', playing);
  const ppBtn = $('#play-pause-btn');
  const fsBtn = $('#fs-play-btn');
  ppBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
  fsBtn.innerHTML = playing
    ? `<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/></svg>`
    : `<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z"/></svg>`;
  ppBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  fsBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');

  $$('.card-play-btn, .quick-tile-play').forEach((btn) => {
    const id = btn.dataset.playId;
    const active = currentTrack?.id === id && playing;
    btn.innerHTML = active ? PAUSE_SVG : PLAY_SVG;
  });
}

function updateModeButtons() {
  const shuf = $('#shuffle-btn');
  shuf.setAttribute('aria-pressed', String(state.shuffle));
  shuf.classList.toggle('is-active', state.shuffle);
  $('#fs-shuffle-btn').classList.toggle('is-active', state.shuffle);

  const rep = $('#repeat-btn');
  rep.setAttribute('aria-pressed', String(state.repeat !== 'off'));
  rep.setAttribute('aria-label', `Repeat mode: ${state.repeat}`);
  rep.classList.toggle('is-active', state.repeat !== 'off');
  $('#repeat-one-badge').hidden = state.repeat !== 'one';
  $('#fs-repeat-btn').classList.toggle('is-active', state.repeat !== 'off');
}

function updatePlayerUI() {
  document.body.classList.toggle('no-track', !currentTrack);
  if (!currentTrack) return;
  $('#player-art').src = currentTrack.cover;
  $('#player-title').textContent = currentTrack.title;
  $('#player-artist').textContent = currentTrack.artist;

  const liked = isLiked(currentTrack.id);
  const likeBtn = $('#player-like-btn');
  likeBtn.classList.toggle('is-liked', liked);
  likeBtn.setAttribute('aria-pressed', String(liked));

  // Fullscreen overlay sync
  $('#fs-art').src = currentTrack.cover;
  $('#fs-title').textContent = currentTrack.title;
  $('#fs-artist').textContent = currentTrack.artist;
  const badgeMap = { synth: 'STUDIO SYNTH', online: 'FREE ONLINE STREAM', radio: 'LIVE RADIO', local: 'LOCAL AUDIO', youtube: 'NOW PLAYING' };
  $('#fs-source-badge').textContent = badgeMap[currentTrack.source] || 'AUDIO';
  $('#fs-description').textContent = currentTrack.description || '';
  const tags = [];
  if (currentTrack.genre && currentTrack.genre !== 'YouTube') tags.push(currentTrack.genre);
  if (currentTrack.bpm) tags.push(`${currentTrack.bpm} BPM`);
  if (currentTrack.key) tags.push(currentTrack.key);
  if (currentTrack.isLive) tags.push('LIVE');
  $('#fs-tags').innerHTML = tags.map((t) => `<span class="fs-tag">${esc(t)}</span>`).join('');

  updatePlayButtons();
  updateModeButtons();
}

function updateMediaSession() {
  if (!('mediaSession' in navigator) || !currentTrack) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'Sonaro',
      artwork: currentTrack.cover && !currentTrack.cover.startsWith('data:image/svg')
        ? [{ src: currentTrack.cover, sizes: '512x512' }]
        : [],
    });
    navigator.mediaSession.setActionHandler('play', () => { engine.play(); updatePlayButtons(); });
    navigator.mediaSession.setActionHandler('pause', () => { engine.pause(); updatePlayButtons(); });
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
  } catch (_) {}
}

function highlightActiveTrack() {
  $$('[data-track-id]').forEach((el) => {
    el.classList.toggle('is-current', el.dataset.trackId === currentTrack?.id);
  });
}

// ============================================================================
// Navigation & Views
// ============================================================================

function navigate(view, playlistId = null, pushHistory = true) {
  currentView = view;
  activePlaylistId = playlistId;
  if (pushHistory) {
    viewHistory = viewHistory.slice(0, historyIndex + 1);
    viewHistory.push({ view, playlistId });
    historyIndex = viewHistory.length - 1;
  }

  $$('.nav-item').forEach((btn) => {
    const active = btn.dataset.nav === view;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  renderSidebar();
  renderMain();
  closeMobileSidebar();
  if (view === 'home') loadForYou();

  if (view === 'discover' && !onlineTracks.length && !onlineLoading) {
    loadOnlineTrending(onlineGenre);
  }
}

// YouTube allows only about 100 searches a day for the whole app, so trending lists are kept for 12 hours.
const TRENDING_KEY = 'sonaro_trending_v1';
async function trendingSongs(lang, mood) {
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(TRENDING_KEY)) || {}; } catch (_) {}
  const key = `${lang}|${mood}`;
  if (cache[key] && Date.now() - cache[key].at < 12 * 60 * 60 * 1000) return cache[key].tracks;
  try {
    const tracks = await fetchYouTubeLanguageSongs(lang, mood, state.ytApiKey, 18);
    if (tracks.length) {
      cache[key] = { at: Date.now(), tracks };
      try { localStorage.setItem(TRENDING_KEY, JSON.stringify(cache)); } catch (_) {}
    }
    return tracks;
  } catch (err) {
    if (cache[key]) return cache[key].tracks; // an older list is better than none
    if (/quota/i.test(err.message)) return [];
    throw err;
  }
}

async function loadLanguageFeed(lang = selectedLanguage) {
  selectedLanguage = lang;
  state.language = lang;
  saveState(state);
  if (lang === 'All') {
    langTracks = [];
    langRadio = [];
    langYtTracks = [];
    langError = '';
    if (currentView === 'home') renderMain();
    return;
  }
  langLoading = true;
  langError = '';
  if (currentView === 'home') renderMain();
  try {
    const tasks = [
      fetchLanguageFullTracks(lang, homeMood === 'All' ? '' : homeMood, 12),
      searchLiveRadioStations(lang, '', 10),
    ];
    if (state.ytApiKey) {
      tasks.push(trendingSongs(lang, homeMood === 'All' ? '' : homeMood));
    }
    const [songs, stations, ytSongs] = await Promise.allSettled(tasks);
    langTracks = songs.status === 'fulfilled' ? songs.value : [];
    langRadio = stations.status === 'fulfilled' ? stations.value : [];
    langYtTracks = ytSongs && ytSongs.status === 'fulfilled' ? ytSongs.value : [];
    if (state.ytApiKey && ytSongs && ytSongs.status === 'rejected') {
      langError = ytSongs.reason?.message || 'YouTube API key error — check your key in the YouTube tab.';
    } else if (!langTracks.length && !langRadio.length && !langYtTracks.length) {
      langError = `Could not load ${lang} streams right now. Please check your connection.`;
    }
  } catch (err) {
    langError = err.message || `Could not load ${lang} music.`;
  } finally {
    langLoading = false;
    if (currentView === 'home') renderMain();
  }
}

async function loadOnlineTrending(genre = 'All') {
  onlineGenre = genre;
  onlineLoading = true;
  onlineError = '';
  if (currentView === 'discover') renderMain();
  try {
    onlineTracks = await fetchTrendingOnlineTracks(genre === 'All' ? '' : genre, 18);
  } catch (err) {
    onlineError = err.message || 'Could not load online tracks.';
  } finally {
    onlineLoading = false;
    if (currentView === 'discover' || currentView === 'home') renderMain();
  }
}

async function runOnlineSearch(q) {
  onlineQuery = q;
  onlineLoading = true;
  onlineError = '';
  if (currentView === 'discover') renderMain();
  try {
    onlineTracks = await searchOnlineTracks(q, 24);
  } catch (err) {
    onlineError = err.message || 'Online search failed.';
  } finally {
    onlineLoading = false;
    if (currentView === 'discover') renderMain();
  }
}

async function loadRadioStations(q = '', tag = 'All') {
  radioQuery = q;
  radioTag = tag;
  radioLoading = true;
  radioError = '';
  if (currentView === 'radio') renderMain();
  try {
    const fetched = await searchLiveRadioStations(q, tag, 16);
    radioStations = fetched.length ? fetched : [...CURATED_RADIO_PRESETS];
    if (!fetched.length && q) {
      radioError = `No live stations matched "${q}". Showing featured stations.`;
    }
  } catch (_) {
    radioStations = [...CURATED_RADIO_PRESETS];
    radioError = 'Radio directory unreachable — showing curated SomaFM live streams.';
  } finally {
    radioLoading = false;
    if (currentView === 'radio') renderMain();
  }
}

// ============================================================================
// Rendering
// ============================================================================

const PLAY_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z"/></svg>`;
const PAUSE_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/></svg>`;
const HEART_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`;
const PLUS_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const QUEUE_ADD_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h12M3 18h10M18 14v6M15 17h6"/></svg>`;
const TRASH_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>`;

function renderSidebar() {
  $('#liked-count').textContent = state.likedIds.length;
  const localCountEl = $('#local-count');
  if (localCountEl) localCountEl.textContent = 0;

  $$('[data-lib-kind]').forEach((li) => {
    const show = libFilter === 'all' || libFilter === li.dataset.libKind;
    li.hidden = !show;
  });

  const plList = $('#sidebar-playlists');
  if (libFilter === 'collections') {
    plList.innerHTML = '';
    return;
  }

  plList.innerHTML = state.playlists
    .map((pl) => {
      const active = currentView === 'playlist' && activePlaylistId === pl.id;
      const initial = esc((pl.name || 'P').charAt(0).toUpperCase());
      return `
        <li>
          <button class="lib-item ${active ? 'is-active' : ''}" data-open-playlist="${esc(pl.id)}">
            <span class="lib-thumb lib-thumb-playlist" aria-hidden="true">${initial}</span>
            <span class="lib-meta">
              <span class="lib-name">${esc(pl.name)}</span>
              <span class="lib-sub">Playlist · ${pl.trackIds.length} songs</span>
            </span>
          </button>
        </li>`;
    })
    .join('');

  $$('.lib-item[data-nav]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === currentView);
  });
}

function trackCardHTML(t) {
  const active = currentTrack?.id === t.id;
  const playing = active && engine.isPlaying();
  const liked = isLiked(t.id);
  const badge = t.isLive
    ? '<span class="card-source-badge is-live">LIVE</span>'
    : t.isPreview
      ? '<span class="card-source-badge is-preview">30S PREVIEW</span>'
      : t.source === 'online'
        ? '<span class="card-source-badge">FREE STREAM</span>'
        : t.source === 'local'
          ? '<span class="card-source-badge">LOCAL</span>'
          : '';

  const fallbackCover = makeCoverSvg({ c1: '#18181b', c2: '#1db954', c3: '#bbf7d0', glyph: 'wave', label: 'AUDIO' });
  return `
    <article class="track-card ${active ? 'is-current' : ''}" data-track-id="${esc(t.id)}" tabindex="0" aria-label="${esc(t.title)} by ${esc(t.artist)}">
      <div class="card-art-wrap">
        <img class="card-art" src="${esc(t.cover)}" alt="${esc(t.title)} cover" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${fallbackCover}'" />
        ${badge}
        <button class="card-play-btn" data-play-id="${esc(t.id)}" aria-label="${playing ? 'Pause' : 'Play'} ${esc(t.title)}">
          ${playing ? PAUSE_SVG : PLAY_SVG}
        </button>
      </div>
      <div class="card-title">${esc(t.title)}</div>
      <div class="card-sub">${esc(t.artist)}</div>
      <div class="card-footer">
        <span class="card-meta-pill">${t.isLive ? 'LIVE' : t.isPreview ? '30s' : fmtTime(t.duration)}</span>
        <div class="card-actions">
          ${t.isPreview ? `<button class="yt-full-btn" data-play-full-yt="${esc(t.id)}" title="Open full official song on YouTube">Full ▶</button>` : ''}
          <button class="icon-btn icon-btn-sm ${liked ? 'is-liked' : ''}" data-like="${esc(t.id)}" aria-label="${liked ? 'Unlike' : 'Like'} ${esc(t.title)}" aria-pressed="${liked}">${HEART_SVG}</button>
          <button class="icon-btn icon-btn-sm" data-atp="${esc(t.id)}" aria-label="Add ${esc(t.title)} to playlist" title="Add to playlist">${PLUS_SVG}</button>
        </div>
      </div>
    </article>`;
}

function trackTableHTML(tracks, options = {}) {
  const { removableFromPlaylist = null, removableLocal = false } = options;
  if (!tracks.length) return '';
  return `
    <div class="track-table" role="list">
      <div class="track-row track-row-head" aria-hidden="true">
        <span class="row-index">#</span>
        <span>Title</span>
        <span class="row-genre">Genre</span>
        <span class="row-duration">Time</span>
        <span style="text-align:right">Actions</span>
      </div>
      ${tracks.map((t, i) => {
        const active = currentTrack?.id === t.id;
        const liked = isLiked(t.id);
        return `
          <div class="track-row ${active ? 'is-current' : ''}" data-track-id="${esc(t.id)}" role="listitem">
            <span class="row-index">${active && engine.isPlaying() ? '♫' : i + 1}</span>
            <button class="row-main" data-play-id="${esc(t.id)}" aria-label="Play ${esc(t.title)} by ${esc(t.artist)}">
              <img class="row-thumb" src="${esc(t.cover)}" alt="" loading="lazy" />
              <span class="row-text">
                <span class="row-title">${esc(t.title)}</span>
                <span class="row-artist">${esc(t.artist)}</span>
              </span>
            </button>
            <span class="row-genre">${esc(t.genre || t.album || 'Music')}</span>
            <span class="row-duration">${t.isLive ? 'LIVE' : fmtTime(t.duration)}</span>
            <span class="row-actions">
              <button class="icon-btn icon-btn-sm ${liked ? 'is-liked' : ''}" data-like="${esc(t.id)}" aria-label="Like ${esc(t.title)}" aria-pressed="${liked}">${HEART_SVG}</button>
              <button class="icon-btn icon-btn-sm" data-queue-add="${esc(t.id)}" aria-label="Add ${esc(t.title)} to queue" title="Add to queue">${QUEUE_ADD_SVG}</button>
              <button class="icon-btn icon-btn-sm" data-atp="${esc(t.id)}" aria-label="Add ${esc(t.title)} to playlist" title="Add to playlist">${PLUS_SVG}</button>
              ${removableFromPlaylist ? `<button class="icon-btn icon-btn-sm" data-pl-remove="${esc(t.id)}" data-pl-id="${esc(removableFromPlaylist)}" aria-label="Remove from playlist" title="Remove">${TRASH_SVG}</button>` : ''}
              ${removableLocal ? `<button class="icon-btn icon-btn-sm" data-local-remove="${esc(t.id)}" aria-label="Remove track" title="Remove">${TRASH_SVG}</button>` : ''}
            </span>
          </div>`;
      }).join('')}
    </div>`;
}

function matchesSearch(t) {
  const q = searchFilter.trim().toLowerCase();
  if (!q) return true;
  return [t.title, t.artist, t.album, t.genre, t.mood].some((v) => String(v || '').toLowerCase().includes(q));
}

function renderMain() {
  const main = $('#main-content');
  const noticeHTML = pendingNotice ? `<div class="inline-notice"><span>${esc(pendingNotice)}</span><button class="btn-link" id="dismiss-notice">Dismiss</button></div>` : '';

  if (currentView === 'home') {
    const filteredLangTracks = langTracks.filter(matchesSearch);
    const filteredYtLang = langYtTracks.filter(matchesSearch);
    const oneLang = selectedLanguage !== 'All';
    // With a language chosen, the page leads with its trending songs (free streams if YouTube gave none)
    const trending = filteredYtLang.length ? filteredYtLang : filteredLangTracks;
    const quickPicks = oneLang ? trending.slice(0, 6) : filteredLangTracks.slice(0, 6);
    const recent = (state.recentTracks || []).filter((t) => (!oneLang || t.lang === selectedLanguage) && matchesSearch(t)).slice(0, 10);
    const forYou = !oneLang || tasteQueries().lang === selectedLanguage ? forYouTracks.filter(matchesSearch) : [];
    const activeLangLabel = LANGUAGES.find((l) => l.id === selectedLanguage)?.label || selectedLanguage;
    main.innerHTML = `
      ${noticeHTML}
      <div class="lang-bar" role="group" aria-label="Choose music language">
        <span class="lang-bar-label">Language</span>
        ${LANGUAGES.map((l) => `<button class="lang-chip ${selectedLanguage === l.id ? 'is-active' : ''}" data-select-lang="${esc(l.id)}">${esc(l.label)}</button>`).join('')}
      </div>

      <div class="chip-row" role="group" aria-label="Filter by genre">
        ${HOME_MOODS.map((m) => `<button class="chip ${homeMood === m ? 'is-active' : ''}" data-home-mood="${esc(m)}">${esc(m)}</button>`).join('')}
      </div>

      <h1 class="greeting-title">${getGreeting()}${selectedLanguage !== 'All' ? ` · ${esc(activeLangLabel)}` : ''}</h1>

      ${oneLang ? `<div class="section-header"><h2>${filteredYtLang.length ? 'Trending ' : ''}${esc(selectedLanguage)} Songs</h2>${trending.length ? `<button class="btn-link" id="${filteredYtLang.length ? 'play-all-yt-lang-btn' : 'play-all-lang-btn'}">Play all</button>` : ''}</div>` : ''}
      ${oneLang && langLoading ? `<div class="state-card" style="margin-bottom:24px"><div class="spinner"></div><p>Loading trending ${esc(selectedLanguage)} songs...</p></div>` : ''}
      ${oneLang && !langLoading && langError ? `<div class="inline-notice"><span>${esc(langError)}</span><button class="btn-link" id="retry-lang-btn">Retry</button></div>` : ''}

      <div class="quick-grid">
        ${quickPicks.map((t) => {
          const active = currentTrack?.id === t.id;
          const playing = active && engine.isPlaying();
          return `
            <div class="quick-tile ${active ? 'is-current' : ''}" data-track-id="${esc(t.id)}" role="button" tabindex="0" aria-label="Play ${esc(t.title)}">
              <img class="quick-tile-art" src="${esc(t.cover)}" alt="" referrerpolicy="no-referrer" />
              <span class="quick-tile-title">${esc(t.title)}</span>
              <button class="quick-tile-play" data-play-id="${esc(t.id)}" aria-label="${playing ? 'Pause' : 'Play'} ${esc(t.title)}">
                ${playing ? PAUSE_SVG : PLAY_SVG}
              </button>
            </div>`;
        }).join('')}
      </div>

      ${recent.length ? `
        <section aria-labelledby="sec-recent">
          <div class="section-header"><h2 id="sec-recent">${oneLang ? `Recently played in ${esc(selectedLanguage)}` : 'Recently played'}</h2></div>
          <div class="track-grid">${recent.map(trackCardHTML).join('')}</div>
        </section>` : ''}

      ${oneLang && trending.length > 6 ? `
        <section aria-labelledby="sec-lang-yt">
          <div class="section-header"><h2 id="sec-lang-yt">${filteredYtLang.length ? 'More trending' : 'More songs'}</h2></div>
          <div class="track-grid">${trending.slice(6).map(trackCardHTML).join('')}</div>
        </section>` : ''}

      ${forYou.length ? `
        <section aria-labelledby="sec-for-you">
          <div class="section-header"><h2 id="sec-for-you">Suggested for you</h2></div>
          <div class="track-grid">${forYou.map(trackCardHTML).join('')}</div>
        </section>` : ''}

      ${oneLang && filteredYtLang.length && filteredLangTracks.length ? `
        <section aria-labelledby="sec-lang-songs">
          <div class="section-header">
            <h2 id="sec-lang-songs">${esc(selectedLanguage)} Full Tracks · Free Streaming</h2>
            <button class="btn-link" id="play-all-lang-btn">Play all</button>
          </div>
          <div class="track-grid">${filteredLangTracks.map(trackCardHTML).join('')}</div>
        </section>` : ''}

      ${oneLang && langRadio.length ? `
        <section aria-labelledby="sec-lang-radio">
          <div class="section-header">
            <h2 id="sec-lang-radio">${esc(selectedLanguage)} Live Radio</h2>
            <button class="btn-link" data-nav="radio">See all</button>
          </div>
          <div class="track-grid">${langRadio.slice(0, 8).map(trackCardHTML).join('')}</div>
        </section>` : ''}

      ${!oneLang ? `
      <section aria-labelledby="sec-live-radio">
        <div class="section-header">
          <h2 id="sec-live-radio">Global Live Radio Stations</h2>
          <button class="btn-link" data-nav="radio">Browse all</button>
        </div>
        <div class="track-grid">
          ${CURATED_RADIO_PRESETS.map(trackCardHTML).join('')}
        </div>
      </section>` : ''}`;
    bindViewEvents(main, [...filteredYtLang, ...langRadio, ...filteredLangTracks]);
    return;
  }

  if (currentView === 'discover') {
    const genres = ['All', 'Electronic', 'Lo-Fi Hip Hop', 'Hip-Hop/Rap', 'Ambient', 'Pop', 'R&B/Soul', 'House'];
    main.innerHTML = `
      ${noticeHTML}
      <div class="view-header">
        <div>
          <h1>Search &amp; Discover Free Music</h1>
          <p>Stream full-length independent tracks free via Audius — no login, no API key.</p>
        </div>
      </div>

      <form id="online-search-form" class="online-search-bar">
        <label for="online-search-input" class="sr-only">Search free online music</label>
        <input id="online-search-input" type="search" class="text-input" placeholder="Search artists, songs, moods (e.g. chill, lofi, synthwave, jazz)..." value="${esc(onlineQuery)}" />
        <button type="submit" class="btn btn-accent">Search</button>
        <button type="button" class="btn btn-secondary" id="online-trending-btn">Trending</button>
      </form>

      <div class="chip-row" role="group" aria-label="Online genres">
        ${genres.map((g) => `<button class="chip ${onlineGenre === g ? 'is-active' : ''}" data-online-genre="${esc(g)}">${esc(g)}</button>`).join('')}
      </div>

      ${!onlineQuery ? `
        <div class="section-header"><h2>Browse all</h2></div>
        <div class="browse-grid">
          ${BROWSE_CATEGORIES.map((c) => `<button class="browse-tile" style="background:${c.color}" data-browse-query="${esc(c.query)}"><span>${esc(c.label)}</span></button>`).join('')}
        </div>` : ''}

      <div class="section-header">
        <h2>${onlineQuery ? `Results for "${esc(onlineQuery)}"` : 'Trending Free Streams'}</h2>
      </div>
      ${onlineLoading ? `<div class="state-card"><div class="spinner" aria-label="Loading"></div><p>Fetching free tracks from Audius...</p></div>` : ''}
      ${!onlineLoading && onlineError ? `<div class="state-card"><h3>Offline or Unavailable</h3><p>${esc(onlineError)}</p><button class="btn btn-accent" id="retry-online-btn">Retry</button></div>` : ''}
      ${!onlineLoading && !onlineError && onlineTracks.length ? `<div class="track-grid">${onlineTracks.map(trackCardHTML).join('')}</div>` : ''}
      ${!onlineLoading && !onlineError && !onlineTracks.length ? `<div class="state-card"><h3>No tracks found</h3><p>Try a broader keyword or pick one of the genres above.</p></div>` : ''}
    `;
    bindViewEvents(main, onlineTracks);
    return;
  }

  if (currentView === 'radio') {
    const tags = ['All', 'Lo-Fi', 'Chill', 'Jazz', 'Ambient', 'Electronic', 'Pop', 'Classical', 'Rock'];
    main.innerHTML = `
      ${noticeHTML}
      <div class="view-header">
        <div>
          <h1>Live Radio</h1>
          <p>Free worldwide internet radio stations — zero ads from Sonaro.</p>
        </div>
      </div>

      <form id="radio-search-form" class="online-search-bar">
        <label for="radio-search-input" class="sr-only">Search live radio stations</label>
        <input id="radio-search-input" type="search" class="text-input" placeholder="Search radio stations (e.g. jazz, malayalam, lofi, bbc)..." value="${esc(radioQuery)}" />
        <button type="submit" class="btn btn-accent">Search Stations</button>
      </form>

      <div class="chip-row" role="group" aria-label="Radio genres">
        ${tags.map((t) => `<button class="chip ${radioTag === t ? 'is-active' : ''}" data-radio-tag="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>

      ${radioError ? `<div class="inline-notice"><span>${esc(radioError)}</span></div>` : ''}
      ${radioLoading ? `<div class="state-card"><div class="spinner"></div><p>Tuning live radio directory...</p></div>` : `<div class="track-grid">${radioStations.map(trackCardHTML).join('')}</div>`}
    `;
    bindViewEvents(main, radioStations);
    return;
  }

  if (currentView === 'youtube') {
    const combinedYt = [...state.youtubeTracks];
    main.innerHTML = `
      ${noticeHTML}
      <div class="view-header">
        <div>
          <h1>YouTube &amp; YouTube Music</h1>
          <p>Paste any YouTube video or playlist link to add and play via the official embedded player.</p>
        </div>
      </div>

      <form id="yt-add-form" class="online-search-bar">
        <label for="yt-url-input" class="sr-only">Paste YouTube or YouTube Music URL</label>
        <input id="yt-url-input" type="text" class="text-input" placeholder="Paste YouTube / YouTube Music URL or Playlist link..." required />
        <button type="submit" class="btn btn-accent">Add &amp; Play</button>
      </form>

      ${state.ytApiKey ? `
        <form id="yt-search-form" class="online-search-bar">
          <label for="yt-search-input" class="sr-only">Search songs</label>
          <input id="yt-search-input" type="search" class="text-input" placeholder="Search songs..." value="${esc(ytSearchQuery)}" />
          <button type="submit" class="btn btn-accent">Search</button>
        </form>` : ''}

      ${ytSearchError ? `<div class="inline-notice"><span>${esc(ytSearchError)}</span></div>` : ''}
      ${ytSearchLoading ? `<div class="state-card"><div class="spinner"></div><p>Searching YouTube...</p></div>` : ''}
      ${!ytSearchLoading && ytSearchResults.length ? `
        <div class="section-header"><h2>YouTube Search Results</h2></div>
        <div class="track-grid">${ytSearchResults.map(trackCardHTML).join('')}</div>` : ''}

      <div class="section-header">
        <h2>Saved YouTube Tracks (${combinedYt.length})</h2>
      </div>
      ${combinedYt.length ? trackTableHTML(combinedYt, { removableLocal: true }) : `
        <div class="state-card">
          <h3>No YouTube tracks added yet</h3>
          <p>Paste any <code>youtube.com/watch?v=...</code>, <code>youtu.be/...</code>, or <code>music.youtube.com</code> link above. The official YouTube player stays visible inside the Now Playing panel.</p>
        </div>`}
    `;
    bindViewEvents(main, ytSearchResults.length ? [...ytSearchResults, ...combinedYt] : combinedYt);
    return;
  }

  if (currentView === 'liked') {
    const likedTracks = state.likedIds.map(findTrackById).filter(Boolean).filter(matchesSearch);
    main.innerHTML = `
      ${noticeHTML}
      <div class="playlist-hero">
        <div class="playlist-hero-art" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="76" height="76" fill="#fff"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
        </div>
        <div class="playlist-hero-info">
          <span class="playlist-eyebrow">Playlist</span>
          <h1>Liked Songs</h1>
          <p>${likedTracks.length} saved songs</p>
        </div>
      </div>
      <div class="playlist-action-bar">
        <button class="hero-play-circle" id="play-collection-btn" aria-label="Play Liked Songs" ${likedTracks.length ? '' : 'disabled'}>${PLAY_SVG}</button>
      </div>
      ${likedTracks.length ? trackTableHTML(likedTracks) : `<div class="state-card"><h3>Songs you like will appear here</h3><p>Tap the heart icon on any song to save it to your library.</p><button class="btn btn-accent" data-nav="home">Find songs</button></div>`}
    `;
    bindViewEvents(main, likedTracks);
    return;
  }

  if (currentView === 'local') {
    const combined = [...localTracks, ...state.customTracks].filter(matchesSearch);
    main.innerHTML = `
      ${noticeHTML}
      <div class="playlist-hero">
        <div class="playlist-hero-art is-local" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="68" height="68" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
        </div>
        <div class="playlist-hero-info">
          <span class="playlist-eyebrow">Collection</span>
          <h1>Local Files &amp; URLs</h1>
          <p>Drop MP3/WAV/OGG/FLAC files anywhere on this window, or paste direct stream URLs.</p>
        </div>
      </div>
      <div class="playlist-action-bar">
        <button class="hero-play-circle" id="play-collection-btn" aria-label="Play local files" ${combined.length ? '' : 'disabled'}>${PLAY_SVG}</button>
        <button class="btn btn-secondary" id="local-import-btn">Import Audio Files</button>
        <button class="btn btn-ghost" id="local-add-url-btn">Add Stream URL</button>
      </div>
      ${combined.length ? trackTableHTML(combined, { removableLocal: true }) : `<div class="state-card"><h3>No local audio yet</h3><p>Import audio files from your computer or Android phone, or add a direct MP3/radio URL.</p></div>`}
    `;
    bindViewEvents(main, combined);
    return;
  }

  if (currentView === 'about') {
    main.innerHTML = `
      <div class="about-hero">
        <img src="assets/sonaro-logo.png" alt="Sonaro logo" class="about-logo" />
        <div>
          <h1>About Sonaro</h1>
          <p>Free music streaming built with love — for everyone, with zero fees.</p>
        </div>
      </div>

      <div class="about-grid">
        <div class="about-card">
          <h2>Why Sonaro Exists</h2>
          <p>This app was built for people who love music but cannot afford to pay for premium music streaming subscriptions. Everyone deserves a clean, simple, and free place to listen to music.</p>
        </div>
        <div class="about-card">
          <h2>Non-Commercial Purpose</h2>
          <p>Sonaro is not created to make money, show paid plans, or serve any commercial purpose. It exists purely for personal listening and sharing the joy of music freely.</p>
        </div>
      </div>

      <div class="about-card">
        <h2>Created By</h2>
        <div class="about-creator-row">
          <div>
            <p style="color:#fff;font-size:18px;font-weight:800;margin-bottom:2px">Shimil Shaji</p>
            <p>Creator &amp; Developer of Sonaro</p>
          </div>
          <a class="about-ig-btn" href="https://www.instagram.com/http.shimil/" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>
            <span>@http.shimil</span>
          </a>
        </div>
      </div>
    `;
    return;
  }

  if (currentView === 'playlist') {
    const pl = state.playlists.find((p) => p.id === activePlaylistId);
    if (!pl) {
      navigate('home');
      return;
    }
    const tracks = pl.trackIds.map(findTrackById).filter(Boolean).filter(matchesSearch);
    main.innerHTML = `
      ${noticeHTML}
      <div class="playlist-hero">
        <div class="playlist-hero-art is-playlist" aria-hidden="true">
          <span style="font-size:64px;font-weight:800">${esc(pl.name.charAt(0).toUpperCase())}</span>
        </div>
        <div class="playlist-hero-info">
          <span class="playlist-eyebrow">Playlist</span>
          <h1>${esc(pl.name)}</h1>
          <p>${esc(pl.description || 'Custom playlist')} · ${tracks.length} songs</p>
        </div>
      </div>
      <div class="playlist-action-bar">
        <button class="hero-play-circle" id="play-collection-btn" aria-label="Play ${esc(pl.name)}" ${tracks.length ? '' : 'disabled'}>${PLAY_SVG}</button>
        <button class="btn btn-danger btn-sm" id="delete-playlist-btn">Delete Playlist</button>
      </div>
      ${tracks.length ? trackTableHTML(tracks, { removableFromPlaylist: pl.id }) : `<div class="state-card"><h3>This playlist is empty</h3><p>Click the + icon on any track to add it here.</p><button class="btn btn-accent" data-nav="home">Browse music</button></div>`}
    `;
    bindViewEvents(main, tracks);
  }
}

function bindViewEvents(container, collectionTracks) {
  const dismiss = $('#dismiss-notice', container);
  if (dismiss) dismiss.addEventListener('click', () => { pendingNotice = ''; renderMain(); });

  $$('[data-nav]', container).forEach((el) => el.addEventListener('click', () => navigate(el.dataset.nav)));
  $$('[data-home-mood]', container).forEach((el) => el.addEventListener('click', () => {
    homeMood = el.dataset.homeMood;
    if (selectedLanguage !== 'All' && currentView === 'home') loadLanguageFeed(selectedLanguage);
    else renderMain();
  }));
  $$('[data-select-lang]', container).forEach((el) => el.addEventListener('click', () => loadLanguageFeed(el.dataset.selectLang)));
  const retryLang = $('#retry-lang-btn', container);
  if (retryLang) retryLang.addEventListener('click', () => loadLanguageFeed(selectedLanguage));
  const playAllLang = $('#play-all-lang-btn', container);
  if (playAllLang) playAllLang.addEventListener('click', () => { if (langTracks.length) playTrack(langTracks[0], langTracks); });
  const playAllYtLang = $('#play-all-yt-lang-btn', container);
  if (playAllYtLang) playAllYtLang.addEventListener('click', () => { if (langYtTracks.length) playTrack(langYtTracks[0], langYtTracks); });
  const homeYtForm = $('#home-yt-key-form', container);
  if (homeYtForm) {
    homeYtForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const key = $('#home-yt-key-input', container).value.trim();
      if (!key) return;
      state.ytApiKey = key;
      saveState(state);
      toast('YouTube API key saved — loading latest songs!');
      loadLanguageFeed(selectedLanguage);
    });
  }


  const playCol = $('#play-collection-btn', container);
  if (playCol) playCol.addEventListener('click', () => { if (collectionTracks.length) playTrack(collectionTracks[0], collectionTracks); });

  const localImport = $('#local-import-btn', container);
  if (localImport) localImport.addEventListener('click', () => $('#file-input').click());
  const localAddUrl = $('#local-add-url-btn', container);
  if (localAddUrl) localAddUrl.addEventListener('click', () => openModal('url-modal'));

  const delPl = $('#delete-playlist-btn', container);
  if (delPl) delPl.addEventListener('click', () => {
    state.playlists = state.playlists.filter((p) => p.id !== activePlaylistId);
    saveState(state);
    toast('Playlist deleted');
    navigate('home');
  });

  // Online Discovery
  const oForm = $('#online-search-form', container);
  if (oForm) {
    oForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runOnlineSearch($('#online-search-input', container).value);
    });
  }
  const oTrend = $('#online-trending-btn', container);
  if (oTrend) oTrend.addEventListener('click', () => { onlineQuery = ''; loadOnlineTrending('All'); });
  const oRetry = $('#retry-online-btn', container);
  if (oRetry) oRetry.addEventListener('click', () => onlineQuery ? runOnlineSearch(onlineQuery) : loadOnlineTrending(onlineGenre));
  $$('[data-online-genre]', container).forEach((btn) => btn.addEventListener('click', () => { onlineQuery = ''; loadOnlineTrending(btn.dataset.onlineGenre); }));
  $$('[data-browse-query]', container).forEach((btn) => btn.addEventListener('click', () => runOnlineSearch(btn.dataset.browseQuery)));

  // YouTube Add & Search
  const ytAddForm = $('#yt-add-form', container);
  if (ytAddForm) {
    ytAddForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = $('#yt-url-input', container).value.trim();
      const parsed = parseYouTubeUrl(raw);
      if (!parsed) {
        toast('Please enter a valid YouTube or YouTube Music URL.');
        return;
      }
      toast('Fetching YouTube track details...');
      const meta = parsed.videoId ? await fetchYouTubeMeta(parsed.videoId) : {
        title: 'YouTube Playlist',
        artist: 'YouTube',
        cover: '',
      };
      const track = {
        id: `yt-${parsed.videoId || parsed.playlistId}-${Date.now()}`,
        source: 'youtube',
        videoId: parsed.videoId,
        playlistId: parsed.playlistId,
        title: meta.title,
        artist: meta.artist,
        album: 'YouTube',
        genre: 'YouTube',
        mood: 'Video',
        duration: 0,
        isLive: false,
        cover: meta.cover || getYouTubeThumb(parsed.videoId) || 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#dc2626"/><polygon points="160,130 280,200 160,270" fill="#fff"/></svg>'),
        description: 'Playing via the official YouTube embedded player (video kept visible per YouTube Terms).',
      };
      state.youtubeTracks.unshift(track);
      saveState(state);
      // Open Now Playing panel so official embed is clearly visible
      $('#queue-drawer').hidden = false;
      $('#queue-toggle-btn').setAttribute('aria-pressed', 'true');
      $('#queue-toggle-btn').classList.add('is-active');
      playTrack(track, [track, ...state.youtubeTracks]);
      renderMain();
      toast(`Added "${track.title}"`);
    });
  }

  const ytSaveKey = $('#yt-save-key-btn', container);
  if (ytSaveKey) {
    ytSaveKey.addEventListener('click', () => {
      state.ytApiKey = $('#yt-key-input', container).value.trim();
      saveState(state);
      if (state.ytApiKey) {
        toast('YouTube API key saved — loading songs!');
        loadLanguageFeed(selectedLanguage);
      } else {
        toast('YouTube API key cleared');
      }
    });
  }

  const ytSearchForm = $('#yt-search-form', container);
  if (ytSearchForm) {
    ytSearchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      ytSearchQuery = $('#yt-search-input', container).value.trim();
      ytSearchError = '';
      ytSearchLoading = true;
      renderMain();
      try {
        ytSearchResults = await searchYouTubeWithKey(ytSearchQuery, state.ytApiKey, 12, selectedLanguage);
      } catch (err) {
        ytSearchError = err.message || 'YouTube search failed.';
      } finally {
        ytSearchLoading = false;
        renderMain();
      }
    });
  }

  // Radio
  const rForm = $('#radio-search-form', container);
  if (rForm) {
    rForm.addEventListener('submit', (e) => {
      e.preventDefault();
      loadRadioStations($('#radio-search-input', container).value, radioTag);
    });
  }
  $$('[data-radio-tag]', container).forEach((btn) => btn.addEventListener('click', () => loadRadioStations(radioQuery, btn.dataset.radioTag)));

  // Track cards / rows / quick tiles
  $$('[data-play-id]', container).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = findTrackById(btn.dataset.playId);
      if (!t) return;
      if (currentTrack?.id === t.id && hasStartedOnce) togglePlayPause();
      else playTrack(t, collectionTracks.length ? collectionTracks : queue);
    });
  });

  $$('.track-card, .quick-tile', container).forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const t = findTrackById(card.dataset.trackId);
      if (!t) return;
      if (currentTrack?.id === t.id && hasStartedOnce) togglePlayPause();
      else playTrack(t, collectionTracks.length ? collectionTracks : queue);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === card) {
        const t = findTrackById(card.dataset.trackId);
        if (t) playTrack(t, collectionTracks.length ? collectionTracks : queue);
      }
    });
  });

  $$('[data-like]', container).forEach((btn) => btn.addEventListener('click', (e) => { e.stopPropagation(); toggleLike(btn.dataset.like); }));
  $$('[data-play-full-yt]', container).forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = findTrackById(btn.dataset.playFullYt);
    if (t) playFullOnYouTube(t);
  }));
  $$('[data-atp]', container).forEach((btn) => btn.addEventListener('click', (e) => { e.stopPropagation(); openAddToPlaylist(btn.dataset.atp); }));
  $$('[data-queue-add]', container).forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = findTrackById(btn.dataset.queueAdd);
    if (!t) return;
    queue.push(t);
    renderDrawer();
    toast(`Added "${t.title}" to queue`);
  }));
  $$('[data-pl-remove]', container).forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const pl = state.playlists.find((p) => p.id === btn.dataset.plId);
    if (pl) {
      pl.trackIds = pl.trackIds.filter((id) => id !== btn.dataset.plRemove);
      saveState(state);
      renderSidebar();
      renderMain();
    }
  }));
  $$('[data-local-remove]', container).forEach((btn) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = btn.dataset.localRemove;
    localTracks = localTracks.filter((t) => t.id !== id);
    state.customTracks = state.customTracks.filter((t) => t.id !== id);
    state.youtubeTracks = state.youtubeTracks.filter((t) => t.id !== id);
    saveState(state);
    renderSidebar();
    renderMain();
    toast('Track removed');
  }));
}

async function shareTrack(track) {
  const url = track.videoId ? `https://youtu.be/${track.videoId}` : 'https://shimilshaji.github.io/Music-App/';
  const text = `${track.title} - ${track.artist}`;
  try {
    if (navigator.share) await navigator.share({ title: text, text, url });
    else {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast('Link copied');
    }
  } catch (err) {
    if (err?.name !== 'AbortError') toast('Could not share this song');
  }
}

async function playFullOnYouTube(track) {
  const query = `${track.title} ${track.artist} full song`.trim();
  if (state.ytApiKey) {
    toast(`Finding full official video for "${track.title}"...`);
    try {
      const results = await searchYouTubeWithKey(query, state.ytApiKey, 1);
      if (results.length) {
        const ytTrack = results[0];
        $('#queue-drawer').hidden = false;
        $('#queue-toggle-btn').setAttribute('aria-pressed', 'true');
        $('#queue-toggle-btn').classList.add('is-active');
        playTrack(ytTrack, [ytTrack, ...queue]);
        return;
      }
    } catch (err) {
      toast(err.message || 'YouTube API search failed.');
    }
  }
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  toast('Opening full song on YouTube (add a free YT API key to play right inside Sonaro).');
}

function renderDrawer() {
  if (!currentTrack) return;
  const isYt = currentTrack.source === 'youtube';
  const ytShell = $('#yt-embed-shell');
  if (ytShell) ytShell.hidden = !isYt;
  showLyrics(currentTrack);
  const npBox = $('#drawer-now-playing');
  const liked = isLiked(currentTrack.id);
  $('#drawer-now-playing').innerHTML = '';
  npBox.innerHTML = `
    <img class="np-hero-art" src="${esc(currentTrack.cover)}" alt="${esc(currentTrack.title)}" />
    <div class="np-meta-row">
      <div style="min-width:0">
        <h2 class="np-title">${esc(currentTrack.title)}</h2>
        <p class="np-artist">${esc(currentTrack.artist)}</p>
      </div>
      <button class="icon-btn ${liked ? 'is-liked' : ''}" data-drawer-like="${esc(currentTrack.id)}" aria-label="Like ${esc(currentTrack.title)}" aria-pressed="${liked}">${HEART_SVG}</button>
    </div>
    <div class="np-actions">
      <button type="button" data-np="add">+ Playlist</button>
      <button type="button" data-np="sleep">Timer</button>
      <button type="button" data-np="share">Share</button>
      <button type="button" data-np="queue">Queue</button>
    </div>
    ${currentTrack.isPreview ? `<button class="btn btn-accent btn-block btn-sm" style="margin-top:12px" id="drawer-play-full-yt">Play Full Song via YouTube</button>` : ''}`;
  $$('[data-np]', npBox).forEach((btn) => btn.addEventListener('click', () => {
    const action = btn.dataset.np;
    if (action === 'add') openAddToPlaylist(currentTrack.id);
    else if (action === 'sleep') $('#sleep-btn').click();
    else if (action === 'queue') $('[data-drawer-tab="queue"]').click();
    else shareTrack(currentTrack);
  }));

  const dFullYt = $('#drawer-play-full-yt');
  if (dFullYt) dFullYt.addEventListener('click', () => playFullOnYouTube(currentTrack));
  const dLike = $('[data-drawer-like]');
  if (dLike) dLike.addEventListener('click', () => toggleLike(dLike.dataset.drawerLike));

  const pills = [];
  if (currentTrack.genre && currentTrack.genre !== 'YouTube') pills.push(currentTrack.genre);
  if (currentTrack.bpm) pills.push(`${currentTrack.bpm} BPM`);
  if (currentTrack.key) pills.push(currentTrack.key);
  if (currentTrack.isLive) pills.push('LIVE');
  $('#drawer-about-card').innerHTML = `
    <div class="drawer-card-head"><span>About the track</span></div>
    <p class="drawer-about-desc">${esc(currentTrack.description || 'Enjoy seamless playback with 5-band EQ and real-time audio visualization.')}</p>
    <div class="meta-pills">${pills.map((p) => `<span class="meta-pill">${esc(p)}</span>`).join('')}</div>`;

  // Next in queue preview
  const idx = queue.findIndex((t) => t.id === currentTrack.id);
  const nextTrack = queue.length > 1 ? queue[(idx + 1) % queue.length] : null;
  $('#drawer-next-preview').innerHTML = nextTrack
    ? `<div class="queue-item">
        <img class="queue-item-art" src="${esc(nextTrack.cover)}" alt="" />
        <button class="queue-item-info" data-queue-play="${esc(nextTrack.id)}">
          <div class="queue-item-title">${esc(nextTrack.title)}</div>
          <div class="queue-item-artist">${esc(nextTrack.artist)}</div>
        </button>
      </div>`
    : `<p class="muted-meta">End of queue.</p>`;

  // Full queue list
  $('#queue-count').textContent = `${queue.length} track${queue.length === 1 ? '' : 's'}`;
  $('#queue-list').innerHTML = queue
    .map((t, i) => `
      <li class="queue-item ${currentTrack?.id === t.id ? 'is-current' : ''}">
        <img class="queue-item-art" src="${esc(t.cover)}" alt="" />
        <button class="queue-item-info" data-queue-play="${esc(t.id)}">
          <div class="queue-item-title">${esc(t.title)}</div>
          <div class="queue-item-artist">${esc(t.artist)}</div>
        </button>
        <button class="icon-btn icon-btn-sm" data-queue-remove="${i}" aria-label="Remove ${esc(t.title)} from queue">${TRASH_SVG}</button>
      </li>`)
    .join('');

  $$('[data-queue-play]').forEach((btn) => btn.addEventListener('click', () => {
    const t = findTrackById(btn.dataset.queuePlay);
    if (t) playTrack(t);
  }));
  $$('[data-queue-remove]').forEach((btn) => btn.addEventListener('click', () => {
    const i = Number(btn.dataset.queueRemove);
    queue.splice(i, 1);
    renderDrawer();
  }));
}

// ============================================================================
// Local File Import & Drag-and-Drop
// ============================================================================

function handleFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(f.name));
  if (!files.length) {
    toast('No supported audio files found.');
    return;
  }
  const added = files.map((file, i) => {
    const rawName = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
    const parts = rawName.split(/\s+[-–]\s+/);
    const artist = parts.length > 1 ? parts[0].trim() : 'Local File';
    const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawName;
    return {
      id: `local-${Date.now()}-${i}`,
      source: 'local',
      title,
      artist,
      album: 'Local Audio',
      genre: 'Local',
      duration: 0,
      isLive: false,
      streamUrl: URL.createObjectURL(file),
      cover: makeCoverSvg({ c1: '#064e3b', c2: '#1db954', c3: '#bbf7d0', glyph: 'bars', label: 'LOCAL' }),
      description: `Imported local audio file (${(file.size / 1048576).toFixed(1)} MB).`,
    };
  });
  localTracks.unshift(...added);
  renderSidebar();
  toast(`Imported ${added.length} local track${added.length === 1 ? '' : 's'}`);
  playTrack(added[0], [...added, ...queue]);
  navigate('local');
}

// ============================================================================
// Modals & Helpers
// ============================================================================

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  const focusable = el.querySelector('input, button:not([data-close-modal])');
  if (focusable) focusable.focus();
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.hidden = true;
}

function openAddToPlaylist(trackId) {
  atpTrackId = trackId;
  const t = findTrackById(trackId);
  $('#atp-track-label').textContent = t ? `Choose a playlist for "${t.title}"` : '';
  const list = $('#atp-list');
  list.innerHTML = state.playlists
    .map((pl) => {
      const has = pl.trackIds.includes(trackId);
      return `
        <button class="atp-row" data-atp-pick="${esc(pl.id)}">
          <span>${esc(pl.name)}</span>
          <span class="muted-meta">${has ? 'Added ✓' : '+ Add'}</span>
        </button>`;
    })
    .join('');
  $$('[data-atp-pick]', list).forEach((btn) => btn.addEventListener('click', () => {
    const pl = state.playlists.find((p) => p.id === btn.dataset.atpPick);
    if (!pl) return;
    if (pl.trackIds.includes(trackId)) {
      pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
      toast(`Removed from ${pl.name}`);
    } else {
      pl.trackIds.push(trackId);
      rememberTrack(trackId);
      toast(`Added to ${pl.name}`);
    }
    saveState(state);
    renderSidebar();
    openAddToPlaylist(trackId);
  }));
  openModal('add-to-playlist-modal');
}

function buildEqUI() {
  const wrap = $('#eq-sliders');
  wrap.innerHTML = EQ_BANDS.map((band, i) => `
    <div class="eq-band">
      <span class="eq-gain" id="eq-val-${i}">${state.eqGains[i] > 0 ? '+' : ''}${state.eqGains[i]}dB</span>
      <div class="eq-slider-box">
        <label for="eq-range-${i}" class="sr-only">${band.label} gain</label>
        <input id="eq-range-${i}" class="eq-slider" type="range" min="-12" max="12" step="1" value="${state.eqGains[i]}" data-eq-idx="${i}" />
      </div>
      <span class="eq-freq">${band.label}</span>
    </div>`).join('');

  $$('.eq-slider', wrap).forEach((input) => {
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.eqIdx);
      const val = Number(input.value);
      state.eqGains[idx] = val;
      state.eqPreset = 'custom';
      $(`#eq-val-${idx}`).textContent = `${val > 0 ? '+' : ''}${val}dB`;
      engine.setEqBand(idx, val);
      saveState(state);
      $$('[data-eq-preset]').forEach((c) => c.classList.remove('is-active'));
    });
  });

  $$('[data-eq-preset]').forEach((c) => c.classList.toggle('is-active', c.dataset.eqPreset === state.eqPreset));
}

function applyEqPreset(name) {
  const gains = EQ_PRESETS[name] || EQ_PRESETS.flat;
  state.eqPreset = name;
  state.eqGains = [...gains];
  engine.setEqAll(gains);
  saveState(state);
  buildEqUI();
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  saveState(state);
  $$('[data-set-theme]').forEach((d) => d.classList.toggle('is-active', d.dataset.setTheme === theme));
}

function setSleepTimer(minutes) {
  if (sleepTimerId) {
    clearTimeout(sleepTimerId);
    sleepTimerId = null;
  }
  if (!minutes) {
    sleepEndsAt = 0;
    $('#sleep-dot').hidden = true;
    $('#sleep-status').textContent = 'No active sleep timer.';
    toast('Sleep timer turned off');
    return;
  }
  sleepEndsAt = Date.now() + minutes * 60000;
  $('#sleep-dot').hidden = false;
  $('#sleep-status').textContent = `Music will pause in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
  sleepTimerId = setTimeout(() => {
    engine.pause();
    updatePlayButtons();
    sleepEndsAt = 0;
    $('#sleep-dot').hidden = true;
    toast('Sleep timer ended — playback paused.');
  }, minutes * 60000);
  toast(`Sleep timer set for ${minutes} min`);
  closeModal('sleep-modal');
}


function closeMobileSidebar() {
  $('#sidebar').classList.remove('is-open');
  $('#sidebar-backdrop').hidden = true;
  $('#mobile-menu-btn').setAttribute('aria-expanded', 'false');
}

function toggleFullscreen(force) {
  const fs = $('#fullscreen-player');
  const next = typeof force === 'boolean' ? force : fs.hidden;
  fs.hidden = !next;
  if (next) $('#close-fullscreen-btn').focus();
}

// ============================================================================
// Progress Loop & Event Binding
// ============================================================================

function tickProgress() {
  if (currentTrack && !isSeeking) {
    const cur = engine.getCurrentTime();
    const dur = engine.getDuration() || currentTrack.duration || 0;
    const isLive = Boolean(currentTrack.isLive);
    const pct = !isLive && dur > 0 ? Math.min(100, (cur / dur) * 100) : (isLive && engine.isPlaying() ? 100 : 0);

    syncLyrics(cur, dur);

    $('#current-time').textContent = isLive ? 'LIVE' : fmtTime(cur);
    // The phone's full player counts down the time left
    const countDown = document.body.classList.contains('player-open') && window.matchMedia('(max-width: 820px)').matches;
    $('#total-time').textContent = isLive ? '∞' : countDown && dur > 0 ? `-${fmtTime(Math.max(0, dur - cur))}` : fmtTime(dur);
    $('#seek-fill').style.width = `${pct}%`;
    $('#seek-slider').value = String(Math.round(pct * 10));
    $('#seek-slider').setAttribute('aria-valuetext', isLive ? 'Live stream' : `${fmtTime(cur)} of ${fmtTime(dur)}`);

    $('#fs-current-time').textContent = isLive ? 'LIVE' : fmtTime(cur);
    $('#fs-total-time').textContent = isLive ? '∞' : fmtTime(dur);
    $('#fs-seek-fill').style.width = `${pct}%`;
    $('#fs-seek-slider').value = String(Math.round(pct * 10));
  }
  requestAnimationFrame(tickProgress);
}

function init() {
  setTheme(state.theme || 'spotify');
  engine.setVolume(state.volume);
  engine.setPlaybackRate(state.playbackRate);
  engine.setEqAll(state.eqGains);

  engine.onEnded = () => playNext(true);

  updatePlayerUI();

  // Continue with the last song
  if (state.recentTracks?.length) {
    currentTrack = state.recentTracks[0];
    queue = [...state.recentTracks];
  }
  engine.onError = () => {
    toast('Playback error — this stream may be offline or blocked.');
    updatePlayButtons();
  };
  engine.onStatus = (msg) => {
    pendingNotice = msg || '';
    if (msg) toast(msg);
  };
  engine.onStateChange = () => updatePlayButtons();
  engine.onYouTubeMeta = (meta) => {
    if (currentTrack?.source === 'youtube' && meta?.title) {
      currentTrack.title = meta.title;
      currentTrack.artist = meta.artist || currentTrack.artist;
      if (typeof meta.isLive === 'boolean') currentTrack.isLive = meta.isLive;
      const saved = state.youtubeTracks.find((t) => t.id === currentTrack.id);
      if (saved) {
        saved.title = meta.title;
        saved.artist = meta.artist || saved.artist;
        if (typeof meta.isLive === 'boolean') saved.isLive = meta.isLive;
        saveState(state);
      }
      updatePlayerUI();
      renderDrawer();
      if (currentView === 'youtube') renderMain();
    }
  };

  $('#volume-slider').value = String(Math.round(state.volume * 100));
  $('#volume-fill').style.width = `${Math.round(state.volume * 100)}%`;
  $('#speed-btn').textContent = `${state.playbackRate}x`;

  visualizer.attachDrawer($('#drawer-canvas'));
  visualizer.attachFullscreen($('#fullscreen-canvas'), $('#fs-art-wrap'));
  visualizer.start();

  // Sidebar & Topbar nav
  $$('[data-nav]').forEach((btn) => btn.addEventListener('click', () => navigate(btn.dataset.nav)));
  $('#sidebar-playlists').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-playlist]');
    if (btn) navigate('playlist', btn.dataset.openPlaylist);
  });
  $$('.lib-pill').forEach((p) => p.addEventListener('click', () => {
    libFilter = p.dataset.libFilter;
    $$('.lib-pill').forEach((x) => x.classList.toggle('is-active', x === p));
    renderSidebar();
  }));

  $('#nav-back-btn').addEventListener('click', () => {
    if (historyIndex > 0) {
      historyIndex--;
      const h = viewHistory[historyIndex];
      navigate(h.view, h.playlistId, false);
    }
  });
  $('#nav-forward-btn').addEventListener('click', () => {
    if (historyIndex < viewHistory.length - 1) {
      historyIndex++;
      const h = viewHistory[historyIndex];
      navigate(h.view, h.playlistId, false);
    }
  });

  // Mobile sidebar
  $('#mobile-menu-btn').addEventListener('click', () => {
    $('#sidebar').classList.add('is-open');
    $('#sidebar-backdrop').hidden = false;
    $('#mobile-menu-btn').setAttribute('aria-expanded', 'true');
  });
  $('#sidebar-close-btn').addEventListener('click', closeMobileSidebar);
  $('#sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  // Global search
  const sInput = $('#search-input');
  sInput.addEventListener('input', () => {
    searchFilter = sInput.value;
    $('#search-clear-btn').hidden = !searchFilter;
    if (currentView !== 'discover' && currentView !== 'radio') renderMain();
  });
  sInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && sInput.value.trim()) {
      const q = sInput.value.trim();
      if (state.ytApiKey) {
        navigate('youtube');
        ytSearchQuery = q;
        ytSearchError = '';
        ytSearchLoading = true;
        renderMain();
        try {
          ytSearchResults = await searchYouTubeWithKey(q, state.ytApiKey, 16, selectedLanguage);
        } catch (err) {
          ytSearchError = err.message || 'YouTube search failed.';
        } finally {
          ytSearchLoading = false;
          renderMain();
        }
      } else {
        navigate('discover');
        runOnlineSearch(q);
      }
    }
  });
  $('#search-clear-btn').addEventListener('click', () => {
    sInput.value = '';
    searchFilter = '';
    $('#search-clear-btn').hidden = true;
    renderMain();
  });

  // Theme switcher
  $$('[data-set-theme]').forEach((btn) => btn.addEventListener('click', () => setTheme(btn.dataset.setTheme)));

  // Player controls
  $('#play-pause-btn').addEventListener('click', togglePlayPause);
  $('#fs-play-btn').addEventListener('click', togglePlayPause);
  $('#next-btn').addEventListener('click', () => playNext(false));
  $('#fs-next-btn').addEventListener('click', () => playNext(false));
  $('#prev-btn').addEventListener('click', playPrev);
  $('#fs-prev-btn').addEventListener('click', playPrev);
  $('#shuffle-btn').addEventListener('click', toggleShuffle);
  $('#fs-shuffle-btn').addEventListener('click', toggleShuffle);
  $('#repeat-btn').addEventListener('click', cycleRepeat);
  $('#fs-repeat-btn').addEventListener('click', cycleRepeat);
  $('#player-like-btn').addEventListener('click', () => currentTrack && toggleLike(currentTrack.id));
  $('#speed-btn').addEventListener('click', cycleSpeed);

  // Seek bars
  const seekSlider = $('#seek-slider');
  const fsSeekSlider = $('#fs-seek-slider');
  const seekTooltip = $('#seek-tooltip');
  const bindSeek = (el, fillEl) => {
    el.addEventListener('input', () => {
      isSeeking = true;
      const pct = Number(el.value) / 10;
      fillEl.style.width = `${pct}%`;
    });
    el.addEventListener('change', () => {
      const dur = engine.getDuration();
      if (dur > 0) engine.seek((Number(el.value) / 1000) * dur);
      isSeeking = false;
    });
  };
  bindSeek(seekSlider, $('#seek-fill'));
  bindSeek(fsSeekSlider, $('#fs-seek-fill'));

  $('#seek-wrap').addEventListener('mousemove', (e) => {
    const dur = engine.getDuration();
    if (!dur || currentTrack?.isLive) { seekTooltip.hidden = true; return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTooltip.style.left = `${frac * 100}%`;
    seekTooltip.textContent = fmtTime(frac * dur);
    seekTooltip.hidden = false;
  });
  $('#seek-wrap').addEventListener('mouseleave', () => { seekTooltip.hidden = true; });

  // Volume
  const volSlider = $('#volume-slider');
  const applyVol = (pct) => {
    const v = Math.max(0, Math.min(100, pct));
    volSlider.value = String(Math.round(v));
    volSlider.setAttribute('aria-valuetext', `${Math.round(v)} percent`);
    $('#volume-fill').style.width = `${v}%`;
    engine.setMuted(v === 0);
    engine.setVolume(v / 100);
    state.volume = v / 100;
    $('#vol-high-icon').hidden = v === 0;
    $('#vol-mute-icon').hidden = v !== 0;
    $('#mute-btn').setAttribute('aria-pressed', String(v === 0));
    saveState(state);
  };
  volSlider.addEventListener('input', () => applyVol(Number(volSlider.value)));
  $('#mute-btn').addEventListener('click', () => {
    const nextMute = !engine.muted;
    engine.setMuted(nextMute);
    $('#vol-high-icon').hidden = nextMute;
    $('#vol-mute-icon').hidden = !nextMute;
    $('#volume-fill').style.width = nextMute ? '0%' : `${Math.round(state.volume * 100)}%`;
    $('#mute-btn').setAttribute('aria-pressed', String(nextMute));
  });

  // Right Drawer tabs & toggle
  const setDrawerTab = (tab) => {
    $$('[data-drawer-tab]').forEach((t) => {
      const on = t.dataset.drawerTab === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
    });
    $('#drawer-now-tab').hidden = tab !== 'now';
    $('#drawer-queue-tab').hidden = tab !== 'queue';
  };
  $$('[data-drawer-tab]').forEach((t) => t.addEventListener('click', () => setDrawerTab(t.dataset.drawerTab)));
  $('#jump-queue-tab').addEventListener('click', () => setDrawerTab('queue'));

  $('#queue-toggle-btn').addEventListener('click', () => {
    const d = $('#queue-drawer');
    d.hidden = !d.hidden;
    const open = !d.hidden;
    $('#queue-toggle-btn').setAttribute('aria-pressed', String(open));
    $('#queue-toggle-btn').classList.toggle('is-active', open);
  });
  $('#queue-close-btn').addEventListener('click', () => {
    $('#queue-drawer').hidden = true;
    $('#queue-toggle-btn').setAttribute('aria-pressed', 'false');
    $('#queue-toggle-btn').classList.remove('is-active');
  });
  $('#clear-queue-btn').addEventListener('click', () => {
    queue = currentTrack ? [currentTrack] : [];
    renderDrawer();
    toast('Queue cleared');
  });

  // Fullscreen Visualizer
  $('#open-fullscreen-btn').addEventListener('click', () => toggleFullscreen(true));
  $('#visualizer-btn').addEventListener('click', () => toggleFullscreen(true));
  $('#drawer-open-fs').addEventListener('click', () => toggleFullscreen(true));
  $('#close-fullscreen-btn').addEventListener('click', () => toggleFullscreen(false));
  $$('[data-viz-mode]').forEach((btn) => btn.addEventListener('click', () => {
    visualizer.setMode(btn.dataset.vizMode);
    $$('[data-viz-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
  }));

  // Modals
  $('#eq-btn').addEventListener('click', () => { buildEqUI(); openModal('eq-modal'); });
  $('#eq-reset-btn').addEventListener('click', () => applyEqPreset('flat'));
  $$('[data-eq-preset]').forEach((btn) => btn.addEventListener('click', () => applyEqPreset(btn.dataset.eqPreset)));
  $('#sleep-btn').addEventListener('click', () => {
    if (sleepEndsAt > Date.now()) {
      const mins = Math.ceil((sleepEndsAt - Date.now()) / 60000);
      $('#sleep-status').textContent = `Music will pause in about ${mins} minute${mins === 1 ? '' : 's'}.`;
    }
    openModal('sleep-modal');
  });
  $$('[data-sleep-min]').forEach((btn) => btn.addEventListener('click', () => setSleepTimer(Number(btn.dataset.sleepMin))));
  $('#shortcuts-btn').addEventListener('click', () => openModal('shortcuts-modal'));
  $('#new-playlist-btn').addEventListener('click', () => openModal('playlist-modal'));
  $('#atp-create-btn').addEventListener('click', () => { closeModal('add-to-playlist-modal'); openModal('playlist-modal'); });
  const addUrlBtn = $('#add-url-btn');
  if (addUrlBtn) addUrlBtn.addEventListener('click', () => openModal('url-modal'));

  $$('[data-close-modal]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.closeModal)));
  $$('.modal-backdrop').forEach((bg) => bg.addEventListener('click', (e) => { if (e.target === bg) bg.hidden = true; }));

  // Create Playlist form
  $('#playlist-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#playlist-name-input').value.trim();
    if (!name) return;
    const pl = {
      id: `pl-${Date.now()}`,
      name,
      description: $('#playlist-desc-input').value.trim(),
      trackIds: atpTrackId ? [atpTrackId] : [],
    };
    atpTrackId = null;
    state.playlists.push(pl);
    saveState(state);
    e.target.reset();
    closeModal('playlist-modal');
    toast(`Created "${name}"`);
    navigate('playlist', pl.id);
  });

  // Add Stream URL form
  $('#url-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('#stream-url-input').value.trim();
    if (!url) return;
    const isLive = $('#stream-is-live').checked;
    const track = {
      id: `url-${Date.now()}`,
      source: isLive ? 'radio' : 'online',
      title: $('#stream-title-input').value.trim() || url.split('/').pop() || 'Custom Stream',
      artist: $('#stream-artist-input').value.trim() || 'Web Stream',
      album: 'Custom URL',
      genre: isLive ? 'Live Radio' : 'Stream',
      duration: 0,
      isLive,
      streamUrl: url,
      cover: makeCoverSvg({ c1: '#18181b', c2: '#1db954', c3: '#ffffff', glyph: 'rings', label: isLive ? 'LIVE' : 'URL' }),
      description: `Custom stream added by user.`,
    };
    state.customTracks.unshift(track);
    saveState(state);
    e.target.reset();
    closeModal('url-modal');
    renderSidebar();
    playTrack(track, [track, ...queue]);
    navigate('local');
  });

  // File Import & Drag-and-Drop intentionally disabled (streaming-only app)

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $$('.modal-backdrop').forEach((m) => { m.hidden = true; });
      toggleFullscreen(false);
      closeMobileSidebar();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space') { e.preventDefault(); togglePlayPause(); }
    else if (e.key === 'ArrowRight') engine.seek(engine.getCurrentTime() + 5);
    else if (e.key === 'ArrowLeft') engine.seek(engine.getCurrentTime() - 5);
    else if (e.key === 'ArrowUp') { e.preventDefault(); applyVol((state.volume + 0.05) * 100); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); applyVol((state.volume - 0.05) * 100); }
    else if (e.key.toLowerCase() === 'n') playNext(false);
    else if (e.key.toLowerCase() === 'p') playPrev();
    else if (e.key.toLowerCase() === 'm') $('#mute-btn').click();
    else if (e.key.toLowerCase() === 's') toggleShuffle();
    else if (e.key.toLowerCase() === 'r') cycleRepeat();
    else if (e.key.toLowerCase() === 'l' && currentTrack) toggleLike(currentTrack.id);
    else if (e.key.toLowerCase() === 'f') toggleFullscreen();
    else if (e.key === '/') { e.preventDefault(); $('#search-input').focus(); }
    else if (e.key === '?') openModal('shortcuts-modal');
  });

  renderSidebar();
  renderMain();
  updatePlayerUI();
  renderDrawer();
  tickProgress();
  if (selectedLanguage !== 'All') {
    loadLanguageFeed(selectedLanguage);
  }
  loadForYou();
  askPreferences((taste) => {
    if (taste.langs[0]) {
      state.language = taste.langs[0];
      saveState(state);
      loadLanguageFeed(taste.langs[0]);
      loadForYou();
    }
  });
}

init();
