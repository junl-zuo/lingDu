import type { AmbientSound } from '../types/reader';

/**
 * 100% offline procedural ambient white-noise synthesizer (Web Audio API)
 * for immersive reading focus: Rain / Wind / Stream.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private current: AmbientSound = 'off';

  setSound(kind: AmbientSound) {
    if (kind === this.current) return;
    this.stop();
    this.current = kind;
    if (kind === 'off') return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      // Pink-ish noise base
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0,
        b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (kind === 'rain') {
        filter.type = 'lowpass';
        filter.frequency.value = 1100;
      } else if (kind === 'wind') {
        filter.type = 'bandpass';
        filter.frequency.value = 380;
        filter.Q.value = 1.4;
      } else {
        // stream
        filter.type = 'bandpass';
        filter.frequency.value = 780;
        filter.Q.value = 0.7;
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 0.8);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.ctx = ctx;
      this.source = source;
      this.gain = gain;
    } catch {
      this.current = 'off';
    }
  }

  stop() {
    try {
      this.source?.stop();
      this.source?.disconnect();
      this.gain?.disconnect();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.source = null;
    this.gain = null;
    this.ctx = null;
    this.current = 'off';
  }
}

export const ambientAudio = new AmbientAudioEngine();
