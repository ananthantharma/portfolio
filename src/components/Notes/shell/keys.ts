/** "⌘K" on Apple devices, "Ctrl K" everywhere else. */
export function modKey(key: string) {
  const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return isApple ? `⌘${key}` : `Ctrl ${key}`;
}
