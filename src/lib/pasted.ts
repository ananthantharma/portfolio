/** A picture straight from the clipboard has no name of its own. */
function named(file: File) {
  if (file.name && !/^image\.\w+$/.test(file.name)) return file;
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const at = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${[now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.')}`;
  return new File([file], `Pasted ${at}.${file.name.split('.').pop() || file.type.split('/')[1] || 'png'}`, {type: file.type});
}

/**
 * What a paste brings: words or files. Copied cells come as words and as a picture of them, and then the words are
 * meant. A copied file comes with its name as words, and then the file is meant.
 */
export function readPaste(data: DataTransfer | null): {files: File[]; text: string} {
  const text = data?.getData('text/plain') || '';
  let files = Array.from(data?.files || []);
  // Some clipboards carry the picture only as an item
  if (!files.length) files = Array.from(data?.items || []).flatMap(item => (item.kind === 'file' && item.getAsFile()) || []);
  const isTheirNames = text.split(/\r?\n/).every(line => !line.trim() || files.some(file => line.trim().endsWith(file.name)));
  return files.length && isTheirNames ? {files: files.map(named), text: ''} : {files: [], text};
}
