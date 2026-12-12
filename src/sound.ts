// Procedural Web Audio sounds. No audio files are used; every effect
// is synthesized with oscillators and gain envelopes.

const MUTE_KEY = 'suika.muted';

// Pentatonic ladder for merges: higher stage / combo = higher note.
const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  /** Create/resume the context. Must be called from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    return this.muted;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    when = 0,
  ): void {
    if (this.muted || !this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private chord(freqs: number[], dur: number, type: OscillatorType, vol: number): void {
    freqs.forEach((f, i) => this.tone(f, dur, type, vol, i * 0.09));
  }

  drop(): void {
    this.tone(320, 0.12, 'sine', 0.4);
    this.tone(180, 0.16, 'sine', 0.3, 0.03);
  }

  /** Marimba-like pop; pitch climbs with stage and combo. */
  merge(stage: number, combo: number): void {
    const idx = Math.min(PENTA.length - 1, stage + Math.min(combo - 1, 2));
    const base = PENTA[idx];
    this.tone(base, 0.28, 'sine', 0.55);
    this.tone(base * 2, 0.18, 'sine', 0.2);
    this.tone(base * 1.5, 0.2, 'triangle', 0.18, 0.02);
  }

  watermelon(): void {
    this.chord([523.25, 659.25, 783.99, 1046.5], 0.6, 'sine', 0.45);
    this.chord([1046.5, 1318.51, 1567.98], 0.7, 'triangle', 0.3);
  }

  tick(): void {
    this.tone(1200, 0.05, 'square', 0.08);
  }

  gameOver(): void {
    this.chord([392, 329.63, 261.63], 0.5, 'triangle', 0.4);
    this.tone(196, 1.0, 'sine', 0.4, 0.45);
  }

  click(): void {
    this.tone(700, 0.06, 'sine', 0.25);
  }
}
