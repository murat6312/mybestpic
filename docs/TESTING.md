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
| Found and fixed: two catch-ups finishing together ran the clean-up twice → "cannot start a transaction within a transaction" (b5e993d) | fixed, unit test |
| Error screen | not run on the emulator (the trigger exists only in development builds) |
