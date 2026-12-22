# Android notes app — design

Date: 2026-12-22 · Status: approved by Ananthan ("Yea, I want a real phone app")

## Why

Ananthan uses the notes on ananthan.org daily. The existing Android app (`android-app/`) only shows
the website inside the app, and it is unusable offline (a full "offline" screen). He wants a **real
phone app** for his notes: fast, native, and usable without a connection. It is for his own use.

## Goals

- Browse notebooks → sections → pages, the same structure as the website.
- Read any page, with its tabs as swipeable tabs, rendered faithfully (tables, coloured cells, images
  read-only are fine).
- Everything opened on the phone stays readable offline.
- Create new pages and quick notes, and edit *simple* pages (see below) with basic formatting:
  bold, italic, underline, headings, bulleted and numbered lists, links.
- Changes made offline save on the phone and sync when back online.
- Search across notes.
- Sign in with the same Google account as the website.

## Non-goals (stay on the website)

AI tools, org charts, vendor and project profiles, the Drive window, tasks, attachments, drawing,
camera and voice notes, moving or reordering pages, deleting pages, notebook/section management.
Each page has an "Open on website" action for anything the app does not do.

## Anti-goals (failure even if it "works")

- **Damaging a note.** The phone must never save over a page it cannot represent fully.
- **Losing an edit.** An offline edit must never be silently dropped or silently overwrite newer
  website changes.
- **Leaking the login.** The session must be stored encrypted on the phone, never in plain storage
  or logs.

## Constraints found in the project

- Page content is HTML produced by the website's Lexical editor, stored per tab
  (`NotePage.tabs[].content`; legacy `content` on old pages). Tables, coloured cells, images and
  drawings appear as HTML the phone editor will not understand.
- The notes API (`/api/notes/categories`, `/sections`, `/pages`, `/pages/[id]`) authenticates with
  the NextAuth session cookie. Sessions last 30 days.
- Phone sign-in already exists for the current app: browser → `/api/mobile-auth/bridge` →
  deep link `ananthanworkspace://auth?code=…` → `/api/mobile-auth/exchange` mints a session.
- **Security bug to fix first:** `/api/notes/pages/[id]` GET, PUT and DELETE find the page by id
  only, with no owner check, so any signed-in account can read, change or delete any page.

## Approaches considered

1. **Improve the existing in-app website** (cache pages for offline). Cheapest, but it stays a
   website in a frame: slow, no native editing, offline only for what the cache happens to hold.
   Ruled out — he asked for a real phone app.
2. **Native Android app (Kotlin, Jetpack Compose) on the existing notes API.** *Picked.* Native
   speed and feel, a local database for offline, and no new backend: the website's API and data stay
   the single source of truth.
3. **Cross-platform (React Native / Flutter).** No benefit: Android only, and the existing app and
   its sign-in code are Kotlin.

## Design

**Shape.** A separate app, *Ananthan Notes* (`org.ananthan.notes`), in a new `android-notes/`
folder of this repo. The existing `android-app/` is left untouched. (Builder's call, stated:
separate keeps the working app safe and lets both be installed.)

**Sign-in.** "Sign in with Google" opens the browser at
`/api/mobile-auth/bridge?app=notes&to=/notes`. The bridge gains an `app` parameter that maps, from a
fixed list only, to the deep-link scheme: `notes` → `ananthannotes://auth`, default stays
`ananthanworkspace://auth`. The app receives the code, calls `/api/mobile-auth/exchange` itself
without following the redirect, takes the session cookie from `Set-Cookie`, and stores it encrypted
(Android Keystore). When the API answers 401, the app shows "Signed out — sign in again" and keeps
local notes and pending edits.

**Screens.**
1. *Notebooks* — list of notebooks (name, colour/icon if the API gives them); search bar on top.
2. *Notebook* — its sections, plus pages that live directly under the notebook.
3. *Section* — its pages: title, date, starred/flagged markers.
4. *Page* — title, then tabs as a swipeable tab row; each tab's HTML rendered read-only. A pencil
   button appears only on editable tabs. Overflow menu: "Open on website".
5. *Editor* — rich text editor for one tab, with a small formatting bar. Saves locally on every
   pause in typing.
6. *New page* — from a section or notebook: title + first tab, opens straight in the editor. A
   "Quick note" button on the Notebooks screen creates a page in a notebook he picks once and the
   app remembers.

**Editable vs read-only.** A tab is editable on the phone only if its HTML contains nothing but
elements the phone editor round-trips: paragraphs, line breaks, bold/italic/underline/strike,
headings, lists, links, and plain spans. Anything else (tables, images, drawings, coloured cells,
custom nodes) makes the tab read-only with "Edit on website". Builder decides the exact allow-list
from the Lexical HTML the site produces; when unsure, read-only wins.

**Offline and sync.** A local database (Room) holds notebooks, sections, page lists and every page
opened (all tabs). The lists refresh whenever online; opening a page shows the local copy first,
then refreshes it. Edits and new pages go into an outbox and sync in order when online (WorkManager).
Before pushing an edit, the app re-fetches the page: if it changed on the website since the phone
copy was taken, the app does **not** overwrite — it saves the phone version as a new page titled
"<title> (phone copy)" in the same place and tells him.

**Search.** Uses the website's existing search (`/api/notes/pages?search=…`) when online, and
matches titles and text of locally stored pages when offline.

**Server changes in this repo.**
- Owner checks on `/api/notes/pages/[id]` GET, PUT and DELETE (`userEmail` = signed-in user).
  *Planning call:* the same gap exists on `/api/notes/sections/[id]` and `/api/notes/categories/[id]`;
  they get the same fix.
- `app` parameter on the mobile-auth bridge (fixed mapping, as above).
- *Planning call:* PKCE on the phone sign-in (the app sends a challenge, the exchange needs the
  matching verifier), so another app that grabs the `ananthannotes://` link cannot use the code.
  Codes from the existing app, which sends no challenge, work as before.
- Nothing else on the website changes.

**Delivery.** Source in `android-notes/`, and an installable APK built here and handed over
(signed with a debug key, like the current app, so it installs by sideloading; a proper release key
and Play Store listing are out of scope).

## Calls made while checking the design (Ananthan can override)

- Page lists use `/api/notes/pages?sectionId=…|categoryId=…&summary=titles`, so lists never download
  full page HTML; a page's tabs are fetched when it is opened.
- Minimum Android version 8.0 (API 26), the same as the current app.
- The quick-note notebook is picked the first time and can be changed in Settings.
- Settings screen holds only: signed-in account, quick-note notebook, "Sign out" (which keeps
  nothing: local notes and the outbox are cleared only after pending edits have synced, or after he
  confirms losing them).

## Left to the builder

Library choices within Kotlin/Compose (HTTP client, HTML rendering for read-only tabs, rich text
editor that imports and exports HTML), visual styling (Material 3, light and dark), and the exact
editable-HTML allow-list, as long as the anti-goals hold.
