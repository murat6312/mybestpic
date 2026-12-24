import Storage from 'expo-sqlite/kv-store';

/**
 * The last few unexpected errors stay on the phone, so a later "Report a problem" email can show
 * them to the user before sending. Nothing is sent automatically.
 */
const KEY = 'errors.recent';
const MAX_ERRORS = 5;

export type LoggedError = { at: number; message: string; stack?: string };

export function recentErrors(): LoggedError[] {
  try {
    return JSON.parse(Storage.getItemSync(KEY) ?? '[]') as LoggedError[];
  } catch {
    return [];
  }
}

export function recordError(error: Error, now = Date.now()): void {
  const entry: LoggedError = { at: now, message: error.message, stack: error.stack?.slice(0, 2000) };
  Storage.setItemSync(KEY, JSON.stringify([entry, ...recentErrors()].slice(0, MAX_ERRORS)));
}

export function clearErrors(): void {
  Storage.removeItemSync(KEY);
}
