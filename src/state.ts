/**
 * Everything the app remembers lives in sessionStorage under one prefix, so a refresh
 * keeps it, closing the tab drops it, and clearSession() removes all of it at once.
 */
const PREFIX = "receipt-app:";

export function load<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown): void {
  sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export function remove(key: string): void {
  sessionStorage.removeItem(PREFIX + key);
}

export function clearSession(): void {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  }
}
