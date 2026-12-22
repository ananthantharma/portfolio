# Android Notes App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A native Android app, *Ananthan Notes*, for browsing, reading (offline too), searching, creating and editing simple notes from ananthan.org, plus the server fixes it depends on.

**Architecture:** Kotlin + Jetpack Compose app in `android-notes/`, talking to the website's existing notes API with the NextAuth session cookie. A local store (Room for structure, files for tab HTML) is the screen's source of truth; an outbox synced by WorkManager pushes edits and new pages, never overwriting a page that changed on the website. Two small server changes: owner checks on the notes item routes, and an `app` + PKCE option on the mobile sign-in bridge.

**Tech Stack:** Kotlin 2.2, AGP 8.12 (Gradle 8.14.3 wrapper), Compose BOM (latest stable), Navigation Compose, Room 2.7 (KSP), WorkManager 2.10, OkHttp 4.12, kotlinx.serialization 1.8, Jsoup 1.21, `com.mohamedrejeb.richeditor:richeditor-compose` (HTML in/out), DataStore Preferences, JUnit4 + Robolectric 4.15 + MockWebServer + kotlinx-coroutines-test. Versions pinned in `gradle/libs.versions.toml` at the latest stable that resolves.

**Spec:** `docs/superpowers/specs/2026-12-22-android-notes-app-design.md`

## Global Constraints

- App name "Ananthan Notes", applicationId and namespace `org.ananthan.notes`, minSdk 26, targetSdk 35, compileSdk 36, Java/JVM 17.
- Base URL `https://www.ananthan.org`; deep link `ananthannotes://auth`.
- `android-app/` is not touched.
- Never save over a tab the phone cannot represent fully; when unsure, read-only.
- Never drop or silently overwrite an edit: a page that changed on the website since the phone copy is saved as a new page titled `<title> (phone copy)` in the same place.
- The session cookie is stored only encrypted (Android Keystore AES-GCM); never logged (no OkHttp body/header logging in any build).
- Page titles are at most 100 characters (server limit); every title the app sends is trimmed to fit.
- Material 3, follows system light/dark.
- Out of scope (stays on the website): AI tools, org charts, vendor/project profiles, Drive, tasks, attachments, drawing, camera, voice, moving/reordering/deleting pages, notebook/section management.

## Review Focus

1. **Huge pages** (pasted pictures as data URLs, several MB per tab): open, store and read back offline without crashing — Room's 2 MB row limit means tab HTML lives in files (Task 7 test `storesAndReadsFiveMegabyteTab`).
2. **Signed out mid-sync** (401): the outbox stays intact, the app shows "Signed out — sign in again", and sync resumes after sign-in (Task 8 test `authExpiredKeepsOutbox`).
3. **Page deleted on the website while the phone has an edit** (GET 404): the edit becomes a phone copy in the same place; if that place is gone too, the item stays in the outbox marked failed and its text stays readable on the phone (Task 8 tests `deletedPageBecomesPhoneCopy`, `missingParentKeepsItemFailed`).
4. **App closed right after typing:** the editor flushes the draft when it leaves the screen, not only on the typing debounce (Task 10 test `leavingEditorFlushesDraft`).
5. **Title at the 100-character limit:** a long title plus " (phone copy)" or a long new-page title is trimmed, not rejected by the server (Task 8 test `phoneCopyTitleFitsLimit`, Task 10 test `newPageTitleTrimmedTo100`).

---

### Task 1: Owner checks on notes item routes (server)

**Files:**
- Modify: `src/app/api/notes/pages/[id]/route.ts`, `src/app/api/notes/sections/[id]/route.ts`, `src/app/api/notes/categories/[id]/route.ts`
- Test: e2e harness `/tmp/claude-0/s/016776771988/scratchpad/tools/e2e.js` (runs `next start` against mongodb-memory-server with two seeded users)

**Interfaces:**
- Produces: unchanged URLs and response shapes; a page/section/notebook owned by another account answers 404.

