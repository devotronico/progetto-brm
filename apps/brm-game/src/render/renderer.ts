/**
 * The renderer behind `createRenderer()`: owns the WebGL context, the scene and
 * the frame loop contract (startRound / syncTick / render), and wires the views
 * of the arena, the actors and the effects together.
 */
import { Color, NeutralToneMapping, PCFShadowMap, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import type {
  CameraMode,
  GameRenderer,
  GraphicsQuality,
  RendererOptions,
  RoundRenderInfo,
  ViewInsets,
} from '../contracts';
import { NO_OWNER, type GameEvent, type GameState, type ThemeId } from '../sim/types';
import { ChargesView } from './actors/charges';
import { AcidPuddles, EnemiesView } from './actors/enemies';
import { GhostsView, SoulsView } from './actors/ghosts';
import { GooPuddles, SlimesView } from './actors/slimes';
import { HoleFloors, MolesView } from './actors/moles';
import { MummiesView, SpikeFloors } from './actors/mummies';
import { AliensView, PortalFloors } from './actors/aliens';
import { MinesView, MissilesView, RobotsView } from './actors/robots';
import { PulcinellasView } from './actors/pulcinellas';
import { IceFloors, SnowballsView, SnowmenView } from './actors/snowmen';
import { VampiresView } from './actors/vampires';
import { GeneratorView } from './actors/generator';
import { TrapsView } from './actors/traps';
import { FlameField } from './actors/flames';
import { PickupsView } from './actors/pickups';
import { PlayersView } from './actors/players';
import { NameTags } from './actors/tags';
import { CameraRig } from './core/camera';
import { paintingToTexture } from './core/canvas';
import { clamp01, Rng } from './core/math';
import { GlowPipeline } from './core/post';
import { QUALITY_PROFILES, type QualityProfile } from './core/quality';
import { ResourceBag } from './core/resources';
import { MACHINE_SEAT, seatColors, type SeatColors } from './core/seats';
import { Effects } from './fx/effects';
import { ArenaView } from './world/arena';
import { Festival } from './world/festival';
import { StageLighting } from './world/lighting';
import { paintSoftDot } from './world/painters';
import { SkyView } from './world/sky';
import type { KitEnv, ThemeKit } from './world/themeKit';
import { createThemeKit } from './world/themes';

/** Longest step of visual time taken in one frame: a stalled tab must not fast-forward the effects. */
const MAX_FRAME_SECONDS = 0.1;
/** How far the lights go down when a round ends in a draw. */
const DRAW_MOOD = 0.62;
/** Height the camera aims at when it closes in on the winner. */
const FOCUS_HEIGHT = 0.55;
/** Strength left to the screen shake when the player prefers reduced motion. */
const CALM_SHAKE = 0.35;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export const WEBGL_UNAVAILABLE =
  'Impossibile avviare la grafica 3D: WebGL 2 non è disponibile. Aggiorna il browser o attiva l’accelerazione hardware, poi ricarica la pagina.';
/** Shown over the stage while the browser has taken the GPU context away. */
export const GRAPHICS_LOST_TITLE = 'Grafica 3D interrotta';
export const GRAPHICS_LOST_TEXT =
  'La scheda video ha reimpostato la grafica. Attendi qualche istante: se l’immagine non torna, ricarica la pagina.';

/** The notice over the stage while the GPU context is lost (inline styles: it must not depend on the page CSS). */
function createLostNotice(): HTMLElement {
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.dataset.mcGraphicsLost = '';
  Object.assign(notice.style, {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.6em',
    padding: '2em',
    background: 'rgba(13, 11, 30, 0.88)',
    color: '#fff6e0',
    font: "600 20px/1.4 'Fredoka', system-ui, sans-serif",
    textAlign: 'center',
    pointerEvents: 'none',
    zIndex: '1',
  } satisfies Partial<CSSStyleDeclaration>);
  const title = document.createElement('strong');
  title.textContent = GRAPHICS_LOST_TITLE;
  title.style.fontSize = '1.5em';
  const text = document.createElement('span');
  text.textContent = GRAPHICS_LOST_TEXT;
  text.style.maxWidth = '32em';
  notice.append(title, text);
  return notice;
}

/** Counters of the live GPU resources and of the latest frame (for the sandbox and for leak checks). */
export interface RenderStats {
  geometries: number;
  textures: number;
  programs: number;
  drawCalls: number;
  triangles: number;
}

/** See StageRenderer.probe(). Cells are grid indices (cy * cols + cx); positions are world units. */
export interface StageProbe {
  /** Objects in the scene graph, and how many of them are visible. */
  objects: number;
  visible: number;
  flames: number[];
  arena: ReturnType<ArenaView['probe']> | null;
  players: ReturnType<PlayersView['probe']>;
  /** Per player: is its name tag shown, and is its seat glyph alone shown above its head? */
  tags: ReturnType<NameTags['probe']>;
  charges: ReturnType<ChargesView['probe']>;
  pickups: ReturnType<PickupsView['probe']>;
  enemies: ReturnType<EnemiesView['probe']>;
  acid: ReturnType<AcidPuddles['probe']>;
  ghosts: ReturnType<GhostsView['probe']>;
  souls: ReturnType<SoulsView['probe']>;
  slimes: ReturnType<SlimesView['probe']>;
  goo: ReturnType<GooPuddles['probe']>;
  mummies: ReturnType<MummiesView['probe']>;
  spikes: ReturnType<SpikeFloors['probe']>;
  aliens: ReturnType<AliensView['probe']>;
  portals: ReturnType<PortalFloors['probe']>;
  robots: ReturnType<RobotsView['probe']>;
  missiles: ReturnType<MissilesView['probe']>;
  mines: ReturnType<MinesView['probe']>;
  pulcinellas: ReturnType<PulcinellasView['probe']>;
  /** Hats knocked off Pulcinellas, still flying or lying on the floor. */
  hats: number;
  snowmen: ReturnType<SnowmenView['probe']>;
  snowballs: ReturnType<SnowballsView['probe']>;
  ice: ReturnType<IceFloors['probe']>;
  moles: ReturnType<MolesView['probe']>;
  holes: ReturnType<HoleFloors['probe']>;
  vampires: ReturnType<VampiresView['probe']>;
  /** The enemy generator of a map of the adventure (null elsewhere). */
  generator: ReturnType<GeneratorView['probe']>;
  traps: ReturnType<TrapsView['probe']>;
  frame: ReturnType<CameraRig['frameOf']>;
  /** Reduced motion in effect, and the current screen shake (trauma units). */
  motion: { calm: boolean; shake: number };
}

const NO_EVENTS: readonly GameEvent[] = [];
const ALWAYS_FLOOR = (): boolean => true;
const _focus = new Vector3();

export class StageRenderer implements GameRenderer {
  readonly canvas: HTMLCanvasElement;

  private readonly container: HTMLElement;
  private readonly gl: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly rig = new CameraRig();
  private readonly bag = new ResourceBag();
  private readonly kitEnv: KitEnv;
  private readonly softDot: Texture;
  private readonly lighting: StageLighting;
  private readonly sky: SkyView;
  private readonly effects: Effects;
  private readonly players: PlayersView;
  private readonly charges: ChargesView;
  private readonly pickups: PickupsView;
  private readonly enemies: EnemiesView;
  private readonly acid: AcidPuddles;
  private readonly ghosts: GhostsView;
  private readonly souls: SoulsView;
  private readonly slimes: SlimesView;
  private readonly goo: GooPuddles;
  private readonly mummies: MummiesView;
  private readonly spikes: SpikeFloors;
  private readonly aliens: AliensView;
  private readonly portals: PortalFloors;
  private readonly robots: RobotsView;
  private readonly missiles: MissilesView;
  private readonly mines: MinesView;
  private readonly pulcinellas: PulcinellasView;
  private readonly snowmen: SnowmenView;
  private readonly snowballs: SnowballsView;
  private readonly ice: IceFloors;
  private readonly moles: MolesView;
  private readonly holes: HoleFloors;
  private readonly vampires: VampiresView;
  private readonly generator: GeneratorView;
  private readonly traps: TrapsView;
  private readonly flames: FlameField;
  private readonly tags: NameTags;
  private readonly rng = new Rng(1);
  private readonly kits = new Map<ThemeId, ThemeKit>();
  private readonly haze = new Color();
  private readonly resizeObserver: ResizeObserver;
  /** The browser's "reduce motion" preference (the game settings only carry the shake switch). */
  private readonly motionQuery: MediaQueryList | null;
  private calm = false;

  private profile: QualityProfile;
  private arena: ArenaView | null = null;
  private festival: Festival | null = null;
  private glow: GlowPipeline | null = null;
  private roundBag = new ResourceBag();
  private seats: SeatColors[] = [];
  private winner: number | null = null;
  private width = 0;
  private height = 0;
  private pixelRatio = 0;
  private devicePixelRatio = 0;
  private time = 0;
  private alpha = 0;
  private contextLost = false;
  private lostNotice: HTMLElement | null = null;
  private disposed = false;

  constructor(container: HTMLElement, options: RendererOptions) {
    this.container = container;
    this.profile = QUALITY_PROFILES[options.quality ?? 'medium'];

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    const context = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!context) throw new Error(WEBGL_UNAVAILABLE);
    try {
      this.gl = new WebGLRenderer({ canvas, context, antialias: true });
    } catch (cause) {
      throw new Error(WEBGL_UNAVAILABLE, { cause });
    }
    this.canvas = canvas;
    this.gl.toneMapping = NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.setClearColor(0x0d0b1e, 1);
    // A frame can take several passes: its statistics are reset by hand, once per frame.
    this.gl.info.autoReset = false;

    const anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    this.kitEnv = { anisotropy, bag: this.bag };
    this.softDot = this.bag.add(paintingToTexture(paintSoftDot(64, 0.45)));
    this.lighting = new StageLighting(this.scene);
    this.sky = new SkyView(this.scene);
    this.effects = new Effects(this.scene, this.rng, this.softDot);
    this.players = new PlayersView(this.scene, this.effects, this.rng);
    this.charges = new ChargesView(this.scene, this.effects, this.rng);
    this.pickups = new PickupsView(this.scene, this.effects, this.rng, anisotropy);
    this.enemies = new EnemiesView(this.scene, this.effects, this.rng);
    this.acid = new AcidPuddles(this.scene, this.effects, this.rng);
    this.ghosts = new GhostsView(this.scene, this.effects, this.rng);
    this.souls = new SoulsView(this.scene, this.effects, this.rng);
    this.slimes = new SlimesView(this.scene, this.effects, this.rng);
    this.goo = new GooPuddles(this.scene, this.effects, this.rng);
    this.mummies = new MummiesView(this.scene, this.effects, this.rng);
    this.spikes = new SpikeFloors(this.scene, this.effects);
    this.aliens = new AliensView(this.scene, this.effects, this.rng);
    this.portals = new PortalFloors(this.scene, this.effects);
    this.robots = new RobotsView(this.scene, this.effects, this.rng);
    this.missiles = new MissilesView(this.scene, this.effects);
    this.mines = new MinesView(this.scene, this.effects, this.rng);
    this.pulcinellas = new PulcinellasView(this.scene, this.effects, this.rng);
    this.snowmen = new SnowmenView(this.scene, this.effects, this.rng);
    this.snowballs = new SnowballsView(this.scene, this.effects);
    this.ice = new IceFloors(this.scene, this.effects, this.rng);
    this.moles = new MolesView(this.scene, this.effects, this.rng);
    this.holes = new HoleFloors(this.scene, this.effects);
    this.vampires = new VampiresView(this.scene, this.effects, this.rng);
    this.generator = new GeneratorView(this.scene, this.effects, this.rng);
    this.traps = new TrapsView(this.scene, this.effects, this.rng);
    this.flames = new FlameField(this.scene, this.effects, this.rng);
    this.tags = new NameTags(this.scene);

    this.rig.setShakeEnabled(options.screenShake ?? true);
    this.motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION) : null;
    this.motionQuery?.addEventListener('change', this.onMotionChange);
    this.applyMotion();
    this.applyQuality();

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    container.appendChild(canvas);
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(container);
    this.resize();
  }

  // ───────────────────────────── settings ─────────────────────────────

  setQuality(quality: GraphicsQuality): void {
    if (this.disposed || quality === this.profile.level) return;
    this.profile = QUALITY_PROFILES[quality];
    this.applyQuality();
    this.resize();
    // Shadows and glow change the shaders: get the new ones ready before they are needed.
    this.warmUp();
  }

  setScreenShake(enabled: boolean): void {
    this.rig.setShakeEnabled(enabled);
  }

  setViewInsets(insets: ViewInsets): void {
    this.rig.setInsets(insets);
  }

  setCameraMode(mode: CameraMode): void {
    this.rig.setMode(mode);
  }

  private readonly onMotionChange = (): void => {
    if (!this.disposed) this.applyMotion();
  };

  /**
   * Reduced motion (a browser preference): the shake keeps only a hint of
   * itself, the big flashes are toned down and the sudden-death warning heats
   * up without blinking.
   */
  private applyMotion(): void {
    this.calm = this.motionQuery?.matches ?? false;
    this.rig.setShakeScale(this.calm ? CALM_SHAKE : 1);
    this.effects.setCalm(this.calm);
    this.generator.calm = this.calm;
    this.traps.calm = this.calm;
    this.mines.calm = this.calm;
    this.ghosts.calm = this.calm;
    this.pulcinellas.calm = this.calm;
    this.snowmen.calm = this.calm;
    this.moles.calm = this.calm;
    this.players.calm = this.calm;
    this.vampires.calm = this.calm;
    if (this.arena) this.arena.calm = this.calm;
  }

  private applyQuality(): void {
    const { profile } = this;
    this.lighting.setShadows(profile);
    this.effects.setQuality(profile);
    this.players.setShadows(profile.shadows);
    this.charges.setShadows(profile.shadows);
    this.pickups.setShadows(profile.shadows);
    this.enemies.setShadows(profile.shadows);
    this.ghosts.setShadows(profile.shadows);
    this.slimes.setShadows(profile.shadows);
    this.mummies.setShadows(profile.shadows);
    this.spikes.setShadows(profile.shadows);
    this.aliens.setShadows(profile.shadows);
    this.robots.setShadows(profile.shadows);
    this.missiles.setShadows(profile.shadows);
    this.mines.setShadows(profile.shadows);
    this.pulcinellas.setShadows(profile.shadows);
    this.snowmen.setShadows(profile.shadows);
    this.snowballs.setShadows(profile.shadows);
    this.moles.setShadows(profile.shadows);
    this.vampires.setShadows(profile.shadows);
    this.generator.setShadows(profile.shadows);
    this.traps.setShadows(profile.shadows);
    const wantGlow = profile.bloom && GlowPipeline.supported(this.gl);
    if (wantGlow && !this.glow) {
      this.glow = new GlowPipeline(this.gl);
      if (this.width > 0 && this.height > 0) this.glow.setSize(this.canvas.width, this.canvas.height);
    } else if (!wantGlow && this.glow) {
      this.glow.dispose();
      this.glow = null;
    }
  }

  // ───────────────────────────── rounds ─────────────────────────────

  startRound(state: GameState, info: RoundRenderInfo): void {
    if (this.disposed) return;
    this.clearRound();
    this.rng.reseed(state.seed);
    const kit = this.kitOf(info.arena.theme);
    this.seats = state.players.map((p) => seatColors(info.players[p.index]?.slot ?? p.slot));
    this.winner = null;

    const arena = new ArenaView(kit, state, this.effects, this.rng, this.roundBag);
    arena.calm = this.calm;
    for (const object of kit.buildSurroundings(arena.layout, this.rng, this.roundBag)) arena.group.add(object);
    this.festival = new Festival(arena.layout, kit.spec, this.rng, this.roundBag, this.softDot);
    arena.group.add(this.festival.group);
    this.arena = arena;
    this.scene.add(arena.group);
    this.effects.debris.hasFloorAt = (x, z) => arena.hasFloorAt(x, z);

    this.sky.setTheme(kit.spec, arena.layout);
    this.lighting.setTheme(kit.spec.light);
    this.lighting.setMood(1, true);
    this.lighting.fit(arena.layout, arena.propHeight);
    this.rig.setArena({ halfX: arena.layout.halfX, halfZ: arena.layout.halfZ, height: arena.propHeight });
    this.rig.calm();

    this.players.startRound(state, this.seats, this.haze.setHex(kit.spec.sky.nadir));
    this.charges.reset(state.cols, state.rows);
    this.pickups.reset(state.cols, state.rows);
    this.acid.reset(state.cols, state.rows);
    this.goo.reset(state.cols, state.rows);
    this.spikes.reset(state.cols, state.rows);
    this.portals.reset(state.cols, state.rows);
    this.ice.reset(state.cols, state.rows);
    this.holes.reset(state.cols, state.rows);
    this.flames.reset(state.cols, state.rows);
    this.charges.sync(state, NO_EVENTS, this.seats, arena);
    this.pickups.sync(state, NO_EVENTS, this.seats, arena);
    this.enemies.startRound(state);
    this.ghosts.startRound(state);
    this.souls.startRound(state);
    this.slimes.startRound(state);
    this.mummies.startRound(state);
    this.aliens.startRound(state);
    this.robots.startRound(state);
    this.missiles.startRound(state);
    this.mines.startRound(state);
    this.pulcinellas.startRound(state);
    this.snowmen.startRound(state);
    this.snowballs.startRound(state);
    this.moles.startRound(state);
    this.vampires.startRound(state);
    this.generator.startRound(state, arena);
    this.traps.startRound(state, arena);
    this.acid.sync(state);
    this.goo.sync(state, NO_EVENTS, null, true);
    this.spikes.sync(state, NO_EVENTS, null, true);
    this.portals.sync(state, NO_EVENTS, null, true);
    this.ice.sync(state, NO_EVENTS, null, true);
    this.holes.sync(state, NO_EVENTS, null, true);
    this.flames.sync(state, this.colorOf, this.liftOf, true);
    this.tags.startRound(state, info, this.seats);
    this.alpha = 0;
    this.warmUp();
  }

  /**
   * Hands every shader the round can need to the driver now, while the round is
   * being set up: flames, sparks, smoke, debris, pickups, the shield bubble, the
   * acid and goo puddles, a soul, the spikes, the portals, the ice, the holes, the bat and the mist of the vampires on
   * stage, the generator (cracks and rubble
   * too) and the traps of the adventure (strikes and hazard frames too), a spare
   * charge and a spare robot's mine (they join the scene only when laid). Compiled at first use
   * instead, they froze the frame of the first charge and of the first blast of
   * a session (up to a fifth of a second on an integrated GPU).
   */
  private warmUp(): void {
    if (this.contextLost || this.disposed || !this.arena) return;
    const spare = this.charges.prepare(this.seats);
    if (spare) this.scene.add(spare);
    const spareMine = this.mines.prepare();
    this.scene.add(spareMine);
    const hideAcid = this.acid.prepare();
    const hideGoo = this.goo.prepare();
    const hideSoul = this.souls.prepare();
    const hideSpikes = this.spikes.prepare();
    const hidePortals = this.portals.prepare();
    const hideIce = this.ice.prepare();
    const hideHoles = this.holes.prepare();
    const hideVampires = this.vampires.prepare();
    const hideGenerator = this.generator.prepare();
    const hideTraps = this.traps.prepare();
    try {
      this.gl.compile(this.scene, this.rig.camera);
      this.glow?.compile(this.scene, this.rig.camera);
    } finally {
      if (spare) this.scene.remove(spare);
      this.scene.remove(spareMine);
      hideAcid();
      hideGoo();
      hideSoul();
      hideSpikes();
      hidePortals();
      hideIce();
      hideHoles();
      hideVampires();
      hideGenerator();
      hideTraps();
    }
  }

  syncTick(state: GameState, events: readonly GameEvent[]): void {
    const arena = this.arena;
    if (this.disposed || !arena || state.cols !== arena.cols || state.rows !== arena.rows) return;
    arena.sync(state);
    this.players.sync(state, events, arena);
    this.charges.sync(state, events, this.seats, arena);
    this.pickups.sync(state, events, this.seats, arena);
    this.enemies.sync(state, events, arena);
    this.ghosts.sync(state, events, arena);
    this.souls.sync(state, events, arena);
    this.slimes.sync(state, events, arena);
    this.mummies.sync(state, events, arena);
    this.aliens.sync(state, events, arena);
    this.robots.sync(state, events, arena);
    this.missiles.sync(state);
    this.mines.sync(state, arena);
    this.pulcinellas.sync(state, events, arena);
    this.snowmen.sync(state, events, arena);
    this.snowballs.sync(state, events, arena);
    this.moles.sync(state, events, arena);
    this.vampires.sync(state, events, arena);
    this.generator.sync(state, events, arena);
    this.traps.sync(state, events, arena);
    this.acid.sync(state);
    this.goo.sync(state, events, arena);
    this.spikes.sync(state, events, arena);
    this.portals.sync(state, events, arena);
    this.ice.sync(state, events, arena);
    this.holes.sync(state, events, arena);
    this.flames.sync(state, this.colorOf, this.liftOf, false);
    this.tags.sync(state);
    for (const event of events) this.playEvent(event, arena);
  }

  celebrate(winner: number | null): void {
    if (this.disposed || !this.arena) return;
    if (winner !== null && this.players.celebrate(winner) && this.players.positionOf(winner, this.alpha, _focus)) {
      this.winner = winner;
      this.rig.celebrate(_focus.x, FOCUS_HEIGHT, _focus.z);
      return;
    }
    // A draw: the view stays wide and the lights go down a little.
    this.winner = null;
    this.lighting.setMood(DRAW_MOOD);
  }

  celebrateTeam(players: readonly number[]): void {
    if (this.disposed || !this.arena) return;
    // The whole team dances; the view stays wide on the map they cleared and the lights stay up.
    this.winner = null;
    for (const index of players) this.players.celebrate(index);
  }

  stats(): RenderStats {
    const { memory, render, programs } = this.gl.info;
    return {
      geometries: memory.geometries,
      textures: memory.textures,
      programs: programs?.length ?? 0,
      drawCalls: render.calls,
      triangles: render.triangles,
    };
  }

  /**
   * What the stage shows right now, read back from the scene objects: used by
   * the sandbox flows to compare the picture with the state. Not used by the game.
   */
  probe(): StageProbe {
    let objects = 0;
    let visible = 0;
    this.scene.traverse(() => {
      objects += 1;
    });
    this.scene.traverseVisible(() => {
      visible += 1;
    });
    return {
      objects,
      visible,
      flames: this.flames.probe(),
      arena: this.arena?.probe() ?? null,
      players: this.players.probe(),
      tags: this.tags.probe(),
      charges: this.charges.probe(),
      pickups: this.pickups.probe(),
      enemies: this.enemies.probe(),
      acid: this.acid.probe(),
      ghosts: this.ghosts.probe(),
      souls: this.souls.probe(),
      slimes: this.slimes.probe(),
      goo: this.goo.probe(),
      mummies: this.mummies.probe(),
      spikes: this.spikes.probe(),
      aliens: this.aliens.probe(),
      portals: this.portals.probe(),
      robots: this.robots.probe(),
      missiles: this.missiles.probe(),
      mines: this.mines.probe(),
      pulcinellas: this.pulcinellas.probe(),
      hats: this.pulcinellas.flyingHats(),
      snowmen: this.snowmen.probe(),
      snowballs: this.snowballs.probe(),
      ice: this.ice.probe(),
      moles: this.moles.probe(),
      holes: this.holes.probe(),
      vampires: this.vampires.probe(),
      generator: this.generator.probe(),
      traps: this.traps.probe(),
      frame: this.rig.frameOf(),
      motion: { calm: this.calm, shake: this.rig.shakeLevel },
    };
  }

  private clearRound(): void {
    this.effects.clear();
    this.effects.debris.hasFloorAt = ALWAYS_FLOOR;
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.dispose();
      this.arena = null;
      this.festival = null;
    }
    this.roundBag.dispose();
    this.roundBag = new ResourceBag();
  }

  private kitOf(theme: ThemeId): ThemeKit {
    let kit = this.kits.get(theme);
    if (!kit) {
      kit = createThemeKit(theme, this.kitEnv);
      this.kits.set(theme, kit);
    }
    return kit;
  }

  private readonly colorOf = (player: number): Color =>
    player === NO_OWNER ? MACHINE_SEAT.color : (this.seats[player] ?? seatColors(0)).color;

  private readonly liftOf = (cell: number): number => this.arena?.flameLift(cell) ?? 0;

  /** Turns one sim event into its one-shot effect. Everything that lasts is drawn from the state instead. */
  private playEvent(event: GameEvent, arena: ArenaView): void {
    switch (event.type) {
      case 'explosion': {
        const color = this.colorOf(event.owner);
        this.effects.blastCenter(arena.cellX(event.cx), arena.cellZ(event.cy), color, event.cells.length);
        for (const cell of event.cells) this.effects.blastCell(arena.cellX(cell.cx), arena.cellZ(cell.cy), color);
        break;
      }
      case 'puddleCleared':
        // Spikes, portals and souls have their own (in mummies.ts, aliens.ts and ghosts.ts).
        if (event.kind === 'acid' || event.kind === 'goo') {
          this.effects.puddleBurst(arena.cellX(event.cx), arena.cellZ(event.cy), event.kind === 'goo');
        }
        break;
      case 'acidSpread':
        for (const cell of event.cells) {
          this.effects.acidSpill(
            arena.cellX(event.cx),
            arena.cellZ(event.cy),
            arena.cellX(cell.cx),
            arena.cellZ(cell.cy),
          );
        }
        break;
      case 'ringWarning':
        this.effects.shake(0.16);
        break;
      case 'ringCollapsed':
        this.effects.shake(0.5);
        break;
      default:
        break;
    }
  }

  // ───────────────────────────── frames ─────────────────────────────

  render(alpha: number, dt: number): void {
    if (this.disposed) return;
    if (window.devicePixelRatio !== this.devicePixelRatio) this.resize();
    const step = Math.min(Math.max(dt, 0), MAX_FRAME_SECONDS);
    this.alpha = clamp01(alpha);
    this.time += step;
    this.advance(step);
    this.draw();
  }

  private advance(dt: number): void {
    const { arena, effects, alpha, time } = this;
    effects.blobs.begin();
    if (arena) {
      arena.update(dt, alpha, time);
      this.players.update(alpha, dt, time, arena);
      this.charges.update(alpha, dt, time, arena);
      this.pickups.update(alpha, time, arena);
      this.enemies.update(alpha, dt, time, arena);
      this.acid.update(alpha, dt, time);
      this.ghosts.update(alpha, dt, time, arena);
      this.souls.update(dt, time);
      this.slimes.update(alpha, dt, time, arena);
      this.goo.update(alpha, dt, time);
      this.mummies.update(alpha, dt, time, arena);
      this.spikes.update(dt);
      this.aliens.update(alpha, dt, time, arena);
      this.portals.update(dt, time);
      this.robots.update(alpha, dt, time, arena);
      this.missiles.update(alpha, dt, time);
      this.mines.update(dt, time, arena);
      this.pulcinellas.update(alpha, dt, time, arena);
      this.snowmen.update(alpha, dt, time, arena);
      this.snowballs.update(alpha, dt, time);
      this.ice.update(dt);
      this.moles.update(alpha, dt, time, arena);
      this.holes.update(dt);
      this.vampires.update(alpha, dt, time, arena);
      this.generator.update(dt);
      this.traps.update(dt, arena);
      this.flames.update(dt, this.colorOf);
      this.tags.update(alpha, dt, this.players, this.pickups);
      this.festival?.update(time);
      if (this.winner !== null && this.players.positionOf(this.winner, alpha, _focus)) {
        this.rig.moveFocus(_focus.x, FOCUS_HEIGHT, _focus.z);
      }
    }
    effects.blobs.end();
    effects.update(dt, time);
    this.lighting.update(dt);
    this.rig.addShake(effects.consumeShake());
    this.rig.update(dt);
    this.sky.update(this.rig.camera, time);
  }

  private draw(): void {
    if (this.contextLost || this.width === 0 || this.height === 0) return;
    this.gl.info.reset();
    this.gl.setRenderTarget(null);
    this.gl.render(this.scene, this.rig.camera);
    this.glow?.render(this.scene, this.rig.camera);
  }

  // ───────────────────────────── canvas ─────────────────────────────

  private readonly onResize = (): void => {
    if (this.disposed || !this.resize()) return;
    // Resizing clears the drawing buffer: redraw at once so that the canvas never flashes empty.
    this.advance(0);
    this.draw();
  };

  /** Matches the drawing buffer to the container and the quality level. Returns true when it changed. */
  private resize(): boolean {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.devicePixelRatio = window.devicePixelRatio;
    const pixelRatio = Math.min(Math.max(this.devicePixelRatio, 1), this.profile.maxPixelRatio);
    if (width === this.width && height === this.height && pixelRatio === this.pixelRatio) return false;
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    if (width === 0 || height === 0) return false;
    this.gl.setPixelRatio(pixelRatio);
    this.gl.setSize(width, height, false);
    this.glow?.setSize(this.canvas.width, this.canvas.height);
    this.rig.setViewport(width, height);
    return true;
  }

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    if (!this.disposed && !this.lostNotice) {
      this.lostNotice = createLostNotice();
      this.container.appendChild(this.lostNotice);
    }
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.lostNotice?.remove();
    this.lostNotice = null;
    if (this.disposed) return;
    this.advance(0);
    this.draw();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.lostNotice?.remove();
    this.lostNotice = null;
    this.clearRound();
    this.glow?.dispose();
    this.glow = null;
    this.tags.dispose();
    this.flames.dispose();
    this.pickups.dispose();
    this.enemies.dispose();
    this.ghosts.dispose();
    this.souls.dispose();
    this.slimes.dispose();
    this.goo.dispose();
    this.mummies.dispose();
    this.spikes.dispose();
    this.aliens.dispose();
    this.portals.dispose();
    this.robots.dispose();
    this.missiles.dispose();
    this.mines.dispose();
    this.pulcinellas.dispose();
    this.snowmen.dispose();
    this.snowballs.dispose();
    this.ice.dispose();
    this.moles.dispose();
    this.holes.dispose();
    this.vampires.dispose();
    this.generator.dispose();
    this.traps.dispose();
    this.acid.dispose();
    this.charges.dispose();
    this.players.dispose();
    this.effects.dispose();
    this.sky.dispose();
    this.lighting.dispose();
    this.bag.dispose();
    this.kits.clear();
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.canvas.remove();
  }
}
