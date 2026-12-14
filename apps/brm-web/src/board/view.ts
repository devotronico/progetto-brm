/**
 * The practice field on the page: draws a Field (sim.ts) as a grid of cells, runs it in
 * real time at the game's 60 steps per second while something is burning, and turns its
 * events into flames, sparks, messages and highlights of the rule they show.
 *
 * Accessibility: the field is an ARIA grid with one focusable cell at a time (arrows,
 * Home/End, Ctrl+Home/End move it; Enter or Space places a charge), every cell is named
 * by what it holds, and the status line below says what happened.
 */
import { PICKUPS, RULES, SEATS, TICK_RATE } from '../content/game';
import { Particles } from '../fx/particles';
import { charge, crate, fuseShape, pickupToken, portrait } from '../ui/art';
import { reducedMotion } from '../ui/motion';
import { FIRST_SEED, PRACTICE_DENSITY, PRACTICE_LAYOUT } from './practice';
import {
  MAX_LIT,
  TILE,
  automatonAt,
  chargeAt,
  createField,
  isBurning,
  isBusy,
  placeCharge,
  stepField,
  type FieldEvent,
  type PlaceOutcome,
} from './sim';

const STEP = 1 / TICK_RATE;
/** Longest gap between two frames that the field catches up on; beyond it, time just stops. */
const MAX_GAP = 0.1;
/** How long the result stays on the field before a new round starts, in ms. */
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

const REFUSALS: Partial<Record<PlaceOutcome, string>> = {
  wall: "Lì c'è un muro: scegli una casella libera.",
  crate: 'Sulle casse non si piazza niente: metti il mortaretto accanto.',
  charge: "Lì c'è già un mortaretto acceso.",
  automaton: "Lì c'è un automa: piazza il mortaretto sulla sua riga o sulla sua colonna.",
  pickup: "Lì c'è un potenziamento: nel gioco lo raccoglieresti passandoci sopra.",
  limit: `Sul campo di prova ne tieni accesi al massimo ${count(MAX_LIT)} (nel gioco si comincia con uno): aspetta il botto.`,
};
const KNOCKED_OUT_REFUSAL = "Quell'automa è già fuori: resta lì fino al prossimo round.";
const INTRO =
  'Ora tocca a te: piazza un mortaretto su una casella libera. Se lo scoppio raggiunge un altro mortaretto, lo fa esplodere: reazione a catena.';

const WOOD = ['#b9793c', '#e2a868', '#8a5224'];
const FIRE = ['#ffffff', '#ffd23f', '#ff7a2f', '#ffb85c'];

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
const between = (min: number, max: number): number => min + Math.random() * (max - min);
const percent = (value: number): string => `${(value * 100).toFixed(4)}%`;

function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