- [ ] **Step 1: Add failing e2e cases.** User B (signed in) against a page, section and notebook owned by user A: `GET /api/notes/pages/<A page>` → 404; `PUT` → 404 and A's title unchanged in the DB; `DELETE` → 404 and the page still exists; `PUT /api/notes/sections/<A section>` and `PUT /api/notes/categories/<A notebook>` → 404, `DELETE` of each → 404 and still present. User A on own page: GET 200, PUT `{title:'x', userEmail:'b@x'}` → 200 with `userEmail` still A's.
- [ ] **Step 2: Run the harness; expect those cases to FAIL** (currently 200).
- [ ] **Step 3: Implement.** Replace `findById`/`findByIdAndUpdate`/`findByIdAndDelete` with `findOne`/`findOneAndUpdate`/`findOneAndDelete` on `{_id: params.id, userEmail: session.user.email}`; delete `body.userEmail` before updating. In sections/[id] DELETE, only run the vendor clean-up after the owned section was found.
- [ ] **Step 4: Run harness, `npx tsc --noEmit`, `npx next lint --dir src/app/api/notes`; expect all PASS / 0 errors.**
- [ ] **Step 5: Commit** `fix(notes): only the owner can read, change or delete a page, section or notebook`.

### Task 2: Mobile sign-in for the notes app, with PKCE (server)

**Files:**
- Modify: `src/app/api/mobile-auth/bridge/route.ts`, `src/app/api/mobile-auth/exchange/route.ts`, `src/app/mobile-signin/page.tsx`
- Test: e2e harness (as Task 1)

**Interfaces:**
- Produces: `GET /api/mobile-auth/bridge?to=/notes&app=notes&challenge=<base64url SHA-256 of verifier>` → page deep-linking to `ananthannotes://auth?code=…&to=/notes`. `GET /api/mobile-auth/exchange?code=…&verifier=…` → 307 with `Set-Cookie: __Secure-next-auth.session-token=…` (or `next-auth.session-token` over http).
- Unknown `app` values fall back to `ananthanworkspace`. Codes stored without a challenge (old app) work as today.

