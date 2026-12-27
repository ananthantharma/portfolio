import {shrinkImage} from '../Vendor/vendorApi';

/** A picture that is ready to be sent to the AI. */
export interface Picture {
  dataUrl: string;
  mimeType: string;
  name: string;
}
export const IMAGES = 'image/*';
export const isPicture = (file: File) => file.type.startsWith('image/');
// A request may hold 4.5 MB, and a picture grows by a third on its way
const MAX_PICTURE = 3 * 1024 * 1024;

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Reads a picture, making a large one small enough to send. */
export async function readPicture(file: File): Promise<Picture> {
  const small = await shrinkImage(file, MAX_PICTURE);
  return {dataUrl: await readAsDataUrl(small), mimeType: small.type || 'image/png', name: file.name || 'Picture'};
}
