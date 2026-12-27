'use client';
import {useEffect, useRef} from 'react';

import {askFirst, notify} from '../Notes/shell/feedback';

const CSS = `
#pfb-root *{box-sizing:border-box}
#pfb-root {
  --dg:#0C2721;--green:#66CC00;--lgreen:#C7E995;--ink:#1b2420;
  --blue-fill:#dbe9f8;--blue-stroke:#7aa9d6;--blue-ink:#1d4e79;
  --grn-fill:#d8efe2;--grn-stroke:#7cc4a0;--grn-ink:#1f6b4a;
  --gry-fill:#eceae3;--gry-stroke:#c2c0b6;--gry-ink:#4a4a44;
  --amb-fill:#f7eccf;--amb-stroke:#d8b65e;--amb-ink:#8a6a14;
  --pur-fill:#e2e0f5;--pur-stroke:#9b96d6;--pur-ink:#403a86;
  --red-fill:#f8e2dd;--red-stroke:#d69a8c;--red-ink:#9a3e2c;
  display:flex;flex-direction:column;height:100%;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
  color:var(--ink);background:#fff;position:fixed;inset:0;z-index:50;
}
#pfb-root header{background:var(--dg);color:#fff;padding:10px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;flex-shrink:0}
#pfb-root header h1{font-size:15px;margin:0;font-weight:600;letter-spacing:.3px}
#pfb-root header .tag{font-size:11px;color:var(--lgreen);font-weight:500}
#pfb-root .back-btn{display:flex;align-items:center;gap:5px;background:rgba(102,204,0,.15);color:var(--lgreen);border:1px solid rgba(102,204,0,.3);border-radius:7px;padding:5px 10px;font-size:12px;font-weight:500;cursor:pointer;text-decoration:none;transition:background .15s;white-space:nowrap;font-family:inherit}
#pfb-root .back-btn:hover{background:rgba(102,204,0,.28)}
#pfb-root .bar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-left:auto}
#pfb-root .bar .grp{display:flex;gap:4px;align-items:center;background:rgba(255,255,255,.08);padding:4px 6px;border-radius:7px}
#pfb-root .bar label{font-size:10.5px;color:#cfd6d1;text-transform:uppercase;letter-spacing:.4px}
#pfb-root button,#pfb-root select{font-family:inherit;font-size:12.5px;border:none;border-radius:6px;padding:6px 10px;cursor:pointer;background:#fff;color:var(--dg);font-weight:500}
#pfb-root button:hover{background:var(--lgreen)}
#pfb-root button.accent{background:var(--green);color:var(--dg);font-weight:600}
#pfb-root button.accent:hover{background:#7adb12}
#pfb-root button.ghost{background:rgba(255,255,255,.12);color:#fff}
#pfb-root button.ghost:hover{background:rgba(255,255,255,.25)}
#pfb-root select{padding:5px 8px}
#pfb-root .main{flex:1;display:flex;overflow:hidden}
#pfb-root .canvas-wrap{flex:1;overflow:auto;position:relative}
#pfb-root #canvas{position:relative;transform-origin:0 0}
#pfb-root svg.edges{position:absolute;inset:0;pointer-events:none;overflow:visible}
#pfb-root svg.edges g.edge-grp{pointer-events:auto}
#pfb-root .node{position:absolute;border-radius:12px;border:2px solid;padding:12px 14px;cursor:grab;user-select:none;box-shadow:0 1px 3px rgba(0,0,0,.08);transition:box-shadow .12s}
#pfb-root .node:active{cursor:grabbing}
#pfb-root .node.sel{box-shadow:0 0 0 3px var(--green),0 4px 10px rgba(0,0,0,.15)}
#pfb-root .node.multi-sel{box-shadow:0 0 0 2px #66CC00,0 0 0 4px rgba(102,204,0,.25)}
#pfb-root .node .ttl{font-weight:600;font-size:13.5px;line-height:1.25;pointer-events:none;text-align:center;white-space:pre-wrap}
#pfb-root .node .sub{font-size:11.5px;margin-top:3px;line-height:1.3;pointer-events:none;text-align:center;opacity:.92;white-space:pre-wrap}
#pfb-root .node .badge{position:absolute;top:-10px;right:-10px;font-size:17px;line-height:1;pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25));z-index:4}
#pfb-root .node.t-blue{background:var(--blue-fill);border-color:var(--blue-stroke);color:var(--blue-ink)}
#pfb-root .node.t-green{background:var(--grn-fill);border-color:var(--grn-stroke);color:var(--grn-ink)}
#pfb-root .node.t-grey{background:var(--gry-fill);border-color:var(--gry-stroke);color:var(--gry-ink)}
#pfb-root .node.t-amber{background:var(--amb-fill);border-color:var(--amb-stroke);color:var(--amb-ink)}
#pfb-root .node.t-purple{background:var(--pur-fill);border-color:var(--pur-stroke);color:var(--pur-ink)}
#pfb-root .node.t-red{background:var(--red-fill);border-color:var(--red-stroke);color:var(--red-ink)}
#pfb-root .node.t-start{background:var(--dg);border-color:var(--dg);color:#fff}
#pfb-root .node.shape-pill{border-radius:30px}
#pfb-root .port{position:absolute;width:13px;height:13px;border-radius:50%;background:#fff;border:2px solid var(--green);opacity:0;transition:opacity .1s;cursor:crosshair;z-index:5}
#pfb-root .node:hover .port{opacity:1}
#pfb-root .port.t{top:-7px;left:calc(50% - 6.5px)}
#pfb-root .port.b{bottom:-7px;left:calc(50% - 6.5px)}
#pfb-root .port.l{left:-7px;top:calc(50% - 6.5px)}
#pfb-root .port.r{right:-7px;top:calc(50% - 6.5px)}
#pfb-root .side{width:270px;background:#fff;border-left:1px solid #e3e6e1;display:flex;flex-direction:column;overflow-y:auto}
#pfb-root .side h2{font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:#7a8079;margin:16px 16px 8px}
#pfb-root .side .pad{padding:0 16px 12px}
#pfb-root .field{margin-bottom:10px}
#pfb-root .field label{display:block;font-size:11px;color:#666;margin-bottom:4px;font-weight:500}
#pfb-root .field input,#pfb-root .field textarea,#pfb-root .field select{width:100%;border:1px solid #d4d8d2;border-radius:7px;padding:7px 9px;font-size:13px;font-family:inherit;background:#fff;color:var(--ink)}
#pfb-root .field textarea{resize:vertical;min-height:46px}
#pfb-root .swatches{display:flex;gap:6px;flex-wrap:wrap}
#pfb-root .sw{width:30px;height:30px;border-radius:7px;cursor:pointer;border:2px solid transparent}
#pfb-root .sw.on{border-color:var(--dg)}
#pfb-root .empty{padding:30px 16px;text-align:center;color:#9aa099;font-size:12.5px;line-height:1.6}
#pfb-root .del{background:#f8e2dd;color:#9a3e2c}
#pfb-root .del:hover{background:#f3cfc6}
#pfb-root .zoom-ind{position:absolute;bottom:12px;left:12px;background:#fff;border:1px solid #e0e3df;border-radius:7px;padding:4px 10px;font-size:11.5px;color:#666;box-shadow:0 1px 4px rgba(0,0,0,.08)}
#pfb-root kbd{background:#eceae3;border-radius:4px;padding:1px 5px;font-size:10.5px;font-family:inherit}
#pfb-root .row2{display:flex;gap:8px}
#pfb-root .row2>*{flex:1}
#pfb-root svg.edges path.hit{pointer-events:stroke;cursor:move}
#pfb-root svg.edges .edge-grp:hover path.vis{filter:brightness(.7)}
#pfb-root .edge-grp.esel path.vis{filter:none}
#pfb-root .lasso{position:absolute;border:1.5px dashed #66CC00;background:rgba(102,204,0,.07);pointer-events:none;z-index:9}
/* Legend */
#pfb-legend{position:absolute;background:#fff;border:2px solid #0C2721;border-radius:10px;padding:10px 14px;box-shadow:0 2px 10px rgba(0,0,0,.12);z-index:20;cursor:grab;user-select:none;min-width:130px}
#pfb-legend:active{cursor:grabbing}
#pfb-legend .leg-hdr{font-weight:700;font-size:11px;color:#0C2721;letter-spacing:.5px;display:flex;align-items:center;justify-content:space-between;max-height:0;overflow:hidden;opacity:0;transition:max-height .2s ease,opacity .15s ease,margin-bottom .2s ease;margin-bottom:0}
#pfb-legend:hover .leg-hdr{max-height:40px;opacity:1;margin-bottom:8px}
#pfb-legend .leg-lay-btn{background:#eee;color:#555;border:none;border-radius:4px;padding:2px 7px;font-size:10px;cursor:pointer;font-weight:600}
#pfb-legend .leg-lay-btn.active{background:#66CC00;color:#0C2721}
#pfb-legend .leg-item{display:flex;align-items:center;gap:7px}
#pfb-legend .leg-swatch{width:14px;height:14px;border-radius:3px;border:1.5px solid #0C2721;flex-shrink:0}
#pfb-legend .leg-lbl{font-size:11.5px;color:#333;outline:none;min-width:40px;border-bottom:1px solid transparent;transition:border-color .1s}
#pfb-legend .leg-lbl:hover{border-bottom-color:#ccc}
#pfb-legend .leg-lbl:focus{border-bottom-color:#66CC00}
#pfb-legend .leg-remove{background:none;border:none;color:#bbb;cursor:pointer;font-size:14px;padding:0 0 0 2px;line-height:1;flex-shrink:0;opacity:0;transition:opacity .1s}
#pfb-legend .leg-item:hover .leg-remove{opacity:1}
#pfb-legend .leg-remove:hover{color:#b91c1c!important;background:none!important}
/* Overlay panels */
.pfb-overlay{position:fixed;inset:0;background:rgba(0,0,0,.25);z-index:9999}
.pfb-panel{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border:1px solid #e0e3df;border-radius:14px;padding:22px;z-index:10000;min-width:300px;max-width:600px;width:95%;box-shadow:0 12px 40px rgba(0,0,0,.18)}
.pfb-panel h3{margin:0 0 8px;font-size:15px;color:#0C2721;font-weight:700;font-family:-apple-system,sans-serif}
.pfb-panel p{margin:0 0 12px;font-size:12px;color:#666;line-height:1.5;font-family:-apple-system,sans-serif}
.pfb-panel textarea,.pfb-panel input[type=text]{width:100%;border:1px solid #d4d8d2;border-radius:8px;padding:10px;font-family:monospace;font-size:13px;resize:vertical;outline:none;color:#1b2420}
.pfb-panel textarea:focus,.pfb-panel input:focus{border-color:#66CC00}
.pfb-flow-item{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;margin:4px 0;background:#f5f7f5;border-radius:8px;cursor:pointer;font-size:13px;font-family:-apple-system,sans-serif;transition:background .1s}
.pfb-flow-item:hover{background:#e8f5d4}
.pfb-flow-item span{flex:1;font-weight:500;color:#1b2420}
.pfb-flow-item .pfb-del{background:#fee2e2;color:#b91c1c;border:none;border-radius:5px;padding:3px 9px;font-size:11px;cursor:pointer;font-family:inherit}
.pfb-flow-item .pfb-del:hover{background:#fecaca}
.pfb-btn-row{display:flex;gap:8px;margin-top:12px}
.pfb-btn-primary{flex:1;background:#66CC00;color:#0C2721;border:none;border-radius:8px;padding:10px;font-size:13px;font-weight:600;cursor:pointer;font-family:-apple-system,sans-serif}
.pfb-btn-primary:hover{background:#7adb12}
.pfb-cancel{background:#eceae3;color:#444;border:none;border-radius:8px;padding:10px 16px;font-size:12.5px;cursor:pointer;font-family:-apple-system,sans-serif}
.pfb-cancel:hover{background:#dddbd4}
.pfb-empty-msg{text-align:center;color:#9aa099;font-size:13px;padding:16px 0;font-family:-apple-system,sans-serif}
/* Hierarchy modal */
.hier-split{display:flex;gap:14px;margin-bottom:12px}
.hier-left{flex:0 0 200px;border:1px solid #e3e6e1;border-radius:8px;overflow-y:auto;max-height:280px;background:#fafafa}
.hier-left-hdr{font-size:10.5px;font-weight:600;color:#666;text-transform:uppercase;letter-spacing:.4px;padding:8px 10px 4px;border-bottom:1px solid #e3e6e1}
.hier-node-row{display:flex;align-items:center;gap:7px;padding:5px 10px;cursor:pointer;font-size:12px;color:#333;transition:background .1s;border-radius:5px;margin:2px 4px}
.hier-node-row:hover{background:#e8f5d4}
.hier-node-row.used{color:#aaa;font-style:italic}
.hier-node-swatch{width:10px;height:10px;border-radius:2px;flex-shrink:0;border:1px solid rgba(0,0,0,.15)}
.hier-root-badge{font-size:9px;background:#66CC00;color:#0C2721;border-radius:3px;padding:1px 4px;font-weight:700;margin-left:auto}
.hier-right{flex:1;display:flex;flex-direction:column;gap:8px}
.hier-tip{font-size:11px;color:#888;line-height:1.5;margin:0}
#pfb-root button:disabled{opacity:.4;cursor:default}
#pfb-root button:disabled:hover{background:#fff}
/* Word-style outline editor */
.ol-toolbar{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.ol-toolbar button{background:#eceae3;color:#333;border:none;border-radius:7px;padding:7px 11px;font-size:12.5px;cursor:pointer;font-family:-apple-system,sans-serif;font-weight:500;display:flex;align-items:center;gap:4px}
.ol-toolbar button:hover{background:#dcdad3}
.ol-toolbar button:disabled{opacity:.4;cursor:default;background:#eceae3}
.ol-rows{border:1px solid #e3e6e1;border-radius:9px;max-height:340px;overflow-y:auto;padding:6px;background:#fafafa}
.ol-row{display:flex;align-items:center;gap:8px;padding:5px 7px;border-radius:7px;cursor:pointer;border:1.5px solid transparent}
.ol-row.sel{background:#fff;border-color:#66CC00;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.ol-row:hover{background:#fff}
.ol-bullet{width:7px;height:7px;border-radius:50%;background:#9aa099;flex-shrink:0}
.ol-sw{width:18px;height:18px;border-radius:5px;border:1.5px solid rgba(0,0,0,.18);cursor:pointer;flex-shrink:0;position:relative}
.ol-title{flex:1;border:none;background:none;font-size:13.5px;font-family:-apple-system,sans-serif;color:#1b2420;outline:none;padding:3px 2px;min-width:40px;border-bottom:1.5px solid transparent}
.ol-title:focus{border-bottom-color:#66CC00}
.ol-pop{position:absolute;top:24px;left:0;background:#fff;border:1px solid #ccc;border-radius:8px;padding:6px;display:flex;gap:4px;z-index:10003;box-shadow:0 4px 14px rgba(0,0,0,.18)}
.ol-pop-sw{width:22px;height:22px;border-radius:5px;cursor:pointer;border:2px solid transparent}
.ol-pop-sw:hover{border-color:#0C2721}
.ol-hint{font-size:11px;color:#888;margin:10px 0 0;line-height:1.6}
.ol-hint kbd{background:#eceae3;border-radius:4px;padding:1px 5px;font-size:10px;font-family:-apple-system,sans-serif}
.ol-arrange{display:flex;align-items:center;gap:7px;font-size:12px;color:#444;margin-top:10px;font-family:-apple-system,sans-serif;cursor:pointer;user-select:none}
.ol-empty{padding:24px;text-align:center;color:#9aa099;font-size:12.5px}
`;