- [ ] **Step 1: Add failing e2e cases:** bridge with `app=notes` contains `ananthannotes://auth?code=`; with `app=evil` contains `ananthanworkspace://`; exchange of a code stored with a challenge: no verifier → redirect to `/login?error=InvalidMobileCode` and no session cookie; wrong verifier → same; right verifier → session cookie that makes `/api/notes/categories` answer 200; code without challenge + no verifier → cookie (old app unchanged); `/mobile-signin?to=/notes&app=notes&challenge=abc` passes `app` and `challenge` on to the bridge callback URL (check the rendered page's sign-in callback, or unit-check the URL builder).
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** Bridge: `const SCHEMES: Record<string,string> = {notes: 'ananthannotes', workspace: 'ananthanworkspace'}`; store `challenge` (only if it matches `/^[A-Za-z0-9_-]{43}$/`) with the code; build the deep link from the scheme; when redirecting to `/mobile-signin`, carry `app` and `challenge`. mobile-signin: put `app` and `challenge` back on the bridge callback URL. Exchange: if the stored code has `challenge`, require `base64url(sha256(verifier)) === challenge` (constant-time compare) before minting; the code is consumed either way.
- [ ] **Step 4: Run harness + `tsc` + lint; expect PASS.**
- [ ] **Step 5: Commit** `feat(mobile-auth): notes app deep link and PKCE check`.

### Task 3: Android toolchain and project skeleton

**Files:**
- Create: `android-notes/settings.gradle.kts`, `build.gradle.kts`, `gradle.properties`, `gradle/libs.versions.toml`, Gradle wrapper (8.14.3), `app/build.gradle.kts`, `app/src/main/AndroidManifest.xml`, `app/src/main/java/org/ananthan/notes/MainActivity.kt`, `NotesApp.kt` (Application), `ui/theme/Theme.kt`, launcher icon (adaptive, reuse the shape of `android-app`'s icon with a notes glyph), `.gitignore`, `README.md` (how to build and install)
- Test: `app/src/test/java/org/ananthan/notes/SmokeTest.kt`

**Interfaces:**
- Produces: `MainActivity` (single activity, Compose); `NotesApp : Application` holding a simple `AppContainer` (manual DI: `val api`, `val repo`, `val session`, `val sync` — filled in by later tasks).

- [ ] **Step 1: Install the Android SDK** to `/opt/android-sdk` (cmdline-tools from dl.google.com; `platforms;android-36`, `build-tools;36.0.0`, `platform-tools`; accept licenses); `local.properties` with `sdk.dir` (git-ignored).
- [ ] **Step 2: Write `SmokeTest`** (Robolectric): launching `MainActivity` shows the text "Ananthan Notes".
- [ ] **Step 3: Run `./gradlew testDebugUnitTest`; expect FAIL** (no activity yet).
- [ ] **Step 4: Create the skeleton** with the constraints above; manifest has INTERNET permission and the `ananthannotes://auth` VIEW intent filter on `MainActivity` (`launchMode=singleTask`).
- [ ] **Step 5: Run `./gradlew testDebugUnitTest assembleDebug`; expect PASS and `app/build/outputs/apk/debug/app-debug.apk`.**
- [ ] **Step 6: Commit** `feat(android-notes): project skeleton`.

### Task 4: HTML rules — what the phone may edit, plain text, display

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/html/EditableHtml.kt`, `HtmlText.kt`, `DisplayHtml.kt`
- Test: `app/src/test/java/org/ananthan/notes/html/EditableHtmlTest.kt`, `HtmlTextTest.kt`, `DisplayHtmlTest.kt`; fixtures in `app/src/test/resources/lexical/*.html` (copied from real website output: plain paragraphs, bold/italic/underline/strike, h1–h3, bullet and numbered lists, link, table, coloured cell, image, drawing, coloured text)

**Interfaces:**
- Produces: `object EditableHtml { fun isPhoneEditable(html: String): Boolean }`, `object HtmlText { fun plain(html: String): String }`, `object DisplayHtml { fun page(html: String, dark: Boolean): String }`.

Allow-list: elements `p, br, span, b, strong, i, em, u, s, strike, h1–h6, ul, ol, li, a`; attributes ignored: `class, dir, value`; `a` may carry `href` (http/https/mailto only); `style` allowed only if every declaration is in `{white-space: pre-wrap, font-weight: bold|700, font-style: italic, text-decoration: underline|line-through}`. Anything else → not editable. Empty string → editable.

- [ ] **Step 1: Write tests.** `isPhoneEditable` true for the plain/format/heading/list/link fixtures and `""`; false for table, coloured cell, image, drawing, coloured text, `<span style="color: red">`, `<a href="javascript:x">`, unknown tag `<mark>`. Round-trip test `allowListedFixturesRoundTrip`: for each editable fixture, `RichTextState().apply { setHtml(f) }.toHtml()` normalised by a test-file helper `structure(html)` (tag sequence + text) equals the original's. `HtmlText.plain("<p>a</p><p>b&amp;c</p>") == "a\nb&c"`. `DisplayHtml.page("<script>x</script><p onclick='y'>t</p>", false)` contains no `<script` and no `onclick`, keeps `<p>t</p>`, and sets `prefers-color-scheme`-independent dark colours when `dark = true`.
- [ ] **Step 2: Run `./gradlew testDebugUnitTest --tests '*html*'`; expect FAIL.**
- [ ] **Step 3: Implement** with Jsoup (`Safelist.relaxed()` plus table/style for display; manual walk for the allow-list). If a fixture fails the round-trip with richeditor-compose, remove that construct from the allow-list rather than patching around it.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): editable-HTML rules`.

### Task 5: Notes API client

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/api/NotesApi.kt`, `Dtos.kt`, `RefIdSerializer.kt`, `HttpClient.kt`
- Test: `app/src/test/java/org/ananthan/notes/api/NotesApiTest.kt` (MockWebServer; fixtures `app/src/test/resources/api/*.json` shaped like the live responses)

**Interfaces:**
- Consumes: `SessionStore.cookie(): String?` (Task 6; tests pass a lambda).
- Produces:
  - DTOs: `NotebookDto(_id, name, color?, icon?, kind?, order)`, `SectionDto(_id, name, color?, icon?, categoryId, order)`, `TabDto(_id?, title, content = "", color?, isImportant = false, isFlagged = false, order = 0)`, `PageDto(_id, title, content = "", tabs: List<TabDto>, sectionId: String?, categoryId: String?, isStarred, isFlagged, isImportant, noteDate?, createdAt, updatedAt)`. `sectionId`/`categoryId` use `RefIdSerializer` (accepts string, null, or populated object `{_id,…}`). JSON `ignoreUnknownKeys = true`.
  - `class NotesApi(baseUrl: HttpUrl, client: OkHttpClient, cookie: () -> String?)` with suspend funs: `notebooks(): List<NotebookDto>` (`GET /api/notes/categories`), `sections(notebookId): List<SectionDto>` (`/api/notes/sections?categoryId=`), `pagesInSection(id)`, `pagesInNotebook(id)` (`/api/notes/pages?sectionId|categoryId=…&summary=titles`), `page(id): PageDto?` (null on 404), `search(q): List<PageDto>` (`/api/notes/pages?search=…&summary=titles`, keep only `type` absent or `"page"`), `updateTabs(id, tabs: List<TabDto>): PageDto` (`PUT {tabs}`), `createPage(title, sectionId?, notebookId?, tabs): PageDto` (`POST`), `account(): String?` (`GET /api/auth/session` → `user.email`).
  - `class AuthExpiredException : IOException` thrown on 401; `class ApiException(code: Int, message: String)` on other non-2xx.
  - `updateTabs` sends a tab without `_id` when `TabDto._id == null` (mirrors the website's `prepareTabsPayload`).

- [ ] **Step 1: Write tests:** each call hits the right path/query and sends `Cookie: <cookie()>`; `RefIdSerializer` decodes `"abc"`, `null`, `{"_id":"abc","name":"S"}` to `"abc"`/`null`/`"abc"`; 401 → `AuthExpiredException`; 404 on `page()` → null; 400 → `ApiException(400, …)`; search drops `type:"section"` rows; `updateTabs` body is `{"tabs":[…]}` with no `_id` key for new tabs.
- [ ] **Step 2: Run; expect FAIL.**  **Step 3: Implement.**  **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): notes API client`.

### Task 6: Session storage and sign-in

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/auth/SessionStore.kt`, `Cipher.kt`, `Pkce.kt`, `SignIn.kt`
- Modify: `MainActivity.kt` (handle `ananthannotes://auth` in `onCreate`/`onNewIntent`)
- Test: `app/src/test/java/org/ananthan/notes/auth/SessionStoreTest.kt`, `PkceTest.kt`, `SignInTest.kt`

**Interfaces:**
- Produces:
  - `interface Cipher { fun encrypt(b: ByteArray): ByteArray; fun decrypt(b: ByteArray): ByteArray }`; `KeystoreCipher` (AES-256-GCM key in AndroidKeyStore, alias `notes_session`) used in the app, a fake in tests.
  - `class SessionStore(prefs: DataStore<Preferences>, cipher: Cipher)`: `suspend fun save(cookie: String)`, `fun cookie(): String?` (cached in memory), `val signedIn: StateFlow<Boolean>`, `suspend fun markExpired()`, `suspend fun clear()`. Stored value is the full `name=value` pair.
  - `object Pkce { fun verifier(): String /* 43 chars base64url, SecureRandom */; fun challenge(verifier: String): String }`.
  - `class SignIn(baseUrl: HttpUrl, client: OkHttpClient, session: SessionStore, prefs: DataStore<Preferences>)`: `fun startUrl(): Uri` (`/api/mobile-auth/bridge?to=/notes&app=notes&challenge=…`, verifier kept in DataStore), `suspend fun complete(deepLink: Uri): Result<Unit>` — calls exchange with `followRedirects(false)`, takes the `Set-Cookie` whose name ends with `next-auth.session-token`, saves it, clears the verifier.
  - Sign-in opens a Custom Tab (`androidx.browser`).

- [ ] **Step 1: Write tests:** `SessionStore` stores only ciphertext (raw DataStore value ≠ cookie) and returns the cookie after reload; `clear()` empties it. `Pkce.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoe2OwvFrEMTJguCHaoeK1t8URWbuGJSuw2-cM"` (RFC 7636 vector). `SignIn.complete` against MockWebServer answering 307 + `Set-Cookie: __Secure-next-auth.session-token=abc; Path=/; HttpOnly` saves `__Secure-next-auth.session-token=abc`, sends `verifier`; a 307 to `/login?error=…` with no cookie → `Result.failure` and nothing saved; a deep link with no `code` → failure.
- [ ] **Step 2: Run; FAIL.**  **Step 3: Implement.**  **Step 4: Run; PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): sign-in and encrypted session`.

### Task 7: Local store and repository (read side)

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/data/NotesDb.kt` (entities + DAOs), `TabFiles.kt`, `NotesRepository.kt`
- Test: `app/src/test/java/org/ananthan/notes/data/NotesRepositoryTest.kt`, `TabFilesTest.kt` (Robolectric, in-memory Room, temp dir)

