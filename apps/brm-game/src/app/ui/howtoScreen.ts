import { ENEMY_KINDS, PICKUP_KINDS } from '../../config';
import type { DeviceInfo, MenuAction } from '../../contracts';
import { T } from '../strings';
import { h, setChildren } from './dom';
import { createFocusGroup, type UiFeedback } from './focusGroup';
import { ENEMY_COLORS, PICKUP_COLORS, icon } from './icons';
import { deviceKeys } from './keyHints';
import { button, garland, keycap } from './widgets';

export interface HowtoScreenOptions {
  readonly feedback: UiFeedback;
  onBack(): void;
}

export interface HowtoScreen {
  readonly el: HTMLElement;
  handle(action: MenuAction): void;
  /** Lists the controls of these devices, one row each (see controlRows in keyHints.ts). */
  setDevices(devices: readonly DeviceInfo[]): void;
}

/**
 * Rows that fit the sheet at 16:9 as they are, with the controller note on two lines: four
 * keyboards and one kind of controller. A second kind at once (standard, lettered or numbered
 * pads) needs them tighter.
 */
const ROOMY_ROWS = 5;

/** The device's name, then what moves and what lays a charge on one line. */
function deviceRow(device: DeviceInfo): HTMLElement {
  const keys = deviceKeys(device);
  return h(
    'li',
    { class: 'mc-controls__row' },
    h('span', { class: 'mc-controls__device' }, icon(device.kind === 'gamepad' ? 'gamepad' : 'keyboard'), device.label),
    h(
      'span',
      { class: 'mc-controls__keys' },
      h(
        'span',
        { class: 'mc-controls__key' },
        h('span', { class: 'mc-controls__what' }, T.howto.controlsMove),
        keycap(keys.move),
      ),
      h(
        'span',
        { class: 'mc-controls__key' },
        h('span', { class: 'mc-controls__what' }, T.howto.controlsAction),
        keycap(keys.action),
      ),
    ),
  );
}

/** "Come si gioca": the rules in a few lines, the controls of every device and the pickup legend. */
export function createHowtoScreen(options: HowtoScreenOptions): HowtoScreen {
  const back = button(T.common.back);
  const group = createFocusGroup({
    orientation: 'vertical',
    feedback: options.feedback,
    onBack: options.onBack,
    items: [{ el: back, activate: options.onBack }],
  });
  group.reset(0);

  const controls = h('ul', { class: 'mc-controls' });

  const rules = h(
    'div',
    { class: 'mc-howto__column' },
    h('h3', { class: 'mc-subheading' }, T.howto.rulesTitle),
    h('ol', { class: 'mc-rules' }, ...T.howto.rules.map((rule) => h('li', {}, rule))),
    h(
      'div',
      { class: 'mc-callout' },
      h('strong', { class: 'mc-callout__title' }, T.howto.suddenDeathTitle),
      h('span', {}, T.howto.suddenDeath),
    ),
  );

  const pickups = h(
    'div',
    { class: 'mc-howto__column' },
    h('h3', { class: 'mc-subheading' }, T.howto.pickupsTitle),
    h(
      'ul',
      { class: 'mc-legend' },
      ...PICKUP_KINDS.map((kind) => {
        const token = h('span', { class: 'mc-token' }, icon(kind));
        token.style.setProperty('--token', PICKUP_COLORS[kind]);
        return h(
          'li',
          { class: 'mc-legend__row' },
          token,
          h(
            'span',
            { class: 'mc-legend__text' },
            h('strong', {}, T.pickups[kind].name),
            h('span', {}, T.pickups[kind].effect),
          ),
        );
      }),
      // The enemies of the editor's maps close the legend, on the dark disc the map shows them on.
      ...ENEMY_KINDS.map((kind) => {
        const token = h('span', { class: 'mc-token mc-token--enemy' }, icon(kind));
        token.style.setProperty('--token', ENEMY_COLORS[kind]);
        return h(
          'li',
          { class: 'mc-legend__row' },
          token,
          h(
            'span',
            { class: 'mc-legend__text' },
            h('strong', {}, T.enemies[kind].name),
            h('span', {}, T.enemies[kind].effect),
          ),
        );
      }),
    ),
  );

  const el = h(
    'section',
    { class: 'mc-screen mc-howto', hidden: true },
    h(
      'div',
      { class: 'mc-sheet mc-howto__sheet' },
      garland('mc-garland--sheet'),
      h('h2', { class: 'mc-heading' }, T.howto.title),
      h(
        'div',
        { class: 'mc-howto__columns' },
        rules,
        h(
          'div',
          { class: 'mc-howto__column' },
          h('h3', { class: 'mc-subheading' }, T.howto.controlsTitle),
          controls,
          h('p', { class: 'mc-howto__note' }, icon('pause'), T.howto.controlsPause),
          h('p', { class: 'mc-howto__note' }, icon('gamepad'), T.howto.controlsPads),
        ),
        pickups,
      ),
      // The adventure shares the row of the back button: the columns already fill a 16:9 window.
      h(
        'div',
        { class: 'mc-sheet__foot mc-howto__foot' },
        h(
          'p',
          { class: 'mc-callout mc-howto__adventure' },
          h('strong', { class: 'mc-callout__title' }, T.howto.adventureTitle),
          ' ',
          T.howto.adventure,
          ' ',
          h('span', { class: 'mc-howto__key', 'aria-hidden': 'true' }, icon('revive')),
          ' ',
          T.howto.adventureKey,
        ),
        back,
      ),
    ),
  );

  return {
    el,
    handle: (action) => group.handle(action),
    setDevices: (devices) => {
      setChildren(controls, ...devices.map(deviceRow));
      controls.classList.toggle('mc-controls--dense', devices.length > ROOMY_ROWS);
    },
  };
}
