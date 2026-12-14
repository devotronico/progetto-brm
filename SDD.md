# SDD — Software Design Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · [MRD](./MRD.md) (per chi) · [PRD](./PRD.md) (cosa) · **SDD** (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) (dettaglio dell'app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                               |
| -------------------- | -------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con l'app `brm-game` («Miccia Corta»)      |
| Oggetto              | Architettura, moduli, flussi e decisioni di design                   |
| Ultimo aggiornamento | 2026-12-14                                                           |
| Stato                | Prima stesura, ricavata dal repository dopo la migrazione a monorepo |

## 1. Scopo e perimetro

Questo documento spiega com'è progettato il sistema: la struttura del monorepo, l'architettura dell'app `brm-game`, il ruolo dei pacchetti condivisi, le decisioni prese e le loro conseguenze.

Versioni, parametri numerici, comandi ed elenchi di dettaglio stanno nel [TSD](./TSD.md). Le regole del gioco e ciò che il prodotto deve fare stanno nel [PRD](./PRD.md); schermate, palette e testi nel [PRD di `brm-game`](./apps/brm-game/PRD.md).

Convenzione sui percorsi: nel §4 i percorsi sono relativi a `apps/brm-game/`. Altrove sono relativi alla root del repository, tranne quelli che iniziano con `src/`, `tests/` o `dev/`, relativi anch'essi a `apps/brm-game/`. Dove serve, il percorso è scritto per intero.

## 2. Contesto del sistema

```mermaid
flowchart LR
  players(["2-4 giocatori<br/>davanti allo stesso schermo"]) -->|"tastiere, controller"| browser["Browser"]
  browser -->|"pagina, script, stili, font"| game["brm-game<br/>sito statico (dist/)"]
  browser -.->|"impostazioni"| ls[("localStorage")]
  browser -->|"WebGL 2"| gpu["Scheda video"]
  browser -->|"Web Audio"| speakers["Altoparlanti"]
  browser -->|"Gamepad API"| pads["Controller"]
  build["vite build"] -->|"genera"| game
```

| Elemento esterno | Relazione                                                                                                                            | Quando                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| Browser          | Scarica la pagina e i suoi file, esegue tutto il gioco                                                                               | A ogni partita                     |
| WebGL 2          | Disegna la scena 3D; senza WebGL 2 il gioco mostra un pannello di errore (§4.11)                                                     | Dall'avvio                         |
| Web Audio        | Sintetizza musica ed effetti; senza, il gioco resta muto (§4.11)                                                                     | Dal primo gesto dell'utente        |
| Gamepad API      | Fornisce i controller collegati; se una policy la nega, funzionano le sole tastiere (`apps/brm-game/src/input/environment.ts:49-57`) | A ogni frame                       |
| `localStorage`   | Conserva le impostazioni; se manca, il gioco funziona senza salvarle (§4.12)                                                         | A ogni modifica delle impostazioni |

Il sistema è solo client: non ha backend, database, API, account, rete multigiocatore né analytics. I font arrivano dai pacchetti `@fontsource` e finiscono nella build; non ci sono altri asset esterni: texture e suoni sono generati dal codice (§4.6, §4.8).

## 3. Struttura del monorepo

```txt
progetto-brm/
├── apps/
│   └── brm-game/             App Vite + TypeScript + three.js: il gioco «Miccia Corta»
│       ├── src/              Codice del gioco (§4.1)
│       ├── tests/            Test Vitest
│       ├── dev/              Sandbox e flow per l'harness di screenshot
│       ├── scripts/shot.mjs  Harness di screenshot con playwright-core
│       ├── index.html        Pagina unica
│       └── vite.config.ts    Configurazione di Vite e Vitest
├── packages/
│   ├── eslint-config/        @repo/eslint-config — configurazioni ESLint (./base, ./vite)
│   └── typescript-config/    @repo/typescript-config — preset per tsconfig (base.json, vite.json)
├── scripts/
│   └── clean.mjs             Riporta il repository allo stato di un clone
├── .husky/                   Hook git e loro installatore
├── .agents/skills/           Skill per agenti AI, copiate anche in .claude/skills/
├── .vscode/                  Impostazioni dell'editor e sessioni del terminale
├── AGENTS.md                 Regole per gli agenti AI: fonte unica (CLAUDE.md rimanda lì)
├── BRD.md  MRD.md  PRD.md  SDD.md  TSD.md
├── package.json              Script di root, tutti instradati su Turborepo tranne format, clean e hook
├── pnpm-workspace.yaml       Workspace e catalog delle versioni condivise
└── turbo.json                Grafo dei task
```

**Grafo delle dipendenze tra workspace.** L'unica app dipende dai due pacchetti interni, solo in sviluppo (`apps/brm-game/package.json`). I pacchetti non dipendono l'uno dall'altro. La root non dipende da nessun workspace.

```mermaid
flowchart LR
  game["brm-game"] -->|"devDependency, workspace:*"| eslint["@repo/eslint-config"]
  game -->|"devDependency, workspace:*"| ts["@repo/typescript-config"]
```

**Grafo dei task di Turborepo** (`turbo.json`). `build`, `lint` e `check-types` dipendono dallo stesso task nei workspace da cui il workspace dipende (`^`); oggi i due pacchetti non hanno script, quindi Turborepo esegue solo i task dell'app. `preview` dipende dalla `build` dello stesso workspace. `dev` e `preview` sono persistenti e non vanno in cache.

```mermaid
flowchart LR
  subgraph brm-game
    b["build<br/>tsc --noEmit && vite build"]
    p["preview<br/>vite preview"] --> b
    d["dev<br/>vite"]
    t["test<br/>vitest run"]
    l["lint<br/>eslint"]
    c["check-types<br/>tsc --noEmit"]
  end
  b -.->|"^build"| pk["pacchetti: nessuno script"]
  l -.->|"^lint"| pk
  c -.->|"^check-types"| pk
```

Gli script di root, le opzioni di cache e gli input dei task sono descritti nel [TSD](./TSD.md) §5 e §6.

## 4. Architettura dell'app `brm-game`

### 4.1 Struttura delle cartelle

```txt
apps/brm-game/src/
├── main.ts           Ingresso: font, CSS, composizione dei moduli
├── contracts.ts      Interfacce tra i moduli, colori dei posti, API di debug
├── config.ts         Parametri di gioco in secondi e in tick
├── sim/              Regole deterministiche: types, game, arenas, rng, bot, bot-forecast, bot-search
├── render/           Presentazione three.js
│   ├── core/         Camera, qualità, post-processing, risorse GPU, kit di modellazione, glifi
│   ├── world/        Arena, cielo, luci, festival, painter delle texture, temi (themes/)
│   ├── actors/       Automi, cariche, fiamme, power-up, etichette
│   └── fx/           Particelle, detriti, luci lampo, ombre blob
├── input/            Tastiere e gamepad: schemi, layout dei pad, modelli, etichette, ambiente
├── audio/            Web Audio: manager, musica, effetti, primitive di sintesi
└── app/              Shell: schermate, flusso del match, ciclo principale, impostazioni, errori
    ├── ui/           Una vista per schermata o pannello, più widget e focus
    └── styles/       CSS: base, screens, match
```

Le cartelle `render/`, `input/` e `audio/` non si importano a vicenda: dipendono solo da `contracts.ts`, da `config.ts` e dal modello dati `sim/types.ts`. `sim/` dipende solo da `config.ts` e `contracts.ts`. Solo `app/` importa le funzioni della simulazione e collega i moduli (§4.2). Questo si verifica dagli import dei file in `src/`; nessuna regola di lint lo impone.