const HTML = `
<header>
  <a href="/notes" class="back-btn" title="Back to Notes">← Notes</a>
  <h1>Process Flow Builder</h1>
  <span class="tag">VISIO-STYLE EDITOR</span>
  <div class="bar">
    <div class="grp">
      <label>Add</label>
      <button class="accent" id="addNode">+ Box</button>
      <button class="ghost" id="hierarchyBtn" title="Edit the flow as a Word-style outline">📝 Outline</button>
    </div>
    <div class="grp">
      <button class="ghost" id="undo" title="Undo (Ctrl+Z)" disabled>↶ Undo</button>
      <button class="ghost" id="redo" title="Redo (Ctrl+Shift+Z)" disabled>↷ Redo</button>
    </div>
    <div class="grp">
      <label>Layout</label>
      <select id="dir"><option value="TB">Vertical ↓</option><option value="LR">Horizontal →</option></select>
      <select id="wrap" title="Boxes per row before wrapping">
        <option value="0">No limit</option><option value="2">Wrap 2</option><option value="3">Wrap 3</option>
        <option value="4" selected>Wrap 4</option><option value="5">Wrap 5</option><option value="6">Wrap 6</option>
        <option value="8">Wrap 8</option><option value="10">Wrap 10</option><option value="custom">Custom…</option>
      </select>
      <input id="wrapCustom" type="number" min="1" max="50" value="4" title="Custom wrap"
        style="display:none;width:56px;border:none;border-radius:6px;padding:5px 8px;font-family:inherit;font-size:12.5px">
      <button id="autoLayout">Auto-arrange</button>
    </div>
    <div class="grp">
      <button id="zoomOut">−</button><button id="zoomIn">+</button><button id="fit">Fit</button>
    </div>
    <div class="grp">
      <label>Canvas</label>
      <input type="color" id="canvasBgPicker" value="#ffffff" title="Canvas background colour"
        style="height:28px;width:34px;padding:2px;border-radius:5px;border:none;cursor:pointer;background:none">
    </div>
    <div class="grp">
      <button class="ghost" id="legendBtn" title="Toggle colour legend">🗓 Legend</button>
      <button class="ghost" id="saveLocal" title="Save to your account">💾 Save</button>
      <button class="ghost" id="loadLocal" title="Load a saved flow">📂 Load</button>
      <button class="ghost" id="downloadJson" title="Download JSON">↓ JSON</button>
      <button class="ghost" id="importJson" title="Import JSON">↑ Import</button>
      <button class="ghost" id="png">PNG</button>
      <button class="ghost" id="clear">Clear</button>
    </div>
  </div>
</header>
<div class="main">
  <div class="canvas-wrap" id="cw">
    <div id="canvas"><svg class="edges" id="edges"></svg></div>
    <div class="zoom-ind" id="zi">100%</div>
  </div>
  <aside class="side" id="side"><div id="inspector"></div></aside>
</div>
`;

// Embedded mode: the builder opens over another page (e.g. a vendor's org chart),
// starts from the caller's data, and saves back to the caller instead of named flows.
export interface ProcessFlowEmbed {
  title: string;
  tag?: string;
  initialData?: unknown;
  autoArrange?: boolean;
  startWithOutline?: boolean;
  onSave: (data: unknown, png: Blob | null) => Promise<void>;
  onClose: () => void;
  // Windowed mode: the caller hosts the builder in a window and can let it fill the screen
  windowed?: boolean;
  startMaximized?: boolean;
  onToggleMaximize?: (maximized: boolean) => void;
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildHtml(embed?: ProcessFlowEmbed) {
  if (!embed) return HTML;
  return HTML.replace(
    '<a href="/notes" class="back-btn" title="Back to Notes">← Notes</a>',
    '<button class="back-btn" id="pfbClose" type="button" title="Close without saving">✕ Close</button>' +
      (embed.windowed
        ? `<button class="back-btn" id="pfbMaximize" type="button">${embed.startMaximized ? '⤡ Exit full screen' : '⤢ Full screen'}</button>`
        : ''),
  )
    .replace('<h1>Process Flow Builder</h1>', `<h1>${escapeHtml(embed.title)}</h1>`)
    .replace('<span class="tag">VISIO-STYLE EDITOR</span>', `<span class="tag">${escapeHtml(embed.tag || 'EDITOR')}</span>`)
    .replace(
      '<button class="ghost" id="saveLocal"',
      '<button class="accent" id="saveEmbed" type="button">Save to notebook</button><button class="ghost" id="saveLocal" style="display:none"',
    )
    .replace('<button class="ghost" id="loadLocal"', '<button class="ghost" id="loadLocal" style="display:none"');
}

export default function ProcessFlowBuilder({embed}: {embed?: ProcessFlowEmbed} = {}) {
  const initRef = useRef(false);
  const embedRef = useRef(embed);
  embedRef.current = embed;
  const rootRef = useRef<HTMLDivElement>(null);
  const htmlRef = useRef<string>();
  if (htmlRef.current === undefined) htmlRef.current = buildHtml(embed);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    // The builder owns this markup: inject it here (not via dangerouslySetInnerHTML) so a
    // parent re-render can never swap the DOM out from under the handlers bound below
    rootRef.current!.innerHTML = htmlRef.current!;

    const styleEl = document.createElement('style');
    styleEl.id = 'pfb-styles';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);

    // ── Types ──────────────────────────────────────────────────────────────
    type Node = {
      id: string; x: number; y: number; w: number; h: number;
      title: string; sub: string; theme: string; shape: string;
      badge: string; border: string; font: string;
    };
    type Edge = {
      id: string; from: string; to: string;
      fromSide: string|null; toSide: string|null;
      label: string; color?: string; style?: string;
      midX?: number; midY?: number; // manual route offset (middle segment position)
    };
    type LegendState = {
      visible: boolean; x: number; y: number; layout: 'V'|'H';
      labels: Record<string,string>; hidden: string[];
    };
    type AppState = {
      nodes: Node[]; edges: Edge[]; dir: string; wrap: number;
      legend: LegendState; canvasBg: string;
    };

    // ── Constants ──────────────────────────────────────────────────────────
    const THEMES = [
      {k:'start',name:'Start / End'},{k:'blue',name:'Process Step'},
      {k:'green',name:'Approved'},{k:'grey',name:'Note / Neutral'},
      {k:'amber',name:'Caution'},{k:'purple',name:'Decision'},{k:'red',name:'Issue / Stop'},
    ];
    const SWATCH: Record<string,string> = {
      start:'#0C2721',blue:'#dbe9f8',green:'#d8efe2',
      grey:'#eceae3',amber:'#f7eccf',purple:'#e2e0f5',red:'#f8e2dd',
    };
    const BADGES = [
      {v:'',name:'None'},{v:'⭐',name:'Star'},{v:'🚩',name:'Flag'},{v:'⚠️',name:'Warning'},
      {v:'🔑',name:'Key step'},{v:'✅',name:'Done'},{v:'🔴',name:'Critical'},
      {v:'⏱️',name:'Time-sensitive'},{v:'💲',name:'Cost'},{v:'📌',name:'Pin'},
      {v:'❗',name:'Important'},{v:'🔒',name:'Locked'},
    ];
    const defaultLegend = (): LegendState => ({
      visible:false,x:20,y:20,layout:'V',
      labels:Object.fromEntries(THEMES.map(t=>[t.k,t.name])),
      hidden:[],
    });

