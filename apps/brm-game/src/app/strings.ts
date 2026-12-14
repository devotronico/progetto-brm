/**
 * Every piece of text the player can read (Italian). Nothing else in the app
 * contains user-facing copy, so wording and tone are edited in one place.
 */
import type { PickupKind } from '../config';
import type { BotDifficulty, GraphicsQuality } from '../contracts';

export const T = {
  gameName: 'Miccia Corta',
  logo: { top: 'MICCIA', bottom: 'CORTA' },

  title: {
    tagline: "La sagra dei botti: l'ultimo automa in piedi vince!",
    prompt: 'Premi un tasto per iniziare',
    players: 'Da 2 a 4 giocatori sullo stesso schermo, con tastiera o controller',
  },

  menu: {
    play: 'Gioca',
    howto: 'Come si gioca',
    settings: 'Impostazioni',
    hint: 'Direzioni per scegliere · tasto azione per confermare',
  },

  common: {
    back: 'Indietro',
    yes: 'Sì',
    no: 'No',
    on: 'Attivo',
    off: 'Spento',
    previous: 'Precedente',
    next: 'Successivo',
  },

  lobby: {
    title: 'Chi gioca?',
    seatFree: 'Posto libero',
    seatFreeHint: 'Premi il tuo tasto azione per entrare',
    seatCpu: 'CPU',
    seatCpuHint: 'Automa del paese',
    seatLeave: 'Lascia il posto',
    move: 'Muovi',
    action: 'Mortaretto',
    rows: {
      cpu: 'Avversari CPU',
      difficulty: 'Difficoltà CPU',
      arena: 'Arena',
      rounds: 'Round da vincere',
      time: 'Tempo del round',
    },
    noTimeLimit: 'Senza limite',
    start: 'INIZIA!',
    blockers: {
      noHuman: 'Serve almeno un giocatore: premi il tuo tasto azione per entrare.',
      tooFew: 'Servono almeno due partecipanti: aggiungi una CPU o fai entrare un amico.',
    },
    ready: 'Tutto pronto: scegli INIZIA! oppure premi P / Start.',
    joinTitle: 'Per entrare',
    navHint: 'Direzioni: sposta il cursore · Esc o Select: indietro',
    navHintSeat: 'Direzioni: sposta il cursore · Tasto azione: libera il posto · Esc o Select: indietro',
    arenaSize: (cols: number, rows: number): string => `${cols} × ${rows} caselle`,
  },

  difficulty: {
    easy: 'Facile',
    normal: 'Normale',
    hard: 'Difficile',
  } satisfies Record<BotDifficulty, string>,

  tags: {
    human: (seat: number): string => `G${seat + 1}`,
    cpu: 'CPU',
  },

  hud: {
    knockedOut: 'KO',
    finale: 'FINALE!',
    noLimit: 'Senza limite di tempo',
    charges: 'Mortaretti',
    range: 'Gittata',
    speed: 'Velocità',
    roundsWon: (won: number, target: number): string => `${won} su ${target} round`,
  },

  round: {
    label: (round: number): string => `Round ${round}`,
    go: 'VIA!',
    suddenDeath: 'FINALE!',
    suddenDeathDetail: "L'arena crolla!",
    wonBy: (name: string): string => `Round a ${name}!`,
    draw: 'Pareggio!',
    drawDetail: 'Nessun punto: si rifà.',
    scoreDetail: (target: number): string =>
      target === 1 ? 'Vince chi conquista un round' : `Vince chi arriva a ${target} round`,
    next: 'Avanti',
  },

  matchEnd: {
    wonBy: (name: string): string => `${name} vince la partita!`,
    subtitle: 'Il re della sagra',
    rounds: 'Round vinti',
    knockouts: 'KO inflitti',
    rematch: 'Rivincita',
    lobby: "Sala d'attesa",
    menu: 'Menu',
  },

  pause: {
    title: 'Pausa',
    resume: 'Riprendi',
    settings: 'Impostazioni',
    quit: 'Abbandona la partita',
    quitTitle: 'Abbandonare la partita?',
    quitDetail: 'Il punteggio di questa partita andrà perso.',
    quitNo: 'No, si continua',
    quitYes: 'Sì, abbandona',
    padLost: (tag: string, colour: string): string =>
      `Controller di ${tag} (${colour}) scollegato: ricollegalo per continuare.`,
  },

  howto: {
    title: 'Come si gioca',
    rulesTitle: 'Le regole',
    rules: [
      'Piazza un mortaretto e mettiti al riparo: lo scoppio corre lungo righe e colonne.',
      'Fai saltare le casse: molte nascondono un potenziamento.',
      "Chi viene preso da uno scoppio è fuori: l'ultimo automa in piedi vince il round.",
      'Conquista la partita vincendo per primo i round stabiliti.',
    ],
    suddenDeathTitle: 'Finale',
    suddenDeath:
      "Allo scadere del tempo l'anello esterno dell'arena lampeggia e poi crolla, un giro alla volta: corri verso il centro!",
    controlsTitle: 'I comandi',
    controlsDevice: 'Dispositivo',
    controlsMove: 'Muovi',
    controlsAction: 'Mortaretto',
    controlsPause: 'Pausa: Esc, P oppure Start',
    controlsPads: 'Controller non rilevato? Premi un suo pulsante.',
    pickupsTitle: 'I potenziamenti',
  },

  devices: {
    /** A controller nobody has plugged in yet, where the controls are explained. */
    anyPad: 'Controller',
    padConnected: (label: string): string => `${label} collegato`,
    padDisconnected: (label: string): string => `${label} scollegato`,
  },

  pickups: {
    bomb: { name: 'Mortaretto in più', effect: 'Un mortaretto in più da piazzare.' },
    range: { name: 'Polvere extra', effect: 'Lo scoppio arriva più lontano.' },
    speed: { name: 'Molla carica', effect: 'Ti muovi più in fretta.' },
    kick: { name: 'Calcione', effect: 'Cammina contro un mortaretto per farlo scivolare via.' },
    pierce: { name: 'Punta di ferro', effect: 'Lo scoppio attraversa le casse.' },
    shield: { name: 'Scudo di latta', effect: 'Assorbe uno scoppio.' },
  } satisfies Record<PickupKind, { name: string; effect: string }>,

  settings: {
    title: 'Impostazioni',
    master: 'Volume generale',
    music: 'Musica',
    sfx: 'Effetti',
    quality: 'Qualità grafica',
    screenShake: 'Scuotimento schermo',
    fullscreen: 'Schermo intero',
    fullscreenDenied: 'Il browser non ha concesso lo schermo intero: prova con F11.',
    hint: 'Sinistra / destra per cambiare · le modifiche valgono subito',
  },

  quality: {
    low: 'Bassa',
    medium: 'Media',
    high: 'Alta',
  } satisfies Record<GraphicsQuality, string>,

  error: {
    title: 'La festa non parte',
    renderer: 'Non è stato possibile avviare la grafica 3D.',
    runtime: 'Il gioco si è fermato per un errore imprevisto.',
    advice: {
      renderer: 'Controlla che WebGL sia attivo nel browser, poi ricarica la pagina.',
      runtime: 'Ricarica la pagina per ricominciare: le impostazioni restano salvate.',
    },
    reload: 'Ricarica',
  },
} as const;

/** "2:00", "1:30"; 0 seconds means that the round has no time limit. */
export function roundTimeLabel(seconds: number): string {
  if (seconds <= 0) return T.lobby.noTimeLimit;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}
