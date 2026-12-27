'use client';
import {useEffect, useRef} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

/** A paste anywhere on the page, unless it is meant for a field or for a window in front of it. */
export function usePagePaste(onPaste: (e: ClipboardEvent) => void) {
  const latest = useRef(onPaste);
  latest.current = onPaste;
  useEffect(() => {
    const take = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target) || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      latest.current(e);
    };
    window.addEventListener('paste', take);
    return () => window.removeEventListener('paste', take);
  }, []);
}
