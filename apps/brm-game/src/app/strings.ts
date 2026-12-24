/**
 * Every piece of text the player can read (Italian). Nothing else in the app
 * contains user-facing copy, so wording and tone are edited in one place.
 */
import type { EnemyKind, PickupKind, TrapKind } from '../config';
import type { BotDifficulty, GameMode, GraphicsQuality, MicProblem } from '../contracts';
import type { Refusal } from '../net/protocol';
import { MAPS_PER_WORLD, WORLD_COUNT } from '../sim/adventure';
import type { MapProblem } from '../sim/customMaps';
import type { LootMode, SpawnMode, ThemeId } from '../sim/types';

export const T = {
  gameName: 'Miccia Corta',
  logo: { top: 'MICCIA', bottom: 'CORTA' },

  title: {
    tagline: "La sagra dei botti: l'ultimo automa in piedi vince!",
    prompt: 'Premi un tasto per iniziare',
    players: 'Da 1 a 4 giocatori, sullo stesso schermo o in rete, con tastiera o controller',
  },

  menu: {
    play: 'Gioca',
    adventure: 'Avventura',
    online: 'Gioca online',
    maps: 'Editor di mappe',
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
    seatAwaitingPad: 'Premi il tasto azione del tuo controller',
    controlsPrevious: 'Comandi precedenti',
    controlsNext: 'Comandi successivi',
    move: 'Muovi',
    action: 'Mortaretto',
    rows: {
      mode: 'Modalità',
      world: 'Mondo di partenza',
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
      awaitingPad: "Un posto aspetta un controller: chi l'ha scelto prema il tasto azione del controller.",
      tooFew: 'Servono almeno due partecipanti: aggiungi una CPU o fai entrare un amico.',
    },
    ready: 'Tutto pronto: scegli INIZIA! oppure premi P / Start.',
    joinTitle: 'Per entrare',
    navHint: 'Direzioni: sposta il cursore · Esc o Select: indietro',
    navHintSeat:
      'Direzioni: sposta il cursore · Giù: cambia i comandi · Tasto azione: libera il posto · Esc o Select: indietro',
    navHintControls: 'Sinistra / destra: cambia i comandi · Su / giù: sposta il cursore · Esc o Select: indietro',
    arenaSize: (cols: number, rows: number): string => `${cols} × ${rows} caselle`,
    worldValue: (world: number, name: string): string => `${world + 1} · ${name}`,
    worldFacts: (enemy: string, trap: string): string => `${MAPS_PER_WORLD} mappe · ${enemy} · ${trap}`,
    worldLocked: (count: number): string =>
      count >= WORLD_COUNT ? 'Tutti i mondi sono sbloccati.' : 'Supera un mondo per sbloccare il successivo.',
    adventureNote: `Fino a 4 giocatori insieme, senza CPU: ${WORLD_COUNT} mondi da ${MAPS_PER_WORLD} mappe, da superare uno dopo l’altro.`,
  },

  modes: {
    battle: 'Battaglia',
    adventure: 'Avventura',
  } satisfies Record<GameMode, string>,

  adventure: {
    stage: (world: number, map: number): string => `Mondo ${world + 1} · Mappa ${map + 1}`,
    stageShort: (world: number, map: number): string => `${world + 1}-${map + 1}`,
    enemies: 'Nemici in campo',
    generator: 'Generatore di nemici',
    generatorHp: (hp: number, max: number): string => `Generatore: ${hp} colpi su ${max}`,
    generatorDown: 'Generatore distrutto',
    /** On the card of a knocked-out player who can still come back to life. */
    key: 'Raccogliete la sua chiave per farlo tornare in vita',
    cleared: 'Mappa superata!',
    worldCleared: (name: string): string => `${name}: superato!`,
    failed: 'Tutti KO!',
    clearedDetail: (world: number, map: number, name: string): string =>
      `Prossima: mondo ${world + 1}, mappa ${map + 1} - ${name}`,
    failedDetail: (tries: number): string => `La mappa ricomincia da capo: tentativo n. ${tries}.`,
    defeated: (count: number): string => (count === 1 ? '1 nemico sconfitto' : `${count} nemici sconfitti`),
    completeTitle: 'Avventura completata!',
    completeSubtitle: 'Dieci mondi liberati',
    statsEnemies: 'Nemici sconfitti',
    statsStrikes: 'Colpi al generatore',
    restart: 'Ricomincia',
    playerLeft: (tag: string, colour: string): string =>
      `${tag} (${colour}) ha lasciato la partita: dalla prossima mappa è fuori.`,
    quitDetail: 'Uscirai dalla stanza: gli altri continuano senza di te.',
    traps: {
      hands: 'Mani dalla tomba',
      chandelier: 'Lampadario pericolante',
      rocket: 'Razzo di Capodanno',
      fire: 'Drago di pietra',
      avalanche: 'Valanga',
      cart: 'Carrello su binari',
      sand: 'Sabbie mobili',
      beam: 'Raggio traente',
      lance: 'Lancia dell’armatura',
      laser: 'Barriera laser',
    } satisfies Record<TrapKind, string>,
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
    room: 'Stanza',
    menu: 'Menu',
    hostChooses: 'Rivincita o stanza: decide chi ha creato la stanza.',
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

  online: {
    title: 'Gioca online',
    intro:
      'Ognuno dal suo computer, fino a 4 giocatori: crea una stanza e manda il codice agli amici, oppure entra nella loro.',
    create: 'Crea una stanza',
    or: 'oppure',
    codeLabel: 'Codice della stanza',
    codePlaceholder: 'ABCD',
    join: 'Entra',
    connecting: 'Collegamento…',
    hint: 'Direzioni per scegliere · scrivi il codice e premi Invio · Esc: indietro',
    badCode: 'Il codice è di 4 lettere, per esempio KPQR.',
    refused: {
      version: 'Il server ha un’altra versione del gioco: ricarica la pagina.',
      noRoom: 'Nessuna stanza con questo codice: controllalo e riprova.',
      full: 'La stanza è piena: ci stanno al massimo 4 computer.',
      playing: 'In questa stanza si sta già giocando: riprova a fine partita.',
      busy: 'Il server è al completo: riprova tra poco.',
    } satisfies Record<Refusal, string>,
    unreachable: 'Il server delle partite online non risponde.',
    lost: 'Collegamento con la stanza perso.',
    desync: 'I computer non giocavano più la stessa partita: si torna alla stanza.',
    lostTrack: 'Questo computer ha perso il filo della partita: sei uscito dalla stanza.',
    left: 'Sei uscito dalla stanza.',
    playerLeft: (tag: string, colour: string): string =>
      `${tag} (${colour}) ha lasciato la partita: dal prossimo round gioca una CPU.`,
    newHost: 'Ora sei tu a creare la stanza: scegli le opzioni e dai il via.',
    pauseNote: 'Online la partita non si ferma: finché il menu è aperto il tuo automa resta fermo.',
    quitDetail: 'Uscirai dalla stanza: al tuo posto giocherà una CPU.',
    room: {
      title: 'Stanza',
      code: 'Codice',
      copy: 'Copia link',
      copied: 'Link della stanza copiato: mandalo a chi vuoi invitare.',
      copyFailed: 'Copia non riuscita: manda il codice della stanza.',
      computers: (count: number): string =>
        count === 1 ? '1 computer nella stanza' : `${count} computer nella stanza`,
      youChoose: 'Le opzioni le scegli tu',
      hostChooses: 'Le opzioni le sceglie chi ha creato la stanza',
      remote: 'In rete',
      ping: (ms: number): string => `${ms} ms`,
      waiting: 'Pronti: si aspetta il via di chi ha creato la stanza.',
      startHint: 'Tutto pronto: scegli INIZIA! oppure premi P / Start.',
      navHint: 'Direzioni: sposta il cursore · Esc o Select: esci dalla stanza',
      navHintSeat:
        'Direzioni: sposta il cursore · Giù: cambia i comandi · Tasto azione: libera il posto · Esc o Select: esci dalla stanza',
      navHintControls:
        'Sinistra / destra: cambia i comandi · Su / giù: sposta il cursore · Esc o Select: esci dalla stanza',
    },
  },

  maps: {
    title: 'Editor di mappe',
    intro:
      'Disegna le tue arene: misure, tema, casse, partenze, potenziamenti e nemici. Le mappe salvate si scelgono nella riga Arena, anche online.',
    create: 'Nuova mappa',
    empty: 'Nessuna mappa ancora: creane una!',
    full: (max: number): string => `Hai già ${max} mappe: eliminane una per crearne un’altra.`,
    unfinished: 'Da completare',
    defaultName: (n: number): string => `Mappa ${n}`,
    hint: 'Direzioni per scegliere · tasto azione per aprire · Esc: indietro',
    saved: 'Mappa salvata: la trovi nella riga Arena.',
    savedForNow: 'Mappa salvata solo per questa sessione: il browser non la conserva.',
    removed: 'Mappa eliminata.',
    /** What the arena card says of a custom map. */
    blurb: (spawns: SpawnMode, loot: LootMode, enemies = 0): string =>
      `Mappa personalizzata. ${spawns === 'auto' ? 'Partenze scelte dalla CPU a ogni round' : 'Partenze fisse'}, ${
        loot === 'placed' ? 'potenziamenti piazzati a mano' : 'potenziamenti nascosti a caso nelle casse'
      }${enemies === 1 ? ', un nemico in giro' : enemies > 1 ? `, ${enemies} nemici in giro` : ''}.`,
  },

  editor: {
    title: 'Editor di mappe',
    namePlaceholder: 'Nome della mappa',
    rows: {
      name: 'Nome',
      cols: 'Larghezza',
      rows: 'Altezza',
      theme: 'Tema',
      crates: 'Casse a caso',
      spawns: 'Partenze',
      loot: 'Potenziamenti',
      mirror: 'Specchio',
      tool: 'Strumento',
    },
    cells: (count: number): string => `${count} caselle`,
    percent: (share: number): string => `${Math.round(share * 100)}%`,
    themes: {
      piazza: 'Piazza',
      giardino: 'Giardino',
      molo: 'Molo',
      tetti: 'Tetti',
      cimitero: 'Cimitero',
      villa: 'Villa',
      napoli: 'Napoli',
      fiaba: 'Fiaba',
      montagna: 'Montagna',
      miniera: 'Miniera',
      deserto: 'Deserto',
      astronave: 'Astronave',
      castello: 'Castello',
      laboratorio: 'Laboratorio',
    } satisfies Record<ThemeId, string>,
    spawnModes: { manual: 'Le piazzi tu', auto: 'Sceglie la CPU' } satisfies Record<SpawnMode, string>,
    lootModes: { random: 'Sceglie la CPU', placed: 'Li piazzi tu' } satisfies Record<LootMode, string>,
    tools: {
      maybe: 'Cassa a caso',
      crate: 'Cassa fissa',
      floor: 'Pavimento libero',
      wall: 'Muro',
      spawn: (n: number): string => `Partenza ${n}`,
      erase: 'Gomma',
    },
    save: 'Salva',
    play: 'Gioca',
    remove: 'Elimina',
    autoSpawns: 'Partenze scelte dalla CPU a ogni round',
    randomLoot: 'Potenziamenti nascosti a caso nelle casse',
    pickupCount: (count: number, max: number): string => `Potenziamenti piazzati: ${count} di ${max}`,
    enemyCount: (count: number, max: number): string => `Nemici: ${count} di ${max}`,
    ready: 'Mappa pronta: salvala per giocarci.',
    unsaved: 'Modifiche da salvare.',
    saved: 'Salvata: la trovi nella riga Arena della sala d’attesa e della stanza online.',
    confirmExit: 'Modifiche non salvate: premi di nuovo Esc o Select per uscire senza salvare.',
    confirmRemove: 'Premi di nuovo Elimina per cancellare la mappa.',
    problems: {
      noName: 'Dai un nome alla mappa.',
      spawnMissing: 'Manca un punto di partenza: piazzali tutti e quattro.',
      spawnTrapped:
        'Da una partenza (lampeggia) non si scappa al primo mortaretto: liberale intorno un po’ di pavimento.',
      fewSpawnCells: 'Troppo poco pavimento libero: la CPU non trova quattro partenze sicure.',
      disconnected: 'Alcune caselle (lampeggiano) sono chiuse fra i muri: collegale al resto della mappa.',
      enemyNearSpawn: 'Un nemico (lampeggia) è troppo vicino a una partenza: allontanalo di almeno quattro passi.',
    } satisfies Record<MapProblem | 'noName', string>,
    hintGrid: 'Direzioni: muovi · Tasto azione: disegna · P o Start: strumento successivo · Esc o Select: opzioni',
    hintPanel: 'Su / giù: scegli · Sinistra / destra: cambia · Tasto azione: disegna · Esc o Select: esci',
    hintName: 'Scrivi il nome · Invio: avanti · Esc: esci',
    hintMouse: 'Col mouse: clic o trascina sulle caselle',
  },

  voice: {
    mic: 'Microfono',
    /** The browser is starting the microphone, or asking the player whether it may. */
    starting: 'Si accende…',
    key: 'V',
    keyHint: 'Accendi o spegni il microfono con V',
    turnOn: 'Accendi il microfono',
    turnOff: 'Spegni il microfono',
    on: 'Microfono attivo: ti sente tutta la stanza (meglio con le cuffie).',
    off: 'Microfono spento.',
    /** On the seat of another computer whose microphone is on. */
    heard: 'Microfono attivo',
    speaking: 'Sta parlando',
    problems: {
      denied: 'Il browser non ti dà il microfono: consentilo dall’icona accanto all’indirizzo.',
      missing: 'Nessun microfono collegato a questo computer.',
      insecure: 'Il microfono funziona solo su una pagina https (o su localhost).',
      unsupported: 'Questo browser non può usare il microfono.',
      lost: 'Il microfono si è scollegato.',
      failed: 'Il microfono non risponde: forse lo sta usando un altro programma.',
    } satisfies Record<MicProblem, string>,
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
    adventureTitle: 'Avventura',
    adventure: `Fino a 4 giocatori insieme in ${WORLD_COUNT} mondi da ${MAPS_PER_WORLD} mappe: distruggete il generatore e tutti i nemici, attenti alle trappole e ai vostri scoppi.`,
    /** After the picture of the key. */
    adventureKey:
      'Chi va KO lascia una chiave: raccoglietela e torna in vita, una volta per mappa. Se cadono tutti, si ricomincia.',
    suddenDeathTitle: 'Finale',
    suddenDeath:
      "Allo scadere del tempo l'anello esterno dell'arena lampeggia e poi crolla, un giro alla volta: corri verso il centro!",
    controlsTitle: 'I comandi',
    controlsDevice: 'Dispositivo',
    controlsMove: 'Muovi',
    controlsAction: 'Mortaretto',
    controlsPause: 'Pausa: Esc, P oppure Start',
    controlsPads: 'Controller non rilevato? Premi un suo pulsante; se non basta, riavvia il browser.',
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

  enemies: {
    zombie: {
      name: 'Zombie',
      effect: 'Ti insegue; il suo acido ti trasforma.',
    },
    ghost: {
      name: 'Fantasma',
      effect: 'Ti insegue, svanisce, lascia un’anima.',
    },
    pulcinella: {
      name: 'Pulcinella',
      effect: 'Ti segue, alza casse, lascia un botto.',
    },
    slime: {
      name: 'Slime',
      effect: 'Morde, si sdoppia, rinasce dalla melma.',
    },
    snowman: {
      name: 'Pupazzo di neve',
      effect: 'Lancia palle di neve, lascia ghiaccio.',
    },
    mole: {
      name: 'Talpa',
      effect: 'Scava e spunta da sotto, lascia una buca.',
    },
    mummy: {
      name: 'Mummia',
      effect: 'Ti insegue, si ripara, lascia spine.',
    },
    alien: {
      name: 'Alieno',
      effect: 'Spara laser, sparisce, lascia un portale.',
    },
    vampire: {
      name: 'Vampiro',
      effect: 'Ti insegue, si fa nebbia e pipistrello.',
    },
    robot: {
      name: 'Robot',
      effect: 'Spara missili, calcia, lascia una mina.',
    },
  } satisfies Record<EnemyKind, { name: string; effect: string }>,

  settings: {
    title: 'Impostazioni',
    master: 'Volume generale',
    music: 'Musica',
    sfx: 'Effetti',
    voices: 'Voci',
    quality: 'Qualità grafica',
    screenShake: 'Scuotimento schermo',
    fullscreen: 'Schermo intero',
    fullscreenDenied: 'Il browser non ha concesso lo schermo intero: prova con F11.',
    reset: 'Ripristina impostazioni',
    resetDone: 'Impostazioni predefinite ripristinate',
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