**Interfaces:**
- Consumes: `NotesApi` (Task 5), `EditableHtml`, `HtmlText` (Task 4).
- Produces:
  - Entities: `NotebookEntity(id, name, color, icon, order)`, `SectionEntity(id, notebookId, name, color, order)`, `PageEntity(id, title, sectionId?, notebookId?, isStarred, isFlagged, updatedAt, hasLocalCopy: Boolean, isLocalOnly: Boolean, searchText: String /* ≤ 20 000 chars */)`, `TabEntity(pageId, key /* server _id, or "default" for pages without tabs */, title, color?, isImportant, isFlagged, order, editable: Boolean)`.
  - `class TabFiles(dir: File) { fun write(pageId, key, html); fun read(pageId, key): String?; fun deletePage(pageId) }` — HTML lives here, never in Room.
  - `class NotesRepository(db, files, api)`: `fun notebooks(): Flow<List<NotebookEntity>>`, `fun sections(notebookId): Flow<…>`, `fun pagesIn(sectionId? , notebookId?): Flow<List<PageEntity>>`, `fun page(id): Flow<PageWithTabs?>` (`data class PageWithTabs(val page: PageEntity, val tabs: List<TabEntity>)`), `fun tabHtml(pageId, key): String?`, `suspend fun refreshNotebooks()`, `refreshNotebook(id)` (sections + root pages), `refreshSection(id)`, `suspend fun openPage(id)` (fetch full page, write tabs to files, set `hasLocalCopy`), `suspend fun search(q: String, online: Boolean): List<PageEntity>`.
  - A page with no `tabs` maps to one tab `key="default"`, title = page title, html = `content` (as the website does).
  - Refresh replaces a list's rows but never deletes a page that has pending outbox work (Task 8 table).

