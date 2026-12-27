'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {Briefcase} from 'lucide-react';
import React, {useState} from 'react';

import ui from '../shell/ui.module.css';
import AiWindow from './AiWindow';
import {askAI, MODEL_OPTIONS, ToolProps, useModel, useRun} from './ask';
import {CopyButton, Editable, TextBox} from './parts';
import {EXECUTIVE_EMAIL} from './prompts';

/** Turns a draft into a short email that asks for one thing. */
export default function ExecutiveEmail({isOpen, onClose, onInsert}: ToolProps & {onInsert?: (text: string) => void}) {
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useModel('executive');
  const run = useRun();
  if (!isOpen) return null;

  const ask = () => run.start('Cutting it down to the ask…', async signal => setAnswer(await askAI({model, prompt: `${EXECUTIVE_EMAIL}\n\n"${text}"`, signal})));
  const clear = () => {
    run.stop();
    setText('');
    setAnswer('');
  };
  return (
    <AiWindow
      Icon={Briefcase}
      actions={
        <>
          <CopyButton text={answer} />
          {onInsert && (
            <button
              className={ui.btn}
              onClick={() => {
                onInsert(answer);
                onClose();
              }}
              type="button">
              Insert into note
            </button>
          )}
        </>
      }
      ask={<TextBox isFirst label="Draft email" onChange={setText} placeholder="Paste your draft, however long it is" value={text} />}
      canRun={!!text.trim()}
      empty={{body: 'It opens with the ask, gives three reasons in a sentence each, and closes with the ask again.', title: 'Your email appears here'}}
      goLabel="Write the email"
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || answer ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRun={() => void ask()}
      run={run}
      subtitle="Turns a draft into a two-minute read for a busy decision maker."
      title="Executive email">
      {answer && <Editable isBusy={run.isBusy} label="Email" onChange={setAnswer} value={answer} />}
    </AiWindow>
  );
}
