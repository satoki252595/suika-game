// Dynamic two-track BGM system (normal + fever/pinch).
//
// External tracks (Google Flow Music MP3/WAV) are dropped into
// `public/audio/` and referenced by `public/audio/tracks.json`.
// While tracks.json holds `null`s (no assets yet), a built-in
// Web Audio sequencer plays two original loops instead, so the
// 2-track experience works with zero audio files and zero 404s.
//
// Tracks crossfade over ~550ms:
//   normal -> bright and gentle (120 BPM)
//   fever  -> upbeat and sparkling (138 BPM)

import { BGM_CROSSFADE_MS } from './game-logic';

export const BGM_MUTE_KEY = 'suika.bgm.muted';
export const SE_MUTE_KEY = 'suika.se.muted';
export const LEGACY_MUTE_KEY = 'suika.muted';

export const NORMAL_BPM = 120;
export const FEVER_BPM = 138;
export const LOOP_BARS = 16;
export const STEPS_PER_BAR = 16; // 16th notes
export const TOTAL_STEPS = LOOP_BARS * STEPS_PER_BAR; // 256

export type BgmTrack = 'normal' | 'fever';
export type BgmState = 'stopped' | 'normal' | 'fever';

export interface BgmInputs {
  authenticated: boolean;
  gameOver: boolean;
  feverActive: boolean;
  pinchActive: boolean;
}

/** Pure state resolver: which track (if any) should be audible. */
export function resolveBgmState(inp: BgmInputs): BgmState {
  if (!inp.authenticated || inp.gameOver) return 'stopped';
  if (inp.feverActive || inp.pinchActive) return 'fever';
  return 'normal';
}

export interface TracksConfig {
  normal: string | null;
  fever: string | null;
}

const FALLBACK_TRACKS: TracksConfig = { normal: null, fever: null };

function parseTracks(raw: unknown): TracksConfig {
  if (raw === null || typeof raw !== 'object') return FALLBACK_TRACKS;
  const o = raw as Record<string, unknown>;
  const pick = (v: unknown): string | null =>
    typeof v === 'string' && v.trim().length > 0 ? v : null;
  return { normal: pick(o['normal']), fever: pick(o['fever']) };
}

