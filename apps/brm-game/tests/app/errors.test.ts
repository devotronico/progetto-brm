import { describe, expect, it } from 'vitest';
import { MAX_LOGGED_ERRORS, createErrorLog, describeError } from '../../src/app/errors';

describe('describeError', () => {
  it('uses the message of an Error', () => {
    expect(describeError(new Error('WebGL non disponibile'))).toBe('WebGL non disponibile');
    expect(describeError(new RangeError('fuori scala'))).toBe('fuori scala');
  });

  it('falls back to the name of an Error without a message', () => {
    expect(describeError(new TypeError(''))).toBe('TypeError');
  });

  it('passes strings through and serialises everything else', () => {
    expect(describeError('boom')).toBe('boom');
    expect(describeError({ code: 7 })).toBe('{"code":7}');
    expect(describeError(null)).toBe('null');
    expect(describeError(undefined)).toBe('undefined');
  });

  it('copes with values that cannot be serialised', () => {
    const loop: { self?: unknown } = {};
    loop.self = loop;
    expect(describeError(loop)).toBe('[object Object]');
  });
});

describe('createErrorLog', () => {
  /** The two listeners are all the log needs from a window. */
  const fakeWindow = (): Window => new EventTarget() as unknown as Window;

  function errorEvent(error: unknown, message = ''): Event {
    return Object.assign(new Event('error'), { error, message });
  }

  it('collects uncaught errors and unhandled rejections', () => {
    const target = fakeWindow();
    const log = createErrorLog(target);
    target.dispatchEvent(errorEvent(new Error('primo')));
    target.dispatchEvent(errorEvent(undefined, 'Script error.'));
    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('promessa') }));
    expect(log.list()).toEqual(['primo', 'Script error.', 'promessa']);
  });

  it('accepts errors reported by the app itself', () => {
    const log = createErrorLog(fakeWindow());
    log.report(new Error('renderer'));
    expect(log.list()).toEqual(['renderer']);
  });

  it('hands out copies of the list', () => {
    const log = createErrorLog(fakeWindow());
    log.report('uno');
    log.list().push('intruso');
    expect(log.list()).toEqual(['uno']);
  });

  it('stops growing after a flood', () => {
    const log = createErrorLog(fakeWindow());
    for (let i = 0; i < MAX_LOGGED_ERRORS * 3; i++) log.report(`errore ${i}`);
    expect(log.list()).toHaveLength(MAX_LOGGED_ERRORS);
    expect(log.list()[0]).toBe('errore 0');
  });

  it('stops listening once disposed', () => {
    const target = fakeWindow();
    const log = createErrorLog(target);
    log.dispose();
    target.dispatchEvent(errorEvent(new Error('tardi')));
    expect(log.list()).toEqual([]);
  });
});
