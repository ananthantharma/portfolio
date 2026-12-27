/**
 * A company logo for a saved domain (e.g. "acme.com"). The old logo service (Clearbit) shut
 * down, so every logo came up broken; this uses the same favicon service as bookmarks.
 */
export function logoUrl(domain: string | null | undefined, size = 64): string {
  const clean = String(domain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  return clean ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=${size}` : '';
}
