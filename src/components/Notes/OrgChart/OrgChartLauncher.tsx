'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- opened now and then */
import {Network} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import lib from '../shell/library.module.css';
import ui from '../shell/ui.module.css';
import Window, {CloseButton} from '../shell/Window';
import {chartApi, type Everything, words} from './chartApi';
import styles from './OrgChart.module.css';
import OrgChartWindow from './OrgChartWindow';

type Listen = (e: KeyboardEvent) => void;
/** Part of the window from the start, so the keys of what is loaded later are heard before the window's own: Esc first closes a panel. */
function Keys({on}: {on: React.RefObject<Listen | null>}) {
  useEffect(() => {
    const listen: Listen = e => on.current?.(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [on]);
  return null;
}

/** The Org charts window. It loads your charts and the people in your People notebooks as it opens. */
export default function OrgChartLauncher({onClose, onOpenSection}: {onClose: () => void; onOpenSection: (sectionId: string, notebookId?: string) => void}) {
  const [all, setAll] = useState<Everything | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isGone = useRef(false);
  const keys = useRef<Listen | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const found = await chartApi.load();
      if (!isGone.current) setAll(found);
    } catch (cause) {
      if (!isGone.current) setError(words(cause));
    }
  }, []);
  useEffect(() => {
    isGone.current = false;
    void load();
    return () => {
      isGone.current = true;
    };
  }, [load]);

  return (
    <Window height="100%" label="Org charts" onClose={onClose} width="100%">
      {frame => (
        <>
          <Keys on={keys} />
          {all ? (
            <OrgChartWindow
              all={all}
              keys={keys}
              onClose={() => void frame.close()}
              onOpenPage={({categoryId, sectionId}) => {
                if (sectionId) onOpenSection(sectionId, categoryId || undefined);
                onClose();
              }}
            />
          ) : (
            <div className={styles.window}>
              <header className={styles.head}>
                <h2>
                  <Network /> <span className={styles.title}>Org charts</span>
                </h2>
                <div className={styles.ends}>
                  <CloseButton onClose={() => void frame.close()} />
                </div>
              </header>
              <div className={styles.canvas}>
                {error ? (
                  <div className={lib.empty} role="alert">
                    <b>Your org charts couldn’t be loaded</b>
                    <p>{error}</p>
                    <button className={`${ui.btn} ${ui.primary}`} onClick={() => void load()} type="button">
                      Try again
                    </button>
                  </div>
                ) : (
                  <div aria-label="Loading" className={styles.loading} role="status">
                    <i />
                    <div>
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Window>
  );
}
