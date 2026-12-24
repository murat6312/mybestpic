# Golden Frame

You recorded a video instead of taking photos. Golden Frame scans your own gallery videos **on the device**, finds the frames where you look your best and lets you keep them as full-resolution photos with a swipe. On days you record videos it can tell you that your best moments are ready, so you never have to remember to open it.

> Store title: "Golden Frame: Video to Photo". Cross-platform (Android + iOS), React Native + Expo SDK 57, TypeScript. No backend: videos and frames never leave the phone (on Android, ML Kit sends Google technical usage data without images).

## Screenshots

| Onboarding | Best moments | Swipe to keep |
|---|---|---|
| ![Onboarding](docs/screenshots/onboarding.png) | ![Home](docs/screenshots/home.png) | ![Deck](docs/screenshots/deck.png) |

| Proactive notification | Saved frames | Settings |
|---|---|---|
| ![Notification](docs/screenshots/notification.png) | ![Saved](docs/screenshots/saved.png) | ![Settings](docs/screenshots/settings.png) |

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

1. **Find videos.** Videos recorded *or added* since the last scan are queued, so saved WhatsApp or AirDrop clips with an old capture date are found too. Only video permission is requested. Without library access, the user picks videos with the system picker.
2. **Sample the clip.** Phone cameras write a keyframe about every second, and keyframes decode cheaply, so they form the coarse pass. Edited or downloaded videos often have keyframes several seconds apart; then exact frames are sampled every second instead.
3. **Analyse on the device.** A local Expo module decodes frames and collects face signals:
   - Android: `MediaMetadataRetriever` + ML Kit face detection (eyes open, smile, head pose), on its own IO thread pool.
   - iOS: `AVAssetImageGenerator` + Apple Vision (face capture quality, landmarks) + Core Image smile/blink flags, plus Apple's aesthetics score on iOS 18+.
   - Both: face sharpness (Laplacian variance) and exposure on the face crop.
4. **Rank within the clip.** Explicit portrait criteria with weights; hard filters drop closed eyes, turned heads and heavy blur; near-duplicates are removed. A second pass decodes exact frames around the strongest candidates.
5. **Swipe.** The card is cropped around the scored face. Right saves the full-resolution frame to `Pictures/Golden Frame` with the video's capture date (EXIF `DateTimeOriginal` + offset on Android, `PHAsset.creationDate` on iOS), so it sorts next to the video. A keep only counts once the photo is really saved. Left skips and can be undone. Every decision is stored locally for the planned personal ranker.
6. **Evening digest.** A background task looks for new videos (Android: about hourly; iOS: when the system schedules processing, usually overnight). Frames found during the day are announced in one notification at 20:30, when people are back home and have time to look; new finds refresh the pending notification, and it is cancelled if the user has already reviewed everything. Finds after 22:00 wait until 09:00. At most one notification a day; tapping it opens the deck.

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
src/db/                   expo-sqlite schema and queries
src/i18n/                 English and Turkish strings
modules/frame-analyzer/   local Expo module: Kotlin (android/) and Swift (ios/)
docs/PRODUCT.md           frozen v1 scope
```

## Build and run

Requirements: Node 24, Android SDK, JDK from Android Studio. iOS builds run on EAS (no Mac needed).

```bash
npm install
npx expo run:android      # development build on an emulator or device
npm start                 # Metro for the development build
npm test                  # unit tests (scoring, sampling plan, scheduling)
npm run typecheck && npm run lint
npx eas-cli build -p ios --profile ios-simulator   # cloud compile check for the Swift module
node scripts/make-icons.js assets                  # regenerate app, adaptive, splash and notification icons
```

Test videos are not part of the repository. Put your own clips in `test-videos/` (ignored by git) and copy them to the emulator with `adb push`.

## Status

Verified on the Android emulator (API 36); the full test matrix is in [docs/TESTING.md](docs/TESTING.md):
- Library scan, two-pass analysis and SQLite queue: 9 test clips (720p to 4K, day, night, group) produced 37 candidate frames in about 3.5 minutes with software decoding.
- Swipe right saves a full-resolution JPEG with the original capture date; swipe left and undo are stored correctly.
- Background task runs while the app is closed and analyses new videos; daytime finds schedule the digest for 20:30, reviewing everything cancels it, and tapping the notification opens the deck.

iOS: the Swift module compiles in an EAS iOS simulator build. Device testing waits for an Apple Developer account.

Next:
- [ ] iOS device testing
- [ ] Android new-video content trigger (faster than the hourly check)
- [ ] Score calibration on real phone videos (portrait, HDR)
- [ ] Paywall and store preparation
