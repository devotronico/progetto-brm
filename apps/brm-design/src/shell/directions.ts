/** What the shell says about each direction, in the order of the previews. */

export type DirectionId = 'attuale' | 'manifesto' | 'luminarie' | 'arena';
export type PageId = 'home' | 'giocatori' | 'avventura';

export interface Direction {
  readonly id: DirectionId;
  readonly name: string;
  readonly idea: string;
  readonly motion: string;
  readonly type: string;
  readonly colors: readonly (readonly [name: string, hex: string])[];
}

export const DIRECTIONS: readonly Direction[] = [
  {
    id: 'attuale',
    name: 'Attuale',
    idea: 'La landing page com’era prima del nuovo design: la festa di notte del gioco, fogli di carta e ghirlande.',
    motion: 'La miccia lunga del logo brucia, poi partono i fuochi d’artificio.',
    type: 'Titan One e Fredoka',
    colors: [
      ['Notte', '#141b3a'],
      ['Crema', '#fff4dc'],
      ['Brace', '#ff7a2f'],
      ['Scintilla', '#ffd23f'],
    ],
  },
  {
    id: 'manifesto',
    name: 'Manifesto',
    idea: 'I manifesti delle sagre di paese: carta fluorescente, stampa a iride, caratteri enormi che riempiono la riga. Ogni sezione è un manifesto incollato sul muro.',
    motion:
      'CORTA parte lunga e la miccia la accorcia, lettera dopo lettera. I manifesti si srotolano, le foto vanno a registro in quattro colori.',
    type: 'Archivo, dalla larghezza minima alla massima, e Molle',
    colors: [
      ['Giallo fluo', '#ffe800'],
      ['Rosa fluo', '#ff6aa8'],
      ['Verde fluo', '#84f08c'],
      ['Blu di stampa', '#1a1580'],
      ['Rosso di stampa', '#d4002a'],
      ['Muro', '#bcc6d3'],
    ],
  },
  {
    id: 'luminarie',
    name: 'Luminarie',
    idea: 'Le architetture di luce delle feste patronali: archi di legno bianco e migliaia di lampadine. Tutto è simmetrico, in asse, come una facciata.',
    motion:
      'L’accensione: le lampadine si accendono dalla base alla cima, poi il nome. Scorrendo si passa sotto l’arco; ogni cornice si accende quando la raggiungi.',
    type: 'Berkshire Swash e Alegreya Sans, con lettere di lampadine disegnate per la pagina',
    colors: [
      ['Cielo', '#1b0d5e'],
      ['Crepuscolo', '#5b1fb0'],
      ['Legno', '#f3ecff'],
      ['Ambra', '#ffc93c'],
      ['Rosso', '#ff4b3a'],
      ['Verde', '#2fe07f'],
      ['Azzurro', '#4c9bff'],
    ],
  },
  {
    id: 'arena',
    name: 'Arena',
    idea: 'La direzione scelta, applicata a brm-web. La pagina è il campo di gioco visto dall’alto, di giorno: il titolo è fatto di casse, le sezioni sono i terreni del paese, separati dai muri.',
    motion:
      'Rosso posa un mortaretto sotto il titolo e lo scoppio corre lungo righe e colonne: clicca una casella e fallo anche tu. Le casse davanti ai titoli saltano quando arrivi.',
    type: 'Rubik',
    colors: [
      ['Pietra', '#cfc6ee'],
      ['Prato', '#b7dd86'],
      ['Mare', '#9cd2ec'],
      ['Coppi', '#f3b48c'],
      ['Cassa', '#ff8a2a'],
      ['Inchiostro', '#241a4a'],
    ],
  },
];

export const PAGES: readonly { readonly id: PageId; readonly name: string; readonly file: string }[] = [
  { id: 'home', name: 'Home', file: '' },
  { id: 'giocatori', name: 'Giocatori', file: 'giocatori.html' },
  { id: 'avventura', name: 'Avventura', file: 'avventura.html' },
];
