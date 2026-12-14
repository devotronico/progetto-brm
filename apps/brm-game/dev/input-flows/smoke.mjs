/**
 * Real-browser check of the input manager as the app creates it (no arguments):
 * presses real keys on dev/input-sandbox.html, fakes a controller by overriding
 * navigator.getGamepads, and reads back sample() and the menu actions.
 *
 *   node scripts/shot.mjs --url dev/input-sandbox.html --script dev/input-flows/smoke.mjs --out .shots/input/smoke
 *
 * Every check is logged; the flow throws at the end if any of them failed.
 */
import assert from 'node:assert/strict';

const UP = 0;
const RIGHT = 1;
const DOWN = 2;
const LEFT = 3;

const KEYBOARD_IDS = ['kb1', 'kb2', 'kb3', 'kb4'];
const IDLE = { move: null, alt: null };

export default async function run({ page, shot, wait, log }) {
  const kb = page.keyboard;
  const failures = [];

  async function check(name, body) {
    try {
      await body();
      log('ok  ', name);
    } catch (error) {
      failures.push(name);
      log(
        'FAIL',
        name,
        '-',
        String(error?.message ?? error)
          .split('\n')
          .slice(0, 6)
          .join(' | '),
      );
    }
  }

  /** Lets the page poll and sample a few times, then reads everything back. */
  async function read() {
    return page.evaluate(
      () =>
        new Promise((resolve) => {
          const sandbox = window.__inputSandbox;
          const target = sandbox.frames + 3;
          const tick = () => {
            if (sandbox.frames < target) {
              requestAnimationFrame(tick);
              return;
            }
            resolve({
              state: structuredClone(sandbox.state),
              menu: sandbox.menu.map((entry) => `${entry.action}@${entry.device}`),
              times: sandbox.menu.map((entry) => entry.at),
              deviceChanges: sandbox.deviceChanges,
              decoyClicks: sandbox.decoyClicks,
              scrollY: window.scrollY,
              devices: sandbox.input.listDevices(),
              field: document.getElementById('field').value,
            });
          };
          tick();
        }),
    );
  }

  const where = (snapshot, id) => ({ move: snapshot.state[id].move, alt: snapshot.state[id].alt });
  const tap = async (code) => {
    await kb.down(code);
    await kb.up(code);
  };

  await page.waitForFunction(() => (window.__inputSandbox?.frames ?? 0) > 2);

  // ───────────────────────────── devices and labels ─────────────────────────────

  const layoutProbe = await page.evaluate(async () => {
    if (!navigator.keyboard?.getLayoutMap) return { supported: false };
    try {
      const map = await navigator.keyboard.getLayoutMap();
      return { supported: true, size: map.size, keyW: map.get('KeyW'), keyM: map.get('KeyM') };
    } catch (error) {
      return { supported: true, error: String(error) };
    }
  });
  log('navigator.keyboard.getLayoutMap:', JSON.stringify(layoutProbe));

  let before = await read();
  await check('lists the four keyboards with Italian labels', () => {
    assert.deepEqual(
      before.devices.map((info) => info.id),
      KEYBOARD_IDS,
    );
    assert.deepEqual(
      before.devices.map((info) => info.kind + ':' + info.connected),
      KEYBOARD_IDS.map(() => 'keyboard:true'),
    );
    const [kb1, kb2, kb3, kb4] = before.devices;
    assert.equal(kb2.label, 'Tastiera · Frecce');
    assert.equal(kb2.moveHint, 'Frecce');
    assert.equal(kb2.bombHint, 'Invio / Maiusc dx');
    assert.equal(kb1.bombHint, 'Spazio');
    assert.equal(kb4.label, 'Tastiera · Tastierino');
    assert.equal(kb4.moveHint, 'Tastierino 8 4 5 6');
    assert.equal(kb4.bombHint, 'Tastierino 0 / Invio');
    // Letter keys follow the layout of the machine running the check.
    assert.match(kb1.label, /^Tastiera · \S{4}$/u);
    assert.match(kb1.moveHint, /^\S \S \S \S$/u);
    assert.match(kb3.bombHint, /^\S \/ \S$/u);
    log('    kb1:', kb1.label, '|', kb1.moveHint, '   kb3:', kb3.label, '|', kb3.bombHint);
  });
  await check('announces the keyboard layout once it is known', async () => {
    if (layoutProbe.supported && !layoutProbe.error) {
      await page.waitForFunction(() => window.__inputSandbox.deviceChanges > 0, undefined, { timeout: 3000 });
    }
    assert.equal((await read()).deviceChanges, layoutProbe.supported && !layoutProbe.error ? 1 : 0);
  });

  // ───────────────────────────── movement ─────────────────────────────

  await check('follows the most recent key and offers the other axis as alt', async () => {
    await kb.down('KeyD');
    assert.deepEqual(where(await read(), 'kb1'), { move: RIGHT, alt: null });
    await kb.down('KeyW');
    assert.deepEqual(where(await read(), 'kb1'), { move: UP, alt: RIGHT });
    await kb.up('KeyW');
    assert.deepEqual(where(await read(), 'kb1'), { move: RIGHT, alt: null });
    await kb.up('KeyD');
    const after = await read();
    for (const id of KEYBOARD_IDS) assert.deepEqual(where(after, id), IDLE);
  });

  await check('keeps the four schemes apart', async () => {
    for (const code of ['KeyS', 'ArrowLeft', 'KeyI', 'Numpad6']) await kb.down(code);
    const held = await read();
    assert.deepEqual(where(held, 'kb1'), { move: DOWN, alt: null });
    assert.deepEqual(where(held, 'kb2'), { move: LEFT, alt: null });
    assert.deepEqual(where(held, 'kb3'), { move: UP, alt: null });
    assert.deepEqual(where(held, 'kb4'), { move: RIGHT, alt: null });
    for (const code of ['KeyS', 'ArrowLeft', 'KeyI', 'Numpad6']) await kb.up(code);
    await kb.down('Numpad2');
    assert.deepEqual(where(await read(), 'kb4'), { move: DOWN, alt: null });
    await kb.up('Numpad2');
    const after = await read();
    for (const id of KEYBOARD_IDS) assert.deepEqual(where(after, id), IDLE);
  });

  // ───────────────────────────── charges ─────────────────────────────

  await check('reports a tap of the action key in exactly one sample', async () => {
    before = await read();
    await tap('Space');
    const after = await read();
    assert.equal(after.state.kb1.bombs, before.state.kb1.bombs + 1);
    assert.deepEqual(after.menu.slice(before.menu.length), ['confirm@kb1']);
  });

  await check('does not repeat the action while the key is held (OS auto-repeat included)', async () => {
    before = await read();
    await kb.down('Space');
    for (let i = 0; i < 5; i++) await kb.down('Space'); // Playwright flags these as repeats, like the OS does.
    await wait(300);
    const held = await read();
    await kb.up('Space');
    assert.equal(held.state.kb1.bombs, before.state.kb1.bombs + 1);
    assert.deepEqual(held.menu.slice(before.menu.length), ['confirm@kb1']);
  });

  await check('maps every action key to its own scheme; only the primary ones confirm', async () => {
    const cases = [
      ['Enter', 'kb2', true],
      ['ShiftRight', 'kb2', false],
      ['KeyM', 'kb3', true],
      ['KeyN', 'kb3', false],
      ['Numpad0', 'kb4', true],
      ['NumpadEnter', 'kb4', true],
    ];
    for (const [code, device, confirms] of cases) {
      before = await read();
      await tap(code);
      const after = await read();
      for (const id of KEYBOARD_IDS) {
        assert.equal(after.state[id].bombs - before.state[id].bombs, id === device ? 1 : 0, `${code} -> ${id}`);
      }
      assert.deepEqual(after.menu.slice(before.menu.length), confirms ? [`confirm@${device}`] : [], code);
    }
  });

  await check('leaves Right Ctrl alone', async () => {
    before = await read();
    await tap('ControlRight');
    const after = await read();
    assert.deepEqual(after.state, before.state);
    assert.equal(after.menu.length, before.menu.length);
  });

  // ───────────────────────────── menu actions ─────────────────────────────

  await check('turns movement keys and the keys outside the schemes into menu actions', async () => {
    before = await read();
    for (const code of ['KeyW', 'ArrowRight', 'KeyK', 'Numpad4', 'Escape', 'Backspace', 'KeyP', 'Pause'])
      await tap(code);
    const after = await read();
    assert.deepEqual(after.menu.slice(before.menu.length), [
      'up@kb1',
      'right@kb2',
      'down@kb3',
      'left@kb4',
      'back@kb1',
      'back@kb1',
      'start@kb1',
      'start@kb1',
    ]);
  });

  await check('auto-repeats a held direction: about 350 ms, then every 130 ms', async () => {
    before = await read();
    await kb.down('ArrowDown');
    for (let i = 0; i < 8; i++) {
      await wait(60);
      await kb.down('ArrowDown'); // The auto-repeat of the OS, much faster than the game's own: it must not count.
    }
    await wait(520);
    await kb.up('ArrowDown');
    const after = await read();
    const actions = after.menu.slice(before.menu.length);
    const times = after.times.slice(before.menu.length);
    const gaps = times.slice(1).map((at, i) => Math.round(at - times[i]));
    log('    repeat gaps (ms):', gaps.join(', '));
    assert.ok(actions.length >= 5 && actions.length <= 8, `${actions.length} actions`);
    assert.ok(actions.every((action) => action === 'down@kb2'));
    assert.ok(gaps[0] >= 340 && gaps[0] <= 450, `first gap ${gaps[0]}`);
    // Frames may come late on a busy machine; the pace must hold on average and never turn into a burst.
    const later = gaps.slice(1);
    const mean = later.reduce((sum, gap) => sum + gap, 0) / later.length;
    assert.ok(mean >= 115 && mean <= 160, `mean gap ${mean}`);
    assert.ok(Math.min(...later) >= 60, `shortest gap ${Math.min(...later)}`);
    await wait(300);
    assert.equal((await read()).menu.length, after.menu.length, 'stops when the key is released');
  });

  // ───────────────────────────── preventDefault ─────────────────────────────

  await check('keeps handled keys from scrolling the page, and leaves the other keys to the browser', async () => {
    for (const code of ['Space', 'ArrowDown', 'ArrowDown', 'Space']) await tap(code);
    assert.equal((await read()).scrollY, 0);
    await tap('End');
    await wait(150);
    assert.ok((await read()).scrollY > 0, 'End is not a game key: it scrolls');
    await tap('Home');
    await wait(150);
    assert.equal((await read()).scrollY, 0);
  });

  await check('keeps Enter and Space from clicking a focused button', async () => {
    await page.focus('#decoy');
    before = await read();
    await tap('Enter');
    await tap('Space');
    await tap('NumpadEnter');
    const after = await read();
    assert.equal(after.decoyClicks, 0);
    assert.deepEqual(after.menu.slice(before.menu.length), ['confirm@kb2', 'confirm@kb1', 'confirm@kb4']);
    await page.evaluate(() => document.activeElement.blur());
  });

  await check('ignores what is typed into a text field', async () => {
    await page.focus('#field');
    before = await read();
    for (const code of ['KeyW', 'KeyA', 'Space', 'KeyD', 'KeyX', 'Backspace', 'Escape', 'ArrowLeft', 'Enter'])
      await tap(code);
    await kb.down('KeyS');
    const typing = await read();
    await kb.up('KeyS');
    // Backspace took the x away and ArrowLeft moved the caret before the d: both were left to the field.
    assert.equal(typing.field, 'wa sd');
    assert.deepEqual(typing.state, before.state);
    assert.equal(typing.menu.length, before.menu.length);
    await page.evaluate(() => document.activeElement.blur());
  });

  await check(
    'ignores keys pressed with Ctrl, Alt or Meta, but still lets go of a key released meanwhile',
    async () => {
      before = await read();
      for (const modifier of ['ControlLeft', 'AltLeft', 'MetaLeft']) {
        await kb.down(modifier);
        await kb.down('KeyK');
        await tap('KeyM');
        const during = await read();
        await kb.up('KeyK');
        await kb.up(modifier);
        assert.deepEqual(during.state, before.state, modifier);
        assert.equal(during.menu.length, before.menu.length, modifier);
      }
      await kb.down('KeyA');
      assert.deepEqual(where(await read(), 'kb1'), { move: LEFT, alt: null });
      await kb.down('ControlLeft');
      await kb.up('KeyA');
      await kb.up('ControlLeft');
      assert.deepEqual(where(await read(), 'kb1'), IDLE);
    },
  );

  await check('lets go of everything when the Command / Windows key goes down', async () => {
    await kb.down('KeyD');
    assert.deepEqual(where(await read(), 'kb1'), { move: RIGHT, alt: null });
    await kb.down('MetaLeft');
    assert.deepEqual(where(await read(), 'kb1'), IDLE);
    await kb.up('MetaLeft');
    await kb.up('KeyD');
  });

  // ───────────────────────────── focus ─────────────────────────────

  await check('forgets held keys when the window blurs; only a fresh press brings one back', async () => {
    await kb.down('KeyA');
    assert.deepEqual(where(await read(), 'kb1'), { move: LEFT, alt: null });
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(where(await read(), 'kb1'), IDLE);
    await kb.down('KeyA'); // still down for the browser: a repeat
    assert.deepEqual(where(await read(), 'kb1'), IDLE);
    await kb.up('KeyA');
    await kb.down('KeyA');
    assert.deepEqual(where(await read(), 'kb1'), { move: LEFT, alt: null });
    await kb.up('KeyA');
  });

  await check('does not react to an element losing the focus', async () => {
    await page.focus('#decoy');
    await kb.down('KeyL');
    await page.evaluate(() => document.activeElement.blur());
    assert.deepEqual(where(await read(), 'kb3'), { move: RIGHT, alt: null });
    await kb.up('KeyL');
  });

  await check('forgets held keys when the page gets hidden', async () => {
    await kb.down('KeyS');
    assert.deepEqual(where(await read(), 'kb1'), { move: DOWN, alt: null });
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      // Dispatched without bubbling, like the browsers that are the reason for the captured listener.
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.deepEqual(where(await read(), 'kb1'), IDLE);
    await kb.up('KeyS');
    await kb.down('KeyS');
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.deepEqual(where(await read(), 'kb1'), { move: DOWN, alt: null });
    await kb.up('KeyS');
  });

  // ───────────────────────────── controllers ─────────────────────────────

  const setPad = (slot, change) =>
    page.evaluate(
      ([index, { axes, buttons }]) => {
        const pad = window.__fakePads[index];
        if (axes) pad.axes.splice(0, axes.length, ...axes);
        for (const [button, pressed] of Object.entries(buttons ?? {})) pad.buttons[button].pressed = pressed;
      },
      [slot, change],
    );

  await check('finds a controller that announces itself', async () => {
    before = await read();
    await page.evaluate(() => {
      const fakePad = (index, mapping) => ({
        id: `Fake pad ${index}`,
        index,
        connected: true,
        mapping,
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
        vibrationActuator: {
          effects: [],
          playEffect(type, params) {
            this.effects.push({ type, ...params });
            return Promise.resolve('complete');
          },
        },
      });
      window.__makeFakePad = fakePad;
      window.__fakePads = [fakePad(0, 'standard'), null, null, null];
      navigator.getGamepads = () => window.__fakePads;
      window.dispatchEvent(new Event('gamepadconnected'));
    });
    const after = await read();
    assert.equal(after.deviceChanges, before.deviceChanges + 1);
    assert.deepEqual(after.devices.at(-1), {
      id: 'pad0',
      kind: 'gamepad',
      label: 'Controller 1',
      moveHint: 'Levetta / Croce',
      bombHint: 'A / ✕',
      connected: true,
    });
    assert.equal(after.devices.length, 5);
  });

  await check('reads the stick with a dead zone and the d-pad', async () => {
    before = await read();
    await setPad(0, { axes: [0.3, 0] });
    assert.deepEqual(where(await read(), 'pad0'), IDLE);
    await setPad(0, { axes: [0.9, 0] });
    assert.deepEqual(where(await read(), 'pad0'), { move: RIGHT, alt: null });
    await setPad(0, { axes: [0.9, -0.6] });
    assert.deepEqual(where(await read(), 'pad0'), { move: RIGHT, alt: UP });
    await setPad(0, { axes: [0, 0] });
    assert.deepEqual(where(await read(), 'pad0'), IDLE);
    await setPad(0, { buttons: { 14: true } });
    assert.deepEqual(where(await read(), 'pad0'), { move: LEFT, alt: null });
    await setPad(0, { buttons: { 12: true } });
    assert.deepEqual(where(await read(), 'pad0'), { move: UP, alt: LEFT });
    await setPad(0, { buttons: { 12: false, 14: false } });
    const after = await read();
    assert.deepEqual(where(after, 'pad0'), IDLE);
    assert.deepEqual(after.menu.slice(before.menu.length), ['right@pad0', 'left@pad0', 'up@pad0']);
  });

  await check('reads the controller buttons: 0 and 2 act, 0 confirms, 1 goes back, 9 is start', async () => {
    before = await read();
    for (const button of [0, 2, 1, 9]) {
      await setPad(0, { buttons: { [button]: true } });
      await wait(120);
      await setPad(0, { buttons: { [button]: false } });
      await read();
    }
    const after = await read();
    assert.equal(after.state.pad0.bombs, before.state.pad0.bombs + 2);
    assert.deepEqual(after.menu.slice(before.menu.length), ['confirm@pad0', 'back@pad0', 'start@pad0']);
  });

  await check('rumbles through the vibration actuator, and never on a keyboard', async () => {
    const effects = await page.evaluate(() => {
      const { input } = window.__inputSandbox;
      input.rumble('pad0', 0.5, 200);
      input.rumble('kb1', 1, 200);
      input.rumble('pad1', 1, 200);
      return window.__fakePads[0].vibrationActuator.effects;
    });
    assert.deepEqual(effects, [
      { type: 'dual-rumble', startDelay: 0, duration: 200, weakMagnitude: 0.5, strongMagnitude: 0.25 },
    ]);
  });

  await check('describes a controller without the standard mapping by its numbers', async () => {
    before = await read();
    await page.evaluate(() => {
      window.__fakePads[1] = window.__makeFakePad(1, '');
    });
    const plugged = await read();
    assert.equal(plugged.deviceChanges, before.deviceChanges + 1, 'noticed by polling, without an event');
    assert.deepEqual(plugged.devices.at(-1), {
      id: 'pad1',
      kind: 'gamepad',
      label: 'Controller 2',
      moveHint: 'Levetta / Croce',
      bombHint: 'Pulsanti 1–4',
      connected: true,
    });
    await setPad(1, { axes: [0, 0.8], buttons: { 0: true, 13: true, 15: true } });
    const pressed = await read();
    assert.deepEqual(where(pressed, 'pad1'), { move: DOWN, alt: null });
    assert.equal(pressed.state.pad1.bombs, before.state.pad1.bombs + 1);
    assert.deepEqual(pressed.menu.slice(before.menu.length), ['confirm@pad1', 'down@pad1']);
  });

  // A picture of the page with something going on: two keys held, a stick pushed.
  await kb.down('KeyD');
  await kb.down('ArrowUp');
  await setPad(0, { axes: [-0.8, 0.5] });
  await read();
  await shot('live');
  await kb.up('KeyD');
  await kb.up('ArrowUp');

  await check('reads an unplugged controller as no input', async () => {
    before = await read();
    assert.deepEqual(where(before, 'pad0'), { move: LEFT, alt: DOWN });
    await page.evaluate(() => {
      window.__fakePads[0] = null;
      window.dispatchEvent(new Event('gamepaddisconnected'));
    });
    const after = await read();
    assert.deepEqual(where(after, 'pad0'), IDLE);
    assert.equal(after.deviceChanges, before.deviceChanges + 1);
    assert.deepEqual(
      after.devices.map((info) => info.id),
      [...KEYBOARD_IDS, 'pad1'],
    );
  });

  // ───────────────────────────── reset and dispose ─────────────────────────────

  await check('reset() forgets what is held until it is pressed again', async () => {
    await kb.down('KeyD');
    await kb.down('Space');
    assert.deepEqual(where(await read(), 'kb1'), { move: RIGHT, alt: null });
    before = await read();
    await page.evaluate(() => window.__inputSandbox.input.reset());
    await kb.down('KeyD');
    await kb.down('Space');
    const after = await read();
    assert.deepEqual(where(after, 'kb1'), IDLE);
    assert.equal(after.state.kb1.bombs, before.state.kb1.bombs);
    await kb.up('KeyD');
    await kb.up('Space');
    await kb.down('KeyD');
    assert.deepEqual(where(await read(), 'kb1'), { move: RIGHT, alt: null });
    await kb.up('KeyD');
  });

  await check('dispose() hands every key back to the browser and goes quiet', async () => {
    await kb.down('KeyW');
    before = await read();
    await page.evaluate(() => window.__inputSandbox.input.dispose());
    await kb.up('KeyW');
    await page.focus('#decoy');
    await tap('Enter');
    await page.evaluate(() => document.activeElement.blur());
    await tap('KeyD');
    await tap('Escape');
    await setPad(1, { axes: [0.9, 0], buttons: { 0: false } });
    await setPad(1, { buttons: { 0: true } });
    await tap('Space');
    await wait(200);
    const after = await read();
    assert.equal(after.decoyClicks, 1, 'Enter clicks the focused button again');
    assert.ok(after.scrollY > 0, 'Space scrolls the page again');
    assert.equal(after.menu.length, before.menu.length);
    assert.equal(after.deviceChanges, before.deviceChanges);
    for (const id of [...KEYBOARD_IDS, 'pad0', 'pad1']) {
      assert.deepEqual(where(after, id), IDLE, id);
      assert.equal(after.state[id].bombs, before.state[id].bombs, id);
    }
    assert.deepEqual(
      after.devices.map((info) => info.id),
      KEYBOARD_IDS,
    );
  });

  if (failures.length > 0) throw new Error(`${failures.length} input check(s) failed: ${failures.join('; ')}`);
  log(`all input checks passed`);
}
