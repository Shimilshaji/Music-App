/**
 * High-DPI Canvas audio visualizer supporting:
 *  - 'bars'      (smooth mirrored spectrum bars)
 *  - 'orb'       (radial reactive circle)
 *  - 'wave'      (oscilloscope waveform)
 *  - 'particles' (ambient glowing aura rings)
 * Drives both the compact Right Panel canvas AND the Fullscreen Overlay canvas.
 */

export class Visualizer {
  constructor(audioEngine) {
    this.engine = audioEngine;
    this.drawerCanvas = null;
    this.fsCanvas = null;
    this.fsArtWrap = null;
    this.mode = 'bars';
    this.rafId = null;
    this.phase = 0;
    this.freqData = new Uint8Array(128);
    this.timeData = new Uint8Array(128);
  }

  attachDrawer(canvas) {
    this.drawerCanvas = canvas;
  }

  attachFullscreen(canvas, artWrap) {
    this.fsCanvas = canvas;
    this.fsArtWrap = artWrap;
  }

  setMode(mode) {
    this.mode = mode;
  }

  start() {
    if (this.rafId) return;
    const loop = () => {
      this.rafId = requestAnimationFrame(loop);
      this._render();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _getAccentColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      accent: cs.getPropertyValue('--accent').trim() || '#1db954',
      accent2: cs.getPropertyValue('--accent-2').trim() || '#19e68c',
    };
  }

  _syncSize(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(rect.width * dpr);
    const h = Math.floor(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: rect.width, height: rect.height };
  }

  _sampleAudio() {
    const analyser = this.engine.getAnalyser();
    const playing = this.engine.isPlaying();
    if (analyser && playing && !this.engine.isFallbackAudio()) {
      analyser.getByteFrequencyData(this.freqData);
      analyser.getByteTimeDomainData(this.timeData);
      return true;
    }
    // Gentle idle or compatibility-mode animation
    this.phase += playing ? 0.08 : 0.025;
    for (let i = 0; i < this.freqData.length; i++) {
      const wave = Math.sin(this.phase + i * 0.22) * 0.5 + 0.5;
      this.freqData[i] = playing ? Math.floor(38 + wave * 95 * Math.exp(-i * 0.02)) : Math.floor(8 + wave * 16);
      this.timeData[i] = 128 + Math.floor(Math.sin(this.phase * 1.4 + i * 0.16) * (playing ? 22 : 4));
    }
    return false;
  }

  _render() {
    this._sampleAudio();
    const colors = this._getAccentColors();

    // Bass energy pulse for fullscreen artwork
    let bass = 0;
    for (let i = 0; i < 10; i++) bass += this.freqData[i];
    bass = bass / (10 * 255);

    if (this.drawerCanvas) {
      const s = this._syncSize(this.drawerCanvas);
      if (s) this._drawBars(s.ctx, s.width, s.height, colors, 28, true);
    }

    if (this.fsCanvas && !this.fsCanvas.closest('[hidden]')) {
      const s = this._syncSize(this.fsCanvas);
      if (s) {
        if (this.mode === 'orb') this._drawOrb(s.ctx, s.width, s.height, colors);
        else if (this.mode === 'wave') this._drawWave(s.ctx, s.width, s.height, colors);
        else if (this.mode === 'particles') this._drawAura(s.ctx, s.width, s.height, colors, bass);
        else this._drawBars(s.ctx, s.width, s.height, colors, 64, false);
      }
      if (this.fsArtWrap) {
        const scale = 1 + bass * 0.06;
        this.fsArtWrap.style.transform = `scale(${scale.toFixed(3)})`;
      }
    }
  }

  _drawBars(ctx, w, h, colors, count, compact) {
    ctx.clearRect(0, 0, w, h);
    const padX = compact ? 10 : 32;
    const usableW = w - padX * 2;
    const step = usableW / count;
    const barW = Math.max(2, step * 0.58);
    const grad = ctx.createLinearGradient(0, h, 0, compact ? 10 : h * 0.2);
    grad.addColorStop(0, colors.accent);
    grad.addColorStop(1, colors.accent2);
    ctx.fillStyle = grad;

    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * (this.freqData.length * 0.78));
      const v = this.freqData[idx] / 255;
      const barH = Math.max(compact ? 3 : 6, v * (compact ? h - 18 : h * 0.58));
      const x = padX + i * step + (step - barW) / 2;
      const y = compact ? h - barH - 6 : h - barH - 12;
      ctx.globalAlpha = compact ? 0.92 : 0.65;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, Math.min(4, barW / 2));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawWave(ctx, w, h, colors) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, colors.accent);
    grad.addColorStop(1, colors.accent2);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    const len = this.timeData.length;
    for (let i = 0; i < len; i++) {
      const x = (i / (len - 1)) * w;
      const v = (this.timeData[i] - 128) / 128;
      const y = h / 2 + v * (h * 0.36);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  _drawOrb(ctx, w, h, colors) {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const baseR = Math.min(w, h) * 0.22;
    const count = 72;
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const idx = Math.floor((i / count) * 90);
      const v = this.freqData[idx] / 255;
      const len = 10 + v * Math.min(w, h) * 0.16;
      const x1 = cx + Math.cos(angle) * baseR;
      const y1 = cy + Math.sin(angle) * baseR;
      const x2 = cx + Math.cos(angle) * (baseR + len);
      const y2 = cy + Math.sin(angle) * (baseR + len);
      ctx.globalAlpha = 0.35 + v * 0.65;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  _drawAura(ctx, w, h, colors, bass) {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.max(w, h) * 0.45;
    for (let r = 0; r < 4; r++) {
      const radius = maxR * (0.28 + r * 0.18 + bass * 0.14);
      const g = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius);
      g.addColorStop(0, r % 2 === 0 ? `${colors.accent}44` : `${colors.accent2}33`);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
