import type { MenuAction, MicState } from '../../contracts';
import { T } from '../strings';
import { h, setText, setVisible } from './dom';
import { createFocusGroup, type UiFeedback } from './focusGroup';
import { button } from './widgets';

export interface PauseOverlayOptions {
  readonly feedback: UiFeedback;
  onResume(): void;
  /** Online: the microphone goes on or off. */
  onMic(): void;
  onSettings(): void;
  /** The player confirmed that the match is abandoned. */
  onQuit(): void;
}

export interface PauseOverlay {
  readonly el: HTMLElement;
  /** Shows the pause menu; `note` tells why the game paused by itself. */
  open(note: string | null): void;
  close(): void;
  setNote(note: string | null): void;
  /** Hidden while the settings are open on top of the pause. */
  setCovered(covered: boolean): void;
  /** What abandoning costs, as the confirmation explains it. */
  setQuitDetail(text: string): void;
  /** Online, the state of the microphone, which the menu offers to change; null offline, where there is none. */
  setMic(mic: MicState | null): void;
  handle(action: MenuAction): void;
}

export function createPauseOverlay(options: PauseOverlayOptions): PauseOverlay {
  const { feedback } = options;
  const note = h('p', { class: 'mc-pause__note', hidden: true, role: 'status' });

  const resume = button(T.pause.resume, 'primary');
  const mic = button(T.voice.turnOn);
  mic.hidden = true;
  const micLabel = mic.querySelector('.mc-button__label');
  let micShown = false;
  const settings = button(T.pause.settings);
  const quit = button(T.pause.quit, 'danger');
  const menuPanel = h(
    'div',
    { class: 'mc-sheet mc-pause__sheet' },
    h('h2', { class: 'mc-heading' }, T.pause.title),
    note,
    h('nav', { class: 'mc-pause__list' }, resume, mic, settings, quit),
  );

  const quitDetail = h('p', { class: 'mc-pause__detail' }, T.pause.quitDetail);
  const stay = button(T.pause.quitNo, 'primary');
  const leave = button(T.pause.quitYes, 'danger');
  const confirmPanel = h(
    'div',
    { class: 'mc-sheet mc-pause__sheet mc-pause__sheet--confirm', hidden: true, role: 'alertdialog' },
    h('h2', { class: 'mc-heading mc-heading--small' }, T.pause.quitTitle),
    quitDetail,
    h('div', { class: 'mc-button-row' }, stay, leave),
  );

  let confirming = false;

  function showConfirm(show: boolean): void {
    confirming = show;
    setVisible(menuPanel, !show);
    setVisible(confirmPanel, show);
    if (show) confirmGroup.reset(0);
  }

  const menuGroup = createFocusGroup({
    orientation: 'vertical',
    feedback,
    items: [
      { el: resume, activate: options.onResume },
      { el: mic, enabled: () => micShown, activate: options.onMic },
      { el: settings, activate: options.onSettings },
      { el: quit, activate: () => showConfirm(true) },
    ],
  });
  const confirmGroup = createFocusGroup({
    orientation: 'horizontal',
    feedback,
    wrap: false,
    items: [
      { el: stay, activate: () => showConfirm(false) },
      { el: leave, activate: options.onQuit },
    ],
  });

  const el = h('div', { class: 'mc-overlay mc-pause', hidden: true }, menuPanel, confirmPanel);

  function setNote(text: string | null): void {
    setText(note, text ?? '');
    setVisible(note, text !== null);
  }

  return {
    el,

    open(text: string | null): void {
      setNote(text);
      showConfirm(false);
      menuGroup.reset(0);
      setVisible(el, true);
    },

    close: () => setVisible(el, false),
    setNote,
    setCovered: (covered) => setVisible(el, !covered),
    setQuitDetail: (text) => setText(quitDetail, text),

    setMic(state: MicState | null): void {
      if (micLabel !== null) setText(micLabel, state === null || state === 'off' ? T.voice.turnOn : T.voice.turnOff);
      if (micShown === (state !== null)) return;
      micShown = state !== null;
      setVisible(mic, micShown);
      menuGroup.refresh();
    },

    handle(action: MenuAction): void {
      if (confirming) {
        if (action === 'back') {
          feedback.back();
          showConfirm(false);
        } else if (action !== 'start') {
          confirmGroup.handle(action);
        }
        return;
      }
      // The buttons that pause also resume.
      if (action === 'start' || action === 'back') {
        feedback.back();
        options.onResume();
        return;
      }
      menuGroup.handle(action);
    },
  };
}
