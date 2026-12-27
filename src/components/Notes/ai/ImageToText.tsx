'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {ScanText} from 'lucide-react';
import React, {useState} from 'react';

import {notify} from '../shell/feedback';
import AiWindow from './AiWindow';
import {askAI, PICTURE_MODELS, ToolProps, useModel, useRun} from './ask';
import {CopyButton, PictureBox, usePicture, Written} from './parts';
import {READ_PICTURE} from './prompts';

/** Copies the text, lists and tables out of a picture. */
export default function ImageToText({isOpen, onClose}: ToolProps) {
  const {onPaste, picture, setPicture, take} = usePicture(message => notify(message, {tone: 'error'}));
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useModel('image-text', PICTURE_MODELS);
  const run = useRun();
  if (!isOpen) return null;

  const ask = () =>
    run.start('Reading the picture…', async signal => {
      if (!picture) return;
      const attachments = [{content: picture.dataUrl.slice(picture.dataUrl.indexOf(',') + 1), mimeType: picture.mimeType, type: 'image' as const}];
      setAnswer(await askAI({attachments, model, prompt: 'Extract text from this image.', signal, system: READ_PICTURE}));
    });
  const clear = () => {
    run.stop();
    setPicture(null);
    setAnswer('');
  };
  return (
    <AiWindow
      Icon={ScanText}
      actions={<CopyButton isMarkdown text={answer} />}
      ask={<PictureBox onFile={file => void take(file)} onRemove={() => setPicture(null)} picture={picture} />}
      canRun={!!picture}
      empty={{body: 'Tables stay tables when you paste them into a note, Word or an email.', title: 'The text appears here'}}
      goLabel="Get the text"
      model={model}
      models={PICTURE_MODELS}
      onClear={picture || answer ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onPaste={onPaste}
      onRun={() => void ask()}
      run={run}
      subtitle="Copies the text, lists and tables out of a photo or a screenshot."
      title="Image to text">
      {answer && <Written text={answer} />}
    </AiWindow>
  );
}
