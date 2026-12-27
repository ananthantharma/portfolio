/** "⌘K" on Apple devices, "Ctrl K" everywhere else. */
export function modKey(key: string) {
  const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return isApple ? `⌘${key}` : `Ctrl ${key}`;
}

/** True while the user is typing somewhere (so a paste belongs to that field). */
export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
};