### 4.2 Avvio e composizione dei moduli

`src/main.ts` importa font e CSS, cerca l'elemento `#app` e chiama `startApp(root, modules)`, passando le quattro factory dei moduli: `createRenderer`, `createInputManager`, `createAudioManager`, `createBot` (`src/main.ts:14-17`). Il tipo `AppModules` le elenca (`src/app/index.ts:23-28`).

```mermaid
flowchart TB
  main["main.ts"] -->|"factory"| start["startApp (app/index.ts)"]
  start --> app["app.ts: schermate, attract, impostazioni"]
  app --> flow["matchFlow.ts: round, pausa, risultati"]
  flow --> round["round.ts: stato, bot, input per tick"]
  round --> sim["sim/game.ts: stepGame"]
  flow --> r["GameRenderer"]
  flow --> a["AudioManager"]
  app --> i["InputManager"]
  round --> bots["BotController × CPU"]
```

Perché l'iniezione: l'app dipende solo dalle interfacce di `src/contracts.ts`, quindi ogni modulo si sostituisce con un'altra implementazione senza toccare la shell. Il repository lo usa in tre punti:

- la sandbox dell'app (`dev/app-sandbox.ts`) passa un renderer su canvas 2D e un audio che registra le chiamate;
- `startApp` sostituisce l'audio con una versione muta se la creazione fallisce (§4.11);
- i test della shell usano fake inline (`tests/app/`).

`startApp` crea anche il registro degli errori, legge `?debug=1` e costruisce i due livelli DOM `.mc-stage` (canvas) e `.mc-ui` (interfaccia) (`src/app/index.ts:77-83`). Restituisce un `AppHandle` con `dispose()`.

### 4.3 Contratti tra i moduli

`src/contracts.ts` è il punto in cui i moduli si incontrano. Il commento iniziale fissa la regola: ogni modulo è costruito solo contro queste interfacce, e `src/app` è l'unico posto che li collega (`src/contracts.ts:1-10`).

