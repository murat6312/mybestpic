# Test log

Manual end-to-end tests on the Android emulator (API 36, x86_64, software video decoding) with nine free stock clips from Mixkit (720p to 4K, day, night, close-up, group) plus portrait clips recorded with the emulator camera. Automated checks: `npm test` (28 unit tests), `npm run typecheck`, `npm run lint`. The iOS module is compile-checked with an EAS iOS simulator build; device tests wait for an Apple Developer account.

## Core flow

| Area | Scenario | Result |
|---|---|---|
| Onboarding | Full video access, notifications allowed | First scan starts right after onboarding |
| Analysis | 9 clips, sparse keyframes (edited/stock videos) | 37 candidate frames, about 3.5 min on the emulator |
| Analysis | Portrait phone video stored as landscape + 90° rotation | Frames and cards come out upright (540x960, 338x600) |
| Analysis | Phone camera video (keyframe about every second) | Fast keyframe path is used |
| Analysis | Video without faces | Listed as "No clear face found" |
| Deck | Swipe right | Full-resolution JPEG in `Pictures/Golden Frame` with the video's capture date |
| Deck | Swipe left, then Undo | Skip is recorded, Undo removes it and restores the card |
| Deck | Fling and tap Keep at the same moment | One card handled, no duplicate photo, no lost card |
| Deck | Landscape frame on a portrait card | Crop is centred on the scored face |
| Persistence | Force-stop and reopen | Deck count, card images and Saved screen intact |
| Picker | "Pick a video" without library scan | Copy is analysed; saved frame keeps the original date |

## Library access

| Scenario | Result |
|---|---|
| Limited access with two selected videos | Both analysed automatically; banner explains the limit |
| "Allow more videos" | Newly allowed video analysed right after the picker closes |
| 25 clips saved within the same second | All 25 queued (fixed a same-second cursor gap; regression test added) |
| Clip shorter than 1.5 s or longer than 10 min | Skipped |

## Digest notification

| Scenario | Result |
|---|---|
| Frames found in the afternoon | One notification scheduled for 20:30 (Android delivers within an hour) |
| Frames found between 20:30 and 22:00 in the background | Delivered right away |
| Frames found after 22:00 | Scheduled for 09:00 the next morning |
| Everything reviewed before the evening | Pending notification cancelled |
| New finds before delivery | Pending notification refreshed with the new count |
| Notification toggle off / on | Background job and pending notification removed / restored |
| App process killed by the system | Background job restarts the app headlessly and analyses new videos |
| Tap on the notification | Opens the deck |

## Other

| Scenario | Result |
|---|---|
| Turkish app language | Titles, plurals and dates in Turkish |
| Release build | Runs without the developer menu; developer screen redirects home |
| Launcher and notification icons | Shown with the new artwork |

## Not yet tested

- iOS on a device (Apple Developer account needed)
- Real phone videos: HDR / Dolby Vision, 4K60, long clips, iCloud-only videos
- Notification delivery at 20:30 on a real day (logic verified with the scheduled alarm)
- Score quality on real users' videos (planned weight tuning, v1.x)

## 2026-12-24 — pre-release fixes (release build, emulator API 36, Turkish UI)

| Check | Result |
|---|---|
| New id `com.mehmetmetintekin.videodankare` installs and runs | pass |
| Package flags have no ALLOW_BACKUP; `bmgr backupnow` → "Backup is not allowed" | pass |
| Process force-stopped twice while the newest video is analysed → next launch marks it "could not be read · Try again", the other 3 videos are analysed | pass |
| Try again on that video → analysed again, 5 frames | pass |
| Digest for 2020–2024 clips says "from your videos", not "today's"; tapping opens the deck | pass |
| Skipped frames' cards deleted two days later (space used 1.4 MB → 1.0 MB) | pass |
| Delete analysis data → 0.0 MB, home shows "No frames yet", videos are not analysed again | pass |
| Empty home and "looking through your videos" states | pass |
| Found and fixed: two catch-ups finishing together ran the clean-up twice → "cannot start a transaction within a transaction" (c8b7eb5) | fixed, unit test |
| Error screen | not run on the emulator (the trigger exists only in development builds) |

## 2026-12-30 — privacy fixes (release build of eb1423d, emulator API 36, English UI)

