/**
 * Official YouTube IFrame Player API integration for Sonaro.
 * - Parses youtube.com, youtu.be, music.youtube.com video & playlist URLs
 * - Fetches title/channel/thumbnail via YouTube's public oEmbed endpoint (no key needed)
 * - Optional YouTube Data API v3 search if the user supplies their own API key
 * - Keeps the official YouTube embed visible inside the Now Playing panel (ToS compliant)
 */

let apiLoadPromise = null;

export function parseYouTubeUrl(raw) {
  const input = String(raw || '').trim();
  if (!input) return null;

  // Allow bare 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) {
    return { videoId: input, playlistId: null };
  }

  try {
    const u = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return { videoId: id, playlistId: u.searchParams.get('list') };
      }
    }
    if (host === 'youtube.com') {
      const v = u.searchParams.get('v');
      const list = u.searchParams.get('list');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
        return { videoId: v, playlistId: list };
      }
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return { videoId: parts[1].slice(0, 11), playlistId: list };
      }
      if (parts[0] === 'playlist' && list) {
        return { videoId: null, playlistId: list };
      }
    }
  } catch (_) {}
  return null;
}

export function getYouTubeThumb(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : '';
}

export async function fetchYouTubeMeta(videoId) {
  if (!videoId) return { title: 'YouTube Track', artist: 'YouTube' };
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('oembed failed');
    const data = await res.json();
    return {
      title: data.title || 'YouTube Track',
      artist: data.author_name || 'YouTube',
      cover: data.thumbnail_url || getYouTubeThumb(videoId),
    };
  } catch (_) {
    return {
      title: 'YouTube Track',
      artist: 'YouTube',
      cover: getYouTubeThumb(videoId),
    };
  }
}

// Each language: YouTube relevance code, and what gives it away in a title or channel name.
const LANGUAGE_HINTS = {
  Malayalam: { code: 'ml', mark: /malayalam|[\u0D00-\u0D7F]/i },
  Tamil: { code: 'ta', mark: /tamil|[\u0B80-\u0BFF]/i },
  Hindi: { code: 'hi', mark: /hindi|bollywood|[\u0900-\u097F]/i },
  Telugu: { code: 'te', mark: /telugu|[\u0C00-\u0C7F]/i },
  Kannada: { code: 'kn', mark: /kannada|[\u0C80-\u0CFF]/i },
  English: { code: 'en', mark: /english/i },
};

// Drop results that name, or are written in, a different language from the selected one.
export function matchesLanguage(text, language) {
  const own = LANGUAGE_HINTS[language];
  if (!own || own.mark.test(text)) return true;
  return !Object.values(LANGUAGE_HINTS).some((other) => other !== own && other.mark.test(text));
}

export async function searchYouTubeWithKey(query, apiKey, maxResults = 12, language = 'All') {
  const key = String(apiKey || '').trim();
  const q = String(query || '').trim();
  if (!key) throw new Error('Add a YouTube Data API v3 key to search directly.');
  if (!q) return [];
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10', // Music
    maxResults: String(maxResults),
    q,
    key,
  });
  const hint = LANGUAGE_HINTS[language];
  if (hint) {
    if (!q.toLowerCase().includes(language.toLowerCase())) params.set('q', `${q} ${language} songs`);
    params.set('relevanceLanguage', hint.code);
    // Ask for extra results, since some are filtered out below (same quota cost).
    params.set('maxResults', String(Math.min(maxResults * 2, 50)));
  }
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message || `YouTube API error (${res.status})`);
  }
  const data = await res.json();
  const items = (data.items || []).filter((item) =>
    matchesLanguage(`${item.snippet?.title} ${item.snippet?.channelTitle}`, language));
  return items.slice(0, maxResults).map((item) => {
    const vid = item.id?.videoId;
    return {
      id: `yt-${vid}`,
      source: 'youtube',
      videoId: vid,
      title: item.snippet?.title || 'YouTube Music',
      artist: item.snippet?.channelTitle || 'YouTube',
      album: 'YouTube',
      genre: 'YouTube',
      mood: 'Video',
      duration: 0,
      isLive: false,
      cover: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || getYouTubeThumb(vid),
      description: 'Playing via the official YouTube embedded player.',
    };
  });
}

