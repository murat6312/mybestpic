# Golden Frame

You recorded a video instead of taking photos. Golden Frame scans your own gallery videos **on the device**, finds the frames where you look your best and lets you keep them as full-resolution photos with a swipe. On days you record videos it can tell you that your best moments are ready, so you never have to remember to open it.

> Store title: "Golden Frame: Video to Photo". Cross-platform (Android + iOS), React Native + Expo SDK 57, TypeScript. No backend: videos and frames never leave the phone (on Android, ML Kit sends Google technical usage data without images).

**Development stopped on 31 December 2026; never released in a store.** The reasons are [below](#why-it-stopped).

## Screenshots

| Onboarding | Best moments | Swipe to keep |
|---|---|---|
| ![Onboarding](docs/screenshots/onboarding.png) | ![Home](docs/screenshots/home.png) | ![Deck](docs/screenshots/deck.png) |

| Proactive notification | Saved frames | Settings |
|---|---|---|
| ![Notification](docs/screenshots/notification-tr.png) | ![Saved](docs/screenshots/saved.png) | ![Settings](docs/screenshots/settings.png) |

| Video states (Turkish UI) | Nothing to review | Delete analysis data |
|---|---|---|
| ![Video states](docs/screenshots/home-states-tr.png) | ![Empty home](docs/screenshots/home-empty-tr.png) | ![Delete analysis data](docs/screenshots/clear-data-tr.png) |

Screenshots were taken on the Android emulator with free stock footage from [Mixkit](https://mixkit.co/) used as gallery videos.

## How it works

```mermaid
flowchart LR
  A[Gallery videos] -->|recorded or added since last scan| B[Queue in SQLite]
  B --> C[Native frame-analyzer]
  C -->|coarse sample at 960 px| D[Face signals per frame]
  D --> E[Top-Shot style scoring in TypeScript]
  E -->|strongest candidates| F[Exact frames around the leaders]
  F --> E
  E -->|best 5 per video| G[Swipe deck]
  G -->|right| H[Full-resolution JPEG in the gallery with the capture date]
  G -->|left| I[Skipped; decision stored for personalisation]
```

1. **Find videos.** Videos recorded *or added* since the last scan are queued, so saved WhatsApp or AirDrop clips with an old capture date are found too. Only video access is requested. On iOS the system grant covers the whole photo library; on Android 12 and lower it is the storage read permission, which on Android 10 and lower covers all shared files (write access is declared only up to Android 9, where saving a frame needs it). The app reads videos only. Without library access, the user picks videos with the system picker.
2. **Sample the clip.** Phone cameras write a keyframe about every second, and keyframes decode cheaply, so they form the coarse pass. Edited or downloaded videos often have keyframes several seconds apart; then exact frames are sampled every second instead.
3. **Analyse on the device.** A local Expo module decodes frames and collects face signals:
   - Android: `MediaMetadataRetriever` + ML Kit face detection (eyes open, smile, head pose), on its own IO thread pool.
   - iOS: `AVAssetImageGenerator` + Apple Vision (face capture quality, landmarks) + Core Image smile/blink flags, plus Apple's aesthetics score on iOS 18+.
   - Both: face sharpness (Laplacian variance) and exposure on the face crop.
4. **Rank within the clip.** Explicit portrait criteria with weights; hard filters drop closed eyes, turned heads and heavy blur; near-duplicates are removed. A second pass decodes exact frames around the strongest candidates.
5. **Swipe.** The card is cropped around the scored face. Right saves the full-resolution frame to `Pictures/Golden Frame` with the video's capture date (EXIF `DateTimeOriginal` + offset on Android, `PHAsset.creationDate` on iOS), so it sorts next to the video, and with the video's location when the video has one. A keep only counts once the photo is really saved. Left skips and can be undone. Every decision is stored locally for the planned personal ranker.
6. **Evening digest.** A background task looks for new videos (Android: about hourly; iOS: when the system schedules processing, usually overnight). Frames found during the day are announced in one notification at 20:30, when people are back home and have time to look; new finds refresh the pending notification, and it is cancelled if the user has already reviewed everything. Finds after 22:00 wait until 09:00. At most one notification a day; tapping it opens the deck. The count covers only frames found since the previous digest, and the wording follows the recording days (today's, yesterday's, or just "your videos" for older or mixed clips).
7. **Robustness.** Each video shows its state on the home screen: waiting, checking, could not be read (with Try again), too short (under 1.5 s) or too long (over 10 minutes). When the gallery does not know a video's length, the analysis reads it from the video before decoding anything. A pick that fails says so above the buttons. A video that kills the app twice mid-analysis is skipped instead of being retried on every launch. A screen that throws while rendering shows a "Something went wrong" screen with Try again; the last five errors stay on the phone only.
8. **Storage and privacy.** Cards of skipped frames are deleted a day after the skip, unreviewed frames 30 days after the analysis, and picker copies once their frames are reviewed; on iPhone with full access the picker's copy is deleted at once, and a picker copy no video points to goes after a day, never while a pick is still storing its videos. Copies are found by file name, so they are still deleted after iOS moves the app's folder on an update. Settings shows the space used and can delete all analysis data (gallery photos stay). No app data goes into a backup: Android backup and device-to-device transfer exclude it all, and on iPhone the card folder and the SQLite folder are excluded from iCloud and computer backups, so a new phone starts with an empty Saved list. The background scan stops while notifications are off, in the app or in the phone's settings (on Android also when only the app's notification category is off), and the switch in Settings shows which. While the phone blocks them no summary is scheduled, and a pending one is taken back if the app runs before its time (it opens, or the background task runs), so those frames go into the first summary after. When only the phone's settings can allow notifications, turning the switch on opens them and keeps the choice, so everything starts as soon as the phone allows it. The web privacy policy ([English](docs/legal/privacy.html), [Türkçe](docs/legal/privacy-tr.html)) describes all of this; `src/features/legal/privacyPage.test.ts` fails when a library or code that can send data is added without updating it. Once the pages are online, their folder address goes into `src/features/legal/legal.json` and Settings shows a Privacy policy link. Until then `scripts/store-check.js` stops every production EAS build (`eas-build-pre-install`, or `npm run check:store` by hand), as it does while a page still has a placeholder.

### Ranking roadmap

| Stage | What ranks the frames |
|---|---|
| v1 (now) | Untrained portrait criteria: eyes open, natural smile, sharp and well-exposed face, frontal pose, face not cut off |
| v1.x | The same criteria with weights tuned on "which frame is better" labels from testers |
| v2 | An on-device personal ranker learned from swipes, then a global ranker trained only on consented numeric features |

## Project structure

```
src/app/                  expo-router screens (onboarding, home, deck, saved, settings, dev)
src/features/analysis/    sampling plan, two-pass analysis, queue, catch-up, background task
src/features/scoring/     pure scoring + tests
src/features/library/     permissions, library scan with cursors, system picker
src/features/notify/      notification permission and quiet-hours scheduling
src/features/deck/        swipe card (Gesture Handler + Reanimated 4), card file resolution
src/features/storage/     clean-up of cards and picker copies, Delete analysis data
src/features/errors/      error screen and the on-phone error log
src/test/                 SQLite (Node built-in) and file-system stand-ins for unit tests
plugins/                  config plugins: no Android backup or device transfer; write permission only up to Android 9
scripts/                  store-check.js: no store build before the privacy policy is published
src/db/                   expo-sqlite schema and queries
src/i18n/                 English and Turkish strings
modules/frame-analyzer/   local Expo module: Kotlin (android/) and Swift (ios/)
docs/PRODUCT.md           frozen v1 scope
```

## Build and run

Requirements: Node 24 (the unit tests use its built-in SQLite), Android SDK, JDK from Android Studio. iOS builds run on EAS (no Mac needed).

```bash
npm install
npx expo run:android      # development build on an emulator or device
npm start                 # Metro for the development build
npm test                  # unit tests (scoring, sampling, queue, clean-up, digest, scheduling)
npm run typecheck && npm run lint
npx eas-cli build -p ios --profile ios-simulator   # cloud compile check for the Swift module
node scripts/make-icons.js assets                  # regenerate app, adaptive, splash and notification icons
```

Test videos are not part of the repository. Put your own clips in `test-videos/` (ignored by git) and copy them to the emulator with `adb push`.

## Why it stopped

- **Few people look for this.** Twelve iPhone apps promise to pick the best frames of a video. In 15 countries they have 112 ratings in total, 92 of them for one app (checked on 30 December 2026).
- **Frame quality was not the problem.** In a small blind comparison on three stock clips, the frames picked here scored slightly higher than those of a free web tool (7.25 against 6.0 out of 10, judged by AI models, not people).
- **The app was meant to work without being opened, and iPhones limit that.** iOS runs this kind of background work only if the app was opened in the past couple of weeks and was not swiped away. Someone who records a video once a month would rarely get the evening reminder.

Known problem: on the Android emulator many frames of a 4K clip could not be decoded, and the app then says "No clear face found" instead of reporting a reading error. It was not checked on a real phone.

## Status

Verified on the Android emulator (API 36); the full test matrix is in [docs/TESTING.md](docs/TESTING.md):
- Library scan, two-pass analysis and SQLite queue: 9 test clips (720p to 4K, day, night, group) produced 37 candidate frames in about 3.5 minutes with software decoding.
- Swipe right saves a full-resolution JPEG with the original capture date; swipe left and undo are stored correctly.
- Background task runs while the app is closed and analyses new videos; daytime finds schedule the digest for 20:30, reviewing everything cancels it, and tapping the notification opens the deck.

iOS: the app, including the Swift module, compiles in an EAS iOS simulator build (last checked 30 Dec 2026 on commit 31dd67e, profile `ios-simulator`). It has not been run on a simulator or a device; device testing waits for an Apple Developer account.

Not done when development stopped:
- [ ] iOS device testing
- [ ] Android new-video content trigger (faster than the hourly check)
- [ ] Score calibration on real phone videos (portrait, HDR)
- [ ] Paywall and store preparation