| Check | Result |
|---|---|
| Built APK declares `WRITE_EXTERNAL_STORAGE maxSdkVersion=28` after manifest merging (aapt2); `READ_EXTERNAL_STORAGE` stays at 32, `requestLegacyExternalStorage` stays | pass |
| Installed over the 25 December build with its data (25 unreviewed frames): app opens, migration 1 runs without error | pass |
| Keep and Skip on that migrated database: "Saved to your gallery" and an active Undo both appear only after the swipe row is written | pass |
| Notifications revoked in the phone's settings (`pm revoke POST_NOTIFICATIONS`) → Settings switch off with "Turned off in your phone's settings…" | pass |
| Permission granted again while the app is in the background → back in the app the switch is on with the normal hint | pass |
| Privacy policy row hidden while `legal.json` has no address | pass |
| Background job forced with notifications revoked → worker succeeds in 1.6 s, ML Kit never loads, the new video is not analysed | pass |
| Same job with notifications allowed → ML Kit face detector loads and the new video is analysed (about 66 s) | pass |
| iPhone: picker copy deleted at once, SQLite folder excluded from backup | not run (no Mac or iPhone); unit tests and code review only |
| Android 10–12 without the write permission | not run (no image for API 29–32 installed); the package manager drops a permission above its `maxSdkVersion`, so expo-media-library no longer asks for it there |

## 2026-12-30 — review fixes (release builds after eb1423d, emulator API 36, English UI)

Two independent reviews of eb1423d found problems in the notification switch, the Android notification category and the picker copies; these checks cover the fixed builds.

| Check | Result |
|---|---|
| Only the app's notification category turned off in the phone's settings (importance 0) → Settings switch off with "Turned off in your phone's settings…" | pass |
| Background job with that category off and a new video → finishes in 12 ms, ML Kit never loads | pass |
| Switch tapped while the category is off → the phone's app page opens; category turned on there, back in the app → switch on with the normal hint, no second tap | pass |
| Same job after that → ML Kit loads and the new video is analysed (about 67 s) | pass |
| Permission revoked so the prompt can show; switch tapped → system prompt; "Don't allow" → the app stays on its own Settings screen, switch off, normal hint | pass |
| Second tap → prompt again; "Don't allow" → app stays (the phone now marks the permission USER_FIXED) | pass |
| Third tap → no prompt, the phone's app page opens; notifications allowed there, back in the app → switch on with the normal hint | pass |
| Background job with notifications allowed after the digest change → worker SUCCESS, no JS errors, the summary alarm stays at 09:00 for a late-night find | pass |
| Picked an 18-second video (7.4 MB) → space used 3.2 → 11.0 MB (copy counted once); Delete analysis data → 0.0 MB, no "could not delete" warnings | pass |
| iPhone parts of these fixes | not run (no Mac or iPhone); unit tests and code review only |

## 2026-12-30 — Android 9 (release build, new emulator MyBestPic_API_28, English UI, sound off)

| Check | Result |
|---|---|
| Fresh install asks for storage: READ and WRITE both granted (WRITE is still requested at API 28, as `maxSdkVersion=28` intends) | pass |
| All app notifications blocked in the phone's settings before onboarding; "Yes, notify me" → no prompt, the app's "Your best moments are ready" category is created, the background job is registered, the phone's App info opens | pass |
| Notifications allowed there, back in the app → Settings switch on with the normal hint | pass |
| Only the category turned off → switch off with "Turned off in your phone's settings…"; switch tapped → App info opens; category on again → switch on | pass |
| Picked an 18-second video → analysed, 5 frames; Keep → `Pictures/Golden Frame/GoldenFrame_….jpg` in the gallery | pass |
| **Found and fixed:** on Android 9 and older the library query returns no video length, so every scanned video was listed "Too short" and never analysed. The scan now reads the length from the video; a new 10-second video was found and analysed (2 frames). Rows stored by the old build keep their status (no released users) | fixed, unit test |
| **Found and fixed:** "Find new videos" did not refresh the list when nothing was analysed | fixed |
| "Preparing the videos you picked…" shows and Pick is disabled while a 25 MB pick is stored; afterwards Pick is active again and the video has 5 frames | pass |
| Last review round (new build): analysis data deleted (33.7 → 0.0 MB), then a 29 MB video picked → the empty card says "Looking through your videos" next to "Preparing the videos you picked…" (no longer "Pick a video below"), Pick disabled; the video is analysed (2 frames) through the new length check, no errors in the log. A failing pick ("A video you picked could not be opened…") could not be triggered on the emulator; it is code-checked only | pass |
| Review fix (new build): while the picker was open a new video was added to the gallery, then a 29 MB video was picked. The picked video's run started with only that video; the gallery video was found during it ("Waiting to be checked") and was analysed in the same run right after (2 + 5 frames). The card said "Looking through your videos" the whole time | pass |

## 2026-12-30 — iOS compile check (EAS, profile `ios-simulator`)

| Check | Result |
|---|---|
| EAS iOS simulator build of commit 4a14f3d (includes the Swift `excludeFromBackup` function from eb1423d), build 1078d68c-31ee-45e3-a966-b6b6023651ec, about 7 minutes | pass (compiles) |
| Running it on a simulator or an iPhone | not done: nothing on iOS has been run, only compiled |
