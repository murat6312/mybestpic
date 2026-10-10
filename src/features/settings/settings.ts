import Storage from 'expo-sqlite/kv-store';

const ONBOARDED_KEY = 'app.onboarded';

export function isOnboarded(): boolean {
  return Storage.getItemSync(ONBOARDED_KEY) === '1';
}

export function setOnboarded(): void {
  Storage.setItemSync(ONBOARDED_KEY, '1');
}
