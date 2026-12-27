/* eslint-disable react-memo/require-memo -- grey lines, drawn once */
import React from 'react';

import styles from './frame.module.css';

const Bone = ({h = 10, w}: {h?: number; w: number | string}) => <span className={styles.bone} style={{height: h, width: w}} />;

/** Lines where the note's text will be. */
export const NoteBones = React.memo(function NoteBones() {
  return (
    <div aria-label="Loading" className={`${styles.bones} ${styles.loadNote}`} role="status">
      <Bone h={24} w="58%" />
      <Bone h={14} w="34%" />
      <span style={{height: 6}} />
      {['96%', '91%', '97%', '64%'].map(w => (
        <Bone h={12} key={w} w={w} />
      ))}
      <span style={{height: 4}} />
      {['88%', '94%', '42%'].map(w => (
        <Bone h={12} key={w} w={w} />
      ))}
    </div>
  );
});

/**
 * The page before it has loaded: the same frame, in the same places, so nothing jumps when the
 * real one takes over. Widths come from the script in src/app/notes/layout.tsx.
 */
const Skeleton = React.memo(function Skeleton() {
  return (
    <div aria-busy="true" className={styles.frame}>
      <div className={styles.side}>
        <div className={styles.bones} style={{gap: 16, padding: '12px 9px'}}>
          <Bone h={20} w={22} />
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Bone h={18} key={i} w={22} />
          ))}
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.bar}>
          <div className={styles.bones} style={{paddingLeft: 8}}>
            <Bone w={180} />
          </div>
        </div>
        <div className={styles.columns}>
          <div className={styles.loadList}>
            <div className={styles.bones} style={{gap: 18}}>
              {[74, 52, 63, 48, 70, 57].map(w => (
                <Bone key={w} w={`${w}%`} />
              ))}
            </div>
          </div>
          <div className={styles.sheet}>
            <NoteBones />
          </div>
          <div className={styles.loadTasks}>
            <div className={styles.bones} style={{gap: 20, padding: '20px 16px'}}>
              {[40, 84, 76, 88, 69, 81].map(w => (
                <Bone key={w} w={`${w}%`} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className={styles.phoneBar} />
    </div>
  );
});

export default Skeleton;
