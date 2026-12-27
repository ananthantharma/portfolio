'use client';
/* eslint-disable react-memo/require-usememo -- drawn once per answer */
import React, {useEffect, useState} from 'react';

import {readable} from './readable';
import styles from './TurnView.module.css';

let Markdown: typeof import('../AiMarkdown').default | undefined;
/** Fetches the part that draws Markdown. Asked for with the question, it is there before the answer. */
export const readyMarkdown = () =>
  import('../AiMarkdown').then(
    made => void (Markdown = made.default),
    () => undefined,
  );

/** An answer, written in Markdown. Until that can be drawn, the words are there as they came. */
const Answer = React.memo(function Answer({text}: {text: string}) {
  const [, setIsReady] = useState(!!Markdown);
  useEffect(() => {
    if (!Markdown) void readyMarkdown().then(() => setIsReady(true));
  }, []);
  return (
    <div aria-label="Answer" className={`${styles.answer} lex-content`} data-answer role="group">
      {Markdown ? <Markdown text={readable(text)} /> : <p className={styles.plain}>{text}</p>}
    </div>
  );
});
export default Answer;
