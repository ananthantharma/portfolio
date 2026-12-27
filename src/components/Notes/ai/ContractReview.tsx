'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {Scale} from 'lucide-react';
import React, {useState} from 'react';

import {notify} from '../shell/feedback';
import AiWindow from './AiWindow';
import styles from './AiWindow.module.css';
import {askAI, MODEL_OPTIONS, readJson, ToolProps, useModel, useRun} from './ask';
import {CopyButton, More, PictureBox, TextBox, usePicture} from './parts';
import {CONTRACT} from './prompts';

interface Review {
  assessment: {commercial: string; legal: string};
  casualResponse: string;
  draftResponse: string;
  recommendedStance: string;
  riskLevel: string;
  transcriptionCheck: string;
}
const RISK: Record<string, [tone: string, label: string]> = {high: ['red', 'High risk'], low: ['green', 'Low risk'], medium: ['yellow', 'Medium risk']};

/** The owner's side of a contract negotiation: what a vendor's redlines would cost, and what to answer. */
export default function ContractReview({isOpen, onClose}: ToolProps) {
  const {onPaste, picture, setPicture, take} = usePicture(message => notify(message, {tone: 'error'}));
  const [text, setText] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [model, setModel] = useModel('contract');
  const run = useRun();
  if (!isOpen) return null;

  const words = text.trim();
  const canSee = model.supportsImages;
  const ask = () =>
    run.start('Weighing the commercial and legal risk…', async signal => {
      const attachments = picture && canSee ? [{content: picture.dataUrl, mimeType: picture.mimeType, type: 'image' as const}] : [];
      const prompt = `${CONTRACT}${words ? `\n\nVendor comments / email chain:\n${words}` : ''}`;
      setReview(readJson<Review>(await askAI({attachments, model, prompt, signal})));
    });
  const clear = () => {
    run.stop();
    setPicture(null);
    setText('');
    setReview(null);
  };
  const [tone, risk] = RISK[String(review?.riskLevel).toLowerCase()] || RISK.medium;
  return (
    <AiWindow
      Icon={Scale}
      ask={
        <>
          <div>
            <div className={styles.label}>Picture of the redlines</div>
            <PictureBox onFile={file => void take(file)} onRemove={() => setPicture(null)} picture={picture} />
            {picture && !canSee && <p className={styles.hint}>{model.label} can’t read pictures, so only your text is sent. Pick a Gemini model to include it.</p>}
          </div>
          <TextBox label="Vendor comments or emails" onChange={setText} placeholder="Paste comments, an email chain or negotiation notes" value={text} />
        </>
      }
      canRun={!!words || (!!picture && canSee)}
      empty={{body: 'A picture of the redlines, the vendor’s comments, or both. You get the risk, what to hold firm on, and two replies to send.', title: 'The review appears here'}}
      goLabel="Assess risk"
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || picture || review ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onPaste={onPaste}
      onRun={() => void ask()}
      run={run}
      size="large"
      subtitle="Looks at a vendor’s redlines and comments from OPG’s side, as the owner."
      title="Contract review">
      {review && (
        <article className={`${styles.sheet} ${styles.review}`}>
          <header>
            <span className={styles.verdict} data-tone={tone}>
              {risk}
            </span>
          </header>
          <section>
            <h4>Hold firm on</h4>
            <p>{review.recommendedStance}</p>
          </section>
          <div className={styles.pair}>
            <section>
              <h4>Commercial impact</h4>
              <p>{review.assessment?.commercial}</p>
            </section>
            <section>
              <h4>Legal impact</h4>
              <p>{review.assessment?.legal}</p>
            </section>
          </div>
          {review.transcriptionCheck && (
            <More className={styles.checkFirst} isOpen label="Check what it read before you rely on this">
              <p>{review.transcriptionCheck}</p>
            </More>
          )}
          {review.casualResponse && (
            <section>
              <div className={styles.reply}>
                <h4>Casual reply</h4>
                <CopyButton name="Copy the casual reply" text={review.casualResponse} />
              </div>
              <p className={styles.quote}>{review.casualResponse}</p>
            </section>
          )}
          {review.draftResponse && (
            <section>
              <div className={styles.reply}>
                <h4>Formal reply</h4>
                <CopyButton name="Copy the formal reply" text={review.draftResponse} />
              </div>
              <p className={styles.quote}>{review.draftResponse}</p>
            </section>
          )}
        </article>
      )}
    </AiWindow>
  );
}
