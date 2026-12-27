import {$insertNodes, LexicalEditor} from 'lexical';

import {$createImageNode} from '../ImageNode';
import {notify} from '../shell/feedback';
import {loaded} from './ValueSync';

const MAX_WIDTH = 1600;
/** Pictures this small go in as they are, so screenshots stay sharp and logos keep their clear background */
const SMALL = 160_000;

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Makes a picture small enough to be saved inside a note. */
function shrink(src: string, isSmall: boolean) {
  return new Promise<string>(resolve => {
    const img = new Image();
    img.onload = () => {
      if (isSmall && img.width <= MAX_WIDTH) return resolve(src);
      const ratio = Math.min(MAX_WIDTH / img.width, 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(src);
      // JPEG has no clear background: without this it turns black
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

/** Puts picture files into the text where the cursor is, in their order. */
export async function insertPictures(editor: LexicalEditor, files: File[]) {
  const text = loaded.get(editor);
  const pictures = await Promise.all(
    files.map(async file => {
      try {
        return {altText: file.name || 'Pasted image', src: await shrink(await readFile(file), file.size <= SMALL)};
      } catch (e) {
        console.error('Could not read a picture:', e);
        return null;
      }
    }),
  );
  const ready = pictures.filter((picture): picture is {altText: string; src: string} => !!picture);
  // Making them smaller takes a moment, and another tab or note may have been opened in it
  if (loaded.get(editor) !== text || !editor.getRootElement()) return notify(`The ${ready.length > 1 ? 'pictures weren’t' : 'picture wasn’t'} added: you had left that text by then. Add ${ready.length > 1 ? 'them' : 'it'} again there.`, {tone: 'error'});
  if (ready.length) editor.update(() => $insertNodes(ready.map($createImageNode)));
}

/** Splits dropped or chosen files into pictures (for the text) and everything else. */
export function sortFiles(files: Iterable<File>) {
  const all = Array.from(files);
  return {others: all.filter(file => !file.type.startsWith('image/')), pictures: all.filter(file => file.type.startsWith('image/'))};
}
