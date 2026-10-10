# MyBestPic

You recorded a video instead of taking photos. MyBestPic scans your own gallery videos **on the device**, finds the frames where you look your best and lets you keep them as full-resolution photos with a swipe.

> Working name. Cross-platform (Android + iOS), React Native + Expo SDK 57, TypeScript.

## How it works

```mermaid
flowchart LR
  A[Gallery videos] -->|new since last scan| B[Queue in SQLite]
  B --> C[Native frame-analyzer]
  C -->|keyframes, 960 px| D[Face signals per frame]
  D --> E[Top-Shot style scoring in TypeScript]
  E -->|best candidates| F[Exact frames around leaders]
  F --> E
  E -->|best 5 per video| G[Swipe deck]
  G -->|right| H[Full-resolution JPEG saved to gallery with capture date]
  G -->|left| I[Skipped; decision stored for personalisation]
```

1. **Find videos.** New videos since the last scan are queued (video-only permission). Without library access, the user picks videos with the system picker.
2. **Analyse on the device.** A local Expo module decodes frames and collects face signals:
   - Android: `MediaMetadataRetriever` + ML Kit face detection (eyes open, smile, head pose).
   - iOS: `AVAssetImageGenerator` + Apple Vision (face capture quality, landmarks) + Core Image smile/blink flags, plus Apple's aesthetics score on iOS 18+.
   - Both: face sharpness (Laplacian variance) and exposure on the face crop.
3. **Rank within the clip.** Explicit portrait criteria with weights; hard filters drop closed eyes, turned heads and heavy blur; near-duplicates are removed. A second pass decodes exact frames around the strongest keyframes.
4. **Swipe.** Right saves the full-resolution frame to the gallery with the video's capture date (EXIF `DateTimeOriginal` + offset on Android, `PHAsset.creationDate` on iOS). Left skips. Every decision is stored locally for the planned personal ranker.
5. **Proactive digest.** A background task looks for new videos (Android: about hourly; iOS: when the system schedules processing, usually overnight) and sends at most one notification a day. Results found at night wait until 09:00.

Nothing is uploaded. There is no backend, account or analytics.

## Project structure

```
src/app/                  expo-router screens (onboarding, home, deck, saved, settings, dev)
src/features/analysis/    two-pass analysis, queue, background task, progress store
src/features/scoring/     pure scoring + tests
src/features/library/     permissions, library scan, system picker
src/features/notify/      notification permission and quiet-hours scheduling
src/features/deck/        swipe card (Gesture Handler + Reanimated 4)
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
npm test                  # unit tests (scoring, analysis plan, scheduling)
npm run typecheck && npm run lint
npx eas-cli build -p ios --profile ios-simulator   # cloud compile check for the Swift module
```

## Status

- [x] Native frame analysis module (Android verified on the emulator; iOS compile-checked in the cloud)
- [x] Scoring, two-pass analysis, SQLite store, analysis queue
- [x] Onboarding, home, swipe deck, saved, settings (EN/TR)
- [x] Background scan + daily notification with quiet hours
- [ ] Verification on real face videos and screenshots
- [ ] iOS device testing (needs an Apple Developer account)
- [ ] Android new-video content trigger (faster than the hourly check)
- [ ] Paywall and store preparation
