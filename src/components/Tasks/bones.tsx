'use client';
import React from 'react';

import styles from './bones.module.css';

const widths = (list: string[]) => list.map((w, i) => <i key={i} style={{['--w' as string]: w}} />);

/** The list of tasks, before it arrives. */
export const RowBones = React.memo(function RowBones({count = 8}: {count?: number}) {
  return (
    <div aria-label="Loading your tasks" className={styles.bones} role="status">
      {Array.from({length: count}, (_, i) => (
        <div className={styles.row} key={i}>
          <i />
          <i style={{['--w' as string]: `${[68, 46, 80, 57, 72, 40, 62, 51][i % 8]}%`}} />
        </div>
      ))}
    </div>
  );
});

/** A task's form, while its code loads. */
export const FormBones = React.memo(function FormBones() {
  return (
    <div aria-label="Opening the task" className={`${styles.bones} ${styles.form}`} role="status">
      <i className={styles.title} style={{['--w' as string]: '62%'}} />
      {widths(['88%', '70%', '80%', '64%', '76%', '92%', '48%'])}
    </div>
  );
});

/** A task's page, while it opens. */
export const PageBones = React.memo(function PageBones() {
  return (
    <div aria-label="Opening the page" className={`${styles.bones} ${styles.page}`} role="status">
      <i className={styles.title} style={{['--w' as string]: '45%'}} />
      {widths(['96%', '90%', '94%', '58%'])}
    </div>
  );
});
