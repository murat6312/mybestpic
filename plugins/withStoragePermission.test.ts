/* eslint-disable @typescript-eslint/no-require-imports -- config plugins are plain Node modules */
/** WRITE_EXTERNAL_STORAGE only where the app writes files itself: Android 9 and lower. */
const { capWritePermission } = require('./withStoragePermission') as {
  capWritePermission: (manifest: { manifest: { 'uses-permission'?: { $: Record<string, string> }[] } }) => unknown;
};

it('limits the write permission to Android 9 and leaves the read permission alone', () => {
  const manifest = {
    manifest: {
      'uses-permission': [
        { $: { 'android:name': 'android.permission.READ_EXTERNAL_STORAGE', 'android:maxSdkVersion': '32', 'tools:replace': 'android:maxSdkVersion' } },
        { $: { 'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE', 'android:maxSdkVersion': '32', 'tools:replace': 'android:maxSdkVersion' } },
      ],
    },
  };
  capWritePermission(manifest);
  const [read, write] = manifest.manifest['uses-permission'];
  expect(read.$['android:maxSdkVersion']).toBe('32');
  expect(write.$).toEqual({ 'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE', 'android:maxSdkVersion': '28', 'tools:replace': 'android:maxSdkVersion' });
});

it('adds the limit, and keeps it over library manifests, when the permission has none', () => {
  const manifest = { manifest: { 'uses-permission': [{ $: { 'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE' } }] } };
  capWritePermission(manifest);
  expect(manifest.manifest['uses-permission'][0].$).toEqual({
    'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE', 'android:maxSdkVersion': '28', 'tools:replace': 'android:maxSdkVersion',
  });
});