    // ── State ──────────────────────────────────────────────────────────────
    let state: AppState = {nodes:[],edges:[],dir:'TB',wrap:4,legend:defaultLegend(),canvasBg:'#ffffff'};
    // FIX: explicit Map so loadState never has stale DOM lookups
    const nodeEls = new Map<string, HTMLDivElement>();
    let selNodes = new Set<string>(); // multi-select: node IDs
    let selEdge: string|null = null;  // single selected edge
    let idc=1, edgeId=1, zoom=1;
    let currentFlowId: string|null = null;   // Mongo _id of the flow currently loaded/saved, if any
    let currentFlowName: string|null = null;

    const canvas = document.getElementById('canvas') as HTMLDivElement;
    const svg    = document.getElementById('edges') as unknown as SVGSVGElement;
    const cw     = document.getElementById('cw') as HTMLDivElement;

    // ── Node creation ──────────────────────────────────────────────────────
    function makeNode(opts: Partial<Node>={}): Node {
      const base = {id:'n'+idc++,x:80,y:80,w:210,h:74,title:'New step',sub:'',theme:'blue',shape:'rect',badge:'',border:'',font:''};
      if (opts.id) {
        // Explicit ID provided (e.g. seed) — ensure idc stays ahead
        const num = +opts.id.replace(/\D/g,'');
        if (!isNaN(num) && num >= idc) idc = num+1;
        // Override base id with the given one
        base.id = opts.id;
      }
      const n: Node = {...base, ...opts, id: base.id};
      state.nodes.push(n);
      return n;
    }

    // ── Build / update node element ────────────────────────────────────────
    function nodeEl(n: Node): HTMLDivElement {
      let el = nodeEls.get(n.id);
      if (!el) {
        el = document.createElement('div');
        el.id = n.id;
        el.innerHTML =
          `<div class="inner"><div class="ttl"></div><div class="sub"></div></div>`+
          `<span class="badge"></span>`+
          `<span class="port t" data-d="t"></span><span class="port b" data-d="b"></span>`+
          `<span class="port l" data-d="l"></span><span class="port r" data-d="r"></span>`;
        canvas.appendChild(el);
        nodeEls.set(n.id, el);
        bindNode(el, n);
      }
      const inSel = selNodes.has(n.id);
      el.className =
        'node t-'+n.theme+(n.shape==='pill'?' shape-pill':'')+
        (inSel && selNodes.size===1?' sel':inSel?' multi-sel':'');
      el.style.cssText =
        `left:${n.x}px;top:${n.y}px;width:${n.w}px;`+
        (n.border?`border-color:${n.border};`:'')+
        (n.font?`font-family:${n.font};`:'');
      (el.querySelector('.ttl') as HTMLElement).textContent = n.title;
      const sub = el.querySelector('.sub') as HTMLElement;
      sub.textContent = n.sub||''; sub.style.display = n.sub?'block':'none';
      const badge = el.querySelector('.badge') as HTMLElement;
      badge.textContent = n.badge||''; badge.style.display = n.badge?'block':'none';
      requestAnimationFrame(()=>{ if (el) n.h = el.offsetHeight; });
      return el;
    }

    function updateSelClasses() {
      state.nodes.forEach(n=>{
        const el=nodeEls.get(n.id); if (!el) return;
        const inSel=selNodes.has(n.id);
        el.className=
          'node t-'+n.theme+(n.shape==='pill'?' shape-pill':'')+
          (inSel&&selNodes.size===1?' sel':inSel?' multi-sel':'');
      });
    }

    // ── Full render ────────────────────────────────────────────────────────
    function render() {
      state.nodes.forEach(nodeEl);
      // Remove DOM for deleted nodes
      nodeEls.forEach((el,id)=>{
        if (!state.nodes.find(n=>n.id===id)){el.remove();nodeEls.delete(id);}
      });
      drawEdges();
      renderLegend();
      inspector();
      sizeCanvas();
    }

    // ── Undo / Redo history ────────────────────────────────────────────────
    const history: string[] = [];
    const redo: string[] = [];
    const HISTORY_CAP = 80;
    let dirty=false;
    function snapshot(){
      dirty=true;
      history.push(JSON.stringify(state));
      if (history.length>HISTORY_CAP) history.shift();
      redo.length=0;
      updateUndoBtns();
    }
    function updateUndoBtns(){
      const u=document.getElementById('undo') as HTMLButtonElement|null;
      const r=document.getElementById('redo') as HTMLButtonElement|null;
      if (u) u.disabled=history.length===0;
      if (r) r.disabled=redo.length===0;
    }
    function applyState(obj: AppState){
      nodeEls.forEach(el=>el.remove());nodeEls.clear();
      document.getElementById('pfb-legend')?.remove();
      const leg=obj.legend||defaultLegend();if(!leg.hidden)leg.hidden=[];
      state={...obj,legend:leg,canvasBg:obj.canvasBg||'#ffffff'};
      idc = state.nodes.length?Math.max(...state.nodes.map(n=>{const m=n.id.match(/\d+$/);return m?+m[0]:0;}))+1:1;
      edgeId = state.edges.length?Math.max(...state.edges.map(e=>{const m=e.id.match(/\d+$/);return m?+m[0]:0;}))+1:1;
      cw.style.background=state.canvasBg;
      (document.getElementById('canvasBgPicker') as HTMLInputElement).value=state.canvasBg;
      selNodes.clear();selEdge=null;
      render();
    }
    function undo(){
      if (!history.length) return;
      redo.push(JSON.stringify(state));
      applyState(JSON.parse(history.pop()!));
      updateUndoBtns();
    }
    function redoAction(){
      if (!redo.length) return;
      history.push(JSON.stringify(state));
      applyState(JSON.parse(redo.pop()!));
      updateUndoBtns();
    }

    // ── Geometry ───────────────────────────────────────────────────────────
    function port(n: Node, side: string){
      const {x,y,w,h}=n;
      if (side==='t') return {x:x+w/2,y};
      if (side==='b') return {x:x+w/2,y:y+h};
      if (side==='l') return {x,y:y+h/2};
      return {x:x+w,y:y+h/2};
    }
    function autoSides(a: Node, b: Node): [string,string] {
      const dx=(b.x+b.w/2)-(a.x+a.w/2), dy=(b.y+b.h/2)-(a.y+a.h/2);
      if (Math.abs(dy)>=Math.abs(dx)) return dy>=0?['b','t']:['t','b'];
      return dx>=0?['r','l']:['l','r'];
    }
    function stub(p:{x:number;y:number},s:string,o:number){
      if (s==='t') return {x:p.x,y:p.y-o};
      if (s==='b') return {x:p.x,y:p.y+o};
      if (s==='l') return {x:p.x-o,y:p.y};
      return {x:p.x+o,y:p.y};
    }
    function orthPath(p1:{x:number;y:number},s1:string,p2:{x:number;y:number},s2:string,ovX?:number,ovY?:number){
      const off=22,e1=stub(p1,s1,off),e2=stub(p2,s2,off);
      const mx=ovX!=null?ovX:(e1.x+e2.x)/2,my=ovY!=null?ovY:(e1.y+e2.y)/2;
      let pts=[p1,e1];
      if (s1==='b'||s1==='t') pts.push({x:e1.x,y:my},{x:e2.x,y:my});
      else                     pts.push({x:mx,y:e1.y},{x:mx,y:e2.y});
      pts.push(e2,p2);
      return 'M'+pts.map(p=>p.x+','+p.y).join(' L');
    }

    // ── Parse path segments (for crossing detection) ───────────────────────
    function parsePathPts(d: string):{x:number;y:number}[]{
      return (d.match(/[ML]\s*[\d.,-]+\s*[\d.,-]+/g)||[]).map(cmd=>{
        const parts=cmd.slice(1).trim().split(/[\s,]+/);
        return {x:+parts[0],y:+parts[1]};
      });
    }

    // ── Edge crossing bridge rendering ─────────────────────────────────────
    function drawBridges(pathData:{d:string;color:string;order:number}[]){
      const R=8; // bridge radius
      interface Crossing{x:number;y:number;underColor:string}
      const crossings:Crossing[]=[];

      for (let ai=0;ai<pathData.length;ai++){
        for (let bi=ai+1;bi<pathData.length;bi++){
          const ptA=parsePathPts(pathData[ai].d);
          const ptB=parsePathPts(pathData[bi].d);
          for (let i=0;i<ptA.length-1;i++){
            for (let j=0;j<ptB.length-1;j++){
              const a1=ptA[i],a2=ptA[i+1],b1=ptB[j],b2=ptB[j+1];
              const aH=Math.abs(a1.y-a2.y)<1;
              const bH=Math.abs(b1.y-b2.y)<1;
              if (aH===bH) continue; // both H or both V, no crossing
              const hSeg=aH?{x1:Math.min(a1.x,a2.x),x2:Math.max(a1.x,a2.x),y:a1.y}
                            :{x1:Math.min(b1.x,b2.x),x2:Math.max(b1.x,b2.x),y:b1.y};
              const vSeg=aH?{y1:Math.min(b1.y,b2.y),y2:Math.max(b1.y,b2.y),x:b1.x}
                            :{y1:Math.min(a1.y,a2.y),y2:Math.max(a1.y,a2.y),x:a1.x};
              if (vSeg.x>hSeg.x1+2&&vSeg.x<hSeg.x2-2&&hSeg.y>vSeg.y1+2&&hSeg.y<vSeg.y2-2){
                // "under" is the H segment's edge (the one drawn first = lower z)
                crossings.push({
                  x:vSeg.x,y:hSeg.y,
                  underColor: aH ? pathData[ai].color : pathData[bi].color,
                });
              }
            }
          }
        }
      }

      crossings.forEach(({x,y,underColor:_})=>{
        // White gap on the horizontal (under) line
        const gap=document.createElementNS('http://www.w3.org/2000/svg','rect');
        gap.setAttribute('x',String(x-R)); gap.setAttribute('y',String(y-4));
        gap.setAttribute('width',String(R*2)); gap.setAttribute('height','8');
        gap.setAttribute('fill','white'); gap.setAttribute('stroke','none');
        gap.style.pointerEvents='none';
        svg.appendChild(gap);
        // Small arc for the "over" (vertical) line
        const arc=document.createElementNS('http://www.w3.org/2000/svg','path');
        arc.setAttribute('d',`M${x},${y-R} A${R},${R} 0 0,1 ${x},${y+R}`);
        arc.setAttribute('fill','none'); arc.setAttribute('stroke','#5a6159');
        arc.setAttribute('stroke-width','2'); arc.style.pointerEvents='none';
        svg.appendChild(arc);
      });
    }

