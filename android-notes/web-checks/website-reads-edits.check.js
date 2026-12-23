const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const assert = require('assert');
const NM = path.join(__dirname, '../../node_modules');
const edited = fs.readFileSync(path.join(require('os').tmpdir(), 'rich-editor-final.html'), 'utf8');
const pkgs = ['lexical', ...fs.readdirSync(path.join(NM, '@lexical')).map(n => '@lexical/' + n).filter(p => fs.readdirSync(path.join(NM, p)).some(n => /\.dev\.mjs$/.test(n)))];
const map = {}; for (const p of pkgs) { const dir = path.join(NM, p); const f = fs.readdirSync(dir).find(n => /\.dev\.mjs$/.test(n)); map[p] = `http://local/nm/${p}/${f}`; }
(async () => {
  const b = await chromium.launch(); const page = await b.newPage();
  await page.route('http://local/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/nm/')) return r.fulfill({ path: path.join(NM, u.pathname.slice(4)), contentType: 'text/javascript' });
    r.fulfill({ contentType: 'text/html', body: `<!doctype html><script type="importmap">${JSON.stringify({ imports: map })}</script><body></body>` });
  });
  await page.goto('http://local/');
  const out = await page.evaluate(async (html) => {
    const L = await import('lexical'); const H = await import('@lexical/html'); const List = await import('@lexical/list');
    const T = await import('@lexical/table'); const R = await import('@lexical/rich-text'); const Link = await import('@lexical/link');
    // The website's colour rules (src/components/Notes/editor/styleImport.ts), copied as-is
    const KEEP = ['color', 'background-color', 'font-size', 'font-family'];
    const kept = el => !el.style ? '' : KEEP.map(p => { const v = el.style.getPropertyValue(p); return v ? `${p}: ${v};` : ''; }).join('');
    const styleMap = {}; for (const [tag, fn] of Object.entries(L.TextNode.importDOM() || {})) styleMap[tag] = n => { const imp = fn(n); if (!imp) return null;
      return { ...imp, conversion: el => { const out = imp.conversion(el); if (!out || out.forChild === undefined || out.after !== undefined || out.node !== null) return out;
        const extra = kept(el); if (!extra) return out; const fc = out.forChild; return { ...out, forChild: (c, p) => { const node = fc(c, p); if (L.$isTextNode(node)) node.setStyle(node.getStyle() + extra); return node; } }; } }; };
    const editor = L.createEditor({ html: { import: styleMap }, nodes: [R.HeadingNode, R.QuoteNode, List.ListNode, List.ListItemNode, Link.LinkNode, T.TableNode, T.TableRowNode, T.TableCellNode], onError: e => { throw e; } });
    const res = {};
    editor.update(() => {
      const dom = new DOMParser().parseFromString(html, 'text/html');
      const nodes = H.$generateNodesFromDOM(editor, dom);
      L.$getRoot().clear(); L.$insertNodes(nodes);
    }, { discrete: true });
    editor.getEditorState().read(() => {
      const all = [...L.$nodesOfType(List.ListItemNode)];
      res.checks = all.filter(n => n.getParent().getListType() === 'check').map(n => [n.getTextContent(), n.getChecked()]);
      res.bullets = all.filter(n => n.getParent().getListType() === 'bullet').map(n => n.getTextContent());
      res.cell = L.$nodesOfType(T.TableCellNode).map(c => [c.getTextContent(), c.getColSpan()]);
      res.bold = L.$nodesOfType(L.TextNode).filter(t => t.hasFormat('bold')).map(t => t.getTextContent());
      res.colour = L.$nodesOfType(L.TextNode).filter(t => /220, 38, 38/.test(t.getStyle())).map(t => t.getTextContent());
      res.paras = L.$getRoot().getChildren().map(n => n.getType());
    });
    return res;
  }, edited);
  console.log(JSON.stringify(out));
  assert.deepEqual(out.checks, [['Done item', false]], 'checklist item and its tick read back');
  assert.deepEqual(out.bullets, ['Plain line'], 'plain bullets stay a bullet list');
  assert.deepEqual(out.cell, [['cell edited', 2]], 'table cell text and span');
  assert.deepEqual(out.bold, ['words'], 'bold');
  assert.ok(out.colour.includes('Red ') && out.colour.includes('words'), 'colour kept on the text');
  console.log('website editor reads the edited note correctly');
  await b.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
