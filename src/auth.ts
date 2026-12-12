// Client-side credential gate.
//
// Credentials are compared as SHA-256 digests so that no plaintext
// credential literal appears in the bundle. Comparison is strict and
// exact: no trimming, no case folding. Only the exact configured
// strings pass; anything else is rejected.

const ID_HASH = 'd8872d41980fdb89e5a373ac8df16881c46d490e4b9bd3efd52b7a518343a695';
const PW_HASH = 'd8872d41980fdb89e5a373ac8df16881c46d490e4b9bd3efd52b7a518343a695';

const SESSION_KEY = 'suika.auth.session';

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Session storage with an in-memory fallback for non-browser runtimes. */
const memoryStore = new Map<string, string>();
function storageGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return memoryStore.get(key) ?? null;
  }
}
function storageSet(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    memoryStore.set(key, value);
  }
}
function storageRemove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    memoryStore.delete(key);
  }
}

export async function verifyCredentials(
  id: string,
  password: string,
): Promise<boolean> {
  // Strict exact match: empty, whitespace-padded, or differently-cased
  // inputs all hash to a different digest and are rejected.
  const [idOk, pwOk] = await Promise.all([
    sha256Hex(id).then((h) => constTimeEq(h, ID_HASH)),
    sha256Hex(password).then((h) => constTimeEq(h, PW_HASH)),
  ]);
  return idOk && pwOk;
}

export function createSession(): void {
  storageSet(SESSION_KEY, '1');
}

export function isAuthenticated(): boolean {
  return storageGet(SESSION_KEY) === '1';
}

export function logout(): void {
  storageRemove(SESSION_KEY);
}

/** Test hook: clear the in-memory fallback between unit tests. */
export function __clearMemorySession(): void {
  memoryStore.delete(SESSION_KEY);
}
