import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  BGM_MUTE_KEY,
  BgmManager,
  FEVER_BPM,
  LOOP_BARS,
  NORMAL_BPM,
  TOTAL_STEPS,
  midiToFreq,
  resolveBgmState,
  usesExternalTracks,
  FEVER_MELODY,
  NORMAL_MELODY,
} from './bgm';
import { BGM_CROSSFADE_MS } from './game-logic';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pwaPath = (p: string) => join(root, 'public', p);

function fakeStorage(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  return store;
}

beforeEach(() => {
  fakeStorage();
});

afterEach(() => {
  delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
});

describe('bgm state transitions', () => {
  it('stops while logged out or on game over', () => {
    expect(resolveBgmState({ authenticated: false, gameOver: false, feverActive: false, pinchActive: false })).toBe('stopped');
    expect(resolveBgmState({ authenticated: true, gameOver: true, feverActive: true, pinchActive: false })).toBe('stopped');
    expect(resolveBgmState({ authenticated: false, gameOver: true, feverActive: true, pinchActive: true })).toBe('stopped');
  });

  it('plays fever during FEVER TIME! or pinch, normal otherwise', () => {
    expect(resolveBgmState({ authenticated: true, gameOver: false, feverActive: true, pinchActive: false })).toBe('fever');
    expect(resolveBgmState({ authenticated: true, gameOver: false, feverActive: false, pinchActive: true })).toBe('fever');
    expect(resolveBgmState({ authenticated: true, gameOver: false, feverActive: false, pinchActive: false })).toBe('normal');
  });

  it('crossfades over about 550ms', () => {
    expect(BGM_CROSSFADE_MS).toBe(550);
  });
});

describe('procedural fallback parameters', () => {
  it('runs normal at 120 BPM and fever at 138 BPM, 16-bar loops', () => {
    expect(NORMAL_BPM).toBe(120);
    expect(FEVER_BPM).toBe(138);
    expect(LOOP_BARS).toBe(16);
    expect(TOTAL_STEPS).toBe(256);
  });

  it('ships 64-beat melody phrases for both tracks', () => {
    expect(NORMAL_MELODY).toHaveLength(64);
    expect(FEVER_MELODY).toHaveLength(64);
  });

  it('converts midi to Hz (A4 = 440)', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(midiToFreq(81)).toBeCloseTo(880);
  });
});

describe('external tracks config', () => {
  it('falls back to procedural while tracks.json holds nulls', () => {
    expect(usesExternalTracks({ normal: null, fever: null })).toBe(false);
    expect(usesExternalTracks({ normal: './audio/bgm-normal.mp3', fever: null })).toBe(true);
    expect(usesExternalTracks({ normal: null, fever: './audio/bgm-fever.mp3' })).toBe(true);
  });

  it('ships a tracks.json with null entries by default', () => {
    const t = JSON.parse(readFileSync(pwaPath('audio/tracks.json'), 'utf8')) as Record<string, unknown>;
    expect(t['normal']).toBeNull();
    expect(t['fever']).toBeNull();
  });

  it('never fetches an MP3 when entries are null (404-zero)', async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string) => {
      calls.push(String(url));
      return { json: async () => ({ normal: null, fever: null }) } as never;
    }) as never;
    const mgr = new BgmManager();
    const cfg = await mgr.loadConfig(fetchFn);
    expect(cfg).toEqual({ normal: null, fever: null });
    expect(calls).toEqual(['./audio/tracks.json']);
  });
});

describe('bgm mute persistence', () => {
  it('persists BGM mute to localStorage and restores it', () => {
    const mgr = new BgmManager();
    expect(mgr.isMuted).toBe(false);
    mgr.setMuted(true);
    expect(mgr.isMuted).toBe(true);
    const again = new BgmManager();
    expect(again.isMuted).toBe(true);
    again.setMuted(false);
    expect(new BgmManager().isMuted).toBe(false);
  });

  it('toggles and writes the flag', () => {
    const store = (globalThis as unknown as { localStorage: { getItem: (k: string) => string | null } }).localStorage;
    const mgr = new BgmManager();
    expect(mgr.toggleMute()).toBe(true);
    expect(store.getItem(BGM_MUTE_KEY)).toBe('1');
    expect(mgr.toggleMute()).toBe(false);
    expect(store.getItem(BGM_MUTE_KEY)).toBe('0');
  });
});

describe('service worker caching', () => {
  it('caches tracks.json in the shell (and stays relative-safe)', () => {
    const sw = readFileSync(pwaPath('sw.js'), 'utf8');
    expect(sw).toContain('./audio/tracks.json');
    expect(sw).not.toContain('/suika-game');
  });
});
