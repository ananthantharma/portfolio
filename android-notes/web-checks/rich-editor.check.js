const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('assert');
const script = fs.readFileSync(require('path').join(__dirname, '../app/src/main/assets/rich-editor.js'), 'utf8');
const note = '<p class="lex-p" dir="ltr"><span style="color: rgb(220, 38, 38); white-space: pre-wrap;">Red words here</span></p>' +
  '<table><tbody><tr><td style="background-color: rgb(254, 243, 199);" colspan="2"><p>cell</p></td></tr></tbody></table>' +
  '<p><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" data-lexical-drawing="true" width="300"></p>' +
  '<ul class="lex-checklist"><li role="checkbox" tabindex="-1" aria-checked="true" value="1" class="lex-check lex-check-on">Done item</li></ul>' +
  '<p>Plain line</p>';
const page = `<!doctype html><html><head><meta charset="utf-8"><style>.lex-check{list-style:none;padding-left:1.7em}</style></head><body>
<div id="note" contenteditable="true">${note}</div>
<script>window.__log=[];window.NotesEditor={ready(h){__log.push(['ready',h])},changed(h){__log.push(['changed',h])},selection(s){window.__sel=JSON.parse(s)}};</script>
<script>${script}</script></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  let navigated = false; p.on('framenavigated', f => { if (f === p.mainFrame() && f.url() !== 'about:blank') navigated = true; });
  await p.setContent(page);
  const html = () => p.evaluate(() => window.editor.html());
  const ready = await p.evaluate(() => __log[0]);
  assert.equal(ready[0], 'ready'); assert.equal(ready[1], note, 'ready reports the note untouched');

  // Select "words" and make it bold
  await p.evaluate(() => { const t = document.querySelector('#note span').firstChild; const r = document.createRange(); r.setStart(t, 4); r.setEnd(t, 9);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await p.evaluate(() => editor.bold());
  let h = await html();
  assert.match(h, /<b>words<\/b>/, 'bold applied'); assert.match(h, /color: rgb\(220, 38, 38\)/, 'colour kept');
  assert.equal((await p.evaluate(() => __sel)).bold, true, 'toolbar told bold is on');

  // Type in the table cell
  await p.click('td p'); await p.keyboard.press('End'); await p.keyboard.type(' edited');
  h = await html();
  assert.match(h, /<td style="background-color: rgb\(254, 243, 199\);" colspan="2"><p>cell edited<\/p><\/td>/, 'cell edited, colour and span kept');

  // Untick the checklist item by tapping its box
  const box = await p.locator('li').boundingBox();
  await p.mouse.click(box.x + 8, box.y + box.height / 2);
  h = await html();
  assert.match(h, /aria-checked="false"/); assert.match(h, /class="lex-check"/); assert.doesNotMatch(h, /lex-check-on/);
  assert.match(h, /Done item/, 'text of the item kept');

  // Enter makes a paragraph; heading toggles
  await p.click('text=Plain line'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Next para');
  await p.evaluate(() => editor.heading('h1')); h = await html();
  assert.match(h, /<h1>Next para<\/h1>/, 'heading set');
  await p.evaluate(() => editor.heading('h1')); h = await html();
  assert.match(h, /<p>Next para<\/p>/, 'heading cleared');

  // Insert a link where nothing is selected; clicking it doesn't navigate
  await p.keyboard.press('End'); await p.keyboard.type(' ');
  await p.evaluate(() => editor.link('https://x.test/a?b=1&c=2', 'site'));
  h = await html(); assert.match(h, /<a href="https:\/\/x.test\/a\?b=1&amp;c=2">site<\/a>/, 'link inserted');
  await p.click('a'); assert.equal(navigated, false, 'link did not open');
  await p.evaluate(() => editor.unlink()); h = await html(); assert.doesNotMatch(h, /<a /, 'link removed');

  // Bullets
  await p.click('text=Plain line'); await p.evaluate(() => editor.bullets()); h = await html();
assert.match(h, /<ul><li>Plain line<\/li><\/ul>/, 'bullets');

  // The drawing is untouched, and typing reports changes to the app
  assert.match(h, /data-lexical-drawing="true" width="300"/);
  await p.waitForTimeout(400);
  const last = await p.evaluate(() => __log.filter(x => x[0] === 'changed').pop()[1]);
  assert.equal(last, h, 'app has the latest text');
  console.log('rich editor: all checks passed');
  fs.writeFileSync(require('path').join(require('os').tmpdir(), 'rich-editor-final.html'), h);
  await b.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
