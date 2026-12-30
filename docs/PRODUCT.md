# Golden Frame — Product Brief (v1, frozen)

Store titles: "Golden Frame: Video to Photo" (EN), "Golden Frame: Videodan Fotoğraf" (TR). The repository keeps its original name, mybestpic.

## Promise

You recorded videos instead of photos. Golden Frame scans your own gallery videos on the device, finds the frames where you look your best and lets you keep them as full-resolution photos with one swipe.

## v1 scope

- **Library:** list the user's videos (video access; on iOS the grant is Photos access). If access is denied or limited, the user can still pick videos with the system picker.
- **On-device analysis:** face detection, eyes open, smile, head pose, face sharpness, face exposure, face size and position; on iOS 18+ also Apple's aesthetics score. No video, frame or measurement is uploaded.
- **Ranking ("best shot"):** explicit portrait criteria combined with weights (Top-Shot style), hard filters (closed eyes, turned head, heavy blur), near-duplicate removal, best 5 frames per video.
- **Swipe deck:** right = save the full-resolution frame to the gallery with the video's capture date (and location when available); left = skip. Every decision is stored on the device for later personalisation.
- **Proactive digest:**
  - Android: a background job triggered by new videos; at most one notification per day.
  - iOS: overnight background processing and a morning "yesterday's best moments" notification; pending videos are analysed when the app opens.
  - User-controlled toggle on both platforms.
- **Languages:** English and Turkish.

## Out of scope for v1

Cloud processing, accounts, server, ads, analytics SDKs, a trained "beauty" model, personal re-ranking, editing/filters, super-resolution, clip (video segment) export. The paywall (RevenueCat) is added during store preparation.

## Ranking roadmap

1. **v1:** untrained portrait-criteria score (this brief).
2. **v1.x:** tune the 10–30 weights with pairwise "which frame is better" labels from beta testers.
3. **v2:** an on-device personal ranker after ~30–50 swipes; a global ranker trained only on explicitly consented, numeric features (never frames or faces).

## Principles

- Frames are ranked within one clip; "best" means the best pose and moment, not a beauty score. Never show a numeric beauty rating.
- Every feature ships on Android and iOS.
- Videos and frames never leave the device. On Android, ML Kit sends Google technical usage data (device details, errors, a per-installation identifier, no images); the in-app privacy texts say so.

## Decisions

- **No backups (29 Dec 2026).** No app data goes into a backup on either platform: Android excludes everything from cloud backup and device transfer, and on iPhone the card folder and the whole SQLite folder (databases with their `-wal`/`-shm` files) are excluded from iCloud and computer backups. Face measurements have no reason to reach iCloud. The consequence is accepted: on a new phone the "Saved" list starts empty; the photos saved to the gallery stay with the gallery.
- **Only data the app uses (29 Dec 2026).** The viewing time per card was stored but never read, so it was dropped (database migration 1). Swipes keep the decision, its time, the card's place in the deck and the saved photo's ID.
- **Storage permission (29 Dec 2026).** `WRITE_EXTERNAL_STORAGE` is declared only up to Android 9 (`plugins/withStoragePermission.js`): saving a frame needs it there (checked on an Android 9 emulator on 30 Dec 2026: the kept frame lands in Pictures/Golden Frame), from Android 10 the app adds its photos through MediaStore. `requestLegacyExternalStorage` stays. It only matters on Android 10, where expo-media-library uses its legacy code paths (file paths from the `DATA` column) and its config plugin sets the flag on purpose; no Android 10 device or emulator image is available to prove the app works without it.