/** midi -> Hz. */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** External-mode flag: true only when at least one asset URL exists. */
export function usesExternalTracks(t: TracksConfig): boolean {
  return t.normal !== null || t.fever !== null;
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(BGM_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(m: boolean): void {
  try {
    localStorage.setItem(BGM_MUTE_KEY, m ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

interface TrackPlayer {
  /** Current buffer source (external mode) or null (procedural). */
  source: AudioBufferSourceNode | null;
  /** Per-track gain used for crossfades. */
  gain: GainNode | null;
}

interface ProcVoice {
  step: number;
  nextTime: number;
  timer: number | null;
}

export class BgmManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private tracks: TracksConfig = FALLBACK_TRACKS;
  private players: Record<BgmTrack, TrackPlayer> = {
    normal: { source: null, gain: null },
    fever: { source: null, gain: null },
  };
  private proc: Record<BgmTrack, ProcVoice> = {
    normal: { step: 0, nextTime: 0, timer: null },
    fever: { step: 0, nextTime: 0, timer: null },
  };
  private buffers: Record<BgmTrack, AudioBuffer | null> = {
    normal: null,
    fever: null,
  };
  private currentState: BgmState = 'stopped';
  private muted: boolean;
  /** True when the visible tab wants sound (not background-paused). */
  private visible = true;

  constructor() {
    this.muted = readMuted();
  }

  get state(): BgmState {
    return this.currentState;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /**
   * Load `audio/tracks.json`. Never fetches an MP3 that is not
   * referenced, so a null entry produces no network request at all.
   */
  async loadConfig(fetchFn: typeof fetch = fetch): Promise<TracksConfig> {
    try {
      const res = await fetchFn('./audio/tracks.json');
      this.tracks = parseTracks(await res.json());
    } catch {
      this.tracks = FALLBACK_TRACKS;
    }
    return this.tracks;
  }

  /** Create/resume the shared AudioContext. Call from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC =
        typeof window === 'undefined'
          ? null
          : (window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext);
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.35;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this.makeNoise();
      for (const t of ['normal', 'fever'] as BgmTrack[]) {
        const g = this.ctx.createGain();
        g.gain.value = 0;
        g.connect(this.master);
        this.players[t].gain = g;
      }
      // If a track was requested before unlock, start it now.
      if (this.currentState !== 'stopped') {
        void this.startBuffers().then(() => this.play(this.currentState as BgmTrack, true));
      }
    }
    if (this.ctx.state === 'suspended' && this.visible) {
      void this.ctx.resume();
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    writeMuted(m);
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx.currentTime, 0.05);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Request a playback state; crossfades when both engines run. */
  setState(next: BgmState): void {
    if (next === this.currentState) return;
    this.currentState = next;
    if (!this.ctx) return; // unlock() will start the pending track
    if (next === 'stopped') {
      this.fadeAllOut();
      this.stopProcSchedulers();
      this.stopExternalSources();
      return;
    }
    void this.startBuffers().then(() => this.play(next, false));
  }

  /** Background: suspend. Foreground: resume (keeps the same track). */
  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!this.ctx) return;
    if (visible) {
      void this.ctx.resume();
    } else {
      void this.ctx.suspend();
    }
  }

  // ---- internals ----

  private makeNoise(): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private async startBuffers(): Promise<void> {
    if (!this.ctx || !usesExternalTracks(this.tracks)) return;
    const jobs: Array<Promise<void>> = [];
    for (const t of ['normal', 'fever'] as BgmTrack[]) {
      const url = this.tracks[t];
      if (url === null || this.buffers[t]) continue;
      jobs.push(
        (async () => {
          try {
            const res = await fetch(url);
            const raw = await res.arrayBuffer();
            if (this.ctx) this.buffers[t] = await this.ctx.decodeAudioData(raw);
          } catch {
            /* broken asset falls back to procedural for that track */
          }
        })(),
      );
    }
    await Promise.all(jobs);
  }

  private play(track: BgmTrack, instant: boolean): void {
    if (!this.ctx) return;
    const other: BgmTrack = track === 'normal' ? 'fever' : 'normal';
    const now = this.ctx.currentTime;
    const dur = instant ? 0.05 : BGM_CROSSFADE_MS / 1000;
    this.players[track].gain?.gain.setTargetAtTime(1, now, dur / 3);
    this.players[other].gain?.gain.setTargetAtTime(0, now, dur / 3);
    if (usesExternalTracks(this.tracks) && this.buffers[track]) {
      this.startExternal(track);
    } else {
      this.startProc(track);
      this.stopProc(other);
    }
  }

  private fadeAllOut(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const t of ['normal', 'fever'] as BgmTrack[]) {
      this.players[t].gain?.gain.setTargetAtTime(0, now, BGM_CROSSFADE_MS / 3000);
    }
  }

  private startExternal(track: BgmTrack): void {
    if (!this.ctx) return;
    const buf = this.buffers[track];
    if (!buf) {
      this.startProc(track);
      return;
    }
    if (this.players[track].source) return; // already looping
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.players[track].gain!);
    src.start();
    this.players[track].source = src;
  }

  private stopExternalSources(): void {
    for (const t of ['normal', 'fever'] as BgmTrack[]) {
      const s = this.players[t].source;
      if (s) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
        s.disconnect();
        this.players[t].source = null;
      }
    }
  }

  /** Procedural sequencer start (16-bar loop, per-track tempo). */
  private startProc(track: BgmTrack): void {
    if (!this.ctx) return;
    const v = this.proc[track];
    if (v.timer !== null) return; // already scheduled
    if (v.nextTime === 0) v.nextTime = this.ctx.currentTime + 0.06;
    if (v.step === 0) v.nextTime = Math.max(v.nextTime, this.ctx.currentTime + 0.06);
    v.timer = window.setInterval(() => {
      if (!this.ctx) return;
      const bpm = track === 'normal' ? NORMAL_BPM : FEVER_BPM;
      const stepDur = 60 / bpm / 4;
      while (v.nextTime < this.ctx.currentTime + 0.18) {
        this.scheduleStep(track, v.step, v.nextTime);
        v.nextTime += stepDur;
        v.step = (v.step + 1) % TOTAL_STEPS;
      }
    }, 70);
  }

  private stopProc(track: BgmTrack): void {
    const v = this.proc[track];
    if (v.timer !== null) {
      window.clearInterval(v.timer);
      v.timer = null;
    }
  }

  private stopProcSchedulers(): void {
    this.stopProc('normal');
    this.stopProc('fever');
  }

  // ---- instruments (all gentle, SE-friendly mix) ----

  private env(dest: GainNode, t: number, peak: number, dur: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);
    return g;
  }

  private tone(
    dest: GainNode,
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    peak: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.connect(this.env(dest, t, peak, dur));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Warm marimba: sine body + bright 4x partial, woody decay. */
  private marimba(dest: GainNode, freq: number, t: number, peak = 0.22): void {
    this.tone(dest, freq, t, 0.42, 'sine', peak);
    this.tone(dest, freq * 4, t, 0.13, 'sine', peak * 0.25);
    this.tone(dest, freq * 9.4, t, 0.05, 'sine', peak * 0.1);
  }

  /** Ukulele-ish pluck: triangle with a quick soft decay. */
  private pluck(dest: GainNode, freq: number, t: number, peak = 0.14): void {
    this.tone(dest, freq, t, 0.2, 'triangle', peak);
    this.tone(dest, freq * 2, t, 0.09, 'sine', peak * 0.3);
  }

  /** Soft wood bass: sine + low triangle thump. */
  private woodBass(dest: GainNode, freq: number, t: number, dur = 0.5, peak = 0.26): void {
    this.tone(dest, freq, t, dur, 'sine', peak);
    this.tone(dest, freq * 2, t, 0.18, 'triangle', peak * 0.35);
  }

  /** Walking bass: triangle + sine, slightly forward. */
  private walkingBass(dest: GainNode, freq: number, t: number, peak = 0.3): void {
    this.tone(dest, freq, t, 0.34, 'triangle', peak);
    this.tone(dest, freq * 0.5, t, 0.3, 'sine', peak * 0.6);
  }

  /** Shaker tick: short highpassed noise. */
  private shaker(dest: GainNode, t: number, peak = 0.05): void {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1.5;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6000;
    src.connect(hp).connect(this.env(dest, t, peak, 0.07));
    src.start(t, Math.random() * 0.2, 0.09);
  }

  /** Hand clap: three quick bandpass noise bursts. */
  private clap(dest: GainNode, t: number, peak = 0.16): void {
    if (!this.ctx || !this.noiseBuf) return;
    for (const [off, p] of [[0, 0.6], [0.012, 0.8], [0.024, peak]] as const) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 0.8;
      src.connect(bp).connect(this.env(dest, t + off, p, 0.16));
      src.start(t + off, Math.random() * 0.2, 0.2);
    }
  }

  /** Glockenspiel sparkle: high sine + harmonic tail. */
  private glock(dest: GainNode, freq: number, t: number, peak = 0.13): void {
    this.tone(dest, freq, t, 0.5, 'sine', peak);
    this.tone(dest, freq * 3, t, 0.2, 'sine', peak * 0.35);
  }

  /** Bright brass-ish accent: sawtooth through a soft lowpass. */
  private brass(dest: GainNode, freq: number, t: number, dur = 0.24, peak = 0.1): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + dur);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1700;
    osc.connect(lp).connect(this.env(dest, t, peak, dur));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // ---- patterns (16-bar loops, C - G - Am - F, 4 bars each) ----

  private scheduleStep(track: BgmTrack, step: number, t: number): void {
    const dest = this.players[track].gain;
    if (!dest) return;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const beat = Math.floor((step % STEPS_PER_BAR) / 4);
    const sub = step % 4;
    const chordIdx = Math.floor(bar / 4) % 4;
    if (track === 'normal') this.scheduleNormal(dest, bar, beat, sub, chordIdx, t);
    else this.scheduleFever(dest, bar, beat, sub, chordIdx, t);
  }

  private scheduleNormal(
    dest: GainNode,
    bar: number,
    beat: number,
    sub: number,
    chordIdx: number,
    t: number,
  ): void {
    const roots = [48, 43, 45, 41]; // C3 G2 A2 F2
    const chords = [
      [60, 64, 67],
      [59, 62, 67],
      [60, 64, 69],
      [60, 65, 69],
    ];
    const root = roots[chordIdx];
    const chord = chords[chordIdx];
    // Wood bass on beats 1 and 3.
    if (sub === 0 && (beat === 0 || beat === 2)) {
      this.woodBass(dest, midiToFreq(root), t);
    }
    // Ukulele arpeggio: one pluck per beat, rotating chord tones.
    if (sub === 0) {
      const note = chord[(beat + chordIdx) % 3] + 12;
      this.pluck(dest, midiToFreq(note), t, 0.12);
    }
    // Gentle shaker on offbeats.
    if (sub === 2) this.shaker(dest, t, 0.04);
    // Marimba melody: one note per beat on the phrase grid.
    const mel = NORMAL_MELODY[bar * 4 + beat];
    if (mel && sub === 0) this.marimba(dest, midiToFreq(mel), t);
    if (bar === 15 && beat === 3 && sub === 2) {
      this.marimba(dest, midiToFreq(72), t, 0.18);
    }
  }

  private scheduleFever(
    dest: GainNode,
    bar: number,
    beat: number,
    sub: number,
    chordIdx: number,
    t: number,
  ): void {
    const roots = [48, 43, 45, 41];
    const chords = [
      [60, 64, 67],
      [59, 62, 67],
      [60, 64, 69],
      [60, 65, 69],
    ];
    const root = roots[chordIdx];
    const chord = chords[chordIdx];
    // Walking bass: root - fifth - octave - fifth each bar.
    const walk = [0, 7, 12, 7];
    if (sub === 0) this.walkingBass(dest, midiToFreq(root + walk[beat]), t);
    // Clap on beats 2 and 4.
    if (sub === 0 && (beat === 1 || beat === 3)) this.clap(dest, t);
    // Glock 8th-note sparkle arpeggio.
    if (sub === 0 || sub === 2) {
      const note = chord[(beat + (sub / 2 | 0)) % 3] + 24;
      this.glock(dest, midiToFreq(note), t, 0.09);
    }
    // Marimba riff on the phrase grid.
    const mel = FEVER_MELODY[bar * 4 + beat];
    if (mel && sub === 0) this.marimba(dest, midiToFreq(mel), t, 0.2);
    // Brass accents: bar start every 4 bars.
    if (bar % 4 === 0 && beat === 0 && sub === 0) {
      for (const n of chord) this.brass(dest, midiToFreq(n + 12), t, 0.3, 0.07);
    }
  }
}

// Gentle marimba phrases (midi, 0 = rest). One slot per beat,
// 16 bars x 4 beats. Kept singable and ear-friendly.
const NORMAL_MELODY: readonly (number | null)[] = [
  76, null, 72, null, 74, null, 76, null, 77, null, 76, null, 74, null, 72, null,
  71, null, 74, null, 79, null, 74, null, 71, null, 69, null, 71, null, 74, null,
  72, null, 76, null, 81, null, 79, null, 77, null, 76, null, 74, null, 72, null,
  77, null, 72, null, 74, null, 77, null, 81, null, 77, null, 76, null, 74, null,
];

const FEVER_MELODY: readonly (number | null)[] = [
  84, 81, 79, 81, 84, null, 86, 84, 81, 82, 84, 86, 88, null, 86, null,
  83, 79, 81, 83, 86, null, 84, 83, 81, 79, 81, 83, 84, null, 79, null,
  84, 81, 79, 81, 84, null, 86, 84, 81, 82, 84, 86, 88, null, 86, null,
  89, 86, 84, 86, 89, null, 91, 89, 86, 84, 86, 88, 91, null, 93, null,
];

export { NORMAL_MELODY, FEVER_MELODY };