    // ── Draw edges ─────────────────────────────────────────────────────────
    function drawEdges(){
      const usedColors=new Set<string>();
      state.edges.forEach(e=>usedColors.add(e.color||'#5a6159'));
      usedColors.add('#66CC00');
      let defs='<defs>';
      usedColors.forEach(c=>{
        const id='arr-'+c.replace('#','');
        defs+=`<marker id="${id}" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${c}"/></marker>`;
      });
      defs+='</defs>';
      svg.innerHTML=defs;

      const pathData:{d:string;color:string;order:number}[]=[];

      state.edges.forEach((e,order)=>{
        const a=state.nodes.find(n=>n.id===e.from);
        const b=state.nodes.find(n=>n.id===e.to);
        if (!a||!b) return;
        let sA=e.fromSide,sB=e.toSide;
        if (!sA||!sB){const s=autoSides(a,b);sA=s[0];sB=s[1];}
        const p1=port(a,sA!),p2=port(b,sB!);
        const d=orthPath(p1,sA!,p2,sB!,e.midX,e.midY);
        const isSel=selEdge===e.id;
        const ec=isSel?'#66CC00':(e.color||'#5a6159');
        pathData.push({d,color:ec,order});
        const markId='arr-'+ec.replace('#','');
        const sw=e.style==='thick'?'4':'2';
        const da=e.style==='dashed'?'8 4':e.style==='dotted'?'2 4':'';

        // ── Geometry of the middle segment (for handle + label placement) ──
        const off=22,m1=stub(p1,sA!,off),m2=stub(p2,sB!,off);
        const vertFirst=sA==='b'||sA==='t';
        const segY=e.midY!=null?e.midY:(m1.y+m2.y)/2;
        const segX=e.midX!=null?e.midX:(m1.x+m2.x)/2;
        const handle={x:vertFirst?(m1.x+m2.x)/2:segX, y:vertFirst?segY:(m1.y+m2.y)/2};

        const g=document.createElementNS('http://www.w3.org/2000/svg','g');
        g.setAttribute('class','edge-grp'+(isSel?' esel':''));
        const hit=document.createElementNS('http://www.w3.org/2000/svg','path');
        hit.setAttribute('d',d);hit.setAttribute('fill','none');
        hit.setAttribute('stroke','transparent');hit.setAttribute('stroke-width','14');
        hit.setAttribute('class','hit');
        hit.addEventListener('mousedown',ev=>startEdgeDrag(e,sA!,ev as MouseEvent));
        const pth=document.createElementNS('http://www.w3.org/2000/svg','path');
        pth.setAttribute('d',d);pth.setAttribute('fill','none');
        pth.setAttribute('stroke',ec);pth.setAttribute('stroke-width',sw);
        pth.setAttribute('marker-end',`url(#${markId})`);pth.setAttribute('class','vis');
        if (da) pth.setAttribute('stroke-dasharray',da);
        g.appendChild(hit);g.appendChild(pth);

        // Drag handle (only on the selected edge) to make the line obviously movable
        if (isSel){
          const h=document.createElementNS('http://www.w3.org/2000/svg','circle');
          h.setAttribute('cx',String(handle.x));h.setAttribute('cy',String(handle.y));
          h.setAttribute('r','6');h.setAttribute('fill','#fff');
          h.setAttribute('stroke','#66CC00');h.setAttribute('stroke-width','2.5');
          (h as unknown as SVGElement).style.cursor='move';
          h.addEventListener('mousedown',ev=>startEdgeDrag(e,sA!,ev as MouseEvent));
          g.appendChild(h);
        }

        if (e.label){
          const mid=handle;const tw=e.label.length*6.6+12;
          const r=document.createElementNS('http://www.w3.org/2000/svg','rect');
          r.setAttribute('x',String(mid.x-tw/2));r.setAttribute('y',String(mid.y-9));
          r.setAttribute('width',String(tw));r.setAttribute('height','18');r.setAttribute('rx','5');
          r.setAttribute('fill','#fff');r.setAttribute('stroke',isSel?'#66CC00':'#d9ddd6');
          r.style.cursor='pointer';
          r.addEventListener('click',ev=>{ev.stopPropagation();selEdge=e.id;selNodes.clear();render();});
          const t=document.createElementNS('http://www.w3.org/2000/svg','text');
          t.textContent=e.label;t.setAttribute('x',String(mid.x));t.setAttribute('y',String(mid.y+4));
          t.setAttribute('text-anchor','middle');t.setAttribute('font-size','11.5');
          t.setAttribute('font-family','sans-serif');t.setAttribute('fill','#3a403a');
          g.appendChild(r);g.appendChild(t);
        }
        svg.appendChild(g);
      });

      // Crossing bridges
      drawBridges(pathData);
    }

    // ── Canvas sizing ──────────────────────────────────────────────────────
    function sizeCanvas(){
      let mx=800,my=600;
      state.nodes.forEach(n=>{mx=Math.max(mx,n.x+n.w+120);my=Math.max(my,n.y+n.h+120);});
      canvas.style.width=mx+'px';canvas.style.height=my+'px';
      svg.setAttribute('width',String(mx));svg.setAttribute('height',String(my));
    }

    // ── Bind drag to node ──────────────────────────────────────────────────
    function bindNode(el: HTMLDivElement, n: Node){
      el.addEventListener('mousedown', ev=>{
        const tgt=ev.target as HTMLElement;
        if (tgt.classList.contains('port')){startEdge(n,tgt.dataset.d!,ev);return;}
        ev.stopPropagation();

        // Multi-select logic
        if (ev.shiftKey){
          if (selNodes.has(n.id)) selNodes.delete(n.id);
          else selNodes.add(n.id);
          selEdge=null;
          updateSelClasses();
          inspector();
        } else {
          if (!selNodes.has(n.id)){
            selNodes.clear();selNodes.add(n.id);selEdge=null;
            updateSelClasses();
            inspector();
          }
          // Drag all selected nodes together
          const sx=ev.clientX,sy=ev.clientY;
          const snapshots=[...selNodes].map(id=>{
            const nd=state.nodes.find(n=>n.id===id)!;
            return {nd,ox:nd.x,oy:nd.y};
          });
          let moved=false;
          function mv(e: MouseEvent){
            if(!moved){snapshot();}
            moved=true;
            const dx=Math.round((e.clientX-sx)/zoom/10)*10;
            const dy=Math.round((e.clientY-sy)/zoom/10)*10;
            snapshots.forEach(({nd,ox,oy})=>{
              nd.x=Math.max(0,ox+dx);nd.y=Math.max(0,oy+dy);
              const el=nodeEls.get(nd.id);
              if (el){el.style.left=nd.x+'px';el.style.top=nd.y+'px';}
            });
            drawEdges();
          }
          function up(){
            document.removeEventListener('mousemove',mv);
            document.removeEventListener('mouseup',up);
            if (moved) sizeCanvas();
          }
          document.addEventListener('mousemove',mv);
          document.addEventListener('mouseup',up);
        }
      });
    }

