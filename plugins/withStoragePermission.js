/**
 * WRITE_EXTERNAL_STORAGE only up to Android 9 (API 28), the last version where saving a frame to the
 * gallery needs it; from Android 10 the app adds its own photos through MediaStore without it.
 * Expo's template and expo-media-library declare it up to API 32. With this cap the phone does not list
 * it on Android 10-12, so expo-media-library no longer asks for it there.
 * requestLegacyExternalStorage stays (set by expo-media-library; see docs/PRODUCT.md, Decisions).
 */
const { withAndroidManifest } = require('expo/config-plugins');

const WRITE = 'android.permission.WRITE_EXTERNAL_STORAGE';

function capWritePermission(manifest) {
  for (const permission of manifest.manifest['uses-permission'] ?? []) {
    if (permission.$['android:name'] !== WRITE) continue;
    permission.$['android:maxSdkVersion'] = '28';
    // Library manifests declare a higher limit; the app's value must win when they are merged.
    permission.$['tools:replace'] = 'android:maxSdkVersion';
  }
  return manifest;
}

module.exports = function withStoragePermission(config) {
  return withAndroidManifest(config, (c) => {
    capWritePermission(c.modResults);
    return c;
  });
};
module.exports.capWritePermission = capWritePermission;
