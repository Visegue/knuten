import type { ErrorDescription } from "./describe-error";

/** Facts about a failed request that are safe to save. */
export type ErrorFacts = {
  /** The HTTP status of the answer. */
  status?: number;
  /** How long the request took, in milliseconds. Never set for Spotify. */
  duration?: number;
  /** How large the answer was, in bytes. Never set for Spotify. */
  size?: number;
  /** What went wrong underneath, already without private details. */
  origin?: ErrorDescription;
};

/**
 * An error Knuten has words for. The problem comes from a fixed list, so the
 * message is safe to save. The original error can hold secrets and must never
 * be passed on; describe it with `describeError` and add it to the facts.
 */
export abstract class KnutenError<
  Problem extends string = string,
> extends Error {
  /** Whether it can happen when everything works, such as a lost network. */
  abstract readonly isExpected: boolean;

  constructor(
    message: string,
    readonly problem: Problem,
    readonly facts: ErrorFacts = {},
  ) {
    super(message);
  }
}
