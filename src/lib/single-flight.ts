/**
 * Share one in-flight asynchronous initialization between concurrent callers.
 * A rejected attempt is cleared so a later call can retry.
 */
export function createSingleFlight<T>(
  operation: () => Promise<T>
): () => Promise<T> {
  let pending: Promise<T> | undefined;

  return () => {
    if (!pending) {
      pending = Promise.resolve()
        .then(operation)
        .catch((error: unknown) => {
          pending = undefined;
          throw error;
        });
    }

    return pending;
  };
}
