'use client';

/** A picture drawn smaller (longest side `maxDim`) as a JPEG. Rejects when the browser can't open the picture. */
export function shrink(src: Blob | string, maxDim: number, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error('This browser cannot draw pictures'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture smaller'))), 'image/jpeg', quality);
    };
    img.onerror = () => reject(new Error('This browser cannot open that picture'));
    img.src = url;
  });
}

export const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

/** The small preview kept with an invoice for lists (about 15–30 KB). */
export const previewOf = async (src: Blob | string) => blobToDataUrl(await shrink(src, 360, 0.72));

/** "Invoice 2026-12-25 14.05.jpg": camera pictures have no useful name of their own. */
export function driveName(file: File, now = new Date()) {
  const ext = (file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || file.type.split('/')[1] || 'jpg').toLowerCase();
  const p = (n: number) => String(n).padStart(2, '0');
  return `Invoice ${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.${ext}`;
}

/** Where invoice pictures go in Google Drive (made at the top of Drive if missing). The phone app uses the same folder. */
export const INVOICE_FOLDER = 'Portfolio Invoices';
