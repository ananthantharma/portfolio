'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {UserRoundPen} from 'lucide-react';
import React, {useState} from 'react';

import AiWindow from './AiWindow';
import styles from './AiWindow.module.css';
import {askAI, MODEL_OPTIONS, ToolProps, useModel, useRun} from './ask';
import {CopyButton, Editable, More, TextBox, Written} from './parts';
import {HUMANIZER} from './prompts';

const MAX = 8000;
const ONLY = 'no preamble, no labels, no meta-commentary.';
const draftOf = (text: string) => `${HUMANIZER}

Now humanize the following text. Apply all the rules above. Output ONLY the rewritten text — ${ONLY}

<text_to_humanize>
${text}
</text_to_humanize>`;
const tellsOf = (draft: string) => `What makes the following text obviously AI-generated? List the remaining tells briefly as bullet points. Be specific and concise — identify actual phrases or patterns, not vague generalities. Output ONLY the bullet points, nothing else.

<text>
${draft}
</text>`;
const finalOf = (draft: string, tells: string) => `${HUMANIZER}

A draft humanization was produced, but it still has these AI tells:

${tells}

Now revise the draft to eliminate those remaining tells. Make it sound like a real human wrote it. Output ONLY the final revised text — ${ONLY}

<draft_to_revise>
${draft}
</draft_to_revise>`;

const NOTHING = {draft: '', final: '', tells: ''};

/** Rewrites text in three passes until it no longer sounds like a machine wrote it. */
export default function Humanizer({isOpen, onClose}: ToolProps) {
  const [text, setText] = useState('');
  const [made, setMade] = useState(NOTHING);
  const [model, setModel] = useModel('humanizer');
  const run = useRun();
  if (!isOpen) return null;

  const ask = () =>
    run.start('Pass 1 of 3: rewriting…', async (signal, say) => {
      const draft = await askAI({model, prompt: draftOf(text), signal});
      setMade({draft, final: '', tells: ''});
      say('Pass 2 of 3: looking for what still sounds like AI…');
      const tells = await askAI({model, prompt: tellsOf(draft), signal});
      setMade({draft, final: '', tells});
      say('Pass 3 of 3: taking it out…');
      const final = await askAI({model, prompt: finalOf(draft, tells), signal});
      setMade({draft, final, tells});
    });
  const clear = () => {
    run.stop();
    setText('');
    setMade(NOTHING);
  };
  const {draft, final, tells} = made;
  return (
    <AiWindow
      Icon={UserRoundPen}
      actions={<CopyButton text={final || draft} />}
      ask={<TextBox isFirst label="Text to humanize" max={MAX} onChange={setText} placeholder="Paste text that sounds like AI wrote it" value={text} />}
      canRun={!!text.trim() && text.length <= MAX}
      empty={{body: 'It rewrites the text, looks for what still gives it away, and takes that out too.', title: 'Your text appears here'}}
      goLabel="Humanize"
      isPartial={!!draft && !final}
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || draft ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRun={() => void ask()}
      run={run}
      subtitle="Makes AI-written text sound like a person, in three passes."
      title="Humanizer">
      {draft && (
        <>
          <Editable isBusy={run.isBusy} label="Humanized text" onChange={value => setMade({...made, final: value})} value={final || draft} />
          {tells && (
            <More className={styles.aside} label="What gave it away">
              <Written text={tells} />
            </More>
          )}
          {final && (
            <More className={styles.aside} label="First draft">
              <p className={styles.plain}>{draft}</p>
            </More>
          )}
        </>
      )}
    </AiWindow>
  );
}
