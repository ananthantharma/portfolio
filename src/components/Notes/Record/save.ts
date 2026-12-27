type SaveWindow = Window & {
  showSaveFilePicker?: (options: {id: string; suggestedName: string; types: {accept: Record<string, string[]>; description: string}[]}) => Promise<FileSystemFileHandle>;
};

/** "3:07", or "1:02:03" */
export function clock(seconds: number) {
  const all = Math.floor(seconds);
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, String(all % 60).padStart(2, '0')];
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function sizeText(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "recording-2026-03-04T15-20-05", in this computer's own time */
export function nameFor(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return `recording-${local.toISOString().slice(0, 19).replace(/:/g, '-')}`;
}

/** Without what a file name can't hold */
const clean = (name: string) =>
  name
    .replace(/\.mp3$/i, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/^[\s.]+|[\s.]+$/g, '');
export const fileName = (name: string, startedAt: Date) => `${clean(name) || nameFor(startedAt)}.mp3`;

export function download(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Some browsers only start reading a moment later
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Asks where to put it, or downloads it where the browser can't ask. Returns the name it got, or null when it was cancelled. */
export async function saveFile(blob: Blob, file: string): Promise<string | null> {
  const page = window as SaveWindow;
  if (page.showSaveFilePicker) {
    try {
      // Under this id the browser remembers the folder from the last time
      const handle = await page.showSaveFilePicker({id: 'recordings', suggestedName: file, types: [{accept: {'audio/mpeg': ['.mp3']}, description: 'MP3 Audio'}]});
      const out = await handle.createWritable();
      await out.write(blob);
      await out.close();
      return handle.name;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return null;
    }
  }
  download(blob, file);
  return file;
}