- [ ] **Step 1: Write tests:** refreshing notebooks/sections/pages from a fake `NotesApi` fills the flows in `order`; `openPage` stores tab HTML in files and `editable` per `EditableHtml`; no-tabs page yields one `default` tab with the `content`; `storesAndReadsFiveMegabyteTab` (5 MB HTML written and read back through `openPage`/`tabHtml`); offline `search("budget")` matches title and `searchText` of locally stored pages; online search returns API results; a refresh that no longer lists a page with pending work keeps it.
- [ ] **Step 2: Run; FAIL.**  **Step 3: Implement.**  **Step 4: Run; PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): offline store and repository`.

### Task 8: Outbox and sync

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/sync/Outbox.kt` (entities + DAO, in `NotesDb`), `SyncEngine.kt`, `SyncWorker.kt`
- Modify: `NotesRepository.kt` (write side), `NotesDb.kt`
- Test: `app/src/test/java/org/ananthan/notes/sync/SyncEngineTest.kt`

**Interfaces:**
- Consumes: Tasks 5–7.
- Produces:
  - `PendingEdit(pageId PK, baseUpdatedAt, editedKeys: Set<String>, failed: Boolean, error: String?)` — one row per page; edited HTML is the current local file for each key.
  - `PendingCreate(localId PK "local-<uuid>", title, sectionId?, notebookId?, createdAt, failed, error)` — HTML in `TabFiles(localId, "default")`.
  - Repository: `suspend fun saveTabEdit(pageId, key, html)` (writes the file, upserts `PendingEdit` keeping the first `baseUpdatedAt`; for a `local-` page only writes the file), `suspend fun createPage(title, sectionId?, notebookId?, html): String /* localId */`, `val pendingCount: Flow<Int>`, `val syncProblems: Flow<List<SyncProblem>>` (`data class SyncProblem(val id: String, val title: String, val error: String)`, from rows with `failed = true`).
  - `class SyncEngine(api, db, files, clock)`: `suspend fun syncAll(): SyncReport` with `SyncReport(pushed: Int, phoneCopies: List<String /* titles */>, failed: Int, authExpired: Boolean)`. Creates first (oldest first; on success swap `localId` → server id in Room and files), then edits.
  - Edit algorithm: `api.page(id)` → if 404 **or** `updatedAt != baseUpdatedAt` → `createPage(phoneCopyTitle(title), same sectionId/notebookId, tabs = edited tabs with titles)`, record its title in `phoneCopies`, then refresh the original from the server; else send `updateTabs` with the **fresh server tabs**, replacing only `content` of `editedKeys` (a `default` key becomes `[TabDto(_id=null, title=page title, content, color="#ffffff", order=0)]`), and store the response `updatedAt`. Delete the outbox row only after success.
  - `fun phoneCopyTitle(title: String): String` = `title.take(100 - " (phone copy)".length) + " (phone copy)"`.
  - `AuthExpiredException` → stop, keep everything, `authExpired = true`, `SessionStore.markExpired()`. `ApiException` 400/404 on create → row `failed=true` with the message; other items continue.
  - `SyncWorker` (CoroutineWorker, unique work `notes-sync`, `NetworkType.CONNECTED`, exponential backoff) runs `syncAll`; enqueued after each local save, on app start, and when connectivity returns; posts a notification "Saved <n> phone copies" when `phoneCopies` is not empty.

