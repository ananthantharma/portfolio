'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {FileSearch} from 'lucide-react';
import React, {useState} from 'react';

import {uploadChatFile} from '@/lib/chatUpload';

import AiWindow from './AiWindow';
import styles from './AiWindow.module.css';
import {PICTURE_MODELS, readAnswer, ToolProps, useModel, useRun} from './ask';
import {CopyButton, FileBox, Written} from './parts';

const ACCEPT = '.pdf,.docx,.xlsx,.xls,.csv';
const kindOf = (file: File) => {
  const end = file.name.toLowerCase().split('.').pop() || '';
  if (end === 'pdf' || file.type === 'application/pdf') return 'pdf';
  if (end === 'docx') return 'word';
  return ['csv', 'xls', 'xlsx'].includes(end) ? 'excel' : null;
};

/** What the assessment gets to read: a PDF as it is, the text of a Word or Excel file. */
async function contentsOf(file: File) {
  const kind = kindOf(file);
  if (kind === 'pdf') return {fileType: 'pdf', fileUrl: await uploadChatFile(file)};
  const data = await file.arrayBuffer();
  // These readers are large: they load when a file needs them
  if (kind === 'word') return {fileType: 'text', text: (await (await import('mammoth')).default.extractRawText({arrayBuffer: data})).value};
  const XLSX = await import('xlsx');
  const book = XLSX.read(new Uint8Array(data), {type: 'array'});
  return {fileType: 'text', text: book.SheetNames.map(name => `${XLSX.utils.sheet_to_csv(book.Sheets[name])}\n\n`).join('')};
}

/** A written assessment of a document. */
export default function DocumentAssessment({isOpen, onClose}: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useModel('assessment', PICTURE_MODELS);
  const run = useRun();
  if (!isOpen) return null;

  const take = (picked: File) => {
    const isKnown = !!kindOf(picked);
    setProblem(isKnown ? null : `“${picked.name}” can’t be read here. Use a PDF, Word or Excel file.`);
    if (!isKnown) return;
    setFile(picked);
    setAnswer('');
  };
  const ask = () =>
    run.start(file && kindOf(file) === 'pdf' ? 'Sending the document…' : 'Reading the document…', async (signal, say) => {
      if (!file) return;
      const contents = await contentsOf(file);
      if (signal.aborted) return;
      say('Writing the assessment…');
      const res = await fetch('/api/gemini/assess', {
        body: JSON.stringify({apiKey: 'GEMINI_SCOPED', model: model.id, ...contents}),
        headers: {'Content-Type': 'application/json'},
        method: 'POST',
        signal,
      });
      setAnswer(await readAnswer(res));
    });
  const clear = () => {
    run.stop();
    setFile(null);
    setAnswer('');
    setProblem(null);
  };
  return (
    <AiWindow
      Icon={FileSearch}
      actions={<CopyButton isMarkdown text={answer} />}
      ask={
        <>
          <FileBox accept={ACCEPT} file={file} hint="PDF, Word or Excel" onFile={take} onRemove={() => setFile(null)} title="Drop a document" />
          {problem && (
            <p className={styles.error} role="alert">
              {problem}
            </p>
          )}
        </>
      }
      canRun={!!file}
      empty={{body: 'What the document says, what stands out, and what to look at more closely.', title: 'The assessment appears here'}}
      goLabel="Assess document"
      model={model}
      models={PICTURE_MODELS}
      onClear={file || answer ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRun={() => void ask()}
      run={run}
      subtitle="Reads a document and writes down what matters in it. Gemini Pro is slower and goes deeper."
      title="Document assessment">
      {answer && <Written text={answer} />}
    </AiWindow>
  );
}
