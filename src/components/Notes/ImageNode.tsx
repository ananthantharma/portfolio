'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- Lexical keeps one of these per picture and redraws it only when the picture changes */
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {useLexicalNodeSelection} from '@lexical/react/useLexicalNodeSelection';
import {
  $applyNodeReplacement,
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  DOMConversionMap,
  DOMConversionOutput,
  DOMExportOutput,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical';
import React, {useEffect, useRef} from 'react';

import styles from './editor/editor.module.css';

/*
 * A picture in the text. The picture itself is stored in the note (as a data URL), so it needs
 * no upload and is always there with it.
 */

type Picture = {altText: string; height?: number; src: string; width?: number};
export type SerializedImageNode = Spread<Picture, SerializedLexicalNode>;

function ImageComponent({altText, height, nodeKey, src, width}: Picture & {nodeKey: NodeKey}) {
  const [editor] = useLexicalComposerContext();
  const [isPicked, setIsPicked, unpickAll] = useLexicalNodeSelection(nodeKey);
  const img = useRef<HTMLImageElement>(null);

  useEffect(
    () =>
      editor.registerCommand(
        CLICK_COMMAND,
        event => {
          if (event.target !== img.current) return false;
          if (!event.shiftKey) unpickAll();
          setIsPicked(true);
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor, setIsPicked, unpickAll],
  );
  useEffect(() => {
    if (!isPicked) return;
    const remove = (event: KeyboardEvent) => {
      if (!$isNodeSelection($getSelection())) return false;
      event.preventDefault();
      const node = $getNodeByKey(nodeKey);
      node?.selectPrevious();
      node?.remove();
      return true;
    };
    const offDelete = editor.registerCommand(KEY_DELETE_COMMAND, remove, COMMAND_PRIORITY_LOW);
    const offBackspace = editor.registerCommand(KEY_BACKSPACE_COMMAND, remove, COMMAND_PRIORITY_LOW);
    return () => {
      offDelete();
      offBackspace();
    };
  }, [editor, isPicked, nodeKey]);

  const resize = (event: React.PointerEvent<HTMLSpanElement>) => {
    const el = img.current;
    if (!el) return;
    event.preventDefault();
    const grip = event.currentTarget;
    const from = {width: el.getBoundingClientRect().width, x: event.clientX};
    let next = from.width;
    grip.setPointerCapture(event.pointerId);
    const onMove = (move: PointerEvent) => {
      next = Math.round(Math.max(60, from.width + move.clientX - from.x));
      el.style.width = `${next}px`;
      el.style.height = 'auto';
    };
    const onEnd = () => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onEnd);
      grip.removeEventListener('pointercancel', onEnd);
      if (next === from.width) return;
      editor.update(() => {
        const node = $getNodeByKey(nodeKey);
        if ($isImageNode(node)) node.setWidth(next);
      });
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onEnd);
    grip.addEventListener('pointercancel', onEnd);
  };

  return (
    <span className={styles.picture} data-picked={isPicked} data-picture>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={altText} draggable={false} ref={img} src={src} style={{height: height ? `${height}px` : 'auto', width: width ? `${width}px` : 'auto'}} />
      <span className={styles.grip} data-tip="Drag to resize" onPointerDown={resize} />
    </span>
  );
}

export class ImageNode extends DecoratorNode<React.ReactElement> {
  __altText: string;
  __height?: number;
  __src: string;
  __width?: number;

  static getType(): string {
    return 'image';
  }
  static clone(node: ImageNode): ImageNode {
    return new ImageNode(node.__src, node.__altText, node.__width, node.__height, node.__key);
  }
  static importJSON(node: SerializedImageNode): ImageNode {
    return $createImageNode(node);
  }
  static importDOM(): DOMConversionMap | null {
    return {img: () => ({conversion: convertImgElement, priority: 0})};
  }

  constructor(src: string, altText: string, width?: number, height?: number, key?: NodeKey) {
    super(key);
    this.__src = src;
    this.__altText = altText;
    this.__width = width;
    this.__height = height;
  }

  /** The height follows by itself. */
  setWidth(width: number) {
    const node = this.getWritable();
    node.__width = width;
    node.__height = undefined;
  }
  exportJSON(): SerializedImageNode {
    return {...super.exportJSON(), altText: this.__altText, height: this.__height, src: this.__src, type: 'image', version: 1, width: this.__width};
  }
  exportDOM(): DOMExportOutput {
    const img = document.createElement('img');
    img.src = this.__src;
    img.alt = this.__altText;
    if (this.__width) img.width = this.__width;
    if (this.__height) img.height = this.__height;
    img.style.maxWidth = '100%';
    return {element: img};
  }
  createDOM(): HTMLElement {
    const span = document.createElement('span');
    span.style.display = 'inline-block';
    span.style.maxWidth = '100%';
    return span;
  }
  updateDOM(): false {
    return false;
  }
  decorate(): React.ReactElement {
    return <ImageComponent altText={this.__altText} height={this.__height} nodeKey={this.__key} src={this.__src} width={this.__width} />;
  }
  isInline(): boolean {
    return false;
  }
}

function convertImgElement(element: Node): DOMConversionOutput {
  const img = element as HTMLImageElement;
  return {node: $createImageNode({altText: img.alt ?? '', height: Number(img.getAttribute('height')) || undefined, src: img.src, width: Number(img.getAttribute('width')) || undefined})};
}

export function $createImageNode({altText, height, src, width}: {altText?: string; height?: number; src: string; width?: number}): ImageNode {
  return $applyNodeReplacement(new ImageNode(src, altText ?? '', width, height));
}

export function $isImageNode(node: LexicalNode | null | undefined): node is ImageNode {
  return node instanceof ImageNode;
}
