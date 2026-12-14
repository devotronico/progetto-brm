/**
 * The practice field on the page: draws a Field (sim.ts) as a grid of cells with the
 * automata walking over it, runs it in real time at the game's 60 steps per second, and
 * turns its events into flames, sparks, messages and highlights of the rule they show.
 *
 * The visitor drives Rosso: WASD or the arrows walk, Space or Enter places a charge; on a
 * touch screen a pad under the field does the same. The field is one focusable element
 * (role application, so a screen reader passes the keys through), and the status line
 * below says what happens. The round only runs once the visitor has moved, and pauses
 * while the field is off screen.
 */
import { PICKUPS, RULES, SEATS, TICK_RATE } from '../content/game';
import { Particles } from '../fx/particles';
import { charge, crate, fuseShape, pickupToken, portrait } from '../ui/art';
import { reducedMotion } from '../ui/motion';
import { botMove } from './bot';
import { FIRST_SEED, PLAYER_SEAT, PRACTICE_DENSITY, PRACTICE_LAYOUT } from './practice';
import {
  TILE,
  chargeAt,
  createField,
  isBurning,
  stepField,
  type Automaton,
  type Dir,
  type FieldEvent,
  type PlaceOutcome,
} from './sim';

const STEP = 1 / TICK_RATE;
/** Longest gap between two frames that the field catches up on; beyond it, time just stops. */
const MAX_GAP = 0.1;
/** How long the result stays on the field before a new round is laid out, in ms. */
const RESET_DELAY = 3200;
const FLAME_MS = (RULES.flameTicks / TICK_RATE) * 1000;
/** Below this many ticks the fuse of a charge visibly hurries. */
const HURRY_TICKS = 48;

export type RuleId = 'place' | 'crates' | 'out' | 'match';

export interface FieldHooks {
  /** Text for the status line (an ARIA live region). */
  readonly say: (message: string) => void;
  /** A rule of the game has just been shown on the field. */
  readonly rule: (rule: RuleId) => void;
  /** The visitor has done something: from now on a restart makes sense. */
  readonly started: () => void;
}

const NUMBER_WORDS = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque'];
const count = (n: number): string => NUMBER_WORDS[n] ?? String(n);

const PLAYER = SEATS[PLAYER_SEAT]!;

const REFUSALS: Partial<Record<PlaceOutcome, string>> = {
  charge: "Qui sotto c'è già un mortaretto.",
  limit: 'Hai già tutti i tuoi mortaretti sul campo: aspetta il botto, o raccogli «Mortaretto in più».',
};

const GO = `Via! Blu, Giallo e Verde si muovono anche loro: stai lontano dalla riga e dalla colonna dei mortaretti.`;
const WAITING = `Clicca sul campo, poi muovi ${PLAYER.name} con WASD o le frecce: Spazio o Invio piazza un mortaretto.`;
const WAITING_TOUCH = `Muovi ${PLAYER.name} con le frecce sotto il campo; il pulsante tondo piazza un mortaretto.`;

/** Keys that walk, by KeyboardEvent.code (WASD keeps its place on any layout) or key. */
const MOVES: Readonly<Record<string, Dir>> = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
  KeyW: 0,
  KeyD: 1,
  KeyS: 2,
  KeyA: 3,
};

const PAD: readonly { readonly dir: Dir; readonly label: string; readonly arrow: string }[] = [
  { dir: 0, label: 'Su', arrow: 'M12 5l7 8h-4.5v6h-5v-6H5z' },
  { dir: 3, label: 'Sinistra', arrow: 'M5 12l8-7v4.5h6v5h-6V19z' },
  { dir: 2, label: 'Giù', arrow: 'M12 19l-7-8h4.5V5h5v6H19z' },
  { dir: 1, label: 'Destra', arrow: 'M19 12l-8 7v-4.5H5v-5h6V5z' },
];

const WOOD = ['#b9793c', '#e2a868', '#8a5224'];
const FIRE = ['#ffffff', '#ffd23f', '#ff7a2f', '#ffb85c'];

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
const between = (min: number, max: number): number => min + Math.random() * (max - min);
const percent = (value: number): string => `${(value * 100).toFixed(4)}%`;

function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

const coarsePointer = (): boolean => window.matchMedia('(hover: none) and (pointer: coarse)').matches;