| Interfaccia     | Chi la implementa                                        | Chi la usa                  | Punti chiave                                                                                                                            |
| --------------- | -------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GameRenderer`  | `src/render` (`createRenderer`)                          | `app/`                      | `startRound` ricostruisce la scena; `syncTick(state, events)` dopo ogni passo; `render(alpha, dt)` a ogni frame; `celebrate`, `dispose` |
| `InputManager`  | `src/input` (`createInputManager`)                       | `app/`                      | `poll()` a ogni frame; `sample(device)` per tick; azioni di menu indipendenti dal dispositivo; `reset`, `rumble`                        |
| `AudioManager`  | `src/audio` (`createAudioManager`), `app/silentAudio.ts` | `app/`                      | `unlock()` da un gesto; `playMusic`, `play`, `handleGameEvents`, `setPaused`                                                            |
| `BotController` | `src/sim/bot.ts` (`createBot`)                           | `app/round.ts`              | `update(state)` restituisce un `PlayerInput`, una volta per tick, senza modificare lo stato                                             |
| `DebugApi`      | `app/`                                                   | `scripts/shot.mjs` e i flow | Esposta come `window.__mc` solo con `?debug=1`                                                                                          |

Tre regole del contratto reggono il resto del design:

- **Lo stato è la fonte di verità.** Il renderer riconcilia i propri oggetti con le liste dello stato (giocatori, cariche, fiamme, power-up, griglia) per id o per cella a ogni `syncTick`; gli eventi guidano solo gli effetti una tantum (`src/contracts.ts:79-82`).
- **Il tempo reale non entra nella simulazione.** Il renderer riceve `alpha` per interpolare tra due tick e `dt` reale per gli effetti; con il gioco in pausa `dt` vale 0 e gli effetti si fermano (`src/contracts.ts:94-99`).
- **Gli input sono campionati per tick.** La pressione della carica è agganciata e consegnata da una sola chiamata a `sample()`, anche se pressione e rilascio cadono tra due tick (`src/contracts.ts:142-148`).

I colori dei posti (`SLOT_LOOKS`) stanno nel contratto perché identificano un giocatore allo stesso modo in 3D, nell'HUD e nei menu (`src/contracts.ts:31`). I valori sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §3.1.

### 4.4 Simulazione

La simulazione (`src/sim/`) è TypeScript puro: niente DOM, niente three.js, niente timer, niente `Math.random()`. Lo stesso seme con gli stessi input produce sempre lo stesso round, e `GameState` è un dato serializzabile in JSON (`src/sim/types.ts:1-7`).

- **Passo.** `stepGame(state, inputs)` avanza di un tick e restituisce gli eventi di quel tick; l'ordine delle fasi è scritto nell'intestazione RULES di `src/sim/types.ts:20-38`. Le regole in parole sono nel [PRD](./PRD.md) §4, i valori nel [TSD](./TSD.md) §12.6.
- **Unità.** Le durate delle regole sono scritte direttamente in tick interi in `src/config.ts` (i secondi sono nei commenti); solo la durata del round, scelta in secondi, è convertita con `secondsToTicks` (`src/sim/game.ts:315`). Così ogni confronto nella simulazione avviene su numeri interi.
- **Caso.** Un generatore mulberry32 con un solo intero a 32 bit dentro lo stato (`state.rng`, `src/sim/rng.ts`). Copiare lo stato copia anche il generatore.
- **Semi.** L'app estrae un seme nuovo per ogni round con `Math.random` (`src/app/match.ts:130-132`), fuori dalla simulazione; l'API di debug può imporlo. Dal seme del round derivano anche i bot (`src/app/round.ts:17`) e il generatore del renderer, che si riallinea a ogni `startRound` (`src/render/renderer.ts:274`): un round si rigioca identico, effetti visivi casuali compresi.
- **Contenuto casuale deterministico.** Le casse che nascondono un power-up sono una quota fissa, divisa tra i tipi con il metodo dei resti maggiori e poi rimescolata con il generatore del round (`src/sim/game.ts:217-234`): la quantità di ogni power-up non dipende dalla fortuna, la posizione sì.
- **Strumenti.** `cloneState` e `hashState` (FNV-1a del JSON senza eventi) servono ai test di determinismo (`src/sim/game.ts:199-212`, `tests/sim/determinism.test.ts`).
- **Arene.** Sono stringhe di caratteri convertite da un parser che controlla bordo e dimensioni minime (`src/sim/arenas.ts`). I test verificano simmetria, connessione dopo ogni crollo e zona sicura (`tests/sim/arenas.test.ts`).

### 4.5 Ciclo di gioco e tempo

Il ciclo principale gira su `requestAnimationFrame` e separa due tempi: la simulazione avanza a passo fisso, il disegno segue i frame del monitor.

1. `InputManager.poll()` legge i gamepad e aggiorna la ripetizione automatica.
2. Un accumulatore somma il tempo reale, limitato per frame; i passi oltre il massimo per frame vanno persi (`src/app/timing.ts:10-40`). Per ogni tick intero accumulato, entro quel massimo, `round.ts` raccoglie un `PlayerInput` per partecipante (`sample()` per gli umani, `update()` per i bot) e chiama `stepGame`.
3. Dopo ogni passo il renderer riceve `syncTick`; l'audio riceve gli eventi solo nei passi giocati dal vivo, non durante `fastForward` (`src/app/matchFlow.ts:234-236`).
4. `render(alpha, dt)` disegna il frame interpolando tra gli ultimi due tick.

Perché il limite per frame: dopo uno stallo (scheda in secondo piano, debugger) il gioco non recupera tutto il tempo perso con una raffica di passi, ma rallenta. Il renderer applica la stessa idea agli effetti, con un tetto al `dt` visivo (`src/render/renderer.ts:37-38`).

Le fasi del round (`playing`, `ending`, `over`) stanno nello stato della simulazione. Le fasi di contorno (conto alla rovescia, festeggiamento, risultato, avanzamento automatico) stanno nell'app e si misurano in secondi reali (`src/app/timing.ts`, `src/app/matchFlow.ts`). Le durate sono nel [TSD](./TSD.md) §12.6.

### 4.6 Rendering

`createRenderer` (`src/render/index.ts`) restituisce uno `StageRenderer`, che possiede il contesto WebGL 2, la scena e il ciclo `startRound / syncTick / render` (`src/render/renderer.ts:1-5`). La scena è composta da quattro gruppi di oggetti, costruiti nel costruttore (`src/render/renderer.ts:187-197`):

| Gruppo | Cartella         | Contenuto                                                                             | Vita                                               |
| ------ | ---------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| core   | `render/core/`   | Camera, `ResourceBag`, qualità, post-processing, kit di modellazione, glifi dei posti | Quanto il renderer                                 |
| world  | `render/world/`  | Luci, cielo; per ogni round arena, festival e dintorni del tema                       | Luci e cielo quanto il renderer; il resto un round |
| fx     | `render/fx/`     | Hub `Effects`: particelle, detriti, luci lampo, ombre blob                            | Quanto il renderer, con pool preallocati           |
| actors | `render/actors/` | Automi, cariche, power-up, fiamme, etichette con il nome                              | Riconciliati con lo stato a ogni `syncTick`        |

Scelte che reggono la struttura:

- **Una `ResourceBag` per round.** Geometrie, materiali e texture del round finiscono in un contenitore che si libera per intero al round successivo (`src/render/renderer.ts:388-399`). I kit dei temi si costruiscono una volta e restano in cache (`src/render/renderer.ts:401-408`). `stats()` espone i contatori della GPU per i controlli sulle perdite di memoria (`dev/render-flows/memory.mjs`).
- **Temi come kit.** Un tema (`render/world/themes/*.ts`) implementa l'interfaccia di `render/world/themeKit.ts`: palette di cielo e luci, terreno sotto il palco, pavimento, modelli di muri e casse, colori dei detriti e delle decorazioni, dintorni. L'arena dichiara solo l'id del tema (`src/sim/types.ts:166-167`).
- **Nessun asset.** Le texture sono dipinte con Canvas 2D (`src/render/world/painters.ts:1-4`), i modelli sono primitive fuse in una sola geometria con colore per vertice (`src/render/core/model.ts:1-5`), il cielo è uno shader (`src/render/world/sky.ts`).
- **Camera a pose.** `CameraRig` ha tre pose: vista di gioco calcolata in forma chiusa perché l'arena intera resti dentro lo spazio lasciato dall'HUD (`setViewInsets`), orbita per l'attract, primo piano sul vincitore (`src/render/core/camera.ts:1-4`, `:257-317`). Lo scuotimento segue un modello a «trauma» e si spegne dalle impostazioni.
- **Livelli di qualità.** `low`, `medium` e `high` sono profili in `src/render/core/quality.ts` che governano pixel ratio, ombre (a `low` sostituite da dischi scuri), bloom e numero di particelle. Cambiare livello ricrea ombre e glow senza ricostruire la scena (`src/render/renderer.ts:215-222`). Il bloom (`render/core/post.ts`) è attivo solo al livello più alto e si spegne da solo se la GPU non ha le estensioni necessarie. I valori dei profili sono nel [TSD](./TSD.md) §12.6.

### 4.7 Input

`createInputManager` (`src/input/index.ts`) unifica tastiere e gamepad in otto dispositivi logici: quattro schemi da tastiera (`kb1`-`kb4`), sempre presenti, e quattro slot per i pad (`pad0`-`pad3`), sempre elencati ma collegati solo quando c'è un controller (`src/contracts.ts:108-112`, `:135-136`).

- **Schemi da tastiera.** Sono tabelle in `src/input/schemes.ts`, basate su `KeyboardEvent.code`: valgono per posizione fisica, con qualunque layout. Le scritte mostrate seguono invece il layout reale, dove il browser lo espone (`src/input/labels.ts:20-28`). Le mappature sono nel [TSD](./TSD.md) §12.7.
- **Gamepad.** `src/input/gamepad.ts` sceglie un layout dei pulsanti (standard, Nintendo, generico, ordine Android) dal campo `mapping` e dal modello riconosciuto in `src/input/padModels.ts`, che legge vendor e product da `Gamepad.id`. Il layout traduce i pulsanti in direzioni, carica, indietro e start; lo stick ha una zona morta con isteresi; il d-pad ha la precedenza.
- **Dal dispositivo al tick.** `sample(device)` restituisce un `PlayerInput`: direzione più recente ancora premuta, direzione alternativa sull'altro asse, carica agganciata fino al primo campionamento (§4.3).
- **Navigazione nei menu.** Ogni dispositivo produce le stesse azioni (`up`, `down`, `left`, `right`, `confirm`, `back`, `start`), con ripetizione automatica sulle direzioni. Le schermate ricevono solo azioni, mai tasti, quindi un menu funziona allo stesso modo da tastiera e da pad. Le azioni da tastiera partono dentro l'evento del tasto, così restano nel gesto dell'utente che serve per sbloccare l'audio e per lo schermo intero (`src/input/index.ts:10-12`). I pulsanti dei pad senza significato di menu emettono `onOtherPadButton`, usato come «premi un tasto qualsiasi».
- **Ciclo di vita.** I tasti tenuti si dimenticano su `blur`, pagina nascosta e pressione di Meta; collegamenti e scollegamenti dei pad arrivano dagli eventi del browser e da una sincronizzazione a ogni `poll()`, ed emettono `onDevicesChanged`. `reset()` cancella lo stato accettato: un comando ancora premuto va rilasciato e ripremuto (`src/input/index.ts:4-8`). La shell lo chiama al «VIA!», che chiude il conto alla rovescia, e alla ripresa dalla pausa (`src/app/matchFlow.ts:201`, `:299`).
- **Vibrazione.** `rumble()` usa `dual-rumble` dove esiste e non lancia mai errori (`src/input/gamepad.ts:323-342`).

### 4.8 Audio

`createAudioManager` (`src/audio/index.ts`) sintetizza tutto a runtime: non ci sono file audio (`src/audio/index.ts:2`).

```mermaid
flowchart LR
  sfx["effetti (sfx.ts)"] --> sbus["bus sfx"]
  music["musica (music.ts)"] --> mbus["bus musica"] --> lp["passa-basso"]
  sbus --> master["master"]
  lp --> master
  master --> lim["limiter"] --> out["altoparlanti"]
```

- **Sblocco.** L'`AudioContext` nasce solo con `unlock()`, chiamato dai gestori dei gesti dell'utente; fino ad allora, e dove Web Audio manca, ogni metodo non fa nulla (`src/audio/index.ts:7-8`).
- **Primitive.** `src/audio/synth.ts` offre toni, rumore filtrato e arpeggi; lo stesso codice gira su `OfflineAudioContext`, che i flow di misura usano per calcolare picco e RMS di ogni suono (`dev/audio-flows/levels.mjs`).
- **Musica.** Tre tracce (`menu`, `battle`, `finale`) scritte come pattern in `src/audio/music.ts` e suonate da un sequencer a lookahead con dissolvenza incrociata. Dopo uno stallo il sequencer riprende la battuta invece di recuperare le note perse.
- **Effetti.** `handleGameEvents` traduce gli eventi di un tick in suoni posizionati sul panorama stereo secondo la colonna dell'evento; le esplosioni simultanee suonano più piane, così una catena non satura (`src/audio/index.ts:22-23`).
- **Pausa.** `setPaused` abbassa e attutisce la musica con il filtro passa-basso.

Elenco delle tracce e degli effetti: [PRD](./PRD.md) §5. Parametri: [TSD](./TSD.md) §12.8.

### 4.9 Interfaccia e flusso delle schermate

L'interfaccia è DOM e CSS sopra il canvas, senza framework. Ogni schermata o pannello è un modulo in `src/app/ui/` che costruisce i propri elementi con l'helper `h()` di `src/app/ui/dom.ts` e riceve azioni di menu (§4.7). La navigazione con il focus è comune a tutte le schermate (`src/app/focus.ts`, `src/app/ui/focusGroup.ts`). I testi stanno tutti nell'oggetto `T` di `src/app/strings.ts`, che il suo commento dichiara unica sede dei testi per l'utente (`src/app/strings.ts:1-4`); nel codice fanno eccezione le etichette dei dispositivi (`src/input/labels.ts`), i nomi dei colori dei posti (`SLOT_LOOKS`, `src/contracts.ts:32-37`), nomi e descrizioni delle arene (`src/sim/arenas.ts`) e i messaggi del renderer su WebGL 2 assente e GPU persa (`src/render/renderer.ts:47-52`).

La logica è separata dalla vista: `lobby.ts`, `match.ts`, `settings.ts` e `timing.ts` in `src/app/` sono funzioni su dati semplici, testate senza DOM (`tests/app/`); i moduli in `src/app/ui/` le mostrano.

```mermaid
stateDiagram-v2
  [*] --> title
  title --> menu
  menu --> title
  menu --> lobby
  menu --> howto
  menu --> settings
  howto --> menu
  settings --> menu
  lobby --> menu
  lobby --> countdown
  countdown --> playing
  countdown --> paused
  playing --> paused
  paused --> playing
  paused --> settings
  settings --> paused
  paused --> lobby: abbandona
  playing --> roundEnd
  roundEnd --> countdown: round successivo
  roundEnd --> matchEnd
  matchEnd --> countdown: rivincita
  matchEnd --> lobby
  matchEnd --> menu
```

- **Due livelli di flusso.** `src/app/app.ts` gestisce le schermate fuori dal match, le impostazioni, i toast e il ciclo dei frame; `src/app/matchFlow.ts` gestisce un match: conto alla rovescia, round, pausa, risultati. Gli id delle schermate sono nel contratto (`ScreenId`, `src/contracts.ts:241-242`).
- **Livelli visivi.** Dal basso: interfaccia del match, menu, impostazioni e toast (`src/app/app.ts:184-189`). Le impostazioni si aprono sopra la pausa senza chiudere il match.
- **Attract.** Dietro titolo, menu, lobby, istruzioni e impostazioni gira un round di soli CPU con la camera in orbita (`src/app/attract.ts`); usa la stessa simulazione e lo stesso renderer del gioco.
- **Protezione dai doppi comandi.** Dopo un cambio di schermata conferma, start e indietro sono ignorati per un breve intervallo, così una pressione non attraversa due schermate (`src/app/timing.ts:93-105`).
- **Pause automatiche.** Scheda nascosta, finestra senza focus e controller scollegato di un giocatore seduto mettono in pausa il round; il ritorno non riprende mai da solo (`src/app/matchFlow.ts:80-85`, `:302-317`).

Il comportamento di ogni schermata è nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §4; le regole d'uso nel [PRD](./PRD.md) §4.

### 4.10 Avversari controllati dal computer

Un bot (`src/sim/bot.ts`) è un `BotController`: legge lo stato e restituisce un `PlayerInput` per tick, senza modificarlo. Vive nella cartella della simulazione perché ne condivide il vincolo: ha un proprio generatore con seme e non legge mai l'orologio (`src/sim/bot.ts:1-17`).

1. Ogni pochi tick ripianifica. `src/sim/bot-forecast.ts` riproduce in avanti micce, catene, casse e crolli degli anelli e ottiene, per ogni cella, gli intervalli di tempo in cui è letale.
2. `src/sim/bot-search.ts` cerca il percorso verso i rifugi su nodi (cella, finestra di tempo), con l'attesa ammessa, e trova l'arrivo sicuro più rapido.
3. Il bot confronta il piazzamento di una carica con lo spostamento verso l'obiettivo migliore (angolo di un rivale, casse, power-up, riparo) e piazza solo se resta una via d'uscita.

Le tre difficoltà sono profili di parametri nello stesso codice (`src/sim/bot.ts:102-193`): cadenza di pianificazione, tempo di reazione, distrazioni, aggressività. I valori sono nel [TSD](./TSD.md) §12.6. Il tuning si misura con il torneo di `tests/bot/tournament.test.ts`, escluso dall'esecuzione normale (§7).

### 4.11 Errori e degradazione

Il gioco degrada per gradi invece di fermarsi:

| Guasto                                                              | Comportamento                                                                | Dove                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| WebGL 2 assente o renderer che lancia alla creazione                | Pannello di errore `renderer` a schermo intero con pulsante di ricarica      | `src/app/index.ts:99-113`, `src/app/ui/errorPanel.ts` |
| Contesto GPU perso                                                  | Avviso sopra il canvas, che sparisce quando il contesto torna                | `src/render/renderer.ts:50-83`, `:504-520`            |
| Costruzione dell'app che lancia, o 3 frame consecutivi che lanciano | Pannello di errore `runtime`; le impostazioni restano salvate                | `src/app/index.ts:108-134`, `src/app/app.ts:454-470`  |
| Audio che non si crea                                               | Al suo posto `createSilentAudio()`; il gioco resta muto                      | `src/app/index.ts:44-56`                              |
| Audio che lancia in seguito                                         | `shieldAudio` registra un avviso e da lì il gioco resta muto per la sessione | `src/app/silentAudio.ts`                              |
| `localStorage` negato o corrotto                                    | Impostazioni predefinite, nessun salvataggio o campo per campo ripulito      | §4.12                                                 |
| Gamepad API negata                                                  | Solo tastiere                                                                | `src/input/environment.ts:49-57`                      |

Il registro degli errori (`src/app/errors.ts`) ascolta `error` e `unhandledrejection` della finestra e conserva un numero limitato di messaggi. L'API di debug `window.__mc` esiste solo con `?debug=1` e serve all'automazione (`scripts/shot.mjs` e i flow): permette di leggere schermata, stato e punteggi, avviare un match con un seme, avanzare la simulazione in modo sincrono e leggere gli errori (`src/contracts.ts:244-264`). Se l'avvio fallisce, ne resta una versione inerte, così i flow ricevono risposte e non eccezioni (`src/app/index.ts:59-70`).

### 4.12 Impostazioni e persistenza

L'unico dato salvato sono le impostazioni: volumi, qualità grafica, scuotimento (`src/app/settings.ts`). Lo schermo intero non si salva.

- **Formato.** JSON con un campo `version` sotto una chiave di `localStorage` che contiene il numero di versione (`src/app/settings.ts:33-34`). Una versione diversa riporta tutto ai valori predefiniti: lo schema si può cambiare alzando la versione.
- **Validazione campo per campo.** Un campo non valido torna al suo valore predefinito senza toccare gli altri; JSON non valido o un valore che non è un oggetto riportano tutto ai predefiniti (`src/app/settings.ts:42-100`).
- **Storage assente.** `startApp` passa `null` se il browser nega `localStorage`, e il gioco funziona senza salvare (`src/app/index.ts:35-42`). Gli errori in scrittura sono ignorati.
- **Applicazione.** Ogni modifica si applica subito a renderer e audio e si salva (`src/app/app.ts:255-261`).

Chiave, campi e valori predefiniti: [TSD](./TSD.md) §12.9.

## 5. Pacchetti condivisi

I due pacchetti in `packages/` contengono solo configurazione: non hanno script, sorgenti da compilare né passo di build. L'app li dichiara come `devDependencies` con `workspace:*` (`apps/brm-game/package.json`).

| Pacchetto                 | Responsabilità                                                                                                                                                                         | Uso da parte di `brm-game`                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `@repo/eslint-config`     | Due configurazioni ESLint: `./base` (TypeScript, Prettier, regola Turborepo sulle variabili d'ambiente) e `./vite` (globali del browser, globali di Node nei file `.js`/`.mjs`/`.cjs`) | `apps/brm-game/eslint.config.mjs` usa `./vite` e spegne la regola sulle variabili d'ambiente per `dev/**` e `scripts/**` |
| `@repo/typescript-config` | Due preset: `base.json` e `vite.json`, che estende il primo                                                                                                                            | `apps/brm-game/tsconfig.json` estende `vite.json`                                                                        |

Il catalog di `pnpm-workspace.yaml` tiene in un solo punto le versioni delle dipendenze esterne dichiarate da almeno due workspace, root compresa (oggi `typescript`, `eslint` e `@typescript/native`). Opzioni dei preset e regole ESLint: [TSD](./TSD.md) §8.1, §9.1, §13.

## 6. Decisioni di design

### 6.1 Decisioni con una motivazione scritta nel repository

Le decisioni DD-01…DD-04 sono del titolare, del 2026-12-14. Le DD-05…DD-17 sono scelte tecniche fatte durante la migrazione a monorepo, con la motivazione registrata dalla stessa migrazione. Le DD-18 e seguenti hanno la motivazione in un commento del codice o in un file di configurazione, citato nella colonna «Motivo».

| ID    | Decisione                                                                                                                                                                                         | Motivo                                                                                                                                                                    | Conseguenze                                                                                                                                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DD-01 | Il workspace dell'app si chiama `brm-game`; il gioco resta «Miccia Corta»                                                                                                                         | Decisione del titolare (D1)                                                                                                                                               | Il nome di pacchetto `miccia-corta` non esiste più. La chiave delle impostazioni in `localStorage` e il prefisso degli avvisi in console restano `miccia-corta` (`src/app/settings.ts:33`, `src/app/index.ts`): le impostazioni già salvate restano valide                   |
| DD-02 | Sei documenti di progetto; BRD e MRD sono bozze con i punti da confermare segnati                                                                                                                 | Decisione del titolare (D2)                                                                                                                                               | Le regole di aggiornamento sono in `AGENTS.md`                                                                                                                                                                                                                               |
| DD-03 | Repository git creato il 2026-12-14: il commit `fcb3b8f` su `main` importa il gioco com'era, il commit `6287bca` sul branch `chore/ai/create-monorepo` contiene la migrazione, passata dagli hook | Decisione del titolare (D3)                                                                                                                                               | La migrazione si legge come differenza tra due commit. Nessun remote e nessun push                                                                                                                                                                                           |
| DD-04 | Prettier con `singleQuote: true` e `printWidth: 120`; tutto il repository formattato una volta (114 file, solo spazi, a capo e virgolette)                                                        | È lo stile che il codice aveva già: tutti i 597 import erano tra apici singoli, con righe lunghe (D4)                                                                     | La formattazione non ha cambiato la build, salvo `dist/index.html` ([TSD](./TSD.md) §16)                                                                                                                                                                                     |
| DD-05 | Struttura copiata da `progetto-dan`, senza i difetti che il suo TSD elenca                                                                                                                        | Riuso di una struttura nota                                                                                                                                               | lint-staged di root formatta anche `.js`/`.mjs`/`.cjs`/`.ts`; nessun `eslint.config.js` a root; ogni script di root ha il suo task Turborepo (`preview:brm-game` funziona); `.gitattributes` forza LF perché su questa macchina git ha `core.autocrlf=true`                  |
| DD-06 | pnpm 12.29.0, non 11.29.0 come `progetto-dan`                                                                                                                                                     | Ultima versione, come nel monorepo più recente del titolare                                                                                                               | pnpm scarica da solo la versione fissata in `packageManager`                                                                                                                                                                                                                 |
| DD-07 | Porta 3040 con `--strictPort` per `dev` e `preview`                                                                                                                                               | I monorepo del titolare usano porte a decine (3020, 3030…); con `strictPort` una porta occupata è un errore e non uno spostamento silenzioso                              | Due istanze non possono convivere; la porta di un'app nuova va scelta a mano (§10)                                                                                                                                                                                           |
| DD-08 | Task `preview` per servire la build (in `progetto-dan` il task è `start`)                                                                                                                         | Vite serve la build con `vite preview`                                                                                                                                    | In `turbo.json` `preview` dipende da `build`, è persistente e non va in cache                                                                                                                                                                                                |
| DD-09 | `@typescript/native` (TypeScript 7, binario `tsc`) dichiarata solo in `apps/brm-game`, non a root                                                                                                 | A root pnpm la usava per la peer facoltativa `@typescript/native` di typescript-eslint, che chiede TS ≥ 7.1, e segnalava una peer non soddisfatta (`pnpm-workspace.yaml`) | La voce resta nel catalog per le prossime app                                                                                                                                                                                                                                |
| DD-10 | TypeScript 7 e 6 affiancati                                                                                                                                                                       | `@typescript/native` fornisce `tsc` (TS 7); `typescript` fornisce l'API JavaScript di TS 6, che usa typescript-eslint (`pnpm-workspace.yaml`)                             | Dettagli nel [TSD](./TSD.md) §8.4. VS Code dovrebbe usare la stessa API tramite `js/ts.tsdk.path`, ma oggi ripiega sul TypeScript incluso (PN-06, [TSD](./TSD.md) §18.2)                                                                                                     |
| DD-11 | Catalog pnpm in modalità strict                                                                                                                                                                   | Nessun workspace può divergere scrivendo una versione nel proprio `package.json` (`pnpm-workspace.yaml`)                                                                  | Le dipendenze di un solo workspace (`three`, `vite`, `vitest`) si aggiornano a mano nel loro `package.json`                                                                                                                                                                  |
| DD-12 | Preset ESLint `@repo/eslint-config/vite`; `no-unused-vars` ignora i nomi che iniziano con `_`; in `brm-game` la regola `turbo/no-undeclared-env-vars` è spenta per `dev/**` e `scripts/**`        | I nomi con `_` seguono la convenzione di `noUnusedParameters` di TypeScript; gli script in `dev/` e `scripts/` si lanciano a mano con `node`, non sono task Turborepo     | Il lint è sceso da 13 a 4 avvisi (PN-01, [TSD](./TSD.md) §18.3)                                                                                                                                                                                                              |
| DD-13 | Preset TypeScript `@repo/typescript-config/vite.json`                                                                                                                                             | Le opzioni effettive del gioco restano quelle di prima della migrazione (`tsc --showConfig`), più alcune opzioni di `base.json` che il codice già rispettava              | Nessuna modifica al codice per la migrazione                                                                                                                                                                                                                                 |
| DD-14 | `scripts/clean.mjs` adattato da `progetto-dan`, solo con API native di Node                                                                                                                       | Deve funzionare anche dopo che `node_modules` è sparito (`scripts/clean.mjs:4-5`)                                                                                         | Controllo sul nome del pacchetto di root `progetto-brm`; `.shots` non si tocca mai, perché gli screenshot non sono artefatti (`scripts/clean.mjs:21-23`)                                                                                                                     |
| DD-15 | VS Code: colore Peacock `#ff5a3c`, colori per cartella, sessioni del terminale in `.vscode/sessions.json`                                                                                         | Il colore è il rosso della carica nella favicon di `apps/brm-game/index.html`                                                                                             | Valori nel [TSD](./TSD.md) §15                                                                                                                                                                                                                                               |
| DD-16 | Skill `turborepo` copiata da `progetto-dan` (`.agents/skills`, `.claude/skills`, `skills-lock.json`); `.claude/settings.json` identico a quello degli altri monorepo del titolare                 | Stessi strumenti per gli agenti in tutti i monorepo                                                                                                                       | Le skill non si riformattano                                                                                                                                                                                                                                                 |
| DD-17 | Regola in `AGENTS.md`: a fine attività gli agenti fermano i dev server che hanno avviato                                                                                                          | Durante lo spostamento dei file un dev server Vite rimasto attivo bloccava le cartelle; è stato fermato con il permesso del titolare                                      | —                                                                                                                                                                                                                                                                            |
| DD-18 | I moduli si parlano solo attraverso le interfacce di `src/contracts.ts`; `src/app` è l'unico punto che li collega                                                                                 | Dichiarato in `src/contracts.ts:1-10`                                                                                                                                     | Moduli sostituibili con fake nelle sandbox e nei test (§4.2)                                                                                                                                                                                                                 |
| DD-19 | Simulazione pura e deterministica a tick fissi                                                                                                                                                    | «The same seed + the same inputs always produce the same round» (`src/sim/types.ts:4-7`)                                                                                  | Regole testabili senza browser; round riproducibili con un seme (§4.4)                                                                                                                                                                                                       |
| DD-20 | Bot e generatore del renderer ricevono il seme del round                                                                                                                                          | «So a round replays identically» (`src/app/round.ts:17`)                                                                                                                  | Rigiocare un seme riproduce anche le scelte dei bot                                                                                                                                                                                                                          |
| DD-21 | Base relativa `./` nella build                                                                                                                                                                    | La build deve funzionare anche da una sottocartella o da un hosting statico (`apps/brm-game/vite.config.ts:4`)                                                            | Nessun vincolo sul percorso di pubblicazione (§8)                                                                                                                                                                                                                            |
| DD-22 | Il bot tournament è saltato nell'esecuzione normale dei test                                                                                                                                      | Richiede minuti; si esegue a richiesta con `VITE_BOT_TOURNAMENT=1` (`tests/bot/tournament.test.ts:1-12`)                                                                  | Il conteggio dei test include 1 file e 8 test saltati ([TSD](./TSD.md) §16)                                                                                                                                                                                                  |
| DD-23 | Ctrl destro escluso dagli schemi da tastiera                                                                                                                                                      | Mentre è premuto, i tasti degli altri giocatori diventerebbero scorciatoie del browser, e Ctrl+W e Ctrl+N non si annullano (`src/input/schemes.ts:17-21`)                 | Lo schema Frecce usa Invio e Maiusc destro                                                                                                                                                                                                                                   |
| DD-24 | «Indietro» mette in pausa un round solo da tastiera                                                                                                                                               | Sul pad il pulsante B sta accanto a quello della carica (`src/contracts.ts:118-120`)                                                                                      | Dal pad la pausa si apre solo con Start                                                                                                                                                                                                                                      |
| DD-25 | Invio non è «start»                                                                                                                                                                               | È il tasto d'azione dello schema Frecce (`src/contracts.ts:121-122`)                                                                                                      | La pausa da tastiera usa P e Pausa, oltre a Esc e Backspace                                                                                                                                                                                                                  |
| DD-26 | Azioni di menu da tastiera emesse dentro l'evento del tasto                                                                                                                                       | Restano nel gesto dell'utente (`src/input/index.ts:10-12`), richiesto da `AudioContext` e schermo intero                                                                  | Le azioni dei pad arrivano invece da `poll()`, nel ciclo dei frame                                                                                                                                                                                                           |
| DD-27 | Shader precompilati all'inizio di ogni round (`warmUp`)                                                                                                                                           | Senza, il primo scoppio bloccava fino a 0,2 s su GPU integrate (`src/render/renderer.ts:307-324`)                                                                         | Avvio del round un po' più lento                                                                                                                                                                                                                                             |
| DD-28 | Luci delle esplosioni sempre in scena, a intensità 0 quando non servono                                                                                                                           | Aggiungerle e toglierle ricompilerebbe gli shader (`src/render/fx/lights.ts:1-8`)                                                                                         | Numero fisso di luci lampo                                                                                                                                                                                                                                                   |
| DD-29 | Decorazioni della festa solo sui lati sinistro, lontano e destro                                                                                                                                  | Niente si mette tra camera e campo, e niente proietta ombre sul campo (`src/render/world/festival.ts:1-6`)                                                                | Il lato vicino alla camera resta spoglio                                                                                                                                                                                                                                     |
| DD-30 | Glifi dei posti (triangolo, quadrato, cerchio, croce) accanto ai colori                                                                                                                           | Distinguono i giocatori senza usare il colore (`src/render/core/glyphs.ts:1-9`)                                                                                           | Leggibilità anche per chi non distingue i colori                                                                                                                                                                                                                             |
| DD-31 | Tempo visivo per frame limitato                                                                                                                                                                   | Una scheda bloccata non deve far avanzare di colpo gli effetti (`src/render/renderer.ts:37-38`)                                                                           | Dopo uno stallo gli effetti riprendono da dove erano                                                                                                                                                                                                                         |
| DD-32 | `AudioContext` creato solo su `unlock()`                                                                                                                                                          | I browser chiedono un gesto dell'utente (`src/audio/index.ts:7-8`)                                                                                                        | Silenzio fino al primo tasto o clic                                                                                                                                                                                                                                          |
| DD-33 | Esplosioni simultanee suonate più piane                                                                                                                                                           | Una catena non deve saturare (`src/audio/index.ts:22-23`)                                                                                                                 | —                                                                                                                                                                                                                                                                            |
| DD-34 | Tutti i testi per l'utente in `src/app/strings.ts`                                                                                                                                                | Dichiarato nel file (`src/app/strings.ts:1-4`)                                                                                                                            | Un solo file da rivedere per i testi; eccezioni: le etichette dei dispositivi in `src/input/labels.ts`, i nomi dei colori dei posti in `src/contracts.ts`, nomi e descrizioni delle arene in `src/sim/arenas.ts`, i messaggi del renderer in `src/render/renderer.ts` (§4.9) |

### 6.2 Decisioni che si leggono nel codice, senza motivazione scritta

| ID    | Decisione                                                                                                 | Effetto                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| DD-35 | Solo client, nessun backend né rete                                                                       | Multigiocatore solo sullo stesso schermo; nessun dato lascia il browser                          |
| DD-36 | Nessun asset grafico o sonoro: texture dipinte con Canvas 2D, modelli procedurali, audio sintetizzato     | Nessun file da caricare oltre a script, CSS e font; ogni modifica estetica è codice              |
| DD-37 | Interfaccia in DOM e CSS senza framework, con l'helper `h()`                                              | Nessuna dipendenza di UI; lo stato delle schermate è gestito a mano in `app.ts` e `matchFlow.ts` |
| DD-38 | Logica della shell separata dalle viste (`lobby.ts`, `match.ts`, `settings.ts`, `timing.ts` contro `ui/`) | La logica si testa in ambiente `node` senza DOM                                                  |
| DD-39 | Arene scritte come stringhe di caratteri dentro `src/sim/arenas.ts`                                       | Una nuova arena è un blocco di testo; nessun editor né file esterni                              |
| DD-40 | Bottino deterministico: quote fisse per tipo, rimescolate sulle casse                                     | La quantità di ogni power-up per round non dipende dalla fortuna                                 |
| DD-41 | Difficoltà dei bot come profili di parametri dello stesso algoritmo                                       | Una difficoltà nuova è un profilo; il comportamento si confronta con il torneo                   |
| DD-42 | Attract mode con la stessa simulazione e lo stesso renderer del gioco                                     | Lo sfondo dei menu è una partita vera tra CPU                                                    |
| DD-43 | Impostazioni versionate e validate campo per campo                                                        | Uno schema nuovo si introduce alzando la versione; dati corrotti non bloccano l'avvio            |
| DD-44 | API di debug attivata da un parametro dell'indirizzo                                                      | L'automazione usa la pagina reale, senza build dedicate                                          |
| DD-45 | Tutto il codice di una dipendenza pesante (three.js) in un solo chunk                                     | Un solo file JavaScript di circa 825 kB (PN-04, [TSD](./TSD.md) §18.2)                           |
| DD-46 | Controlli di qualità affidati agli hook git                                                               | Nessuna pipeline CI; i test non girano al commit (PN-05, [TSD](./TSD.md) §18.2)                  |

## 7. Flussi operativi

**Sviluppo.** `pnpm dev:brm-game` avvia, tramite Turborepo, `vite` sulla porta 3040 con `--strictPort`; `pnpm dev` avvia il task `dev` di tutti i workspace, oggi solo l'app. Oltre al gioco, il dev server serve le tre sandbox in `apps/brm-game/dev/` (app, renderer, input). Alla fine di un'attività gli agenti fermano i dev server che hanno avviato (DD-17).

**Build.** `pnpm build` (o `pnpm build:brm-game`) esegue nell'app `tsc --noEmit && vite build`: il type check precede sempre la build. Turborepo mette in cache `dist/**` e riusa il risultato se sorgenti e file d'ambiente non sono cambiati.

**Anteprima della build.** `pnpm preview:brm-game` esegue prima `build` (dalla cache, se valida) e poi `vite preview` sulla stessa porta 3040.

**Test.** `pnpm test` esegue `vitest run` nell'app, in ambiente `node`: simulazione, bot, input, audio con un Web Audio finto, logica della shell. Il torneo dei bot si esegue a mano (DD-22).

**Lint e type check.** `pnpm lint` e `pnpm check-types` passano da Turborepo; i task dipendono dallo stesso task nei pacchetti interni, che oggi non ne hanno (§3). ESLint gira solo dentro i workspace, mai da root (`lint-staged.config.js`).

**Commit e push.**

```mermaid
sequenceDiagram
  participant Dev as Sviluppatore o agente
  participant Git
  participant Husky
  Dev->>Git: git commit
  Git->>Husky: pre-commit
  Husky->>Husky: lint-staged (config più vicina a ogni file)
  Git->>Husky: commit-msg
  Husky->>Husky: commitlint
  Dev->>Git: git push
  Git->>Husky: pre-push
  Husky->>Husky: validate-branch-name
```

Nell'app lint-staged esegue type check, Prettier ed ESLint; a root solo Prettier. Il dettaglio file per file è nel [TSD](./TSD.md) §10.2.

**Pulizia.** `pnpm clean` riporta il repository allo stato di un clone; `clean:dry` mostra cosa cancellerebbe, `clean:soft` tiene lockfile e store, `clean:build` toglie solo gli artefatti. Il `clean` completo svuota anche lo store pnpm globale, condiviso con gli altri progetti (`AGENTS.md`). Opzioni: [TSD](./TSD.md) §14.

**Harness di screenshot.** `node scripts/shot.mjs` (da `apps/brm-game/`) avvia un proprio server Vite su una porta libera, apre la pagina nel Chrome o nell'Edge locale con `playwright-core`, esegue un flow di `dev/*-flows/` o cattura a istanti fissi, e stampa un riepilogo JSON con file, errori di console e di pagina, richieste fallite. Gli screenshot vanno in `.shots/`. I flow dell'app usano l'API `window.__mc` con `?debug=1`. Opzioni: [TSD](./TSD.md) §12.11.

**Verifica della migrazione.** La migrazione a monorepo è stata verificata confrontando lo stato prima e dopo: type check, stessi numeri di test, build identica byte per byte prima della formattazione, dev server, anteprima, harness di screenshot, `clean:dry`, hook git sul commit `6287bca`. I risultati sono nel [TSD](./TSD.md) §16.

**Documentazione.** Ogni modifica si chiude con il controllo dei documenti da aggiornare, secondo la tabella in [`AGENTS.md`](./AGENTS.md).

## 8. Vista di deployment

- **Cosa produce la build:** un sito statico in `apps/brm-game/dist/`: `index.html`, un file JavaScript, un file CSS e i file dei font. Non serve un server applicativo.
- **Percorso di pubblicazione:** libero. Con la base relativa `./` la build funziona anche da una sottocartella o da un hosting statico (DD-21).
- **Dove gira:** in nessun posto, per ora. Il repository non contiene configurazione di hosting, dominio, pipeline di rilascio né remote git (DD-03). La variabile `VERCEL_ENV` dichiarata nei task di `turbo.json` non corrisponde a un hosting configurato: il codice dell'app non la legge. Stato del rilascio: [TSD](./TSD.md) §17; scelta dell'hosting: [BRD](./BRD.md) §10.
- **Requisiti del browser:** WebGL 2 per la grafica; Web Audio e Gamepad API facoltativi (§4.11).

## 9. Qualità trasversali

| Aspetto        | Scelte di design                                                                                                                                                                                                                                                                                                                                                                                                            | Lacune                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Determinismo   | Simulazione pura a tick interi, generatore nello stato, seme del round esteso a bot e renderer (§4.4, DD-19, DD-20)                                                                                                                                                                                                                                                                                                         | Il seme di ogni round è casuale e non viene registrato: una partita non si può rigiocare senza l'API di debug |
| Testabilità    | Contratti e factory iniettate (§4.2); logica della shell separata dalle viste; fake per audio e input (`tests/audio/fakeAudio.ts`, `tests/input/harness.ts`); test delle regole a scatola nera sull'intestazione RULES; harness di screenshot sulla pagina reale con `window.__mc`                                                                                                                                          | Nessuna pipeline CI; i test non girano negli hook (PN-05)                                                     |
| Prestazioni    | Passo fisso con limite per frame; profili di qualità; geometrie fuse e instancing; pool di particelle senza allocazioni dopo la costruzione (`src/render/fx/sprites.ts:1-5`); shader precompilati (DD-27); luci lampo fisse (DD-28); risorse liberate per round                                                                                                                                                             | Un solo chunk JavaScript di circa 825 kB (PN-04)                                                              |
| Robustezza     | Degradazione per gradi (§4.11); pause automatiche su perdita di focus e controller; protezione dai doppi comandi; impostazioni validate campo per campo                                                                                                                                                                                                                                                                     | Senza WebGL 2 il gioco non parte                                                                              |
| Accessibilità  | Glifi dei posti oltre ai colori (DD-30); `prefers-reduced-motion` rispettato da CSS e renderer (scuotimento e lampi ridotti); scuotimento disattivabile; anello di focus visibile; gioco e menu interamente da tastiera o da pad; contrasti dichiarati nei commenti dei token (`src/app/styles/base.css:3-28`) e controllati dal flow `dev/app-flows/qa-screens.mjs`; `lang="it"`; avviso di perdita GPU con `role="alert"` | Nessuna rimappatura dei comandi; nessun supporto a lettori di schermo per il gioco in sé                      |
| Manutenibilità | Tipi rigorosi, lint, Prettier, hook git; un file per schermata; testi in un solo file (DD-34); parametri di gioco in `src/config.ts`; temi e arene come dati o kit                                                                                                                                                                                                                                                          | I confini tra moduli (§4.1) non sono imposti da una regola di lint; 4 avvisi di lint aperti (PN-01)           |

I requisiti corrispondenti sono nel [PRD](./PRD.md) §6; lo stato delle verifiche nel [TSD](./TSD.md) §16.

## 10. Come estendere il sistema

Le liste che seguono derivano dalle convenzioni già in uso. I percorsi sono relativi a `apps/brm-game/`, salvo dove indicato. Ogni estensione si chiude con l'aggiornamento dei documenti indicati in `AGENTS.md`.

**Aggiungere un'arena**

1. Aggiungere un blocco all'elenco `ARENAS` di `src/sim/arenas.ts`: id, nome, tema esistente, descrizione, densità delle casse e righe della mappa con i caratteri del parser (`#`, `.`, `-`, `+`, `1`-`4`).
2. Rispettare i vincoli verificati da `tests/sim/arenas.test.ts`: bordo di muri, simmetria, connessione dopo ogni crollo, zona sicura.
3. La lobby la mostra da sola, con minimappa e dimensioni; aggiornare l'elenco nel [PRD](./PRD.md) §5.

**Aggiungere un tema**

1. Aggiungere l'id al tipo dei temi in `src/sim/types.ts:166-167`.
2. Creare `src/render/world/themes/<tema>.ts` che implementa il kit di `src/render/world/themeKit.ts` (palette, terreno, pavimento, muri, casse, decorazioni, dintorni), con i painter di `src/render/world/painters.ts`.
3. Registrarlo in `src/render/world/themes/index.ts` e usarlo in almeno un'arena.
4. Controllarlo con la sandbox del renderer (`dev/render-sandbox.html?theme=<tema>`) e il flow `dev/render-flows/themes.mjs`.

**Aggiungere un power-up**

1. `src/config.ts`: nuovo tipo in `PICKUP_KINDS` e peso in `LOOT.weights`.
2. `src/sim/game.ts`: effetto alla raccolta; se serve, nuovo campo in `PlayerState` (`src/sim/types.ts`).
3. Nome e descrizione in `T.pickups` di `src/app/strings.ts`; icona in `src/app/ui/icons.ts`; eventuale badge nell'HUD (`src/app/ui/hud.ts`).
4. Aspetto 3D: atlante e colori in `src/render/world/painters.ts`.
5. Jingle in `src/audio/sfx.ts`; valore per i bot in `src/sim/bot.ts`.
6. Test delle regole in `tests/sim/` (`rules-pickups`); rieseguire il torneo dei bot se cambia l'equilibrio.

**Aggiungere una schermata**

1. Nuovo id in `ScreenId` (`src/contracts.ts`).
2. Vista in `src/app/ui/<nome>Screen.ts` con `h()` e un gruppo di focus; logica, se serve, in un modulo di `src/app/` senza DOM, con i suoi test.
3. Collegarla in `src/app/app.ts` (fuori dal match) o in `src/app/matchFlow.ts` (dentro il match).
4. Testi in `src/app/strings.ts`; stili con prefisso `mc-` in `src/app/styles/screens.css` o `match.css`.
5. Aggiungerla al flow `dev/app-flows/tour.mjs`, che controlla ogni schermata a ogni dimensione.

**Aggiungere un modello di gamepad**

1. Aggiungere la coppia vendor e product in `src/input/padModels.ts`, nella lista dell'ordine Android, o il vendor tra quelli Nintendo.
2. Se il layout dei pulsanti è nuovo, aggiungerlo in `src/input/gamepad.ts` accanto a quelli esistenti e alla funzione che li sceglie.
3. Test in `tests/input/padModels.test.ts` e `tests/input/gamepad.test.ts`; prova con il flow `dev/app-flows/pad-models.mjs`.

**Aggiungere un suono**

1. Suono d'interfaccia: nuovo nome in `SoundName` (`src/contracts.ts`), sintesi in `src/audio/sfx.ts` con le primitive di `src/audio/synth.ts`, chiamata a `play()` dalla shell.
2. Suono di gioco: un evento in `GameEvent` (`src/sim/types.ts`) emesso da `src/sim/game.ts` e tradotto in `src/audio/sfx.ts`.
3. Misurarne picco e RMS con il flow `dev/audio-flows/levels.mjs`; i test di `tests/audio/` usano il Web Audio finto.

**Aggiungere un'app** (percorsi relativi alla root)

1. Creare `apps/<app>/` dichiarando le dipendenze condivise con `"catalog:"` e quelle interne con `"workspace:*"`.
2. Scegliere una porta libera (la 3040 è di `brm-game`) con `--strictPort` e aggiungere a `package.json` di root gli script `dev:<app>`, `build:<app>`, `preview:<app>`, ciascuno con il suo task Turborepo.
3. Far estendere al `tsconfig.json` il preset `@repo/typescript-config/vite.json` e a `eslint.config.mjs` la configurazione `@repo/eslint-config/vite`.
4. Aggiungere `lint-staged.config.mjs`, `AGENTS.md` e `PRD.md` dell'app.
5. Aggiornare `AGENTS.md` di root e i documenti di progetto.

**Aggiungere un pacchetto condiviso** (percorsi relativi alla root)

1. Creare `packages/<nome>/` con nome `@repo/<nome>` ed `exports`.
2. Dichiarare le dipendenze condivise con `"catalog:"` e quelle interne con `"workspace:*"`.
3. Se contiene codice, aggiungere gli script `lint` e `check-types`, così Turborepo li esegue prima di quelli dell'app.
4. Aggiornare `AGENTS.md` di root e i documenti di progetto.

## 11. Limiti del design

- Gioco solo locale: nessuna rete, quindi niente partite a distanza né classifiche.
- Senza WebGL 2 non esiste una grafica di riserva: il gioco mostra solo il pannello di errore.
- I confini tra i moduli si reggono sulla disciplina degli import, non su una regola automatica.
- Lo stato delle schermate è gestito a mano in `app.ts` e `matchFlow.ts`: ogni nuova schermata tocca questi due file.
- I semi dei round non vengono registrati: un round interessante non si può riprodurre dopo il fatto.
- Il bilanciamento dei bot si misura solo con un torneo lanciato a mano.
- Tutto il JavaScript, three.js compreso, è in un solo chunk (PN-04).
- I testi sono in una sola lingua, senza meccanismo di traduzione; i messaggi tecnici nel codice sono in inglese.
- I comandi non si possono rimappare: gli schemi da tastiera e i layout dei pad sono fissi nel codice.
- Nessuna pipeline CI: la qualità dipende dagli hook locali, che non eseguono i test (PN-05).
- Il rilascio non è descritto nel repository (§8).
