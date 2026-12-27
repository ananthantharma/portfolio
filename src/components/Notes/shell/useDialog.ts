'use client';
import {useEffect, useRef} from 'react';

import {useLayer} from './backCloses';

/**
 * Opens a native dialog as soon as it is drawn. The browser gives its first field the keyboard; on a touch screen
 * that would cover half of what there is to tap, so there its first part takes the focus.
 */
export function useDialog(onClose: () => void) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayer(onClose);
  useEffect(() => {
    const el = dialog.current;
    if (!el || el.open) return;
    const first = el.firstElementChild;
    if (first instanceof HTMLElement && window.matchMedia('(pointer: coarse)').matches) {
      first.setAttribute('autofocus', '');
      first.tabIndex = -1;
    }
    el.showModal();
  }, []);
  return dialog;
}
