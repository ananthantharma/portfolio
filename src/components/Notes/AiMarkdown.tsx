import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const PLUGINS = [remarkGfm];

/** An AI answer written in Markdown. Kept in its own file so the editor loads it only when an answer arrives. */
export default function AiMarkdown({text}: {text: string}) {
  return <ReactMarkdown remarkPlugins={PLUGINS}>{text}</ReactMarkdown>;
}

/** The same answer as HTML, to insert into a note. */
export async function aiMarkdownHtml(text: string): Promise<string> {
  const {renderToStaticMarkup} = await import('react-dom/server');
  return renderToStaticMarkup(<AiMarkdown text={text} />);
}
