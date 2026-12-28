/** The player locks again when nobody has touched it for this long. */
export const LOCK_TIME = 10 * 60_000;

const MINUTE = 60_000;
/** Typing the wrong code a few times costs nothing. */
const FREE_FAILURES = 3;
const LONGEST_WAIT = 16 * MINUTE;

/** The family's answer about children. Saved with the accounts. */
export type Protection = {
  /** Null when only adults use the device. Never log it or give it to a view. */
  code: string | null;
  /** Wrong codes in a row. Saved, so that a restart does not forget them. */
  failures?: number;
  /** When the next code is accepted, in milliseconds since 1970. */
  retryAt?: number;
};

export const isAccessCode = (text: string): boolean => /^\d{4,8}$/.test(text);

/** When the next code is accepted, or null if that is now. */
export function waitsUntil(
  protection: Protection | null | undefined,
  now: number,
): Date | null {
  const retryAt = protection?.retryAt ?? 0;
  // Longer than any wait means that the clock has been changed.
  const isWaiting = retryAt > now && retryAt - now <= LONGEST_WAIT + MINUTE;
  return isWaiting ? new Date(retryAt) : null;
}

/** Each wrong code after the first few doubles the wait. */
export function tryCode(
  protection: Protection,
  code: string,
  now: number,
): { isRight: boolean; protection: Protection } {
  if (waitsUntil(protection, now)) return { isRight: false, protection };
  if (code === protection.code) {
    return { isRight: true, protection: { code: protection.code } };
  }
  const failures = (protection.failures ?? 0) + 1;
  const doublings = failures - FREE_FAILURES;
  const wait = Math.min(MINUTE * 2 ** doublings, LONGEST_WAIT);
  return {
    isRight: false,
    protection: {
      code: protection.code,
      failures,
      // On a whole minute, since that is what the view can say.
      ...(doublings >= 0 && {
        retryAt: Math.ceil((now + wait) / MINUTE) * MINUTE,
      }),
    },
  };
}
