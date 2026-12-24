/**
 * Name tags: the label of every player in its seat colour, next to the glyph of
 * its seat, floating above its head for the first seconds of a round. As the
 * tag fades away the glyph alone stays above the head, small, for the rest of
 * the round: with it the four automata can be told apart without relying on
 * colour (see core/glyphs). While an automaton is dead its glyph floats above its
 * key, if it left one (adventure).
 */
import { Sprite, SpriteMaterial, Vector3, type CanvasTexture, type Scene } from 'three';
import { SIM, TICK_RATE } from '../../config';
import type { RoundRenderInfo } from '../../contracts';
import type { GameState } from '../../sim/types';
import { createPainting, paintingToTexture, type Painting } from '../core/canvas';
import { paintSeatGlyph } from '../core/glyphs';
import { clamp01, easeOutBack, smoothstep } from '../core/math';
import type { SeatColors } from '../core/seats';
import type { PickupsView } from './pickups';
import type { PlayersView } from './players';

const CANVAS_WIDTH = 384;
const CANVAS_HEIGHT = 112;
const PILL_HEIGHT = 78;
const GLYPH_RADIUS = 21;
const GLYPH_GAP = 12;
const WORLD_HEIGHT = 0.6;
const HEAD_CLEARANCE = 1.26;
const FADE_TICKS = 0.8 * TICK_RATE;
/**
 * The tags stay up through the countdown (the round has not ticked yet) and are
 * gone by the time the first charge of the round can blow: a tag is drawn over
 * everything and must never hide a flame.
 */
const SHOW_TICKS = SIM.bombFuseTicks - FADE_TICKS;
/** The pop runs on render time: during the countdown the round does not tick yet. */
const POP_SECONDS = 0.3;
const FONT_FAMILY = "'Fredoka', system-ui, sans-serif";
/** The glyph left above the head: its size in world units, its height and its opacity. */
const CHIP_CANVAS = 64;
const CHIP_WORLD = 0.3;
const CHIP_CLEARANCE = 1.2;
const CHIP_OPACITY = 0.95;

interface Tag {
  sprite: Sprite;
  material: SpriteMaterial;
  painting: Painting;
  texture: CanvasTexture;
  chip: Sprite;
  chipMaterial: SpriteMaterial;
  chipPainting: Painting;
  chipTexture: CanvasTexture;
  label: string;
  color: string;
  slot: number;
}

const _pos = new Vector3();

function paintTag(tag: Tag): void {
  const { ctx } = tag.painting;
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  if (tag.label) {
    const glyph = 2 * GLYPH_RADIUS + GLYPH_GAP;
    const room = CANVAS_WIDTH - 84 - glyph;
    let size = 54;
    ctx.font = `700 ${size}px ${FONT_FAMILY}`;
    let width = ctx.measureText(tag.label).width;
    if (width > room) {
      size = Math.floor((size * room) / width);
      ctx.font = `700 ${size}px ${FONT_FAMILY}`;
      width = ctx.measureText(tag.label).width;
    }
    const pillWidth = glyph + width + 60;
    const left = (CANVAS_WIDTH - pillWidth) / 2;
    const mid = CANVAS_WIDTH / 2;
    ctx.beginPath();
    ctx.roundRect(left, 5, pillWidth, PILL_HEIGHT, PILL_HEIGHT / 2);
    ctx.moveTo(mid - 14, PILL_HEIGHT + 3);
    ctx.lineTo(mid, PILL_HEIGHT + 22);
    ctx.lineTo(mid + 14, PILL_HEIGHT + 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(24, 19, 48, 0.88)';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(left, 5, pillWidth, PILL_HEIGHT, PILL_HEIGHT / 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = tag.color;
    ctx.stroke();
    const textLeft = left + 30 + glyph;
    paintSeatGlyph(ctx, tag.slot, tag.color, left + 30 + GLYPH_RADIUS, 5 + PILL_HEIGHT / 2, GLYPH_RADIUS);
    ctx.fillStyle = tag.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag.label, textLeft, 5 + PILL_HEIGHT / 2 + 3);
  }
  tag.texture.needsUpdate = true;

  const chip = tag.chipPainting.ctx;
  chip.clearRect(0, 0, CHIP_CANVAS, CHIP_CANVAS);
  paintSeatGlyph(chip, tag.slot, tag.color, CHIP_CANVAS / 2, CHIP_CANVAS / 2, CHIP_CANVAS * 0.36);
  tag.chipTexture.needsUpdate = true;
}

export class NameTags {
  private readonly scene: Scene;
  private readonly tags: Tag[] = [];
  private used = 0;
  private tick = 0;
  /** Render time since the round started. */
  private seconds = 0;
  private disposed = false;