export async function fetchYouTubeLanguageSongs(language, mood = '', apiKey = '', maxResults = 12) {
  const lang = String(language || 'Malayalam').trim();
  const qParts = [lang === 'All' ? 'top' : lang];
  if (mood && mood !== 'All') qParts.push(mood);
  qParts.push('trending songs');
  return searchYouTubeWithKey(qParts.join(' '), apiKey, maxResults, lang);
}

export function loadYouTubeIframeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      apiLoadPromise = null;
      reject(new Error('Could not load YouTube IFrame Player API.'));
    };
    document.head.appendChild(tag);
  });
  return apiLoadPromise;
}

export class YouTubeController {
  constructor(mountElId) {
    this.mountElId = mountElId;
    this.player = null;
    this.ready = false;
    this.pendingVideoId = null;
    this.pendingPlaylistId = null;
    this.isPlayingState = false;
    this.onEnded = null;
    this.onStateChange = null;
    this.onMeta = null;
    this.onError = null;
    this.volume = 80;
    this.muted = false;
  }

  async _ensurePlayer() {
    if (this.player && this.ready) return this.player;
    const YT = await loadYouTubeIframeApi();
    if (this.player) return this.player;

    return new Promise((resolve) => {
      this.player = new YT.Player(this.mountElId, {
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            this.ready = true;
            this.player.setVolume(this.volume);
            if (this.muted) this.player.mute();
            else this.player.unMute();
            if (this.pendingVideoId) {
              this.player.loadVideoById(this.pendingVideoId);
              this.pendingVideoId = null;
            } else if (this.pendingPlaylistId) {
              this.player.loadPlaylist({ list: this.pendingPlaylistId, listType: 'playlist' });
              this.pendingPlaylistId = null;
            }
            resolve(this.player);
          },
          onStateChange: (e) => {
            const state = e.data;
            this.isPlayingState = state === YT.PlayerState.PLAYING;
            if ((state === YT.PlayerState.PLAYING || state === YT.PlayerState.CUED || state === YT.PlayerState.BUFFERING) && typeof this.onMeta === 'function') {
              const data = this.player.getVideoData?.();
              const isLive = Boolean(data?.isLive);
              if (data?.title) this.onMeta({ title: data.title, artist: data.author || 'YouTube', isLive });
            }
            if (state === YT.PlayerState.ENDED && typeof this.onEnded === 'function') {
              this.onEnded();
            }
            if (typeof this.onStateChange === 'function') this.onStateChange(this.isPlayingState);
          },
          onError: (e) => {
            this.isPlayingState = false;
            if (typeof this.onError === 'function') {
              this.onError(e?.data);
            }
          },
        },
      });
    });
  }

  async loadAndPlay(track) {
    this.isPlayingState = false;
    const player = await this._ensurePlayer();
    if (!this.ready) {
      this.pendingVideoId = track.videoId || null;
      this.pendingPlaylistId = track.playlistId || null;
      return;
    }
    if (track.videoId) {
      player.loadVideoById(track.videoId);
    } else if (track.playlistId) {
      player.loadPlaylist({ list: track.playlistId, listType: 'playlist' });
    }
  }

  play() {
    if (this.player && this.ready) this.player.playVideo();
  }

  pause() {
    if (this.player && this.ready) this.player.pauseVideo();
    this.isPlayingState = false;
  }

  stop() {
    if (this.player && this.ready) this.player.stopVideo();
    this.isPlayingState = false;
  }

  seek(sec) {
    if (this.player && this.ready) this.player.seekTo(sec, true);
  }

  getCurrentTime() {
    if (this.player && this.ready && typeof this.player.getCurrentTime === 'function') {
      return this.player.getCurrentTime() || 0;
    }
    return 0;
  }

  getDuration() {
    if (this.player && this.ready && typeof this.player.getDuration === 'function') {
      const d = this.player.getDuration() || 0;
      const isLive = Boolean(this.player.getVideoData?.()?.isLive);
      // YouTube returns huge epoch-like numbers (> 24h) for live streams
      if (isLive || d > 86400) return 0;
      return d;
    }
    return 0;
  }

  setVolume(val01) {
    this.volume = Math.round(Math.max(0, Math.min(1, val01)) * 100);
    if (this.player && this.ready) this.player.setVolume(this.volume);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.player && this.ready) {
      if (this.muted) this.player.mute();
      else this.player.unMute();
    }
  }

  setPlaybackRate(rate) {
    if (this.player && this.ready && typeof this.player.setPlaybackRate === 'function') {
      this.player.setPlaybackRate(rate);
    }
  }

  isPlaying() {
    return this.isPlayingState;
  }
}
