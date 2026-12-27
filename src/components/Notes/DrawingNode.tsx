'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- Lexical keeps one of these per drawing and redraws it only when the drawing changes */
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {$applyNodeReplacement, $getNodeByKey, DecoratorNode, DOMConversionMap, DOMConversionOutput, DOMExportOutput, LexicalNode, NodeKey, SerializedLexicalNode, Spread} from 'lexical';
import {Circle, Eraser, LucideIcon, Minus, MoveUpRight, Pencil, Redo2, Square, Trash2, Undo2} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import styles from './editor/editor.module.css';
import {stay} from './shell/Menu';

/*
 * A drawing in the text. It is saved as a picture with a mark of its own
 * (<img data-lexical-drawing="true">), so it can be drawn on again later.
 */

const WIDTH = 640;
const HEIGHT = 320;
/** Dots per point, so lines are sharp on good screens */
const SHARP = 2;

const COLORS = [
  ['Black', '#17201a'],
  ['Grey', '#64748b'],
  ['Red', '#dc2626'],
  ['Orange', '#ea580c'],
  ['Yellow', '#eab308'],
  ['Green', '#16a34a'],
  ['Blue', '#2563eb'],
  ['Purple', '#9333ea'],
];
const SIZES = [
  ['Thin line', 2],
  ['Medium line', 4],
  ['Thick line', 9],
] as const;

type Tool = 'arrow' | 'circle' | 'eraser' | 'line' | 'pen' | 'rect';
const TOOLS: Array<{Icon: LucideIcon; label: string; tool: Tool}> = [
  {tool: 'pen', label: 'Pen', Icon: Pencil},
  {tool: 'line', label: 'Straight line', Icon: Minus},
  {tool: 'arrow', label: 'Arrow', Icon: MoveUpRight},
  {tool: 'rect', label: 'Rectangle', Icon: Square},
  {tool: 'circle', label: 'Circle', Icon: Circle},
  {tool: 'eraser', label: 'Eraser', Icon: Eraser},
];

export type SerializedDrawingNode = Spread<{dataUrl: string; height: number; width: number}, SerializedLexicalNode>;
type Point = {x: number; y: number};

/** Draws one shape from a to b. */
function drawShape(ctx: CanvasRenderingContext2D, tool: Tool, a: Point, b: Point) {
  ctx.beginPath();
  if (tool === 'rect') ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  else if (tool === 'circle') {
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(1, Math.abs(b.x - a.x) / 2), Math.max(1, Math.abs(b.y - a.y) / 2), 0, 0, 2 * Math.PI);
    ctx.stroke();
  } else {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (tool !== 'arrow') return;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = Math.min(10 + ctx.lineWidth * 2, Math.hypot(b.x - a.x, b.y - a.y) * 0.4);
    ctx.beginPath();
    ctx.moveTo(b.x - head * Math.cos(angle - Math.PI / 6), b.y - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(angle + Math.PI / 6), b.y - head * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  }
}

