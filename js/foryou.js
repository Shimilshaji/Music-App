/**
 * "For you" suggestions: asks for languages and categories on first launch,
 * then learns from what is played. Everything stays in this browser.
 */
import { searchYouTubeWithKey } from './youtube-engine.js';
import { parseSongTitle } from './lyrics.js';

const KEY = 'sonaro_taste_v1';
const CACHE_MS = 12 * 60 * 60 * 1000; // YouTube searches are limited per day
const LANGS = ['Malayalam', 'Tamil', 'Hindi', 'Telugu', 'Kannada', 'English'];
const MOODS = ['Movie songs', 'Melody', 'Romantic', 'Party', 'Sad', 'Devotional', 'Mappila', 'Lo-Fi'];

function load() {
  const empty = { done: false, langs: [], moods: [], plays: [], cache: null };
  try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (_) { return empty; }
}
function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) {}
}

export function recordPlay(track, language) {
  if (!track || !['youtube', 'online'].includes(track.source)) return;
  const data = load();
  const { extra } = parseSongTitle(track.title);
  data.plays = [{ id: track.id, lang: language, artist: track.artist, movie: extra }, ...data.plays].slice(0, 60);
  save(data);
}

const top = (values) => {
  const count = new Map();
  values.filter(Boolean).forEach((v) => count.set(v, (count.get(v) || 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};

// The searches that describe this listener right now.
export function tasteQueries(data = load()) {
  const recent = data.plays.slice(0, 30);
  const lang = top(recent.map((p) => p.lang).filter((l) => LANGS.includes(l))) || data.langs[0] || '';
  if (!lang) return { lang: '', queries: [] };
  const same = recent.filter((p) => p.lang === lang);
  const movie = same[0]?.movie || '';
  const artist = top(same.map((p) => p.artist));
  const mood = data.moods[new Date().getDate() % (data.moods.length || 1)] || 'hit';
  const queries = [`${lang} ${mood} songs`];
  if (movie) queries.unshift(`${movie} ${lang} songs`);
  else if (artist) queries.unshift(`${artist} ${lang} songs`);
  return { lang, queries };
}

export async function fetchForYou(apiKey) {
  const data = load();
  const { lang, queries } = tasteQueries(data);
  if (!apiKey || !queries.length) return [];
  const signature = queries.join('|');
  if (data.cache && data.cache.signature === signature && Date.now() - data.cache.at < CACHE_MS) {
    return data.cache.tracks;
  }
  const lists = await Promise.all(queries.map((q) => searchYouTubeWithKey(q, apiKey, 8, lang)));
  const heard = new Set(data.plays.map((p) => p.id));
  const tracks = [...new Map(lists.flat().filter((t) => !heard.has(t.id)).map((t) => [t.id, t])).values()].slice(0, 12);
  const latest = load();
  latest.cache = { signature, at: Date.now(), tracks };
  save(latest);
  return tracks;
}

// First-launch question screen.
export function askPreferences(onDone) {
  if (load().done) return;
  const wrap = document.createElement('div');
  wrap.className = 'taste-backdrop';
  const chips = (list, group) => list.map((v) => `<button type="button" class="chip" data-group="${group}" data-value="${v}" aria-pressed="false">${v}</button>`).join('');
  wrap.innerHTML = `
    <div class="taste-box" role="dialog" aria-modal="true" aria-labelledby="taste-title">
      <h2 id="taste-title">What do you like to hear?</h2>
      <p>Languages</p><div class="chip-row">${chips(LANGS, 'langs')}</div>
      <p>Categories</p><div class="chip-row">${chips(MOODS, 'moods')}</div>
      <div class="taste-actions">
        <button type="button" class="btn-link" data-skip>Skip</button>
        <button type="button" class="btn btn-accent" data-start>Start listening</button>
      </div>
    </div>`;
  const picked = { langs: [], moods: [] };
  wrap.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-group]');
    if (chip) {
      const { group, value } = chip.dataset;
      const on = !picked[group].includes(value);
      picked[group] = on ? [...picked[group], value] : picked[group].filter((v) => v !== value);
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', String(on));
      return;
    }
    const skip = e.target.closest('[data-skip]');
    if (!skip && !e.target.closest('[data-start]')) return;
    const data = load();
    data.done = true;
    if (!skip) Object.assign(data, picked);
    save(data);
    wrap.remove();
    onDone(data);
  });
  document.body.appendChild(wrap);
}
