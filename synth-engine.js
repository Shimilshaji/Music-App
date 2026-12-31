/**
 * Real-time polyphonic Web Audio synthesizer & step sequencer.
 * Renders warm, musical tracks through a shared output GainNode so the
 * unified 5-band Equalizer and AnalyserNode visualizer process them identically
 * to MP3s and audio streams.
 */

import { midiToFreq } from './synth-tracks.js';

export class SynthEngine {
  constructor(audioCtx, destinationNode) {
    this.ctx = audioCtx;
    this.out = audioCtx.createGain();
    this.out.gain.value = 0.85;

    // Warm master lowpass + soft reverb tail
    this.masterFilter = audioCtx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 2200;
    this.masterFilter.Q.value = 0.7;

    this.convolver = this._createReverb(2.4, 2.2);
    this.reverbGain = audioCtx.createGain();
    this.reverbGain.gain.value = 0.3;

    this.masterFilter.connect(this.out);
    this.masterFilter.connect(this.convolver);
    this.convolver.connect(this.reverbGain);
    this.reverbGain.connect(this.out);
    this.out.connect(destinationNode);

    this.noiseBuffer = this._createNoiseBuffer(2.0);
    this.crackleSource = null;
    this.crackleGain = null;

    this.track = null;
    this.isPlaying = false;
    this.position = 0; // seconds
    this.duration = 150;
    this.playbackRate = 1;
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.timerId = null;
    this.lastFrameTime = 0;
    this.onEnded = null;
  }

  _createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _createReverb(duration, decay) {
    const convolver = this.ctx.createConvolver();
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    convolver.buffer = impulse;
    return convolver;
  }

  load(track) {
    this.stop();
    this.track = track;
    this.duration = track.duration || 150;
    this.position = 0;
    this.stepIndex = 0;
    const cfg = track.synth;
    this.masterFilter.frequency.setTargetAtTime(cfg.filterCutoff || 2200, this.ctx.currentTime, 0.08);
    this.reverbGain.gain.setTargetAtTime(cfg.reverbMix ?? 0.3, this.ctx.currentTime, 0.08);
  }

  play() {
    if (!this.track || this.isPlaying) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.isPlaying = true;
    const stepDur = this._stepDuration();
    this.stepIndex = Math.floor(this.position / stepDur);
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.lastFrameTime = performance.now();
    this._startCrackle();
    this.timerId = setInterval(() => this._scheduler(), 35);
  }

  pause() {
    if (!this.isPlaying) return;
    this._advanceClock();
    this.isPlaying = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this._stopCrackle();
  }

  stop() {
    this.pause();
    this.position = 0;
    this.stepIndex = 0;
  }

  seek(seconds) {
    this.position = Math.max(0, Math.min(seconds, this.duration));
    if (this.track) {
      this.stepIndex = Math.floor(this.position / this._stepDuration());
      this.nextStepTime = this.ctx.currentTime + 0.03;
      this.lastFrameTime = performance.now();
    }
  }

  setPlaybackRate(rate) {
    this._advanceClock();
    this.playbackRate = Math.max(0.5, Math.min(2, rate || 1));
  }

  getCurrentTime() {
    if (this.isPlaying) this._advanceClock();
    return Math.min(this.position, this.duration);
  }

  _advanceClock() {
    const now = performance.now();
    if (!this.lastFrameTime) {
      this.lastFrameTime = now;
      return;
    }
    const dt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    this.position += dt * this.playbackRate;
    if (this.position >= this.duration) {
      this.position = this.duration;
      this.pause();
      if (typeof this.onEnded === 'function') this.onEnded();
    }
  }

  _stepDuration() {
    const bpm = (this.track?.bpm || 90) * this.playbackRate;
    return 60 / bpm / 2; // 8th-note steps
  }

  _startCrackle() {
    this._stopCrackle();
    const level = this.track?.synth?.crackle || 0;
    if (!level) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;

    const g = this.ctx.createGain();
    g.gain.value = level * 0.45;

    src.connect(hp);
    hp.connect(g);
    g.connect(this.out);
    src.start();
    this.crackleSource = src;
    this.crackleGain = g;
  }

  _stopCrackle() {
    if (this.crackleSource) {
      try { this.crackleSource.stop(); } catch (_) {}
      try { this.crackleSource.disconnect(); } catch (_) {}
      this.crackleSource = null;
      this.crackleGain = null;
    }
  }

