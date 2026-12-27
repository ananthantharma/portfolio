/** Saves the whole chart as a picture, also what is out of sight. What is folded away or faded looks the same there. */
export async function savePicture(chart: HTMLElement, zoom: number, name: string) {
  const {toBlob} = await import('html-to-image');
  const {height, width} = chart.getBoundingClientRect();
  const blob = await toBlob(chart, {
    backgroundColor: '#ffffff',
    height: Math.ceil(height / zoom),
    // Twice its normal size, so that it stays sharp on a slide
    pixelRatio: 2,
    // As if it was looked at in its normal size
    style: Object.assign({} as Partial<CSSStyleDeclaration>, {zoom: '1'}),
    width: Math.ceil(width / zoom),
  });
  if (!blob) throw new Error('Nothing was drawn');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Org chart'}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