export function mountField(container: HTMLElement, labelledBy: string, describedBy: string, hooks: FieldHooks) {
  let seed = FIRST_SEED;
  const newField = () => createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed, player: PLAYER_SEAT });
  let field = newField();
  const { cols, rows } = field;

  const frame = document.createElement('div');
  frame.className = 'field__frame';
  frame.tabIndex = 0;
  frame.setAttribute('role', 'application');
  frame.setAttribute('aria-roledescription', 'campo di gioco');
  frame.setAttribute('aria-labelledby', labelledBy);
  frame.setAttribute('aria-describedby', describedBy);

  const grid = document.createElement('div');
  grid.className = 'field__grid';
  grid.setAttribute('aria-hidden', 'true');
  grid.style.setProperty('--cols', String(cols));
  grid.style.setProperty('--rows', String(rows));

  const cells: HTMLElement[] = [];
  for (let y = 0; y < rows; y++) {
    const row = document.createElement('div');
    row.className = 'field__row';
    for (let x = 0; x < cols; x++) {
      const cell = document.createElement('div');
      const index = y * cols + x;
      cell.dataset.cell = String(index);
      // Three tones of cobbles, scattered but always the same.
      cell.dataset.tone = String((x * 7 + y * 13 + ((x * y) % 5)) % 3);
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) cell.dataset.edge = '';
      row.append(cell);
      cells.push(cell);
    }
    grid.append(row);
  }

  // The automata walk on a layer of their own, above the cells.
  const walkers = document.createElement('div');
  walkers.className = 'field__walkers';
  walkers.setAttribute('aria-hidden', 'true');
  walkers.style.setProperty('--cols', String(cols));
  walkers.style.setProperty('--rows', String(rows));
  const sprites = new Map<number, HTMLElement>();

  function buildWalkers(): void {
    sprites.clear();
    walkers.replaceChildren(
      ...field.automata.map((automaton) => {
        const look = SEATS[automaton.seat]!;
        const sprite = document.createElement('div');
        sprite.className = 'walker';
        sprite.dataset.seat = String(automaton.seat);
        const you = automaton.seat === PLAYER_SEAT;
        sprite.innerHTML =
          `<span class="walker__body">${portrait(look, you ? 'human' : 'cpu')}</span>` +
          (you ? '<span class="walker__tag">Tu</span>' : '') +
          '<span class="walker__ko">KO</span>';
        sprites.set(automaton.seat, sprite);
        return sprite;
      }),
    );
  }

  const blasts = document.createElement('div');
  blasts.className = 'field__blasts';
  blasts.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  canvas.className = 'field__fx';
  canvas.setAttribute('aria-hidden', 'true');
  const ribbon = document.createElement('div');
  ribbon.className = 'field__ribbon';
  ribbon.setAttribute('aria-hidden', 'true');
  ribbon.hidden = true;
  const ribbonTitle = document.createElement('p');
  ribbonTitle.className = 'field__ribbon-title';
  const ribbonDetail = document.createElement('p');
  ribbonDetail.className = 'field__ribbon-detail';
  ribbon.append(ribbonTitle, ribbonDetail);

  // The touch pad: shown by the style sheet on touch screens only.
  const pad = document.createElement('div');
  pad.className = 'field__pad';
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', `Comandi di ${PLAYER.name}`);
  const cross = document.createElement('div');
  cross.className = 'pad__cross';
  for (const { dir, label, arrow } of PAD) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pad__key';
    button.dataset.dir = String(dir);
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${arrow}"/></svg>`;
    cross.append(button);
  }
  const fire = document.createElement('button');
  fire.type = 'button';
  fire.className = 'pad__bomb';
  fire.setAttribute('aria-label', 'Piazza un mortaretto');
  fire.innerHTML = `<span aria-hidden="true">${charge()}</span>`;
  pad.append(cross, fire);

  frame.append(grid, walkers, blasts, canvas, ribbon);
  container.replaceChildren(frame, pad);
  const particles = new Particles(canvas);

  // ───────────── drawing ─────────────

  /** What each cell showed when it was last drawn (see `signature`). */
  const drawn: string[] = new Array<string>(cells.length).fill('');
  /** Cells whose new content should pop in. */
  const fresh = new Set<number>();

  /** A short summary of what a cell holds: the cell is redrawn only when it changes. */
  function signature(index: number): string {
    const tile = field.tiles[index];
    return [
      tile,
      tile === TILE.Crate && isBurning(field, index) ? 'fire' : '',
      field.pickups[index] ?? '',
      chargeAt(field, index) ? 'bomb' : '',
    ].join('|');
  }

  function drawCell(index: number): void {
    const cell = cells[index]!;
    const tile = field.tiles[index];
    if (tile === TILE.Wall) {
      cell.className = 'cell cell--wall';
      cell.replaceChildren();
      return;
    }
    const classes = ['cell'];
    let html = '';
    if (tile === TILE.Crate) {
      classes.push('cell--crate');
      if (isBurning(field, index)) classes.push('is-burning');
      html += `<span class="cell__crate">${crate()}</span>`;
    }
    const kind = field.pickups[index];
    if (kind) html += `<span class="cell__pickup">${pickupToken(kind)}</span>`;
    if (chargeAt(field, index)) html += `<span class="cell__charge">${charge()}</span>`;
    cell.className = classes.join(' ');
    cell.innerHTML = html;
    if (fresh.has(index)) cell.firstElementChild?.classList.add('is-new');
  }

  function drawCells(): void {
    for (let index = 0; index < cells.length; index++) {
      const now = signature(index);
      if (drawn[index] === now && !fresh.has(index)) continue;
      drawn[index] = now;
      drawCell(index);
    }
    fresh.clear();
  }

  function drawFuses(): void {
    for (const bomb of field.charges) {
      const cell = cells[bomb.cell]!;
      const shape = fuseShape(bomb.timer / RULES.fuseTicks);
      cell.querySelector('.charge__fuse')?.setAttribute('d', shape.d);
      cell.querySelector('.charge__spark')?.setAttribute('transform', `translate(${shape.x} ${shape.y})`);
      cell.firstElementChild?.classList.toggle('is-hurry', bomb.timer < HURRY_TICKS);
    }
  }

  /** Where an automaton stands, in cells, at the end of the last tick. */
  function place(automaton: Automaton): { x: number; y: number } {
    const x = automaton.cell % cols;
    const y = Math.floor(automaton.cell / cols);
    if (automaton.target === null) return { x, y };
    return {
      x: x + ((automaton.target % cols) - x) * automaton.progress,
      y: y + (Math.floor(automaton.target / cols) - y) * automaton.progress,
    };
  }

  /** Places of the automata one tick ago, to draw the frames between two ticks. */
  let before = field.automata.map(place);

  function drawWalkers(blend: number): void {
    field.automata.forEach((automaton, i) => {
      const sprite = sprites.get(automaton.seat);
      if (!sprite) return;
      const now = place(automaton);
      const then = before[i] ?? now;
      const x = then.x + (now.x - then.x) * blend;
      const y = then.y + (now.y - then.y) * blend;
      sprite.style.transform = `translate(${(x * 100).toFixed(2)}%, ${(y * 100).toFixed(2)}%)`;
      sprite.classList.toggle('is-out', !automaton.alive);
      sprite.classList.toggle('is-winner', field.winner === automaton.seat);
      sprite.classList.toggle('is-walking', automaton.target !== null);
      sprite.classList.toggle('is-left', automaton.facing === 3);
      sprite.classList.toggle('is-shielded', automaton.shield || automaton.invulnerable > 0);
    });
  }

  function draw(blend: number): void {
    drawCells();
    drawFuses();
    drawWalkers(blend);
  }

  // ───────────── effects ─────────────

  function centreOf(index: number): { x: number; y: number; size: number } {
    const width = frame.clientWidth;
    const height = frame.clientHeight;
    return {
      x: ((index % cols) + 0.5) * (width / cols),
      y: (Math.floor(index / cols) + 0.5) * (height / rows),
      size: width / cols,
    };
  }

  function shake(strength: number): void {
    if (reducedMotion()) return;
    const d = strength * 2.5;
    frame.getAnimations().forEach((animation) => animation.cancel());
    frame.animate(
      [
        { transform: 'translate(0, 0)' },
        { transform: `translate(${-d}px, ${d * 0.6}px)` },
        { transform: `translate(${d}px, ${-d * 0.5}px)` },
        { transform: `translate(${-d * 0.5}px, ${d * 0.3}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 260, easing: 'ease-out' },
    );
  }

  function drawBlast(event: Extract<FieldEvent, { type: 'exploded' }>): void {
    const x = event.cell % cols;
    const y = Math.floor(event.cell / cols);
    const [up, right, down, left] = event.arms.map((arm) => arm.length) as [number, number, number, number];
    const blast = document.createElement('div');
    blast.className = 'blast';
    blast.style.setProperty('--ms', `${FLAME_MS}ms`);

    const across = document.createElement('span');
    across.className = 'blast__arm blast__arm--across';
    across.style.left = percent((x - left) / cols);
    across.style.width = percent((left + right + 1) / cols);
    across.style.top = percent(y / rows);
    across.style.height = percent(1 / rows);
    across.style.setProperty('--origin', percent((left + 0.5) / (left + right + 1)));

    const along = document.createElement('span');
    along.className = 'blast__arm blast__arm--along';
    along.style.left = percent(x / cols);
    along.style.width = percent(1 / cols);
    along.style.top = percent((y - up) / rows);
    along.style.height = percent((up + down + 1) / rows);
    along.style.setProperty('--origin', percent((up + 0.5) / (up + down + 1)));

    const core = document.createElement('span');
    core.className = 'blast__core';
    core.style.left = percent(x / cols);
    core.style.top = percent(y / rows);
    core.style.width = percent(1 / cols);
    core.style.height = percent(1 / rows);

    blast.append(across, along, core);
    blasts.append(blast);
    window.setTimeout(() => blast.remove(), FLAME_MS + 80);

    if (reducedMotion()) return;
    const at = centreOf(event.cell);
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + between(-0.2, 0.2);
      const speed = between(2.6, 6) * at.size;
      particles.add({
        x: at.x,
        y: at.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: between(0.3, 0.55),
        size: between(1.4, 2.4),
        color: pick(FIRE),
        gravity: 7 * at.size,
        drag: 2.5,
        shape: 'streak',
      });
    }
  }

  function embers(index: number): void {
    if (reducedMotion()) return;
    const at = centreOf(index);
    for (let i = 0; i < 7; i++) {
      particles.add({
        x: at.x + between(-0.3, 0.3) * at.size,
        y: at.y + between(-0.1, 0.3) * at.size,
        vx: between(-0.4, 0.4) * at.size,
        vy: between(-2.6, -1.2) * at.size,
        life: between(0.45, 0.9),
        size: between(1.2, 2.2),
        color: pick(['#ff7a2f', '#ffd23f', '#ffb85c']),
        drag: 1.2,
        twinkle: true,
      });
    }
  }

  function splinters(index: number): void {
    if (reducedMotion()) return;
    const at = centreOf(index);
    for (let i = 0; i < 12; i++) {
      const angle = between(-Math.PI * 0.95, -Math.PI * 0.05);
      const speed = between(1.6, 4.2) * at.size;
      particles.add({
        x: at.x + between(-0.25, 0.25) * at.size,
        y: at.y + between(-0.2, 0.2) * at.size,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: between(0.55, 0.9),
        size: between(0.16, 0.26) * at.size,
        color: pick(WOOD),
        gravity: 16 * at.size,
        drag: 0.6,
        shape: 'chip',
        spin: between(-14, 14),
      });
    }
  }

  function puff(index: number, color: string, count = 10): void {
    if (reducedMotion()) return;
    const at = centreOf(index);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = between(0.8, 2.4) * at.size;
      particles.add({
        x: at.x,
        y: at.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - at.size,
        life: between(0.4, 0.75),
        size: between(1.4, 2.6),
        color,
        gravity: 3 * at.size,
        drag: 2,
        twinkle: true,
      });
    }
  }

  function flash(index: number): void {
    const cell = cells[index];
    if (!cell) return;
    cell.classList.remove('is-refused');
    // Restart the animation on a second refusal in a row.
    void cell.offsetWidth;
    cell.classList.add('is-refused');
    window.setTimeout(() => cell.classList.remove('is-refused'), 450);
  }

  // ───────────── the round ─────────────

  /** The visitor has moved in this round: the automata play. */
  let live = false;
  let resetTimer = 0;

  function showResult(winner: number | null): void {
    const playerOut = field.automata.some((automaton) => automaton.seat === PLAYER_SEAT && !automaton.alive);
    const look = winner === null ? null : SEATS[winner]!;
    if (look) {
      ribbonTitle.textContent = `Round a ${look.name}!`;
      ribbonDetail.textContent =
        winner === PLAYER_SEAT ? 'Hai battuto gli automi.' : 'Si ricomincia: le casse cambiano.';
    } else if (playerOut && field.automata.some((automaton) => automaton.alive)) {
      ribbonTitle.textContent = `${PLAYER.name} è fuori!`;
      ribbonDetail.textContent = 'Si ricomincia: le casse cambiano.';
    } else {
      ribbonTitle.textContent = 'Pareggio!';
      ribbonDetail.textContent = 'Nessun punto: si rifà.';
    }
    ribbon.style.setProperty('--seat', look?.color ?? (playerOut ? PLAYER.color : '#f7e7c3'));
    ribbon.hidden = false;
    resetTimer = window.setTimeout(() => reset('round'), RESET_DELAY);
  }

  function reset(reason: 'round' | 'restart'): void {
    window.clearTimeout(resetTimer);
    seed += 1;
    field = newField();
    live = false;
    held.length = 0;
    bombQueued = false;
    before = field.automata.map(place);
    blasts.replaceChildren();
    particles.clear();
    ribbon.hidden = true;
    drawn.fill('');
    buildWalkers();
    draw(1);
    const how = coarsePointer() ? 'tocca una freccia' : 'muovi Rosso';
    hooks.say(
      reason === 'round'
        ? `Nuovo round, con le casse in altre posizioni: ${how} per ripartire.`
        : `Campo rimesso a posto, con le casse in altre posizioni: ${how} per ripartire.`,
    );
  }

  /** Plays the events of one frame and puts the most important news on the status line. */
  function handle(events: readonly FieldEvent[]): void {
    let message = '';
    let weight = 0;
    const offer = (text: string, w: number): void => {
      if (w >= weight) {
        message = text;
        weight = w;
      }
    };
    const knocked: string[] = [];
    let ignited = 0;
    let strongest = 0;

    for (const event of events) {
      switch (event.type) {
        case 'placed':
          fresh.add(event.cell);
          if (event.seat === PLAYER_SEAT) {
            hooks.rule('place');
            offer('Mortaretto piazzato: via dalla sua riga e dalla sua colonna!', 1);
          }
          break;
        case 'refused': {
          const refusal = REFUSALS[event.reason];
          if (refusal) {
            flash(event.cell);
            offer(refusal, 2);
          }
          break;
        }
        case 'exploded':
          drawBlast(event);
          strongest = Math.max(strongest, event.chained ? 2 : 1);
          hooks.rule('place');
          if (event.chained) offer('Reazione a catena!', 2);
          break;
        case 'crateIgnited':
          embers(event.cell);
          hooks.rule('crates');
          ignited += 1;
          break;
        case 'crateDestroyed':
          splinters(event.cell);
          break;
        case 'pickupSpawned':
          fresh.add(event.cell);
          hooks.rule('crates');
          offer(`Da una cassa è uscito un potenziamento: ${PICKUPS[event.kind].name}.`, 1);
          break;
        case 'pickupDestroyed':
          puff(event.cell, PICKUPS[event.kind].color);
          break;
        case 'collected': {
          const info = PICKUPS[event.kind];
          puff(event.cell, info.color, 8);
          if (event.seat === PLAYER_SEAT) {
            const effect =
              event.kind === 'kick' ? 'nel gioco fa scivolare i mortaretti; sul campo di prova no.' : info.effect;
            offer(`Hai raccolto ${info.name}: ${effect.charAt(0).toLowerCase()}${effect.slice(1)}`, 3);
          } else {
            offer(`${SEATS[event.seat]!.name} ha raccolto ${info.name}.`, 1);
          }
          break;
        }
        case 'shieldLost':
          puff(event.cell, PICKUPS.shield.color, 12);
          offer(
            event.seat === PLAYER_SEAT
              ? 'Lo scudo ti ha salvato: per un attimo le fiamme non ti toccano.'
              : `Lo scudo ha salvato ${SEATS[event.seat]!.name}.`,
            3,
          );
          break;
        case 'knockedOut':
          knocked.push(SEATS[event.seat]!.name);
          puff(event.cell, SEATS[event.seat]!.light, 14);
          hooks.rule('out');
          break;
        case 'roundOver':
          hooks.rule('match');
          showResult(event.winner);
          if (event.winner === PLAYER_SEAT) offer(`Round a ${PLAYER.name}! Sei l'ultimo automa in piedi.`, 5);
          else if (event.winner !== null) offer(`Round a ${SEATS[event.winner]!.name}! È l'ultimo automa in piedi.`, 5);
          else if (field.automata.some((automaton) => automaton.alive)) {
            offer(`${PLAYER.name} è fuori: il round è perso. Si ricomincia.`, 5);
          } else offer('Pareggio! Nessun punto: si rifà.', 5);
          break;
      }
    }
    if (ignited === 1) offer('La cassa colpita prende fuoco.', 1);
    if (ignited > 1)
      offer(
        `${count(ignited)} casse prendono fuoco.`.replace(/^./, (c) => c.toUpperCase()),
        1,
      );
    if (knocked.length > 0) offer(`${listNames(knocked)} ${knocked.length === 1 ? 'è fuori' : 'sono fuori'}!`, 4);
    if (strongest > 0) shake(strongest);
    if (message) hooks.say(message);
  }

  // ───────────── time ─────────────

  let running = false;
  let visible = true;
  let last = 0;
  let pending = 0;

  /** Directions held down, the latest last: it is the one that counts. */
  const held: Dir[] = [];
  let bombQueued = false;

  const tick = (now: number): void => {
    pending += Math.min(MAX_GAP, Math.max(0, (now - last) / 1000));
    last = now;
    const events: FieldEvent[] = [];
    while (pending >= STEP) {
      before = field.automata.map(place);
      events.push(...stepField(field, { move: held.at(-1) ?? null, bomb: bombQueued }, botMove));
      bombQueued = false;
      pending -= STEP;
    }
    if (events.length > 0) handle(events);
    draw(pending / STEP);
    if (live && visible && field.phase !== 'over') {
      requestAnimationFrame(tick);
      return;
    }
    running = false;
  };

  function wake(): void {
    if (running || !live || !visible || field.phase === 'over') return;
    running = true;
    last = performance.now();
    pending = 0;
    requestAnimationFrame(tick);
  }

  function begin(): void {
    if (live || field.phase === 'over') return;
    live = true;
    hooks.started();
    hooks.say(GO);
    wake();
  }

  // The round waits while the field is off screen: nobody is there to dodge.
  new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    visible = entry.isIntersecting;
    wake();
  }).observe(frame);

  // ───────────── input ─────────────

  function press(dir: Dir): void {
    const at = held.indexOf(dir);
    if (at >= 0) held.splice(at, 1);
    held.push(dir);
    begin();
  }

  function release(dir: Dir): void {
    const at = held.indexOf(dir);
    if (at >= 0) held.splice(at, 1);
  }

  function bomb(): void {
    if (field.phase === 'over') return;
    begin();
    bombQueued = true;
  }

  frame.addEventListener('keydown', (event) => {
    // Alt+Arrow is the browser's Back and Forward.
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const dir = MOVES[event.code] ?? MOVES[event.key];
    if (dir !== undefined) {
      event.preventDefault();
      if (!event.repeat || !held.includes(dir)) press(dir);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      // A held key places one charge, not a string of them.
      if (!event.repeat) bomb();
    }
  });

  frame.addEventListener('keyup', (event) => {
    const dir = MOVES[event.code] ?? MOVES[event.key];
    if (dir !== undefined) release(dir);
  });

  // Keys released while the focus is elsewhere never arrive: let go of everything.
  frame.addEventListener('blur', () => (held.length = 0));
  window.addEventListener('blur', () => (held.length = 0));

  // A press on the field gives it the focus, so the keys work at once.
  frame.addEventListener('pointerdown', () => frame.focus({ preventScroll: true }));

  for (const button of cross.querySelectorAll<HTMLButtonElement>('.pad__key')) {
    const dir = Number(button.dataset.dir) as Dir;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      button.classList.add('is-down');
      press(dir);
    });
    const up = (): void => {
      button.classList.remove('is-down');
      release(dir);
    };
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
    // Keyboard and switch users of the pad: one cell per click.
    button.addEventListener('click', (event) => {
      if (event.detail !== 0) return;
      press(dir);
      window.setTimeout(() => release(dir), Math.ceil(1000 / RULES.baseSpeed));
    });
  }
  fire.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    bomb();
  });
  fire.addEventListener('click', (event) => {
    if (event.detail === 0) bomb();
  });
  pad.addEventListener('contextmenu', (event) => event.preventDefault());

  buildWalkers();
  draw(1);
  hooks.say(coarsePointer() ? WAITING_TOUCH : WAITING);

  return {
    restart(): void {
      reset('restart');
    },
  };
}
