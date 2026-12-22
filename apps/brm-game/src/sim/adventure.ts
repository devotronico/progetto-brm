/**
 * The adventure: ten worlds of three maps each, played in order by up to four
 * players on the same side. Every world has its enemy, its theme, its trap and
 * its music (the music track is named after the theme); every map is 21 × 17
 * cells and has an enemy generator (see ADVENTURE in types.ts).
 *
 * The maps are written with the characters of `ArenaDef.layout` plus these:
 *   'G'  the enemy generator (on floor)
 *   'e'  an enemy of the world, at the start
 *   'T'  a cell trap of the world (hands, chandelier, sand, beam), on floor
 *   '^' '>' 'v' '<'  a line trap of the world (rocket, fire, avalanche, cart, lance, laser)
 *        on a wall, striking towards the arrow
 * and turned into plain ArenaDefs here. Plain data and pure functions: the relay
 * imports this file (for the number of maps), so no enums or namespaces.
 * tests/sim/adventure.test.ts checks every map.
 */
import { LINE_TRAPS, type EnemyKind, type TrapKind } from '../config';
import { DIR, type ArenaDef, type Dir, type PlacedEnemy, type PlacedTrap, type ThemeId } from './types';

export const MAPS_PER_WORLD = 3;

/** One world of the adventure. */
export interface AdventureWorld {
  /** The theme of its maps, which also names its music. */
  readonly theme: ThemeId;
  /** Display name (Italian). */
  readonly name: string;
  /** One line about it (Italian). */
  readonly blurb: string;
  readonly enemy: EnemyKind;
  readonly trap: TrapKind;
  /** Its three maps, in order. */
  readonly maps: readonly ArenaDef[];
}

/** Where a stage of the adventure is: world and map (both from 0), and the map itself. */
export interface AdventureStage {
  readonly world: number;
  readonly map: number;
  readonly arena: ArenaDef;
}

interface MapSource {
  readonly name: string;
  readonly hp: number;
  readonly crateDensity: number;
  readonly rows: readonly string[];
}

interface WorldSource {
  readonly theme: ThemeId;
  readonly name: string;
  readonly blurb: string;
  readonly enemy: EnemyKind;
  readonly trap: TrapKind;
  readonly maps: readonly MapSource[];
}

const ARROWS: Readonly<Record<string, Dir>> = { '^': DIR.Up, '>': DIR.Right, v: DIR.Down, '<': DIR.Left };

/** Turns a map written with the adventure's characters into an ArenaDef. */
function buildMap(world: WorldSource, worldIndex: number, mapIndex: number, source: MapSource): ArenaDef {
  const id = `avventura-${worldIndex + 1}-${mapIndex + 1}`;
  const enemies: PlacedEnemy[] = [];
  const traps: PlacedTrap[] = [];
  let generator: { cx: number; cy: number } | null = null;
  const line = LINE_TRAPS.includes(world.trap);
  const layout = source.rows.map((row, cy) =>
    [...row]
      .map((char, cx) => {
        if (char === 'G') {
          if (generator !== null) throw new Error(`${id}: two generators`);
          generator = { cx, cy };
          return '-';
        }
        if (char === 'e') {
          enemies.push({ cx, cy, kind: world.enemy });
          return '-';
        }
        if (char === 'T') {
          if (line) throw new Error(`${id}: a cell trap in a world of line traps`);
          traps.push({ cx, cy, kind: world.trap });
          return '-';
        }
        const dir = ARROWS[char];
        if (dir !== undefined) {
          if (!line) throw new Error(`${id}: a line trap in a world of cell traps`);
          traps.push({ cx, cy, kind: world.trap, dir });
          return '#';
        }
        return char;
      })
      .join(''),
  );
  const at = generator as { cx: number; cy: number } | null;
  if (at === null) throw new Error(`${id}: no generator`);
  return {
    id,
    name: source.name,
    blurb: world.blurb,
    theme: world.theme,
    cols: layout[0]?.length ?? 0,
    rows: layout.length,
    crateDensity: source.crateDensity,
    layout,
    enemies,
    generator: { cx: at.cx, cy: at.cy, kind: world.enemy, hp: source.hp },
    traps,
  };
}

