import {NextResponse} from 'next/server';

/** A stored data-URL picture as an image response (only picture types); 404 when there is none. */
export function servePictureData(dataUrl: string | null | undefined, maxAge: number) {
  const m = dataUrl?.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s);
  if (!m) return new NextResponse(null, {status: 404});
  const bytes = Buffer.from(m[2], 'base64');
  return new NextResponse(bytes, {
    headers: {
      'content-type': m[1],
      'content-length': String(bytes.length),
      'cache-control': `private, max-age=${maxAge}`,
      'x-content-type-options': 'nosniff',
    },
  });
}
