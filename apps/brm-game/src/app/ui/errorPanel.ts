import { T } from '../strings';
import { h } from './dom';

/** What could not go on: the 3D renderer never started, or the game broke while running. */
export type FailureKind = 'renderer' | 'runtime';

/**
 * Full-screen panel for a failure the game cannot recover from (no 3D renderer,
 * a frame that keeps crashing). It says what happened and what to do about it
 * in Italian; `message` is the technical error for whoever reports it.
 */
export function createErrorPanel(kind: FailureKind, message: string, onReload: () => void): HTMLElement {
  const reload = h(
    'button',
    { class: 'mc-button mc-button--primary is-focused', type: 'button' },
    h('span', { class: 'mc-button__label' }, T.error.reload),
  );
  reload.addEventListener('click', onReload);
  const panel = h(
    'section',
    { class: 'mc-error', role: 'alert' },
    h(
      'div',
      { class: 'mc-sheet mc-error__sheet' },
      h('h1', { class: 'mc-heading' }, T.error.title),
      h('p', { class: 'mc-error__detail' }, T.error[kind]),
      h('pre', { class: 'mc-error__message' }, message),
      h('p', { class: 'mc-error__advice' }, T.error.advice[kind]),
      reload,
    ),
  );
  // The game's own input handling is not running here: the button takes the real focus.
  queueMicrotask(() => reload.focus());
  return panel;
}
