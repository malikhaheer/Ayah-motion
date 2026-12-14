import { AmbientScaleId } from '../types/reflection';

const SCALE_FREQS: Record<AmbientScaleId, number[]> = {
  'warm-fifth': [73.42, 110.0, 146.83, 220.0], // D2, A2, D3, A3
  'hijaz-dusk': [73.42, 110.0, 155.56, 185.0], // D2, A2, Eb3, F#3 soft drone
  'nahawand-stillness': [73.42, 110.0, 130.81, 174.61], // D2, A2, C3, F3
};

/**
 * Pure Web Audio API meditative harmonic drone generator.
 * Produces a warm, breathable modal pad without external audio assets,
 * and supports routing into a MediaStreamAudioDestinationNode for export.
 */
export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscs: OscillatorNode[] = [];
  private lfo: OscillatorNode | null = null;
  private running = false;

  public start(
    captureStream = false,
    scale: AmbientScaleId = 'warm-fifth',
    targetGain = 0.16
  ): MediaStream | null {
    if (this.running) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, targetGain),
      this.ctx.currentTime + 2.2
    );

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, this.ctx.currentTime);
    lowpass.Q.setValueAtTime(0.7, this.ctx.currentTime);

    lowpass.connect(masterGain);
    let capturedStream: MediaStream | null = null;
    if (captureStream) {
      const dest = this.ctx.createMediaStreamDestination();
      masterGain.connect(dest);
      capturedStream = dest.stream;
    } else {
      masterGain.connect(this.ctx.destination);
    }

    const freqs = SCALE_FREQS[scale] ?? SCALE_FREQS['warm-fifth'];
    const types: OscillatorType[] = ['sine', 'sine', 'triangle', 'sine'];
    const gains = [0.42, 0.3, 0.14, 0.12];

    const oscs: OscillatorNode[] = [];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = types[idx];
      osc.frequency.setValueAtTime(f, this.ctx.currentTime);
      osc.detune.setValueAtTime((idx - 1.5) * 3.5, this.ctx.currentTime);
      g.gain.setValueAtTime(gains[idx], this.ctx.currentTime);
      osc.connect(g);
      g.connect(lowpass);
      osc.start();
      oscs.push(osc);
    });

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.11, this.ctx.currentTime);
    lfoGain.gain.setValueAtTime(170, this.ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);
    lfo.start();

    this.masterGain = masterGain;
    this.oscs = oscs;
    this.lfo = lfo;
    this.running = true;
    return capturedStream;
  }

  public stop(): void {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    try {
      if (this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          Math.max(0.0001, this.masterGain.gain.value),
          now
        );
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      }
      const oscsToStop = [...this.oscs];
      const lfoToStop = this.lfo;
      setTimeout(() => {
        oscsToStop.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // ignore
          }
        });
        if (lfoToStop) {
          try {
            lfoToStop.stop();
            lfoToStop.disconnect();
          } catch {
            // ignore
          }
        }
        void ctx.close().catch(() => {});
      }, 500);
    } catch {
      void ctx.close().catch(() => {});
    }

    this.running = false;
    this.ctx = null;
    this.masterGain = null;
    this.oscs = [];
    this.lfo = null;
  }
}