    // ── Edge drag from port ────────────────────────────────────────────────
    function startEdge(n: Node, side: string, ev: MouseEvent){
      ev.stopPropagation();ev.preventDefault();
      const p1=port(n,side);
      const pth=document.createElementNS('http://www.w3.org/2000/svg','path');
      pth.setAttribute('stroke','#66CC00');pth.setAttribute('stroke-width','2.5');
      pth.setAttribute('fill','none');pth.setAttribute('stroke-dasharray','5 4');
      svg.appendChild(pth);
      function mv(e: MouseEvent){
        const r=canvas.getBoundingClientRect();
        pth.setAttribute('d',`M${p1.x},${p1.y} L${(e.clientX-r.left)/zoom},${(e.clientY-r.top)/zoom}`);
      }
      function up(e: MouseEvent){
        document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);
        pth.remove();
        const tgt=(document.elementFromPoint(e.clientX,e.clientY) as HTMLElement)?.closest('.node') as HTMLElement|null;
        if (tgt&&tgt.id!==n.id){
          const portEl=document.elementFromPoint(e.clientX,e.clientY) as HTMLElement;
          const toSide=portEl?.classList.contains('port')?portEl.dataset.d!:'t';
          snapshot();
          state.edges.push({id:'e'+edgeId++,from:n.id,to:tgt.id,fromSide:side,toSide,label:''});
          render();
        }
      }
      document.addEventListener('mousemove',mv);document.addEventListener('mouseup',up);
    }

    // ── Drag an edge to manually route it (move its middle segment) ────────
    function startEdgeDrag(e: Edge, sA: string, ev: MouseEvent){
      ev.stopPropagation();ev.preventDefault();
      const startX=ev.clientX,startY=ev.clientY;
      const vertFirst=sA==='b'||sA==='t';
      let dragged=false;
      function mv(me: MouseEvent){
        if (!dragged && Math.abs(me.clientX-startX)+Math.abs(me.clientY-startY)<4) return;
        if (!dragged){
          snapshot();
          dragged=true;
          // Pin sides so the route stays stable while dragging
          if (!e.fromSide||!e.toSide){
            const a=state.nodes.find(n=>n.id===e.from),b=state.nodes.find(n=>n.id===e.to);
            if (a&&b){const s=autoSides(a,b);e.fromSide=s[0];e.toSide=s[1];}
          }
        }
        const r=canvas.getBoundingClientRect();
        const cx=(me.clientX-r.left)/zoom,cy=(me.clientY-r.top)/zoom;
        if (vertFirst) e.midY=Math.round(cy/10)*10;
        else           e.midX=Math.round(cx/10)*10;
        drawEdges();
      }
      function up(){
        document.removeEventListener('mousemove',mv);
        document.removeEventListener('mouseup',up);
        if (!dragged){selEdge=e.id;selNodes.clear();render();}
        else sizeCanvas();
      }
      document.addEventListener('mousemove',mv);
      document.addEventListener('mouseup',up);
    }

    // ── Lasso selection ────────────────────────────────────────────────────
    function startLasso(startEv: MouseEvent){
      const r0=canvas.getBoundingClientRect();
      const sx=(startEv.clientX-r0.left)/zoom;
      const sy=(startEv.clientY-r0.top)/zoom;
      const lasso=document.createElement('div');
      lasso.className='lasso';
      canvas.appendChild(lasso);
      function mv(e: MouseEvent){
        const r=canvas.getBoundingClientRect();
        const cx=(e.clientX-r.left)/zoom,cy=(e.clientY-r.top)/zoom;
        lasso.style.left=Math.min(sx,cx)+'px';lasso.style.top=Math.min(sy,cy)+'px';
        lasso.style.width=Math.abs(cx-sx)+'px';lasso.style.height=Math.abs(cy-sy)+'px';
      }
      function up(e: MouseEvent){
        document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);
        const r=canvas.getBoundingClientRect();
        const cx=(e.clientX-r.left)/zoom,cy=(e.clientY-r.top)/zoom;
        const lx=Math.min(sx,cx),ly=Math.min(sy,cy),lw=Math.abs(cx-sx),lh=Math.abs(cy-sy);
        lasso.remove();
        if (lw>6||lh>6){
          if (!e.shiftKey) selNodes.clear();
          state.nodes.forEach(n=>{
            if (n.x+n.w>lx&&n.x<lx+lw&&n.y+n.h>ly&&n.y<ly+lh) selNodes.add(n.id);
          });
          selEdge=null;
          render();
        }
      }
      document.addEventListener('mousemove',mv);
      document.addEventListener('mouseup',up);
    }

    // ── Canvas click → deselect or lasso ──────────────────────────────────
    cw.addEventListener('mousedown', e=>{
      const t=e.target as HTMLElement;
      if (t===cw||t===canvas||(t as unknown)===svg){
        if (!e.shiftKey){selNodes.clear();selEdge=null;updateSelClasses();inspector();}
        startLasso(e);
      }
    });

    // ── Inspector ──────────────────────────────────────────────────────────
    function inspector(){
      const ins=document.getElementById('inspector') as HTMLElement;
      if (selEdge){
        const e=state.edges.find(x=>x.id===selEdge);
        if (e){inspectEdge(e);return;}
      }
      if (selNodes.size===0){
        ins.innerHTML=`<div class="empty">Click a box to edit it.<br>Drag a green dot → another box to connect.<br><br>
          <b>Drag any line</b> to move its route and lay it out neatly.<br><br>
          <b>Shift+click</b> or <b>drag on empty space</b> to select multiple.<br>
          <kbd>Del</kbd> removes selected items.</div>`;
        return;
      }
      if (selNodes.size>1){
        // Multi-select inspector
        ins.innerHTML=`<h2>${selNodes.size} boxes selected</h2><div class="pad">
          <div class="field"><label>Change colour for all</label><div class="swatches" id="mswrap"></div></div>
          <button class="del" id="mdelAll" style="width:100%;margin-top:6px">Delete all selected</button>
        </div>`;
        const sw=document.getElementById('mswrap') as HTMLElement;
        THEMES.forEach(t=>{
          const s=document.createElement('div');
          s.className='sw';s.style.background=SWATCH[t.k];s.title=t.name;
          s.onclick=()=>{
            snapshot();
            selNodes.forEach(id=>{const nd=state.nodes.find(n=>n.id===id);if(nd)nd.theme=t.k;});
            render();
          };
          sw.appendChild(s);
        });
        (document.getElementById('mdelAll') as HTMLButtonElement).onclick=()=>{
          snapshot();
          [...selNodes].forEach(id=>delNodeQuiet(id));
          selNodes.clear();render();
        };
        return;
      }
      // Single node
      const n=state.nodes.find(x=>x.id===[...selNodes][0]);
      if (!n){ins.innerHTML='';return;}
      ins.innerHTML=`
       <h2>Box</h2><div class="pad">
         <div class="field"><label>Title</label><textarea id="f-title">${esc(n.title)}</textarea></div>
         <div class="field"><label>Subtitle</label><textarea id="f-sub" rows="3">${esc(n.sub)}</textarea></div>
         <div class="field"><label>Font</label><select id="f-font">
           <option value=""${!n.font?' selected':''}>Default</option>
           <option value="Georgia, serif"${n.font==='Georgia, serif'?' selected':''}>Georgia</option>
           <option value="'Times New Roman', serif"${n.font==="'Times New Roman', serif"?' selected':''}>Times New Roman</option>
           <option value="Arial, sans-serif"${n.font==='Arial, sans-serif'?' selected':''}>Arial</option>
           <option value="'Trebuchet MS', sans-serif"${n.font==="'Trebuchet MS', sans-serif"?' selected':''}>Trebuchet MS</option>
           <option value="Verdana, sans-serif"${n.font==='Verdana, sans-serif'?' selected':''}>Verdana</option>
           <option value="'Courier New', monospace"${n.font==="'Courier New', monospace"?' selected':''}>Courier</option>
         </select></div>
         <div class="field"><label>Highlight symbol</label><div class="swatches" id="badges"></div></div>
         <div class="field"><label>Fill colour</label><div class="swatches" id="sw"></div></div>
         <div class="field"><label>Border colour</label>
           <div class="row2" style="align-items:center">
             <input type="color" id="f-border" value="${n.border||'#7aa9d6'}" style="height:34px;padding:2px">
             <button id="borderReset" style="background:#eceae3;color:#555;font-size:11px">Reset</button>
           </div>
         </div>
         <div class="field row2">
           <div><label>Shape</label><select id="f-shape">
             <option value="rect"${n.shape==='rect'?' selected':''}>Rounded</option>
             <option value="pill"${n.shape==='pill'?' selected':''}>Pill</option>
           </select></div>
           <div><label>Width</label><input type="number" id="f-w" value="${n.w}" step="10" min="120" max="500"></div>
         </div>
         <button class="del" id="delNode" style="width:100%;margin-top:6px">Delete box</button>
       </div>`;
      const swrap=document.getElementById('sw') as HTMLElement;
      THEMES.forEach(t=>{
        const s=document.createElement('div');
        s.className='sw'+(n.theme===t.k?' on':'');
        s.style.background=SWATCH[t.k];s.title=t.name;
        s.onclick=()=>{snapshot();n.theme=t.k;render();};
        swrap.appendChild(s);
      });
      const bwrap=document.getElementById('badges') as HTMLElement;
      BADGES.forEach(b=>{
        const s=document.createElement('div');
        s.className='sw'+(n.badge===b.v?' on':'');
        s.style.cssText='width:30px;height:30px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:17px;background:#f3f4f1;cursor:pointer';
        if (n.badge===b.v) s.style.borderColor='var(--dg)';
        s.textContent=b.v||'∅';s.title=b.name;
        if (!b.v){s.style.fontSize='12px';s.style.color='#999';}
        s.onclick=()=>{snapshot();n.badge=b.v;render();};
        bwrap.appendChild(s);
      });
      const fTitle=document.getElementById('f-title') as HTMLTextAreaElement;
      fTitle.onfocus=()=>snapshot();
      fTitle.oninput=e=>{n.title=(e.target as HTMLTextAreaElement).value;nodeEl(n);drawEdges();};
      const fSub=document.getElementById('f-sub') as HTMLTextAreaElement;
      fSub.onfocus=()=>snapshot();
      fSub.oninput=e=>{n.sub=(e.target as HTMLTextAreaElement).value;nodeEl(n);drawEdges();sizeCanvas();};
      (document.getElementById('f-font') as HTMLSelectElement).onchange=e=>{snapshot();n.font=(e.target as HTMLSelectElement).value;nodeEl(n);};
      const fBorder=document.getElementById('f-border') as HTMLInputElement;
      fBorder.onfocus=()=>snapshot();
      fBorder.oninput=e=>{n.border=(e.target as HTMLInputElement).value;nodeEl(n);};
      (document.getElementById('borderReset') as HTMLButtonElement).onclick=()=>{snapshot();n.border='';render();};
      (document.getElementById('f-shape') as HTMLSelectElement).onchange=e=>{snapshot();n.shape=(e.target as HTMLSelectElement).value;render();};
      const fW=document.getElementById('f-w') as HTMLInputElement;
      fW.onfocus=()=>snapshot();
      fW.oninput=e=>{n.w=+(e.target as HTMLInputElement).value||210;nodeEl(n);drawEdges();sizeCanvas();};
      (document.getElementById('delNode') as HTMLButtonElement).onclick=()=>{snapshot();delNodeQuiet(n.id);selNodes.clear();render();};
    }

    function inspectEdge(e: Edge){
      const ins=document.getElementById('inspector') as HTMLElement;
      const ec=e.color||'#5a6159';
      ins.innerHTML=`<h2>Connection</h2><div class="pad">
        <div class="field"><label>Label (e.g. Yes / No)</label><input id="e-lbl" value="${esc(e.label)}"></div>
        <div class="field"><label>Line colour</label>
          <div class="row2" style="align-items:center">
            <input type="color" id="e-color" value="${ec}" style="height:34px;padding:2px">
            <button id="e-colorReset" style="background:#eceae3;color:#555;font-size:11px">Default</button>
          </div>
        </div>
        <div class="field"><label>Line style</label>
          <select id="e-style">
            <option value="solid"${(!e.style||e.style==='solid')?' selected':''}>Solid</option>
            <option value="dashed"${e.style==='dashed'?' selected':''}>Dashed</option>
            <option value="dotted"${e.style==='dotted'?' selected':''}>Dotted</option>
            <option value="thick"${e.style==='thick'?' selected':''}>Thick</option>
          </select>
        </div>
        <button id="resetRoute" style="width:100%;margin-top:6px;background:#eceae3;color:#555">Reset route (auto)</button>
        <button class="del" id="delEdge" style="width:100%;margin-top:6px">Delete connection</button>
      </div>`;
      (document.getElementById('resetRoute') as HTMLButtonElement).onclick=()=>{snapshot();e.midX=undefined;e.midY=undefined;drawEdges();};
      const eLbl=document.getElementById('e-lbl') as HTMLInputElement;
      eLbl.onfocus=()=>snapshot();
      eLbl.oninput=ev=>{e.label=(ev.target as HTMLInputElement).value;drawEdges();};
      const eColor=document.getElementById('e-color') as HTMLInputElement;
      eColor.onfocus=()=>snapshot();
      eColor.oninput=ev=>{e.color=(ev.target as HTMLInputElement).value;drawEdges();};
      (document.getElementById('e-colorReset') as HTMLButtonElement).onclick=()=>{snapshot();e.color=undefined;drawEdges();(document.getElementById('e-color') as HTMLInputElement).value='#5a6159';};
      (document.getElementById('e-style') as HTMLSelectElement).onchange=ev=>{snapshot();e.style=(ev.target as HTMLSelectElement).value;drawEdges();};
      (document.getElementById('delEdge') as HTMLButtonElement).onclick=()=>{snapshot();state.edges=state.edges.filter(x=>x.id!==e.id);selEdge=null;render();};
    }

    function esc(s: string){return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

    function delNodeQuiet(id: string){
      state.nodes=state.nodes.filter(n=>n.id!==id);
      state.edges=state.edges.filter(e=>e.from!==id&&e.to!==id);
      const el=nodeEls.get(id);el?.remove();nodeEls.delete(id);
    }

    // Delete key + undo/redo shortcuts
    const keyHandler=(e: KeyboardEvent)=>{
      const ae=document.activeElement as HTMLElement;
      const typing=ae&&(/INPUT|TEXTAREA|SELECT/.test(ae.tagName)||ae.isContentEditable);
      const meta=e.ctrlKey||e.metaKey;
      // Let the browser handle native text undo while typing in a field
      if (meta&&(e.key==='z'||e.key==='Z')&&!typing){
        e.preventDefault(); if (e.shiftKey) redoAction(); else undo(); return;
      }
      if (meta&&(e.key==='y'||e.key==='Y')&&!typing){e.preventDefault();redoAction();return;}
      if ((e.key==='Delete'||e.key==='Backspace')&&(selNodes.size||selEdge)&&!typing){
        snapshot();
        if (selEdge){state.edges=state.edges.filter(x=>x.id!==selEdge);selEdge=null;}
        [...selNodes].forEach(id=>delNodeQuiet(id));
        selNodes.clear();render();
      }
    };
    document.addEventListener('keydown',keyHandler);

    // ── Legend ─────────────────────────────────────────────────────────────
    function renderLegend(){
      let leg=document.getElementById('pfb-legend') as HTMLElement|null;
      if (!state.legend.visible){leg?.remove();return;}
      if (!leg){
        leg=document.createElement('div');leg.id='pfb-legend';
        canvas.appendChild(leg);bindLegendDrag(leg);
      }
      const isH=state.legend.layout==='H';
      const hidden=state.legend.hidden||[];
      const hasHidden=hidden.length>0;
      leg.style.left=state.legend.x+'px';leg.style.top=state.legend.y+'px';
      const visibleT=THEMES.filter(t=>!hidden.includes(t.k));
      const items=visibleT.map(t=>{
        const label=state.legend.labels[t.k]||t.name;
        return `<div class="leg-item" style="${isH?'display:inline-flex;margin-right:12px;margin-bottom:4px;':'margin-bottom:5px;'}align-items:center;gap:7px">
          <div class="leg-swatch" style="background:${SWATCH[t.k]}"></div>
          <span class="leg-lbl" contenteditable="true" data-theme="${t.k}" spellcheck="false">${label}</span>
          <button class="leg-remove" data-remove="${t.k}" title="Remove from legend">×</button>
        </div>`;
      }).join('');
      leg.innerHTML=`
        <div class="leg-hdr"><span>LEGEND</span>
          <div style="display:flex;gap:4px">
            <button class="leg-lay-btn${!isH?' active':''}" data-lay="V">V</button>
            <button class="leg-lay-btn${isH?' active':''}" data-lay="H">H</button>
            ${hasHidden?`<button class="leg-lay-btn" data-restore="1" title="Restore ${hidden.length} hidden">↺</button>`:''}
          </div>
        </div>
        <div style="${isH?'display:flex;flex-wrap:wrap;':''}padding:2px 0">${items||'<div style="font-size:11px;color:#aaa;padding:4px 0">All hidden — click ↺</div>'}</div>`;
      leg.querySelectorAll('[data-lay]').forEach(btn=>{
        (btn as HTMLElement).addEventListener('mousedown',e=>{e.stopPropagation();snapshot();state.legend.layout=(btn as HTMLElement).dataset.lay as 'V'|'H';renderLegend();});
      });
      const rb=leg.querySelector('[data-restore]');
      if (rb) rb.addEventListener('mousedown',e=>{e.stopPropagation();snapshot();state.legend.hidden=[];renderLegend();});
      leg.querySelectorAll('[data-remove]').forEach(btn=>{
        (btn as HTMLElement).addEventListener('mousedown',e=>{
          e.stopPropagation();snapshot();
          state.legend.hidden=[...hidden,(btn as HTMLElement).dataset.remove!];
          renderLegend();
        });
        (btn as HTMLElement).addEventListener('click',e=>e.stopPropagation());
      });
      leg.querySelectorAll('.leg-lbl').forEach(lbl=>{
        const theme=(lbl as HTMLElement).dataset.theme!;
        (lbl as HTMLElement).addEventListener('focus',()=>snapshot());
        (lbl as HTMLElement).addEventListener('blur',()=>{state.legend.labels[theme]=(lbl as HTMLElement).textContent?.trim()||theme;});
        (lbl as HTMLElement).addEventListener('mousedown',e=>e.stopPropagation());
        (lbl as HTMLElement).addEventListener('click',e=>e.stopPropagation());
      });
    }
    function bindLegendDrag(leg: HTMLElement){
      let sx=0,sy=0,ox=0,oy=0;
      leg.addEventListener('mousedown',ev=>{
        const t=ev.target as HTMLElement;
        if (t.isContentEditable||t.tagName==='BUTTON') return;
        ev.stopPropagation();sx=ev.clientX;sy=ev.clientY;ox=state.legend.x;oy=state.legend.y;
        let snapped=false;
        function mv(e: MouseEvent){if(!snapped){snapshot();snapped=true;}state.legend.x=Math.round(ox+(e.clientX-sx)/zoom);state.legend.y=Math.round(oy+(e.clientY-sy)/zoom);leg.style.left=state.legend.x+'px';leg.style.top=state.legend.y+'px';}
        function up(){document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);}
        document.addEventListener('mousemove',mv);document.addEventListener('mouseup',up);
      });
    }

    // ── Word-style outline editor (two-way) ────────────────────────────────
    type OutRow={rid:string;title:string;theme:string;level:number;nodeId:string|null};
    let outRid=1;

    // Build an editable outline from the current diagram (tree from edges)
    function diagramToOutline(): OutRow[]{
      const rows: OutRow[]=[];
      const outMap: Record<string,string[]>={};
      const indeg: Record<string,number>={};
      state.nodes.forEach(n=>{outMap[n.id]=[];indeg[n.id]=0;});
      state.edges.forEach(e=>{if(outMap[e.from]&&indeg[e.to]!=null){outMap[e.from].push(e.to);indeg[e.to]++;}});
      const horiz=state.dir==='LR';
      const pos=(id:string)=>state.nodes.find(n=>n.id===id)!;
      const byPos=(a:string,b:string)=>{
        const na=pos(a),nb=pos(b);
        return horiz?((na.x-nb.x)||(na.y-nb.y)):((na.y-nb.y)||(na.x-nb.x));
      };
      Object.keys(outMap).forEach(k=>outMap[k].sort(byPos));
      const visited=new Set<string>();
      const dfs=(id:string,level:number)=>{
        if(visited.has(id))return;
        visited.add(id);
        const n=pos(id);
        rows.push({rid:'r'+outRid++,title:n.title,theme:n.theme,level,nodeId:n.id});
        outMap[id].forEach(c=>dfs(c,level+1));
      };
      state.nodes.filter(n=>indeg[n.id]===0).sort((a,b)=>byPos(a.id,b.id)).forEach(r=>dfs(r.id,0));
      state.nodes.forEach(n=>{if(!visited.has(n.id))dfs(n.id,0);}); // leftover (cycles)
      return rows;
    }

    // Rebuild the diagram from an outline (reusing nodes/edges where possible)
    function applyOutline(rows: OutRow[], arrange: boolean){
      snapshot();
      const rowNode: Record<string,Node>={};
      const usedIds=new Set<string>();
      let newCount=0;
      rows.forEach(r=>{
        const title=r.title.trim()||'Step';
        let n=r.nodeId?state.nodes.find(x=>x.id===r.nodeId):undefined;
        if(n){n.title=title;n.theme=r.theme;}
        else{
          n={id:'n'+idc++,x:80+newCount*28,y:80+newCount*22,w:210,h:74,title,sub:'',theme:r.theme,shape:'rect',badge:'',border:'',font:''};
          newCount++;
        }
        rowNode[r.rid]=n;usedIds.add(n.id);
      });
      const newNodes=rows.map(r=>rowNode[r.rid]);
      // Structural edges from outline nesting, reusing existing edge styling
      const exMap: Record<string,Edge>={};
      state.edges.forEach(e=>{exMap[e.from+'>'+e.to]=e;});
      const newEdges: Edge[]=[];
      const keys=new Set<string>();
      for(let i=0;i<rows.length;i++){
        const lvl=rows[i].level;if(lvl===0)continue;
        for(let j=i-1;j>=0;j--){
          if(rows[j].level===lvl-1){
            const from=rowNode[rows[j].rid].id,to=rowNode[rows[i].rid].id,key=from+'>'+to;
            if(!keys.has(key)){newEdges.push(exMap[key]||{id:'e'+edgeId++,from,to,fromSide:null,toSide:null,label:''});keys.add(key);}
            break;
          }
          if(rows[j].level<lvl-1)break;
        }
      }
      // Preserve any non-structural cross-links between surviving nodes
      state.edges.forEach(e=>{
        if(!usedIds.has(e.from)||!usedIds.has(e.to))return;
        const key=e.from+'>'+e.to;if(keys.has(key))return;
        newEdges.push(e);keys.add(key);
      });
      nodeEls.forEach((el,id)=>{if(!usedIds.has(id)){el.remove();nodeEls.delete(id);}});
      state.nodes=newNodes;state.edges=newEdges;
      selNodes.clear();selEdge=null;
      if(arrange)autoLayout();else{render();fit();}
    }

    function showOutlineModal(){
      const overlay=document.createElement('div');overlay.className='pfb-overlay';document.body.appendChild(overlay);
      const panel=document.createElement('div');panel.className='pfb-panel';panel.style.maxWidth='560px';document.body.appendChild(panel);

      let rows=diagramToOutline();
      if(!rows.length) rows=[{rid:'r'+outRid++,title:'New step',theme:'blue',level:0,nodeId:null}];
      let sel=0;

      panel.innerHTML=`
        <h3>📝 Hierarchical Outline</h3>
        <p>Edit your flow like a Word outline. Indenting a row makes it a child of the row above it. Applying rebuilds the diagram.</p>
        <div class="ol-toolbar">
          <button data-act="outdent" title="Outdent (Shift+Tab)">⇤ Outdent</button>
          <button data-act="indent" title="Indent (Tab)">⇥ Indent</button>
          <button data-act="up" title="Move up (Alt+↑)">↑ Up</button>
          <button data-act="down" title="Move down (Alt+↓)">↓ Down</button>
          <button data-act="add" title="Add row (Enter)">+ Row</button>
          <button data-act="del" title="Delete row">× Delete</button>
        </div>
        <div class="ol-rows" id="ol-rows"></div>
        <p class="ol-hint"><kbd>Tab</kbd>/<kbd>Shift+Tab</kbd> indent · <kbd>Alt+↑/↓</kbd> move · <kbd>Enter</kbd> new row · click the colour chip to recolour</p>
        <label class="ol-arrange"><input type="checkbox" id="ol-arrange" checked> Re-arrange layout after applying</label>
        <div class="pfb-btn-row">
          <button class="pfb-btn-primary" id="ol-apply">Apply to diagram →</button>
          <button class="pfb-cancel" id="ol-cancel">Cancel</button>
        </div>`;

      const rowsWrap=panel.querySelector('#ol-rows') as HTMLElement;

      const normalize=()=>rows.forEach((r,i)=>{r.level=i===0?0:Math.max(0,Math.min(r.level,rows[i-1].level+1));});
      const markSel=()=>[...rowsWrap.children].forEach((c,i)=>c.classList.toggle('sel',i===sel));

      function openPalette(anchor: HTMLElement, i: number){
        panel.querySelectorAll('.ol-pop').forEach(p=>p.remove());
        const pop=document.createElement('div');pop.className='ol-pop';
        THEMES.forEach(t=>{
          const s=document.createElement('div');s.className='ol-pop-sw';s.style.background=SWATCH[t.k];s.title=t.name;
          s.addEventListener('click',ev=>{ev.stopPropagation();rows[i].theme=t.k;pop.remove();renderRows(false);});
          pop.appendChild(s);
        });
        anchor.appendChild(pop);
        const closer=(ev: MouseEvent)=>{if(!pop.contains(ev.target as HTMLElement)){pop.remove();document.removeEventListener('mousedown',closer,true);}};
        setTimeout(()=>document.addEventListener('mousedown',closer,true),0);
      }

      function renderRows(focusInput=true){
        normalize();
        rowsWrap.innerHTML = rows.length? '' : '<div class="ol-empty">No rows. Click “+ Row”.</div>';
        rows.forEach((r,i)=>{
          const row=document.createElement('div');
          row.className='ol-row'+(i===sel?' sel':'');
          row.style.marginLeft=(r.level*22)+'px';
          row.innerHTML=`<span class="ol-bullet"></span>`+
            `<span class="ol-sw" data-sw style="background:${SWATCH[r.theme]||'#dbe9f8'}" title="Colour"></span>`+
            `<input class="ol-title" value="${esc(r.title)}" placeholder="Untitled step">`;
          row.addEventListener('mousedown',ev=>{
            if((ev.target as HTMLElement).closest('[data-sw]')||(ev.target as HTMLElement).tagName==='INPUT')return;
            sel=i;markSel();
          });
          const sw=row.querySelector('[data-sw]') as HTMLElement;
          sw.addEventListener('click',ev=>{ev.stopPropagation();sel=i;markSel();openPalette(sw,i);});
          const inp=row.querySelector('.ol-title') as HTMLInputElement;
          inp.addEventListener('focus',()=>{sel=i;markSel();});
          inp.addEventListener('input',()=>{rows[i].title=inp.value;});
          inp.addEventListener('keydown',ev=>onRowKey(ev,i));
          rowsWrap.appendChild(row);
        });
        if(focusInput){
          const inp=rowsWrap.children[sel]?.querySelector('.ol-title') as HTMLInputElement|undefined;
          if(inp){inp.focus();const v=inp.value;inp.value='';inp.value=v;}
        }
      }

      const act=(a: string)=>{
        if(!rows.length)return;
        if(a==='indent'){if(sel>0)rows[sel].level=Math.min(rows[sel].level+1,rows[sel-1].level+1);}
        else if(a==='outdent'){rows[sel].level=Math.max(0,rows[sel].level-1);}
        else if(a==='up'){if(sel>0){[rows[sel-1],rows[sel]]=[rows[sel],rows[sel-1]];sel--;}}
        else if(a==='down'){if(sel<rows.length-1){[rows[sel+1],rows[sel]]=[rows[sel],rows[sel+1]];sel++;}}
        else if(a==='add'){const lvl=rows[sel]?rows[sel].level:0;rows.splice(sel+1,0,{rid:'r'+outRid++,title:'',theme:'blue',level:lvl,nodeId:null});sel++;}
        else if(a==='del'){if(rows.length>1){rows.splice(sel,1);sel=Math.max(0,sel-1);}}
        renderRows();
      };

      function onRowKey(ev: KeyboardEvent, i: number){
        sel=i;
        if(ev.key==='Tab'){ev.preventDefault();act(ev.shiftKey?'outdent':'indent');}
        else if(ev.key==='Enter'){ev.preventDefault();act('add');}
        else if(ev.altKey&&ev.key==='ArrowUp'){ev.preventDefault();act('up');}
        else if(ev.altKey&&ev.key==='ArrowDown'){ev.preventDefault();act('down');}
        else if(ev.key==='Backspace'&&rows[i].title===''&&rows.length>1){ev.preventDefault();act('del');}
      }

      panel.querySelectorAll('.ol-toolbar [data-act]').forEach(b=>{
        (b as HTMLElement).addEventListener('click',()=>act((b as HTMLElement).dataset.act!));
      });

      const close=()=>{panel.remove();overlay.remove();};
      overlay.addEventListener('click',close);
      (panel.querySelector('#ol-cancel') as HTMLButtonElement).onclick=close;
      (panel.querySelector('#ol-apply') as HTMLButtonElement).onclick=()=>{
        const arrange=(panel.querySelector('#ol-arrange') as HTMLInputElement).checked;
        applyOutline(rows,arrange);
        close();
      };

      renderRows();
    }

    // ── Auto layout ────────────────────────────────────────────────────────
    function autoLayout(){
      const dir=state.dir,wrap=+state.wrap;
      const ind: Record<string,number>={},out: Record<string,string[]>={};
      state.nodes.forEach(n=>{ind[n.id]=0;out[n.id]=[];});
      state.edges.forEach(e=>{if(ind[e.to]!=null){ind[e.to]++;out[e.from]?.push(e.to);}});
      const depth: Record<string,number>={};
      const roots=state.nodes.filter(n=>ind[n.id]===0).map(n=>n.id);
      roots.forEach(r=>depth[r]=0);
      const queue=[...roots],indc={...ind};let guard=0;
      while(queue.length&&guard++<5000){
        const id=queue.shift()!;
        (out[id]||[]).forEach(t=>{depth[t]=Math.max(depth[t]??0,(depth[id]??0)+1);if(--indc[t]===0)queue.push(t);});
      }
      state.nodes.forEach(n=>{if(depth[n.id]==null)depth[n.id]=0;});
      const levels: Record<number,Node[]>={};
      state.nodes.forEach(n=>(levels[depth[n.id]]=levels[depth[n.id]]||[]).push(n));
      const colW=250,rowH=130,padX=60,padY=60,gapMain=70;
      const keys=Object.keys(levels).map(Number).sort((a,b)=>a-b);
      let mainPos=padY;
      keys.forEach(lk=>{
        const grp=levels[lk];let maxMain=0;
        grp.forEach((n,i)=>{
          if(dir==='TB'){n.x=padX+i*colW;n.y=mainPos;maxMain=Math.max(maxMain,n.h||74);}
          else{n.y=padY+i*rowH;n.x=mainPos;maxMain=Math.max(maxMain,n.w);}
        });
        mainPos+=maxMain+(dir==='TB'?gapMain:gapMain+30);
      });
      applyChainWrap(dir,wrap);
      state.edges.forEach(e=>{e.fromSide=null;e.toSide=null;e.midX=undefined;e.midY=undefined;});
      render();fit();
    }
    function applyChainWrap(dir: string,wrap: number){
      if (!wrap) return;
      const outMap: Record<string,string[]>={},inMap: Record<string,string[]>={};
      state.nodes.forEach(n=>{outMap[n.id]=[];inMap[n.id]=[];});
      state.edges.forEach(e=>{outMap[e.from]?.push(e.to);inMap[e.to]?.push(e.from);});
      const isLinear=state.nodes.every(n=>outMap[n.id].length<=1&&inMap[n.id].length<=1)&&state.edges.length>0;
      if (!isLinear) return;
      const start=state.nodes.find(n=>inMap[n.id].length===0)||state.nodes[0];
      const order: Node[]=[]; let cur: string|undefined=start.id;let g=0;
      while(cur&&g++<1000){const nd=state.nodes.find(n=>n.id===cur);if(!nd)break;order.push(nd);cur=outMap[cur][0];}
      const colW=250,rowH=130,padX=60,padY=60;
      order.forEach((n,i)=>{
        const band=Math.floor(i/wrap),idx=i%wrap;
        const pos=band%2===0?idx:wrap-1-idx;
        if(dir==='TB'){n.x=padX+pos*colW;n.y=padY+band*rowH;}
        else{n.x=padX+band*colW*1.2;n.y=padY+pos*rowH;}
      });
    }

    // ── Zoom / fit ─────────────────────────────────────────────────────────
    function applyZoom(){canvas.style.transform=`scale(${zoom})`;(document.getElementById('zi') as HTMLElement).textContent=Math.round(zoom*100)+'%';}
    function fit(){
      if (!state.nodes.length) return;
      let minx=1e9,miny=1e9,maxx=0,maxy=0;
      state.nodes.forEach(n=>{minx=Math.min(minx,n.x);miny=Math.min(miny,n.y);maxx=Math.max(maxx,n.x+n.w);maxy=Math.max(maxy,n.y+n.h);});
      zoom=Math.min(1,(cw.clientWidth-40)/(maxx-minx+60),(cw.clientHeight-40)/(maxy-miny+60));
      zoom=Math.max(.25,zoom);applyZoom();
      cw.scrollTo({left:(minx-30)*zoom,top:(miny-30)*zoom});
    }

    // ── PNG export ─────────────────────────────────────────────────────────
    function renderPngCanvas(): HTMLCanvasElement|null{
      if (!state.nodes.length) return null;
      let minx=1e9,miny=1e9,maxx=0,maxy=0;
      state.nodes.forEach(n=>{minx=Math.min(minx,n.x);miny=Math.min(miny,n.y);maxx=Math.max(maxx,n.x+n.w);maxy=Math.max(maxy,n.y+n.h);});
      const pad=40,W=maxx-minx+pad*2,H=maxy-miny+pad*2;
      const c=document.createElement('canvas');c.width=W*2;c.height=H*2;
      const x=c.getContext('2d')!;x.scale(2,2);x.fillStyle=state.canvasBg||'#fff';x.fillRect(0,0,W,H);
      x.translate(-minx+pad,-miny+pad);
      state.edges.forEach(e=>{
        const a=state.nodes.find(n=>n.id===e.from),b=state.nodes.find(n=>n.id===e.to);
        if(!a||!b)return;
        let s=e.fromSide,t=e.toSide;
        if(!s||!t){const ss=autoSides(a,b);s=ss[0];t=ss[1];}
        const p1=port(a,s!),p2=port(b,t!),e1=stub(p1,s!,22),e2=stub(p2,t!,22);
        const col=e.color||'#5a6159';
        x.strokeStyle=col;x.lineWidth=e.style==='thick'?4:2;
        if(e.style==='dashed')x.setLineDash([8,4]);
        else if(e.style==='dotted')x.setLineDash([2,4]);
        else x.setLineDash([]);
        x.beginPath();x.moveTo(p1.x,p1.y);
        if(s==='b'||s==='t'){const my=e.midY!=null?e.midY:(e1.y+e2.y)/2;x.lineTo(e1.x,e1.y);x.lineTo(e1.x,my);x.lineTo(e2.x,my);x.lineTo(e2.x,e2.y);}
        else{const mx=e.midX!=null?e.midX:(e1.x+e2.x)/2;x.lineTo(e1.x,e1.y);x.lineTo(mx,e1.y);x.lineTo(mx,e2.y);x.lineTo(e2.x,e2.y);}
        x.lineTo(p2.x,p2.y);x.stroke();x.setLineDash([]);
        const ang=Math.atan2(p2.y-e2.y,p2.x-e2.x);
        x.beginPath();x.moveTo(p2.x,p2.y);
        x.lineTo(p2.x-8*Math.cos(ang-.4),p2.y-8*Math.sin(ang-.4));
        x.lineTo(p2.x-8*Math.cos(ang+.4),p2.y-8*Math.sin(ang+.4));
        x.closePath();x.fillStyle=col;x.fill();
      });
      const fills: Record<string,string>={start:'#0C2721',blue:'#dbe9f8',green:'#d8efe2',grey:'#eceae3',amber:'#f7eccf',purple:'#e2e0f5',red:'#f8e2dd'};
      const strokes: Record<string,string>={start:'#0C2721',blue:'#7aa9d6',green:'#7cc4a0',grey:'#c2c0b6',amber:'#d8b65e',purple:'#9b96d6',red:'#d69a8c'};
      const inks: Record<string,string>={start:'#fff',blue:'#1d4e79',green:'#1f6b4a',grey:'#4a4a44',amber:'#8a6a14',purple:'#403a86',red:'#9a3e2c'};
      state.nodes.forEach(n=>{
        const r=n.shape==='pill'?n.h/2:12;
        rr(x,n.x,n.y,n.w,n.h,r);x.fillStyle=fills[n.theme]||fills.blue;x.fill();
        x.lineWidth=2;x.strokeStyle=n.border||strokes[n.theme]||strokes.blue;x.stroke();
        x.fillStyle=inks[n.theme]||inks.blue;x.textAlign='center';
        x.font='600 13.5px '+(n.font||'sans-serif');
        const tl=wrapText(x,n.title,n.x+n.w/2,n.y+(n.sub?24:n.h/2+5),n.w-24,16);
        if(n.sub){x.font='11.5px '+(n.font||'sans-serif');wrapText(x,n.sub,n.x+n.w/2,n.y+24+tl*16+4,n.w-24,15);}
        if(n.badge){x.font='17px sans-serif';x.textAlign='center';x.fillText(n.badge,n.x+n.w-2,n.y+6);}
      });
      return c;
    }
    function exportPNG(){
      const c=renderPngCanvas();
      if (!c){alert('Nothing to export.');return;}
      c.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b!);a.download='process-flow.png';a.click();});
    }
    function rr(c: CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
    function wrapText(c: CanvasRenderingContext2D,t:string,x:number,y:number,maxw:number,lh:number){
      let yy=y,count=0;
      t.split('\n').forEach(para=>{
        const words=para.split(' ');let line='';
        words.forEach(w=>{const test=line+w+' ';if(c.measureText(test).width>maxw&&line){c.fillText(line.trim(),x,yy);line=w+' ';yy+=lh;count++;}else line=test;});
        c.fillText(line.trim(),x,yy);yy+=lh;count++;
      });
      return count;
    }

    // ── Toolbar wiring ─────────────────────────────────────────────────────
    (document.getElementById('zoomIn') as HTMLButtonElement).onclick=()=>{zoom=Math.min(2,zoom+.1);applyZoom();};
    (document.getElementById('zoomOut') as HTMLButtonElement).onclick=()=>{zoom=Math.max(.2,zoom-.1);applyZoom();};
    (document.getElementById('fit') as HTMLButtonElement).onclick=fit;
    (document.getElementById('autoLayout') as HTMLButtonElement).onclick=()=>{snapshot();autoLayout();};
    (document.getElementById('undo') as HTMLButtonElement).onclick=undo;
    (document.getElementById('redo') as HTMLButtonElement).onclick=redoAction;

    (document.getElementById('addNode') as HTMLButtonElement).onclick=()=>{
      snapshot();
      const rect=cw.getBoundingClientRect();
      const cx=Math.max(20,Math.round((cw.scrollLeft+rect.width/2)/zoom-105));
      const cy=Math.max(20,Math.round((cw.scrollTop+rect.height/2)/zoom-37));
      const stagger=(state.nodes.length%4)*40-60;
      const n=makeNode({x:cx+stagger,y:cy+stagger});
      selNodes=new Set([n.id]);selEdge=null;
      render();
      cw.scrollTo({left:Math.max(0,(n.x*zoom)-rect.width/2+105),top:Math.max(0,(n.y*zoom)-rect.height/2+37),behavior:'smooth'});
    };

    (document.getElementById('hierarchyBtn') as HTMLButtonElement).onclick=showOutlineModal;

    (document.getElementById('legendBtn') as HTMLButtonElement).onclick=()=>{
      state.legend.visible=!state.legend.visible;
      (document.getElementById('legendBtn') as HTMLButtonElement).style.background=state.legend.visible?'rgba(102,204,0,.35)':'';
      renderLegend();
    };

    const bgPicker=document.getElementById('canvasBgPicker') as HTMLInputElement;
    bgPicker.onfocus=()=>snapshot();
    bgPicker.oninput=e=>{state.canvasBg=(e.target as HTMLInputElement).value;cw.style.background=state.canvasBg;};

    (document.getElementById('dir') as HTMLSelectElement).onchange=e=>{state.dir=(e.target as HTMLSelectElement).value;};
    (document.getElementById('wrap') as HTMLSelectElement).onchange=e=>{
      const v=(e.target as HTMLSelectElement).value;
      const ci=document.getElementById('wrapCustom') as HTMLInputElement;
      if(v==='custom'){ci.style.display='inline-block';state.wrap=+ci.value||0;}
      else{ci.style.display='none';state.wrap=+v;}
    };
    (document.getElementById('wrapCustom') as HTMLInputElement).oninput=e=>{state.wrap=+(e.target as HTMLInputElement).value||0;};
    (document.getElementById('clear') as HTMLButtonElement).onclick=()=>{
      if(confirm('Clear the whole canvas?')){
        snapshot();
        nodeEls.forEach(el=>el.remove());nodeEls.clear();
        document.getElementById('pfb-legend')?.remove();
        state={nodes:[],edges:[],dir:state.dir,wrap:state.wrap,legend:defaultLegend(),canvasBg:state.canvasBg};
        selNodes.clear();selEdge=null;idc=1;edgeId=1;render();
      }
    };
    (document.getElementById('png') as HTMLButtonElement).onclick=exportPNG;

    // ── Named Save / Load (backed by MongoDB via /api/process-flow) ────────
    type FlowListItem = {_id:string;name:string;lastUpdated:string};
    function stateToSave(){return {...state,legend:state.legend||defaultLegend()};}
    function loadState(loaded: AppState){
      applyState(loaded);
      fit();
    }

    (document.getElementById('saveLocal') as HTMLButtonElement).onclick=async ()=>{
      const name=window.prompt('Name this flow:',currentFlowName||'');
      if (!name?.trim()) return;
      const trimmed=name.trim();
      const btn=document.getElementById('saveLocal') as HTMLButtonElement;
      const orig=btn.textContent!;
      btn.textContent='Saving…';btn.disabled=true;
      try{
        // Overwrite the currently loaded flow if the name matches, or any
        // existing flow with the same name, so re-saving doesn't duplicate.
        let idToUse: string|null = currentFlowName===trimmed?currentFlowId:null;
        if (!idToUse){
          const listRes=await fetch('/api/process-flow');
          const listJson=await listRes.json();
          const match=((listJson.flows||[]) as FlowListItem[]).find(f=>f.name===trimmed);
          if (match) idToUse=match._id;
        }
        const res=await fetch('/api/process-flow',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:idToUse,name:trimmed,data:stateToSave()}),
        });
        const json=await res.json();
        if (!res.ok||!json.flow) throw new Error(json.error||'Save failed');
        currentFlowId=json.flow._id;
        currentFlowName=trimmed;
        btn.textContent='✓ Saved!';
      }catch(err){
        console.error(err);
        alert('Could not save flow. Please try again.');
        btn.textContent=orig;
      }finally{
        btn.disabled=false;
        setTimeout(()=>btn.textContent=orig,1500);
      }
    };
    (document.getElementById('loadLocal') as HTMLButtonElement).onclick=async ()=>{
      const overlay=document.createElement('div');overlay.className='pfb-overlay';document.body.appendChild(overlay);
      const panel=document.createElement('div');panel.className='pfb-panel';document.body.appendChild(panel);
      panel.innerHTML=`<h3>Load Flow</h3>
        <div id="pfb-list"><p class="pfb-empty-msg">Loading…</p></div>
        <div class="pfb-btn-row"><button class="pfb-cancel" id="pfb-close">Cancel</button></div>`;
      const close=()=>{panel.remove();overlay.remove();};
      overlay.addEventListener('click',close);
      (panel.querySelector('#pfb-close') as HTMLButtonElement).onclick=close;
      const list=panel.querySelector('#pfb-list') as HTMLElement;
      try{
        const res=await fetch('/api/process-flow');
        const json=await res.json();
        const flows=(json.flows||[]) as FlowListItem[];
        list.innerHTML=flows.length
          ?flows.map(f=>`<div class="pfb-flow-item" data-id="${f._id}"><span>${esc(f.name)}</span><button class="pfb-del" data-del="${f._id}">Delete</button></div>`).join('')
          :'<p class="pfb-empty-msg">No saved flows yet.</p>';
        list.querySelectorAll('.pfb-flow-item').forEach(item=>{
          (item as HTMLElement).addEventListener('click',async e=>{
            const id=(item as HTMLElement).dataset.id!;
            const delBtn=(e.target as HTMLElement).closest('[data-del]');
            if (delBtn){
              const name=(item.querySelector('span') as HTMLElement).textContent||'';
              if (confirm(`Delete "${name}"?`)){
                await fetch(`/api/process-flow?id=${id}`,{method:'DELETE'});
                (item as HTMLElement).remove();
                if (currentFlowId===id){currentFlowId=null;currentFlowName=null;}
              }
              return;
            }
            try{
              const r=await fetch(`/api/process-flow?id=${id}`);
              const j=await r.json();
              if (!r.ok||!j.flow) throw new Error(j.error||'Load failed');
              snapshot();
              currentFlowId=j.flow._id;
              currentFlowName=j.flow.name;
              loadState(j.flow.data);
              close();
            }catch(err){console.error(err);alert('Could not load flow.');}
          });
        });
      }catch(err){
        console.error(err);
        list.innerHTML='<p class="pfb-empty-msg">Failed to load saved flows.</p>';
      }
    };
    (document.getElementById('downloadJson') as HTMLButtonElement).onclick=()=>{
      const blob=new Blob([JSON.stringify(stateToSave(),null,2)],{type:'application/json'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='process-flow.json';a.click();
    };
    (document.getElementById('importJson') as HTMLButtonElement).onclick=()=>{
      const inp=document.createElement('input');inp.type='file';inp.accept='.json';
      inp.onchange=()=>{
        const f=inp.files![0];const r=new FileReader();
        r.onload=()=>{try{snapshot();loadState(JSON.parse(r.result as string));}catch{alert('Could not read file.');}};
        r.readAsText(f);
      };
      inp.click();
    };

    // ── Seed demo ──────────────────────────────────────────────────────────
    function seed(){
      makeNode({id:'n1',title:'What do you need?',theme:'start',shape:'pill',x:430,y:40,w:230});
      makeNode({id:'n2',title:'Goods / cat ID items',sub:'Material to a PO',theme:'blue',x:160,y:180,w:230});
      makeNode({id:'n3',title:'Services',sub:'With start / end dates',theme:'green',x:600,y:180,w:230});
      makeNode({id:'n4',title:'Create Material Request (MR)',sub:'All cat ID flows through an MR',theme:'blue',x:150,y:330,w:250});
      makeNode({id:'n5',title:'Create Contract Req (CR)',sub:'In AS9 CMM',theme:'green',x:590,y:330,w:230});
      makeNode({id:'n6',title:'PO created from the MR',theme:'grey',x:165,y:470,w:210});
      makeNode({id:'n7',title:'Contract Order (CO) created',theme:'grey',x:590,y:470,w:230});
      state.edges=[
        {id:'e1',from:'n1',to:'n2',fromSide:'b',toSide:'t',label:''},
        {id:'e2',from:'n1',to:'n3',fromSide:'b',toSide:'t',label:''},
        {id:'e3',from:'n2',to:'n4',fromSide:'b',toSide:'t',label:''},
        {id:'e4',from:'n3',to:'n5',fromSide:'b',toSide:'t',label:''},
        {id:'e5',from:'n4',to:'n6',fromSide:'b',toSide:'t',label:''},
        {id:'e6',from:'n5',to:'n7',fromSide:'b',toSide:'t',label:''},
      ];
      edgeId=7;
    }

    const embed=embedRef.current;
    if (embed){
      (document.getElementById('pfbClose') as HTMLButtonElement).onclick=async ()=>{
        if (dirty&&!(await askFirst({body: 'What you changed isn’t saved.', confirmLabel: 'Discard the changes', danger: true, title: `Leave “${embed.title}”?`}))) return;
        embedRef.current?.onClose();
      };
      const maxBtn=document.getElementById('pfbMaximize') as HTMLButtonElement|null;
      if (maxBtn){
        let maximized=!!embed.startMaximized;
        maxBtn.onclick=()=>{
          maximized=!maximized;
          maxBtn.textContent=maximized?'⤡ Exit full screen':'⤢ Full screen';
          embedRef.current?.onToggleMaximize?.(maximized);
          setTimeout(fit,220); // re-fit once the window has resized
        };
      }
      const saveBtn=document.getElementById('saveEmbed') as HTMLButtonElement;
      saveBtn.onclick=async ()=>{
        const orig=saveBtn.textContent!;
        saveBtn.textContent='Saving…';saveBtn.disabled=true;
        try{
          const c=renderPngCanvas();
          const png=c?await new Promise<Blob|null>(resolve=>c.toBlob(resolve,'image/png')):null;
          await embedRef.current!.onSave(stateToSave(),png);
          dirty=false;
          saveBtn.textContent='✓ Saved';
          setTimeout(()=>{saveBtn.textContent=orig;},1500);
        }catch(err){
          console.error(err);
          notify(`Not saved. ${err instanceof Error?err.message:'Try again.'}`,{tone: 'error'});
          saveBtn.textContent=orig;
        }finally{
          saveBtn.disabled=false;
        }
      };
    }

    if (embed?.initialData){
      applyState(embed.initialData as AppState);
      applyZoom();
      // Node heights are measured after the first paint, so arrange and fit on the next frames
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if (embed.autoArrange) autoLayout();
        fit();
        if (embed.startWithOutline) showOutlineModal();
      }));
    }else{
      seed();render();applyZoom();
    }
    cw.style.background=state.canvasBg;

    return ()=>{
      initRef.current=false;
      styleEl.remove();
      document.removeEventListener('keydown',keyHandler);
      nodeEls.forEach(el=>el.remove());nodeEls.clear();
      svg.innerHTML='';
      document.querySelectorAll('.pfb-overlay,.pfb-panel,#pfb-legend').forEach(el=>el.remove());
    };
  },[]);

  // Windowed: fill the caller's window instead of covering the whole viewport
  const rootStyle = embed?.windowed ? {position: 'absolute' as const, inset: 0, zIndex: 'auto'} : embed ? {zIndex: 60} : undefined;
  return <div id="pfb-root" ref={rootRef} style={rootStyle} />;
}