  _scheduler() {
    if (!this.isPlaying || !this.track) return;
    this._advanceClock();
    if (!this.isPlaying) return;

    const lookahead = 0.14;
    const stepDur = this._stepDuration();
    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      const swingOffset = (this.stepIndex % 2 === 1) ? stepDur * (this.track.synth.swing || 0) : 0;
      this._triggerStep(this.stepIndex, this.nextStepTime + swingOffset, stepDur);
      this.nextStepTime += stepDur;
      this.stepIndex++;
    }
  }

  _triggerStep(step, t, stepDur) {
    const cfg = this.track.synth;
    const localStep = step % 8; // 8 eighth-notes per bar
    const bar = Math.floor(step / 8);
    const chordIdx = bar % cfg.chords.length;
    const chord = cfg.chords[chordIdx];
    const bassNote = cfg.bass[chordIdx];

    // Evolution across sections so tracks breathe naturally
    const phrase = Math.floor(bar / 4) % 4;

    // Pad swell on bar downbeat
    if (localStep === 0) {
      this._playPad(chord, t, stepDur * 8.2, cfg.padVoice);
      this._playChordStab(chord, t, stepDur * 5.2, cfg.voice, 0.085);
    }
    if (localStep === 4 && (cfg.drumStyle === 'lofi' || cfg.drumStyle === 'jazz' || cfg.drumStyle === 'house')) {
      this._playChordStab(chord, t, stepDur * 3.0, cfg.voice, 0.05);
    }

    // Bass groove
    if (localStep === 0 || (localStep === 3 && cfg.drumStyle !== 'none') || (localStep === 6 && cfg.drumStyle === 'synthwave')) {
      const octave = (localStep === 6) ? 12 : 0;
      this._playBass(bassNote + octave, t, stepDur * (cfg.drumStyle === 'synthwave' ? 1.0 : 2.6));
    }

    // Melody / Arpeggio
    const melodyIdx = step % cfg.melody.length;
    const melNote = cfg.melody[melodyIdx];
    if (melNote !== null && (phrase >= 1 || localStep % 2 === 0)) {
      const lift = (phrase === 3) ? 12 : 0;
      this._playLead(melNote + lift, t, stepDur * 1.9, cfg.leadVoice);
    }

    // Drums
    this._playDrums(cfg.drumStyle, localStep, t, stepDur, phrase);
  }

  _playPad(chord, t, dur, padVoice) {
    chord.slice(0, 4).forEach((m, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = padVoice === 'analogPad' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      osc.detune.setValueAtTime((i % 2 === 0 ? -7 : 7), t);

      const amp = padVoice === 'choirPad' ? 0.036 : 0.024;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + Math.min(0.6, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      gain.connect(this.masterFilter);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
  }

  _playChordStab(chord, t, dur, voice, peak) {
    chord.forEach((m, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = voice === 'rhodes' ? 'sine' : voice === 'pluck' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(m), t + i * 0.012);

      const amp = peak / chord.length;
      g.gain.setValueAtTime(0.0001, t + i * 0.012);
      g.gain.linearRampToValueAtTime(amp, t + i * 0.012 + (voice === 'rhodes' ? 0.02 : 0.012));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(this.masterFilter);
      osc.start(t + i * 0.012);
      osc.stop(t + dur + 0.04);
    });
  }

  _playBass(midi, t, dur) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = this.track?.synth?.drumStyle === 'synthwave' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), t);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _playLead(midi, t, dur, leadVoice) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (leadVoice === 'sawLead') osc.type = 'sawtooth';
    else if (leadVoice === 'marimba' || leadVoice === 'vibe') osc.type = 'triangle';
    else osc.type = 'sine';

    osc.frequency.setValueAtTime(midiToFreq(midi), t);
    const amp = leadVoice === 'chime' ? 0.055 : leadVoice === 'sawLead' ? 0.045 : 0.075;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(this.masterFilter);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playDrums(style, localStep, t, stepDur, phrase) {
    if (style === 'none') return;
    const isIntro = phrase === 0 && style === 'lofi';

    if (style === 'house') {
      if (localStep % 2 === 0) this._kick(t, 0.36);
      if (localStep === 2 || localStep === 6) this._snare(t, 0.14);
      if (localStep % 2 === 1) this._hat(t, 0.06, 0.08);
      return;
    }

    if (style === 'synthwave') {
      if (localStep === 0 || localStep === 4) this._kick(t, 0.34);
      if (localStep === 2 || localStep === 6) this._snare(t, 0.16);
      this._hat(t, 0.035, 0.045);
      return;
    }

    if (style === 'soft') {
      if (localStep === 0 || localStep === 5) this._kick(t, 0.18);
      this._hat(t, 0.025, 0.04);
      return;
    }

    // Lo-fi / Jazz hop
    if (localStep === 0 || localStep === 5) this._kick(t, isIntro ? 0.16 : 0.28);
    if (!isIntro && (localStep === 2 || localStep === 6)) this._snare(t, 0.11);
    if (localStep % 2 === 1 || style === 'jazz') this._hat(t, 0.032, 0.045);
  }

  _kick(t, amp) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    g.connect(this.out);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  _snare(t, amp) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.out);
    src.start(t);
    src.stop(t + 0.16);
  }

  _hat(t, amp, dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}
