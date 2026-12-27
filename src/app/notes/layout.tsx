import './notes.css';

import localFont from 'next/font/local';
import React from 'react';

// One typeface for the whole notes page, served from this site (28 KB)
const geist = localFont({
  src: './fonts/geist-latin.woff2',
  weight: '100 900',
  display: 'swap',
  fallback: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
});

// A plain <style> (not the stylesheet) so other pages keep their own font after leaving notes
const FONT_CSS = `:root{--font-outfit:${geist.style.fontFamily};--font-notes:${geist.style.fontFamily}}body{font-family:${geist.style.fontFamily}}`;

/*
 * Runs before anything is drawn: gives the loading picture the widths this browser last used, so
 * nothing jumps when the notes appear. The keys belong to src/components/Notes/shell/useFrame.ts.
 */
const FRAME_JS = `(function(){try{
var s=localStorage,r=document.currentScript.parentNode.style,h=location.hash,wide=innerWidth>=1500;
if(s.getItem('NOTES_FOCUS_MODE')==='true'){r.setProperty('--side','0px');r.setProperty('--list','0px');r.setProperty('--tasks','0px');return}
var side=s.getItem('NOTES_SIDEBAR')||(s.getItem('NOTES_NOTEBOOK_SIDEBAR_COLLAPSED')==='true'?'rail':'');
r.setProperty('--side',innerWidth<=900||(side?side==='rail':!wide)?'56px':'232px');
var tasks=h==='#/tasks'||/[?&]view=tasks/.test(location.search);
var open=/^#\\/[0-9a-f]{24}/.test(h)||(h.indexOf('#/')!==0&&!!s.getItem('NOTES_SELECTED_CATEGORY'));
var w=Number(s.getItem('NOTES_SECTION_WIDTH'))||256;
r.setProperty('--list',tasks||!open||s.getItem('NOTES_LIST_HIDDEN')==='true'?'0px':Math.min(560,Math.max(200,w))+'px');
if(tasks||s.getItem('NOTES_TASK_SIDEBAR_COLLAPSED')==='true')r.setProperty('--tasks','0px');
}catch(e){}})()`;

export const metadata = {title: 'Notes'};

export default function NotesRouteLayout({children}: {children: React.ReactNode}) {
  return (
    <>
      <style dangerouslySetInnerHTML={{__html: FONT_CSS}} />
      <div className="notes-root" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{__html: FRAME_JS}} />
        {children}
      </div>
    </>
  );
}
