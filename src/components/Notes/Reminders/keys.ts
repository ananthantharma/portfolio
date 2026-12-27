import type React from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import type {Task} from '../../Tasks/types';
import type {On} from './menus';

/** Every line or card that is shown, in reading order. */
export const itemsIn = (root: ParentNode | null | undefined) => Array.from(root?.querySelectorAll<HTMLElement>('[data-row], [data-card]') || []);
const go = (to?: HTMLElement | null) => {
  to?.focus({preventScroll: true});
  to?.scrollIntoView({block: 'nearest', inline: 'nearest'});
};
/** Once something is out of the list, the keyboard goes on to the one beside it. */
function keepPlace(here: HTMLElement) {
  const all = itemsIn(here.closest('[data-items]'));
  const at = all.indexOf(here);
  const beside = all[at + 1] || all[at - 1];
  requestAnimationFrame(() => {
    if (!here.isConnected && (document.activeElement === document.body || !document.activeElement)) go(beside);
  });
}
/** To the card at the same height in the next column that has any. */
function across(here: HTMLElement, by: number) {
  const lanes = Array.from(here.closest('[data-items]')?.querySelectorAll('[data-lane]') || []);
  const lane = here.closest('[data-lane]');
  const at = itemsIn(lane).indexOf(here);
  for (let i = lanes.indexOf(lane as Element) + by; lanes[i]; i += by) {
    const cards = itemsIn(lanes[i]);
    if (cards.length) return go(cards[Math.min(at, cards.length - 1)]);
  }
}

/** What the keys do on a line or a card. Also when the keyboard is on one of its buttons, but never while typing. */
export function itemKeys(e: React.KeyboardEvent<HTMLElement>, task: Task, isOpen: boolean, on: On) {
  const here = e.currentTarget;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !(e.target instanceof Node) || !here.contains(e.target) || isTyping(e.target)) return;
  const isCard = here.matches('[data-card]');
  const step = (by: number) => {
    const all = itemsIn(isCard ? here.closest('[data-lane]') : here.closest('[data-items]'));
    go(all[all.indexOf(here) + by]);
  };
  const leave = (act: () => void) => {
    keepPlace(here);
    act();
  };
  const keys: Record<string, () => void> = {
    ArrowDown: () => step(1),
    ArrowLeft: () => (isCard ? across(here, -1) : isOpen && on.toggleFold(task)),
    ArrowRight: () => (isCard ? across(here, 1) : !isOpen && on.toggleFold(task)),
    ArrowUp: () => step(-1),
    Delete: () => leave(() => on.remove(task)),
    c: () => on.nextColour(task),
    d: () => on.due(e, task),
    e: () => on.edit(task),
    p: () => on.priority(e, task),
    s: () => on.toggleStar(task),
    x: () => leave(() => on.toggle(task)),
  };
  // On a button these press it
  if (e.target === here) keys.Enter = () => on.edit(task);
  const act = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act) return;
  e.preventDefault();
  act();
}
