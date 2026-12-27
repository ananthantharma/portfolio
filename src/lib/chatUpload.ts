/** Browser side: store a chat attachment and return the reference to send to the AI routes. */
export async function uploadChatFile(file: File): Promise<string> {
  const ask = await fetch('/api/chat-files', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name: file.name}),
  });
  const slot = await ask.json().catch(() => ({}));
  if (!ask.ok || !slot.uploadUrl) throw new Error(slot.error || 'Could not get an upload address');
  const put = await fetch(slot.uploadUrl, {method: 'PUT', body: file, headers: {'Content-Type': file.type || 'application/octet-stream'}});
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  return slot.ref as string;
}