  constructor(scene: Scene) {
    this.scene = scene;
    // Tags painted before the web font arrived used the fallback: paint them again once it is there.
    document.fonts.load(`700 54px ${FONT_FAMILY}`).then(
      () => {
        if (!this.disposed) for (const tag of this.tags) paintTag(tag);
      },
      () => undefined,
    );
  }

  startRound(state: GameState, info: RoundRenderInfo, seats: readonly SeatColors[]): void {
    this.used = state.players.length;
    this.tick = state.tick;
    this.seconds = 0;
    for (let i = 0; i < this.used; i++) {
      const tag = this.tags[i] ?? this.createTag();
      const seat = seats[i] ?? seats[0];
      tag.label = info.players[i]?.label ?? '';
      tag.color = seat?.look.color ?? '#ffffff';
      tag.slot = seat?.look.slot ?? i;
      paintTag(tag);
    }
    for (const tag of this.tags) {
      tag.sprite.visible = false;
      tag.chip.visible = false;
    }
  }

  private createTag(): Tag {
    const painting = createPainting(CANVAS_WIDTH, CANVAS_HEIGHT);
    const texture = paintingToTexture(painting, { mipmaps: false });
    const material = new SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new Sprite(material);
    sprite.center.set(0.5, 0);
    sprite.renderOrder = 60;
    sprite.visible = false;
    const chipPainting = createPainting(CHIP_CANVAS);
    const chipTexture = paintingToTexture(chipPainting);
    // The chip is small and hides nothing: it may sit behind walls like everything else on stage.
    const chipMaterial = new SpriteMaterial({
      map: chipTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const chip = new Sprite(chipMaterial);
    chip.center.set(0.5, 0);
    chip.renderOrder = 59;
    chip.visible = false;
    this.scene.add(sprite, chip);
    const tag: Tag = {
      sprite,
      material,
      painting,
      texture,
      chip,
      chipMaterial,
      chipPainting,
      chipTexture,
      label: '',
      color: '#ffffff',
      slot: 0,
    };
    this.tags.push(tag);
    return tag;
  }

  sync(state: GameState): void {
    this.tick = state.tick;
  }

  update(alpha: number, dt: number, players: PlayersView, pickups: PickupsView): void {
    this.seconds += dt;
    const age = this.tick + alpha;
    const opacity = 1 - smoothstep(SHOW_TICKS, SHOW_TICKS + FADE_TICKS, age);
    const pop = easeOutBack(clamp01(this.seconds / POP_SECONDS));
    for (let i = 0; i < this.tags.length; i++) {
      const tag = this.tags[i]!;
      const onStage = i < this.used && players.positionOf(i, alpha, _pos);
      const shown = onStage && opacity > 0 && tag.label !== '';
      tag.sprite.visible = shown;
      if (shown) {
        tag.material.opacity = opacity;
        tag.sprite.position.set(_pos.x, _pos.y + HEAD_CLEARANCE, _pos.z);
        tag.sprite.scale.set(((WORLD_HEIGHT * CANVAS_WIDTH) / CANVAS_HEIGHT) * pop, WORLD_HEIGHT * pop, 1);
      }
      const chip = shown ? 1 - opacity : 1;
      const onKey = !onStage && i < this.used && pickups.keyOf(i, _pos);
      tag.chip.visible = (onStage && chip > 0) || onKey;
      if (tag.chip.visible) {
        tag.chipMaterial.opacity = chip * CHIP_OPACITY;
        tag.chip.position.set(_pos.x, onKey ? _pos.y : _pos.y + CHIP_CLEARANCE, _pos.z);
        tag.chip.scale.set(CHIP_WORLD, CHIP_WORLD, 1);
      }
    }
  }

  /** Per player, is its name tag shown, and is its glyph alone shown above its head or its key (for the sandbox checks)? */
  probe(): { tag: boolean; glyph: boolean }[] {
    return this.tags.slice(0, this.used).map((tag) => ({
      tag: tag.sprite.visible && tag.material.opacity > 0.01 && tag.sprite.scale.y > WORLD_HEIGHT / 2,
      glyph: tag.chip.visible && tag.chipMaterial.opacity > 0.5,
    }));
  }

  dispose(): void {
    this.disposed = true;
    for (const tag of this.tags) {
      this.scene.remove(tag.sprite, tag.chip);
      tag.material.dispose();
      tag.texture.dispose();
      tag.chipMaterial.dispose();
      tag.chipTexture.dispose();
    }
    this.tags.length = 0;
  }
}
