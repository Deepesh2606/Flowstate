/* Web Audio API Procedural Focus Sound Engine: Brown/Pink/White Noise & Stereo Binaural Beats */

export const BINAURAL_PRESETS = [
  { id: 'gamma-40', label: '40 Hz Gamma', subtitle: 'Peak Focus & Memory', baseHz: 220, beatHz: 40 },
  { id: 'beta-14', label: '14 Hz Beta', subtitle: 'Alert Problem Solving', baseHz: 200, beatHz: 14 },
  { id: 'alpha-10', label: '10 Hz Alpha', subtitle: 'Calm Flow & Reading', baseHz: 180, beatHz: 10 },
  { id: 'theta-6', label: '6 Hz Theta', subtitle: 'Deep Creative Synthesis', baseHz: 160, beatHz: 6 },
];

export const NOISE_CHANNELS = [
  { id: 'brown', label: 'Brown Noise', subtitle: 'Deep low-rumble focus shield', defaultVol: 0.45 },
  { id: 'pink', label: 'Pink Noise', subtitle: 'Balanced warm acoustic blanket', defaultVol: 0.35 },
  { id: 'white', label: 'Soft White', subtitle: 'Smooth filtered static mask', defaultVol: 0.25 },
];

class FocusAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseNodes = {};
    this.binauralNodes = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  createNoiseBuffer(type) {
    const ctx = this.ensureContext();
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4; // 4-second seamless loop
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      if (type === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          output[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = output[i];
          output[i] *= 2.8;
        }
      } else if (type === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
          b6 = white * 0.115926;
        }
      } else {
        for (let i = 0; i < length; i++) {
          output[i] = (Math.random() * 2 - 1) * 0.22;
        }
      }
      // Subtle crossfade at edges so loop is click-free
      const fadeSamples = Math.min(2048, Math.floor(length * 0.02));
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        output[i] = output[i] * t + output[length - fadeSamples + i] * (1 - t);
      }
    }
    return buffer;
  }

  syncNoise(type, playing, volume) {
    const safeVol = Math.max(0, Math.min(1, volume || 0));
    const existing = this.noiseNodes[type];

    if (playing && safeVol > 0) {
      const ctx = this.ensureContext();
      if (!existing) {
        const source = ctx.createBufferSource();
        source.buffer = this.createNoiseBuffer(type);
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = type === 'brown' ? 520 : type === 'pink' ? 2400 : 6500;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.setTargetAtTime(safeVol * 0.5, ctx.currentTime, 0.12);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        source.start();

        this.noiseNodes[type] = { source, filter, gain };
      } else {
        existing.gain.gain.setTargetAtTime(safeVol * 0.5, ctx.currentTime, 0.12);
      }
    } else if (existing) {
      try {
        const ctx = this.ctx;
        existing.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
        setTimeout(() => {
          try {
            existing.source.stop();
            existing.source.disconnect();
            existing.filter.disconnect();
            existing.gain.disconnect();
          } catch {}
        }, 180);
      } catch {}
      delete this.noiseNodes[type];
    }
  }

  syncBinaural({ playing, presetId, volume }) {
    const preset = BINAURAL_PRESETS.find((p) => p.id === presetId) || BINAURAL_PRESETS[0];
    const safeVol = Math.max(0, Math.min(1, volume || 0));

    if (playing && safeVol > 0) {
      const ctx = this.ensureContext();
      if (!this.binauralNodes) {
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        const merger = ctx.createChannelMerger(2);
        const gain = ctx.createGain();

        oscL.type = 'sine';
        oscR.type = 'sine';
        oscL.frequency.value = preset.baseHz;
        oscR.frequency.value = preset.baseHz + preset.beatHz;

        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.setTargetAtTime(safeVol * 0.18, ctx.currentTime, 0.15);

        oscL.connect(merger, 0, 0);
        oscR.connect(merger, 0, 1);
        merger.connect(gain);
        gain.connect(this.masterGain);

        oscL.start();
        oscR.start();

        this.binauralNodes = { oscL, oscR, merger, gain, presetId: preset.id };
      } else {
        this.binauralNodes.oscL.frequency.setTargetAtTime(preset.baseHz, ctx.currentTime, 0.08);
        this.binauralNodes.oscR.frequency.setTargetAtTime(preset.baseHz + preset.beatHz, ctx.currentTime, 0.08);
        this.binauralNodes.gain.gain.setTargetAtTime(safeVol * 0.18, ctx.currentTime, 0.12);
        this.binauralNodes.presetId = preset.id;
      }
    } else if (this.binauralNodes) {
      const nodes = this.binauralNodes;
      this.binauralNodes = null;
      try {
        const ctx = this.ctx;
        nodes.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
        setTimeout(() => {
          try {
            nodes.oscL.stop();
            nodes.oscR.stop();
            nodes.oscL.disconnect();
            nodes.oscR.disconnect();
            nodes.merger.disconnect();
            nodes.gain.disconnect();
          } catch {}
        }, 180);
      } catch {}
    }
  }

  setMasterMultiplier(multiplier) {
    if (!this.ctx || !this.masterGain) return;
    const clamped = Math.max(0, Math.min(1, multiplier));
    this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.25);
  }

  dispose() {
    Object.keys(this.noiseNodes).forEach((type) => this.syncNoise(type, false, 0));
    this.syncBinaural({ playing: false, presetId: 'gamma-40', volume: 0 });
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export const focusAudioEngine = new FocusAudioEngine();
