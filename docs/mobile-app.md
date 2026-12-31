# Mobile app (artifacts/mobile)

The Android and iOS app is a native React Native (Expo SDK 58, React Native 0.88) rebuild of the web app in `artifacts/adhyayaan`. Every screen is rebuilt natively, with the same features and as close to the same UI as the platform allows. This file is the plan and the record of what has been ported.

## How it fits

- **API.** The app uses the same contract-first client as the web (`@workspace/api-client-react`: generated React Query hooks and types). Never hand-write API calls that the client already has.
- **Sign-in.** Native apps cannot read the httpOnly session cookie. Login with `X-Client: mobile` returns `sessionToken`. The app keeps it in the device keychain (`expo-secure-store`) and sends it as `Authorization: Bearer`. The edge policy admits `X-Client: mobile` requests (PR #99).
- **Server.** Defaults to `https://app.adhyayaan.com`. Set `EXPO_PUBLIC_API_URL` to use another server. Never point a test build that writes data at production without the owner's approval.
- **Routes.** expo-router. File paths in `app/` mirror the web routes in `artifacts/adhyayaan/src/App.tsx`, so `/courses/01` means the same screen on both.
- **Navigation.** Students get a fixed bottom bar: Today, My learning, JobHunt, Reels and More (`barFor` in `src/lib/nav.ts`). Guides, admins and superadmins get the first four items of their web navigation, as before. More opens a left drawer (`src/components/nav/NavDrawer.tsx`) with the role's whole web sidebar, notifications and sign out, not a page. Roles follow `shell.tsx`.
- **Look.** `src/theme.ts` holds the exact `index.css` tokens (HSL converted to hex). Lato is the interface font. `src/ui/` is the native counterpart of `src/components/ui` (shadcn) and `src/components/app` (PageHeader, ErrorPanel, Empty, skeletons). Icons are lucide (`lucide-react-native`), the same set as the web. Follow `design.md`: phone-first, 44 px touch targets, labels not colour alone, wrap long Bengali text.
- **Keyboard.** `react-native-keyboard-controller` (root `KeyboardProvider`) keeps the focused field visible on Android (edge-to-edge, where `adjustResize` no longer resizes) and iOS. Put text fields inside `Screen` or `KeyboardScroll` (`src/ui/`): the field, the row under it and a button stay above the keyboard, and the screen follows the caret in multiline fields. A chat with its composer at the bottom uses the library's `KeyboardAvoidingView` with `behavior="padding"`. A footer bar under a form rides on the keyboard in a `KeyboardStickyView`, and its height goes to `KeyboardScroll`'s `above` (see `Qualifications.tsx`). Never use React Native's own `KeyboardAvoidingView` or a plain `ScrollView` around inputs. Adding these native modules needs a new build.
- **Google sign-in.** `@react-native-google-signin/google-signin` shows the phone's own account picker. The SDK returns a one-time server code for the web OAuth client (`googleClientId` from `/auth/providers`). `POST /auth/google/native` redeems it and signs in as the browser flow does; `POST /auth/google/native/calendar` grants a guide Calendar access the same way. Google Cloud needs an **Android** OAuth client for package `com.adhyayaan.app` with the SHA-1 of every signing key that builds the app (release keystore, and the debug keystore for development). Without it the SDK fails with DEVELOPER_ERROR and the app tells people to use their password. iOS uses its own **iOS** OAuth client for bundle `com.adhyayaan.app`: its client id is `IOS_CLIENT_ID` in `src/lib/google-sign-in.ts`, and its reversed id is the `iosUrlScheme` of the google-signin plugin in `app.json` (a new build after changing either).
- **Push notifications.** `expo-notifications` registers the phone's FCM token (`PUT /notifications/devices`) while someone is signed in, and removes it on sign-out. Every notification the server stores is also pushed (`lib/communication/push.ts`); tapping one opens its page. Two things turn it on: `google-services.json` from a Firebase project with the Android app `com.adhyayaan.app`, placed in `artifacts/mobile/` (gitignored; `app.config.js` adds it only when present), and the server's `FCM_SERVICE_ACCOUNT` (that project's service-account JSON on one line). Without either, nothing is pushed and the in-app list still works. Android only for now.
- **Rules carried over from the web.** Never fabricate metrics, progress, fees or AI output. Clear user-specific query caches when the session changes. "Today" is India time. Normalise date fields with the same helpers.

## Running

```bash
pnpm --filter @workspace/mobile start          # Metro bundler
pnpm --filter @workspace/mobile run typecheck
cd artifacts/mobile && pnpm exec expo prebuild --platform android   # regenerate android/ after native dependency changes
cd artifacts/mobile/android && ./gradlew installDebug              # build and install on a running emulator
cd artifacts/mobile && pnpm exec expo prebuild --platform ios && pnpm exec expo run:ios   # needs Xcode; iOS 27 needs SDK 58's scene lifecycle (SceneDelegate)
```

`android/` and `ios/` are generated by prebuild and are not committed, so never hand-edit them: put native changes in `app.json` or a config plugin in `plugins/`. `plugins/with-release-signing.js` signs Android release builds with the upload key named in `~/.gradle/gradle.properties` (`ADHYAYAAN_UPLOAD_*`). iOS sets `UIViewControllerBasedStatusBarAppearance` to false in `app.json` so `expo-status-bar` controls the status bar.

## Phases

Each phase ends with typecheck, the screens opened on the Android emulator, and this checklist updated.

0. **Foundation:** expo-router, theme, fonts, UI kit, role navigation, auth screens.
1. **Student core:** daily screens a student uses most.
2. **Learning:** study books, practice, assessment, learning profile, AI studio.
3. **Community and career:** mentorship chat, course groups, JobHunt, notifications.
4. **Media and games:** reels, AI live, the six games.
5. **Guide.**
6. **Admin and superadmin.**

## Route checklist

Status: `todo`, `wip`, `done`.

| Web route | Phase | Status |
| --- | --- | --- |
| /login | 0 | done, with Continue with Google (native account picker; see Google sign-in above) |
| /register | 0 | done (token handoff needs the X-Session-Token server change); Sign up with Google, the same native picker as login |
| /forgot-password | 0 | done |
| /reset-password | 0 | website (needs App Links) |
| /change-password | 0 | done |
| /complete-profile | 0 | done |
| /onboarding | 0 | done (welcome and consent, about you, part 1, first look) |
| / (Today dashboard) | 1 | done (coach wizard → /ai, phase 2; top bar: a search bar that opens Adhya in AI studio with the question typed, not sent, and a notifications bell with the unread count) |
| /explore | 1 | done |
| /courses/:id | 1 | done |
| /my-learning | 1 | done |
| /logbook | 1 | done (date stepper instead of a calendar picker) |
| Coach panel (course, my learning, logbook, projects, practice) | 2 | done (answers arrive whole rather than streamed; no voice input or read-aloud) |
| /projects | 1 | done (saved files listed but not downloadable yet; file picker is native, rebuild the APK) |
| /profile | 1 | done (Connect Google/Calendar stays on the website) |
| /study/:courseId, /study/:courseId/:lessonId | 2 | done (each book has its design's cover: default, survey fieldbook, business ledger, Python notebook, lab SOP; fieldbook and ledger HTML lessons get the lesson header with its illustration and the coloured boxes; the design fonts are not bundled (system serif/monospace); slides, read-aloud and consent rehearsal stay on the website; videos play in the app's native player (expo-video) with captions; checklist ticks and the language choice last for the session only) |
| /practice | 2 | done (the concept map is left out, as on the web below sm) |
| /learning-profile | 2 | done |
| /learning-profile/test/1, /test/2 | 2 | done (one question per page; answers saved in batches and flushed when the app goes to the background) |
| /profile/reports/:id | 2 | done |
| /ai | 2 | done (answers arrive whole rather than streamed; no voice input or read-aloud; history in a sheet) |
| /mentorship, /mentorship/:enrollmentId | 3 | done: react-native-quick-crypto runs the web's chat-crypto and secure-chat unchanged; videos open in the phone's player; read receipts mark the newest message when the list is at the bottom; browser notifications wait; guides share Meet links, create Calendar events with Meet links (Calendar is connected with the native Google picker), and ask questions; push notifications for new messages |
| /support-groups, /:groupId, /:groupId/info | 3 | done (live socket, files, voice notes, reactions; guides share Meet links and questions and manage members; "Create a group" opens /guide/support) |
| /notifications | 3 | done (no browser-notification switch; the superadmin announcement form stays on the website) |
| /jobhunt (home, onboarding, profile, jobs, jobs/:id, recommended, saved, applications, syllabus, exams, exams/:id) | 3 | done (dates are typed as YYYY-MM-DD; no West Bengal district suggestions; studied ticks last for the session only; profile rules shared through lib/jobhunt-profile.ts) |
| /reels | 4 | done (one shared native player; mute instead of a volume slider) |
| /ai/live | 4 | done: react-native-webrtc runs the web's LiveCall engine unchanged; no keep-awake (not in the APK), no read-aloud of the report; speaker routing untested on a real phone |
| /games, /games/chess, sudoku, n-back, stroop, memory-matrix, math-sprint | 4 | done (shares the web game engines; chess is tap-to-move with no move sounds and a shorter computer think time; n-back letters play through expo-audio with four volume steps; sudoku puzzles are made on the JS thread behind a spinner; prefs, best times and the sudoku save stay on the device; finished games are saved to the server through `/games/results`) |
| /guide | 5 | done |
| /guide/students, /guide/students/:learnerId | 5 | done |
| /guide/logbook | 5 | done |
| /guide/support | 5 | done |
| /guide/projects | 5 | done (deadlines and meeting times use the native date and time picker) |
| /guide/curriculum (and :courseId, read, read/:lessonId, edit) | 5 | done (reading redirects to the /study reader's preview, which the gate opens for guides) |
| /guide/learners/:learnerId/reports/:reportId | 5 | done |
| /admin, /admin/learners/:id, /admin/learners/:id/reports/:reportId | 6 | todo |
| /superadmin | 6 | done (platform KPIs, recent role changes, accounts with role changes and guide passwords; the password is shown once and copied by long-press) |
| /superadmin/enrollments | 6 | done (summary, attention filters, students with course progress and guides; the web's “Progress & reports” link waits for the admin learner pages) |
| /superadmin/guides | 6 | done (guide overview and coverage, adding a guide with a one-time password, new passwords; the guide provisioning page's details are simplified) |
| /superadmin/courses, /:courseId | 6 | done (library; a course opens its summary, totals and modules, and “Read the course book” uses the study reader). /:lessonId stays in the study reader |
| /superadmin/reels | 6 | done (list, hide and show; upload, edit and reel analytics stay on the website) |
| /superadmin/jobhunt, /superadmin/jobhunt/sources | 6 | done (review: verify or reject with a note; sources: switch on or off and fetch now). Creating and editing notices, bulk publishing, adding sources and state coverage stay on the website |
| /superadmin/ai-usage, /superadmin/ai-usage/:userId | 6 | done (7, 30 or 90 days; tokens per day, areas, models, people and each person's recent calls) |