function Drawing({dataUrl, height, nodeKey, width}: {dataUrl: string; height: number; nodeKey: NodeKey; width: number}) {
  const [editor] = useLexicalComposerContext();
  // A new drawing is ready to draw on; one that is there already opens with a click
  const [isOpen, setIsOpen] = useState(!dataUrl);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(COLORS[0][1]);
  const [size, setSize] = useState<number>(SIZES[0][1]);
  const [steps, setSteps] = useState({at: 0, urls: [dataUrl]});
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<string | null>(null);

  // What is saved is what is shown: also after undo in the note, or a change of size
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    const key = `${width}x${height} ${dataUrl}`;
    if (!ctx || shown.current === key) return;
    shown.current = key;
    const clear = () => {
      ctx.setTransform(SHARP, 0, 0, SHARP, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    };
    if (!dataUrl) return clear();
    const img = new Image();
    img.onload = () => {
      if (shown.current !== key) return;
      clear();
      ctx.drawImage(img, 0, 0, width, height);
    };
    img.src = dataUrl;
  }, [dataUrl, height, width]);

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [isOpen]);

  const change = (run: (node: DrawingNode) => void) =>
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isDrawingNode(node)) run(node.getWritable());
    });
  const store = (url: string) => {
    if (canvas.current && url) shown.current = `${width}x${height} ${url}`;
    change(node => {
      node.__dataUrl = url;
    });
  };
  const goTo = (at: number) => {
    if (at < 0 || at >= steps.urls.length) return;
    setSteps({...steps, at});
    change(node => {
      node.__dataUrl = steps.urls[at];
    });
  };
  const add = (url: string) => setSteps(prev => ({at: prev.at + 1, urls: [...prev.urls.slice(0, prev.at + 1), url]}));

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const el = event.currentTarget;
    const ctx = el.getContext('2d');
    if (!isOpen || !ctx || event.button > 0) return;
    event.preventDefault();
    el.setPointerCapture(event.pointerId);
    const at = (e: {clientX: number; clientY: number}) => {
      const area = el.getBoundingClientRect();
      return {x: ((e.clientX - area.left) * width) / area.width, y: ((e.clientY - area.top) * height) / area.height};
    };
    const from = at(event);
    const before = ctx.getImageData(0, 0, el.width, el.height);
    const isFree = tool === 'pen' || tool === 'eraser';
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = tool === 'eraser' ? size * 6 : size;
    ctx.lineCap = ctx.lineJoin = 'round';
    let last = from;
    const go = (to: Point) => {
      if (isFree) {
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      } else {
        ctx.putImageData(before, 0, 0);
        drawShape(ctx, tool, from, to);
      }
      last = to;
    };
    // A tap leaves a dot
    if (isFree) go({x: from.x + 0.01, y: from.y});
    const onMove = (e: PointerEvent) => (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]).forEach(step => go(at(step)));
    const onEnd = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onEnd);
      el.removeEventListener('pointercancel', onEnd);
      const url = el.toDataURL();
      add(url);
      store(url);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
  };
  const resize = (event: React.PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const grip = event.currentTarget;
    const el = canvas.current;
    if (!el) return;
    grip.setPointerCapture(event.pointerId);
    const from = {height: el.offsetHeight, width: el.offsetWidth, x: event.clientX, y: event.clientY};
    let next = {height, width};
    const onMove = (e: PointerEvent) => {
      next = {height: Math.round(Math.max(100, from.height + e.clientY - from.y)), width: Math.round(Math.max(200, from.width + e.clientX - from.x))};
      el.style.width = `${next.width}px`;
      el.style.aspectRatio = `${next.width} / ${next.height}`;
    };
    const onEnd = () => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onEnd);
      grip.removeEventListener('pointercancel', onEnd);
      if (next.width !== width || next.height !== height)
        change(node => {
          node.__width = next.width;
          node.__height = next.height;
        });
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onEnd);
    grip.addEventListener('pointercancel', onEnd);
  };
  const press = (label: string, Icon: LucideIcon, run: () => void, isOn?: boolean, isOff?: boolean) => (
    <button aria-label={label} aria-pressed={isOn} className={styles.tool} data-tip={label} disabled={isOff} key={label} onClick={run} type="button">
      <Icon strokeWidth={1.9} />
    </button>
  );

  return (
    <span className={styles.drawing} contentEditable={false} data-open={isOpen} ref={box}>
      <span className={styles.drawingArea}>
        <canvas
          aria-label={isOpen ? 'Drawing area' : 'Drawing. Click to change it.'}
          height={height * SHARP}
          onClick={() => setIsOpen(true)}
          onPointerDown={draw}
          ref={canvas}
          style={{aspectRatio: `${width} / ${height}`, width}}
          width={width * SHARP}
        />
        {isOpen && <span className={styles.drawingGrip} onPointerDown={resize} title="Drag to resize" />}
      </span>
      {isOpen && (
        <span aria-label="Drawing" className={styles.drawingTools} onMouseDown={stay} role="toolbar">
          {TOOLS.map(({Icon, label, tool: value}) => press(label, Icon, () => setTool(value), tool === value))}
          <span className={styles.divider} />
          {COLORS.map(([label, value]) => (
            <button
              aria-label={label}
              aria-pressed={color === value}
              className={styles.dot}
              data-tip={label}
              key={value}
              onClick={() => {
                setColor(value);
                if (tool === 'eraser') setTool('pen');
              }}
              type="button">
              <i style={{background: value}} />
            </button>
          ))}
          <span className={styles.divider} />
          {SIZES.map(([label, value]) => (
            <button aria-label={label} aria-pressed={size === value} className={styles.dot} data-tip={label} key={value} onClick={() => setSize(value)} type="button">
              <i style={{background: 'currentColor', height: value + 2, width: value + 2}} />
            </button>
          ))}
          <span className={styles.divider} />
          {press('Undo in the drawing', Undo2, () => goTo(steps.at - 1), undefined, steps.at === 0)}
          {press('Redo in the drawing', Redo2, () => goTo(steps.at + 1), undefined, steps.at === steps.urls.length - 1)}
          {press('Delete the drawing', Trash2, () =>
            editor.update(() => {
              const node = $getNodeByKey(nodeKey);
              node?.selectPrevious();
              node?.remove();
            }),
          )}
        </span>
      )}
    </span>
  );
}

