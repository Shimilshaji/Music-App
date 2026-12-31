/**
 * Unified Audio Engine for Sonaro.
 * Routes both built-in SynthEngine tracks AND HTMLAudioElement streams/files
 * through a shared 5-band BiquadFilter Equalizer -> Master Gain -> AnalyserNode.
 * Gracefully falls back to direct HTMLAudioElement output when a remote stream
 * lacks CORS headers so playback still works seamlessly.
 */

import { SynthEngine } from './synth-engine.js';
import { YouTubeController } from './youtube-engine.js';

export const EQ_BANDS = [
  { freq: 60, label: '60Hz', type: 'lowshelf' },
  { freq: 230, label: '230Hz', type: 'peaking' },
  { freq: 910, label: '910Hz', type: 'peaking' },
  { freq: 3600, label: '3.6k', type: 'peaking' },
  { freq: 14000, label: '14k', type: 'highshelf' },
];

export const EQ_PRESETS = {
  flat: [0, 0, 0, 0, 0],
  bass: [7, 4, 0, -1, 1],
  vocal: [-2, 1, 5, 4, 1],
  electronic: [6, 2, -1, 3, 6],
  warm: [3, 2, 0, -2, -4],
  night: [-2, 0, 2, -2, -5],
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.eqFilters = [];
    this.masterGain = null;
    this.analyser = null;
    this.synth = null;

    this.audioEl = new Audio();
    this.audioEl.preload = 'metadata';
    this.audioEl.crossOrigin = 'anonymous';
    this.mediaSource = null;
    this.mediaConnectedToGraph = false;
    this.usingFallbackEl = false;

    this.activeMode = 'synth'; // 'synth' | 'html' | 'youtube'
    this.yt = new YouTubeController('yt-player-mount');
    this.yt.onEnded = () => {
      if (this.activeMode === 'youtube' && typeof this.onEnded === 'function') this.onEnded();
    };
    this.yt.onError = (code) => {
      if (this.activeMode === 'youtube' && typeof this.onError === 'function') {
        this.onError(new Error(`YouTube player error (${code}) — video may disallow embedding.`));
      }
    };
    this.yt.onStateChange = (playing) => {
      if (this.activeMode === 'youtube' && typeof this.onStateChange === 'function') {
        this.onStateChange(playing);
      }
    };
    this.yt.onMeta = (meta) => {
      if (this.activeMode === 'youtube' && typeof this.onYouTubeMeta === 'function') {
        this.onYouTubeMeta(meta);
      }
    };
    this.currentTrack = null;
    this.volume = 0.8;
    this.muted = false;
    this.playbackRate = 1;
    this.eqGains = [0, 0, 0, 0, 0];
    this.onEnded = null;
    this.onError = null;
    this.onTimeUpdate = null;
    this.onStatus = null;

    this._bindHtmlEvents();
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // 5-band EQ chain
    this.eqFilters = EQ_BANDS.map((band, idx) => {
      const f = this.ctx.createBiquadFilter();
      f.type = band.type;
      f.frequency.value = band.freq;
      if (band.type === 'peaking') f.Q.value = 1.1;
      f.gain.value = this.eqGains[idx] || 0;
      return f;
    });

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.82;

    // Chain: eq[0] -> eq[1] -> ... -> masterGain -> analyser -> destination
    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }
    this.eqFilters[this.eqFilters.length - 1].connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    this.synth = new SynthEngine(this.ctx, this.eqFilters[0]);
    this.synth.onEnded = () => {
      if (typeof this.onEnded === 'function') this.onEnded();
    };
  }

  _connectMediaElementToGraph() {
    if (this.mediaConnectedToGraph || !this.ctx) return;
    try {
      this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
      this.mediaSource.connect(this.eqFilters[0]);
      this.mediaConnectedToGraph = true;
    } catch (_) {
      this.mediaConnectedToGraph = false;
    }
  }

  _bindHtmlEvents() {
    this.audioEl.addEventListener('ended', () => {
      if (this.activeMode === 'html' && typeof this.onEnded === 'function') {
        this.onEnded();
      }
    });
    this.audioEl.addEventListener('error', () => {
      if (this.activeMode !== 'html') return;
      // Retry without CORS once for remote streams that reject anonymous CORS
      if (this.audioEl.crossOrigin && this.currentTrack && !this.currentTrack._retriedNoCors && this.currentTrack.source !== 'local') {
        this.currentTrack._retriedNoCors = true;
        this.usingFallbackEl = true;
        this.audioEl.removeAttribute('crossorigin');
        this.audioEl.src = this.currentTrack.streamUrl;
        this.audioEl.load();
        this.audioEl.play().catch((err) => {
          if (typeof this.onError === 'function') this.onError(err);
        });
        if (typeof this.onStatus === 'function') {
          this.onStatus('Playing stream in compatibility mode (EQ disabled for this host).');
        }
        return;
      }
      if (typeof this.onError === 'function') {
        this.onError(new Error('Could not play this audio stream.'));
      }
    });
    this.audioEl.addEventListener('playing', () => {
      if (this.activeMode === 'html' && typeof this.onStatus === 'function') {
        this.onStatus('');
      }
    });
  }

  loadAndPlay(track) {
    this._ensureContext();
    this.currentTrack = track;

    // Stop previous source cleanly
    if (this.synth) this.synth.stop();
    this.audioEl.pause();
    if (track.source !== 'youtube' && this.yt) this.yt.stop();

    if (track.source === 'youtube') {
      this.activeMode = 'youtube';
      this.usingFallbackEl = true;
      this.yt.setVolume(this.muted ? 0 : this.volume);
      this.yt.setMuted(this.muted);
      return this.yt.loadAndPlay(track).catch((err) => {
        if (typeof this.onError === 'function') this.onError(err);
      });
    }

    if (track.source === 'synth') {
      this.activeMode = 'synth';
      this.usingFallbackEl = false;
      this.synth.setPlaybackRate(this.playbackRate);
      this.synth.load(track);
      this.synth.play();
      return Promise.resolve();
    }

    // HTMLAudioElement mode (online / radio / local file / custom URL)
    this.activeMode = 'html';
    this.usingFallbackEl = false;
    track._retriedNoCors = false;
    this.audioEl.crossOrigin = 'anonymous';
    this._connectMediaElementToGraph();
    this.audioEl.src = track.streamUrl || '';
    this.audioEl.playbackRate = track.isLive ? 1 : this.playbackRate;
    this.audioEl.volume = this.muted ? 0 : this.volume;
    return this.audioEl.play().catch((err) => {
      if (typeof this.onError === 'function') this.onError(err);
    });
  }

  play() {
    this._ensureContext();
    if (!this.currentTrack) return Promise.resolve();
    if (this.activeMode === 'youtube') {
      this.yt.play();
      return Promise.resolve();
    }
    if (this.activeMode === 'synth') {
      this.synth.play();
      return Promise.resolve();
    }
    return this.audioEl.play().catch((err) => {
      if (typeof this.onError === 'function') this.onError(err);
    });
  }

  pause() {
    if (this.activeMode === 'youtube') {
      this.yt.pause();
    } else if (this.activeMode === 'synth' && this.synth) {
      this.synth.pause();
    } else {
      this.audioEl.pause();
    }
  }

  isPlaying() {
    if (this.activeMode === 'youtube') return this.yt.isPlaying();
    if (this.activeMode === 'synth') return Boolean(this.synth?.isPlaying);
    return !this.audioEl.paused && !this.audioEl.ended;
  }

  getCurrentTime() {
    if (this.activeMode === 'youtube') return this.yt.getCurrentTime();
    if (this.activeMode === 'synth') return this.synth?.getCurrentTime() || 0;
    return this.audioEl.currentTime || 0;
  }

  getDuration() {
    if (this.activeMode === 'youtube') return this.yt.getDuration() || (this.currentTrack?.duration || 0);
    if (this.activeMode === 'synth') return this.currentTrack?.duration || 0;
    if (this.currentTrack?.isLive) return 0;
    const d = this.audioEl.duration;
    return Number.isFinite(d) && d > 0 ? d : (this.currentTrack?.duration || 0);
  }

  seek(seconds) {
    if (this.currentTrack?.isLive) return;
    if (this.activeMode === 'youtube') {
      this.yt.seek(seconds);
    } else if (this.activeMode === 'synth' && this.synth) {
      this.synth.seek(seconds);
    } else if (Number.isFinite(this.audioEl.duration)) {
      this.audioEl.currentTime = Math.max(0, Math.min(seconds, this.audioEl.duration));
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
    this.audioEl.volume = this.muted ? 0 : this.volume;
    if (this.yt) this.yt.setVolume(this.muted ? 0 : this.volume);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.setVolume(this.volume);
    if (this.yt) this.yt.setMuted(this.muted);
  }

  setPlaybackRate(rate) {
    this.playbackRate = rate;
    if (this.synth) this.synth.setPlaybackRate(rate);
    if (this.yt) this.yt.setPlaybackRate(rate);
    if (!this.currentTrack?.isLive) {
      this.audioEl.playbackRate = rate;
    }
  }

  setEqBand(index, gainDb) {
    this.eqGains[index] = gainDb;
    if (this.eqFilters[index]) {
      this.eqFilters[index].gain.setTargetAtTime(gainDb, this.ctx.currentTime, 0.02);
    }
  }

  setEqAll(gains) {
    gains.forEach((g, i) => this.setEqBand(i, g));
  }

  getAnalyser() {
    return this.analyser;
  }

  isFallbackAudio() {
    return this.activeMode === 'html' && this.usingFallbackEl;
  }
}