- [ ] **Step 1: Write tests** (fake API with scripted responses): `cleanEditPushesOnlyEditedTab` (other tabs' content and the new tab order come from the server copy); `changedOnWebsiteBecomesPhoneCopy` (no PUT; one POST titled `<t> (phone copy)` in the same section with the phone HTML; original refreshed); `deletedPageBecomesPhoneCopy`; `missingParentKeepsItemFailed` (POST 400 → row failed, file still readable); `authExpiredKeepsOutbox`; `twoEditsSameTabCoalesce` (one PUT, latest HTML, first base); `offlineCreateThenEditSendsOnePost`; `createdPageIdSwapped` (later edit targets server id); `defaultTabSavedAsSingleTab`; `phoneCopyTitleFitsLimit` (100-char title → result length 100 and ends with ` (phone copy)`).
- [ ] **Step 2: Run; FAIL.**  **Step 3: Implement.**  **Step 4: Run; PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): outbox and safe sync`.

### Task 9: Browse screens and search

**Files:**
- Create: `app/src/main/java/org/ananthan/notes/ui/NavGraph.kt`, `ui/notebooks/NotebooksScreen.kt` + `NotebooksViewModel.kt`, `ui/notebook/NotebookScreen.kt` + VM, `ui/section/SectionScreen.kt` + VM, `ui/search/SearchViewModel.kt`, `ui/common/SignedOutBanner.kt`, `ui/signin/SignInScreen.kt`
- Test: `app/src/test/java/org/ananthan/notes/ui/BrowseViewModelsTest.kt`, `ui/BrowseScreensTest.kt` (Robolectric Compose)

**Interfaces:**
- Consumes: `NotesRepository` (Task 7/8), `SessionStore.signedIn`, `SignIn.startUrl()` (Task 6).
- Produces: routes `notebooks`, `notebook/{id}`, `section/{id}`, `page/{id}`, `editor/{pageId}/{key}`, `new?sectionId={}&notebookId={}`, `settings`; `SignInScreen` with one button "Sign in with Google" shown when never signed in.

Screens: Notebooks (list with colour dot, search field on top that shows page results while typing — debounced 300 ms, online via API else local — "Quick note" FAB, settings icon); Notebook (sections, then "Pages" header with root pages; "New page" FAB); Section (pages: title, note date or updated date, star/flag icons; "New page" FAB). Pull-to-refresh on each list; lists show local data instantly then refresh. `SignedOutBanner` "Signed out — sign in again" on every screen when the session expired, tapping starts sign-in; a small "n changes waiting to sync" line when `pendingCount > 0`.

- [ ] **Step 1: Write tests:** VMs expose local rows first, then refreshed rows; a refresh failure while offline keeps local rows and sets `offline = true`; search debounce issues one query for "bud"→"budget" typed fast; Compose: banner visible when `signedIn=false` after a previous sign-in, `SignInScreen` when never signed in.
- [ ] **Step 2: Run; FAIL.**  **Step 3: Implement.**  **Step 4: Run; PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): notebooks, sections, pages and search`.

### Task 10: Page view, editor, new page, quick note, settings

**Files:**
- Create: `ui/page/PageScreen.kt` + `PageViewModel.kt`, `ui/page/HtmlView.kt` (WebView, JS off, `loadDataWithBaseURL(BASE_URL, DisplayHtml.page(...))`, session cookie copied into `CookieManager` for `www.ananthan.org`, link taps open the browser), `ui/editor/EditorScreen.kt` + `EditorViewModel.kt`, `ui/newpage/NewPageScreen.kt` + VM, `ui/settings/SettingsScreen.kt` + VM, `data/Settings.kt` (DataStore: `quickNoteNotebookId`)
- Test: `app/src/test/java/org/ananthan/notes/ui/PageAndEditorTest.kt`

