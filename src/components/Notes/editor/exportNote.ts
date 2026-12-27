const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The note as a document Word can open; printing uses the same one. */
export function wordDocument(title: string, body: string) {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${escape(title)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;color:#17201a}h1{font-size:20pt}h2{font-size:16pt}h3{font-size:13pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #9aa79e;padding:4pt 6pt;vertical-align:top}th{background:#f1f5f2}blockquote{border-left:3pt solid #c9d6cd;margin-left:0;padding-left:10pt;color:#37413a}code,pre{font-family:Consolas,monospace;background:#f1f5f2}img{max-width:100%}</style></head><body>${body}</body></html>`;
}

export function downloadWord(title: string, html: string) {
  const link = document.createElement('a');
  // The mark at the start tells Word the text is UTF-8
  link.href = URL.createObjectURL(new Blob([`\ufeff${wordDocument(title || 'Note', html)}`], {type: 'application/msword'}));
  link.download = `${(title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'note'}.doc`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Opens the browser's print window for the note alone (it can save a PDF as well). */
export async function printNote(title: string, html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const page = frame.contentWindow;
  if (!page) return;
  page.document.open();
  page.document.write(wordDocument(title || 'Note', `${title ? `<h1>${escape(title)}</h1>` : ''}${html}`));
  page.document.close();
  // Pictures have to be there before the print window takes its copy
  await Promise.race([Promise.all(Array.from(page.document.images).map(img => img.decode().catch(() => undefined))), new Promise(resolve => setTimeout(resolve, 4000))]);
  page.focus();
  page.print();
  setTimeout(() => frame.remove(), 1000);
}
