'use client';
import React, {useState} from 'react';

import {logoUrl} from '@/lib/logoUrl';

import {getNoteIcon} from '../IconPicker';
import styles from './ItemIcon.module.css';

type Look = {color?: string; icon?: string; image?: string | null; name: string};

/** Black is the "no colour chosen" default in the database. */
const chosen = (color?: string) => (color && color.toLowerCase() !== '#000000' ? color : undefined);

const HUES = [148, 212, 28, 262, 340, 186, 48, 236, 168, 300, 96, 200];
/** A steady colour for something that has none, picked from its name. */
const hueOf = (name: string) => HUES[name.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HUES.length];

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2)) || '?').toUpperCase();
}

/**
 * The square in front of a notebook: its logo, its chosen icon, or its initials, tinted with
 * its colour. `person` makes it a circle with initials.
 */
export const Tile = React.memo(function Tile({item, person = false, size = 20}: {item: Look; person?: boolean; size?: number}) {
  const [broken, setBroken] = useState<string | null>(null);
  const color = chosen(item.color);
  const Icon = item.icon && item.icon !== 'Folder' ? getNoteIcon(item.icon, 'Folder') : null;
  const showImage = !!item.image && broken !== item.image;
  // eslint-disable-next-line react-memo/require-usememo
  const style = {
    '--tile': `${size}px`,
    '--tint': color || `hsl(${hueOf(item.name)} 38% 36%)`,
  } as React.CSSProperties;
  return (
    <span aria-hidden className={styles.tile} data-image={showImage} data-person={person} style={style}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element, react-memo/require-usememo
        <img alt="" onError={() => setBroken(item.image || null)} src={logoUrl(item.image)} />
      ) : Icon && !person ? (
        <Icon />
      ) : (
        initialsOf(item.name)
      )}
    </span>
  );
});

/** A plain line icon for sections and pages, tinted when a colour was chosen. */
export const Glyph = React.memo(function Glyph({fallback, item}: {fallback: 'FileText' | 'Folder'; item: Omit<Look, 'name'>}) {
  const Icon = getNoteIcon(item.icon, fallback);
  const color = chosen(item.color);
  // eslint-disable-next-line @next/next/no-img-element
  if (item.image) return <img alt="" className={styles.glyph} src={logoUrl(item.image)} />;
  // eslint-disable-next-line react-memo/require-usememo
  return <Icon className={styles.glyph} style={color ? {color} : undefined} />;
});
