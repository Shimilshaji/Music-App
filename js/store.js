/**
 * Persistent client-side store (localStorage) for likes, custom playlists,
 * saved stream URLs, theme, volume, equalizer, and playback preferences.
 */

import { DEFAULT_YT_KEY } from './config.js';

const STORAGE_KEY = 'sonora_player_state_v1';

const DEFAULT_STATE = {
  likedIds: [], // a new install starts with no liked songs
  playlists: [
    {
      id: 'pl-late-night',
      name: 'Late Night Focus',
      description: 'Warm lo-fi, jazz hop, and deep ambient picks.',
      trackIds: ['synth-midnight-rain', 'synth-kyoto-espresso', 'synth-solar-drift', 'synth-cloud-cathedral'],
    },
    {
      id: 'pl-night-drive',
      name: 'Midnight Drive',
      description: 'Synthwave, chillout, and nocturnal electronic energy.',
      trackIds: ['synth-neon-overdrive', 'synth-velvet-horizon', 'synth-starlight-transit'],
    },
  ],
  customTracks: [], // persisted user-added stream URLs (not local File blob URLs)
  youtubeTracks: [], // persisted user-added YouTube videos / playlists
  ytApiKey: DEFAULT_YT_KEY, // optional user-provided YouTube Data API v3 key for direct search
  recentIds: ['synth-midnight-rain'],
  theme: 'spotify',
  language: 'Malayalam',
  volume: 0.8,
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
  playbackRate: 1,
  eqPreset: 'flat',
  eqGains: [0, 0, 0, 0, 0],
};

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      likedIds: Array.isArray(parsed.likedIds) && parsed.likedIds.join() !== 'synth-midnight-rain,synth-kyoto-espresso'
        ? parsed.likedIds
        : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : DEFAULT_STATE.playlists,
      customTracks: Array.isArray(parsed.customTracks) ? parsed.customTracks : [],
      youtubeTracks: Array.isArray(parsed.youtubeTracks) ? parsed.youtubeTracks : [],
      ytApiKey: parsed.ytApiKey || DEFAULT_YT_KEY,
      recentIds: Array.isArray(parsed.recentIds) ? parsed.recentIds : [],
      recentTracks: Array.isArray(parsed.recentTracks) ? parsed.recentTracks : [],
      eqGains: Array.isArray(parsed.eqGains) && parsed.eqGains.length === 5 ? parsed.eqGains : [0, 0, 0, 0, 0],
    };
  } catch (_) {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(state) {
  try {
    const toSave = {
      likedIds: state.likedIds,
      playlists: state.playlists,
      customTracks: state.customTracks,
      youtubeTracks: state.youtubeTracks,
      // Don't copy the shared key into storage, so a replaced key takes effect.
      ytApiKey: state.ytApiKey === DEFAULT_YT_KEY ? '' : state.ytApiKey,
      recentIds: state.recentIds.slice(0, 20),
      recentTracks: (state.recentTracks || []).slice(0, 20),
      theme: state.theme,
      language: state.language,
      volume: state.volume,
      shuffle: state.shuffle,
      repeat: state.repeat,
      playbackRate: state.playbackRate,
      eqPreset: state.eqPreset,
      eqGains: state.eqGains,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch (_) {
    // Ignore storage quota errors
  }
}
