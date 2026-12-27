'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- small parts of a row */
import React, {useEffect, useState} from 'react';

import {logoUrl} from '@/lib/logoUrl';

import styles from './Contacts.module.css';
import {hueOf, initialsOf, isAddress} from './people';

const look = (name: string, size: number) => ({['--hue' as string]: hueOf(name), ['--size' as string]: `${size}px`});

/** Their picture, or their initials. */
export function Face({contact, size = 28}: {contact: {name: string; photo?: string | null}; size?: number}) {
  if (contact.photo) return <img alt="" className={styles.face} decoding="async" src={contact.photo} style={look(contact.name, size)} />;
  return (
    <span aria-hidden className={styles.face} style={look(contact.name, size)}>
      {initialsOf(contact.name)}
    </span>
  );
}

/** The company's logo, from its website or a saved picture; its first letter when there is none. */
export function Logo({image, name, size = 18}: {image?: string; name: string; size?: number}) {
  const [isBroken, setIsBroken] = useState(false);
  useEffect(() => setIsBroken(false), [image]);
  if (image && !isBroken)
    return (
      <span aria-hidden className={styles.logo} data-real="true" style={look(name, size)}>
        <img alt="" decoding="async" loading="lazy" onError={() => setIsBroken(true)} src={isAddress(image) ? image : logoUrl(image, 128)} />
      </span>
    );
  return (
    <span aria-hidden className={styles.logo} style={look(name, size)}>
      {(name.trim().charAt(0) || '?').toUpperCase()}
    </span>
  );
}

/** What was searched for stands out in the text. */
export function Marked({query, text}: {query: string; text: string}) {
  const asked = query.trim().toLowerCase();
  const at = asked ? text.toLowerCase().indexOf(asked) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + asked.length)}</mark>
      {text.slice(at + asked.length)}
    </>
  );
}