const WORLD_SOURCES: readonly WorldSource[] = [
  {
    theme: 'cimitero',
    name: 'Il Cimitero',
    blurb: 'Lapidi storte, nebbia e zombie: dalle tombe spuntano mani.',
    enemy: 'zombie',
    trap: 'hands',
    maps: [
      {
        name: 'Il cancello arrugginito',
        hp: 3,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.#.#.#-G-#.#.#.#.#',
          '#.e.......-.......e.#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...T.....e.....T...#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...................#',
          '#.#.#.#T#.#.#T#.#.#.#',
          '#...................#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#....T.........T....#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il viale delle lapidi',
        hp: 3,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.......e...e.......#',
          '#.###.###-G-###.###.#',
          '#.........-.........#',
          '#.###.###.#.###.###.#',
          '#..T..e.......e..T..#',
          '#.###.###.#.###.###.#',
          '#...................#',
          '#.#.###.#.#.#.###.#.#',
          '#.........T.........#',
          '#.###.###.#.###.###.#',
          '#...T...........T...#',
          '#.###.###.#.###.###.#',
          '#.....---------.....#',
          '#.###.#-#-#-#-#.###.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La cripta',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.........e.........#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...e.#########.e...#',
          '#.#.#.#-.---.-#.#.#.#',
          '#.....--e-G-e--.....#',
          '#.#.#.#-.---.-#.#.#.#',
          '#.....####-####.....#',
          '#.#.#.#.#...#.#.#.#.#',
          '#..T.............T..#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.......T...T.......#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'villa',
    name: 'La Villa Stregata',
    blurb: 'Specchi, ritratti e fantasmi che svaniscono: occhio ai lampadari.',
    enemy: 'ghost',
    trap: 'chandelier',
    maps: [
      {
        name: 'Il salone da ballo',
        hp: 3,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.###.#-G-#.###.#.#',
          '#.e.......-.......e.#',
          '#.#.#...........#.#.#',
          '#.....T.......T.....#',
          '#.#.#...#...#...#.#.#',
          '#.........e.........#',
          '#.#.#...#...#...#.#.#',
          '#.....T.......T.....#',
          '#.#.#...........#.#.#',
          '#.........T.........#',
          '#.#.###.#.#.#.###.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La biblioteca',
        hp: 3,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.####.#.-G-.#.####.#',
          '#.....e...-...e.....#',
          '#.####.#.....#.####.#',
          '#...T.....e.....T...#',
          '#.####.###.###.####.#',
          '#...................#',
          '#.####.#..T..#.####.#',
          '#...................#',
          '#.####.###.###.####.#',
          '#...T...........T...#',
          '#.####.#.#.#.#.####.#',
          '#.....---------.....#',
          '#.###.#-#-#-#-#.###.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La sala degli specchi',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#....e....-....e....#',
          '#.#.#.##.-G-.##.#.#.#',
          '#.........-.........#',
          '#.##.#.##.#.##.#.##.#',
          '#....T.........T....#',
          '#.#.##.#.#.#.#.##.#.#',
          '#.#....#.e.e.#....#.#',
          '#.#.##.#..T..#.##.#.#',
          '#...................#',
          '#.##.#.##.#.##.#.##.#',
          '#..T....T...T....T..#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'napoli',
    name: 'Napoli a Capodanno',
    blurb: 'Vicoli in festa, botti a mezzanotte e Pulcinella: occhio ai razzi.',
    enemy: 'pulcinella',
    trap: 'rocket',
    maps: [
      {
        name: 'Il vicolo dei presepi',
        hp: 3,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.###.###-G-###.###.#',
          '>------...-...------<',
          '#.###.###.#.###.###.#',
          '#....e.........e....#',
          '#.###.###.#.###.###.#',
          '#.........e.........#',
          '#.###.###.#.###.###.#',
          '#...................#',
          '#.###.###.#.###.###.#',
          '>------.......------<',
          '#.###.###.#.###.###.#',
          '#.....---------.....#',
          '#.###.#-#-#-#-#.###.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il lungomare',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.##.##.#-G-#.##.##.#',
          '#.##.##...-...##.##.#',
          '#....e.........e....#',
          '#.#.#.#.##-##.#.#.#.#',
          '>------.......------<',
          '#.#.#.#.##.##.#.#.#.#',
          '#.........e.........#',
          '#.##.##.#####.##.##.#',
          '#.##.##.......##.##.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La piazza a mezzanotte',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.#.#.#-G-#.#.#.#.#',
          '#.e.......-.......e.#',
          '#.#.##v##.-.##v##.#.#',
          '#.#...-...e...-...#.#',
          '#...#.-.#...#.-.#...#',
          '#.#...-.......-...#.#',
          '#.#.#.-.#.e.#.-.#.#.#',
          '#.#...-.......-...#.#',
          '#.#.##^##.#.##^##.#.#',
          '#...................#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'fiaba',
    name: 'Il Regno Incantato',
    blurb: 'Un castello da sogno, slime che rimbalzano e draghi di pietra.',
    enemy: 'slime',
    trap: 'fire',
    maps: [
      {
        name: 'Il ponte levatoio',
        hp: 4,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.#.#.#-G-#.#.#.#.#',
          '>------.e...e.------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...................#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.........e.........#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...................#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il bosco dei sogni',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.##..##.-G-.##..##.#',
          '#.##..##..-..##..##.#',
          '#.....e.......e.....#',
          '#..>------.------<..#',
          '#.##..##.....##..##.#',
          '#.##..##..e..##..##.#',
          '#...................#',
          '#.##..##.....##..##.#',
          '#.##..##.....##..##.#',
          '#.....>-------<.....#',
          '#.##..##.....##..##.#',
          '#.##..---------..##.#',
          '#.....---------.....#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La torre della strega',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '>-----.e.....e.-----<',
          '#.#.#.####-####.#.#.#',
          '#.....#-.....-#.....#',
          '#.#.#.#.e.-.e.#.#.#.#',
          '>------.--G--.------<',
          '#.#.#.#.......#.#.#.#',
          '#.....#-.....-#.....#',
          '#.#.#.####-####.#.#.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'montagna',
    name: 'La Montagna Innevata',
    blurb: 'Baite, abeti e pupazzi di neve che gelano: occhio alle valanghe.',
    enemy: 'snowman',
    trap: 'avalanche',
    maps: [
      {
        name: 'Il rifugio',
        hp: 4,
        crateDensity: 0.55,
        rows: [
          '####v###########v####',
          '#...-.....-.....-...#',
          '#.#.-.#.#-G-#.#.-.#.#',
          '#...-...e.-.e...-...#',
          '#.#.-.#.##.##.#.-.#.#',
          '#...-...........-...#',
          '#.#.-.#########.-.#.#',
          '#.....#...e...#.....#',
          '#.#.#....###....#.#.#',
          '#.....#.......#.....#',
          '#.#.#.####.####.#.#.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il lago ghiacciato',
        hp: 4,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.#.#.#-G-#.#.#.#.#',
          '#....e....-....e....#',
          '#.#.#.##.---.##.#.#.#',
          '>------.-----.------<',
          '#.#.#..-------..#.#.#',
          '#.....----#----.....#',
          '#.#.#.---e-e---.#.#.#',
          '#.....----#----.....#',
          '#.#.#..-------..#.#.#',
          '>------.-----.------<',
          '#.#.#.##.---.##.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La vetta',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '######v#######v######',
          '#.....-.......-.....#',
          '#.#.#.-.##-##.-.#.#.#',
          '#.....-.#---#.-.....#',
          '#.#.#.-.#-G-#.-.#.#.#',
          '#.e...-...-...-...e.#',
          '#.#.##-##.#.##-##.#.#',
          '#....e....-....e....#',
          '#.#.#.#.##.##.#.#.#.#',
          '>------...e...------<',
          '#.#.#.#.##.##.#.#.#.#',
          '>------.......------<',
          '#.###.#.#.#.#.#.###.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'miniera',
    name: 'La Miniera',
    blurb: 'Gallerie, cristalli e talpe che spuntano da sotto: occhio ai carrelli.',
    enemy: 'mole',
    trap: 'cart',
    maps: [
      {
        name: 'La galleria',
        hp: 4,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.#.#.#-G-#.#.#.#.#',
          '#.....e...-...e.....#',
          '#.#.###.#.#.#.###.#.#',
          '>------.......------<',
          '#.#.#.#.##.##.#.#.#.#',
          '#.........e.........#',
          '#.###.#.#.#.#.#.###.#',
          '#...................#',
          '#.#.#.#.##.##.#.#.#.#',
          '>------.......------<',
          '#.#.###.#.#.#.###.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il pozzo',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '####v###########v####',
          '#...-.....-.....-...#',
          '#.#.-.#.#-G-#.#.-.#.#',
          '#...-.....-.....-...#',
          '#.#.-.##.#.#.##.-.#.#',
          '#...-..e.....e..-...#',
          '#.#.-.#.#####.#.-.#.#',
          '#.......#####.......#',
          '#.#.#.e.#####.e.#.#.#',
          '#.......#####.......#',
          '#.#.#.#.#####.#.#.#.#',
          '>------.......------<',
          '#.#.#.##.#.#.##.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il filone d’oro',
        hp: 5,
        crateDensity: 0.65,
        rows: [
          '###v#############v###',
          '#..-...e.....e...-..#',
          '#.#-#.#.##.##.#.#-#.#',
          '#..-....#...#....-..#',
          '#.#-#.#.#.-.#.#.#-#.#',
          '#..-....#-G-#....-..#',
          '#.#-#.#.#.-.#.#.#-#.#',
          '#.....e...-...e.....#',
          '#.#.#.##.#.#.##.#.#.#',
          '>------...e...------<',
          '#.#.#.##.#.#.##.#.#.#',
          '#...................#',
          '#.###.#.#.#.#.#.###.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'deserto',
    name: 'Il Deserto dei Faraoni',
    blurb: 'Piramidi, catacombe e mummie: attenti alle sabbie mobili.',
    enemy: 'mummy',
    trap: 'sand',
    maps: [
      {
        name: 'Le dune',
        hp: 4,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#...................#',
          '#..##....-G-....##..#',
          '#..##..e..-..e..##..#',
          '#...................#',
          '#.T.....#...#.....T.#',
          '#.......#.e.#.......#',
          '#...##.........##...#',
          '#...##...T.T...##...#',
          '#...................#',
          '#.##.....###.....##.#',
          '#.##..T.......T..##.#',
          '#...................#',
          '#.....---------.....#',
          '#..#..---------..#..#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il tempio',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.......-.-.-.......#',
          '#.e.....#-G-#.....e.#',
          '#.......##-##.......#',
          '#....T....-....T....#',
          '#.#.#..#.....#..#.#.#',
          '#.....e...T...e.....#',
          '#.#.#..#.....#..#.#.#',
          '#...................#',
          '#.#.#..#.....#..#.#.#',
          '#....T.........T....#',
          '#.#.#..#.....#..#.#.#',
          '#...................#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Le catacombe',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.....#...-...#.....#',
          '#.###.#.#-G-#.#.###.#',
          '#.#.e.....-.....e.#.#',
          '#.#.#####.#.#####.#.#',
          '#...#..T.....T..#...#',
          '###.#.###.#.###.#.###',
          '#.....#...e...#.....#',
          '#.###.#.#####.#.###.#',
          '#.T.......T.......T.#',
          '#.#####.#.#.#.#####.#',
          '#.e...#.......#...e.#',
          '#.###.#.#.#.#.#.###.#',
          '#.....---------.....#',
          '#.###.#-#-#-#-#.###.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'astronave',
    name: 'Il Pianeta Alieno',
    blurb: 'Crateri, astronavi e alieni: occhio ai raggi traenti.',
    enemy: 'alien',
    trap: 'beam',
    maps: [
      {
        name: 'Il cratere',
        hp: 5,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#####.....-.....#####',
          '###.......-.......###',
          '##..e...#-G-#...e..##',
          '##.T......-......T.##',
          '#..#..#.......#..#..#',
          '#.......#.e.#.......#',
          '#..T.............T..#',
          '#..#..#..#.#..#..#..#',
          '#.......T...T.......#',
          '#..#..#.......#..#..#',
          '##.................##',
          '##.#.#.#.#.#.#.#.#.##',
          '###...---------...###',
          '####.#.-#-#-#-.#.####',
          '#####..3-1-2-4..#####',
          '#####################',
        ],
      },
      {
        name: 'La stiva',
        hp: 5,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.....#...-...#.....#',
          '#..e..#..-G-..#..e..#',
          '#.....#...-...#.....#',
          '###-###.......###-###',
          '#.....T.......T.....#',
          '#.###.###.-.###.###.#',
          '#.#...#.......#...#.#',
          '#.#.T.#.......#.T.#.#',
          '#.#...###-.-###...#.#',
          '#.....e.........e...#',
          '#.###.###.T.###.###.#',
          '#...................#',
          '#.....---------.....#',
          '#.###.#-#-#-#-#.###.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il ponte di comando',
        hp: 6,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.##.##.#-G-#.##.##.#',
          '#.##.##...-...##.##.#',
          '#....e....T....e....#',
          '#.#.#.###...###.#.#.#',
          '#.T...#.......#...T.#',
          '#.#.#.#..e.e..#.#.#.#',
          '#.....##.....##.....#',
          '#.#.#....T.T....#.#.#',
          '#.......##.##.......#',
          '#.##.T.........T.##.#',
          '#.##.#.#.#.#.#.#.##.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'castello',
    name: 'Il Castello del Vampiro',
    blurb: 'Luna rossa, vetrate e vampiri: occhio alle lance delle armature.',
    enemy: 'vampire',
    trap: 'lance',
    maps: [
      {
        name: 'Il cortile del castello',
        hp: 5,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#.###.#-G-#.###.#.#',
          '>------.e.-.e.------<',
          '#.#.###.##.##.###.#.#',
          '#...................#',
          '#.#.#.###...###.#.#.#',
          '#.....#.......#.....#',
          '#.#.#.#...e...#.#.#.#',
          '#.....#.......#.....#',
          '#.#.#.###...###.#.#.#',
          '>------.......------<',
          '#.#.###.##.##.###.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'La sala delle armature',
        hp: 6,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.##v##.#-G-#.##v##.#',
          '#...-.....-.....-...#',
          '#.#.-.#.e...e.#.-.#.#',
          '#...-...........-...#',
          '#.###.#.#.#.#.#.###.#',
          '>------.......------<',
          '#.###.#.#.#.#.#.###.#',
          '#.........e.........#',
          '#.###.#.##.##.#.###.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il sepolcro del Conte',
        hp: 6,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.........e.........#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '>-----.e.....e.-----<',
          '#.#.#.###v-v###.#.#.#',
          '#.....#..-.-..#.....#',
          '#.#.#.#.e-G-e.#.#.#.#',
          '#.....-..---..-.....#',
          '#.#.#.#..-.-..#.#.#.#',
          '#.....###---###.....#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '>------.......------<',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
  {
    theme: 'laboratorio',
    name: 'Il Laboratorio',
    blurb: 'Fabbriche, server e robot: le barriere laser non perdonano.',
    enemy: 'robot',
    trap: 'laser',
    maps: [
      {
        name: 'La catena di montaggio',
        hp: 5,
        crateDensity: 0.55,
        rows: [
          '#####################',
          '#.........-.........#',
          '#.#####.#-G-#.#####.#',
          '>------.e.-.e.------<',
          '#.#####.#####.#####.#',
          '#...................#',
          '#.#####.#####.#####.#',
          '>------...e...------<',
          '#.#####.#####.#####.#',
          '#...................#',
          '#.#####.#####.#####.#',
          '>------.......------<',
          '#.#####.#####.#####.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il deposito',
        hp: 6,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#...................#',
          '#.##.##.#-G-#.##.##.#',
          '#.##.##.#.-.#.##.##.#',
          '#....e.........e....#',
          '#.##.##>-----.##.##.#',
          '#.##.##.......##.##.#',
          '#.......e...e.......#',
          '#.##.##.......##.##.#',
          '#.##.##.-----<##.##.#',
          '>------.......------<',
          '#.##.##.......##.##.#',
          '#.##.##.#.#.#.##.##.#',
          '#.....---------.....#',
          '#.##.##-#-#-#-##.##.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
      {
        name: 'Il nucleo dell’IA',
        hp: 7,
        crateDensity: 0.6,
        rows: [
          '#####################',
          '#.........e.........#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#...e.....v.....e...#',
          '#.#.#.####-####.#.#.#',
          '#.....#-.....-#.....#',
          '#.#.#.#.e...e.#.#.#.#',
          '>------.--G--.------<',
          '#.#.#.#.......#.#.#.#',
          '#.....#-.....-#.....#',
          '#.#.#.####-####.#.#.#',
          '#.........^.........#',
          '#.#.#.#.#.#.#.#.#.#.#',
          '#.....---------.....#',
          '#.#.#.#-#-#-#-#.#.#.#',
          '#......3-1-2-4......#',
          '#####################',
        ],
      },
    ],
  },
];

export const ADVENTURE_WORLDS: readonly AdventureWorld[] = WORLD_SOURCES.map((world, w) => ({
  theme: world.theme,
  name: world.name,
  blurb: world.blurb,
  enemy: world.enemy,
  trap: world.trap,
  maps: world.maps.map((map, m) => buildMap(world, w, m, map)),
}));

export const WORLD_COUNT = ADVENTURE_WORLDS.length;
/** The maps of the whole adventure, one after the other. */
export const ADVENTURE_STAGES = WORLD_COUNT * MAPS_PER_WORLD;

/** Is `stage` a stage of the adventure (an integer from 0 to ADVENTURE_STAGES - 1)? */
export const isAdventureStage = (stage: unknown): stage is number =>
  typeof stage === 'number' && Number.isInteger(stage) && stage >= 0 && stage < ADVENTURE_STAGES;

/** The first stage of a world. */
export const worldStart = (world: number): number => world * MAPS_PER_WORLD;

/** World, map and arena of a stage of the adventure (0 to ADVENTURE_STAGES - 1). */
export function adventureStage(stage: number): AdventureStage {
  if (!isAdventureStage(stage)) throw new Error(`No stage ${stage} in the adventure`);
  const world = Math.floor(stage / MAPS_PER_WORLD);
  const map = stage % MAPS_PER_WORLD;
  return { world, map, arena: ADVENTURE_WORLDS[world]!.maps[map]! };
}

/** The arena of a map of the adventure by its id ("avventura-<world>-<map>"), or null. */
export function findAdventureArena(id: string): ArenaDef | null {
  for (const world of ADVENTURE_WORLDS) {
    const arena = world.maps.find((map) => map.id === id);
    if (arena) return arena;
  }
  return null;
}
