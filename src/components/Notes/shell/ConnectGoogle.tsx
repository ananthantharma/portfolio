'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one button */
import {signIn} from 'next-auth/react';
import React from 'react';

import ui from './ui.module.css';

/** Asks for the Google account, and comes right back here. */
export default function ConnectGoogle() {
  return (
    <button className={`${ui.btn} ${ui.primary}`} onClick={() => void signIn('google', {callbackUrl: window.location.href})} type="button">
      Connect Google
    </button>
  );
}
