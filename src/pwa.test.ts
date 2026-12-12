import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pwaPath = (p: string) => join(root, 'public', p);

describe('PWA assets', () => {
  it('has a web app manifest with the required fields', () => {
    const raw = readFileSync(pwaPath('manifest.webmanifest'), 'utf8');
    const m = JSON.parse(raw) as Record<string, unknown>;
    expect(m['name']).toBe('スイカゲーム');
    expect(m['short_name']).toBe('スイカゲーム');
    expect(m['start_url']).toBe('./');
    expect(m['scope']).toBe('./');
    expect(m['display']).toBe('standalone');
    expect(m['orientation']).toBe('portrait');
    expect(Array.isArray(m['icons'])).toBe(true);
    const icons = m['icons'] as Array<Record<string, string>>;
    const srcs = icons.map((i) => i['src']);
    expect(srcs).toContain('./icons/icon-192.png');
    expect(srcs).toContain('./icons/icon-512.png');
    expect(srcs).toContain('./icons/icon-maskable-512.png');
    expect(srcs).toContain('./icons/apple-touch-icon.png');
    expect(icons.some((i) => i['purpose'] === 'maskable')).toBe(true);
  });

  it('ships all four PNG icons on disk', () => {
    for (const f of [
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-maskable-512.png',
      'icons/apple-touch-icon.png',
    ]) {
      expect(existsSync(pwaPath(f)), f).toBe(true);
    }
  });

  it('has a service worker with install + activate + fetch handlers', () => {
    const sw = readFileSync(pwaPath('sw.js'), 'utf8');
    expect(sw).toContain('install');
    expect(sw).toContain('activate');
    expect(sw).toContain('fetch');
    // Relative-safe: no absolute /suika-game or root paths.
    expect(sw).not.toContain('/suika-game');
  });

  it('links the manifest and iOS meta in index.html', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('./manifest.webmanifest');
    expect(html).toContain('apple-touch-icon');
    expect(html).toContain('apple-mobile-web-app-capable');
    expect(html).toContain('apple-mobile-web-app-title');
    expect(html).toContain('viewport-fit=cover');
  });
});
