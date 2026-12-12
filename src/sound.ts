// Procedural Web Audio sound effects (SE only; BGM lives in bgm.ts).
// No audio files are used; every effect is synthesized with
// oscillators and gain envelopes.

import { LEGACY_MUTE_KEY, SE_MUTE_KEY } from './bgm';

// Pentatonic ladder for merges: higher stage / combo = higher note.
const PENTA = [
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98,
  1760.0, 2093.0,
];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** SE mute flag (BGM has its own flag in BgmManager). */
  seMuted = false;

  constructor() {
    try {
      const se = localStorage.getItem(SE_MUTE_KEY);
      if (se !== null) {
        this.seMuted = se === '1';
      } else if (localStorage.getItem(LEGACY_MUTE_KEY) === '1') {
        // Migrate the old single-mute flag to the SE flag (one-way).
        this.seMuted = true;
        localStorage.setItem(SE_MUTE_KEY, '1');
      }
    } catch {
      this.seMuted = false;
    }
  }

  /** Legacy alias kept for existing call sites. */
  get muted(): boolean {
    return this.seMuted;
  }

  /** Shared context for the BGM engine (null before unlock). */
  getContext(): AudioContext | null {
    return this.ctx;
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
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setSeMuted(m: boolean): void {
    this.seMuted = m;
    try {
      localStorage.setItem(SE_MUTE_KEY, m ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  }

  toggleSeMute(): boolean {
    this.setSeMuted(!this.seMuted);
    return this.seMuted;
  }

  /** Legacy alias: toggles the SE flag (BGM stays untouched). */
  toggleMute(): boolean {
    return this.toggleSeMute();
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    when = 0,
  ): void {
    if (this.seMuted || !this.ctx || !this.master) return;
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

  /** Frequency-swept chirp for cute pop sounds. */
  private chirp(
    from: number,
    to: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    when = 0,
  ): void {
    if (this.seMuted || !this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private chord(freqs: number[], dur: number, type: OscillatorType, vol: number): void {
    freqs.forEach((f, i) => this.tone(f, dur, type, vol, i * 0.09));
  }

  /** Cute light drop "poyo!" chirp. */
  drop(): void {
    this.chirp(520, 940, 0.1, 'sine', 0.32);
    this.tone(1180, 0.07, 'sine', 0.14, 0.02);
  }

  /** Soft landing "pom!" thump. */
  land(): void {
    this.chirp(280, 130, 0.11, 'sine', 0.35);
    this.tone(140, 0.13, 'triangle', 0.22, 0.01);
  }

  /**
   * Layered merge voice: marimba base + sparkly bell overtone + low pop.
   * Pitch climbs the pentatonic ladder with stage and combo; fever adds
   * a rising arpeggio.
   */
  merge(stage: number, combo: number): void {
    const idx = Math.min(PENTA.length - 1, stage + Math.min(combo - 1, 3));
    const base = PENTA[idx] ?? PENTA[0];
    // Marimba body.
    this.tone(base, 0.3, 'sine', 0.5);
    this.tone(base * 1.5, 0.22, 'triangle', 0.2, 0.02);
    // High bell overtone sparkle.
    this.tone(base * 4, 0.16, 'sine', 0.12);
    this.tone(base * 3, 0.2, 'sine', 0.1, 0.03);
    // Low pop underneath.
    this.chirp(base * 0.5, base * 0.32, 0.14, 'sine', 0.3);
    if (combo >= 3) {
      // Fever arpeggio: three notes climbing.
      this.tone(base * 1.25, 0.16, 'sine', 0.22, 0.06);
      this.tone(base * 1.5, 0.16, 'sine', 0.22, 0.12);
      this.tone(base * 2, 0.24, 'sine', 0.24, 0.18);
    }
    if (combo >= 5) {
      this.tone(base * 2.5, 0.26, 'triangle', 0.2, 0.24);
      this.tone(base * 3, 0.3, 'sine', 0.2, 0.3);
    }
  }

  /** Luxurious watermelon fanfare. */
  watermelon(): void {
    this.chord([523.25, 659.25, 783.99, 1046.5], 0.6, 'sine', 0.45);
    this.chord([1046.5, 1318.51, 1567.98], 0.7, 'triangle', 0.3);
    this.chord([659.25, 783.99, 1046.5, 1318.51], 0.9, 'sine', 0.35);
    this.tone(261.63, 0.9, 'triangle', 0.3, 0.1);
  }

  /** Sparkling rising fanfare when FEVER TIME! starts. */
  feverStart(): void {
    this.chirp(660, 1980, 0.35, 'sine', 0.4);
    this.chord([523.25, 659.25, 783.99, 1046.5, 1318.51], 0.5, 'sine', 0.35);
    this.tone(2093, 0.4, 'sine', 0.25, 0.28);
    this.tone(2637, 0.35, 'sine', 0.2, 0.36);
  }

  /** Short happy jingle when FEVER TIME! finishes. */
  feverFinish(): void {
    this.chord([783.99, 1046.5, 1318.51], 0.4, 'sine', 0.35);
    this.tone(1567.98, 0.5, 'triangle', 0.3, 0.18);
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
