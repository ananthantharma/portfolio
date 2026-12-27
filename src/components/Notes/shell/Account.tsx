'use client';
/* eslint-disable react-memo/require-usememo -- one button, drawn once */
import {ArrowLeftOnRectangleIcon, Cog6ToothIcon, HomeIcon} from '@heroicons/react/24/outline';
import {signOut} from 'next-auth/react';
import React from 'react';

import styles from './frame.module.css';
import {useMenu} from './Menu';
import ui from './ui.module.css';

/** Who is signed in; behind it are the settings, the rest of the website and signing out. */
const Account = React.memo(function Account({isRail = false, onSettings, user}: {isRail?: boolean; onSettings: () => void; user: {email: string; name: string}}) {
  const {anchor, menu, open} = useMenu();
  const first = user.name.split(' ')[0] || 'Account';
  const openAccount = (event: React.MouseEvent) =>
    open(
      event,
      [
        {kind: 'heading', label: user.email},
        {label: 'Settings', Icon: Cog6ToothIcon, onSelect: onSettings},
        {label: 'Website home', Icon: HomeIcon, onSelect: () => window.location.assign('/')},
        {kind: 'separator'},
        {label: 'Sign out', Icon: ArrowLeftOnRectangleIcon, onSelect: () => void signOut({callbackUrl: '/login'})},
      ],
      'Account',
    );
  return (
    <>
      <button
        aria-expanded={!!anchor}
        aria-haspopup="menu"
        aria-label={`Account: ${user.name || user.email}`}
        className={styles.account}
        onClick={openAccount}
        type="button"
        {...(isRail ? {'data-tip': first, 'data-tip-side': 'right'} : {})}>
        <i>{(user.name || user.email).charAt(0).toUpperCase()}</i>
        {!isRail && <span>{first}</span>}
      </button>
      {!isRail && (
        <button aria-label="Settings" className={ui.iconBtn} data-tip="Settings" onClick={onSettings} type="button">
          <Cog6ToothIcon />
        </button>
      )}
      {menu}
    </>
  );
});

export default Account;