**Interfaces:**
- Consumes: Tasks 4, 6, 7, 8.
- Produces:
  - Page: title, scrollable tab row (tab titles, swipe between tabs via `HorizontalPager`), read-only `HtmlView`; pencil FAB only when the tab's `editable`; non-editable tab shows a small "Has tables or pictures — edit on website" note; overflow "Open on website" → `https://www.ananthan.org/notes?pageId=<id>`. Opening a page shows local copy, then calls `openPage`.
  - Editor: `RichTextEditor` with toolbar (bold, italic, underline, H1/H2, bullet, numbered, link); autosave `saveTabEdit` 1 s after typing stops and when the screen is left (`onCleared` / `DisposableEffect`), then enqueue sync. Back returns to Page.
  - New page: title field (max 100, trimmed) + editor; creates via `createPage` under the section or notebook it was opened from, then opens the editor for it.
  - Quick note: if `quickNoteNotebookId` is unset, ask once with a notebook picker and remember it; creates page `Quick note – <d MMM yyyy, HH:mm>` in that notebook and opens the editor.
  - Settings: signed-in account email (`NotesApi.account()` after sign-in, stored plain — not secret), quick-note notebook picker, "Sign out": if `pendingCount > 0` first try sync; if still pending, confirm "<n> changes haven't synced and will be lost"; then clear session, DB, files.

- [ ] **Step 1: Write tests:** pencil hidden for a non-editable tab and shown for an editable one; `leavingEditorFlushesDraft` (VM cleared 100 ms after typing → `saveTabEdit` called with the text); autosave fires once after a 1 s pause; `newPageTitleTrimmedTo100`; empty title → "Untitled"; quick note asks for a notebook only the first time; sign-out with pending work shows the confirm and clears nothing if cancelled.
- [ ] **Step 2: Run; FAIL.**  **Step 3: Implement.**  **Step 4: Run; PASS.**
- [ ] **Step 5: Commit** `feat(android-notes): page view, editor and new notes`.

### Task 10a: Look and feel ("modern")

Added after plan approval: Ananthan asked for the app to look modern and have a lot of features.

**Files:** Modify `ui/theme/*`, the screens from Tasks 9–10; Create `ui/common/NotebookCard.kt`, `ui/common/EmptyState.kt`, `ui/common/Shimmer.kt`.

- Material 3 with **dynamic colour** (Material You, Android 12+) and a hand-picked indigo/teal fallback palette; edge-to-edge with transparent system bars; predictive back.
- Home is a **dashboard**: greeting + date, search bar, horizontal "Recent" carousel, "Starred" and "Flagged" rows, then notebooks as a two-column grid of colour cards (notebook colour as a soft gradient, icon, section count).
- Collapsing large top app bars, shared-element style transitions between list and page (Compose `SharedTransitionLayout`), shimmer placeholders while loading, friendly empty states, haptic feedback on star/flag.
- Reader: comfortable typography (16 sp body, 1.5 line height), adjustable text size (Settings: S/M/L/XL, applied to WebView text zoom).
- [ ] Tests: theme falls back to the fixed palette below API 31; text-size setting maps to WebView zoom 85/100/120/140 %.
- [ ] Commit `feat(android-notes): modern look`.

### Task 10b: More features

**Files:** Create `ui/home/*` (dashboard), `share/ShareReceiverActivity.kt`, `widget/QuickNoteWidget.kt` (Glance), `security/AppLock.kt`, `res/xml/shortcuts.xml`; Modify `NotesRepository.kt`, `SyncEngine.kt`, `NotesApi.kt`, `EditorScreen.kt`, `PageScreen.kt`, `SettingsScreen.kt`.

**Interfaces:**
- `PendingEdit` gains `fields: Map<String, Boolean>` for `isStarred` / `isFlagged`; `NotesApi.updateFields(id, fields)` (`PUT {isStarred|isFlagged}`). Field changes never conflict-copy: they are sent as-is (a flag is not note content).
- `NotesApi.starred()` / `flagged()` (`/api/notes/pages?isFlagged=true&summary=titles`; starred filtered locally from cached lists).
- `RecentDao` — last 20 opened pages, local only.

Features:
1. **Star / flag** a page from the page screen or by swiping a page row; works offline via the outbox.
2. **Recent pages** and **Starred / Flagged** views on the home dashboard.
3. **Share into the app:** text or links shared from any app create a quick note (`ACTION_SEND` text/plain); title = first line (≤100), body = the text.
4. **Share out / copy:** a page tab shared or copied as plain text.
5. **Find in page** (WebView `findAllAsync`, next/previous).
6. **Voice typing** in the editor: mic button using the system speech recogniser (`RecognizerIntent`, no microphone permission needed), inserts text at the cursor.
7. **Make notebook available offline:** downloads every page in a notebook (and its sections), with progress; WorkManager job, Wi-Fi-only toggle.
8. **Home-screen widget:** "Quick note" button + the 3 most recent pages (Glance).
9. **App shortcuts** (long-press icon): Quick note, Search, Starred.
10. **App lock:** optional fingerprint/face/PIN lock (androidx.biometric, `BIOMETRIC_STRONG or DEVICE_CREDENTIAL`) when the app opens or returns after 1 minute away; off by default; page contents hidden in the app switcher while locked (`FLAG_SECURE` only when lock is on).

