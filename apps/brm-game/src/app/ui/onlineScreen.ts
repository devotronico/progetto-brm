import type { MenuAction } from '../../contracts';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../../net/protocol';
import { T } from '../strings';
import { h, setText, setVisible } from './dom';
import { createFocusGroup, type UiFeedback } from './focusGroup';
import { button, garland } from './widgets';

export interface OnlineScreenOptions {
  readonly feedback: UiFeedback;
  onCreate(): void;
  /** A well-formed room code was entered. */
  onJoin(code: string): void;
  onBack(): void;
}

export type OnlineMessageTone = 'info' | 'error';

export interface OnlineScreen {
  readonly el: HTMLElement;
  handle(action: MenuAction): void;
  /** Cursor on the first entry, `code` in the field, no message. */
  reset(code?: string): void;
  /** While connecting the buttons wait. */
  setBusy(busy: boolean): void;
  setMessage(text: string | null, tone?: OnlineMessageTone): void;
  /** The screen is going away: the field gives the keyboard back to the game. */
  release(): void;
}

const CREATE = 0;
const CODE = 1;

/**
 * "Gioca online": create a room, or join one with its code. The code goes in a
 * real text field - typed, or pasted with a whole invitation link - which takes
 * the keyboard while the cursor is on it; pads move on past it.
 */
export function createOnlineScreen(options: OnlineScreenOptions): OnlineScreen {
  const { feedback } = options;
  let busy = false;
  const idle = (): boolean => !busy;

  const create = button(T.online.create, 'primary');
  const join = button(T.online.join);
  const field = h('input', {
    class: 'mc-online__input',
    type: 'text',
    maxlength: 120,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: T.online.codePlaceholder,
    'aria-label': T.online.codeLabel,
  });
  const codeBox = h(
    'label',
    { class: 'mc-online__code' },
    h('span', { class: 'mc-online__label' }, T.online.codeLabel),
    field,
  );
  const message = h('p', { class: 'mc-online__message', role: 'status', hidden: true });

  function submit(): void {
    if (busy) return;
    const code = normalizeRoomCode(field.value);
    if (code === null) {
      setMessage(T.online.badCode, 'error');
      return;
    }
    field.value = code;
    options.onJoin(code);
  }

  const group = createFocusGroup({
    orientation: 'vertical',
    feedback,
    onBack: () => {
      field.blur();
      options.onBack();
    },
    items: [
      { el: create, enabled: idle, activate: () => options.onCreate() },
      { el: codeBox, activate: () => field.focus() },
      { el: join, enabled: idle, activate: submit },
    ],
  });

  /** The field has the keyboard exactly while the cursor is on it. */
  function syncField(): void {
    if (group.index === CODE) {
      if (document.activeElement !== field) field.focus({ preventScroll: true });
    } else if (document.activeElement === field) {
      field.blur();
    }
  }

  // Keys typed in the field never reach the input layer: the field handles its own.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      group.handle('back');
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      group.handle(event.key === 'ArrowUp' ? 'up' : 'down');
      syncField();
    }
  });
  field.addEventListener('focus', () => {
    if (group.index !== CODE) group.reset(CODE);
  });
  // Letters only, at most a code's worth - unless a whole link was pasted.
  field.addEventListener('input', () => {
    if (field.value.length <= ROOM_CODE_LENGTH + 2) field.value = field.value.toUpperCase();
  });

  function setMessage(text: string | null, tone: OnlineMessageTone = 'info'): void {
    setText(message, text ?? '');
    message.classList.toggle('is-error', tone === 'error');
    setVisible(message, text !== null);
  }

  const el = h(
    'section',
    { class: 'mc-screen mc-online', hidden: true },
    h(
      'div',
      { class: 'mc-menu__board mc-online__board' },
      garland('mc-garland--board'),
      h('h2', { class: 'mc-heading mc-heading--light mc-online__title' }, T.online.title),
      h('p', { class: 'mc-online__intro' }, T.online.intro),
      h(
        'div',
        { class: 'mc-online__choices' },
        create,
        h('span', { class: 'mc-online__or' }, T.online.or),
        codeBox,
        join,
      ),
      message,
      h('p', { class: 'mc-hint' }, T.online.hint),
    ),
  );

  return {
    el,

    handle(action: MenuAction): void {
      group.handle(action);
      syncField();
    },

    reset(code = ''): void {
      busy = false;
      field.value = code;
      setMessage(null);
      group.reset(CREATE);
      syncField();
    },

    setBusy(next: boolean): void {
      busy = next;
      el.classList.toggle('is-busy', next);
      group.refresh();
      syncField();
    },

    setMessage,

    release(): void {
      if (document.activeElement === field) field.blur();
    },
  };
}