export function mountField(container: HTMLElement, labelledBy: string, describedBy: string, hooks: FieldHooks) {
  let seed = FIRST_SEED;
  let field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed });
  const { cols, rows } = field;

  const frame = document.createElement('div');
  frame.className = 'field__frame';
  const grid = document.createElement('div');
  grid.className = 'field__grid';
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-labelledby', labelledBy);
  grid.setAttribute('aria-describedby', describedBy);
  grid.style.setProperty('--cols', String(cols));
  grid.style.setProperty('--rows', String(rows));

  const cells: HTMLElement[] = [];
  for (let y = 0; y < rows; y++) {
    const row = document.createElement('div');
    row.className = 'field__row';
    row.setAttribute('role', 'row');
    for (let x = 0; x < cols; x++) {
      const cell = document.createElement('div');
      const index = y * cols + x;
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = -1;
      cell.dataset.cell = String(index);
      // Three tones of cobbles, scattered but always the same.
      cell.dataset.tone = String((x * 7 + y * 13 + ((x * y) % 5)) % 3);
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) cell.dataset.edge = '';
      row.append(cell);
      cells.push(cell);
    }
    grid.append(row);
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

  frame.append(grid, blasts, canvas, ribbon);
  container.replaceChildren(frame);
  const particles = new Particles(canvas);

  // ───────────── drawing the cells ─────────────

  /** What each cell showed when it was last drawn (see `signature`). */
  const drawn: string[] = new Array<string>(cells.length).fill('');
  /** Cells whose new content should pop in. */
  const fresh = new Set<number>();

  /** A short summary of what a cell holds: the cell is redrawn only when it changes. */
  function signature(index: number): string {
    const tile = field.tiles[index];
    const bomb = chargeAt(field, index);
    const automaton = automatonAt(field, index);
    return [
      tile,
      tile === TILE.Crate && isBurning(field, index) ? 'fire' : '',
      field.pickups[index] ?? '',
      bomb ? (bomb.lit ? 'lit' : 'wait') : '',
      automaton
        ? `${automaton.seat}${automaton.alive ? 'up' : 'out'}${field.winner === automaton.seat ? 'won' : ''}`
        : '',
    ].join('|');
  }

  function drawCell(index: number): void {
    const cell = cells[index]!;
    const tile = field.tiles[index];
    if (tile === TILE.Wall) {
      cell.className = 'cell cell--wall';
      cell.setAttribute('aria-label', 'muro');
      cell.replaceChildren();
      return;
    }
    const classes = ['cell'];
    const parts: string[] = [];
    let html = '';
    if (tile === TILE.Crate) {
      const burning = isBurning(field, index);
      classes.push('cell--crate');
      if (burning) classes.push('is-burning');
      html += `<span class="cell__crate" aria-hidden="true">${crate()}</span>`;
      parts.push(burning ? 'cassa in fiamme' : 'cassa');
    }
    const kind = field.pickups[index];
    if (kind) {
      html += `<span class="cell__pickup" aria-hidden="true">${pickupToken(kind)}</span>`;
      parts.push(`potenziamento ${PICKUPS[kind].name}`);
    }
    const bomb = chargeAt(field, index);
    if (bomb) {
      html += `<span class="cell__charge${bomb.lit ? '' : ' is-waiting'}" aria-hidden="true">${charge()}</span>`;
      parts.push(bomb.lit ? 'mortaretto acceso' : 'mortaretto da accendere');
    }
    const automaton = automatonAt(field, index);
    if (automaton) {
      const look = SEATS[automaton.seat]!;
      const state = automaton.alive ? '' : ' is-out';
      const winner = field.winner === automaton.seat ? ' is-winner' : '';
      html += `<span class="cell__automaton${state}${winner}" aria-hidden="true">${portrait(look, 'cpu')}</span>`;
      if (!automaton.alive) html += '<span class="cell__ko" aria-hidden="true">KO</span>';
      parts.push(automaton.alive ? `automa ${look.name}` : `automa ${look.name}, fuori`);
    }
    cell.className = classes.join(' ');
    cell.setAttribute('aria-label', parts.length > 0 ? parts.join(', ') : 'libera');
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
      if (!bomb.lit) continue;
      const cell = cells[bomb.cell]!;
      const shape = fuseShape(bomb.timer / RULES.fuseTicks);
      cell.querySelector('.charge__fuse')?.setAttribute('d', shape.d);
      cell.querySelector('.charge__spark')?.setAttribute('transform', `translate(${shape.x} ${shape.y})`);
      cell.firstElementChild?.classList.toggle('is-hurry', bomb.timer < HURRY_TICKS);
    }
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

  let introDone = false;
  let resetTimer = 0;

  function showResult(winner: number | null): void {
    const look = winner === null ? null : SEATS[winner]!;
    ribbonTitle.textContent = look ? `Round a ${look.name}!` : 'Pareggio!';
    ribbonDetail.textContent = look ? 'Si ricomincia: le casse cambiano.' : 'Nessun punto: si rifà.';
    ribbon.style.setProperty('--seat', look?.color ?? '#f7e7c3');
    ribbon.hidden = false;
    resetTimer = window.setTimeout(() => reset('round'), RESET_DELAY);
  }

  function reset(reason: 'round' | 'restart'): void {
    window.clearTimeout(resetTimer);
    // Whoever restarts has already played: the reset message says what to do next.
    introDone = true;
    seed += 1;
    field = createField(PRACTICE_LAYOUT, { crateDensity: PRACTICE_DENSITY, seed });
    blasts.replaceChildren();
    particles.clear();
    ribbon.hidden = true;
    drawn.fill('');
    drawCells();
    hooks.say(
      reason === 'round'
        ? 'Nuovo round: le casse sono cambiate. Accendi il mortaretto al centro o piazzane uno tu.'
        : 'Campo rimesso a posto, con le casse in altre posizioni. Accendi il mortaretto al centro o piazzane uno tu.',
    );
  }

  /** Plays the events of one frame and returns the message it put on the status line, if any. */
  function handle(events: readonly FieldEvent[]): string {
    let message = '';
    let weight = 0;
    const offer = (text: string, w: number): void => {
      if (w >= weight) {
        message = text;
        weight = w;
      }
    };
    const knocked: string[] = [];
    const spawned: string[] = [];
    let ignited = 0;
    let destroyed = 0;
    let strongest = 0;

    for (const event of events) {
      switch (event.type) {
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
          spawned.push(PICKUPS[event.kind].name);
          break;
        case 'pickupDestroyed':
          puff(event.cell, PICKUPS[event.kind].color);
          destroyed += 1;
          break;
        case 'knockedOut':
          knocked.push(SEATS[event.seat]!.name);
          puff(event.cell, SEATS[event.seat]!.light, 14);
          hooks.rule('out');
          break;
        case 'roundOver':
          hooks.rule('match');
          showResult(event.winner);
          offer(
            event.winner === null
              ? 'Pareggio! Nessun punto: si rifà.'
              : `Round a ${SEATS[event.winner]!.name}! È l'ultimo automa in piedi.`,
            5,
          );
          break;
        case 'placed':
        case 'lit':
          break;
      }
    }
    if (ignited === 1) offer('La cassa colpita prende fuoco.', 1);
    if (ignited > 1) offer('Le casse colpite prendono fuoco.', 1);
    if (destroyed === 1) offer('Lo scoppio ha distrutto un potenziamento.', 1);
    if (destroyed > 1) offer(`Lo scoppio ha distrutto ${count(destroyed)} potenziamenti.`, 1);
    if (spawned.length === 1) offer(`Dalla cassa è uscito un potenziamento: ${spawned[0]}.`, 3);
    if (spawned.length > 1) {
      offer(`Dalle casse sono usciti ${count(spawned.length)} potenziamenti: ${listNames([...new Set(spawned)])}.`, 3);
    }
    if (knocked.length > 0) offer(`${listNames(knocked)} ${knocked.length === 1 ? 'è fuori' : 'sono fuori'}!`, 4);
    if (strongest > 0) shake(strongest);
    if (message) hooks.say(message);
    return message;
  }

  // ───────────── time ─────────────

  let running = false;
  let last = 0;
  let pending = 0;

  const tick = (now: number): void => {
    pending += Math.min(MAX_GAP, Math.max(0, (now - last) / 1000));
    last = now;
    const events: FieldEvent[] = [];
    while (pending >= STEP) {
      events.push(...stepField(field));
      pending -= STEP;
    }
    const said = events.length > 0 ? handle(events) : '';
    drawCells();
    drawFuses();
    if (isBusy(field)) {
      requestAnimationFrame(tick);
      return;
    }
    running = false;
    if (!introDone && field.phase === 'playing') {
      introDone = true;
      // The last crates may drop their pickups on this very frame: keep that news.
      hooks.say(said ? `${said} ${INTRO}` : INTRO);
    }
  };

  function wake(): void {
    if (running) return;
    running = true;
    last = performance.now();
    pending = 0;
    requestAnimationFrame(tick);
  }

  // ───────────── input ─────────────

  let focusIndex = field.charges[0]?.cell ?? Math.floor(cells.length / 2);
  cells[focusIndex]!.tabIndex = 0;

  function moveFocus(index: number): void {
    if (index === focusIndex || index < 0 || index >= cells.length) return;
    cells[focusIndex]!.tabIndex = -1;
    focusIndex = index;
    const cell = cells[index]!;
    cell.tabIndex = 0;
    cell.focus();
  }

  function act(index: number): void {
    const outcome = placeCharge(field, index);
    if (outcome === 'placed' || outcome === 'lit') {
      hooks.started();
      hooks.rule('place');
      fresh.add(index);
      hooks.say(outcome === 'lit' ? 'Miccia accesa: via dalla sua riga e dalla sua colonna!' : 'Mortaretto piazzato.');
      drawCells();
      wake();
      return;
    }
    const refusal =
      outcome === 'automaton' && automatonAt(field, index)?.alive === false ? KNOCKED_OUT_REFUSAL : REFUSALS[outcome];
    if (refusal) {
      flash(index);
      hooks.say(refusal);
    }
  }

  grid.addEventListener('click', (event) => {
    const cell = (event.target as Element).closest<HTMLElement>('[data-cell]');
    if (!cell) return;
    const index = Number(cell.dataset.cell);
    cells[focusIndex]!.tabIndex = -1;
    focusIndex = index;
    cell.tabIndex = 0;
    act(index);
  });

  // A cell can take the focus without a click (a press released elsewhere, during a shake):
  // the roving tabindex follows the focus, whatever moved it.
  grid.addEventListener('focusin', (event) => {
    const cell = (event.target as Element).closest<HTMLElement>('[data-cell]');
    if (!cell) return;
    cells[focusIndex]!.tabIndex = -1;
    focusIndex = Number(cell.dataset.cell);
    cell.tabIndex = 0;
  });

  grid.addEventListener('keydown', (event) => {
    // Alt+Arrow is the browser's Back and Forward.
    if (event.altKey || event.metaKey) return;
    const x = focusIndex % cols;
    const y = Math.floor(focusIndex / cols);
    let next: number;
    switch (event.key) {
      case 'ArrowUp':
        next = y > 0 ? focusIndex - cols : focusIndex;
        break;
      case 'ArrowDown':
        next = y < rows - 1 ? focusIndex + cols : focusIndex;
        break;
      case 'ArrowLeft':
        next = x > 0 ? focusIndex - 1 : focusIndex;
        break;
      case 'ArrowRight':
        next = x < cols - 1 ? focusIndex + 1 : focusIndex;
        break;
      case 'Home':
        next = event.ctrlKey ? 0 : y * cols;
        break;
      case 'End':
        next = event.ctrlKey ? cells.length - 1 : y * cols + cols - 1;
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        // A held key places one charge, not a charge and a string of refusals.
        if (!event.repeat) act(focusIndex);
        return;
      default:
        return;
    }
    event.preventDefault();
    moveFocus(next);
  });

  drawCells();

  return {
    restart(): void {
      reset('restart');
    },
  };
}