- [ ] Tests: `starOfflineQueuedAndSent`; `flagChangeNeverMakesPhoneCopy`; `sharedTextBecomesQuickNote` (first line title trimmed to 100); `recentKeepsTwentyMostRecent`; `offlineNotebookDownloadsAllPages` (fake API, 2 sections × 3 pages → 6 local copies + root pages); `appLockRequiredAfterOneMinute` (fake clock).
- [ ] Run `./gradlew testDebugUnitTest`; PASS.
- [ ] Commit `feat(android-notes): stars, recents, sharing, widget, shortcuts, voice, offline notebooks, app lock`.

### Task 11: Build, real-site check and hand-over

**Files:**
- Modify: `android-notes/README.md`
- Create: none committed (APK is a build output, git-ignored)

- [ ] **Step 1: `./gradlew testDebugUnitTest lintDebug assembleRelease`** (release signed with the debug key, minify on with keep rules for kotlinx.serialization and Room) — expect all tests PASS, no lint errors, `app-release.apk`.
- [ ] **Step 2: Live API check** without a phone: with Tasks 1–2 deployed, call `/api/mobile-auth/bridge?app=notes` (expect 307 to `/mobile-signin?…app=notes…`) and `/api/notes/pages/<random id>` signed out (expect 401). There is no emulator (no KVM) — on-device sign-in is checked by Ananthan.
- [ ] **Step 3: README:** install by sideloading the APK (allow "Install unknown apps"), first sign-in, what works offline, what stays on the website.
- [ ] **Step 4: Commit and push** the branch; send the APK to Ananthan with a short list of what to try (sign in, open a few pages, airplane mode, edit, reconnect).

---

## Additions requested during the build (2026-12-22)

The user added three requests while Tasks 1–9 were being built. They come before Task 10 so later screens are built in the new style.

### Task 9a: Calm "paper" restyle (user's reference image)
- Always use the app's own warm palette, never Android's wallpaper colours: cream paper background, white cards, terracotta accent, sage and sand secondary colours, warm dark-grey text. Dark mode is warm charcoal.
- Headings are light and airy. Small labels use spaced capitals.
- Notebooks and sections show as tall cards painted with soft layered hills. The art is original and drawn in code, tinted by the notebook's colour.
- A bottom tab bar holds Home, Tasks and Activity. Activity shows white stat cards: notes on the phone, notebooks, open and done tasks, starred, flagged, and changes waiting.
- Check: screen images from the screenshot harness in light and dark.

### Task 9b: Tasks, as on the website's notes page
- Uses `/api/todos`: GET lists open tasks plus those done in the last 30 days, POST creates, PUT `/api/todos/[id]` with `isCompleted`/`subtasks` (the server only allows the owner).
- Tasks tab: groups Overdue, Today, Upcoming, No date, Done. Tick a task off, tick checklist items, and open a task to see its notes, priority, due date and linked page.
- Add a task with title, priority, due date and checklist. From a page, the new task is linked to that page and tab (`sourcePageId`, `tabId`, `tabName`). The page screen lists the tasks linked to it.
- Offline: ticks and new tasks are queued and sent on the next sync, never lost. A new task is sent once (outbox by local id).

### Task 9c: Speak tasks (Gemini)
- New server route `POST /api/gemini/voice-tasks {text, today, timeZone}`. It requires sign-in and caps the transcript at 4000 characters. It uses `gemini-flash-latest` with a JSON-only reply and returns `{tasks:[{title, notes, priority, dueDate, subtasks[]}]}`, at most 10 tasks with up to 20 checklist items each. It reads relative dates ("tomorrow", "Friday") against `today`. Its normalising code is a pure function with unit tests. The key stays on the server.
- Phone: a mic button on Tasks and on the page screen. Android speech recognition shows live words, then Gemini returns its proposals. A review sheet lets you edit, remove or keep each task, then save. Offline, or if Gemini fails, the transcript is offered as one plain task.
