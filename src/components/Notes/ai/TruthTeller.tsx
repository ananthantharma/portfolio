'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {ShieldQuestion} from 'lucide-react';
import React, {useState} from 'react';

import AiWindow from './AiWindow';
import {askAI, MODEL_OPTIONS, ToolProps, useModel, useRun} from './ask';
import {CopyButton, TextBox, Written} from './parts';
import {TRUTH_TELLER} from './prompts';

const MAX = 8000;

/** Pushes back on a plan or an argument before it agrees with any of it. */
export default function TruthTeller({isOpen, onClose}: ToolProps) {
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useModel('truth');
  const run = useRun();
  if (!isOpen) return null;

  const ask = () => run.start('Looking for the weakest point…', async signal => setAnswer(await askAI({model, prompt: `${TRUTH_TELLER}\n\n${text}`, signal})));
  const clear = () => {
    run.stop();
    setText('');
    setAnswer('');
  };
  return (
    <AiWindow
      Icon={ShieldQuestion}
      actions={<CopyButton isMarkdown text={answer} />}
      ask={<TextBox isFirst label="Your plan or argument" max={MAX} onChange={setText} placeholder="Paste an idea, a plan, a strategy or an argument" value={text} />}
      canRun={!!text.trim() && text.length <= MAX}
      empty={{body: 'It leads with what is missing, and agrees only with what holds up.', title: 'The pushback appears here'}}
      goLabel="Tell the truth"
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || answer ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRun={() => void ask()}
      run={run}
      subtitle="Tests your plan before it agrees with any of it."
      title="Truth teller">
      {answer && <Written text={answer} />}
    </AiWindow>
  );
}
