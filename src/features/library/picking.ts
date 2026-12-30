let active = 0;
let started = 0;

/**
 * Runs a pick: the picker's copies exist before their videos are stored, so the clean-up must not
 * take them for strays meanwhile (their file dates can be the original video's).
 */
export async function whilePicking<T>(work: () => Promise<T>): Promise<T> {
  active++;
  started++;
  try {
    return await work();
  } finally {
    active--;
  }
}

/** Null while a pick runs. Two equal marks taken around a wait mean no pick ran in between. */
export const pickMark = (): number | null => (active > 0 ? null : started);
