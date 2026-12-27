/* eslint-disable react-memo/require-memo -- lists of small functions, not components */
import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** A piece of a parsed answer (as Markdown first, as HTML after). */
interface Piece {
  children?: Piece[];
  properties?: Record<string, unknown>;
  tagName?: string;
  type: string;
  value?: string;
}

/** The same names the editor gives its text, so an answer looks like a note. */
const NAMES: Record<string, string> = {
  a: 'lexical-link',
  blockquote: 'lex-quote',
  em: 'lex-i',
  h1: 'lex-h2',
  h2: 'lex-h2',
  h3: 'lex-h3',
  h4: 'lex-h3',
  h5: 'lex-h3',
  h6: 'lex-h3',
  hr: 'lex-hr',
  li: 'lex-li',
  ol: 'lex-ol',
  p: 'lex-p',
  pre: 'lex-code-block',
  strong: 'lex-b',
  table: 'lexical-table',
  td: 'lexical-table-cell',
  th: 'lexical-table-cell lexical-table-cell-header',
  ul: 'lex-ul',
};
function dress(node: Piece, inCode = false) {
  for (const child of node.children || []) {
    if (!child.tagName) continue;
    const name = child.tagName === 'code' && !inCode ? 'lex-inline-code' : NAMES[child.tagName];
    child.properties = {
      ...child.properties,
      ...(name ? {className: name} : {}),
      ...(child.tagName === 'a' ? {rel: 'noopener noreferrer', target: '_blank'} : {}),
    };
    dress(child, child.tagName === 'pre');
  }
}
/** A line break in the answer stays a line break (Markdown would join the lines). */
function keepLines(node: Piece) {
  node.children = node.children?.flatMap(child => {
    if (child.type === 'text' && child.value?.includes('\n')) return child.value.split('\n').flatMap((value, i) => (i ? [{type: 'break'}, {type: 'text', value}] : [{type: 'text', value}]));
    if (child.children) keepLines(child);
    return [child];
  });
}
const REMARK = [remarkGfm, () => keepLines];
const REHYPE = [() => (tree: Piece) => dress(tree)];

/** An AI answer written in Markdown. Kept in its own file so it loads only when an answer arrives. */
export default function AiMarkdown({text}: {text: string}) {
  return (
    <ReactMarkdown rehypePlugins={REHYPE} remarkPlugins={REMARK}>
      {text}
    </ReactMarkdown>
  );
}

/** The same answer as HTML, to insert into a note. */
export async function aiMarkdownHtml(text: string): Promise<string> {
  const {renderToStaticMarkup} = await import('react-dom/server');
  return renderToStaticMarkup(<AiMarkdown text={text} />);
}
