/** Collects the uncaught errors of the page, for the debug hook and for the fatal error panel. */

/** A broken frame can fail sixty times a second: the log keeps the first ones only. */
export const MAX_LOGGED_ERRORS = 50;

/** The most useful one-line description of anything that was thrown. */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message === '' ? error.name : error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

export interface ErrorLog {
  /** Messages seen so far, oldest first. */
  list(): string[];
  /** Adds an error that was caught by the app itself. */
  report(error: unknown): void;
  dispose(): void;
}

export function createErrorLog(target: Window): ErrorLog {
  const messages: string[] = [];

  function add(message: string): void {
    if (messages.length < MAX_LOGGED_ERRORS) messages.push(message);
  }

  function onError(event: ErrorEvent): void {
    add(event.error === undefined || event.error === null ? event.message : describeError(event.error));
  }

  function onRejection(event: PromiseRejectionEvent): void {
    add(describeError(event.reason));
  }

  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);

  return {
    list: () => [...messages],
    report: (error) => add(describeError(error)),
    dispose(): void {
      target.removeEventListener('error', onError);
      target.removeEventListener('unhandledrejection', onRejection);
    },
  };
}
