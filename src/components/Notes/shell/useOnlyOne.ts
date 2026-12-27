'use client';
import {useEffect, useState} from 'react';

const waiting = new Map<string, Array<(isIt: boolean) => void>>();

/**
 * The editor brings its own tooltips and notices along, but the notes page has them already:
 * only the first one mounted is active, and the next takes over when it goes.
 */
export function useOnlyOne(name: string) {
  const [isIt, setIsIt] = useState(false);
  useEffect(() => {
    const line = waiting.get(name) || [];
    waiting.set(name, line);
    line.push(setIsIt);
    if (line[0] === setIsIt) setIsIt(true);
    return () => {
      const at = line.indexOf(setIsIt);
      line.splice(at, 1);
      setIsIt(false);
      if (at === 0) line[0]?.(true);
    };
  }, [name]);
  return isIt;
}
