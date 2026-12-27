/** Creates a queue that runs changes one at a time, in the order they arrive. */
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return function inOrder(change: () => Promise<void>): Promise<void> {
    const result = last.then(change);
    last = result.catch(() => undefined);
    return result;
  };
}
