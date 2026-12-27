'use client';
import {useRef, useState} from 'react';

/** The same functions every time, always running the newest version: rows that get them don't have to be drawn again. */
export function useStable<T extends object>(handlers: T): T {
  const latest = useRef(handlers);
  latest.current = handlers;
  const [stable] = useState(() => {
    const names = Object.keys(handlers) as (keyof T)[];
    return Object.fromEntries(names.map(name => [name, (...args: unknown[]) => (latest.current[name] as (...all: unknown[]) => unknown)(...args)])) as T;
  });
  return stable;
}
