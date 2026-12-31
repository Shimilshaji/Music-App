/**
 * Free online music & live radio discovery (zero API keys required).
 * - Audius public API: full-length indie/electronic/lo-fi streaming tracks
 * - Radio Browser API: open global directory of live internet radio stations
 */

import { makeCoverSvg } from './synth-tracks.js';

const AUDIUS_HOST_FALLBACKS = [
  'https://api.audius.co/v1',
  'https://discoveryprovider.audius.co/v1',
];

const APP_NAME = 'SonaroFreeMusicPlayer';

async function fetchJsonWithTimeout(url, timeoutMs = 8000, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function mapAudiusTrack(item, apiBase) {
  const art = item.artwork?.['480x480'] || item.artwork?.['150x150'] || makeCoverSvg({
    c1: '#0f172a',
    c2: '#1db954',
    c3: '#bbf7d0',
    glyph: 'wave',
    label: (item.genre || 'STREAM').toUpperCase(),
  });
  return {
    id: `audius-${item.id}`,
    source: 'online',
    title: item.title || 'Untitled Track',
    artist: item.user?.name || item.user?.handle || 'Independent Artist',
    album: item.genre || 'Audius Free Stream',
    genre: item.genre || 'Online',
    mood: item.mood || 'Stream',
    duration: Number(item.duration) || 0,
    streamUrl: `${apiBase}/tracks/${encodeURIComponent(item.id)}/stream?app_name=${APP_NAME}`,
    cover: art,
    description: item.description || `Streamed free from Audius · ${item.play_count ? item.play_count.toLocaleString() + ' plays' : 'Independent release'}.`,
    isLive: false,
  };
}

export async function fetchTrendingOnlineTracks(genre = '', limit = 16) {
  for (const base of AUDIUS_HOST_FALLBACKS) {
    try {
      const params = new URLSearchParams({
        app_name: APP_NAME,
        limit: String(limit),
      });
      if (genre && genre !== 'All') params.set('genre', genre);
      const data = await fetchJsonWithTimeout(`${base}/tracks/trending?${params.toString()}`);
      const list = Array.isArray(data?.data) ? data.data : [];
      if (list.length) {
        return list.map((item) => mapAudiusTrack(item, base));
      }
    } catch (_) {
      // Try next host
    }
  }
  throw new Error('Could not reach free online music catalog right now.');
}

export async function searchOnlineTracks(query, limit = 20) {
  const q = (query || '').trim();
  if (!q) return fetchTrendingOnlineTracks('', limit);

  for (const base of AUDIUS_HOST_FALLBACKS) {
    try {
      const params = new URLSearchParams({
        query: q,
        app_name: APP_NAME,
        limit: String(limit),
      });
      const data = await fetchJsonWithTimeout(`${base}/tracks/search?${params.toString()}`);
      const list = Array.isArray(data?.data) ? data.data : [];
      return list.map((item) => mapAudiusTrack(item, base));
    } catch (_) {
      // Try next host
    }
  }
  throw new Error('Online search is temporarily unavailable.');
}

export async function fetchLanguageFullTracks(language, mood = '', limit = 12) {
  const lang = (language || 'Malayalam').trim();
  const q = mood && mood !== 'All' ? `${lang} ${mood}` : `${lang}`;
  try {
    const res = await searchOnlineTracks(q, limit);
    if (res.length) return res;
  } catch (_) {}
  // Fallback to general trending full-length tracks if specific language query is sparse
  return fetchTrendingOnlineTracks('', limit);
}

export async function searchLiveRadioStations(query = '', tag = '', limit = 18) {
  const params = new URLSearchParams({
    limit: String(limit),
    order: 'votes',
    reverse: 'true',
    hidebroken: 'true',
  });
  if (query.trim()) params.set('name', query.trim());
  if (tag && tag !== 'All') params.set('tag', tag.toLowerCase());

  const url = `https://de1.api.radio-browser.info/json/stations/search?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url, 8000);
  if (!Array.isArray(data)) return [];

  return data
    .filter((s) => s.url_resolved && /^https?:\/\//i.test(s.url_resolved))
    .map((s) => ({
      id: `radio-${s.stationuuid}`,
      source: 'radio',
      title: s.name?.trim() || 'Live Station',
      artist: [s.country, s.bitrate ? `${s.bitrate} kbps` : ''].filter(Boolean).join(' · ') || 'Live Radio',
      album: 'Live Radio',
      genre: (s.tags || 'Radio').split(',')[0]?.trim() || 'Radio',
      mood: 'Live',
      duration: 0,
      isLive: true,
      streamUrl: s.url_resolved,
      cover: s.favicon && /^https:\/\//i.test(s.favicon)
        ? s.favicon
        : makeCoverSvg({ c1: '#18181b', c2: '#b91c1c', c3: '#fca5a5', glyph: 'rings', label: 'RADIO' }),
      description: `Live internet radio stream${s.language ? ` · ${s.language}` : ''}${s.country ? ` · ${s.country}` : ''}.`,
    }));
}
