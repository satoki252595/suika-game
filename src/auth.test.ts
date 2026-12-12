import { describe, it, expect, beforeEach } from 'vitest';
import {
  verifyCredentials,
  createSession,
  isAuthenticated,
  logout,
  __clearMemorySession,
} from './auth';

beforeEach(() => {
  __clearMemorySession();
});

describe('verifyCredentials', () => {
  it('accepts the exact configured credentials', async () => {
    await expect(verifyCredentials('aka', 'aka')).resolves.toBe(true);
  });

  it('rejects a wrong id', async () => {
    await expect(verifyCredentials('wrong', 'aka')).resolves.toBe(false);
  });

  it('rejects a wrong password', async () => {
    await expect(verifyCredentials('aka', 'wrong')).resolves.toBe(false);
  });

  it('rejects empty credentials', async () => {
    await expect(verifyCredentials('', '')).resolves.toBe(false);
    await expect(verifyCredentials('aka', '')).resolves.toBe(false);
    await expect(verifyCredentials('', 'aka')).resolves.toBe(false);
  });

  it('rejects uppercase variants (case sensitive)', async () => {
    await expect(verifyCredentials('AKA', 'aka')).resolves.toBe(false);
    await expect(verifyCredentials('aka', 'AKA')).resolves.toBe(false);
    await expect(verifyCredentials('Aka', 'Aka')).resolves.toBe(false);
  });

  it('rejects whitespace padded credentials (no trimming)', async () => {
    await expect(verifyCredentials(' aka', 'aka')).resolves.toBe(false);
    await expect(verifyCredentials('aka ', 'aka')).resolves.toBe(false);
    await expect(verifyCredentials('aka', ' aka')).resolves.toBe(false);
    await expect(verifyCredentials('aka', 'aka ')).resolves.toBe(false);
  });

  it('rejects prefixes and suffixes', async () => {
    await expect(verifyCredentials('aka1', 'aka')).resolves.toBe(false);
    await expect(verifyCredentials('aka', 'akaa')).resolves.toBe(false);
  });
});

describe('session lifecycle', () => {
  it('starts unauthenticated', () => {
    expect(isAuthenticated()).toBe(false);
  });

  it('createSession authenticates and logout clears it', () => {
    createSession();
    expect(isAuthenticated()).toBe(true);
    logout();
    expect(isAuthenticated()).toBe(false);
  });
});