export class DrawingNode extends DecoratorNode<React.ReactElement> {
  __dataUrl: string;
  __height: number;
  __width: number;

  static getType(): string {
    return 'drawing';
  }
  static clone(node: DrawingNode): DrawingNode {
    return new DrawingNode(node.__dataUrl, node.__width, node.__height, node.__key);
  }
  static importJSON(node: SerializedDrawingNode): DrawingNode {
    return $createDrawingNode(node);
  }
  static importDOM(): DOMConversionMap | null {
    return {
      // The mark is checked here, so every other picture goes to ImageNode
      img: (img: HTMLElement) => (img.hasAttribute('data-lexical-drawing') ? {conversion: convertDrawing, priority: 1} : null),
    };
  }

  constructor(dataUrl: string, width: number, height: number, key?: NodeKey) {
    super(key);
    this.__dataUrl = dataUrl;
    this.__width = width;
    this.__height = height;
  }

  exportJSON(): SerializedDrawingNode {
    return {...super.exportJSON(), dataUrl: this.__dataUrl, height: this.__height, type: 'drawing', version: 1, width: this.__width};
  }
  exportDOM(): DOMExportOutput {
    const img = document.createElement('img');
    img.src = this.__dataUrl;
    img.setAttribute('data-lexical-drawing', 'true');
    img.width = this.__width;
    img.height = this.__height;
    img.style.maxWidth = '100%';
    return {element: img};
  }
  createDOM(): HTMLElement {
    return document.createElement('div');
  }
  updateDOM(): false {
    return false;
  }
  isInline(): boolean {
    return false;
  }
  decorate(): React.ReactElement {
    return <Drawing dataUrl={this.__dataUrl} height={this.__height} nodeKey={this.__key} width={this.__width} />;
  }
}

function convertDrawing(element: HTMLElement): DOMConversionOutput {
  const img = element as HTMLImageElement;
  return {
    node: $createDrawingNode({
      dataUrl: img.getAttribute('src') || '',
      height: Number(img.getAttribute('height')) || HEIGHT,
      width: Number(img.getAttribute('width')) || WIDTH,
    }),
  };
}

export function $createDrawingNode({dataUrl = '', height = HEIGHT, width = WIDTH}: {dataUrl?: string; height?: number; width?: number} = {}): DrawingNode {
  return $applyNodeReplacement(new DrawingNode(dataUrl, width, height));
}

export function $isDrawingNode(node: LexicalNode | null | undefined): node is DrawingNode {
  return node instanceof DrawingNode;
}
